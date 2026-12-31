'use strict';
// The editing surface: endless canvas with stacked pages, selection, moving, resizing,
// rotating, smart snapping, drawing, the pen, painting, and in-place text editing.

CC.E = (() => {
  const E = {
    doc: null, hist: null, sel: new Set(), page: null, tool: 'select',
    view: { z: 0.5, ox: 0, oy: 0 }, drag: null, hover: null, guides: [], editing: null, pathEdit: null,
    pen: null, mouse: [0, 0], spaceDown: false, clip: null,
    draw: { color: '#17181d', width: 8, mode: 'pen' },
    paint: { brush: 'round', size: 28, color: '#ff6a3d', opacity: 1, tolerance: 40, steady: 0, mirror: 'off', inside: false },
    snapOn: true, toolHandlers: {},
  };
  const subs = {};
  E.on = (ev, fn) => (subs[ev] = subs[ev] || []).push(fn);
  E.emit = (ev, a) => { if (ev === 'change' || ev === 'doc') sceneVer++; (subs[ev] || []).forEach((f) => f(a)); };

  let cv, ctx, stage, posCache = null, hitsSrc = null, hitsByPage = new Map();
  // Redrawing. `sceneVer` goes up whenever the pictures of the pages may have changed; things that only
  // change what is drawn on top (selection, hover, the drag box, scrolling) ask for a frame without it.
  let frameQueued = false, sceneVer = 1, stageW = 0, stageH = 0, wsColor = null, zoomUntil = 0, settleT = 0, touchLive = null;
  const pcache = new Map(); // page id -> remembered picture of the page
  const queue = () => { if (frameQueued) return; frameQueued = true; requestAnimationFrame(() => { frameQueued = false; const t = performance.now(); render(); CC.Perf.frame(performance.now() - t); gifClock(); }); };
  let lastInput = 0, warmT = 0;

  // ---------- setup ----------
  E.init = (canvas, stageEl) => {
    cv = canvas; ctx = cv.getContext('2d'); stage = stageEl;
    E.canvas = cv;
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    // A drag must never outlive the button. If the release was missed (another app or a system alert took the
    // mouse away mid-drag), the drag ends the moment that shows, instead of the thing sticking to the pointer.
    cv.addEventListener('lostpointercapture', (e) => { if (E.drag) up(e); });
    window.addEventListener('blur', () => { if (E.drag) up({ button: 0, shiftKey: false }); });
    cv.addEventListener('dblclick', dbl);
    cv.addEventListener('wheel', wheel, { passive: false });
    cv.addEventListener('pointerleave', () => { E.hover = null; E.mouseIn = false; queue(); });
    cv.addEventListener('pointerenter', () => { E.mouseIn = true; });
    for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown']) window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });
    // When the window changes size (full screen, a side panel opening) the page keeps its place in the
    // middle and grows or shrinks with the room there is, instead of staying put in a corner.
    new ResizeObserver(() => {
      const r = stage.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (stageW && E.doc && (Math.abs(r.width - stageW) > 0.5 || Math.abs(r.height - stageH) > 0.5)) {
        if (E.view.fit) fitNow(true, r);
        else {
          const f = CC.clamp(Math.min(r.width / stageW, r.height / stageH), 0.25, 4);
          const wx = (stageW / 2 - E.view.ox) / E.view.z, wy = (stageH / 2 - E.view.oy) / E.view.z;
          E.view.z = CC.clamp(E.view.z * f, 0.02, 16);
          E.view.ox = r.width / 2 - wx * E.view.z; E.view.oy = r.height / 2 - wy * E.view.z;
          zoomUntil = performance.now() + 160; clearTimeout(settleT); settleT = setTimeout(queue, 180);
          E.emit('view');
        }
      }
      stageW = r.width; stageH = r.height;
      glide++;
      // drawn here, in the same frame as the new size, so the edge of the window never shows a strip left behind
      if (E.doc && !document.hidden) { const t = performance.now(); render(); CC.Perf.frame(performance.now() - t); } else queue();
    }).observe(stage);
    new MutationObserver(() => { wsColor = null; queue(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    CC.R.onReady = () => E.req();
    let gestureZ = 1;
    stage.addEventListener('gesturestart', (e) => { e.preventDefault(); glide++; gestureZ = E.view.z; });
    stage.addEventListener('gesturechange', (e) => { e.preventDefault(); zoomAt(gestureZ * e.scale, e.clientX, e.clientY, true); });
    queue();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) queue(); });
  };
  // Animated GIFs keep playing on the canvas (they are drawn fresh each time; the rest of the page is remembered).
  // Their clock only runs while a design with one is on screen: it stops by itself when the window is hidden,
  // in Write, while the Spreadsheet, Photo or Video screen covers the canvas, or once the last one is gone, and the
  // next drawn frame starts it again (closing those screens draws one).
  let gifT = 0;
  const covered = () => !!((CC.Sheet && CC.Sheet.isOpen()) || (CC.Studio && CC.Studio.isOpen()) || (CC.Cut && CC.Cut.isOpen()));
  const gifWanted = () => !!E.doc && !document.hidden && !(CC.UI && CC.UI.mode === 'write') && !covered() && hasAnimated();
  const gifClock = () => {
    if (gifT || !gifWanted()) return;
    gifT = setInterval(() => { if (gifWanted()) queue(); else { clearInterval(gifT); gifT = 0; } }, 80);
  };
  let animVer = -1, animAny = false;
  const hasAnimated = () => {
    if (animVer !== sceneVer) { animVer = sceneVer; animAny = Object.values(E.doc.assets).some((a) => a.animated); }
    return animAny;
  };
  E.req = () => { sceneVer++; touchLive = null; queue(); };   // the pages themselves may look different
  E.reqLive = queue;                                           // only something drawn fresh every frame changed

  // Decoded pictures, strip thumbnails and clip addresses are kept only for the design in the editor and the few
  // designs waiting on tabs in memory; everything else is let go (called when a design loads and when a tab goes).
  E.prune = () => {
    const docs = [E.doc].concat(CC.Tabs ? CC.Tabs.designsInMemory() : []).filter(Boolean);
    if (CC.R.prune) CC.R.prune(docs);
    if (CC.Media && CC.Media.prune) CC.Media.prune(docs);
    if (CC.Docs && CC.Docs.prune) CC.Docs.prune(docs);
  };
  let fitT = 0;   // the fit-to-window that follows a newly opened design; a design returning from its tab cancels it
  E.setDoc = (doc, keepView) => {
    if (E.editing && E.doc) E.stopEdit();   // words being typed belong to the design that is leaving; their box must not stay on screen
    E.doc = doc;
    E.hist = new CC.History(() => E.doc);
    E.sel.clear(); E.editing = null; E.pathEdit = null; E.pen = null;
    E.page = doc.pages[0].id; E.inGroup = null;
    CC.R.bits.clear(); CC.R.live.clear();
    E.prune();
    posCache = null;
    for (const c of pcache.values()) dropCache(c);
    pcache.clear();
    clearTimeout(fitT);
    if (!keepView) fitT = setTimeout(() => E.zoomFit(true), 60);
    E.emit('doc'); E.emit('select'); E.req();
  };
  // Put a remembered view back (a design returning from its tab): a glide or a fit still on its way gives way to it.
  E.setView = (v) => { glide++; clearTimeout(fitT); Object.assign(E.view, v); E.emit('view'); E.req(); };

  // ---------- geometry ----------
  E.pos = () => (posCache = CC.layoutPages(E.doc));
  const toWorld = (sx, sy) => [(sx - E.view.ox) / E.view.z, (sy - E.view.oy) / E.view.z];
  const toScreen = (wx, wy) => [wx * E.view.z + E.view.ox, wy * E.view.z + E.view.oy];
  E.toWorld = toWorld; E.toScreen = toScreen;
  const rectPt = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  E.pageById = (id) => E.doc.pages.find((p) => p.id === id);
  E.activePage = () => E.pageById(E.page) || E.doc.pages[0];
  const pageToScreen = (page, x, y) => { const p = (posCache || E.pos())[page.id]; return toScreen(p.x + x, p.y + y); };
  const screenToPage = (page, sx, sy) => { const p = (posCache || E.pos())[page.id]; const [wx, wy] = toWorld(sx, sy); return [wx - p.x, wy - p.y]; };
  E.screenToPage = screenToPage;
  const pageAtScreen = (sx, sy, margin = 0) => {
    const pos = posCache || E.pos();
    const [wx, wy] = toWorld(sx, sy);
    for (const p of E.doc.pages) {
      const o = pos[p.id];
      if (wx >= o.x - margin && wx <= o.x + p.w + margin && wy >= o.y - margin && wy <= o.y + p.h + margin) return p;
    }
    return null;
  };
  E.pageAtScreen = pageAtScreen;   // (for dropping files: the page under the pointer)
  E.findNode = (id) => {
    for (const p of E.doc.pages) { const n = p.items.find((x) => x.id === id); if (n) return { node: n, page: p }; }
    return null;
  };
  E.selNodes = () => { const p = E.activePage(); return p.items.filter((n) => E.sel.has(n.id)); };
  E.selected = () => E.selNodes();

  let hitCtx = null;
  const onOutline = (n, lx, ly) => {
    if (!hitCtx) hitCtx = document.createElement('canvas').getContext('2d');
    hitCtx.lineWidth = n.strokeW + 12 / E.view.z;
    return hitCtx.isPointInStroke(CC.cmdsToPath2D(CC.outlineCmds(n)), lx, ly);
  };
  const hitNode = (page, px, py, all) => {
    for (let i = page.items.length - 1; i >= 0; i--) {
      const n = page.items[i];
      if (n.hidden || (n.locked && !all)) continue;
      const [lx, ly] = CC.toLocal(n, px, py);
      const pad = n.kind === 'line' ? Math.max(8 / E.view.z, n.strokeW) : 2 / E.view.z;
      if (n.kind === 'line') { if (lx >= -pad && lx <= n.w + pad && Math.abs(ly - n.h / 2) <= pad) return n; continue; }
      if (lx >= -pad && ly >= -pad && lx <= n.w + pad && ly <= n.h + pad) {
        // an outline with nothing in it is picked by its line, so what lies inside it can still be reached
        if (n.kind === 'shape' && !n.fill && n.stroke && n.strokeW && !onOutline(n, lx, ly)) continue;
        if (n.paint) { // paint layers are only "solid" where there is paint
          if (!paintPixelAt(n, lx, ly)) continue;
        }
        return n;
      }
    }
    return null;
  };
  // paint layers: a small see-through map is read once per layer, so moving the mouse over one costs nothing
  const maskCache = new Map(); // node id -> { src, w, h, a }
  const paintPixelAt = (n, lx, ly) => {
    const lv = CC.R.live.get(n.id);
    const src = lv ? lv.canvas : CC.R.bits.get(n.asset) || CC.R.image(E.doc, n.asset);
    if (!src) return false;
    let m = maskCache.get(n.id);
    if (!m || m.src !== src || m.asset !== n.asset) {
      const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height, k = Math.min(1, 320 / Math.max(sw, sh, 1));
      const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(src, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      m = { src, asset: n.asset, w, h, a };
      maskCache.set(n.id, m);
      if (maskCache.size > 12) maskCache.delete(maskCache.keys().next().value);
    }
    // a little slack, so thin strokes are easy to grab
    const cx = Math.floor((lx / n.w) * m.w), cy = Math.floor((ly / n.h) * m.h);
    for (let y = Math.max(0, cy - 1); y <= Math.min(m.h - 1, cy + 1); y++) for (let x2 = Math.max(0, cx - 1); x2 <= Math.min(m.w - 1, cx + 1); x2++) if (m.a[y * m.w + x2] > 20) return true;
    return false;
  };

  // ---------- selection ----------
  E.select = (ids, add = false) => {
    if (!add) E.sel.clear();
    for (const id of [].concat(ids)) {
      const f = E.findNode(id);
      if (!f) continue;
      if (f.page.id !== E.page) { E.sel.clear(); E.page = f.page.id; }
      if (add && E.sel.has(id) && [].concat(ids).length === 1) E.sel.delete(id);
      else E.sel.add(id);
    }
    if (E.inGroup && !E.selNodes().some((n) => n.group === E.inGroup)) E.inGroup = null;
    E.emit('select'); queue();
  };
  E.clearSel = () => { if (E.editing) E.stopEdit(); E.pathEdit = null; E.inGroup = null; E.sel.clear(); E.emit('select'); queue(); };
  const withGroup = (page, n) => (n.group ? page.items.filter((x) => x.group === n.group).map((x) => x.id) : [n.id]);

  E.commits = 0;   // counts finished steps, so that sharing knows where one ends
  E.commit = () => { E.commits++; if (E.doc) for (const p of E.doc.pages) CC.wakePdf(p); if (E.hist.commit()) { E.emit('change'); E.req(); } };
  // A live change (dragging a slider, nudging): the selected things are drawn fresh each frame, the rest is kept.
  E.touch = () => {
    if (E.doc && CC.wakePdf(E.activePage(), E.editing)) sceneVer++;
    E.emit('change-live');
    if (dragLive() || E.editing) return queue();
    if (!E.sel.size) return E.req();
    if (!touchLive || touchLive.size !== E.sel.size || [...E.sel].some((id) => !touchLive.has(id))) touchLive = new Set(E.sel);
    queue();
  };
  // which things are being changed right now (so everything else can be drawn from memory)
  const dragLive = () => {
    const d = E.drag;
    if (!d) return null;
    if (d.live) return d.live;
    if ((d.type === 'move' && d.moved) || d.type === 'resize' || d.type === 'rotate') return (d.live = new Set(d.start.map((s) => s[0].id)));
    if (d.type === 'pathpt') return (d.live = new Set([d.node.id]));
    if (d.type === 'paint') return (d.live = new Set([d.n.id]));
    return null;
  };

  // ---------- view ----------
  // Zoom steps (the buttons, the shortcuts, fit, jumping to a page) glide there in about an eighth of a second,
  // the way a desktop app does, instead of jumping. A pinch, the wheel and a drag stay direct, and any of them
  // takes over from a glide that is still running.
  let glide = 0;
  const glideTo = (z1, ox1, oy1) => {
    const id = ++glide, v = E.view, W = stageW || 1, H = stageH || 1;
    const still = document.hidden || !stageW || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const z0 = v.z, far = Math.abs(Math.log(z1 / z0)) > 0.002 || Math.abs(ox1 - v.ox) > 1 || Math.abs(oy1 - v.oy) > 1;
    if (still || !far) { v.z = z1; v.ox = ox1; v.oy = oy1; zoomUntil = performance.now() + 160; clearTimeout(settleT); settleT = setTimeout(queue, 180); E.emit('view'); queue(); return; }
    // the point of the design in the middle of the stage travels in a straight line while the zoom changes evenly
    const cx0 = (W / 2 - v.ox) / z0, cy0 = (H / 2 - v.oy) / z0, cx1 = (W / 2 - ox1) / z1, cy1 = (H / 2 - oy1) / z1;
    const t0 = performance.now(), D = 130;
    const step = () => {
      if (id !== glide) return;
      const u = Math.min(1, (performance.now() - t0) / D), e = 1 - Math.pow(1 - u, 3);
      const z = u >= 1 ? z1 : z0 * Math.pow(z1 / z0, e);
      v.z = z;
      if (u >= 1) { v.ox = ox1; v.oy = oy1; } else { v.ox = W / 2 - (cx0 + (cx1 - cx0) * e) * z; v.oy = H / 2 - (cy0 + (cy1 - cy0) * e) * z; }
      zoomUntil = performance.now() + 160; clearTimeout(settleT); settleT = setTimeout(queue, 180);
      E.emit('view'); queue();
      if (u < 1) requestAnimationFrame(step);
    };
    step();
  };
  // Scrolling and panning stop while a strip of the pages is still in view, so a design can't be lost off the edge.
  const keepInView = () => {
    if (!E.doc || !stageW) return;
    const pos = posCache || E.pos(), v = E.view, keep = 90;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of E.doc.pages) { const o = pos[p.id]; if (!o) continue; x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + p.w); y1 = Math.max(y1, o.y + p.h); }
    if (x0 === Infinity) return;
    v.ox = CC.clamp(v.ox, keep - x1 * v.z, stageW - keep - x0 * v.z);
    v.oy = CC.clamp(v.oy, keep - y1 * v.z, stageH - keep - y0 * v.z);
  };
  E.zoomFitSmooth = () => E.zoomFit(true, 0, true);   // "Fit page" asked for by hand
  E.zoomFit = (pageOnly, tries = 0, smooth = false) => {
    const r = stage.getBoundingClientRect();
    // (the wait is the same timer a new design uses, so showing another design calls it off: a late fit must not undo the zoom a tab came back with)
    if ((r.width < 160 || r.height < 160) && tries < 30) { clearTimeout(fitT); fitT = setTimeout(() => E.zoomFit(pageOnly, tries + 1, smooth), 50); return; }
    fitNow(pageOnly, r, smooth && tries === 0);
  };
  // how far the floating tool strip reaches into the stage from the left (0 when it is not showing)
  const stripInset = (r) => { const tb = document.getElementById('toolbar'), t = tb && tb.offsetParent ? tb.getBoundingClientRect() : null; return t ? Math.max(0, t.right - r.left) : 0; };
  const fitNow = (pageOnly, r, smooth) => {
    const pos = E.pos();
    let box;
    if (pageOnly) { const p = E.activePage(); box = { x: pos[p.id].x, y: pos[p.id].y, w: p.w, h: p.h }; }
    else {
      const last = E.doc.pages[E.doc.pages.length - 1];
      const maxW = Math.max(...E.doc.pages.map((p) => p.w));
      box = { x: -maxW / 2, y: 0, w: maxW, h: pos[last.id].y + last.h };
      if (E.doc.pages.length > 1) { const p = E.activePage(); box = { x: pos[p.id].x, y: pos[p.id].y, w: p.w, h: p.h }; }
    }
    let z = Math.max(0.02, Math.min((r.width - 80) / box.w, (r.height - 80) / box.h, 4));
    let ox = r.width / 2 - (box.x + box.w / 2) * z;
    // the tool strip floats over the left of the stage. If the page, centred, would sit under it (a small window,
    // a wide page), fit the page into the room beside the strip instead. A page that is clear of it stays centred.
    const inset = stripInset(r), room = r.width - inset;
    if (inset && room > 200 && ox + box.x * z < inset + 12) {
      z = Math.max(0.02, Math.min((room - 36) / box.w, (r.height - 80) / box.h, 4));
      ox = inset + room / 2 - (box.x + box.w / 2) * z;
    }
    const oy = r.height / 2 - (box.y + box.h / 2) * z;
    E.view.fit = true;
    // asked for by hand (a button, a shortcut): glide there. Following the window as it changes size: at once.
    if (smooth) { glideTo(z, ox, oy); return; }
    glide++;
    E.view.z = z; E.view.ox = ox; E.view.oy = oy;
    // while the window is still changing size the remembered pictures are stretched; they are redrawn sharp once it settles
    zoomUntil = performance.now() + 160; clearTimeout(settleT); settleT = setTimeout(queue, 180);
    E.emit('view'); queue();
  };
  const zoomAt = (z, cx, cy, client, smooth) => {
    z = CC.clamp(z, 0.02, 16);
    E.view.fit = false;
    if (smooth) { let sx = cx, sy = cy; if (client) { const r = cv.getBoundingClientRect(); sx = cx - r.left; sy = cy - r.top; } const [wx, wy] = toWorld(sx, sy); glideTo(z, sx - wx * z, sy - wy * z); return; }
    glide++;
    // while the zoom is moving the remembered pictures are stretched; they are redrawn sharp once it stops
    zoomUntil = performance.now() + 160; clearTimeout(settleT); settleT = setTimeout(queue, 180);
    let sx = cx, sy = cy;
    if (client) { const r = cv.getBoundingClientRect(); sx = cx - r.left; sy = cy - r.top; }
    const [wx, wy] = toWorld(sx, sy);
    E.view.z = z;
    E.view.ox = sx - wx * z; E.view.oy = sy - wy * z;
    E.emit('view'); queue();
  };
  E.zoomToSel = () => {
    const s = E.selNodes();
    if (!s.length) return E.zoomFit(true);
    const b = CC.aabb(s), o = E.pos()[E.page], r = stage.getBoundingClientRect();
    const z = CC.clamp(Math.min((r.width - 160) / Math.max(1, b.w), (r.height - 160) / Math.max(1, b.h)), 0.02, 16);
    E.view.fit = false;
    glideTo(z, r.width / 2 - (o.x + b.x + b.w / 2) * z, r.height / 2 - (o.y + b.y + b.h / 2) * z);
  };
  E.setRulers = (on) => { E.rulers = !!on; stage.classList.toggle('rulers', E.rulers); queue(); };
  // a second press while the first step is still gliding carries on from where that step was heading
  let aimZ = 0, aimAt = 0;
  E.zoomBy = (f) => { const r = stage.getBoundingClientRect(), now = performance.now(), from = now - aimAt < 200 && aimZ ? aimZ : E.view.z; aimZ = CC.clamp(from * f, 0.02, 16); aimAt = now; zoomAt(aimZ, r.width / 2, r.height / 2, false, true); };
  E.zoomTo = (z) => { const r = stage.getBoundingClientRect(); zoomAt(z, r.width / 2, r.height / 2, false, true); };
  E.scrollToPage = (id) => {
    E.page = id;
    const r = stage.getBoundingClientRect(), p = E.pageById(id), o = E.pos()[id], z = E.view.z;
    let ox = r.width / 2 - (o.x + p.w / 2) * z;
    // the same rule as Fit: not under the tool strip, when the page at this zoom has room beside it
    const inset = stripInset(r), room = r.width - inset;
    if (inset && ox + o.x * z < inset + 12 && p.w * z <= room - 24) ox = inset + room / 2 - (o.x + p.w / 2) * z;
    glideTo(z, ox, r.height / 2 - (o.y + p.h / 2) * z);
    E.emit('select');
  };
  function wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomAt(E.view.z * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey ? 0.01 : 0.0025)), e.clientX, e.clientY, true);
    else { glide++; E.view.ox -= e.deltaX; E.view.oy -= e.deltaY; E.view.fit = false; keepInView(); E.emit('view'); queue(); }
  }

  // ---------- handles ----------
  const HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
  // selection frame: {cx, cy, w, h, rot} in page coords
  const frame = () => {
    const nodes = E.selNodes().filter((n) => !n.locked);
    if (!nodes.length) return null;
    if (nodes.length === 1) { const n = nodes[0]; return { cx: n.x + n.w / 2, cy: n.y + n.h / 2, w: n.w, h: n.h, rot: n.rot || 0, nodes, one: n }; }
    const b = CC.aabb(nodes);
    return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, rot: 0, nodes };
  };
  const framePt = (f, sx, sy) => { // local unit position → page coords
    const a = (f.rot * Math.PI) / 180, dx = (sx * f.w) / 2, dy = (sy * f.h) / 2;
    return [f.cx + dx * Math.cos(a) - dy * Math.sin(a), f.cy + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const handleList = (f) => {
    const one = f.one;
    if (one && one.kind === 'line') return [['p1', ...framePt(f, -1, 0)], ['p2', ...framePt(f, 1, 0)]];
    let keys = Object.keys(HANDLES);
    if (one && one.kind === 'text') keys = ['nw', 'ne', 'se', 'sw', 'e', 'w'];
    const sw = f.w * E.view.z, sh = f.h * E.view.z;
    if (sw < 44) keys = keys.filter((k) => k !== 'n' && k !== 's');
    if (sh < 44) keys = keys.filter((k) => k !== 'e' && k !== 'w' || (one && one.kind === 'text' && sw >= 44));
    const out = keys.map((k) => [k, ...framePt(f, ...HANDLES[k])]);
    const page = E.activePage();
    const [bx, by] = framePt(f, 0, 1);
    const a = (f.rot * Math.PI) / 180, off = 28 / E.view.z;
    out.push(['rot', bx - Math.sin(a) * off, by + Math.cos(a) * off]);
    void page;
    return out;
  };
  const handleAt = (sx, sy) => {
    const f = frame();
    if (!f || E.editing) return null;
    const page = E.activePage();
    for (const [k, x, y] of handleList(f)) {
      const [hx, hy] = pageToScreen(page, x, y);
      if (Math.hypot(hx - sx, hy - sy) < 10) return k;
    }
    return null;
  };

  // ---------- snapping ----------
  const SNAP = 6;
  const snapTargets = (page, skip) => {
    const xs = [0, page.w / 2, page.w], ys = [0, page.h / 2, page.h];
    if (page.guides && E.guidesOn !== false) { xs.push(...(page.guides.v || [])); ys.push(...(page.guides.h || [])); }
    for (const n of page.items) {
      if (skip.has(n.id) || n.hidden) continue;
      const b = CC.aabb([n]);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    return { xs, ys };
  };
  const snapAxis = (vals, targets) => {
    let best = null;
    const thr = SNAP / E.view.z;
    for (const v of vals) for (const t of targets) {
      const d = t - v;
      if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
    }
    return best;
  };

  // ---------- pointer ----------
  // A "backdrop" is a shape or picture that covers (nearly) the whole page. Dragging on one draws a
  // selection box instead of sliding the background away; a plain click still selects it, and holding
  // ⌘ / Ctrl while dragging moves it.
  const isBackdrop = (page, n) => {
    if ((n.kind !== 'shape' && n.kind !== 'image') || n.paint) return false;
    const b = CC.aabb([n]);
    const ix = Math.min(b.x + b.w, page.w) - Math.max(b.x, 0), iy = Math.min(b.y + b.h, page.h) - Math.max(b.y, 0);
    return ix > 0 && iy > 0 && ix * iy >= page.w * page.h * 0.9;
  };
  E.isBackdrop = isBackdrop;
  const nearestPage = (sx, sy) => {
    const pos = posCache || E.pos(), [wx, wy] = toWorld(sx, sy);
    let best = E.doc.pages[0], bd = Infinity;
    for (const p of E.doc.pages) {
      const o = pos[p.id], dx = Math.max(o.x - wx, 0, wx - (o.x + p.w)), dy = Math.max(o.y - wy, 0, wy - (o.y + p.h)), dd = Math.hypot(dx, dy);
      if (dd < bd) { bd = dd; best = p; }
    }
    return best;
  };
  // what a selection box would pick: everything it touches (whole groups), but not locked things or the backdrop
  const marqueeIds = (d) => {
    const x0 = Math.min(d.px, d.x2), y0 = Math.min(d.py, d.y2), x1 = Math.max(d.px, d.x2), y1 = Math.max(d.py, d.y2);
    const ids = new Set();
    for (const n of d.page.items) {
      if (n.locked || n.hidden || n.paint || isBackdrop(d.page, n)) continue;
      const b = CC.aabb([n]);
      if (b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0) ids.add(n.id);
    }
    for (const n of d.page.items) if (n.group && !n.locked && !n.hidden && ids.has(n.id)) for (const m of d.page.items) if (m.group === n.group && !m.locked && !m.hidden) ids.add(m.id);
    return [...ids];
  };
  const inSelFrame = (px, py) => {
    const f = frame();
    if (!f || f.nodes.length < 2) return false;
    return px >= f.cx - f.w / 2 && px <= f.cx + f.w / 2 && py >= f.cy - f.h / 2 && py <= f.cy + f.h / 2;
  };

  // Rulers and guides. Guides live with the page ({ v: [x…], h: [y…] }), are never printed or exported,
  // and things snap to them. Drag one out of a ruler; drag it back onto the ruler to remove it.
  const RUL = 22;
  const guideAt = (sx, sy) => {
    const page = E.activePage();
    if (E.rulers) {
      if (sy < RUL && sx > RUL) return { type: 'guide', dir: 'h', page, i: -1 };
      if (sx < RUL && sy > RUL) return { type: 'guide', dir: 'v', page, i: -1 };
    }
    const g = page.guides;
    if (!g || E.guidesOn === false) return null;
    for (const dir of ['v', 'h']) for (let i = 0; i < (g[dir] || []).length; i++) {
      const [gx, gy] = pageToScreen(page, dir === 'v' ? g.v[i] : 0, dir === 'h' ? g.h[i] : 0);
      if (Math.abs((dir === 'v' ? gx - sx : gy - sy)) < 4) return { type: 'guide', dir, page, i };
    }
    return null;
  };

  function down(e) {
    cv.setPointerCapture(e.pointerId);
    const [sx, sy] = rectPt(e);
    E.mouse = [sx, sy];
    E.emit('pointer-down');
    if (E.editing) E.stopEdit();
    if (e.button === 1 || E.spaceDown || E.tool === 'hand') { glide++; E.drag = { type: 'pan', sx, sy, ox: E.view.ox, oy: E.view.oy }; return; }
    const tool = E.tool;
    if (tool === 'select' && e.button === 0 && !E.pathEdit) {
      const g = guideAt(sx, sy);
      if (g) { E.drag = g; cv.style.cursor = g.dir === 'h' ? 'row-resize' : 'col-resize'; return; }
    }
    // the handles of the selection win, even where they stick out past the edge of the page
    if (tool === 'select' && !E.pathEdit && e.button === 0) {
      const h = handleAt(sx, sy);
      if (h) { const [hx, hy] = screenToPage(E.activePage(), sx, sy); return startTransform(h, hx, hy, e); }
    }
    let page = pageAtScreen(sx, sy, 40 / E.view.z) || null;

    if (tool === 'pen') return penDown(sx, sy, page);
    if (['brush', 'eraser', 'bucket', 'picker'].includes(tool)) return paintDown(e, sx, sy, page);
    if (!page) {
      if (tool !== 'select') return;
      page = nearestPage(sx, sy);   // outside every page: a selection box on the nearest one
    }
    if (page.id !== E.page) { E.sel.clear(); E.inGroup = null; E.page = page.id; E.emit('select'); }
    const [px, py] = screenToPage(page, sx, sy);

    if (tool === 'select') {
      if (E.pathEdit) { if (pathEditDown(e, page, px, py)) return; E.pathEdit = null; }
      const onPage = px >= 0 && py >= 0 && px <= page.w && py <= page.h;
      let n = hitNode(page, px, py);
      if (n && !onPage && !E.sel.has(n.id)) n = null;   // the part of something that hangs off the page isn't shown
      const single = e.metaKey || e.ctrlKey;
      const back = !!n && isBackdrop(page, n);
      // pressing anywhere inside the box around several selected things grabs all of them
      if (!e.shiftKey && !single && !e.altKey && inSelFrame(px, py) && (!n || back || !E.sel.has(n.id))) {
        const nodes = E.selNodes().filter((x) => !x.locked);
        if (nodes.length) { E.drag = { type: 'move', px, py, start: nodes.map((x) => [x, x.x, x.y]), moved: false, click: n && !back ? n : null, inFrame: true }; return; }
      }
      if (n && (!back || single)) {
        const was = E.sel.has(n.id), groupWas = was && !!n.group && page.items.every((x) => x.group !== n.group || x.locked || x.hidden || E.sel.has(x.id)) && E.sel.size > 1;
        const ids = single || (n.group && n.group === E.inGroup) ? [n.id] : withGroup(page, n);
        if (e.shiftKey) E.select(ids, true);
        else if (!was) E.select(ids);
        if (!E.sel.size) return;
        let nodes = E.selNodes().filter((x) => !x.locked);
        if (e.altKey && nodes.length) { // alt-drag copies
          const copies = nodes.map((x) => Object.assign(CC.clone(x), { id: CC.uid(x.kind[0]) }));
          remapGroups(copies);
          page.items.push(...copies);
          E.select(copies.map((c) => c.id));
          nodes = copies;
          sceneVer++;
        }
        E.drag = { type: 'move', px, py, start: nodes.map((x) => [x, x.x, x.y]), moved: false, click: n, was, groupWas, dup: e.altKey };
        return;
      }
      // empty space or the background: draw a selection box
      E.drag = { type: 'marquee', page, px, py, x2: px, y2: py, add: e.shiftKey, click: back ? n : null, ids: [] };
      return;
    }
    if (tool === 'text') {
      const n = CC.make.text({ x: px, y: py - 30, w: 420, text: 'Your text here', font: E.lastFont || 'Avenir Next', size: Math.round(36 / Math.max(0.25, E.view.z) / 2) * 2 || 36 });
      n.size = CC.clamp(n.size, 14, 200);
      E.add(n, page, false);
      E.setTool('select');
      setTimeout(() => E.startEdit(n.id, true), 0);
      return;
    }
    if (tool === 'draw') { E.drag = { type: 'draw', page, pts: [[px, py]] }; return; }
    if (['rect', 'ellipse', 'line', 'arrow', 'highlight', 'cover', 'note'].includes(tool) || E.toolHandlers[tool]) {
      let fill;
      if (tool === 'cover') fill = sampleScreen(sx, sy);
      E.drag = { type: 'create', tool, page, px, py, x2: px, y2: py, fill };
    }
  }

  function move(e) {
    const [sx, sy] = rectPt(e);
    E.mouse = [sx, sy];
    if (E.drag && e.pointerType === 'mouse' && e.buttons === 0) up(e);   // the button came up somewhere we did not see
    const d = E.drag;
    if (!d) {
      if (E.tool === 'select' && !E.editing) {
        const page = pageAtScreen(sx, sy);
        let n = page ? hitNode(page, ...screenToPage(page, sx, sy)) : null;
        const h = handleAt(sx, sy);
        if (!h) { const g = guideAt(sx, sy); if (g) { cv.style.cursor = g.dir === 'h' ? 'row-resize' : 'col-resize'; if (E.hover) { E.hover = null; queue(); } return; } }
        if (n && isBackdrop(page, n)) n = null;   // the background doesn't light up or offer to move
        const inside = !h && !n && page && page.id === E.page && inSelFrame(...screenToPage(page, sx, sy));
        cv.style.cursor = h ? (h === 'rot' ? 'grab' : h.startsWith('p') ? 'crosshair' : cursorFor(h)) : n || inside ? 'move' : 'default';
        const hid = n ? n.id : null;
        if (hid !== E.hover) { E.hover = hid; queue(); }
      } else if (E.tool === 'pen' || E.tool === 'brush' || E.tool === 'eraser') queue();
      if (E.rulers) queue();
      return;
    }
    if (d.type === 'pan') { E.view.ox = d.ox + sx - d.sx; E.view.oy = d.oy + sy - d.sy; E.view.fit = false; keepInView(); E.emit('view'); queue(); return; }
    if (d.type === 'guide') {
      const [gx, gy] = screenToPage(d.page, sx, sy);
      const g = d.page.guides || (d.page.guides = { v: [], h: [] });
      g.v = g.v || []; g.h = g.h || [];
      let v = Math.round(d.dir === 'h' ? gy : gx);
      const max = d.dir === 'h' ? d.page.h : d.page.w;   // the edges and the middle of the page are sticky
      for (const t of [0, max / 2, max]) if (Math.abs(v - t) * E.view.z < 5) v = t;
      if (d.i < 0) { g[d.dir].push(v); d.i = g[d.dir].length - 1; } else g[d.dir][d.i] = v;
      d.off = d.dir === 'h' ? sy < RUL : sx < RUL;
      E.rotLabel = String(v);
      queue();
      return;
    }
    if (d.type === 'paint') return paintMove(sx, sy, e.shiftKey);
    const page = d.page || E.activePage();
    const [px, py] = screenToPage(page, sx, sy);
    if (d.type === 'move') {
      let dx = px - d.px, dy = py - d.py;
      if (!d.moved && Math.hypot(dx, dy) * E.view.z < 3) return;
      if (!d.moved) { d.moved = true; d.targets = E.snapOn ? snapTargets(page, E.sel) : null; d.box = CC.aabb(d.start.map(([n]) => n)); }
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      E.guides = [];
      if (d.targets && !e.metaKey) {
        const b = { x: d.box.x + dx, y: d.box.y + dy, w: d.box.w, h: d.box.h }, t = d.targets;
        const sxA = snapAxis([b.x, b.x + b.w / 2, b.x + b.w], t.xs), syA = snapAxis([b.y, b.y + b.h / 2, b.y + b.h], t.ys);
        if (sxA) { dx += sxA.d; E.guides.push(['v', sxA.t]); }
        if (syA) { dy += syA.d; E.guides.push(['h', syA.t]); }
      }
      for (const [n, x, y] of d.start) { n.x = x + dx; n.y = y + dy; }
      E.touch();
    } else if (d.type === 'resize') resizeMove(d, px, py, e);
    else if (d.type === 'rotate') {
      const a0 = Math.atan2(d.py - d.cy, d.px - d.cx), a1 = Math.atan2(py - d.cy, px - d.cx);
      let delta = ((a1 - a0) * 180) / Math.PI;
      if (d.start.length === 1) {
        let r = d.start[0][3] + delta;
        r = e.shiftKey ? Math.round(r / 15) * 15 : snapAngle(r);
        delta = r - d.start[0][3];
      } else if (e.shiftKey) delta = Math.round(delta / 15) * 15;
      const rad = (delta * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
      for (const [n, x, y, rot] of d.start) {
        const ox = x + n.w / 2 - d.cx, oy = y + n.h / 2 - d.cy;
        n.x = d.cx + ox * c - oy * s - n.w / 2; n.y = d.cy + ox * s + oy * c - n.h / 2;
        n.rot = norm(rot + delta);
      }
      E.rotLabel = Math.round(d.start.length === 1 ? d.start[0][0].rot : delta) + '°';
      E.touch();
    } else if (d.type === 'marquee') { d.x2 = px; d.y2 = py; d.ids = (Math.abs(d.x2 - d.px) + Math.abs(d.y2 - d.py)) * E.view.z > 4 ? marqueeIds(d) : []; queue(); }
    else if (d.type === 'create') { d.x2 = px; d.y2 = py; queue(); }
    else if (d.type === 'draw') { d.pts.push([px, py]); queue(); }
    else if (d.type === 'pathpt') {
      const n = d.node, [lx, ly] = CC.toLocal(n, px, py);
      n.pts[d.i] = [lx / n.w, ly / n.h];
      E.touch();
    }
  }

  // a click (no drag) on something: pick it, or step inside its group to pick one piece of it
  function clickSelect(d) {
    const page = E.activePage(), n = d.click;
    if (!n) return;   // a gap inside the box around the selection: leave the selection alone
    if (n.group && (E.inGroup === n.group || d.groupWas)) { E.inGroup = n.group; E.select([n.id]); return; }
    E.select(withGroup(page, n));
  }

  function up(e) {
    const d = E.drag;
    E.drag = null; E.guides = []; E.rotLabel = null;
    if (!d) return;
    if (d.type === 'paint') { paintCatchUp(d); if (d.fx) laySheet(d, CC.Brushes.end(d.fx, d.sctx)); E.emit('painted', d.brush === 'eraser' ? null : E.paint.color); return commitPaint(d.n, d.canvas); }
    if (d.type === 'guide') {
      cv.style.cursor = 'default';
      if (d.i >= 0 && d.off) d.page.guides[d.dir].splice(d.i, 1);   // dropped back on the ruler
      if (d.i >= 0) E.commit();
      queue();
      return;
    }
    if (d.type === 'move') {
      if (d.moved) E.commit();
      else if (d.dup) { const ids = new Set(d.start.map((x) => x[0].id)), pg = E.activePage(); pg.items = pg.items.filter((x) => !ids.has(x.id)); sceneVer++; E.req(); clickSelect(d); }   // ⌥-click without a drag: no hidden copies left behind
      else if (!e.shiftKey && !(e.metaKey || e.ctrlKey) && e.button !== 2) clickSelect(d);
    }
    else if (d.type === 'resize' || d.type === 'rotate') E.commit();
    else if (d.type === 'pathpt') { normalisePath(d.node); E.commit(); }
    else if (d.type === 'marquee') {
      const x0 = Math.min(d.px, d.x2), y0 = Math.min(d.py, d.y2), x1 = Math.max(d.px, d.x2), y1 = Math.max(d.py, d.y2);
      if ((x1 - x0) * E.view.z < 4 && (y1 - y0) * E.view.z < 4) {   // just a click
        if (d.click && !d.add) E.select(withGroup(d.page, d.click));
        else if (d.click) E.select([d.click.id], true);
        else if (!d.add) E.clearSel();
        queue();
        return;
      }
      const ids = marqueeIds(d);
      if (d.add) E.select(ids.filter((id) => !E.sel.has(id)), true); else { E.inGroup = null; E.select(ids); }
      E.emit('marquee', { page: d.page, x: x0, y: y0, w: x1 - x0, h: y1 - y0, ids });
    } else if (d.type === 'create') finishCreate(d);
    else if (d.type === 'draw') finishDraw(d);
    queue();
  }

  function dbl(e) {
    const [sx, sy] = rectPt(e);
    const page = pageAtScreen(sx, sy);
    if (!page || E.tool !== 'select') { if (E.tool === 'pen') penFinish(false); return; }
    const [px, py] = screenToPage(page, sx, sy);
    if (E.pathEdit) { insertPathPoint(page, px, py); return; }
    const n = hitNode(page, px, py);
    if (!n) return;
    if (n.kind === 'text') E.startEdit(n.id);
    else if (n.kind === 'path') { E.select(n.id); E.pathEdit = n.id; queue(); CC.toast('Drag the points. Double-click a line to add one; Alt-click a point to remove it. Esc when done.'); }
    else if (n.group) { E.inGroup = n.group; E.select(n.id); }
    else if (n.kind === 'image' && !n.paint) E.emit('replace-image', n);
    else if (n.kind === 'video') CC.Media.togglePreview(E.doc, n);
    else if (E.dblHandlers && E.dblHandlers[n.kind]) E.dblHandlers[n.kind](n, page);
  }

  const cursorFor = (h) => ({ n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' }[h]);
  const norm = (r) => { r %= 360; if (r > 180) r -= 360; if (r <= -180) r += 360; return CC.round(r, 2); };
  const snapAngle = (r) => { for (const t of [0, 90, 180, -90, -180, 45, -45, 135, -135]) if (Math.abs(r - t) < 3) return t; return r; };

  // ---------- transform ----------
  function startTransform(h, px, py, e) {
    const f = frame();
    const nodes = f.nodes;
    const snap = nodes.map((n) => [n, n.x, n.y, n.rot || 0, n.w, n.h, n.size]);
    if (h === 'rot') { E.drag = { type: 'rotate', cx: f.cx, cy: f.cy, px, py, start: snap }; return; }
    E.drag = { type: 'resize', h, f: Object.assign({}, f), px, py, start: snap, alt: e.altKey };
  }

  function resizeMove(d, px, py, e) {
    const f = d.f;
    if (d.h === 'p1' || d.h === 'p2') { // line end points
      const n = f.one, other = d.h === 'p1' ? framePt(f, 1, 0) : framePt(f, -1, 0);
      let [ex, ey] = [px, py];
      if (e.shiftKey) {
        const a = Math.round(Math.atan2(ey - other[1], ex - other[0]) / (Math.PI / 12)) * (Math.PI / 12), L = Math.hypot(ex - other[0], ey - other[1]);
        ex = other[0] + Math.cos(a) * L; ey = other[1] + Math.sin(a) * L;
      }
      const [ax, ay] = d.h === 'p1' ? [ex, ey] : other, [bx, by] = d.h === 'p1' ? other : [ex, ey];
      const len = Math.max(4, Math.hypot(bx - ax, by - ay));
      n.w = len; n.rot = norm((Math.atan2(by - ay, bx - ax) * 180) / Math.PI);
      n.x = (ax + bx) / 2 - len / 2; n.y = (ay + by) / 2 - n.h / 2;
      E.touch();
      return;
    }
    const [hx, hy] = HANDLES[d.h];
    const a = (f.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const wx = px - d.px, wy = py - d.py;
    let dx = wx * c + wy * s, dy = -wx * s + wy * c; // pointer move in frame space
    const one = f.one;
    const corner = hx && hy;
    const keepAspect = corner && (one ? (one.kind === 'image' || one.kind === 'video' || one.kind === 'text' || one.kind === 'chart' || one.kind === 'path' || (one.shape || '').startsWith('icon:')) !== e.shiftKey : !e.shiftKey);
    let nw = f.w + hx * dx * (d.alt ? 2 : 1), nh = f.h + hy * dy * (d.alt ? 2 : 1);
    if (!hx) nw = f.w;
    if (!hy) nh = f.h;
    if (keepAspect) {   // follow the pointer along the corner's diagonal, so thin boxes don't jump in size
      const m = d.alt ? 2 : 1, k = Math.max(0.01, 1 + (m * (hx * dx * f.w + hy * dy * f.h)) / (f.w * f.w + f.h * f.h));
      nw = f.w * k; nh = f.h * k;
    }
    nw = Math.max(4, nw); nh = Math.max(4, nh);
    // edge snapping for unrotated single elements
    E.guides = [];
    if (E.snapOn && !f.rot && !keepAspect && !d.alt) {
      const page = E.activePage(), t = snapTargets(page, E.sel);
      if (hx) { const edge = hx > 0 ? f.cx - f.w / 2 + nw : f.cx + f.w / 2 - nw; const sA = snapAxis([edge], t.xs); if (sA) { nw += hx * sA.d; E.guides.push(['v', sA.t]); } }
      if (hy) { const edge = hy > 0 ? f.cy - f.h / 2 + nh : f.cy + f.h / 2 - nh; const sA = snapAxis([edge], t.ys); if (sA) { nh += hy * sA.d; E.guides.push(['h', sA.t]); } }
    }
    // new frame centre: the opposite side stays put (or the centre, with Alt)
    let ncx = f.cx, ncy = f.cy;
    if (!d.alt) {
      const ox = (hx * (nw - f.w)) / 2, oy = (hy * (nh - f.h)) / 2;
      ncx += ox * c - oy * s; ncy += ox * s + oy * c;
    }
    const kx = nw / f.w, ky = nh / f.h;
    for (const [n, x0, y0, rot, w0, h0, size0] of d.start) {
      if (one) {
        n.w = w0 * kx; n.h = h0 * ky; n.x = ncx - n.w / 2; n.y = ncy - n.h / 2;
        if (n.kind === 'text') {
          if (corner) n.size = CC.round(size0 * kx, 1);
          else n.wrap = true;
          CC.R.fitText(n);
          // keep the top edge anchored for text
          const top = framePt({ cx: ncx, cy: ncy, w: n.w, h: h0 * kx, rot }, 0, -1);
          void top;
        }
        if (n.kind === 'chart' && corner) n.size = CC.round(size0 * kx, 1);
      } else {
        const ocx = x0 + w0 / 2 - f.cx, ocy = y0 + h0 / 2 - f.cy;
        n.w = w0 * (rot ? Math.min(kx, ky) : kx); n.h = h0 * (rot ? Math.min(kx, ky) : ky);
        n.x = ncx + ocx * kx - n.w / 2; n.y = ncy + ocy * ky - n.h / 2;
        if (n.kind === 'text') { n.size = CC.round(size0 * Math.min(kx, ky), 1); CC.R.fitText(n); }
      }
    }
    E.touch();
  }

  // ---------- creating things ----------
  function finishCreate(d) {
    let x = Math.min(d.px, d.x2), y = Math.min(d.py, d.y2), w = Math.abs(d.x2 - d.px), h = Math.abs(d.y2 - d.py);
    const clicked = w * E.view.z < 4 && h * E.view.z < 4;
    const page = d.page;
    let n;
    const H = E.toolHandlers[d.tool];
    if (H) { H.create(page, { x, y, w, h, clicked, x1: d.px, y1: d.py, x2: d.x2, y2: d.y2 }); if (!H.sticky) E.setTool('select'); return; }
    if (d.tool === 'line' || d.tool === 'arrow') {
      if (clicked) { d.x2 = d.px + 300; d.y2 = d.py; }
      const len = Math.max(10, Math.hypot(d.x2 - d.px, d.y2 - d.py));
      n = CC.make.line({ w: len, h: 24, stroke: E.draw.color, strokeW: Math.max(2, E.draw.width / 2), end: d.tool === 'arrow' ? 'arrow' : 'none' });
      n.rot = norm((Math.atan2(d.y2 - d.py, d.x2 - d.px) * 180) / Math.PI);
      n.x = (d.px + d.x2) / 2 - len / 2; n.y = (d.py + d.y2) / 2 - 12;
    } else {
      if (clicked) { w = h = Math.min(page.w, page.h) * 0.25; x -= w / 2; y -= h / 2; }
      if (d.tool === 'rect') n = CC.make.shape({ shape: 'rect', x, y, w, h, fill: '#ff6a3d' });
      if (d.tool === 'ellipse') n = CC.make.shape({ shape: 'ellipse', x, y, w, h, fill: '#ffb627' });
      if (d.tool === 'highlight') n = CC.make.shape({ name: 'Highlight', shape: 'rect', x, y, w, h: clicked ? 28 : h, fill: 'rgba(255,225,77,0.55)', blend: 'multiply' });
      if (d.tool === 'cover') n = CC.make.shape({ name: 'Cover-up', shape: 'rect', x, y, w, h: clicked ? 28 : h, fill: d.fill || '#ffffff' });
      if (d.tool === 'note') {
        const box = CC.make.shape({ name: 'Note', shape: 'rect', x, y, w: Math.max(w, 220), h: Math.max(h, 160), fill: '#fff3a6', shadow: { x: 0, y: 4, blur: 12, color: 'rgba(0,0,0,0.18)' }, group: CC.uid('g') });
        const t = CC.make.text({ x: box.x + 16, y: box.y + 14, w: box.w - 32, text: 'Note', size: 22, color: '#4a3d00', group: box.group });
        page.items.push(box, t); E.select([box.id, t.id]); E.commit(); E.setTool('select');
        setTimeout(() => E.startEdit(t.id, true), 0);
        return;
      }
    }
    E.add(n, page, false);
    if (!['highlight', 'cover'].includes(d.tool)) E.setTool('select');
  }

  function finishDraw(d) {
    if (d.pts.length < 2) return;
    const pts = CC.simplify(d.pts, 1.2 / E.view.z);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const pad = E.draw.width / 2;
    const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(1, Math.max(...xs) + pad - x0), h = Math.max(1, Math.max(...ys) + pad - y0);
    const marker = E.draw.mode === 'marker';
    const n = CC.make.path({
      name: marker ? 'Marker' : 'Drawing', x: x0, y: y0, w, h, pts: pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h]),
      smooth: true, closed: false, fill: null, stroke: E.draw.color, strokeW: E.draw.width, opacity: marker ? 0.45 : 1, blend: marker ? 'multiply' : 'source-over',
    });
    d.page.items.push(n);
    E.commit();
  }

  // pen: click to place points, click the first point (or Enter / double-click) to finish
  function penDown(sx, sy, page) {
    page = page || E.activePage();
    if (!E.pen) { E.pen = { page, pts: [] }; E.page = page.id; }
    const pg = E.pen.page;
    const [px, py] = screenToPage(pg, sx, sy);
    const first = E.pen.pts[0];
    if (first && E.pen.pts.length > 2) {
      const [fx, fy] = pageToScreen(pg, first[0], first[1]);
      if (Math.hypot(fx - sx, fy - sy) < 10) return penFinish(true);
    }
    E.pen.pts.push([px, py]);
    queue();
  }
  const penFinish = (closed) => {
    const p = E.pen;
    E.pen = null;
    if (!p || p.pts.length < 2) { queue(); return; }
    // drop the duplicate point a double-click adds
    const pts = p.pts.filter((q, i) => !i || Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) > 1);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    const n = CC.make.path({ name: 'Pen shape', x: x0, y: y0, w, h, pts: pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h]), closed, smooth: false, fill: closed ? '#ffc75f' : null, stroke: E.draw.color, strokeW: Math.max(2, E.draw.width / 2) });
    E.add(n, p.page, true);
  };
  E.penFinish = penFinish;

  // path point editing
  function pathEditDown(e, page, px, py) {
    const f = E.findNode(E.pathEdit);
    if (!f) return false;
    const n = f.node;
    for (let i = 0; i < n.pts.length; i++) {
      const [x, y] = localToPage(n, n.pts[i][0] * n.w, n.pts[i][1] * n.h);
      if (Math.hypot(x - px, y - py) * E.view.z < 8) {
        if (e.altKey && n.pts.length > 2) { n.pts.splice(i, 1); normalisePath(n); E.commit(); return true; }
        E.drag = { type: 'pathpt', node: n, i, page };
        return true;
      }
    }
    return false;
  }
  function insertPathPoint(page, px, py) {
    const f = E.findNode(E.pathEdit);
    if (!f) return;
    const n = f.node, [lx, ly] = CC.toLocal(n, px, py), P = n.pts.map(([x, y]) => [x * n.w, y * n.h]);
    let best = 0, bd = Infinity;
    const segs = n.closed ? P.length : P.length - 1;
    for (let i = 0; i < segs; i++) {
      const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = CC.clamp(((lx - a[0]) * dx + (ly - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const dd = Math.hypot(a[0] + t * dx - lx, a[1] + t * dy - ly);
      if (dd < bd) { bd = dd; best = i; }
    }
    n.pts.splice(best + 1, 0, [lx / n.w, ly / n.h]);
    E.commit();
  }
  const localToPage = (n, lx, ly) => {
    const a = (n.rot * Math.PI) / 180, dx = lx - n.w / 2, dy = ly - n.h / 2;
    return [n.x + n.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), n.y + n.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  function normalisePath(n) {
    const P = n.pts.map(([x, y]) => localToPage(n, x * n.w, y * n.h));
    const rot = n.rot; n.rot = 0;
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
    Object.assign(n, { x: x0, y: y0, w, h, pts: P.map(([x, y]) => [(x - x0) / w, (y - y0) / h]) });
    void rot;
  }

  // ---------- painting ----------
  const PAINT_RES = 1.5;
  function paintTarget(page) {
    const sel = E.selNodes().find((n) => n.paint && !n.locked && !n.hidden);
    if (sel) return sel;
    if (E.paintLayer) { const f = E.findNode(E.paintLayer); if (f && f.page === page && !f.node.locked && !f.node.hidden) return f.node; }
    const n = CC.make.image({ name: 'Paint layer', paint: true, x: 0, y: 0, w: page.w, h: page.h, asset: null });
    page.items.push(n);
    E.paintLayer = n.id;
    E.emit('change-live');
    return n;
  }
  const liveCanvasFor = (n) => {
    const w = Math.max(1, Math.round(Math.min(n.w * PAINT_RES, 4096))), h = Math.max(1, Math.round(Math.min(n.h * PAINT_RES, 4096)));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const lv = CC.R.live.get(n.id);
    const src = lv && lv.asset === n.asset ? lv.canvas : CC.R.paintNow(E.doc, n);
    if (n.asset && E.doc.assets[n.asset] && !src) return null; // a saved picture that is still being unpacked
    if (src) c.getContext('2d').drawImage(src, 0, 0, w, h);
    return c;
  };
  function paintDown(e, sx, sy, page) {
    if (E.tool === 'picker') {
      const col = sampleScreen(sx, sy);
      E.paint.color = col; E.draw.color = col;
      E.emit('paint'); CC.toast('Picked ' + col);
      return;
    }
    page = page || E.activePage();
    if (page.id !== E.page) { E.page = page.id; E.sel.clear(); E.emit('select'); }
    const n = paintTarget(page);
    const canvas = liveCanvasFor(n);
    if (!canvas) { CC.toast('One moment, the layer is still loading…'); return; }
    const kx = canvas.width / n.w, ky = canvas.height / n.h;
    const toPx = (sx2, sy2) => { const [px, py] = screenToPage(page, sx2, sy2); const [lx, ly] = CC.toLocal(n, px, py); return [lx * kx, ly * ky]; };
    if (E.tool === 'bucket') {
      const [x, y] = toPx(sx, sy);
      floodFill(canvas, Math.floor(x), Math.floor(y), E.paint.color, E.paint.tolerance);
      E.emit('painted', E.paint.color);
      return commitPaint(n, canvas);
    }
    const inside = E.paint.inside && E.tool !== 'eraser';
    if (inside && !n.asset) { CC.toast('This layer is empty. “Paint inside only” colours over paint that is already there.'); return; }
    const base = document.createElement('canvas'); base.width = canvas.width; base.height = canvas.height;
    base.getContext('2d').drawImage(canvas, 0, 0);
    CC.R.live.set(n.id, { canvas, asset: 'stroke' });
    sceneVer++;
    E.drag = { type: 'paint', n, canvas, base, toPx, k: kx, pts: [toPx(sx, sy)], brush: E.tool === 'eraser' ? 'eraser' : E.paint.brush,
      mirror: E.paint.mirror === 'off' ? null : E.paint.mirror, steady: E.paint.steady || 0, comp: E.tool === 'eraser' ? 'destination-out' : inside ? 'source-atop' : 'source-over' };
    E.drag.at = E.drag.pts[0].slice(); E.drag.raw = E.drag.at;
    const d = E.drag;
    if (CC.Brushes.has(d.brush)) {   // a styled brush: its marks pile up on their own sheet, laid over the layer as you go
      d.fx = CC.Brushes.begin(d.brush, { size: E.paint.size * kx, color: E.paint.color, k: kx });
      d.stroke = document.createElement('canvas'); d.stroke.width = canvas.width; d.stroke.height = canvas.height;
      d.sctx = d.stroke.getContext('2d'); d.op = E.paint.opacity * CC.Brushes.alpha(d.brush);
      laySheet(d, CC.Brushes.to(d.fx, d.sctx, d.pts[0][0], d.pts[0][1]));
      queue();
      return;
    }
    paintMove(sx, sy);
  }
  // put the changed part of a styled stroke onto the layer: the layer as it was, then the stroke at its strength
  function laySheet(d, box) {
    if (!box) return;
    const W = d.canvas.width, H = d.canvas.height;
    const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), x1 = Math.min(W, Math.ceil(box[2])), y1 = Math.min(H, Math.ceil(box[3]));
    if (x1 <= x0 || y1 <= y0) return;
    const c = d.canvas.getContext('2d'), w = x1 - x0, h = y1 - y0;
    // with a mirror on, the same piece is also laid at its mirrored places; each place gets every copy of the
    // stroke that reaches it, so strokes that cross the middle line stay whole
    for (const [fx, fy] of flips(d)) {
      const rx = fx ? W - x1 : x0, ry = fy ? H - y1 : y0;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.beginPath(); c.rect(rx, ry, w, h); c.clip();
      c.clearRect(rx, ry, w, h);
      c.drawImage(d.base, rx, ry, w, h, rx, ry, w, h);
      c.globalAlpha = d.op; c.globalCompositeOperation = d.comp || 'source-over';
      for (const [gx, gy] of flips(d)) { c.setTransform(gx ? -1 : 1, 0, 0, gy ? -1 : 1, gx ? W : 0, gy ? H : 0); c.drawImage(d.stroke, 0, 0); }
      c.restore();
    }
  }
  // which copies of a stroke are drawn: itself, plus its mirror images
  const FLIPS = { x: [[0, 0], [1, 0]], y: [[0, 0], [0, 1]], both: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  const flips = (d) => FLIPS[d.mirror] || FLIPS.none || (FLIPS.none = [[0, 0]]);
  // Shift: a straight line. Plain brushes stretch a line from where the stroke began (it settles on level,
  // upright or diagonal when it is close to one); brushes that leave marks as they go keep to that line instead.
  const straighten = (d, p) => {
    const a = d.pts[0], dx = p[0] - a[0], dy = p[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 2) return p;
    const walked = d.fx || d.brush === 'spray';
    if (walked) {
      if (d.axis === undefined) { if (len < 10 * d.k) return null; d.axis = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); }
      const t = dx * Math.cos(d.axis) + dy * Math.sin(d.axis);
      return [a[0] + Math.cos(d.axis) * t, a[1] + Math.sin(d.axis) * t];
    }
    const ang = Math.atan2(dy, dx), near = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
    return Math.abs(ang - near) < 0.1 ? [a[0] + Math.cos(near) * len, a[1] + Math.sin(near) * len] : p;
  };
  // "Steady hand" lets the brush trail the pointer; when the button comes up the stroke is carried to where the pointer is
  function paintCatchUp(d) {
    if (!d.steady || d.line || !d.raw) return;
    if (Math.hypot(d.raw[0] - d.at[0], d.raw[1] - d.at[1]) < 0.8) return;
    d.steady = 0; paintPoint(d, d.raw);
  }
  function paintMove(sx, sy, shift) {
    const d = E.drag;
    let p = d.toPx(sx, sy);
    d.raw = p;
    if (shift) {
      p = straighten(d, p); if (!p) return;
      if (!d.fx && d.brush !== 'spray') { d.line = true; d.pts.length = 1; d.pts.push(p); d.at = p; return paintPoint(d, null); }
    } else if (d.steady && d.pts.length > 1) {
      const f = 1 - (d.steady / 100) * 0.92;
      p = [d.at[0] + (p[0] - d.at[0]) * f, d.at[1] + (p[1] - d.at[1]) * f];
    }
    d.line = false;
    paintPoint(d, p);
  }
  // carry the stroke on to one more point (null: just draw the points it has again)
  function paintPoint(d, p) {
    if (p) {
      const last = d.pts[d.pts.length - 1];
      if (d.pts.length > 1 && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) return;
      d.pts.push(p); d.at = p;
    }
    if (d.fx) { laySheet(d, CC.Brushes.to(d.fx, d.sctx, p[0], p[1])); queue(); return; }
    const size = E.paint.size * d.k, col = E.paint.color, op = E.paint.opacity;
    const c = d.canvas.getContext('2d'), W = d.canvas.width, H = d.canvas.height;
    if (d.brush === 'spray') {
      const dots = Math.round(size * 0.9), dot = Math.max(1, d.k);
      c.save(); c.globalCompositeOperation = d.comp;
      c.fillStyle = CC.withAlpha(col, op);
      for (let i = 0; i < dots; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * size, x = p[0] + Math.cos(a) * r, y = p[1] + Math.sin(a) * r;
        for (const [fx, fy] of flips(d)) c.fillRect(fx ? W - x - dot : x, fy ? H - y - dot : y, dot, dot);
      }
      c.restore();
      queue();
      return;
    }
    // redraw the whole stroke over the snapshot so overlapping parts don't darken
    const st = d.stroke || (d.stroke = document.createElement('canvas'));
    if (st.width !== W || st.height !== H) { st.width = W; st.height = H; }
    const s = st.getContext('2d');
    s.clearRect(0, 0, W, H);
    s.strokeStyle = s.fillStyle = d.brush === 'eraser' ? '#000' : col;
    s.lineJoin = 'round'; s.lineCap = d.brush === 'marker' ? 'square' : 'round';
    s.lineWidth = d.brush === 'pencil' ? Math.max(1, size * 0.18) : size;
    if (d.brush === 'glow') { s.shadowColor = col; s.shadowBlur = size * 1.2; s.lineWidth = size * 0.45; }
    if (d.brush === 'soft') { s.shadowColor = col; s.shadowBlur = size * 0.8; s.lineWidth = size * 0.6; }
    if (d.brush === 'nib') {
      const nx = size * 0.5 * Math.cos(Math.PI / 4), ny = -size * 0.5 * Math.sin(Math.PI / 4);
      for (let i = 1; i < d.pts.length; i++) {
        const [ax, ay] = d.pts[i - 1], [bx, by] = d.pts[i];
        s.beginPath(); s.moveTo(ax - nx, ay - ny); s.lineTo(ax + nx, ay + ny); s.lineTo(bx + nx, by + ny); s.lineTo(bx - nx, by - ny); s.closePath(); s.fill();
      }
    } else {
      s.beginPath();
      const P = d.pts;
      s.moveTo(P[0][0], P[0][1]);
      if (P.length < 3) s.lineTo(P[P.length - 1][0] + 0.01, P[P.length - 1][1]);
      for (let i = 1; i < P.length - 1; i++) s.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      if (P.length >= 3) s.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      s.stroke();
    }
    c.save();
    c.globalCompositeOperation = 'copy'; c.drawImage(d.base, 0, 0);
    c.globalCompositeOperation = d.comp;
    c.globalAlpha = d.brush === 'marker' ? op * 0.5 : op;
    for (const [fx, fy] of flips(d)) { c.setTransform(fx ? -1 : 1, 0, 0, fy ? -1 : 1, fx ? W : 0, fy ? H : 0); c.drawImage(st, 0, 0); }
    c.restore();
    queue();
  }
  // The saved (PNG) form of a stroke is made a moment later, while the hand rests, so lifting the brush never
  // stalls. Until then `src` is worked out on the spot for anything that reads it (saving, exporting, copying).
  const unpacked = new Set(); let packT = 0;
  const packSoon = () => { clearTimeout(packT); packT = setTimeout(packOne, 600); };
  const packOne = () => { if (E.drag) return packSoon(); const f = unpacked.values().next().value; if (f) f(); if (unpacked.size) packT = setTimeout(packOne, 40); };
  const lazySrc = (a, canvas) => {
    const plain = (v) => { unpacked.delete(make); Object.defineProperty(a, 'src', { value: v, writable: true, enumerable: true, configurable: true }); return v; };
    const make = () => plain(canvas.toDataURL('image/png'));
    Object.defineProperty(a, 'src', { get: make, set: plain, enumerable: true, configurable: true });
    unpacked.add(make); packSoon();
  };
  function commitPaint(n, canvas) {
    const id = CC.uid('a'), a = { name: 'Paint', w: canvas.width, h: canvas.height };
    lazySrc(a, canvas);
    E.doc.assets[id] = a;
    n.asset = id;
    n.fit = { zoom: 1, fx: 0.5, fy: 0.5 };
    CC.R.live.set(n.id, { canvas, asset: id });
    CC.R.keepBits(id, canvas);
    maskCache.delete(n.id);
    E.commit(); E.req();
  }
  function floodFill(canvas, x, y, color, tol) {
    const w = canvas.width, h = canvas.height;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    const img = c.getImageData(0, 0, w, h), d = img.data;
    const i0 = (y * w + x) * 4, t = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
    const f = CC.parseColor(color), fa = Math.round(f.a * 255 * E.paint.opacity);
    const same = (i) => Math.abs(d[i] - t[0]) + Math.abs(d[i + 1] - t[1]) + Math.abs(d[i + 2] - t[2]) + Math.abs(d[i + 3] - t[3]) <= tol * 2;
    if (Math.abs(t[0] - f.r) + Math.abs(t[1] - f.g) + Math.abs(t[2] - f.b) + Math.abs(t[3] - fa) < 4) return;
    const seen = new Uint8Array(w * h), stack = [[x, y]];
    while (stack.length) {
      let [cx, cy] = stack.pop();
      while (cx >= 0 && same((cy * w + cx) * 4) && !seen[cy * w + cx]) cx--;
      cx++;
      let upOk = false, dnOk = false;
      while (cx < w && !seen[cy * w + cx] && same((cy * w + cx) * 4)) {
        const i = (cy * w + cx) * 4;
        seen[cy * w + cx] = 1;
        d[i] = f.r; d[i + 1] = f.g; d[i + 2] = f.b; d[i + 3] = fa;
        if (cy > 0) { const u = ((cy - 1) * w + cx); const ok = !seen[u] && same(u * 4); if (ok && !upOk) { stack.push([cx, cy - 1]); upOk = true; } else if (!ok) upOk = false; }
        if (cy < h - 1) { const v = ((cy + 1) * w + cx); const ok = !seen[v] && same(v * 4); if (ok && !dnOk) { stack.push([cx, cy + 1]); dnOk = true; } else if (!ok) dnOk = false; }
        cx++;
      }
    }
    c.putImageData(img, 0, 0);
  }
  E.floodFill = floodFill;

  const sampleScreen = (sx, sy) => {
    const dpr = window.devicePixelRatio || 1;
    const p = ctx.getImageData(Math.round(sx * dpr), Math.round(sy * dpr), 1, 1).data;
    return CC.hex({ r: p[0], g: p[1], b: p[2] });
  };

  // ---------- text editing ----------
  // the words a ready-made text style comes with ("Add a heading"), still exactly as they were added
  E.isSampleText = (t) => (CC.TEXT_STYLES || []).some((x) => x.o && x.o.text === t);
  E.startEdit = (id, selectAll) => {
    const f = E.findNode(id);
    if (!f || f.node.kind !== 'text' || f.node.locked) return;
    if (E.editing) E.stopEdit();
    E.page = f.page.id;
    E.sel = new Set([id]);
    E.editing = id;
    const n = f.node;
    CC.wakePdf(f.page, id);   // text of an opened PDF: from now on it is drawn fresh over a paper-coloured patch
    const ta = CC.el('textarea', { class: 'text-editor', spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences' });
    ta.value = n.text;
    ta.addEventListener('input', () => { n.text = ta.value; CC.R.fitText(n); positionEditor(); E.touch(); });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); E.stopEdit(); }
      if ((e.metaKey || e.ctrlKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        const k = e.key.toLowerCase();
        if (k === 'b') n.weight = n.weight >= 600 ? 400 : 700;
        if (k === 'i') n.italic = !n.italic;
        if (k === 'u') n.underline = !n.underline;
        positionEditor(); E.touch(); E.emit('select');
      }
    });
    ta.addEventListener('blur', () => setTimeout(() => { if (E.editing === id && document.activeElement !== ta) E.stopEdit(); }, 120));
    stage.appendChild(ta);
    E.editor = ta;
    positionEditor();
    ta.focus();
    if (selectAll || E.isSampleText(n.text)) ta.select();   // untouched sample words are only a prompt: typing replaces them
    E.emit('select'); E.emit('editing', n); E.req();
  };
  E.stopEdit = () => {
    const id = E.editing;
    if (!id) return;
    E.editing = null;
    const ta = E.editor;
    E.editor = null;
    if (ta) ta.remove();
    const f = E.findNode(id);
    if (f && !f.node.text.trim()) { f.page.items = f.page.items.filter((n) => n.id !== id); E.sel.delete(id); }
    E.commit();
    E.emit('select'); E.emit('editing', null); E.req();
  };
  const positionEditor = () => {
    const ta = E.editor;
    if (!ta || !E.editing) return;
    const f = E.findNode(E.editing);
    if (!f) return;
    const n = f.node, z = E.view.z;
    CC.R.fitText(n);
    const [cx, cy] = pageToScreen(f.page, n.x + n.w / 2, n.y + n.h / 2);
    const pad = n.bg ? (n.bgPad || 0) : 0;
    const w = n.w * z, h = Math.max(n.h, n.size * n.lh) * z;
    Object.assign(ta.style, {
      left: `${cx - w / 2}px`, top: `${cy - (n.h * z) / 2}px`, width: `${w + 2}px`, height: `${h + 4}px`,
      transform: `rotate(${n.rot || 0}deg)`, transformOrigin: `${w / 2}px ${(n.h * z) / 2}px`,
      font: CC.R.fontStr(n, n.size * z), lineHeight: `${n.size * n.lh * z}px`, letterSpacing: `${((n.ls || 0) / 100) * n.size * z}px`,
      color: n.color, textAlign: n.align, padding: `${pad * z}px`, textTransform: n.upper ? 'uppercase' : 'none',
      whiteSpace: n.wrap ? 'pre-wrap' : 'pre', textDecoration: [n.underline && 'underline', n.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
      background: n.bg || 'transparent', borderRadius: `${(n.bgRadius || 0) * z}px`,
    });
  };
  E.positionEditor = positionEditor;

  // ---------- commands ----------
  // A new thing starts in the middle of the page. If something is already there it goes clear BELOW it (then
  // above, when the page has no room left below), so two headings never sit half over each other. A backdrop
  // (anything over half the page) does not count: new things belong on top of it.
  const place = (n, page) => {
    const gap = Math.max(10, Math.round(Math.min(page.w, page.h) * 0.02)), y0 = n.y, nw = n.w || 0, nh = n.h || 0;
    const inWay = (o) => {
      if (o.hidden) return false;
      const ow = o.w || 0, oh = o.h || 0;
      if (ow * oh > page.w * page.h * 0.5) return false;
      const ix = Math.min(o.x + ow, n.x + nw) - Math.max(o.x, n.x), iy = Math.min(o.y + Math.max(oh, 2), n.y + nh) - Math.max(o.y, n.y);
      return ix > Math.min(ow, nw) * 0.2 && iy > 0;
    };
    const run = (down) => {
      n.y = y0;
      for (let k = 0; k < 60; k++) {
        const hit = page.items.filter(inWay);
        if (!hit.length) return true;
        n.y = down ? Math.max(...hit.map((o) => o.y + (o.h || 0))) + gap : Math.min(...hit.map((o) => o.y)) - gap - nh;
        if (down ? n.y + nh > page.h - gap : n.y < gap) return false;
      }
      return false;
    };
    if (run(true) || run(false)) return;
    // a full page: it has to go over something, so it goes in the middle. But never over the last new thing that
    // was put there: it goes clear below that one, and starts a second column a little to the side at the bottom.
    n.y = y0;
    const step = Math.max(10, Math.round(Math.min(page.w, page.h) * 0.03)), x0 = n.x;
    const same = (o) => !o.hidden && Math.abs(o.x + (o.w || 0) / 2 - n.x - nw / 2) < 3 && Math.abs(o.y - n.y) < 3;
    for (let k = 0, col = 0; k < 60; k++) {
      const o = page.items.find(same);
      if (!o) break;
      n.y = o.y + Math.max(o.h || 0, 2) + gap;
      if (n.y + nh > page.h - gap) { col++; if (col > 8) break; n.x = x0 + col * step; n.y = y0 + col * step; }
    }
  };
  E.add = (n, page, select = true, center = false) => {
    page = page || E.activePage();
    if (center) {
      if (n.kind === 'text') CC.R.fitText(n);   // its real height, before a place is chosen for it
      n.x = (page.w - n.w) / 2; n.y = (page.h - n.h) / 2;
      place(n, page);
    }
    if (n.kind === 'text') CC.R.fitText(n);
    page.items.push(n);
    E.page = page.id;
    if (select) E.select(n.id); else E.sel = new Set([n.id]);
    E.commit(); E.emit('select');
    return n;
  };
  E.setTool = (t) => {
    if (E.pen && t !== 'pen') penFinish(false);
    E.tool = t;
    if (!['brush', 'eraser', 'bucket', 'picker'].includes(t)) E.paintLayer = null;
    cv.style.cursor = t === 'select' ? 'default' : t === 'hand' ? 'grab' : t === 'text' ? 'text' : 'crosshair';
    E.emit('tool'); queue();
  };
  E.deleteSel = () => {
    const p = E.activePage();
    p.items = p.items.filter((n) => !E.sel.has(n.id) || n.locked);
    E.sel.clear(); E.commit(); E.emit('select');
  };
  const remapGroups = (nodes) => {
    const m = {};
    for (const n of nodes) if (n.group) n.group = m[n.group] || (m[n.group] = CC.uid('g'));
  };
  E.copy = () => { const s = E.selNodes(); if (s.length) E.clip = CC.clone(s); return s.length; };
  E.cut = () => { if (E.copy()) E.deleteSel(); };
  E.paste = (offset = 24) => {
    if (!E.clip) return;
    const page = E.activePage();
    const copies = CC.clone(E.clip).map((n) => Object.assign(n, { id: CC.uid(n.kind[0]), x: n.x + offset, y: n.y + offset }));
    remapGroups(copies);
    page.items.push(...copies);
    E.select(copies.map((c) => c.id));
    E.clip = CC.clone(copies);
    E.commit();
  };
  E.duplicate = () => { if (E.copy()) E.paste(); };
  E.group = () => {
    const s = E.selNodes();
    if (s.length < 2) return;
    const g = CC.uid('g');
    s.forEach((n) => (n.group = g));
    E.commit(); E.emit('select');
  };
  E.ungroup = () => { E.selNodes().forEach((n) => (n.group = null)); E.commit(); E.emit('select'); };
  E.order = (how) => {
    const p = E.activePage(), sel = p.items.filter((n) => E.sel.has(n.id)), rest = p.items.filter((n) => !E.sel.has(n.id));
    if (!sel.length) return;
    if (how === 'front') p.items = [...rest, ...sel];
    else if (how === 'back') p.items = [...sel, ...rest];
    else {
      const items = p.items.slice(), dir = how === 'forward' ? 1 : -1;
      const idxs = items.map((n, i) => (E.sel.has(n.id) ? i : -1)).filter((i) => i >= 0);
      if (dir > 0) idxs.reverse();
      for (const i of idxs) {
        const j = i + dir;
        if (j < 0 || j >= items.length || E.sel.has(items[j].id)) continue;
        [items[i], items[j]] = [items[j], items[i]];
      }
      p.items = items;
    }
    E.commit();
  };
  E.align = (how) => {
    const s = E.selNodes().filter((n) => !n.locked);
    if (!s.length) return;
    const p = E.activePage();
    const box = s.length === 1 ? { x: 0, y: 0, w: p.w, h: p.h } : CC.aabb(s);
    for (const n of s) {
      const b = CC.aabb([n]);
      if (how === 'left') n.x += box.x - b.x;
      if (how === 'center') n.x += box.x + box.w / 2 - (b.x + b.w / 2);
      if (how === 'right') n.x += box.x + box.w - (b.x + b.w);
      if (how === 'top') n.y += box.y - b.y;
      if (how === 'middle') n.y += box.y + box.h / 2 - (b.y + b.h / 2);
      if (how === 'bottom') n.y += box.y + box.h - (b.y + b.h);
    }
    E.commit();
  };
  E.distribute = (axis) => {
    const s = E.selNodes().filter((n) => !n.locked);
    if (s.length < 3) return CC.toast('Pick three or more things to space evenly.');
    const bs = s.map((n) => [n, CC.aabb([n])]).sort((a, b) => (axis === 'h' ? a[1].x - b[1].x : a[1].y - b[1].y));
    const first = bs[0][1], last = bs[bs.length - 1][1];
    const total = bs.reduce((t, [, b]) => t + (axis === 'h' ? b.w : b.h), 0);
    const span = axis === 'h' ? last.x + last.w - first.x : last.y + last.h - first.y;
    const gap = (span - total) / (bs.length - 1);
    let cur = axis === 'h' ? first.x : first.y;
    for (const [n, b] of bs) {
      if (axis === 'h') { n.x += cur - b.x; cur += b.w + gap; } else { n.y += cur - b.y; cur += b.h + gap; }
    }
    E.commit();
  };
  E.nudge = (dx, dy) => { const s = E.selNodes().filter((n) => !n.locked); if (!s.length) return; s.forEach((n) => { n.x += dx; n.y += dy; }); E.commitSoon(); E.touch(); };
  E.commitSoon = CC.debounce(() => E.commit(), 400);
  E.selectAll = () => { const p = E.activePage(); E.select(p.items.filter((n) => !n.locked && !n.hidden).map((n) => n.id)); };
  // everything on the page of the kind picked, or wearing its colour (words, fills and lines alike)
  const mainColour = (n) => {
    const c = n.kind === 'text' ? n.color : n.kind === 'line' ? n.stroke : n.kind === 'path' ? n.fill || n.stroke : n.kind === 'shape' ? n.fill || n.stroke : null;
    return !c ? null : typeof c === 'string' ? c.toLowerCase() : JSON.stringify(c);
  };
  E.selectSame = (by) => {
    const from = E.selNodes(); if (!from.length) { CC.toast('Pick one thing first.'); return 0; }
    const of = by === 'colour' ? mainColour : (n) => n.kind, want = new Set(from.map(of).filter(Boolean));
    if (!want.size) { CC.toast('This has no colour of its own.'); return 0; }
    const ids = E.activePage().items.filter((n) => !n.locked && !n.hidden && want.has(of(n))).map((n) => n.id);
    E.inGroup = null; E.select(ids); CC.toast(`${ids.length} alike on this page.`);
    return ids.length;
  };
  // two pictures trade places: each frame stays where it is, with its size, shape and edge
  E.tradePictures = () => {
    const two = E.selNodes().filter((n) => n.kind === 'image' && !n.paint && n.asset && !n.locked); if (two.length !== 2) return false;
    const [a, b] = two, was = a.asset; a.asset = b.asset; b.asset = was;
    a.fit = { zoom: 1, fx: 0.5, fy: 0.5 }; b.fit = { zoom: 1, fx: 0.5, fy: 0.5 };
    E.commit(); E.emit('select'); return true;
  };
  // typing in a text box, or a nudge still waiting for its commit, becomes its own step first (redo used to throw the
  // typed words away; undo right after arrow keys went back two steps and lost the nudge)
  E.undo = () => { if (E.editing) E.stopEdit(); else E.commit(); if (CC.Share && CC.Share.undoIn('design')) return; if (E.hist.undo()) { pruneSel(); E.emit('change'); E.emit('select'); E.req(); } };
  E.redo = () => { if (E.editing) E.stopEdit(); else E.commit(); if (CC.Share && CC.Share.redoIn('design')) return; if (E.hist.redo()) { pruneSel(); E.emit('change'); E.emit('select'); E.req(); } };
  const pruneSel = () => {
    if (!E.pageById(E.page)) E.page = E.doc.pages[0].id;
    for (const id of [...E.sel]) if (!E.findNode(id)) E.sel.delete(id);
    CC.R.live.clear();
  };

  // ---------- drawing the editor ----------
  // Each page on screen is painted once into its own off-screen picture and after that simply copied to
  // the screen. While something is dragged, resized, typed or playing, only that thing is painted fresh,
  // between a remembered picture of what lies under it and one of what lies over it.
  const MAXPX = 8e6;   // biggest remembered picture, in pixels
  let frameNo = 0;
  const dropCache = (c) => { for (const L of c.segs || []) if (L.cv) L.cv.width = L.cv.height = 0; c.segs = []; };
  const always = new WeakMap(); // page -> things redrawn every frame (video, animated pictures)
  const alwaysLive = (p) => {
    let a = always.get(p);
    if (!a || a.ver !== sceneVer) {
      const ids = [];
      for (const n of p.items) if (n.kind === 'video' || (n.asset && E.doc.assets[n.asset] && E.doc.assets[n.asset].animated)) ids.push(n.id);
      a = { ver: sceneVer, ids }; always.set(p, a);
    }
    return a.ids;
  };
  const liveFor = (p) => {
    const ids = new Set(alwaysLive(p));
    if (p.id === E.page) {
      const d = dragLive();
      if (d) for (const id of d) ids.add(id);
      else if (touchLive) for (const id of touchLive) ids.add(id);
      if (E.editing) ids.add(E.editing);
    }
    return ids;
  };
  // the stack of things on a page, cut into remembered runs and things painted fresh
  const planFor = (p, live) => {
    const build = (freshAfterLive) => {
      const segs = [{ ids: new Set(), bg: true }];
      let run = segs[0], seenLive = false, runs = 1;
      for (const n of p.items) {
        if (n.hidden) continue;
        const isLive = live.has(n.id);
        if (isLive || (seenLive && (freshAfterLive || (n.blend && n.blend !== 'source-over')))) { seenLive = seenLive || isLive; run = null; segs.push({ node: n }); continue; }
        if (!run) { run = { ids: new Set() }; segs.push(run); runs++; }
        run.ids.add(n.id);
      }
      return { segs, runs };
    };
    const a = build(false);
    return a.runs <= 3 ? a.segs : build(true).segs;
  };
  const cacheFor = (p, k, vis, zooming) => {
    const live = liveFor(p), liveKey = live.size ? [...live].sort().join(',') : '';
    let c = pcache.get(p.id);
    const whole = p.w * k * p.h * k <= MAXPX && p.w * k <= 8192 && p.h * k <= 8192;
    if (c && c.ver === sceneVer && c.liveKey === liveKey && (c.k === k || zooming) &&
        (c.whole || (vis.x >= c.rx && vis.y >= c.ry && vis.x + vis.w <= c.rx + c.rw && vis.y + vis.h <= c.ry + c.rh))) return c;
    if (!c) { c = { segs: [] }; pcache.set(p.id, c); }
    let rx = 0, ry = 0, rw = p.w, rh = p.h, ck = k;
    if (!whole) {   // too big to keep whole: the part on screen plus a margin
      const mx = vis.w * 0.25, my = vis.h * 0.25;
      rx = Math.max(0, Math.floor(vis.x - mx)); ry = Math.max(0, Math.floor(vis.y - my));
      rw = Math.min(p.w, Math.ceil(vis.x + vis.w + mx)) - rx; rh = Math.min(p.h, Math.ceil(vis.y + vis.h + my)) - ry;
      const px = rw * k * rh * k;
      if (px > MAXPX * 1.5) ck = k * Math.sqrt((MAXPX * 1.5) / px);
    }
    const W = Math.max(1, Math.ceil(rw * ck)), H = Math.max(1, Math.ceil(rh * ck)), tx = Math.round(rx * ck), ty = Math.round(ry * ck);
    const old = c.segs.filter((L) => L.cv).map((L) => L.cv);
    const segs = planFor(p, live), t0 = performance.now();
    CC.R.badges = true;
    try {
      for (const L of segs) {
        if (L.node) continue;
        if (!L.bg && !L.ids.size) continue;
        const cvs = old.pop() || document.createElement('canvas');
        if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
        const x = cvs.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
        x.setTransform(ck, 0, 0, ck, -tx, -ty);
        CC.R.paintPage(x, p, E.doc, { k: ck, transparent: !L.bg, skip: (n) => !L.ids.has(n.id) });
        L.cv = cvs;
      }
    } finally { CC.R.badges = false; }
    for (const cvs of old) cvs.width = cvs.height = 0;
    CC.Perf.note('drawing a page', performance.now() - t0);
    Object.assign(c, { ver: sceneVer, liveKey, k, ck, whole, rx, ry, rw, rh, tx, ty, segs });
    return c;
  };

  function render() {
    if (!stage || !cv) return;   // asked to paint before the editor has its canvas (a script that starts early): the first real paint follows init
    const dpr = window.devicePixelRatio || 1;
    if (!stageW) { const r0 = stage.getBoundingClientRect(); stageW = r0.width; stageH = r0.height; }
    const r = { width: stageW, height: stageH };
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; }
    if (!E.doc) return;
    frameNo++;
    const z = E.view.z, k = dpr * z, pos = E.pos();
    const zooming = performance.now() < zoomUntil;
    if (!wsColor) wsColor = getComputedStyle(stage).getPropertyValue('--workspace').trim() || '#e4e0d7';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (!(CC.Look && CC.Look.backdrop(ctx, W, H, dpr, wsColor))) { ctx.fillStyle = wsColor; ctx.fillRect(0, 0, W, H); }
    const [vx0, vy0] = toWorld(0, 0), [vx1, vy1] = toWorld(r.width, r.height);
    const labels = [];
    E.doc.pages.forEach((p, i) => {
      const o = pos[p.id];
      if (o.x > vx1 || o.y > vy1 || o.x + p.w < vx0 || o.y + p.h < vy0) return;
      const PX = Math.round(dpr * (E.view.ox + o.x * z)), PY = Math.round(dpr * (E.view.oy + o.y * z));
      const pw = Math.round(p.w * k), ph = Math.round(p.h * k);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // a soft edge under the page (plain rectangles: a blurred shadow this size is slow to draw)
      const sd = Math.max(1, Math.round(dpr));
      ctx.fillStyle = 'rgba(30,20,60,0.05)'; ctx.fillRect(PX - 3 * sd, PY - 2 * sd, pw + 6 * sd, ph + 7 * sd);
      ctx.fillStyle = 'rgba(30,20,60,0.07)'; ctx.fillRect(PX - sd, PY - sd, pw + 2 * sd, ph + 3 * sd);
      ctx.fillStyle = '#fff'; ctx.fillRect(PX, PY, pw, ph);
      const x0 = Math.max(0, vx0 - o.x), y0 = Math.max(0, vy0 - o.y);
      const vis = { x: x0, y: y0, w: Math.min(p.w, vx1 - o.x) - x0, h: Math.min(p.h, vy1 - o.y) - y0 };
      const c = cacheFor(p, k, vis, zooming);
      c.used = frameNo;
      const s = k / c.ck;
      for (const L of c.segs) {
        if (L.cv) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (s === 1) ctx.drawImage(L.cv, PX + c.tx, PY + c.ty);
          else ctx.drawImage(L.cv, PX + c.tx * s, PY + c.ty * s, L.cv.width * s, L.cv.height * s);
        } else if (L.node && L.node.id !== E.editing) {
          ctx.setTransform(k, 0, 0, k, PX, PY);
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, p.w, p.h); ctx.clip();
          CC.R.badges = true;
          try { CC.R.paintNode(ctx, L.node, E.doc, k); } finally { CC.R.badges = false; }
          ctx.restore();
        }
      }
      labels.push([p, i, o]);
    });
    // page names and the frame round the page being worked on
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 12px -apple-system, "Segoe UI", sans-serif';
    for (const [p, i, o] of labels) {
      const [lx, ly] = toScreen(o.x, o.y);
      ctx.fillStyle = p.id === E.page ? '#e0770a' : '#8d8a82';
      ctx.fillText(`Page ${i + 1}${p.name ? ' — ' + p.name : ''}`, lx, ly - 10);
      if (p.id === E.page && E.doc.pages.length > 1) { ctx.strokeStyle = 'rgba(242,140,22,0.5)'; ctx.lineWidth = 2; const [ex, ey] = toScreen(o.x + p.w, o.y + p.h); ctx.strokeRect(lx - 1, ly - 1, ex - lx + 2, ey - ly + 2); }
    }
    // forget pictures of pages that scrolled away (the most recent few are kept for scrolling back)
    let spare = 0;
    for (const [id, c] of [...pcache].sort((a, b) => b[1].used - a[1].used)) {
      if (c.used === frameNo) continue;
      spare += c.segs.reduce((t, L) => t + (L.cv ? L.cv.width * L.cv.height : 0), 0);
      if (spare > 2 * MAXPX || !E.pageById(id)) { dropCache(c); pcache.delete(id); }
    }
    overlay(dpr);
    if (E.editor) positionEditor();
    if (frameNo % 6 === 0) {   // while scrolling: have the pictures of the next pages unpacked before they arrive
      const ps = E.doc.pages; let hi = -1, lo = ps.length;
      for (const [p, i] of labels) { if (i > hi) hi = i; if (i < lo) lo = i; }
      for (const i of [hi + 1, hi + 2, lo - 1]) if (ps[i]) CC.R.pageReady(E.doc, ps[i]);
    }
    clearTimeout(warmT); warmT = setTimeout(warm, 300);
  }
  E.renderNow = render;
  // When the hand is still, the pages just off screen are painted ahead of time, so scrolling on to them
  // does not stutter. One page at a time, and only while nothing is being pressed, dragged or typed.
  function warm() {
    if (!E.doc || document.hidden) return;
    const now = performance.now();
    if (E.drag || E.editing || now - lastInput < 350 || now < zoomUntil + 200) { warmT = setTimeout(warm, 300); return; }
    const k = (window.devicePixelRatio || 1) * E.view.z, pages = E.doc.pages;
    let lo = -1, hi = -1;
    pages.forEach((p, i) => { const c = pcache.get(p.id); if (c && c.used === frameNo) { if (lo < 0) lo = i; hi = i; } });
    if (lo < 0) return;
    for (const i of [hi + 1, lo - 1, hi + 2]) {
      const p = pages[i];
      if (!p || p.w * k * p.h * k > MAXPX / 2) continue;   // big pages are painted when they come into view
      const c = pcache.get(p.id);
      if (c && c.ver === sceneVer && c.k === k && c.whole) continue;
      if (!CC.R.pageReady(E.doc, p)) { warmT = setTimeout(warm, 120); return; }   // its pictures are still being unpacked
      cacheFor(p, k, { x: 0, y: 0, w: p.w, h: p.h }, false).used = frameNo;
      warmT = setTimeout(warm, 60);
      return;
    }
  }   // for self-tests and timing

  function poly(page, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = pageToScreen(page, x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); }); ctx.closePath(); }

  function overlay(dpr) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const page = E.activePage();
    const accent = '#ff6a3d';
    // squiggles under writing problems
    if (E.showChecks !== false) {
      const r = stage.getBoundingClientRect(), [vx0, vy0] = toWorld(0, 0), [vx1, vy1] = toWorld(r.width, r.height), pos = E.pos();
      for (const p of E.doc.pages) {
        const o = pos[p.id];
        if (o.x > vx1 || o.y > vy1 || o.x + p.w < vx0 || o.y + p.h < vy0) continue; // only pages on screen
        for (const n of p.items) if (n.kind === 'text' && !n.hidden && n.id !== E.editing) squiggles(p, n);
      }
    }
    if (E.hover && !E.sel.has(E.hover) && !E.drag) {
      const f = E.findNode(E.hover);
      if (f) { poly(f.page, CC.corners(f.node)); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    if (E.inGroup) {   // working inside a group: show the group faintly
      const g = page.items.filter((n) => n.group === E.inGroup && !n.hidden);
      if (g.length > 1) { const b = CC.aabb(g); poly(page, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]); ctx.strokeStyle = 'rgba(255,106,61,0.55)'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.stroke(); ctx.setLineDash([]); }
    }
    if (E.drag && E.drag.type === 'marquee' && E.drag.ids.length) {   // what the selection box will pick
      for (const id of E.drag.ids) { const f2 = E.findNode(id); if (f2 && !E.sel.has(id)) { poly(f2.page, CC.corners(f2.node)); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke(); } }
    }
    const sel = E.selNodes();
    for (const n of sel) {
      poly(page, CC.corners(n));
      ctx.strokeStyle = n.locked ? '#ff9f45' : accent; ctx.lineWidth = 1.5; ctx.setLineDash(sel.length > 1 ? [4, 3] : []); ctx.stroke(); ctx.setLineDash([]);
    }
    const f = frame();
    if (f && !E.editing && E.tool === 'select' && !(E.drag && E.drag.type === 'move')) {
      if (f.nodes.length > 1) { poly(page, [framePt(f, -1, -1), framePt(f, 1, -1), framePt(f, 1, 1), framePt(f, -1, 1)]); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke(); }
      if (!E.pathEdit) for (const [k, x, y] of handleList(f)) {
        const [hx, hy] = pageToScreen(page, x, y);
        ctx.beginPath();
        if (k === 'rot') {
          ctx.arc(hx, hy, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.beginPath(); ctx.arc(hx, hy, 4.5, 0.4, Math.PI * 1.6); ctx.stroke();
        } else if (k === 'e' || k === 'w' || k === 'n' || k === 's') {
          const vert = k === 'e' || k === 'w';
          ctx.save(); ctx.translate(hx, hy); ctx.rotate((f.rot * Math.PI) / 180);
          ctx.beginPath(); ctx.roundRect ? ctx.roundRect(vert ? -3.5 : -10, vert ? -10 : -3.5, vert ? 7 : 20, vert ? 20 : 7, 3.5) : ctx.rect(-4, -10, 8, 20);
          ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = accent; ctx.stroke(); ctx.restore();
        } else {
          ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
    }
    if (E.overlayHook && !E.drag) E.overlayHook(ctx, page, (x, y) => pageToScreen(page, x, y), E.view.z);
    drawGuides(page);
    if (E.hits && E.hits.length) {
      ctx.save();
      // only the hits on pages that are on screen
      if (E.hits !== hitsSrc) { hitsSrc = E.hits; hitsByPage = new Map(); for (const h of E.hits) { if (!hitsByPage.has(h.page)) hitsByPage.set(h.page, []); hitsByPage.get(h.page).push(h); } }
      const r = stage.getBoundingClientRect(), [vx0, vy0] = toWorld(0, 0), [vx1, vy1] = toWorld(r.width, r.height), pos = E.pos();
      const onScreen = [];
      for (const p of E.doc.pages) { const o = pos[p.id]; if (o.x > vx1 || o.y > vy1 || o.x + p.w < vx0 || o.y + p.h < vy0) continue; for (const h of hitsByPage.get(p.id) || []) onScreen.push([p, h]); }
      for (const [hp, h] of onScreen) {
        const [a, b] = pageToScreen(hp, h.x, h.y), [c, d] = pageToScreen(hp, h.x + h.w, h.y + h.h);
        ctx.fillStyle = h.on ? 'rgba(255,106,61,0.35)' : 'rgba(255,214,0,0.35)'; ctx.fillRect(a, b, c - a, d - b);
        if (h.on) { ctx.strokeStyle = '#ff6a3d'; ctx.lineWidth = 2; ctx.strokeRect(a - 1, b - 1, c - a + 2, d - b + 2); }
      }
      ctx.restore();
    }
    if (E.rotLabel && E.drag) { pill(E.rotLabel, E.mouse[0] + 18, E.mouse[1] + 18); }
    if (E.rulers) drawRulers(page);
    if (E.drag && E.drag.type === 'resize' && f) pill(`${Math.round(f.one ? f.one.w : CC.aabb(f.nodes).w)} × ${Math.round(f.one ? f.one.h : CC.aabb(f.nodes).h)}`, E.mouse[0] + 18, E.mouse[1] + 18);
    // smart guides
    ctx.strokeStyle = '#ff3d9a'; ctx.lineWidth = 1;
    for (const [dir, v] of E.guides) {
      ctx.beginPath();
      if (dir === 'v') { const [a, b] = pageToScreen(page, v, -2000); const [, d] = pageToScreen(page, v, page.h + 2000); ctx.moveTo(a, b); ctx.lineTo(a, d); }
      else { const [a, b] = pageToScreen(page, -2000, v); const [c] = pageToScreen(page, page.w + 2000, v); ctx.moveTo(a, b); ctx.lineTo(c, b); }
      ctx.stroke();
    }
    const d = E.drag;
    if (d && (d.type === 'marquee' || d.type === 'create')) {
      if (d.type === 'create' && (d.tool === 'line' || d.tool === 'arrow' || (E.toolHandlers[d.tool] && E.toolHandlers[d.tool].line))) {
        const [a, b] = pageToScreen(d.page, d.px, d.py), [c, e] = pageToScreen(d.page, d.x2, d.y2);
        ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, e); ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
      } else {
        poly(d.page, [[d.px, d.py], [d.x2, d.py], [d.x2, d.y2], [d.px, d.y2]]);
        ctx.fillStyle = d.type === 'marquee' ? 'rgba(242,140,22,0.08)' : d.tool === 'highlight' ? 'rgba(255,225,77,0.5)' : d.tool === 'cover' ? (d.fill || '#fff') : 'rgba(242,140,22,0.15)';
        ctx.fill(); ctx.strokeStyle = accent; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (d && d.type === 'draw') {
      ctx.beginPath(); d.pts.forEach(([x, y], i) => { const [a, b] = pageToScreen(d.page, x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
      ctx.strokeStyle = E.draw.color; ctx.globalAlpha = E.draw.mode === 'marker' ? 0.45 : 1; ctx.lineWidth = E.draw.width * E.view.z; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (E.pen) {
      const pts = E.pen.pts.concat([screenToPage(E.pen.page, ...E.mouse)]);
      ctx.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = pageToScreen(E.pen.page, x, y); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
      ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
      E.pen.pts.forEach(([x, y], i) => { const [a, b] = pageToScreen(E.pen.page, x, y); ctx.beginPath(); ctx.rect(a - 4, b - 4, 8, 8); ctx.fillStyle = i ? '#fff' : accent; ctx.fill(); ctx.strokeStyle = accent; ctx.stroke(); });
    }
    if (E.pathEdit) {
      const fnd = E.findNode(E.pathEdit);
      if (fnd) {
        const n = fnd.node;
        ctx.beginPath(); n.pts.forEach(([x, y], i) => { const [a, b] = pageToScreen(fnd.page, ...localToPage(n, x * n.w, y * n.h)); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
        if (n.closed) ctx.closePath();
        ctx.strokeStyle = 'rgba(242,140,22,0.6)'; ctx.lineWidth = 1; ctx.stroke();
        for (const [x, y] of n.pts) { const [a, b] = pageToScreen(fnd.page, ...localToPage(n, x * n.w, y * n.h)); ctx.beginPath(); ctx.rect(a - 5, b - 5, 10, 10); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = accent; ctx.stroke(); }
      }
    }
    if ((E.tool === 'brush' || E.tool === 'eraser') && E.paint.mirror !== 'off') {   // where the mirror line runs
      const pg = E.activePage(), sel = E.selNodes().find((q) => q.paint), f = !sel && E.paintLayer ? E.findNode(E.paintLayer) : null, n = sel || (f && f.node);
      const bx = n ? n.x : 0, by = n ? n.y : 0, bw = n ? n.w : pg.w, bh = n ? n.h : pg.h, m = E.paint.mirror;
      ctx.save(); ctx.strokeStyle = 'rgba(91,123,213,0.9)'; ctx.lineWidth = 1; ctx.setLineDash([6, 5]); ctx.beginPath();
      if (m !== 'y') { const a = pageToScreen(pg, bx + bw / 2, by), b = pageToScreen(pg, bx + bw / 2, by + bh); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      if (m !== 'x') { const a = pageToScreen(pg, bx, by + bh / 2), b = pageToScreen(pg, bx + bw, by + bh / 2); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke(); ctx.restore();
    }
    if ((E.tool === 'brush' || E.tool === 'eraser') && E.mouseIn !== false) {
      ctx.beginPath(); ctx.arc(E.mouse[0], E.mouse[1], Math.max(2, (E.paint.size * E.view.z) / (E.paint.brush === 'pencil' && E.tool === 'brush' ? 10 : 2)), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  function drawGuides(page) {
    const g = page.guides;
    if (!g || E.guidesOn === false || (!(g.v || []).length && !(g.h || []).length)) return;
    ctx.save();
    ctx.strokeStyle = '#12b5cb'; ctx.lineWidth = 1;
    for (const x of g.v || []) { const [a] = pageToScreen(page, x, 0); ctx.beginPath(); ctx.moveTo(Math.round(a) + 0.5, 0); ctx.lineTo(Math.round(a) + 0.5, stageH); ctx.stroke(); }
    for (const y of g.h || []) { const [, b] = pageToScreen(page, 0, y); ctx.beginPath(); ctx.moveTo(0, Math.round(b) + 0.5); ctx.lineTo(stageW, Math.round(b) + 0.5); ctx.stroke(); }
    ctx.restore();
  }
  function drawRulers(page) {
    const z = E.view.z, [ox, oy] = pageToScreen(page, 0, 0);
    let step = 1;   // a "nice" spacing: labels about 60 pixels apart
    for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000]) { step = s; if (s * z >= 56) break; }
    const dark = document.documentElement.classList.contains('dark');
    ctx.save();
    ctx.fillStyle = dark ? '#1f222a' : '#f7f4ee';
    ctx.fillRect(0, 0, stageW, RUL); ctx.fillRect(0, 0, RUL, stageH);
    ctx.strokeStyle = dark ? '#3a3e49' : '#cfc8ba'; ctx.fillStyle = dark ? '#9a978f' : '#6c685f'; ctx.lineWidth = 1;
    ctx.font = '10px -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'top';
    ctx.beginPath();
    for (let v = Math.floor((RUL - ox) / z / step) * step; v * z + ox < stageW; v += step) {
      const x = Math.round(v * z + ox) + 0.5;
      if (x < RUL) continue;
      ctx.moveTo(x, RUL - 8); ctx.lineTo(x, RUL); ctx.fillText(String(v), x + 3, 3);
      for (let k = 1; k < 5; k++) { const m = Math.round((v + (step * k) / 5) * z + ox) + 0.5; ctx.moveTo(m, RUL - 4); ctx.lineTo(m, RUL); }
    }
    for (let v = Math.floor((RUL - oy) / z / step) * step; v * z + oy < stageH; v += step) {
      const y = Math.round(v * z + oy) + 0.5;
      if (y < RUL) continue;
      ctx.moveTo(RUL - 8, y); ctx.lineTo(RUL, y);
      ctx.save(); ctx.translate(3, y + 3); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'top'; ctx.textAlign = 'right'; ctx.fillText(String(v), 0, 0); ctx.restore();
      for (let k = 1; k < 5; k++) { const m = Math.round((v + (step * k) / 5) * z + oy) + 0.5; ctx.moveTo(RUL - 4, m); ctx.lineTo(RUL, m); }
    }
    ctx.moveTo(0, RUL + 0.5); ctx.lineTo(stageW, RUL + 0.5); ctx.moveTo(RUL + 0.5, 0); ctx.lineTo(RUL + 0.5, stageH);
    ctx.stroke();
    // where the pointer is
    if (E.mouseIn !== false) { ctx.strokeStyle = '#ff6a3d'; ctx.beginPath(); ctx.moveTo(E.mouse[0] + 0.5, 0); ctx.lineTo(E.mouse[0] + 0.5, RUL); ctx.moveTo(0, E.mouse[1] + 0.5); ctx.lineTo(RUL, E.mouse[1] + 0.5); ctx.stroke(); }
    ctx.fillStyle = dark ? '#1f222a' : '#f7f4ee'; ctx.fillRect(0, 0, RUL, RUL);
    ctx.restore();
  }
  function pill(text, x, y) {
    ctx.font = '600 11px -apple-system, "Segoe UI", sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = '#17181d'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, 20, 6) : ctx.rect(x, y, w, 20); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(text, x + 6, y + 14);
  }
  function squiggles(page, n) {
    const issues = CC.Check.issues(n);
    if (!issues.length) return;
    const L = CC.R.layout(n);
    for (const is of issues) {
      ctx.strokeStyle = is.kind === 'spelling' ? '#ff3b5c' : is.kind === 'style' ? '#a26bff' : '#2f80ff';
      ctx.lineWidth = 1.4;
      for (const ln of L.lines) {
        const a = Math.max(is.start, ln.start), b = Math.min(is.end, ln.start + ln.s.length);
        if (b <= a && !(is.end === is.start && a === ln.start)) continue;
        const x0 = CC.R.caretX(n, L, ln, a), x1 = Math.max(x0 + 4, CC.R.caretX(n, L, ln, b));
        const y = ln.y + n.size * 0.18;
        ctx.beginPath();
        const steps = Math.max(2, Math.ceil(((x1 - x0) * E.view.z) / 3));
        for (let i = 0; i <= steps; i++) {
          const x = x0 + ((x1 - x0) * i) / steps, yy = y + ((i % 2 ? 1 : -1) * 1.6) / E.view.z;
          const [sx, sy] = pageToScreen(page, ...localToPage(n, x, yy));
          i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
        }
        ctx.stroke();
      }
    }
  }

  return E;
})();
