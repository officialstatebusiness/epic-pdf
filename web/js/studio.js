'use strict';
// EPIC PDF — the Photo editor: a layered picture editor in its own section, beside Design, Write and Video.
// Layers with masks, blend modes and effects; adjustment layers; selections; paint, retouch and touch-up brushes;
// filters; crop and transform; words; history. Its project file is EPIC's own (.epicphoto: plain JSON with PNG layers).
// Entirely EPIC's own code. Picture maths is in studiofx.js.
//
// How it draws: the screen is composed at screen size, never at full picture size, so a 20-megapixel picture costs
// the same to show as a small one. Only the part that changed is composed again (a brush stroke redraws a small box).
// Nothing runs while nothing changes: there is no timer and no animation; a frame is asked for only after a change.
CC.Studio = (() => {
  const { el } = CC, FX = CC.StudioFx;
  const S = {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MAXSIDE = 6000, MAXPIX = 24e6, HIST_BYTES = 256e6;
  const cx = (c) => c.getContext('2d', { willReadFrequently: true });
  // working canvases keep their pixels in ordinary memory; copies are made pixel by pixel (a drawn copy can be put
  // off by the engine and would then pick up later changes)
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); cx(c); return c; };
  const copyCv = (c) => { const o = mk(c.width, c.height); cx(o).putImageData(cx(c).getImageData(0, 0, c.width, c.height), 0, 0); return o; };
  const free = (c) => { if (c && c.width) { c.width = 0; c.height = 0; } };
  const rgba = (hex, a) => { const [r, g, b] = FX.rgbOf(hex); return `rgba(${r},${g},${b},${a})`; };
  const hexOf = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const lumaHex = (h) => { const [r, g, b] = FX.rgbOf(h); return r * 0.299 + g * 0.587 + b * 0.114; };
  const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Colour dodge'], ['color-burn', 'Colour burn'],
    ['hard-light', 'Hard light'], ['soft-light', 'Soft light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Luminosity'], ['lighter', 'Add']];

  // ---------- state ----------
  let root = null, D = null, stage = null, vc = null, vx = null, oc = null, ox = null, acc = null, accX = null, VA = null, VB = null, VC = null, dpr = 1, checker = null;
  let view = { z: 1, x: 0, y: 0 }, tool = 'move', fg = '#111111', bg = '#ffffff';
  const O = { size: 40, hard: 80, opacity: 100, flow: 100, strength: 50, tol: 32, contig: true, all: true, feather: 0, selMode: 'new', grad: 'linear', gradTo: 'bg', range: 'mid', sponge: 'less', warp: 'push',
    ratio: 'free', shape: 'rect', filled: true, line: 6, font: 'Helvetica Neue', fsize: 72 };
  let dirty = null, raf = 0, selDirty = true, selEdge = null;
  let stroke = null, xf = null, live = null, pend = null, crop = null, poly = null, src = null, drag = null, hover = null, space = false, SC = null, clip = null, fromNode = null, first = null;
  const stale = new Set();
  const ui = { layers: () => {}, props: () => {}, hist: () => {}, opts: () => {}, top: () => {} };

  // ---------- the picture ----------
  const newLayer = (name, kind = 'pixel', w = D.w, h = D.h) => ({ id: CC.uid('L'), name, kind, cv: kind === 'adjust' ? null : mk(w, h), x: 0, y: 0, mask: null, maskOn: true, visible: true, opacity: 1, blend: 'source-over', lock: false, fx: null });
  const newDoc = (w, h, name, fill) => {
    const d = { name: name || 'Untitled picture', w: Math.round(w), h: Math.round(h), layers: [], active: null, target: 'cv', sel: null, path: null, dirty: false };
    const L = { id: CC.uid('L'), name: 'Background', kind: 'pixel', cv: mk(w, h), x: 0, y: 0, mask: null, maskOn: true, visible: true, opacity: 1, blend: 'source-over', lock: false, fx: null };
    if (fill) { const g = cx(L.cv); g.fillStyle = fill; g.fillRect(0, 0, w, h); }
    d.layers.push(L); d.active = L.id;
    return d;
  };
  const active = () => (D ? D.layers.find((l) => l.id === D.active) : null);
  const byId = (id) => D.layers.find((l) => l.id === id);
  const isNorm = (L) => (L.kind === 'adjust' ? !L.mask || (L.x === 0 && L.y === 0 && L.mask.width === D.w && L.mask.height === D.h) : L.x === 0 && L.y === 0 && L.cv.width === D.w && L.cv.height === D.h);
  // Make a layer exactly the size of the picture (painting and filters want that). What hangs off the edge is cut.
  const norm = (L) => {
    if (isNorm(L)) return;
    let m = null;
    if (L.mask) { m = mk(D.w, D.h); const g = cx(m); g.fillRect(0, 0, D.w, D.h); g.clearRect(L.x, L.y, L.mask.width, L.mask.height); g.drawImage(L.mask, L.x, L.y); }
    if (L.cv) { const c = mk(D.w, D.h); cx(c).drawImage(L.cv, L.x, L.y); L.cv = c; }
    L.mask = m; L.x = 0; L.y = 0; stale.add(L.id);
  };
  const madeOf = (L) => { const k = JSON.stringify(L.adj.p); if (L._k !== k) { L._m = FX.ADJ[L.adj.type].make(L.adj.p); L._k = k; } return L._m; };
  const paintable = (L, quiet) => {
    const why = !L ? 'Pick a layer first.' : !L.visible ? 'That layer is hidden. Show it first.' : L.lock ? 'That layer is locked.' : L.kind !== 'pixel' ? 'This layer holds words or an adjustment. Pick a picture layer, or use Layer ▸ Turn into pixels.' : '';
    if (why && !quiet) CC.toast(why, 4500);
    return !why;
  };

  // ---------- composing ----------
  const boxClip = (g, b) => { g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip(); };
  const reset = (g) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'rgba(0,0,0,0)'; g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0; };
  const put = (g, from, b) => g.drawImage(from, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
  const strokeInto = (G, st, a, e, f, b) => {
    reset(G); G.clearRect(b.x, b.y, b.w, b.h); G.save(); boxClip(G, b); G.setTransform(a, 0, 0, a, e, f); G.drawImage(st.cv, 0, 0);
    if (D.sel) { G.globalCompositeOperation = 'destination-in'; G.drawImage(D.sel.cv, 0, 0); }
    G.restore();
  };
  const maskInto = (G, L, st, a, e, f, b, X) => {
    reset(G); G.clearRect(b.x, b.y, b.w, b.h); G.save(); boxClip(G, b); G.setTransform(a, 0, 0, a, e, f);
    if (X) G.transform(X[0], X[1], X[2], X[3], X[4], X[5]);
    G.drawImage(L.mask, L.x, L.y);
    if (st && st.tgt === 'mask') { G.globalAlpha = st.alpha; G.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'; G.drawImage(st.cv, 0, 0); }
    G.restore();
  };
  // The layer itself drawn into A: its pixels, a stroke or a change being tried out, and its mask. B is scratch.
  const body = (L, A, B, a, e, f, b) => {
    const masked = !!(L.mask && L.maskOn), st = stroke && stroke.L.id === L.id ? stroke : null, X = xf && xf.L.id === L.id ? xf.m : null, lv = live && live.id === L.id ? live.fn : null;
    reset(A); A.clearRect(b.x, b.y, b.w, b.h); A.save(); boxClip(A, b); A.setTransform(a, 0, 0, a, e, f); A.imageSmoothingEnabled = a < 4;
    if (X) A.transform(X[0], X[1], X[2], X[3], X[4], X[5]);
    A.drawImage(L.cv, L.x, L.y); A.restore();
    if (st && st.tgt === 'cv') { strokeInto(B, st, a, e, f, b); A.save(); boxClip(A, b); A.globalAlpha = st.alpha; A.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over'; put(A, B.canvas, b); A.restore(); }
    if (lv) {
      const img = A.getImageData(b.x, b.y, b.w, b.h);
      lv(img, a, { ox: Math.round(b.x - (e + L.x * a)), oy: Math.round(b.y - (f + L.y * a)), fw: L.cv.width * a, fh: L.cv.height * a });
      if (D.sel) {
        reset(B); B.clearRect(b.x, b.y, b.w, b.h); B.putImageData(img, b.x, b.y); B.save(); boxClip(B, b); B.setTransform(a, 0, 0, a, e, f); B.globalCompositeOperation = 'destination-in'; B.drawImage(D.sel.cv, 0, 0); B.restore();
        A.save(); boxClip(A, b); put(A, B.canvas, b); A.restore();
      } else A.putImageData(img, b.x, b.y);
    }
    if (masked) { maskInto(B, L, st, a, e, f, b, X); A.save(); boxClip(A, b); A.globalCompositeOperation = 'destination-in'; put(A, B.canvas, b); A.restore(); }
  };
  const keepIn = (A, from, b) => { A.save(); boxClip(A, b); A.globalCompositeOperation = 'destination-in'; put(A, from.canvas, b); A.restore(); };
  // Draw the layers into `c` through scale a and shift e, f. `sc.A`, `sc.B` and `sc.C` are scratch sheets the size
  // of c. box: only this part of c (in c's pixels); null means all of it.
  // A clipped layer (L.clip) shows only where the nearest unclipped layer underneath is solid.
  const compose = (c, sc, a, e, f, box, layers) => {
    const W = c.canvas.width, Hh = c.canvas.height, b = box || { x: 0, y: 0, w: W, h: Hh };
    reset(c); c.clearRect(b.x, b.y, b.w, b.h);
    let base = null;
    for (const L of layers) {
      if (!L.clip) base = L;
      const under = L.clip && base && base !== L && base.cv ? base : null;
      if (!L.visible || L.opacity <= 0 || (under && !under.visible)) continue;
      const masked = !!(L.mask && L.maskOn), st = stroke && stroke.L.id === L.id ? stroke : null;
      if (L.kind === 'adjust') {
        const img = c.getImageData(b.x, b.y, b.w, b.h); let m = null;
        if (under) { body(under, sc.A, sc.B, a, e, f, b); if (masked) { maskInto(sc.B, L, st, a, e, f, b, null); keepIn(sc.A, sc.B, b); } m = sc.A.getImageData(b.x, b.y, b.w, b.h).data; }
        else if (masked) { maskInto(sc.A, L, st, a, e, f, b, null); m = sc.A.getImageData(b.x, b.y, b.w, b.h).data; }
        FX.applyAdj(img, madeOf(L), L.opacity, m); c.putImageData(img, b.x, b.y);
        continue;
      }
      const X = xf && xf.L.id === L.id ? xf.m : null, lv = live && live.id === L.id ? live.fn : null;
      if (!masked && !st && !L.fx && !lv && !X && !under) {
        c.save(); boxClip(c, b); c.setTransform(a, 0, 0, a, e, f); c.imageSmoothingEnabled = a < 4; c.globalAlpha = L.opacity; c.globalCompositeOperation = L.blend; c.drawImage(L.cv, L.x, L.y); c.restore();
        continue;
      }
      const A = sc.A, B = sc.B;
      body(L, A, B, a, e, f, b);
      if (under) { body(under, sc.C, B, a, e, f, b); keepIn(A, sc.C, b); }
      c.save(); boxClip(c, b); c.globalAlpha = L.opacity; c.globalCompositeOperation = L.blend;
      const F = L.fx;
      if (F) {
        if (F.tint && F.tint.on) { A.save(); boxClip(A, b); A.globalCompositeOperation = 'source-atop'; A.globalAlpha = F.tint.op / 100; A.fillStyle = F.tint.color; A.fillRect(b.x, b.y, b.w, b.h); A.restore(); }
        // a shadow with nothing casting it: the layer is drawn far off the sheet and its shadow is thrown back onto it
        const far = W + 400, cast = (col, op, blur, dx, dy) => { c.shadowColor = rgba(col, op / 100); c.shadowBlur = blur * a; c.shadowOffsetX = far + dx * a; c.shadowOffsetY = dy * a; c.drawImage(A.canvas, -far, 0); c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
        if (F.shadow && F.shadow.on) cast(F.shadow.color, F.shadow.op, F.shadow.blur, F.shadow.dx, F.shadow.dy);
        if (F.glow && F.glow.on) { cast(F.glow.color, F.glow.op, F.glow.size, 0, 0); cast(F.glow.color, F.glow.op, F.glow.size, 0, 0); }
        if (F.stroke && F.stroke.on) {
          const r = Math.max(1, F.stroke.size * a);
          reset(B); B.clearRect(0, 0, W, Hh); for (let k = 0; k < 16; k++) B.drawImage(A.canvas, Math.cos(k * Math.PI / 8) * r, Math.sin(k * Math.PI / 8) * r);
          B.globalCompositeOperation = 'source-in'; B.fillStyle = F.stroke.color; B.fillRect(0, 0, W, Hh); reset(B);
          c.drawImage(B.canvas, 0, 0);
        }
      }
      put(c, A.canvas, b); c.restore();
    }
  };
  const lazyPair = (w, h) => { let a = null, b = null, c = null; return { get A() { return a || (a = cx(mk(w, h))); }, get B() { return b || (b = cx(mk(w, h))); }, get C() { return c || (c = cx(mk(w, h))); }, free: () => { if (a) free(a.canvas); if (b) free(b.canvas); if (c) free(c.canvas); } }; };
  // the whole picture (or some layers of it) as one sheet at full size
  const flat = (layers) => { const c = mk(D.w, D.h), sc = lazyPair(D.w, D.h); compose(cx(c), sc, 1, 0, 0, null, layers || D.layers); sc.free(); return c; };

  // ---------- the screen ----------
  const inval = (r) => {
    if (!r) dirty = 'all'; else if (dirty !== 'all') dirty = dirty ? unite(dirty, r) : { x: r.x, y: r.y, w: r.w, h: r.h };
    if (!raf && root) raf = requestAnimationFrame(render);
  };
  const unite = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
  const fitSheets = () => {
    const w = Math.max(50, stage.clientWidth), h = Math.max(50, stage.clientHeight);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(w * dpr), Hh = Math.round(h * dpr);
    if (vc.width === W && vc.height === Hh) return false;
    for (const c of [vc, oc, acc, VA.canvas, VB.canvas, VC && VC.canvas]) if (c) { c.width = W; c.height = Hh; }
    dirty = 'all'; selDirty = true;
    return true;
  };
  const render = () => {
    raf = 0;
    if (!root || !D) return;
    fitSheets();
    const a = view.z * dpr, e = Math.round(view.x * dpr), f = Math.round(view.y * dpr), W = vc.width, Hh = vc.height;
    let b = { x: 0, y: 0, w: W, h: Hh };
    if (dirty && dirty !== 'all' && !live && !D.layers.some((l) => l.visible && l.fx)) {
      const x0 = Math.max(0, Math.floor(dirty.x * a + e) - 3), y0 = Math.max(0, Math.floor(dirty.y * a + f) - 3), x1 = Math.min(W, Math.ceil((dirty.x + dirty.w) * a + e) + 3), y1 = Math.min(Hh, Math.ceil((dirty.y + dirty.h) * a + f) + 3);
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    dirty = null;
    if (b.w > 0 && b.h > 0) {
      reset(vx); vx.clearRect(b.x, b.y, b.w, b.h);
      // only the part of that box that lies on the page
      const px0 = Math.max(b.x, e), py0 = Math.max(b.y, f), px1 = Math.min(b.x + b.w, Math.round(e + D.w * a)), py1 = Math.min(b.y + b.h, Math.round(f + D.h * a));
      if (px1 > px0 && py1 > py0) {
        const r = { x: px0, y: py0, w: px1 - px0, h: py1 - py0 };
        compose(accX, { A: VA, B: VB, get C() { return VC || (VC = cx(mk(acc.width, acc.height))); } }, a, e, f, r, D.layers);
        vx.fillStyle = checker; vx.fillRect(r.x, r.y, r.w, r.h); put(vx, acc, r);
      }
    }
    overlay();
  };
  const V = (p) => [p[0] * view.z + view.x, p[1] * view.z + view.y];   // picture → screen (CSS pixels)
  const pt = (e) => { const r = oc.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.z, (e.clientY - r.top - view.y) / view.z]; };
  const viewChanged = () => { selDirty = true; inval(); ui.top(); };
  const zoomAt = (sx, sy, k) => { const z = clamp(view.z * k, 0.02, 32), q = z / view.z; view.x = sx - (sx - view.x) * q; view.y = sy - (sy - view.y) * q; view.z = z; viewChanged(); };
  const fit = (one) => { const w = stage.clientWidth, h = stage.clientHeight, z = one ? 1 : Math.min((w - 48) / D.w, (h - 48) / D.h, 8); view.z = Math.max(0.02, z); view.x = (w - D.w * view.z) / 2; view.y = (h - D.h * view.z) / 2; viewChanged(); };

  // The edge of the selection, worked out at screen size: black and white dashes that do not move (no timer).
  const buildEdge = () => {
    selDirty = false; selEdge = null;
    if (!D.sel) return;
    const w = stage.clientWidth, h = stage.clientHeight, c = mk(w, h), g = cx(c);
    g.setTransform(view.z, 0, 0, view.z, view.x, view.y); g.drawImage(D.sel.cv, 0, 0);
    const im = g.getImageData(0, 0, w, h), d = im.data, out = new ImageData(w, h), o = out.data;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = (y * w + x) * 4, inn = d[i + 3] >= 128;
      if (inn !== (d[i + 7] >= 128) || inn !== (d[i + w * 4 + 3] >= 128)) { const v = ((x + y) >> 2) & 1 ? 255 : 0; o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255; }
    }
    reset(g); g.clearRect(0, 0, w, h); g.putImageData(out, 0, 0); selEdge = c;
  };
  const dash = (g, path) => { g.lineWidth = 1; g.setLineDash([]); g.strokeStyle = '#fff'; g.beginPath(); path(g); g.stroke(); g.setLineDash([4, 4]); g.strokeStyle = '#000'; g.beginPath(); path(g); g.stroke(); g.setLineDash([]); };
  const RING = new Set(['brush', 'pencil', 'eraser', 'clone', 'heal', 'dodge', 'burn', 'sponge', 'blurb', 'sharpb', 'smudge', 'warp']);
  const overlay = () => {
    if (!root || !D) return;
    reset(ox); ox.clearRect(0, 0, oc.width, oc.height); ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (D.sel) { if (selDirty) buildEdge(); if (selEdge) ox.drawImage(selEdge, 0, 0); }
    if (crop) {
      const [x, y] = V([crop.x, crop.y]), w = crop.w * view.z, h = crop.h * view.z, W = stage.clientWidth, Hh = stage.clientHeight;
      ox.fillStyle = 'rgba(0,0,0,.55)'; ox.fillRect(0, 0, W, y); ox.fillRect(0, y + h, W, Hh - y - h); ox.fillRect(0, y, x, h); ox.fillRect(x + w, y, W - x - w, h);
      dash(ox, (g) => g.rect(x + 0.5, y + 0.5, w, h));
      ox.strokeStyle = 'rgba(255,255,255,.45)'; ox.beginPath(); for (let k = 1; k < 3; k++) { ox.moveTo(x + w * k / 3, y); ox.lineTo(x + w * k / 3, y + h); ox.moveTo(x, y + h * k / 3); ox.lineTo(x + w, y + h * k / 3); } ox.stroke();
      ox.fillStyle = '#fff'; ox.strokeStyle = '#000'; for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]]) { ox.fillRect(x + w * u - 4, y + h * v - 4, 8, 8); ox.strokeRect(x + w * u - 4.5, y + h * v - 4.5, 9, 9); }
    }
    if (xf) {
      const q = xfCorners().map(V);
      dash(ox, (g) => { g.moveTo(q[0][0], q[0][1]); for (let k = 1; k < 4; k++) g.lineTo(q[k][0], q[k][1]); g.closePath(); });
      ox.fillStyle = '#fff'; ox.strokeStyle = '#000'; for (const p of q) { ox.fillRect(p[0] - 4, p[1] - 4, 8, 8); ox.strokeRect(p[0] - 4.5, p[1] - 4.5, 9, 9); }
    }
    if (poly && poly.length) { const q = poly.concat(hover ? [hover] : []).map(V); dash(ox, (g) => { g.moveTo(q[0][0], q[0][1]); for (let k = 1; k < q.length; k++) g.lineTo(q[k][0], q[k][1]); }); }
    if (src && (tool === 'clone' || tool === 'heal')) { const p = V([src.x, src.y]); dash(ox, (g) => { g.moveTo(p[0] - 7, p[1]); g.lineTo(p[0] + 7, p[1]); g.moveTo(p[0], p[1] - 7); g.lineTo(p[0], p[1] + 7); }); }
    if (drag && drag.draw) drag.draw(ox);
    if (hover && RING.has(tool) && !space) { const p = V(hover), r = Math.max(1.5, O.size * view.z / 2); ox.lineWidth = 1; ox.strokeStyle = 'rgba(0,0,0,.85)'; ox.beginPath(); ox.arc(p[0], p[1], r, 0, 7); ox.stroke(); ox.strokeStyle = 'rgba(255,255,255,.9)'; ox.beginPath(); ox.arc(p[0], p[1], r + 1, 0, 7); ox.stroke(); }
  };

  // ---------- history ----------
  // Two kinds of step. 'px': one box of pixels on one layer. Only one copy is kept: undoing swaps it with what is on
  // the layer now, so the same step can then redo (half the memory of keeping before and after). 'state': the list of layers before and
  // after; sheets are shared between the two and are never drawn on once a 'state' step holds them, except by a
  // 'px' step, which undoes itself in order.
  const H = { list: [], pos: 0, bytes: 0 };
  let burst = null;
  const snap = () => ({ w: D.w, h: D.h, active: D.active, target: D.target, sel: D.sel, layers: D.layers.map((l) => Object.assign({}, l, { adj: l.adj ? CC.clone(l.adj) : undefined, text: l.text ? CC.clone(l.text) : undefined, fx: l.fx ? CC.clone(l.fx) : null })) });
  const restore = (s) => { D.w = s.w; D.h = s.h; D.sel = s.sel; D.active = s.active; D.target = s.target; D.layers = s.layers.map((l) => Object.assign({}, l, { adj: l.adj ? CC.clone(l.adj) : undefined, text: l.text ? CC.clone(l.text) : undefined, fx: l.fx ? CC.clone(l.fx) : null })); for (const l of D.layers) stale.add(l.id); };
  const sheets = (s) => { const out = new Set(); for (const l of s.layers) { if (l.cv) out.add(l.cv); if (l.mask) out.add(l.mask); } if (s.sel) out.add(s.sel.cv); return out; };
  const push = (en) => {
    firstHide();
    for (let i = H.pos; i < H.list.length; i++) H.bytes -= H.list[i].bytes;
    H.list.length = H.pos; H.list.push(en); H.pos++; H.bytes += en.bytes;
    while (H.bytes > HIST_BYTES && H.list.length > 1) { H.bytes -= H.list.shift().bytes; H.pos--; }
    D.dirty = true; ui.hist(); ui.top();
  };
  const begin = (name) => {
    firstHide();
    if (burst) { const b = burst; burst = null; b(); }
    const before = snap();
    return () => { const after = snap(), old = sheets(before); let bytes = 2000; for (const c of sheets(after)) if (!old.has(c)) bytes += c.width * c.height * 4; push({ name, kind: 'state', before, after, bytes }); };
  };
  const pushPx = (name, L, tgt, x, y, before) => push({ name, kind: 'px', id: L.id, tgt, x, y, img: before, bytes: before.data.length });
  const step = (en, back) => {
    if (en.kind === 'state') restore(back ? en.before : en.after);
    else { const L = byId(en.id); if (L && L[en.tgt]) { const g = cx(L[en.tgt]), now = g.getImageData(en.x, en.y, en.img.width, en.img.height); g.putImageData(en.img, en.x, en.y); en.img = now; stale.add(L.id); } }
  };
  const settle = () => { if (burst) { const b = burst; burst = null; b(); } stroke = null; xf = null; crop = null; poly = null; if (pend) { live = null; pend = null; } };
  const undo = () => { settle(); if (!H.pos) return; step(H.list[--H.pos], true); refresh(); };
  const redo = () => { settle(); if (H.pos >= H.list.length) return; step(H.list[H.pos++], false); refresh(); };
  const jump = (n) => { settle(); while (H.pos > n) step(H.list[--H.pos], true); while (H.pos < n) step(H.list[H.pos++], false); refresh(); };
  // a run of small changes (dragging a slider, typing words) that should undo as one step
  const touch = (name) => { if (!burst) burst = begin(name); };
  const endTouch = () => { if (burst) { const b = burst; burst = null; b(); ui.layers(); } };
  const refresh = () => { if (!D.layers.some((l) => l.id === D.active)) D.active = D.layers.length ? D.layers[D.layers.length - 1].id : null; selDirty = true; inval(); ui.layers(); ui.props(); ui.hist(); ui.top(); ui.opts(); };
  const sub = (img, b) => { const out = new ImageData(b.w, b.h), W = img.width; for (let y = 0; y < b.h; y++) out.data.set(img.data.subarray(((b.y + y) * W + b.x) * 4, ((b.y + y) * W + b.x + b.w) * 4), y * b.w * 4); return out; };
  const clampBox = (b, w = D.w, h = D.h) => { const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y)), x1 = Math.min(w, Math.ceil(b.x + b.w)), y1 = Math.min(h, Math.ceil(b.y + b.h)); return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null; };

  // ---------- selections ----------
  const setSel = (m, mode, name) => {
    const done = begin(name || 'Select'); let out = m;
    if (m && D.sel && mode !== 'new') { out = copyCv(D.sel.cv); const g = cx(out); g.globalCompositeOperation = mode === 'add' ? 'source-over' : mode === 'sub' ? 'destination-out' : 'destination-in'; g.drawImage(m, 0, 0); free(m); }
    else if (m && mode !== 'new' && mode !== 'add') { free(m); out = null; }
    const box = out && FX.bounds(cx(out).getImageData(0, 0, D.w, D.h));
    if (out && !box) free(out);
    D.sel = box ? { cv: out, box } : null;
    done(); selDirty = true; inval(); ui.opts();
  };
  const feather = (c, r) => { const g = cx(c), im = g.getImageData(0, 0, c.width, c.height), d = im.data, n = c.width * c.height, p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = d[i * 4 + 3]; FX.blurPlane(p, c.width, c.height, r); for (let i = 0; i < n; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 0; d[i * 4 + 3] = p[i]; } g.putImageData(im, 0, 0); return c; };
  const selFrom = (draw, mode, name) => { const m = mk(D.w, D.h), g = cx(m); g.fillStyle = '#000'; draw(g); if (O.feather > 0) feather(m, O.feather); setSel(m, mode, name); };
  const selAll = () => selFrom((g) => g.fillRect(0, 0, D.w, D.h), 'new', 'Select all');
  const deselect = () => { if (D.sel) setSel(null, 'new', 'Deselect'); };
  const selInvert = () => { if (!D.sel) return selAll(); const m = mk(D.w, D.h), g = cx(m); g.fillRect(0, 0, D.w, D.h); g.globalCompositeOperation = 'destination-out'; g.drawImage(D.sel.cv, 0, 0); setSel(m, 'new', 'Invert selection'); };
  const selChange = (name, fn) => { if (!D.sel) return CC.toast('Select something first.'); const m = copyCv(D.sel.cv); fn(m); setSel(m, 'new', name); };
  // grow or shrink by n pixels: one box pass of that reach, then everything touched (grow) or only what stayed full (shrink)
  const selGrow = (n) => selChange(n > 0 ? 'Grow selection' : 'Shrink selection', (m) => { const g = cx(m), w = m.width, h = m.height, im = g.getImageData(0, 0, w, h), d = im.data, p = new Float32Array(w * h); for (let i = 0; i < p.length; i++) p[i] = d[i * 4 + 3]; FX.boxPlane(p, new Float32Array(p.length), w, h, Math.abs(n)); for (let i = 0; i < p.length; i++) d[i * 4 + 3] = (n > 0 ? p[i] > 0.5 : p[i] >= 254.5) ? 255 : 0; g.putImageData(im, 0, 0); });
  const selFromLayer = () => { const L = active(); if (!L || !L.cv) return; selFrom((g) => g.drawImage(L.cv, L.x, L.y), 'new', 'Select the layer’s shape'); };
  const wandAt = (p, mode) => {
    const x = Math.floor(p[0]), y = Math.floor(p[1]); if (x < 0 || y < 0 || x >= D.w || y >= D.h) return;
    const L = active(), from = O.all || !L || !L.cv ? flat() : flat([Object.assign({}, L, { opacity: 1, blend: 'source-over', fx: null })]);
    const m = FX.flood(cx(from).getImageData(0, 0, D.w, D.h).data, D.w, D.h, x, y, O.tol, O.contig); free(from);
    const c = mk(D.w, D.h), im = new ImageData(D.w, D.h); for (let i = 0; i < m.length; i++) im.data[i * 4 + 3] = m[i];
    cx(c).putImageData(im, 0, 0); if (O.feather > 0) feather(c, O.feather); setSel(c, mode, 'Magic select');
  };
  // Find the main subject with the computer's own subject finder (the Mac app has one; nothing leaves the computer).
  const selSubject = async () => {
    if (!CC.Host.kind) return CC.toast('Select subject needs the desktop app.');
    CC.UI.busy('Finding the subject…');
    try {
      const f = flat(), b64 = await CC.Host.call('cutout', { b64: f.toDataURL('image/png').split(',')[1] }); free(f);
      if (!b64) throw new Error('none');
      const im = await loadImg('data:image/png;base64,' + b64);
      selFrom((g) => g.drawImage(im, 0, 0, D.w, D.h), 'new', 'Select subject');
    } catch (e) { CC.toast(CC.Host.kind === 'linux' ? 'No clear subject found. On Linux this tool is not there yet.' : 'No clear subject found. On Windows this tool is not there yet.', 5000); }
    CC.UI.busy('');
  };
  // EPIC's own finders (studiofx.js) look at a small copy of the picture; the answer is drawn back up to full size.
  const smallFlat = (max, layers) => { const k = Math.min(1, max / Math.max(D.w, D.h)), w = Math.max(1, Math.round(D.w * k)), hh = Math.max(1, Math.round(D.h * k)), c = mk(w, hh), sc = lazyPair(w, hh); compose(cx(c), sc, k, 0, 0, null, layers || D.layers); sc.free(); return { c, k, w, h: hh }; };
  // find(d, w, h, k) returns 0/255 for each pixel of the small copy, or null. Gives back a full-size sheet, or null.
  const findSheet = (find, layers) => {
    const f = smallFlat(640, layers), g = cx(f.c), m = find(g.getImageData(0, 0, f.w, f.h).data, f.w, f.h, f.k);
    if (!m) { free(f.c); return null; }
    const im = new ImageData(f.w, f.h); for (let i = 0; i < m.length; i++) im.data[i * 4 + 3] = m[i];
    g.putImageData(im, 0, 0);
    const out = mk(D.w, D.h), G = cx(out); G.imageSmoothingEnabled = true; G.imageSmoothingQuality = 'high'; G.drawImage(f.c, 0, 0, D.w, D.h); free(f.c);
    if (f.k < 0.6) {   // drawn up from a much smaller copy the edge is a wide blur: tighten it
      const b = FX.bounds(G.getImageData(0, 0, D.w, D.h)); if (!b) { free(out); return null; }
      const q = G.getImageData(b.x, b.y, b.w, b.h), d = q.data; for (let i = 3; i < d.length; i += 4) d[i] = clamp((d[i] - 76) * 2.5, 0, 255); G.putImageData(q, b.x, b.y);
    }
    return out;
  };
  const selSheet = (c, mode, name) => { if (O.feather > 0) feather(c, O.feather); setSel(c, mode, name); };
  const selObject = (r, mode) => { const c = findSheet((d, w, hh, k) => FX.objectMask(d, w, hh, { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k })); if (!c) return CC.toast('Nothing stood out in that box. Try a closer box.', 4500); selSheet(c, mode, 'Select object'); };
  const selSky = () => { const c = findSheet((d, w, hh) => FX.skyMask(d, w, hh)); if (!c) return CC.toast('No sky found in this picture.', 4500); selSheet(c, 'new', 'Select sky'); };
  // Hide everything on the layer but its subject, with a mask (so nothing is erased). The Mac's own subject finder
  // is asked first; without it, or when it finds nothing, EPIC's own finder takes what differs from the edges.
  const removeBg = async () => {
    const L = active(); if (!L || !L.cv) return CC.toast('Pick a picture layer first.'); if (L.lock) return CC.toast('That layer is locked.');
    const only = [Object.assign({}, L, { opacity: 1, blend: 'source-over', fx: null, visible: true, clip: false, mask: null })];
    let m = null; CC.UI.busy('Finding the subject…');
    try {
      if (CC.Host.kind) try {
        const f = flat(only), b64 = await CC.Host.call('cutout', { b64: f.toDataURL('image/png').split(',')[1] }); free(f);
        if (b64) { const im = await loadImg('data:image/png;base64,' + b64); m = mk(D.w, D.h); cx(m).drawImage(im, 0, 0, D.w, D.h); if (!FX.bounds(cx(m).getImageData(0, 0, D.w, D.h))) { free(m); m = null; } }
      } catch (e) { m = null; }
      if (!m) m = findSheet((d, w, hh) => FX.objectMask(d, w, hh, { x: 0, y: 0, w, h: hh }), only);
    } finally { CC.UI.busy(''); }
    if (!m || byId(L.id) !== L) return CC.toast('No clear subject found.', 4500);
    const done = begin('Remove the background'); norm(L);
    if (L.mask) { const c = copyCv(L.mask), g = cx(c); g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0); L.mask = c; free(m); } else L.mask = m;
    L.maskOn = true; done(); refresh();
  };
  const selData = (x, y, w, h) => (D.sel ? cx(D.sel.cv).getImageData(x, y, w, h).data : null);

  // ---------- changing pixels ----------
  const waitPaint = () => new Promise((r) => setTimeout(r, 30));
  // run(img, scale, geo) changes a copy of the whole layer; the selection decides how much of the change is kept.
  const pixelOp = async (name, run, L = active()) => {
    if (!paintable(L)) return false;
    const w = L.cv.width, h = L.cv.height, g = cx(L.cv), big = w * h > 3e6;
    if (big) { CC.UI.busy('Working…'); await waitPaint(); }
    try {
      const before = g.getImageData(0, 0, w, h), img = new ImageData(new Uint8ClampedArray(before.data), w, h);
      run(img, 1, { ox: 0, oy: 0, fw: w, fh: h });
      let b = { x: 0, y: 0, w, h };
      if (D.sel) {
        const m = selData(L.x, L.y, w, h), d = img.data, o = before.data;
        for (let i = 0; i < d.length; i += 4) { const k = m[i + 3]; if (k === 255) continue; if (!k) { d[i] = o[i]; d[i + 1] = o[i + 1]; d[i + 2] = o[i + 2]; d[i + 3] = o[i + 3]; } else { const t = k / 255; d[i] = o[i] + (d[i] - o[i]) * t; d[i + 1] = o[i + 1] + (d[i + 1] - o[i + 1]) * t; d[i + 2] = o[i + 2] + (d[i + 2] - o[i + 2]) * t; d[i + 3] = o[i + 3] + (d[i + 3] - o[i + 3]) * t; } }
        b = clampBox({ x: D.sel.box.x - L.x, y: D.sel.box.y - L.y, w: D.sel.box.w, h: D.sel.box.h }, w, h);
        if (!b) return false;
      }
      g.putImageData(img, 0, 0);
      pushPx(name, L, 'cv', b.x, b.y, b.w === w && b.h === h ? before : sub(before, b));
      stale.add(L.id); inval(); ui.layers();
      return true;
    } finally { if (big) CC.UI.busy(''); }
  };
  const runner = (kind, def, p) => (kind === 'adj' ? ((m) => (img) => FX.applyAdj(img, m))(def.make(p)) : (img, s, geo) => def.run(img, p, s, geo));
  // An adjustment or filter being tried out: it shows live on the layer; Apply makes it real, Cancel drops it.
  const startOp = (kind, key) => {
    settle();
    const L = active(); if (!paintable(L)) return;
    const def = (kind === 'adj' ? FX.ADJ : FX.FIL)[key];
    if (!def.ui.length) return pixelOp(def.name, runner(kind, def, {}), L);
    pend = { kind, key, def, p: CC.clone(def.def), id: L.id };
    firstHide(); setLive(); ui.props();
  };
  const setLive = () => { if (!pend) return; live = { id: pend.id, fn: runner(pend.kind, pend.def, pend.p) }; inval(); };
  const endOp = async (ok) => {
    const q = pend; if (!q) return;
    pend = null; live = null;
    if (ok) await pixelOp(q.def.name, runner(q.kind, q.def, q.p), byId(q.id));
    inval(); ui.props();
  };
  // Put what is on the scratch sheet SC onto a layer (or its mask), inside the selection, as one undo step.
  const sheet = () => { if (!SC || SC.width !== D.w || SC.height !== D.h) { free(SC); SC = mk(D.w, D.h); } return SC; };
  const commitSC = (name, L, tgt, box, alpha, erase, pre) => {
    const b = clampBox(box); if (!b) { if (pre) pre(); return; }
    const s = cx(SC), g = cx(L[tgt]);
    if (D.sel) { s.save(); boxClip(s, b); s.globalCompositeOperation = 'destination-in'; s.drawImage(D.sel.cv, 0, 0); s.restore(); }
    const before = pre ? null : g.getImageData(b.x, b.y, b.w, b.h);
    g.save(); boxClip(g, b); g.globalAlpha = alpha; g.globalCompositeOperation = erase ? 'destination-out' : 'source-over'; g.drawImage(SC, 0, 0); g.restore();
    if (pre) pre(); else pushPx(name, L, tgt, b.x, b.y, before);
    stale.add(L.id); inval(b); ui.layers();
  };
  // draw(g) paints on the scratch sheet; the result lands on the active layer
  const paintVia = (name, box, draw, alpha = 1, erase = false) => {
    const L = active(), tgt = D.target === 'mask' && L && L.mask ? 'mask' : 'cv';
    if (tgt === 'cv' ? !paintable(L) : !L) return;
    const pre = isNorm(L) ? null : begin(name); if (pre) norm(L);
    const g = cx(sheet()); reset(g); g.clearRect(0, 0, D.w, D.h); g.save(); draw(g); g.restore();
    commitSC(name, L, tgt, box, alpha, erase, pre);
  };
  const selBoxOrAll = () => (D.sel ? D.sel.box : { x: 0, y: 0, w: D.w, h: D.h });
  const fillAll = (color) => paintVia('Fill', selBoxOrAll(), (g) => { g.fillStyle = color; g.fillRect(0, 0, D.w, D.h); });
  const clearSel = () => paintVia('Clear', selBoxOrAll(), (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, D.w, D.h); }, 1, true);
  const fillAround = () => {
    if (!D.sel) return CC.toast('Select the thing to remove first.'); const L = active(); if (!paintable(L)) return false;
    const sb = D.sel.box;
    return pixelOp('Fill from the surroundings', (img) => { const b = clampBox({ x: sb.x - L.x, y: sb.y - L.y, w: sb.w, h: sb.h }, img.width, img.height); if (b) FX.inpaint(img, selData(L.x, L.y, img.width, img.height), b); }, L);
  };
  const outlineSel = (width) => { if (!D.sel) return CC.toast('Select something first.');
    const big = copyCv(D.sel.cv), small = copyCv(D.sel.cv), cut = (m, t) => { feather(m, width * 0.85); const g = cx(m), im = g.getImageData(0, 0, m.width, m.height), d = im.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= t ? 255 : 0; g.putImageData(im, 0, 0); };
    cut(big, 30); cut(small, 225); cx(big).globalCompositeOperation = 'destination-out'; cx(big).drawImage(small, 0, 0); free(small);
    const L = active(); if (!paintable(L)) return free(big);
    const pre = begin('Outline the selection'); norm(L);
    const g = cx(big); g.globalCompositeOperation = 'source-in'; g.fillStyle = fg; g.fillRect(0, 0, D.w, D.h);
    cx(L.cv === null ? big : (L.cv = copyCv(L.cv))).drawImage(big, 0, 0); free(big); pre(); stale.add(L.id); inval(); ui.layers();
  };

  // ---------- brushes ----------
  const tipFor = (size, hard, color, flow) => {
    const d = Math.max(1, Math.ceil(size)), c = mk(d + 2, d + 2), g = cx(c), r = d / 2, m = r + 1, gr = g.createRadialGradient(m, m, 0, m, m, r);
    gr.addColorStop(0, rgba(color, flow)); gr.addColorStop(clamp(hard, 0, 0.97), rgba(color, flow)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; g.fillRect(0, 0, d + 2, d + 2);
    return c;
  };
  const NAMES = { brush: 'Brush', pencil: 'Pencil', eraser: 'Eraser', clone: 'Copy stamp', heal: 'Heal', dodge: 'Lighten brush', burn: 'Darken brush', sponge: 'Colour sponge', blurb: 'Blur brush', sharpb: 'Sharpen brush', smudge: 'Smudge', warp: 'Reshape' };
  const walk = (st, q, gap, one) => {
    const dx = q[0] - st.last[0], dy = q[1] - st.last[1], dist = Math.sqrt(dx * dx + dy * dy);
    let t = st.rest;
    for (; t <= dist; t += gap) one([st.last[0] + dx * t / Math.max(dist, 1e-6), st.last[1] + dy * t / Math.max(dist, 1e-6)]);
    st.rest = t - dist; st.last = q;
  };
  const startStroke = (kind, p, e) => {
    const L = active(), tgt = D.target === 'mask' && L && L.mask ? 'mask' : 'cv';
    if (tgt === 'cv' ? !paintable(L) : (!L || !L.visible)) return null;
    const pre = isNorm(L) ? null : begin(NAMES[kind]); if (pre) norm(L);
    const erase = kind === 'eraser' || (tgt === 'mask' && lumaHex(fg) < 128), g = cx(sheet());
    reset(g); g.clearRect(0, 0, D.w, D.h);
    const st = { L, tgt, erase, alpha: O.opacity / 100, cv: SC, box: null, last: p, rest: 0, size: O.size, tip: tipFor(O.size, kind === 'pencil' ? 1 : O.hard / 100, erase || tgt === 'mask' ? '#000000' : fg, O.flow / 100) };
    const dab = (q, ev) => {
      const k = ev && ev.pointerType === 'pen' && ev.pressure > 0 ? 0.2 + 0.8 * ev.pressure : 1, d = st.size * k, b = { x: q[0] - d / 2 - 2, y: q[1] - d / 2 - 2, w: d + 4, h: d + 4 };
      g.drawImage(st.tip, q[0] - d / 2 - 1, q[1] - d / 2 - 1, d + 2, d + 2);
      st.box = st.box ? unite(st.box, b) : b; inval(b);
    };
    stroke = st; dab(p, e);
    return {
      move: (q, ev) => walk(st, q, Math.max(1, st.size * 0.12), (m) => dab(m, ev)),
      up: () => { stroke = null; free(st.tip); if (st.box) commitSC(NAMES[kind], L, tgt, st.box, st.alpha, erase, pre); else if (pre) pre(); },
    };
  };
  // Brushes that change the pixels under them: copy stamp, heal, lighten, darken, sponge, blur, sharpen, smudge.
  const startTouch = (kind, p, e) => {
    const copying = kind === 'clone' || kind === 'heal';
    if (copying && e.altKey) { src = { x: p[0], y: p[1] }; overlay(); return null; }
    if (copying && !src) { CC.toast('Hold Alt (Option) and click the spot to copy from first.', 4500); return null; }
    const L = active(); if (!paintable(L)) return null;
    const pre = isNorm(L) ? null : begin(NAMES[kind]); if (pre) norm(L);
    const g = cx(L.cv), W = D.w, Hh = D.h, shot = g.getImageData(0, 0, W, Hh), S0 = shot.data, off = src ? [Math.round(src.x - p[0]), Math.round(src.y - p[1])] : [0, 0];
    const st = { last: p, rest: 0, box: null, carry: null }, r = Math.max(1, O.size / 2), hard = O.hard / 100, str = (copying ? O.opacity : O.strength) / 100;
    const rangeW = (l) => (O.range === 'sh' ? (1 - l) * (1 - l) : O.range === 'hi' ? l * l : 1 - Math.abs(l * 2 - 1) * 0.8);
    const one = (q) => {
      const x0 = Math.max(0, Math.floor(q[0] - r)), y0 = Math.max(0, Math.floor(q[1] - r)), x1 = Math.min(W, Math.ceil(q[0] + r)), y1 = Math.min(Hh, Math.ceil(q[1] + r));
      if (x1 <= x0 || y1 <= y0) return;
      const w = x1 - x0, h = y1 - y0, img = g.getImageData(x0, y0, w, h), d = img.data, sm = selData(x0, y0, w, h), K = new Float32Array(w * h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const dd = Math.hypot(x0 + i + 0.5 - q[0], y0 + j + 0.5 - q[1]) / r; if (dd >= 1) continue;
        let k = dd <= hard ? 1 : 1 - (dd - hard) / Math.max(1e-3, 1 - hard); k = k * k * (3 - 2 * k) * str;
        K[j * w + i] = sm ? k * sm[(j * w + i) * 4 + 3] / 255 : k;
      }
      if (copying) {
        let mr = 0, mg = 0, mb = 0, n = 0;
        if (kind === 'heal') {   // match the copied patch to the colour and light of where it lands
          for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { if (!K[j * w + i]) continue; const sx = x0 + i + off[0], sy = y0 + j + off[1]; if (sx < 0 || sy < 0 || sx >= W || sy >= Hh) continue; const s = (sy * W + sx) * 4, t = ((y0 + j) * W + x0 + i) * 4; mr += S0[t] - S0[s]; mg += S0[t + 1] - S0[s + 1]; mb += S0[t + 2] - S0[s + 2]; n++; }
          if (n) { mr /= n; mg /= n; mb /= n; }
        }
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = K[j * w + i]; if (!k) continue;
          const sx = x0 + i + off[0], sy = y0 + j + off[1]; if (sx < 0 || sy < 0 || sx >= W || sy >= Hh) continue;
          const o = (j * w + i) * 4, s = (sy * W + sx) * 4;
          d[o] += (S0[s] + mr - d[o]) * k; d[o + 1] += (S0[s + 1] + mg - d[o + 1]) * k; d[o + 2] += (S0[s + 2] + mb - d[o + 2]) * k; d[o + 3] += (S0[s + 3] - d[o + 3]) * k;
        }
      } else if (kind === 'blurb' || kind === 'sharpb') {
        const c = new Uint8ClampedArray(d), f = kind === 'blurb' ? 1 : -0.6;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = K[j * w + i]; if (!k) continue;
          const o = (j * w + i) * 4, i0 = Math.max(0, i - 1), i1 = Math.min(w - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(h - 1, j + 1);
          for (let q2 = 0; q2 < 4; q2++) { let sum = 0; for (let v = j0; v <= j1; v++) for (let u = i0; u <= i1; u++) sum += c[(v * w + u) * 4 + q2]; const mean = sum / ((i1 - i0 + 1) * (j1 - j0 + 1)); d[o + q2] = c[o + q2] + (mean - c[o + q2]) * k * f; }
        }
      } else if (kind === 'warp') {
        // every pixel under the brush takes its colour from a little way off: back along the drag (push), nearer the
        // middle (swell) or farther from it (pinch)
        const c = new Uint8ClampedArray(d), mx = st.pq ? q[0] - st.pq[0] : 0, my = st.pq ? q[1] - st.pq[1] : 0, mxc = q[0] - x0 - 0.5, myc = q[1] - y0 - 0.5; st.pq = q;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = K[j * w + i]; if (!k) continue;
          let sx, sy;
          if (O.warp === 'push') { sx = i - mx * k; sy = j - my * k; } else { const t = O.warp === 'swell' ? -0.14 * k : 0.16 * k; sx = i + (i - mxc) * t; sy = j + (j - myc) * t; }
          sx = clamp(sx, 0, w - 1); sy = clamp(sy, 0, h - 1);
          const xa = Math.floor(sx), ya = Math.floor(sy), xb = Math.min(w - 1, xa + 1), yb = Math.min(h - 1, ya + 1), tx = sx - xa, ty = sy - ya, o = (j * w + i) * 4;
          for (let q2 = 0; q2 < 4; q2++) d[o + q2] = (c[(ya * w + xa) * 4 + q2] * (1 - tx) + c[(ya * w + xb) * 4 + q2] * tx) * (1 - ty) + (c[(yb * w + xa) * 4 + q2] * (1 - tx) + c[(yb * w + xb) * 4 + q2] * tx) * ty;
        }
      } else if (kind === 'smudge') {
        const n = Math.ceil(r * 2) + 2, bx = Math.floor(q[0] - r), by = Math.floor(q[1] - r);
        if (!st.carry) { st.carry = new Float32Array(n * n * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const u = x0 + i - bx, v = y0 + j - by, o = (j * w + i) * 4, cI = (v * n + u) * 4; for (let q2 = 0; q2 < 4; q2++) st.carry[cI + q2] = d[o + q2]; } }
        else for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = K[j * w + i], u = x0 + i - bx, v = y0 + j - by, o = (j * w + i) * 4, cI = (v * n + u) * 4;
          for (let q2 = 0; q2 < 4; q2++) { const was = d[o + q2], c = st.carry[cI + q2]; if (k) d[o + q2] = was + (c - was) * Math.min(1, k * 1.2); st.carry[cI + q2] = c * 0.8 + was * 0.2; }
        }
      } else {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = K[j * w + i]; if (!k) continue;
          const o = (j * w + i) * 4, l = (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114);
          if (kind === 'sponge') { const f = O.sponge === 'more' ? 1 + k * 0.3 : 1 - k * 0.3; for (let q2 = 0; q2 < 3; q2++) d[o + q2] = l + (d[o + q2] - l) * f; }
          else { const m = k * 0.16 * rangeW(l / 255); for (let q2 = 0; q2 < 3; q2++) d[o + q2] = kind === 'dodge' ? d[o + q2] + (255 - d[o + q2]) * m : d[o + q2] * (1 - m); }
        }
      }
      g.putImageData(img, x0, y0);
      const b = { x: x0, y: y0, w, h }; st.box = st.box ? unite(st.box, b) : b; inval(b);
    };
    one(p);
    return {
      move: (q) => walk(st, q, Math.max(1, O.size * (kind === 'smudge' ? 0.08 : kind === 'warp' ? 0.1 : 0.2)), one),
      up: () => { const b = st.box && clampBox(st.box); if (pre) pre(); else if (b) pushPx(NAMES[kind], L, 'cv', b.x, b.y, sub(shot, b)); stale.add(L.id); ui.layers(); },
    };
  };
  const bucket = (p) => {
    const L = active(); if (!paintable(L)) return;
    const x = Math.floor(p[0]), y = Math.floor(p[1]); if (x < 0 || y < 0 || x >= D.w || y >= D.h) return;
    const from = O.all ? flat() : flat([Object.assign({}, L, { opacity: 1, blend: 'source-over', fx: null })]);
    const m = FX.flood(cx(from).getImageData(0, 0, D.w, D.h).data, D.w, D.h, x, y, O.tol, O.contig); free(from);
    let x0 = D.w, y0 = D.h, x1 = -1, y1 = -1;
    for (let j = 0; j < D.h; j++) for (let i = 0; i < D.w; i++) if (m[j * D.w + i]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return;
    paintVia('Fill', { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, (g) => { const im = new ImageData(D.w, D.h), d = im.data, [r, gg, b] = FX.rgbOf(fg); for (let i = 0; i < m.length; i++) if (m[i]) { d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }, O.opacity / 100);
  };
  const gradient = (p, q) => paintVia('Gradient', selBoxOrAll(), (g) => {
    const gr = O.grad === 'radial' ? g.createRadialGradient(p[0], p[1], 0, p[0], p[1], Math.max(1, Math.hypot(q[0] - p[0], q[1] - p[1]))) : g.createLinearGradient(p[0], p[1], q[0], q[1]);
    gr.addColorStop(0, fg); gr.addColorStop(1, O.gradTo === 'clear' ? rgba(fg, 0) : bg); g.fillStyle = gr; g.fillRect(0, 0, D.w, D.h);
  }, O.opacity / 100);

  // ---------- layers ----------
  const addLayer = (L, name) => { const done = begin(name || 'New layer'); const i = D.layers.findIndex((l) => l.id === D.active); D.layers.splice(i < 0 ? D.layers.length : i + 1, 0, L); D.active = L.id; D.target = 'cv'; done(); refresh(); return L; };
  const addAdjust = (type) => { const L = newLayer(FX.ADJ[type].name, 'adjust'); L.adj = { type, p: CC.clone(FX.ADJ[type].def) }; addLayer(L, 'New adjustment layer'); };
  const dupLayer = () => { const L = active(); if (!L) return; const n = Object.assign({}, L, { id: CC.uid('L'), name: L.name + ' copy', cv: L.cv ? copyCv(L.cv) : null, mask: L.mask ? copyCv(L.mask) : null, adj: L.adj ? CC.clone(L.adj) : undefined, text: L.text ? CC.clone(L.text) : undefined, fx: L.fx ? CC.clone(L.fx) : null }); addLayer(n, 'Duplicate layer'); };
  const delLayer = () => { const L = active(); if (!L) return; if (D.layers.length < 2) return CC.toast('A picture needs at least one layer.'); const done = begin('Delete layer'), i = D.layers.indexOf(L); D.layers.splice(i, 1); D.active = D.layers[Math.max(0, i - 1)].id; done(); refresh(); };
  const moveLayer = (d) => { const L = active(), i = D.layers.indexOf(L), j = d === 'top' ? D.layers.length - 1 : d === 'bottom' ? 0 : i + d; if (!L || j < 0 || j >= D.layers.length || j === i) return; const done = begin('Reorder layers'); D.layers.splice(i, 1); D.layers.splice(j, 0, L); done(); refresh(); };
  // the selected part of the layer as a new layer (cut: also remove it from the old one)
  const layerFromSel = (cut) => {
    const L = active(); if (!D.sel) return cut ? null : dupLayer(); if (!paintable(L)) return;
    const done = begin(cut ? 'Cut to a new layer' : 'Copy to a new layer'), n = newLayer(L.name + (cut ? ' cut' : ' copy')), g = cx(n.cv);
    g.drawImage(L.cv, L.x, L.y); g.globalCompositeOperation = 'destination-in'; g.drawImage(D.sel.cv, 0, 0);
    if (cut) { norm(L); L.cv = copyCv(L.cv); const q = cx(L.cv); q.globalCompositeOperation = 'destination-out'; q.drawImage(D.sel.cv, 0, 0); stale.add(L.id); }
    D.layers.splice(D.layers.indexOf(L) + 1, 0, n); D.active = n.id; D.sel = null; done(); refresh();
  };
  const mergeDown = () => {
    const L = active(), i = D.layers.indexOf(L), U = D.layers[i - 1]; if (!L || !U) return CC.toast('There is no layer underneath to merge into.');
    if (U.kind !== 'pixel') return CC.toast('The layer underneath holds words or an adjustment. Turn it into pixels first.', 4500);
    const done = begin('Merge down'), c = flat([Object.assign({}, U, { opacity: 1, blend: 'source-over', visible: true }), Object.assign({}, L, { visible: true })]);
    const n = Object.assign({}, U, { cv: c, x: 0, y: 0, mask: null, fx: null, id: U.id }); D.layers.splice(i - 1, 2, n); D.active = n.id; D.target = 'cv'; done(); refresh();
  };
  const flatten = (onlyVisible) => {
    const done = begin(onlyVisible ? 'Merge visible' : 'Flatten'), keep = onlyVisible ? D.layers.filter((l) => !l.visible) : [], n = newLayer(onlyVisible ? 'Merged' : 'Background');
    free(n.cv); n.cv = flat(); D.layers = keep.concat([n]); D.active = n.id; D.target = 'cv'; done(); refresh();
  };
  const toggleClip = () => {
    const L = active(), i = D.layers.indexOf(L); if (!L) return;
    if (!L.clip && !D.layers.slice(0, i).some((l) => !l.clip && l.cv)) return CC.toast('There is no layer underneath to clip to.');
    const done = begin(L.clip ? 'Unclip layer' : 'Clip to the layer below'); L.clip = !L.clip; done(); refresh();
  };
  const rasterize = () => { const L = active(); if (!L || L.kind !== 'text') return CC.toast('Only a layer of words can be turned into pixels.'); const done = begin('Turn into pixels'); L.kind = 'pixel'; delete L.text; done(); refresh(); };
  const addMask = (fromSel) => { const L = active(); if (!L) return; if (L.mask) return CC.toast('This layer already has a mask.'); const done = begin('Add mask'); norm(L); const m = mk(D.w, D.h), g = cx(m); if (fromSel && D.sel) g.drawImage(D.sel.cv, 0, 0); else g.fillRect(0, 0, D.w, D.h); L.mask = m; L.maskOn = true; D.target = 'mask'; if (fromSel) D.sel = null; done(); refresh(); };
  const dropMask = (apply) => { const L = active(); if (!L || !L.mask) return; const done = begin(apply ? 'Apply mask' : 'Remove mask'); if (apply && L.cv) { const c = copyCv(L.cv), g = cx(c); g.globalCompositeOperation = 'destination-in'; g.drawImage(L.mask, 0, 0); L.cv = c; } L.mask = null; D.target = 'cv'; done(); refresh(); };
  const invertMask = () => { const L = active(); if (!L || !L.mask) return; const done = begin('Invert mask'), m = mk(L.mask.width, L.mask.height), g = cx(m); g.fillRect(0, 0, m.width, m.height); g.globalCompositeOperation = 'destination-out'; g.drawImage(L.mask, 0, 0); L.mask = m; done(); refresh(); };

  // ---------- words ----------
  const fontCss = (name) => `"${name}", ${(CC.FONT_FALLBACK && CC.FONT_FALLBACK[name]) || 'Helvetica, Arial, sans-serif'}`;
  const renderText = (L) => {
    const t = L.text, lines = String(t.str || ' ').split('\n'), font = `${t.italic ? 'italic ' : ''}${t.bold ? '700' : '400'} ${t.size}px ${fontCss(t.font)}`, m = cx(mk(1, 1));
    m.font = font;
    const w = Math.max(4, ...lines.map((s) => m.measureText(s).width)), lh = t.size * (t.lh || 1.2), pad = Math.ceil(t.size * 0.3), c = mk(Math.min(MAXSIDE, w + pad * 2), Math.min(MAXSIDE, lines.length * lh + pad * 2)), g = cx(c);
    g.font = font; g.fillStyle = t.color; g.textBaseline = 'alphabetic'; g.textAlign = t.align || 'left';
    const x = t.align === 'center' ? c.width / 2 : t.align === 'right' ? c.width - pad : pad;
    lines.forEach((s, i) => g.fillText(s, x, pad + lh * i + t.size * 0.9));
    L.cv = c; stale.add(L.id);
  };
  const addText = (p) => {
    const L = newLayer('Words', 'text', 4, 4);
    L.text = { str: 'Your words', font: O.font, size: O.fsize, color: fg, bold: false, italic: false, align: 'left', lh: 1.2 };
    renderText(L); L.x = Math.round(p[0]); L.y = Math.round(p[1] - L.text.size);
    addLayer(L, 'Add words'); setTool('move');
    const ta = root.querySelector('.pe-props textarea'); if (ta) { ta.focus(); ta.select(); }
  };

  // ---------- transform ----------
  const mapPt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  // Redraw one sheet through a matrix. Returns the new sheet and where its corner sits in the picture.
  const mapSheet = (c, x, y, m) => {
    const q = [mapPt(m, x, y), mapPt(m, x + c.width, y), mapPt(m, x, y + c.height), mapPt(m, x + c.width, y + c.height)];
    const x0 = Math.floor(Math.min(...q.map((p) => p[0]))), y0 = Math.floor(Math.min(...q.map((p) => p[1]))), x1 = Math.ceil(Math.max(...q.map((p) => p[0]))), y1 = Math.ceil(Math.max(...q.map((p) => p[1])));
    const out = mk(Math.min(MAXSIDE * 2, x1 - x0), Math.min(MAXSIDE * 2, y1 - y0)), g = cx(out);
    g.imageSmoothingQuality = 'high'; g.setTransform(m[0], m[1], m[2], m[3], m[4] - x0, m[5] - y0); g.drawImage(c, x, y);
    return { cv: out, x: x0, y: y0 };
  };
  const mapLayer = (L, m) => {
    if (L.kind === 'text') { L.kind = 'pixel'; delete L.text; }
    const ox0 = L.x, oy0 = L.y;
    if (L.cv) { const r = mapSheet(L.cv, ox0, oy0, m); L.cv = r.cv; L.x = r.x; L.y = r.y; }
    if (L.mask) { const r = mapSheet(L.mask, ox0, oy0, m); L.mask = r.cv; if (!L.cv) { L.x = r.x; L.y = r.y; } }
    stale.add(L.id);
  };
  const layerMatrix = (name, mOf) => { const L = active(); if (!L || L.lock || !L.cv) return CC.toast('Pick an unlocked picture layer first.'); const done = begin(name); mapLayer(L, mOf(L.x + L.cv.width / 2, L.y + L.cv.height / 2)); done(); refresh(); };
  const docMatrix = (name, m, swap) => { const done = begin(name); for (const L of D.layers) if (L.cv || L.mask) mapLayer(L, m); if (swap) { const t = D.w; D.w = D.h; D.h = t; } D.sel = null; done(); refresh(); fit(); };
  const xfM = () => { const { bx, tx, ty, sx, sy, rot } = xf, c0 = bx.x + bx.w / 2, c1 = bx.y + bx.h / 2, c = Math.cos(rot), s = Math.sin(rot), a = c * sx, b = s * sx, cc = -s * sy, d = c * sy; xf.m = [a, b, cc, d, c0 + tx - (a * c0 + cc * c1), c1 + ty - (b * c0 + d * c1)]; };
  const xfCorners = () => { const b = xf.bx; return [mapPt(xf.m, b.x, b.y), mapPt(xf.m, b.x + b.w, b.y), mapPt(xf.m, b.x + b.w, b.y + b.h), mapPt(xf.m, b.x, b.y + b.h)]; };
  const xfStart = () => {
    settle();
    const L = active(); if (!L || L.lock || !L.cv) return CC.toast('Pick an unlocked picture layer first.');
    const bb = FX.bounds(cx(L.cv).getImageData(0, 0, L.cv.width, L.cv.height)); if (!bb) return CC.toast('This layer is empty.');
    firstHide(); xf = { L, bx: { x: L.x + bb.x, y: L.y + bb.y, w: bb.w, h: bb.h }, tx: 0, ty: 0, sx: 1, sy: 1, rot: 0 }; xfM(); inval(); ui.opts();
  };
  const xfEnd = (ok) => {
    const q = xf; if (!q) return; xfM(); xf = null;
    if (ok && (q.tx || q.ty || q.sx !== 1 || q.sy !== 1 || q.rot)) { const L = byId(q.L.id), done = begin('Transform'); mapLayer(L, q.m); done(); }
    refresh();
  };
  const xfDown = (p, e) => {
    const b = xf.bx, c0 = b.x + b.w / 2 + xf.tx, c1 = b.y + b.h / 2 + xf.ty, grab = 9 / view.z, corner = xfCorners().find((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < grab);
    const loc = (q) => { const dx = q[0] - c0, dy = q[1] - c1, c = Math.cos(-xf.rot), s = Math.sin(-xf.rot); return [dx * c - dy * s, dx * s + dy * c]; };
    const l0 = loc(p), inside = Math.abs(l0[0]) <= b.w / 2 * xf.sx && Math.abs(l0[1]) <= b.h / 2 * xf.sy, start = Object.assign({}, xf), a0 = Math.atan2(p[1] - c1, p[0] - c0);
    return { move: (q, ev) => {
      if (corner) { const l = loc(q); let sx = Math.max(0.01, Math.abs(l[0]) / (b.w / 2)), sy = Math.max(0.01, Math.abs(l[1]) / (b.h / 2)); if (!ev.shiftKey) { const k = Math.max(sx / start.sx, sy / start.sy); sx = start.sx * k; sy = start.sy * k; } xf.sx = sx; xf.sy = sy; }
      else if (inside) { xf.tx = start.tx + q[0] - p[0]; xf.ty = start.ty + q[1] - p[1]; }
      else { let r = start.rot + Math.atan2(q[1] - c1, q[0] - c0) - a0; if (ev.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12); xf.rot = r; }
      xfM(); inval();
    }, up: () => ui.opts() };
  };

  // ---------- picture size ----------
  const cropTo = (b, name) => { const r = clampBox(b); if (!r) return; const done = begin(name || 'Crop'); for (const L of D.layers) { if (L.kind === 'adjust') { if (L.mask) { norm(L); const m = mk(r.w, r.h); cx(m).drawImage(L.mask, -r.x, -r.y); L.mask = m; } continue; } L.x -= r.x; L.y -= r.y; } D.w = r.w; D.h = r.h; D.sel = null; crop = null; done(); refresh(); fit(); };
  const resizeDoc = (w, h) => {
    w = clamp(Math.round(w), 1, MAXSIDE); h = clamp(Math.round(h), 1, MAXSIDE); if (w * h > MAXPIX) return CC.toast('That is larger than this editor can hold (24 million pixels).', 5000);
    const sx = w / D.w, sy = h / D.h, done = begin('Picture size');
    for (const L of D.layers) { if (L.kind === 'text') { L.text.size = Math.max(4, L.text.size * sy); L.x = Math.round(L.x * sx); L.y = Math.round(L.y * sy); renderText(L); } else if (L.cv || L.mask) mapLayer(L, [sx, 0, 0, sy, 0, 0]); }
    D.w = w; D.h = h; D.sel = null; for (const L of D.layers) if (L.kind === 'adjust' && L.mask) norm(L);
    done(); refresh(); fit();
  };
  const canvasSize = (w, h, ax, ay) => {
    w = clamp(Math.round(w), 1, MAXSIDE); h = clamp(Math.round(h), 1, MAXSIDE); if (w * h > MAXPIX) return CC.toast('That is larger than this editor can hold (24 million pixels).', 5000);
    const dx = Math.round((w - D.w) * ax), dy = Math.round((h - D.h) * ay), done = begin('Canvas size');
    for (const L of D.layers) { if (L.kind === 'adjust' && !L.mask) continue; L.x += dx; L.y += dy; }
    D.w = w; D.h = h; D.sel = null; for (const L of D.layers) if (L.kind === 'adjust' && L.mask) norm(L);
    done(); refresh(); fit();
  };
  const trim = () => { const f = flat(), b = FX.bounds(cx(f).getImageData(0, 0, D.w, D.h)); free(f); if (!b) return CC.toast('The picture is empty.'); cropTo(b, 'Trim'); };

  // ---------- the tools ----------
  const rectOf = (p, q, ratio) => {
    let w = q[0] - p[0], h = q[1] - p[1];
    if (ratio) { const s = Math.max(Math.abs(w), Math.abs(h) * ratio); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s / ratio; }
    return { x: Math.round(Math.min(p[0], p[0] + w)), y: Math.round(Math.min(p[1], p[1] + h)), w: Math.round(Math.abs(w)), h: Math.round(Math.abs(h)) };
  };
  const modeOf = (e) => (e.shiftKey && e.altKey ? 'int' : e.shiftKey ? 'add' : e.altKey ? 'sub' : O.selMode);
  const vr = (g, r) => { const [x, y] = V([r.x, r.y]); g.rect(x + 0.5, y + 0.5, r.w * view.z, r.h * view.z); };
  const RATIOS = { free: 0, '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '3:4': 3 / 4, '2:3': 2 / 3, '9:16': 9 / 16 };
  const boxTool = (oval) => ({ down: (p, e) => { const m = modeOf(e); let q = p;
    return { move: (n, ev) => { q = n; if (ev.shiftKey && m === 'new') q = [p[0] + Math.sign(n[0] - p[0] || 1) * Math.max(Math.abs(n[0] - p[0]), Math.abs(n[1] - p[1])), p[1] + Math.sign(n[1] - p[1] || 1) * Math.max(Math.abs(n[0] - p[0]), Math.abs(n[1] - p[1]))]; },
      up: () => { const r = rectOf(p, q); if (r.w < 2 || r.h < 2) return m === 'new' ? deselect() : null; selFrom((g) => { if (oval) { g.beginPath(); g.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, 7); g.fill(); } else g.fillRect(r.x, r.y, r.w, r.h); }, m); },
      draw: (g) => dash(g, (c) => { const r = rectOf(p, q); if (oval) { const [x, y] = V([r.x + r.w / 2, r.y + r.h / 2]); c.ellipse(x, y, r.w * view.z / 2, r.h * view.z / 2, 0, 0, 7); } else vr(c, r); }) }; } });
  const polyPath = (pts) => (g) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]); g.closePath(); g.fill(); };
  const polyClose = () => { const pts = poly; poly = null; if (pts && pts.length > 2) selFrom(polyPath(pts), polyMode); overlay(); };
  let polyMode = 'new';
  const sample = (p, e) => { const a = view.z * dpr, x = Math.round(p[0] * a + view.x * dpr), y = Math.round(p[1] * a + view.y * dpr); if (x < 0 || y < 0 || x >= acc.width || y >= acc.height) return; const d = accX.getImageData(x, y, 1, 1).data; if (!d[3]) return; const hx = hexOf(d[0], d[1], d[2]); if (e.altKey) bg = hx; else fg = hx; ui.top(); };
  const TOOLS = {
    move: { down: (p) => { const L = active(); if (!L || L.lock) { CC.toast('Pick an unlocked layer to move.'); return null; } if (L.kind === 'adjust') { CC.toast('An adjustment covers the whole picture, so it has nowhere to move.', 4500); return null; }
      const x0 = L.x, y0 = L.y; let done = null;
      return { move: (q) => { if (!done) done = begin('Move'); L.x = Math.round(x0 + q[0] - p[0]); L.y = Math.round(y0 + q[1] - p[1]); inval(); }, up: () => { if (done) { done(); ui.layers(); } } }; } },
    rect: boxTool(false), oval: boxTool(true),
    lasso: { down: (p, e) => { const pts = [p], m = modeOf(e); return { move: (q) => pts.push(q), up: () => (pts.length > 2 ? selFrom(polyPath(pts), m) : m === 'new' ? deselect() : null), draw: (g) => dash(g, (c) => { const v = pts.map(V); c.moveTo(v[0][0], v[0][1]); for (let k = 1; k < v.length; k++) c.lineTo(v[k][0], v[k][1]); }) }; } },
    poly: { down: (p, e) => { if (!poly) { poly = []; polyMode = modeOf(e); } if (poly.length > 2 && Math.hypot(p[0] - poly[0][0], p[1] - poly[0][1]) < 8 / view.z) return polyClose(), null; poly.push(p); overlay(); return null; } },
    wand: { down: (p, e) => { wandAt(p, modeOf(e)); return null; } },
    obj: { down: (p, e) => { const m = modeOf(e); let q = p; return { move: (n) => { q = n; }, up: () => { const r = clampBox(rectOf(p, q)); if (!r || r.w < 6 || r.h < 6) return m === 'new' ? deselect() : null; selObject(r, m); }, draw: (g) => dash(g, (c) => vr(c, rectOf(p, q))) }; } },
    crop: { down: (p) => {
      const c0 = crop, t = 9 / view.z;
      if (c0) {   // a box is already there: drag an edge or a corner to change it, the inside to move it
        const inX = p[0] > c0.x - t && p[0] < c0.x + c0.w + t, inY = p[1] > c0.y - t && p[1] < c0.y + c0.h + t;
        const ex = inY ? (Math.abs(p[0] - c0.x) < t ? -1 : Math.abs(p[0] - c0.x - c0.w) < t ? 1 : 0) : 0, ey = inX ? (Math.abs(p[1] - c0.y) < t ? -1 : Math.abs(p[1] - c0.y - c0.h) < t ? 1 : 0) : 0;
        if (ex || ey) {
          const ra = RATIOS[O.ratio], ax = ex < 0 ? c0.x + c0.w : c0.x, ay = ey < 0 ? c0.y + c0.h : c0.y;
          return { move: (n) => {
            let r;
            if (ex && ey) r = rectOf([ax, ay], n, ra);
            else if (ex) { r = rectOf([ax, c0.y], [n[0], c0.y + c0.h]); if (ra) r.h = Math.round(r.w / ra); }
            else { r = rectOf([c0.x, ay], [c0.x + c0.w, n[1]]); if (ra) r.w = Math.round(r.h * ra); }
            r = clampBox(r); if (r && r.w > 1 && r.h > 1) crop = r;
          }, up: () => ui.opts() };
        }
        if (inX && inY) return { move: (n) => { crop = { x: clamp(Math.round(c0.x + n[0] - p[0]), 0, D.w - c0.w), y: clamp(Math.round(c0.y + n[1] - p[1]), 0, D.h - c0.h), w: c0.w, h: c0.h }; }, up: () => ui.opts() };
      }
      let q = p; return { move: (n) => { q = n; const r = clampBox(rectOf(p, q, RATIOS[O.ratio])); crop = r && r.w > 1 && r.h > 1 ? r : null; }, up: () => ui.opts() }; } },
    pick: { down: (p, e) => { sample(p, e); return { move: (q, ev) => sample(q, ev) }; } },
    brush: { down: (p, e) => startStroke('brush', p, e) }, pencil: { down: (p, e) => startStroke('pencil', p, e) }, eraser: { down: (p, e) => startStroke('eraser', p, e) },
    fill: { down: (p) => { bucket(p); return null; } },
    grad: { down: (p) => { let q = p; return { move: (n) => { q = n; }, up: () => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 2) gradient(p, q); }, draw: (g) => dash(g, (c) => { const a = V(p), b = V(q); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }) }; } },
    clone: { down: (p, e) => startTouch('clone', p, e) }, heal: { down: (p, e) => startTouch('heal', p, e) }, dodge: { down: (p, e) => startTouch('dodge', p, e) }, burn: { down: (p, e) => startTouch('burn', p, e) },
    sponge: { down: (p, e) => startTouch('sponge', p, e) }, blurb: { down: (p, e) => startTouch('blurb', p, e) }, sharpb: { down: (p, e) => startTouch('sharpb', p, e) }, smudge: { down: (p, e) => startTouch('smudge', p, e) }, warp: { down: (p, e) => startTouch('warp', p, e) },
    text: { down: (p) => { addText(p); return null; } },
    shape: { down: (p) => { let q = p; const path = (g, f) => { const r = rectOf(p, q), a = f(p), b = f(q), o = f([r.x, r.y]), z = f([r.x + r.w, r.y + r.h]); g.beginPath(); if (O.shape === 'line') { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } else if (O.shape === 'oval') g.ellipse((o[0] + z[0]) / 2, (o[1] + z[1]) / 2, (z[0] - o[0]) / 2, (z[1] - o[1]) / 2, 0, 0, 7); else g.rect(o[0], o[1], z[0] - o[0], z[1] - o[1]); };
      return { move: (n) => { q = n; }, up: () => { const r = rectOf(p, q); if (r.w < 2 && r.h < 2) return; const pad = O.line + 2; paintVia('Shape', { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }, (g) => { path(g, (v) => v); if (O.filled && O.shape !== 'line') { g.fillStyle = fg; g.fill(); } else { g.strokeStyle = fg; g.lineWidth = O.line; g.lineCap = 'round'; g.stroke(); } }, O.opacity / 100); },
        draw: (g) => dash(g, (c) => path(c, V)) }; } },
    hand: {}, zoom: { down: (p, e) => { const v = V(p); zoomAt(v[0], v[1], e.altKey ? 1 / 1.5 : 1.5); return null; } },
  };
  const setTool = (t) => { if (!/^(move|hand|zoom)$/.test(t)) firstHide(); if (poly) poly = null; if (crop && t !== 'crop') crop = null; tool = t; if (root) { root.querySelectorAll('.pe-tools button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); oc.style.cursor = t === 'hand' ? 'grab' : t === 'move' ? 'move' : t === 'text' ? 'text' : t === 'zoom' ? 'zoom-in' : 'crosshair'; } ui.opts(); overlay(); };
  const onDown = (e) => {
    if (!D) return;
    try { oc.setPointerCapture(e.pointerId); } catch (er) { /* a made-up pointer in a test */ }
    if (e.button === 1 || space || tool === 'hand') { drag = { pan: true, sx: e.clientX, sy: e.clientY, x: view.x, y: view.y }; return; }
    if (e.button !== 0) return;
    const p = pt(e);
    if (pend && tool !== 'zoom') return CC.toast('Apply or cancel the change on the right first.');
    if (xf) { drag = xfDown(p, e); return; }
    const t = TOOLS[tool]; drag = (t.down && t.down(p, e)) || null;
  };
  const onMove = (e) => {
    if (!D) return;
    hover = pt(e);
    if (drag && drag.pan) { view.x = drag.x + e.clientX - drag.sx; view.y = drag.y + e.clientY - drag.sy; return viewChanged(); }
    if (drag && drag.move) drag.move(hover, e);
    if (drag || poly || RING.has(tool)) overlay();
  };
  const onUp = (e) => { const d = drag; drag = null; if (d && d.up) d.up(pt(e), e); overlay(); };
  const onWheel = (e) => { e.preventDefault(); const r = oc.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.01)); else { view.x -= e.deltaX; view.y -= e.deltaY; viewChanged(); } };

  // ---------- files ----------
  const loadImg = (s) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that picture.')); i.src = s; });
  const fileImg = async (f) => { const u = URL.createObjectURL(f); try { return await loadImg(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 4000); } };
  const allSheets = () => { const all = new Set(); if (D) { for (const c of sheets(D)) all.add(c); } for (const en of H.list) if (en.kind === 'state') { for (const c of sheets(en.before)) all.add(c); for (const c of sheets(en.after)) all.add(c); } return all; };
  const setDoc = (d) => {
    firstHide(); settle(); for (const c of allSheets()) free(c);
    H.list = []; H.pos = 0; H.bytes = 0; thumbs.clear(); stale.clear(); selEdge = null; src = null;
    D = d; fit(); refresh();
  };
  const fitSize = (w, h) => { const k = Math.min(1, MAXSIDE / Math.max(w, h), Math.sqrt(MAXPIX / (w * h))); if (k < 1) CC.toast('That picture is very large, so it was opened a little smaller.', 5000); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };
  const openImage = async (from, name) => {
    const im = from instanceof Blob ? await fileImg(from) : await loadImg(from), [w, h] = fitSize(im.naturalWidth, im.naturalHeight);
    const d = newDoc(w, h, String(name || 'Picture').replace(/\.[a-z0-9]+$/i, ''), null);
    cx(d.layers[0].cv).drawImage(im, 0, 0, w, h); setDoc(d);
  };
  const placeImage = async (from, name) => {
    const im = from instanceof Blob ? await fileImg(from) : await loadImg(from), k = Math.min(1, D.w / im.naturalWidth, D.h / im.naturalHeight), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const L = newLayer(String(name || 'Picture').replace(/\.[a-z0-9]+$/i, ''), 'pixel', w, h); cx(L.cv).drawImage(im, 0, 0, w, h); L.x = Math.round((D.w - w) / 2); L.y = Math.round((D.h - h) / 2);
    addLayer(L, 'Add a picture');
  };
  const projectText = () => JSON.stringify({ format: 'epic-photo', v: 1, name: D.name, w: D.w, h: D.h, active: D.active,
    layers: D.layers.map((l) => ({ id: l.id, name: l.name, kind: l.kind, x: l.x, y: l.y, visible: l.visible, opacity: l.opacity, blend: l.blend, lock: l.lock, maskOn: l.maskOn, clip: l.clip || undefined, fx: l.fx, adj: l.adj, text: l.text, png: l.cv ? l.cv.toDataURL('image/png') : null, mask: l.mask ? l.mask.toDataURL('image/png') : null })) });
  const openProject = async (text, path) => {
    const j = JSON.parse(text); if (!j || j.format !== 'epic-photo' || !Array.isArray(j.layers)) throw new Error('That is not an EPIC photo project.');
    const d = { name: j.name || 'Picture', w: j.w, h: j.h, layers: [], active: j.active, target: 'cv', sel: null, path: path || null, dirty: false };
    const sheetOf = async (u) => { if (!u) return null; const im = await loadImg(u), c = mk(im.naturalWidth, im.naturalHeight); cx(c).drawImage(im, 0, 0); return c; };
    for (const l of j.layers) d.layers.push({ id: l.id || CC.uid('L'), name: l.name || 'Layer', kind: l.kind || 'pixel', x: l.x || 0, y: l.y || 0, visible: l.visible !== false, opacity: l.opacity == null ? 1 : l.opacity, blend: l.blend || 'source-over', lock: !!l.lock, maskOn: l.maskOn !== false, clip: !!l.clip, fx: l.fx || null, adj: l.adj, text: l.text, cv: await sheetOf(l.png), mask: await sheetOf(l.mask) });
    if (!d.layers.some((l) => l.id === d.active)) d.active = d.layers[d.layers.length - 1].id;
    setDoc(d);
  };
  const saveProject = async (as) => {
    const text = projectText();
    if (D.path && !as && CC.Host.kind) { await CC.Save.toPath(D.path, text); D.dirty = false; ui.top(); CC.toast('Saved.'); return true; }
    const a = await CC.Save.ask({ heading: 'Save photo project', name: D.name, formats: [{ key: 'epicphoto', label: 'EPIC photo project', ext: 'epicphoto', hint: 'Keeps every layer, so you can carry on later' }] });
    if (!a) return false;
    const p = await CC.Save.put({ name: a.name + '.epicphoto', data: text, place: a.place, mime: 'application/json' });
    if (!p) return false;
    D.name = a.name; if (CC.Host.kind) D.path = p; D.dirty = false; ui.top(); CC.toast('Saved.');
    return true;
  };
  const canWebp = () => { try { return mk(1, 1).toDataURL('image/webp').startsWith('data:image/webp'); } catch (e) { return false; } };
  const exportPic = async () => {
    const fm = [{ key: 'png', label: 'PNG', ext: 'png', hint: 'Sharp, keeps see-through parts' }, { key: 'jpeg', label: 'JPEG', ext: 'jpg', hint: 'Small file for photos' }];
    if (canWebp()) fm.push({ key: 'webp', label: 'WebP', ext: 'webp', hint: 'Small file for the web' });
    const a = await CC.Save.ask({ heading: 'Export picture', name: D.name, formats: fm }); if (!a) return;
    const f = fm.find((x) => x.key === a.fmt), c = flat();
    if (a.fmt === 'jpeg') { const g = cx(c); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
    const blob = await CC.canvasToBlob(c, 'image/' + a.fmt, 0.92); free(c);
    const p = await CC.Save.put({ name: a.name + '.' + f.ext, data: blob, place: a.place, mime: 'image/' + a.fmt });
    if (p) CC.toast('Picture saved.');
  };
  const toPage = async () => {
    const c = flat(), png = c.toDataURL('image/png'), E = CC.E; free(c);
    const id = await CC.I.addAsset(png, D.name, null, E.doc), na = E.doc.assets[id], n = fromNode && E.doc.pages.some((pg) => (pg.nodes || []).includes(fromNode)) ? fromNode : null;
    D.dirty = false; S.close(true);
    if (CC.UI.mode !== 'design') CC.UI.setMode('design');
    if (n) { const mx = n.x + n.w / 2, my = n.y + n.h / 2, w = n.w, h = w * (na.h / na.w); n.asset = id; n.w = w; n.h = h; n.x = mx - w / 2; n.y = my - h / 2; n.fit = { zoom: 1, fx: 0.5, fy: 0.5 }; E.commit(); CC.UI.renderInspector(); }
    else CC.I.placeAsset(id);
    CC.toast('Your picture is on the page.');
  };
  const isBlank = () => !H.list.length && D.layers.length === 1 && !D.dirty;
  const openDialog = async () => { const f = await CC.pickFiles('image/*,.epicphoto,.heic', true); if (f.length) openFiles(f); };
  const openFiles = async (files) => {
    for (const f of files) {
      try {
        if (/\.epicphoto$/i.test(f.name)) { if (!(await okToReplace())) return; await openProject(await f.text(), f.path || null); }
        else if (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|heic|tiff?)$/i.test(f.name)) {
          const blank = isBlank();
          const how = blank ? 'new' : await CC.UI.modal('Open this picture how?', el('p', { class: 'hint' }, 'As a new picture (what is open now closes), or as a new layer on top of this one.'), [['Cancel', null], ['As a layer', 'layer'], ['As a new picture', 'new', 'accent']]);
          if (how === 'new') { if (!(await okToReplace())) return; await openImage(f, f.name); } else if (how === 'layer') await placeImage(f, f.name);
        } else if (/\.(pdf|docx?|docm|dot[xm]|rtf|odt|txt|md|pptx|epic)$/i.test(f.name)) {
          // not a picture: it belongs in the main window (the photo editor closes first, asking if there are changes)
          if (await S.close()) await CC.I.files(files.slice(files.indexOf(f)));
          return;
        } else CC.toast('The photo editor opens pictures and EPIC photo projects.', 4500);
      } catch (e) { console.error(e); CC.toast(e.message || String(e), 5000); }
    }
  };
  const okToReplace = async () => !D || !D.dirty || (await CC.UI.modal('Replace this picture?', el('p', { class: 'hint' }, 'This picture has changes that are not saved.'), [['Cancel', null], ['Replace', 'go', 'accent']])) === 'go';
  const doCopy = (merged) => {
    const L = active(); if (!merged && (!L || !L.cv)) return false;
    const c = merged ? flat() : flat([Object.assign({}, L, { opacity: 1, blend: 'source-over', visible: true, fx: null })]);
    if (D.sel) { const g = cx(c); g.globalCompositeOperation = 'destination-in'; g.drawImage(D.sel.cv, 0, 0); }
    const b = FX.bounds(cx(c).getImageData(0, 0, D.w, D.h)); if (!b) { free(c); return false; }
    const out = mk(b.w, b.h); cx(out).putImageData(cx(c).getImageData(b.x, b.y, b.w, b.h), 0, 0); free(c);
    if (clip) free(clip.cv); clip = { cv: out, x: b.x, y: b.y };
    if (CC.Host.kind && !window.EPIC_TEST) CC.Host.call('copyImage', { b64: out.toDataURL('image/png').split(',')[1] }).catch(() => {});
    return true;
  };
  const doPaste = () => { if (!clip) return CC.toast('Nothing copied yet. To bring in a picture copied elsewhere, press ⌘V or Ctrl+V.', 4500); const L = newLayer('Pasted', 'pixel', clip.cv.width, clip.cv.height); cx(L.cv).putImageData(cx(clip.cv).getImageData(0, 0, clip.cv.width, clip.cv.height), 0, 0); L.x = clip.x; L.y = clip.y; addLayer(L, 'Paste'); };
  const onPaste = (e) => {
    if (!root || document.querySelector('.modal-back')) return;
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) { e.stopPropagation(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    const it = [...((e.clipboardData && e.clipboardData.items) || [])].find((i) => i.kind === 'file' && /^image\//.test(i.type)), f = it && it.getAsFile();
    if (f) placeImage(f, 'Pasted').catch((er) => CC.toast(er.message || String(er))); else doPaste();
  };

  // ---------- small dialogs ----------
  const askNums = (title, fields, extra) => {
    const ins = fields.map((f) => el('input', { class: 'wide-in', type: 'number', min: f.min, max: f.max, step: f.step || 1, value: f.value }));
    const body = el('div', {}, fields.map((f, i) => el('label', { class: 'prow' }, el('span', {}, f.label), ins[i])), extra ? extra(ins) : null);
    return CC.UI.modal(title, body, [['Cancel', null], ['OK', () => ins.map((i, k) => clamp(+i.value || 0, fields[k].min, fields[k].max)), 'accent']]);
  };
  const sizeDialog = async () => {
    let keep = true; const r = D.w / D.h;
    const v = await askNums('Picture size', [{ label: 'Width', value: D.w, min: 1, max: MAXSIDE }, { label: 'Height', value: D.h, min: 1, max: MAXSIDE }], (ins) => { ins[0].oninput = () => { if (keep) ins[1].value = Math.round(ins[0].value / r) || 1; }; ins[1].oninput = () => { if (keep) ins[0].value = Math.round(ins[1].value * r) || 1; }; return CC.UI.h.check('Keep the shape', true, (on) => { keep = on; }); });
    if (v) resizeDoc(v[0], v[1]);
  };
  const canvasDialog = async () => {
    let ax = 0.5, ay = 0.5; const grid = el('div', { class: 'pe-anchor' });
    const draw = () => { grid.innerHTML = ''; for (const y of [0, 0.5, 1]) for (const x of [0, 0.5, 1]) grid.appendChild(el('button', { class: x === ax && y === ay ? 'on' : '', title: 'Keep the picture here', onclick: () => { ax = x; ay = y; draw(); } })); };
    draw();
    const v = await askNums('Canvas size', [{ label: 'Width', value: D.w, min: 1, max: MAXSIDE }, { label: 'Height', value: D.h, min: 1, max: MAXSIDE }], () => el('div', {}, el('p', { class: 'hint' }, 'Makes the page larger or smaller without stretching the picture. Pick where the picture stays:'), grid));
    if (v) canvasSize(v[0], v[1], ax, ay);
  };
  const newDialog = async () => {
    let fill = '#ffffff'; const sizes = [['Photo', 1600, 1200], ['Square', 1080, 1080], ['Wide', 1920, 1080], ['Tall', 1080, 1920], ['Large print', 3000, 2000]];
    const v = await askNums('New picture', [{ label: 'Width', value: 1600, min: 1, max: MAXSIDE }, { label: 'Height', value: 1200, min: 1, max: MAXSIDE }], (ins) => el('div', {},
      el('div', { class: 'pgrid' }, sizes.map(([n, w, h]) => el('button', { class: 'btn small', onclick: () => { ins[0].value = w; ins[1].value = h; } }, n, el('small', { class: 'no-t' }, ` ${w} × ${h}`)))),
      CC.UI.h.check('See-through background', false, (on) => { fill = on ? null : '#ffffff'; })));
    if (!v || !(await okToReplace())) return;
    if (v[0] * v[1] > MAXPIX) return CC.toast('That is larger than this editor can hold (24 million pixels).', 5000);
    setDoc(newDoc(v[0], v[1], 'Untitled picture', fill));
  };

  // ---------- the first screen ----------
  // Shown over the canvas when the editor opens with nothing in it. It goes away for good as soon as there is work:
  // a picture opened, pasted or dropped, a new picture made, a tool that changes the picture chosen, or any step in
  // the history. Its only listeners are on its own buttons, so they go with it.
  const firstHide = () => { if (first) { first.remove(); first = null; } };
  // A button cannot send a real paste, so it asks the clipboard for a picture. Where that is not allowed, the keys still work.
  const pasteButton = async () => {
    let f = null;
    try { for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => /^image\//.test(x)); if (t) { f = await it.getType(t); break; } } }
    catch (e) { return CC.toast('Press ⌘V or Ctrl+V to paste your picture.', 5000); }
    if (!first) return;   // something else was opened, or the editor was closed, in the meantime
    if (!f) return CC.toast('There is no picture on the clipboard. Copy one first.', 4500);
    try { await placeImage(f, 'Pasted'); } catch (e) { CC.toast(e.message || String(e), 5000); }
  };
  const firstShow = () => {
    firstHide();
    const choice = (cls, d, label, fn) => el('button', { type: 'button', class: 'pe-first-b' + cls, onclick: fn }, ico(d), el('span', {}, label));
    const open = choice(' main', 'M2.5 15.500V5h5l1.500 2h8.500v8.500zM10 13.500V9.500M8 11.300l2-2 2 2', 'Open a photo…', openDialog);
    first = el('div', { class: 'pe-first' }, el('section', { class: 'pe-first-card', 'aria-label': 'Open a photo to start' },
      el('span', { class: 'pe-first-art' }, ico('M2.500 4h15v12h-15zM2.500 13.500l4.500-4.500 3.500 3.500 2.500-2.500 4.500 4M13 7.200h.01')),
      el('h2', {}, 'Open a photo to start'), open,
      choice('', 'M7 4H4.500v13h11V4H13M7 2.500h6v3H7zM7.500 10h5M7.500 13h5', 'Paste from the clipboard', pasteButton),
      choice('', 'M5 2.500h7l3.500 3.500v11.500H5zM12 2.500V6h3.500M10.200 9v5M7.700 11.500h5', 'Start with a blank picture', newDialog),
      el('p', { class: 'pe-first-drop' }, 'or drop a picture anywhere here')));
    stage.appendChild(first); open.focus({ preventScroll: true });
  };
  const ask1 = async (title, label, value, min, max, fn) => { const v = await askNums(title, [{ label, value, min, max }]); if (v) fn(v[0]); };

  // ---------- the window ----------
  const h = () => CC.UI.h;
  const ico = (d, dashed) => el('span', { class: 'pe-ico no-t', 'aria-hidden': 'true', html: `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"${dashed ? ' stroke-dasharray="2.4 2.4"' : ''}><path d="${d}"/></svg>` });
  const TOOLBAR = [
    ['move', 'Move a layer (V)', 'v', 'M10 2v16M2 10h16M10 2L7.5 5M10 2l2.5 3M10 18l-2.5-3M10 18l2.5-3M2 10l3-2.5M2 10l3 2.5M18 10l-3-2.5M18 10l-3 2.5'],
    ['rect', 'Select a box (M)', 'm', 'M3 4h14v12H3z', 1], ['oval', 'Select an oval', '', 'M10 4c4.4 0 7 2.7 7 6s-2.6 6-7 6-7-2.7-7-6 2.6-6 7-6z', 1],
    ['lasso', 'Select freehand (L)', 'l', 'M4 9c0-3 3-5 6.5-5S17 6 17 9s-3 5-6.5 5c-1.2 0-2.3-.2-3.3-.6M7 13.5c-.6 1.6-1.5 2.9-3 4'], ['poly', 'Select with straight edges', '', 'M3 15L6 5l8-2 3 8-6 6z', 1],
    ['wand', 'Magic select: areas of one colour (W)', 'w', 'M4 17l9-9M12 3v3M17 8h-3M15.5 4.5l-1.8 1.8M16 12l-1.5-1.5M9 4.5L10.500 6'],
    ['obj', 'Select an object: drag a box around it', '', 'M3 6V3h3M14 3h3v3M17 14v3h-3M6 17H3v-3M10 6.500a3.500 3.500 0 110 7 3.500 3.500 0 010-7z'],
    ['crop', 'Crop (C)', 'c', 'M6 2v12h12M2 6h12v12'], ['pick', 'Pick a colour from the picture (I)', 'i', 'M12 4l4 4M13.5 5.5l-8 8-1.5 3 3-1.5 8-8M14 2.500L17.500 6'],
    ['brush', 'Brush (B)', 'b', 'M16.5 3.5l-8 8M8.500 11.500c-2.500 0-3 2-3.200 3.600-.1.9-.7 1.600-1.600 1.900 3 .7 6.300-.6 6.300-3.500'], ['pencil', 'Pencil: hard edge (N)', 'n', 'M4 16l1-4 9-9 3 3-9 9zM12.500 4.500l3 3'],
    ['eraser', 'Eraser (E)', 'e', 'M8 16l-4.500-4.500 8-8 6 6L11 16zM8 16h9M7 8l5.500 5.500'], ['fill', 'Fill an area with colour (G)', 'g', 'M4 11l6-6 6 6-5 5a1.400 1.400 0 01-2 0zM10 5V2.500M4 11h12'],
    ['grad', 'Gradient: drag a line', '', 'M3 4h14v12H3zM3 16L15 4M7 16L17 6M11 16l6-6M3 12l8-8'],
    ['clone', 'Copy stamp: paint with another part of the picture (S)', 's', 'M7 3h6l-1 6h3.500c.8 0 1.500.7 1.500 1.500V13H3v-2.500C3 9.700 3.700 9 4.500 9H8zM3 16.500h14'],
    ['heal', 'Heal: remove spots and marks (J)', 'j', 'M4.200 11.800l7.600-7.600a2.800 2.800 0 014 4l-7.600 7.600a2.800 2.800 0 01-4-4zM8.500 8.500l3 3'],
    ['dodge', 'Lighten brush (O)', 'o', 'M8 3a4.500 4.500 0 110 9 4.500 4.500 0 010-9zM11.200 10.700L17 17'], ['burn', 'Darken brush', '', 'M10 2c1 3 4 4.500 4 8.500a4 4 0 01-8 0c0-1.500.6-2.500 1.500-3.500.2 1 .8 1.800 1.500 2 0-2.500.3-4.500 1-7z'],
    ['sponge', 'Colour sponge: more or less colour', '', 'M3 7c0-1.700 1.300-3 3-3h8c1.700 0 3 1.300 3 3v6c0 1.700-1.300 3-3 3H6c-1.700 0-3-1.300-3-3zM7 8h.01M11 7.500h.01M13.500 11h.01M8.500 12h.01'],
    ['blurb', 'Blur brush (R)', 'r', 'M10 2.500c3 3.500 5 6 5 9a5 5 0 01-10 0c0-3 2-5.500 5-9z'], ['sharpb', 'Sharpen brush', '', 'M10 3l7 13H3z'],
    ['smudge', 'Smudge: push colour around', '', 'M8 17V8.500a1.500 1.500 0 013 0V12l4.200.9c.8.2 1.300.9 1.200 1.700L16 17M5 6c1-2 3-3 5-3'],
    ['warp', 'Reshape: push, swell or pinch the picture', '', 'M3 6c2.500-2 4.500 2 7 0s4.500-2 7 0M3 10c2.500-3 4.500 3 7 0s4.500-3 7 0M3 14c2.500-2 4.500 2 7 0s4.500-2 7 0'],
    ['text', 'Words (T)', 't', 'M4 5V3.500h12V5M10 3.500v13M7.500 16.500h5'], ['shape', 'Shapes: box, oval, line (U)', 'u', 'M3 3h9v9H3zM13.500 9.200a4.500 4.500 0 11-4.300 4.300'],
    ['hand', 'Move the view (H, or hold Space)', 'h', 'M6 11V5.500a1.200 1.200 0 012.400 0V9m0-4.700a1.200 1.200 0 012.400 0V9m0-3.700a1.200 1.200 0 012.400 0V10m0-2.500a1.200 1.200 0 012.400 0V13c0 2.500-2 4.500-4.600 4.500-2 0-3.300-.8-4.400-2.500L4 11.800c-.6-.9.6-2 1.500-1.200L7 12'],
    ['zoom', 'Zoom: click to go closer, Alt-click to go back (Z)', 'z', 'M8.500 3a5.500 5.500 0 110 11 5.500 5.500 0 010-11zM12.500 12.500L17 17M6 8.500h5M8.500 6v5'],
  ];
  // the short name under each tool; the full title stays as the tooltip
  const TOOLNAMES = { move: 'Move', rect: 'Box', oval: 'Oval', lasso: 'Freehand', poly: 'Straight', wand: 'Magic', obj: 'Object', crop: 'Crop', pick: 'Pick colour', brush: 'Brush', pencil: 'Pencil', eraser: 'Eraser', fill: 'Fill', grad: 'Gradient', clone: 'Stamp', heal: 'Heal',
    dodge: 'Lighten', burn: 'Darken', sponge: 'Sponge', blurb: 'Blur', sharpb: 'Sharpen', smudge: 'Smudge', warp: 'Reshape', text: 'Words', shape: 'Shapes', hand: 'View', zoom: 'Zoom' };
  const fmt = (v) => (Math.abs(v) < 10 && v % 1 ? (+v).toFixed(2) : String(Math.round(v * 10) / 10));
  // rows of sliders, colours and ticks for a set of numbers; pre() runs before a value changes, changed(final) after
  const paramRows = (spec, p, pre, changed) => spec.map((r) => {
    if (r[0] === '#') return el('h4', {}, r[1]);
    const [k, label, a, b, stp] = r;
    if (a === 'color') return el('label', { class: 'prow' }, el('span', {}, label), el('input', { type: 'color', value: p[k], oninput: (e) => { pre(); p[k] = e.target.value; changed(); }, onchange: () => changed(true) }));
    if (a === 'check') return el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!p[k], onchange: (e) => { pre(); p[k] = e.target.checked; changed(); changed(true); } }), label);
    const out = el('output', { class: 'no-t' }, fmt(p[k]));
    return el('label', { class: 'prow' }, el('span', {}, label), el('input', { type: 'range', min: a, max: b, step: stp, value: p[k], oninput: (e) => { pre(); p[k] = +e.target.value; out.textContent = fmt(p[k]); changed(); }, onchange: () => changed(true) }), out);
  });
  let chan = 'rgb';
  const chanSeg = (redo) => h().seg([['rgb', 'All'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']], chan, (v) => { chan = v; redo(); });
  const viewHist = () => { try { return FX.histogram(accX.getImageData(0, 0, acc.width, acc.height)); } catch (e) { return new Uint32Array(256); } };
  const levelsUI = (p, pre, changed, redo) => {
    const a = p[chan], hc = el('canvas', { class: 'photo-hist', width: 256, height: 60 }), hs = viewHist(), g = hc.getContext('2d'), mx = Math.max(1, ...hs);
    g.fillStyle = '#9a9a9a'; for (let i = 0; i < 256; i++) g.fillRect(i, 60 - Math.sqrt(hs[i] / mx) * 60, 1, 60);
    const row = (label, i, min, max, stp) => { const out = el('output', { class: 'no-t' }, fmt(a[i])); return el('label', { class: 'prow' }, el('span', {}, label), el('input', { type: 'range', min, max, step: stp, value: a[i], oninput: (e) => { pre(); a[i] = +e.target.value; if (i === 0 && a[0] > a[2] - 2) a[0] = a[2] - 2; if (i === 2 && a[2] < a[0] + 2) a[2] = a[0] + 2; out.textContent = fmt(a[i]); changed(); }, onchange: () => changed(true) }), out); };
    const auto = () => { pre(); let n = 0, lo = 0, hi = 255; for (const v of hs) n += v; let c = 0; for (let i = 0; i < 256; i++) { c += hs[i]; if (c >= n * 0.005) { lo = i; break; } } c = 0; for (let i = 255; i >= 0; i--) { c += hs[i]; if (c >= n * 0.005) { hi = i; break; } } p.rgb[0] = Math.min(lo, 250); p.rgb[2] = Math.max(hi, p.rgb[0] + 2); changed(); changed(true); redo(); };
    return [chanSeg(redo), hc, row('Black point', 0, 0, 253, 1), row('Midtones', 1, 0.1, 3, 0.01), row('White point', 2, 2, 255, 1), row('Darkest output', 3, 0, 255, 1), row('Lightest output', 4, 0, 255, 1), h().btn('Auto', auto, 'small', 'Stretch the darkest and lightest parts to black and white')];
  };
  const curvesUI = (p, pre, changed, redo) => {
    const N = 232, c = el('canvas', { class: 'pe-curve', width: N, height: N }), g = c.getContext('2d'), hs = viewHist(), mx = Math.max(1, ...hs), pts = () => p[chan];
    let at = -1;
    const draw = () => {
      const k = N / 255; g.clearRect(0, 0, N, N); g.fillStyle = 'rgba(128,128,128,.35)'; for (let i = 0; i < 256; i++) g.fillRect(i * k, N - Math.sqrt(hs[i] / mx) * N, k + 0.5, N);
      g.strokeStyle = 'rgba(128,128,128,.5)'; g.lineWidth = 1; g.beginPath(); for (let q = 1; q < 4; q++) { g.moveTo(q * N / 4, 0); g.lineTo(q * N / 4, N); g.moveTo(0, q * N / 4); g.lineTo(N, q * N / 4); } g.moveTo(0, N); g.lineTo(N, 0); g.stroke();
      const t = FX.curveLut(pts()); g.strokeStyle = chan === 'r' ? '#e5484d' : chan === 'g' ? '#3fb950' : chan === 'b' ? '#4c8dff' : '#f2c661'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 256; i++) g[i ? 'lineTo' : 'moveTo'](i * k, N - t[i] * k); g.stroke();
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1; for (const q of pts()) { g.beginPath(); g.arc(q[0] * k, N - q[1] * k, 4, 0, 7); g.fill(); g.stroke(); }
    };
    const where = (e) => { const r = c.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width * 255, 0, 255), clamp(255 - (e.clientY - r.top) / r.height * 255, 0, 255), e.clientY - r.top < -30 || e.clientY - r.top > r.height + 30]; };
    c.onpointerdown = (e) => { try { c.setPointerCapture(e.pointerId); } catch (er) { /* test */ } const [x, y] = where(e), a = pts(); pre(); at = a.findIndex((q) => Math.hypot(q[0] - x, q[1] - y) < 12); if (at < 0) { a.push([Math.round(x), Math.round(y)]); a.sort((m, n) => m[0] - n[0]); at = a.findIndex((q) => q[0] === Math.round(x) && q[1] === Math.round(y)); } changed(); draw(); };
    c.onpointermove = (e) => { if (at < 0) return; const [x, y] = where(e), a = pts(), q = a[at]; q[1] = Math.round(y); if (at > 0 && at < a.length - 1) q[0] = Math.round(clamp(x, a[at - 1][0] + 1, a[at + 1][0] - 1)); changed(); draw(); };
    c.onpointerup = (e) => { if (at < 0) return; const a = pts(); if (where(e)[2] && at > 0 && at < a.length - 1) a.splice(at, 1); at = -1; changed(); changed(true); draw(); };
    c.ondblclick = (e) => { const [x, y] = where(e), a = pts(), i = a.findIndex((q) => Math.hypot(q[0] - x, q[1] - y) < 12); if (i > 0 && i < a.length - 1) { pre(); a.splice(i, 1); changed(); changed(true); draw(); } };
    draw();
    return [chanSeg(redo), c, el('p', { class: 'hint' }, 'Click the line to add a point and drag it. Drag a point off the chart to remove it.'), h().btn('Reset', () => { pre(); p[chan] = [[0, 0], [255, 255]]; changed(); changed(true); redo(); }, 'small')];
  };
  const paramUI = (def, p, pre, changed, redo) => (def.ui === 'levels' ? levelsUI(p, pre, changed, redo) : def.ui === 'curves' ? curvesUI(p, pre, changed, redo) : paramRows(def.ui, p, pre, changed));
  const FX0 = { shadow: { on: false, color: '#000000', op: 55, blur: 14, dx: 6, dy: 8 }, glow: { on: false, color: '#ffd27a', op: 85, size: 16 }, stroke: { on: false, color: '#ffffff', size: 4 }, tint: { on: false, color: '#c8102e', op: 100 } };
  const fxUI = (L) => {
    const F = () => L.fx || FX0, pre = () => { touch('Layer effects'); if (!L.fx) L.fx = CC.clone(FX0); };
    const changed = (fin) => { inval(); if (fin) { if (!Object.values(L.fx).some((x) => x.on)) L.fx = null; endTouch(); ui.props(); } };
    const part = (key, label, rows) => { const on = F()[key].on; return [el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: on, onchange: (e) => { pre(); L.fx[key].on = e.target.checked; changed(true); } }), label), on ? paramRows(rows, L.fx[key], pre, changed) : null]; };
    return [el('h4', {}, 'Layer effects'),
      part('shadow', 'Shadow', [['color', 'Colour', 'color'], ['op', 'Opacity', 0, 100, 1], ['blur', 'Softness', 0, 80, 1], ['dx', 'Across', -80, 80, 1], ['dy', 'Down', -80, 80, 1]]),
      part('glow', 'Glow', [['color', 'Colour', 'color'], ['op', 'Opacity', 0, 100, 1], ['size', 'Size', 1, 80, 1]]),
      part('stroke', 'Outline', [['color', 'Colour', 'color'], ['size', 'Width', 1, 40, 1]]),
      part('tint', 'Colour wash', [['color', 'Colour', 'color'], ['op', 'Opacity', 0, 100, 1]])];
  };
  const thumbs = new Map(); let tmpT = null;
  const thumbOf = (L, mask) => {
    const key = L.id + (mask ? 'm' : ''); let c = thumbs.get(key);
    if (c && !stale.has(L.id)) return c;
    if (!c) { c = el('canvas', { class: 'pe-thumb', width: 44, height: 32 }); thumbs.set(key, c); }
    const g = c.getContext('2d'), s = Math.min(44 / D.w, 32 / D.h), ox0 = (44 - D.w * s) / 2, oy0 = (32 - D.h * s) / 2, from = mask ? L.mask : L.cv;
    g.clearRect(0, 0, 44, 32);
    if (mask) { tmpT = tmpT || mk(44, 32); const t = cx(tmpT); reset(t); t.clearRect(0, 0, 44, 32); t.drawImage(from, ox0 + L.x * s, oy0 + L.y * s, from.width * s, from.height * s); t.globalCompositeOperation = 'source-in'; t.fillStyle = '#fff'; t.fillRect(0, 0, 44, 32); g.fillStyle = '#000'; g.fillRect(ox0, oy0, D.w * s, D.h * s); g.drawImage(tmpT, 0, 0); }
    else if (from) { g.fillStyle = '#d9d9d9'; g.fillRect(ox0, oy0, D.w * s, D.h * s); g.drawImage(from, ox0 + L.x * s, oy0 + L.y * s, from.width * s, from.height * s); }
    return c;
  };
  const build = () => {
    const H0 = h(), E = (cls, ...k) => el('div', { class: cls }, ...k);
    vc = el('canvas', { class: 'pe-view' }); vx = vc.getContext('2d'); oc = el('canvas', { class: 'pe-over' }); ox = oc.getContext('2d');
    acc = mk(8, 8); accX = cx(acc); VA = cx(mk(8, 8)); VB = cx(mk(8, 8));
    const ck = mk(16, 16), cg = cx(ck); cg.fillStyle = '#fff'; cg.fillRect(0, 0, 16, 16); cg.fillStyle = '#cfcfcf'; cg.fillRect(0, 0, 8, 8); cg.fillRect(8, 8, 8, 8); checker = vx.createPattern(ck, 'repeat');
    const nameEl = el('span', { class: 'pe-name no-t' }), zoomEl = el('button', { class: 'btn small no-t', title: 'Fit the picture in the window', onclick: () => fit() }), undoB = H0.btn('Undo', undo, 'small'), redoB = H0.btn('Redo', redo, 'small');
    const fgIn = el('input', { type: 'color', title: 'Main colour', oninput: (e) => { fg = e.target.value; } }), bgIn = el('input', { type: 'color', title: 'Second colour', oninput: (e) => { bg = e.target.value; } });
    const optBar = E('pe-optbar'), toolBox = el('nav', { class: 'pe-tools' }), propBox = E('pe-props'), layerBox = E('pe-layers'), histBox = E('pe-hist');
    stage = E('pe-stage', vc, oc);
    const menuBtn = (name, items) => el('button', { class: 'pe-menu', onclick: (e) => CC.UI.popMenu(e.currentTarget, items()) }, name);
    const adjItems = () => Object.keys(FX.ADJ).map((k) => [FX.ADJ[k].name + (FX.ADJ[k].ui.length ? '…' : ''), () => startOp('adj', k)]);
    const filItems = () => { const out = []; let grp = ''; for (const k of Object.keys(FX.FIL)) { const f = FX.FIL[k]; if (grp && f.group !== grp) out.push(null); grp = f.group; out.push([f.name + '…', () => startOp('fil', k)]); } return out; };
    const MENUS = [
      ['File', () => [['New picture…', newDialog], ['Open…', openDialog], ['Add a picture as a layer…', async () => { const f = await CC.pickFiles('image/*,.heic', true); for (const x of f) await placeImage(x, x.name).catch((er) => CC.toast(er.message)); }], null,
        ['Save project', () => saveProject(false), '⌘S'], ['Save project as…', () => saveProject(true)], ['Export picture…', exportPic, '⇧⌘E'], ['Copy the whole picture', () => { if (doCopy(true)) CC.toast('Copied.'); }], null, ['Put on the page', toPage], ['Close the photo editor', () => S.close()]]],
      ['Edit', () => [['Undo', undo, '⌘Z'], ['Redo', redo, '⇧⌘Z'], null, ['Cut', () => { if (doCopy(false)) clearSel(); }, '⌘X'], ['Copy', () => doCopy(false), '⌘C'], ['Copy all layers', () => doCopy(true), '⇧⌘C'], ['Paste', doPaste, '⌘V'], null,
        ['Fill with the main colour', () => fillAll(fg), '⌥⌫'], ['Clear', clearSel, '⌫'], ['Outline the selection…', () => ask1('Outline the selection', 'Width', 4, 1, 60, outlineSel)], ['Fill from the surroundings', fillAround, '⇧⌫'], null, ['Transform the layer', xfStart, '⌘T']]],
      ['Picture', () => [['Picture size…', sizeDialog], ['Canvas size…', canvasDialog], ['Crop to the selection', () => (D.sel ? cropTo(D.sel.box) : CC.toast('Select something first.'))], ['Trim empty edges', trim], null,
        ['Rotate right', () => docMatrix('Rotate right', [0, 1, -1, 0, D.h, 0], true)], ['Rotate left', () => docMatrix('Rotate left', [0, -1, 1, 0, 0, D.w], true)], ['Turn upside down', () => docMatrix('Turn upside down', [-1, 0, 0, -1, D.w, D.h])],
        ['Flip left to right', () => docMatrix('Flip left to right', [-1, 0, 0, 1, D.w, 0])], ['Flip top to bottom', () => docMatrix('Flip top to bottom', [1, 0, 0, -1, 0, D.h])]]],
      ['Adjust', adjItems],
      ['Layer', () => [['New layer', () => addLayer(newLayer('Layer')), '⇧⌘N'], ['Copy the selection to a new layer', () => layerFromSel(false), '⌘J'], ['Cut the selection to a new layer', () => layerFromSel(true), '⇧⌘J'], ['Duplicate layer', dupLayer], ['Delete layer', delLayer], ['Rename layer…', renameLayer], null,
        ['Remove the background', removeBg], ['Clip to the layer below', toggleClip, '⌥⌘G'], null,
        ['Add a mask', () => addMask(false)], ['Mask from the selection', () => addMask(true)], ['Invert mask', invertMask], ['Apply mask', () => dropMask(true)], ['Remove mask', () => dropMask(false)], null,
        ['Merge down', mergeDown, '⌘E'], ['Merge visible', () => flatten(true)], ['Flatten', () => flatten(false)], ['Turn into pixels', rasterize], null,
        ['Bring forward', () => moveLayer(1), '⌘]'], ['Send back', () => moveLayer(-1), '⌘['], ['To the top', () => moveLayer('top')], ['To the bottom', () => moveLayer('bottom')], null,
        ['Flip layer left to right', () => layerMatrix('Flip layer', (c0) => [-1, 0, 0, 1, 2 * c0, 0])], ['Flip layer top to bottom', () => layerMatrix('Flip layer', (c0, c1) => [1, 0, 0, -1, 0, 2 * c1])], ['Rotate layer right', () => layerMatrix('Rotate layer', (c0, c1) => [0, 1, -1, 0, c0 + c1, c1 - c0])]]],
      ['Select', () => [['Select all', selAll, '⌘A'], ['Deselect', deselect, '⌘D'], ['Invert selection', selInvert, '⇧⌘I'], null, ['Select subject', selSubject], ['Select sky', selSky], ['Select the layer’s shape', selFromLayer], null,
        ['Feather…', () => ask1('Feather', 'Softness', 8, 1, 250, (n) => selChange('Feather', (m) => feather(m, n)))], ['Grow…', () => ask1('Grow selection', 'By', 4, 1, 200, (n) => selGrow(n))], ['Shrink…', () => ask1('Shrink selection', 'By', 4, 1, 200, (n) => selGrow(-n))]]],
      ['Filter', filItems],
      ['View', () => [['Zoom in', () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.5), '⌘+'], ['Zoom out', () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1 / 1.5), '⌘−'], ['Fit the picture', () => fit(), '⌘0'], ['Actual size', () => fit(true), '⌘1']]],
    ];
    root = el('div', { class: 'pe' },
      el('header', { class: 'pe-top cut-top' }, el('span', { class: 'seal no-t', 'aria-hidden': 'true' }, 'P'), el('h2', {}, 'Photo editor'), E('pe-menus', MENUS.map(([n, it]) => menuBtn(n, it))), nameEl, el('span', { class: 'spacer' }),
        undoB, redoB, zoomEl, H0.btn('Put on the page', toPage, 'small', 'Place this picture on the current design page'), H0.btn('Export…', exportPic, 'accent small', 'Save a PNG, JPEG or WebP picture'), H0.btn('Close', () => CC.Win.home(), 'small')),
      optBar,
      E('pe-mid', toolBox, stage, el('aside', { class: 'pe-side cut-props' },
        E('pe-colors', el('label', { class: 'pe-sw' }, fgIn), el('label', { class: 'pe-sw two' }, bgIn), H0.btn('⇄', () => { const t = fg; fg = bg; bg = t; ui.top(); }, 'small', 'Swap the two colours (X)'), H0.btn('◐', () => { fg = '#000000'; bg = '#ffffff'; ui.top(); }, 'small', 'Black and white (D)')),
        propBox, el('h3', {}, 'Layers'), layerBox, el('h3', {}, 'History'), histBox)));
    for (const [k, title, , d, dashed] of TOOLBAR) toolBox.appendChild(el('button', { 'data-t': k, title, 'aria-label': title, class: k === tool ? 'on' : '', onclick: () => setTool(k) }, ico(d, dashed), el('span', { class: 'pe-tname' }, TOOLNAMES[k])));

    ui.top = () => { if (!root || !D) return; nameEl.textContent = `${D.dirty ? '• ' : ''}${D.name} · ${D.w} × ${D.h}`; zoomEl.textContent = Math.round(view.z * 100) + '%'; undoB.disabled = !H.pos; redoB.disabled = H.pos >= H.list.length; fgIn.value = fg; bgIn.value = bg; };
    ui.opts = () => {
      if (!root || !D) return;
      optBar.innerHTML = '';
      const add = (...k) => optBar.append(...k.filter(Boolean));
      const sl = (label, key, min, max, stp = 1) => { const out = el('output', { class: 'no-t' }, String(O[key])); return el('label', { class: 'pe-sl' }, el('span', {}, label), el('input', { type: 'range', min, max, step: stp, value: O[key], oninput: (e) => { O[key] = +e.target.value; out.textContent = String(O[key]); overlay(); } }), out); };
      const sg = (key, opts) => H0.seg(opts, O[key], (v) => { O[key] = v; ui.opts(); }), ckb = (label, key) => H0.check(label, O[key], (v) => { O[key] = v; });
      const tip = (t) => el('span', { class: 'hint' }, t);
      if (xf) return add(el('b', {}, 'Transform'), tip('Drag inside to move, a corner to resize (Shift: stretch freely), outside to turn.'), H0.btn('Apply', () => xfEnd(true), 'accent small'), H0.btn('Cancel', () => xfEnd(false), 'small'));
      const selOpts = () => add(sg('selMode', [['new', 'New'], ['add', 'Add'], ['sub', 'Take away'], ['int', 'Overlap']]), sl('Soft edge', 'feather', 0, 100), D.sel ? H0.btn('Deselect', deselect, 'small') : null);
      switch (tool) {
        case 'move': add(tip('Drag to move the layer. Arrow keys nudge it.'), H0.btn('Transform…', xfStart, 'small', 'Resize and turn the layer')); break;
        case 'rect': case 'oval': case 'lasso': selOpts(); break;
        case 'poly': selOpts(); add(tip('Click each corner. Click the first one again, or press Return, to finish.')); break;
        case 'wand': selOpts(); add(sl('Tolerance', 'tol', 0, 160), ckb('Only touching areas', 'contig'), ckb('Look at all layers', 'all')); break;
        case 'obj': selOpts(); add(tip('Drag a box around one thing. What stands out from its surroundings is selected.')); break;
        case 'warp': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Strength', 'strength', 1, 100), sg('warp', [['push', 'Push'], ['swell', 'Swell'], ['pinch', 'Pinch']])); break;
        case 'crop': add(el('label', { class: 'pe-sl' }, el('span', {}, 'Shape'), el('select', { class: 'no-t', onchange: (e) => { O.ratio = e.target.value; } }, Object.keys(RATIOS).map((k) => el('option', { value: k, selected: k === O.ratio }, k === 'free' ? 'Free' : k)))), crop ? el('span', { class: 'no-t' }, `${crop.w} × ${crop.h}`) : tip('Drag a box over the part to keep.'), crop ? tip('Drag an edge or a corner to change the box, the inside to move it.') : null, crop ? H0.btn('Crop', () => cropTo(crop), 'accent small') : null, crop ? H0.btn('Cancel', () => { crop = null; overlay(); ui.opts(); }, 'small') : null); break;
        case 'pick': add(tip('Click the picture to take its colour. Alt-click sets the second colour.')); break;
        case 'brush': case 'eraser': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Opacity', 'opacity', 1, 100), sl('Flow', 'flow', 1, 100)); break;
        case 'pencil': add(sl('Size', 'size', 1, 600), sl('Opacity', 'opacity', 1, 100)); break;
        case 'fill': add(sl('Tolerance', 'tol', 0, 160), sl('Opacity', 'opacity', 1, 100), ckb('Only touching areas', 'contig'), ckb('Look at all layers', 'all')); break;
        case 'grad': add(sg('grad', [['linear', 'Straight'], ['radial', 'Round']]), sg('gradTo', [['bg', 'To the second colour'], ['clear', 'To see-through']]), sl('Opacity', 'opacity', 1, 100)); break;
        case 'clone': case 'heal': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Opacity', 'opacity', 1, 100), tip('Hold Alt (Option) and click the spot to copy from first.')); break;
        case 'dodge': case 'burn': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Strength', 'strength', 1, 100), sg('range', [['sh', 'Shadows'], ['mid', 'Midtones'], ['hi', 'Highlights']])); break;
        case 'sponge': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Strength', 'strength', 1, 100), sg('sponge', [['less', 'Less colour'], ['more', 'More colour']])); break;
        case 'blurb': case 'sharpb': case 'smudge': add(sl('Size', 'size', 1, 600), sl('Hardness', 'hard', 0, 100), sl('Strength', 'strength', 1, 100)); break;
        case 'text': add(tip('Click the picture to add words. Change them on the right.')); break;
        case 'shape': add(sg('shape', [['rect', 'Box'], ['oval', 'Oval'], ['line', 'Line']]), ckb('Filled', 'filled'), sl('Line width', 'line', 1, 80), sl('Opacity', 'opacity', 1, 100)); break;
        default: add(H0.btn('Fit the picture', () => fit(), 'small'), H0.btn('Actual size', () => fit(true), 'small'));
      }
    };
    ui.props = () => {
      if (!root || !D) return;
      propBox.innerHTML = '';
      const L = active(), add = (...k) => propBox.append(...k.flat(3).filter(Boolean));
      if (pend) {
        const none = () => {};
        return add(el('h3', {}, pend.def.name), paramUI(pend.def, pend.p, none, () => setLive(), ui.props), el('div', { class: 'btnrow' }, H0.btn('Apply', () => endOp(true), 'accent small'), H0.btn('Cancel', () => endOp(false), 'small')), D.sel ? el('p', { class: 'hint' }, 'Only the selected part will change.') : null);
      }
      if (!L) return;
      if (L.kind === 'adjust') { const def = FX.ADJ[L.adj.type]; return add(el('h3', {}, def.name), paramUI(def, L.adj.p, () => touch('Change adjustment'), (fin) => { inval(); if (fin) endTouch(); }, ui.props), el('p', { class: 'hint' }, 'This adjustment changes every layer under it and can be altered at any time.')); }
      if (L.kind === 'text') {
        const t = L.text, ch = (fn) => (e) => { touch('Change words'); fn(e); renderText(L); inval(); }, fonts = Object.keys(CC.FONT_FALLBACK || { 'Helvetica Neue': 1 });
        add(el('h3', {}, 'Words'), el('textarea', { class: 'wide-in', rows: 3, spellcheck: 'false', oninput: ch((e) => { t.str = e.target.value; }), onchange: endTouch }, t.str),
          el('label', { class: 'prow' }, el('span', {}, 'Font'), el('select', { class: 'wide-in no-t', onchange: (e) => { ch(() => { t.font = e.target.value; O.font = t.font; })(e); endTouch(); } }, fonts.map((f) => el('option', { value: f, selected: f === t.font }, f)))),
          paramRows([['size', 'Size', 6, 600, 1], ['lh', 'Line spacing', 0.7, 3, 0.05], ['color', 'Colour', 'color'], ['bold', 'Bold', 'check'], ['italic', 'Italic', 'check']], t, () => touch('Change words'), (fin) => { renderText(L); inval(); if (fin) endTouch(); }),
          H0.seg([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], t.align, (v) => { ch(() => { t.align = v; })(); endTouch(); ui.props(); }));
      }
      add(fxUI(L));
    };
    ui.layers = () => {
      if (!root || !D) return;
      layerBox.innerHTML = '';
      const L0 = active();
      if (L0) layerBox.append(el('div', { class: 'pe-lhead' },
        el('select', { title: 'How this layer mixes with the ones below', onchange: (e) => { const done = begin('Blend mode'); L0.blend = e.target.value; done(); inval(); } }, BLENDS.map(([v, n]) => el('option', { value: v, selected: v === L0.blend }, n))),
        el('label', { class: 'pe-sl' }, el('span', {}, 'Opacity'), el('input', { type: 'range', min: 0, max: 100, value: Math.round(L0.opacity * 100), oninput: (e) => { touch('Layer opacity'); L0.opacity = +e.target.value / 100; inval(); }, onchange: endTouch }))));
      for (const L of D.layers.slice().reverse()) {
        const pickL = (tg) => () => { D.active = L.id; D.target = tg; ui.layers(); ui.props(); };
        layerBox.append(el('div', { class: 'pe-layer' + (L.id === D.active ? ' on' : '') + (L.visible ? '' : ' hid') + (L.clip ? ' clipped' : ''), onclick: pickL('cv') },
          L.clip ? el('span', { class: 'pe-clip no-t', title: 'Shows only where the layer below is solid' }, '↳') : null,
          el('button', { class: 'pe-eye', title: 'Show or hide', onclick: (e) => { e.stopPropagation(); const done = begin(L.visible ? 'Hide layer' : 'Show layer'); L.visible = !L.visible; done(); inval(); ui.layers(); } }, L.visible ? '●' : '○'),
          L.kind === 'adjust' ? el('span', { class: 'pe-thumb adj no-t' }, '◐') : el('span', { class: 'pe-tw' + (L.id === D.active && D.target === 'cv' ? ' tg' : '') }, thumbOf(L, false)),
          L.mask ? el('span', { class: 'pe-tw' + (L.id === D.active && D.target === 'mask' ? ' tg' : ''), title: 'The mask: paint black to hide, white to show', onclick: (e) => { e.stopPropagation(); pickL('mask')(); } }, thumbOf(L, true)) : null,
          el('span', { class: 'pe-lname no-t', ondblclick: renameLayer }, L.name),
          L.kind === 'text' ? el('span', { class: 'pe-tag no-t' }, 'T') : null, L.fx ? el('span', { class: 'pe-tag no-t' }, 'fx') : null,
          el('button', { class: 'pe-eye', title: 'Lock or unlock', onclick: (e) => { e.stopPropagation(); L.lock = !L.lock; ui.layers(); } }, L.lock ? '🔒' : '·')));
      }
      stale.clear();
      layerBox.append(el('div', { class: 'btnrow' }, H0.btn('+ Layer', () => addLayer(newLayer('Layer')), 'small', 'New empty layer'), el('button', { class: 'btn small', title: 'A change to light or colour that sits in its own layer', onclick: (e) => CC.UI.popMenu(e.currentTarget, Object.keys(FX.ADJ).map((k) => [FX.ADJ[k].name, () => addAdjust(k)])) }, '+ Adjustment'),
        H0.btn('+ Mask', () => addMask(!!D.sel), 'small', 'Hide parts of the layer without erasing them'), H0.btn('▲', () => moveLayer(1), 'small', 'Bring forward'), H0.btn('▼', () => moveLayer(-1), 'small', 'Send back'), H0.btn('Duplicate', dupLayer, 'small'), H0.btn('Delete', delLayer, 'small')));
    };
    ui.hist = () => {
      if (!root || !D) return;
      histBox.innerHTML = '';
      const from = Math.max(0, H.list.length - 40);
      if (!from) histBox.append(el('button', { class: H.pos === 0 ? 'on' : '', onclick: () => jump(0) }, 'Start'));
      for (let i = from; i < H.list.length; i++) histBox.append(el('button', { class: (H.pos === i + 1 ? 'on' : '') + (i >= H.pos ? ' dim' : ''), onclick: () => jump(i + 1) }, H.list[i].name));
      histBox.scrollTop = histBox.scrollHeight;
    };
  };
  const renameLayer = async () => { const L = active(); if (!L) return; const v = await CC.UI.prompt('Rename layer', L.name); if (v) { const done = begin('Rename layer'); L.name = String(v).slice(0, 60); done(); ui.layers(); } };

  // ---------- keys ----------
  const nudge = (dx, dy) => { const L = active(); if (!L || L.lock || L.kind === 'adjust') return; touch('Move'); L.x += dx; L.y += dy; inval(); };
  const onKey = (e) => {
    if (!root || document.querySelector('.modal-back,.pop.menu,.pal-back,.terms-back')) return;
    const typing = /TEXTAREA|SELECT/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !/range|checkbox|color/.test(e.target.type));
    e.stopPropagation();
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    if (first && first.contains(e.target) && (e.key === 'Enter' || e.key === ' ')) return;   // let the first screen's button be pressed
    const mod = e.metaKey || e.ctrlKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, go = (fn) => { e.preventDefault(); fn(); };
    if (k === ' ') { e.preventDefault(); if (!space) { space = true; oc.style.cursor = 'grab'; overlay(); } return; }
    if (k === 'Escape') return go(() => { if (xf) xfEnd(false); else if (pend) endOp(false); else if (crop) { crop = null; overlay(); ui.opts(); } else if (poly) { poly = null; overlay(); } });
    if (k === 'Enter') return go(() => { if (xf) xfEnd(true); else if (pend) endOp(true); else if (crop) cropTo(crop); else if (poly) polyClose(); });
    if (mod && e.altKey && e.code === 'KeyG') return go(toggleClip);
    if (mod) {
      const M = { z: () => (e.shiftKey ? redo() : undo()), y: redo, a: selAll, d: deselect, i: () => e.shiftKey && selInvert(), j: () => layerFromSel(e.shiftKey), t: xfStart, e: () => (e.shiftKey ? exportPic() : mergeDown()), s: () => saveProject(e.shiftKey), n: () => (e.shiftKey ? addLayer(newLayer('Layer')) : newDialog()),
        c: () => doCopy(e.shiftKey), x: () => { if (doCopy(false)) clearSel(); }, 0: () => fit(), 1: () => fit(true), '=': () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.5), '+': () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.5), '-': () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1 / 1.5), ']': () => moveLayer(1), '[': () => moveLayer(-1) };
      if (M[k]) go(M[k]);
      return;   // ⌘V is left alone so the paste arrives as a paste
    }
    if (pend || xf) return;
    const tb = TOOLBAR.find((t) => t[2] === k);
    if (tb) return go(() => setTool(tb[0]));
    if (k === 'x') return go(() => { const t = fg; fg = bg; bg = t; ui.top(); });
    if (k === 'd') return go(() => { fg = '#000000'; bg = '#ffffff'; ui.top(); });
    if (k === '[' || k === ']') return go(() => { O.size = clamp(Math.round(O.size * (k === ']' ? 1.25 : 0.8)) + (k === ']' ? 1 : -1), 1, 600); ui.opts(); overlay(); });
    if (k === 'Delete' || k === 'Backspace') return go(() => (e.shiftKey ? fillAround() : e.altKey ? fillAll(fg) : clearSel()));
    const ar = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (ar) return go(() => nudge(ar[0] * (e.shiftKey ? 10 : 1), ar[1] * (e.shiftKey ? 10 : 1)));
  };
  const onKeyUp = (e) => { if (!root) return; if (e.key === ' ') { space = false; setTool(tool); } if (/^Arrow/.test(e.key)) endTouch(); };

  // ---------- open and close ----------
  let ro = null, oldCmd = null;
  const drop = (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer && e.dataTransfer.files.length) openFiles([...e.dataTransfer.files]); };
  S.isOpen = () => !!root;
  S.open = async (opts = {}) => {
    if (root) return;
    if (CC.Media && CC.Media.stopPreviews) CC.Media.stopPreviews();
    build();
    document.body.appendChild(root); document.documentElement.classList.add('pe-on');
    oc.addEventListener('pointerdown', onDown); oc.addEventListener('pointermove', onMove); oc.addEventListener('pointerup', onUp); oc.addEventListener('pointercancel', onUp);
    oc.addEventListener('pointerleave', () => { hover = null; overlay(); }); oc.addEventListener('wheel', onWheel, { passive: false }); oc.addEventListener('dblclick', () => { if (poly) polyClose(); else if (crop && tool === 'crop') cropTo(crop); });
    root.addEventListener('dragover', (e) => e.preventDefault()); root.addEventListener('drop', drop);
    window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp, true); window.addEventListener('paste', onPaste, true);
    // redraw in the same turn as the resize, so the picture never shows as an empty sheet for a frame
    ro = new ResizeObserver(() => { if (root && D && fitSheets()) { selDirty = true; dirty = 'all'; if (raf) { cancelAnimationFrame(raf); raf = 0; } render(); } }); ro.observe(stage);
    // the desktop app's own menu bar (Save, Undo…) should act on the picture while this section is open
    oldCmd = window.EpicCommand;
    window.EpicCommand = (c) => { const mine = { undo, redo, save: () => saveProject(false), saveAs: () => saveProject(true), export: exportPic, new: newDialog, open: openDialog, print: () => CC.toast('Export the picture, or put it on a page, to print it.', 4500), present: () => {} }; return root && mine[c] ? mine[c]() : oldCmd && oldCmd(c); };
    fitSheets(); fromNode = opts.node || null; tool = 'move';
    const blank = newDoc(1600, 1200, 'Untitled picture', '#ffffff'); D = null; setDoc(blank);
    if (opts.src) { try { await openImage(opts.src, opts.name); } catch (e) { CC.toast(e.message || String(e), 5000); } }
    if (opts.files && opts.files.length) await openFiles(opts.files);
    setTool('move'); D.dirty = false; ui.top();
    if (D === blank && isBlank()) firstShow();
  };
  S.openFiles = async (files) => { if (!root) return S.open({ files }); return openFiles(files); };
  S.editNode = (n) => { const a = n && n.asset && CC.E.doc.assets[n.asset]; if (!a || !a.src) return CC.toast('Click a picture first.'); return S.open({ src: a.src, name: a.name || 'Picture', node: n }); };
  S.close = async (force) => {
    if (!root) return true;
    if (!force && D && D.dirty) {
      const a = await CC.UI.modal('Close the photo editor?', el('p', { class: 'hint' }, 'This picture has changes that are not saved.'), [['Cancel', null], ['Close without saving', 'drop'], ['Save project…', 'save', 'accent']]);
      if (!a || (a === 'save' && !(await saveProject(false)))) return false;
    }
    if (!root) return true;
    settle(); if (raf) cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true); window.removeEventListener('paste', onPaste, true);
    if (ro) { ro.disconnect(); ro = null; }
    if (window.EpicCommand && oldCmd) window.EpicCommand = oldCmd; oldCmd = null;
    for (const c of allSheets()) free(c);
    for (const c of [vc, oc, acc, VA && VA.canvas, VB && VB.canvas, VC && VC.canvas, SC, tmpT, clip && clip.cv]) free(c);
    for (const c of thumbs.values()) free(c);
    thumbs.clear(); stale.clear(); H.list = []; H.pos = 0; H.bytes = 0; FX.gpuFree();
    firstHide(); root.remove(); root = null; D = null; stage = vc = vx = oc = ox = acc = accX = VA = VB = VC = SC = tmpT = clip = selEdge = checker = null; drag = hover = src = fromNode = null; dirty = null;
    for (const k of Object.keys(ui)) ui[k] = () => {};
    document.documentElement.classList.remove('pe-on');
    return true;
  };

  // for scripts and self-tests
  S._ = { get D() { return D; }, get H() { return H; }, get view() { return view; }, O, FX, flat, render, setDoc, newDoc, newLayer, addLayer, addAdjust, active, setTool, TOOLS, startOp, endOp, pixelOp, undo, redo, jump, selFrom, selAll, deselect, selInvert, selGrow, wandAt, setSel, fillAll, clearSel, paintVia, bucket, gradient, mergeDown, flatten, addMask, dropMask, invertMask, selObject, selSky, removeBg, fillAround, toggleClip, compose,
    dupLayer, delLayer, moveLayer, layerFromSel, addText, rasterize, xfStart, xfEnd, cropTo, resizeDoc, canvasSize, trim, docMatrix, projectText, openProject, openImage, placeImage, doCopy, doPaste, toPage, exportPic, fit, zoomAt, pt, V, onDown, onMove, onUp, onKey,
    get xf() { return xf; }, get pend() { return pend; }, set crop(v) { crop = v; }, get crop() { return crop; }, colors: (a, b) => { if (a) fg = a; if (b) bg = b; ui.top(); }, get stage() { return stage; }, get root() { return root; }, get over() { return oc; }, get first() { return first; }, firstShow, firstHide };
  return S;
})();
