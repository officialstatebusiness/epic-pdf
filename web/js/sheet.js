'use strict';
// EPIC PDF — the Spreadsheet section. A full-window section of its own (like the photo editor): a ribbon, a
// formula bar, a grid of lettered columns and numbered rows drawn on one canvas (only the cells in view are ever
// drawn, so a hundred thousand rows cost nothing), sheet tabs and a status bar. Several workbooks can be open at
// once; each has a safety copy in the app's store, written shortly after every change.
// This file: the grid, selecting, typing, keys, copy and paste, opening and saving. The ribbon and the dialogs
// are in sheetui.js, charts in sheetchart.js, the starters in sheetstart.js. Written for this app.

CC.Sheet = (() => {
  const S = {}, X = (S._ = {});
  const el = CC.el, K = CC.SheetCalc, B = CC.SheetBook, O = CC.SheetOps, IO = CC.SheetIO, { KEY, MAXR, MAXC, isErr } = K;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const HH = 24;
  let root = null, stage = null, cv = null, g = null, layer = null, editor = null, bar = null, addrIn = null, vbar = null, hbar = null, tipEl = null, probe = null, hintEl = null;
  let raf = 0, ro = null, oldCmd = null, dragTimer = 0, drag = null, G = null, opening = null, forced = null, keepT = 0;
  const col = {}, widths = new Map();
  let fontFamily = 'sans-serif';
  const QUIET = () => ({ top() {}, ribbon() {}, tabs() {}, status() {}, marks() {}, menu() {}, starters: async () => 'blank' });
  const ui = (X.ui = QUIET());
  X.books = []; X.book = null; X.clip = null; X.edit = null; X.painter = null; X.showF = false; X.fillTo = null; X.refs = null;
  const sheet = () => X.book.sheets[X.book.active];
  Object.defineProperty(X, 'sh', { get: () => (X.book ? sheet() : null) });
  Object.defineProperty(X, 'root', { get: () => root });
  Object.defineProperty(X, 'G', { get: () => G });
  const selOf = (sh) => sh.sel || (sh.sel = { r: 0, c: 0, ar: 0, ac: 0, er: 0, ec: 0, boxes: [{ r1: 0, c1: 0, r2: 0, c2: 0 }] });
  const box = () => { const s = selOf(sheet()); return s.boxes[s.boxes.length - 1]; };
  X.sel = () => selOf(sheet()); X.box = box;
  const modalUp = () => !!document.querySelector('.modal-back,.pop.menu,.pal-back,.terms-back,.sh-pop');
  const isField = (t) => !!t && t.nodeType === 1 && (/TEXTAREA|SELECT/.test(t.tagName) || (t.tagName === 'INPUT' && !/range|checkbox|color|button/.test(t.type)));

  // ---------- where rows and columns are ----------
  // Sizes are the usual one except where a row or column was given its own or is hidden, so a place is found by
  // arithmetic plus a short search through the exceptions.
  const axis = (sh, row) => {
    const key = row ? '_axR' : '_axC', a = row ? sh.rowH : sh.colW, h1 = row ? sh.hidR : sh.hidC, h2 = row ? sh.filtR : null, def = row ? sh.defH : sh.defW;
    let ax = sh[key];
    if (ax && ax.a === a && ax.h1 === h1 && ax.h2 === h2 && ax.def === def) return ax;
    const set = new Set();
    for (const k of Object.keys(a)) set.add(+k);
    for (const k of Object.keys(h1)) set.add(+k);
    if (h2) for (const k of Object.keys(h2)) set.add(+k);
    const idx = Int32Array.from([...set].sort((x, y) => x - y)), cum = new Float64Array(idx.length), max = row ? MAXR : MAXC;
    const size = (i) => (h1[i] || (h2 && h2[i]) ? 0 : a[i] || def);
    let s = 0;
    for (let i = 0; i < idx.length; i++) { s += size(idx[i]) - def; cum[i] = s; }
    const before = (i) => { let lo = 0, hi = idx.length; while (lo < hi) { const m = (lo + hi) >> 1; if (idx[m] < i) lo = m + 1; else hi = m; } return lo ? cum[lo - 1] : 0; };
    const pos = (i) => i * def + before(i);
    ax = { a, h1, h2, def, size, pos, max, total: max * def + s, at: (p) => { let lo = 0, hi = max - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pos(m) <= p) lo = m; else hi = m - 1; } return lo; } };
    return (sh[key] = ax);
  };
  X.axis = axis;
  // everything about what is in view right now (sizes in screen points before zoom)
  const geo = () => {
    const sh = sheet(), z = X.book.zoom || 1, W = stage.clientWidth / z, H = stage.clientHeight / z;
    const rows = axis(sh, true), cols = axis(sh, false), v = sh.view || (sh.view = { sx: 0, sy: 0 });
    const fr = Math.min(sh.freeze.r, MAXR - 1), fc = Math.min(sh.freeze.c, MAXC - 1), fy = rows.pos(fr), fx = cols.pos(fc);
    v.sy = clamp(v.sy, 0, Math.max(0, rows.total - fy - 60)); v.sx = clamp(v.sx, 0, Math.max(0, cols.total - fx - 60));
    const lastRow = rows.at(fy + v.sy + H), hw = lastRow >= 99999 ? 62 : lastRow >= 9999 ? 54 : 46;
    const list = (ax, fz, fpos, scroll, extent, head) => {
      const out = [];
      for (let i = 0; i < fz && ax.pos(i) < extent; i++) { const s = ax.size(i); if (s > 0) out.push({ i, p: head + ax.pos(i), s, f: true }); }
      let i = ax.at(fpos + scroll), p = ax.pos(i) - scroll;
      if (i < fz) { i = fz; p = fpos; }
      while (p < extent && i < ax.max) {
        const s = ax.size(i);
        if (s > 0) { out.push({ i, p: head + p, s, f: false }); p += s; i++; } else { const j = ax.at(ax.pos(i)); i = j > i ? j : i + 1; }
      }
      return out;
    };
    G = { sh, z, W, H, hw, hh: HH, rows, cols, fr, fc, fy, fx, sx: v.sx, sy: v.sy, vr: list(rows, fr, fy, v.sy, H - HH, HH), vc: list(cols, fc, fx, v.sx, W - hw, hw), hits: { filter: [], valid: null }, handle: null };
    // where a row's top and bottom, a column's left and right are on the screen; what has scrolled under the frozen part stops at its edge
    G.y = (r) => HH + (r < fr ? rows.pos(r) : Math.max(fy, rows.pos(r) - v.sy));
    G.ye = (r) => HH + (r < fr ? rows.pos(r + 1) : Math.max(fy, Math.min(rows.pos(r + 1) - v.sy, H + 40)));
    G.x = (c) => hw + (c < fc ? cols.pos(c) : Math.max(fx, cols.pos(c) - v.sx));
    G.xe = (c) => hw + (c < fc ? cols.pos(c + 1) : Math.max(fx, Math.min(cols.pos(c + 1) - v.sx, W + 40)));
    G.rowAt = (y) => { const p = y - HH; return p < fy ? rows.at(Math.max(0, p)) : rows.at(p + v.sy); };
    G.colAt = (x) => { const p = x - hw; return p < fx ? cols.at(Math.max(0, p)) : cols.at(p + v.sx); };
    return G;
  };

  // ---------- drawing ----------
  // colours come from the app's look (its CSS variables), read once and kept until restyle()
  const readLook = () => {
    fontFamily = getComputedStyle(root).fontFamily || 'sans-serif';
    probe.style.display = 'block';
    const get = (name, fb) => { probe.style.color = `var(--sheet-${name}, var(--${fb}))`; return getComputedStyle(probe).color || '#888888'; };
    col.bg = get('bg', 'panel'); col.text = get('text', 'text'); col.line = get('line', 'line'); col.head = get('head', 'bg'); col.headText = get('head-text', 'muted');
    col.sel = get('sel', 'accent'); col.headOn = get('head-on', 'accent-soft'); col.mark = get('mark', 'accent2'); col.edge = get('edge', 'muted'); col.selInk = get('sel-ink', 'accent-ink');
    probe.style.display = 'none';
    widths.clear();
  };
  // how bright a colour is (0 dark … 1 light), and the text colour that reads on a filled cell in any look
  const lums = new Map();
  const lum = (c) => {
    let v = lums.get(c);
    if (v !== undefined) return v;
    let m = /^#([0-9a-f]{3,8})$/i.exec(c), r = 128, gr = 128, b = 128;
    if (m) { const h = m[1].length < 6 ? m[1].replace(/./g, '$&$&') : m[1]; r = parseInt(h.slice(0, 2), 16); gr = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
    else if ((m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c))) { r = +m[1]; gr = +m[2]; b = +m[3]; }
    v = (0.2126 * r + 0.7152 * gr + 0.0722 * b) / 255;
    if (lums.size > 4000) lums.clear();
    lums.set(c, v);
    return v;
  };
  const inkOn = (bg) => { const L = lum(bg); return Math.abs(L - lum(col.text)) >= 0.4 ? col.text : L > 0.55 ? '#141a24' : '#ffffff'; };
  const REFCOL = ['#2f6fde', '#d9482b', '#2a9d55', '#9b4fd1', '#c7860a', '#0a8ea0'];
  X.REFCOL = REFCOL;
  const measure = (text) => { const k = g.font + '\n' + text; let w = widths.get(k); if (w === undefined) { if (widths.size > 6000) widths.clear(); w = g.measureText(text).width; widths.set(k, w); } return w; };
  const wrapText = (text, maxW) => {
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(/( +)/)) {
        if (!word) continue;
        if (line && measure(line + word) > maxW) { out.push(line.replace(/ +$/, '')); line = word.trim() ? word : ''; } else line += word;
        while (measure(line) > maxW && line.length > 1) { let n = line.length - 1; while (n > 1 && measure(line.slice(0, n)) > maxW) n--; out.push(line.slice(0, n)); line = line.slice(n); }
      }
      out.push(line);
    }
    return out;
  };
  const fontOf = (s, Z, bold) => `${s && s.i ? 'italic ' : ''}${(s && s.b) || bold ? '700' : '400'} ${((s && s.fs) || 11) * 4 / 3 * Z}px ${fontFamily}`;
  const shown = (sh, r, c, cell) => {
    if (X.showF && cell.f != null) return { text: '=' + cell.f, v: '' };
    const v = cell.dirty ? B.value(X.book, sh, r, c) : cell.v, fi = K.formatInfo(v, cell.s && cell.s.nf);
    return { text: fi.text, v, color: fi.color };
  };
  const arrowBox = (x, y, b, on) => { g.fillStyle = on ? col.sel : col.head; g.fillRect(x, y, b, b); g.strokeStyle = col.edge; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, b - 1, b - 1); g.fillStyle = on ? col.selInk : col.text; g.beginPath(); g.moveTo(x + b * 0.25, y + b * 0.38); g.lineTo(x + b * 0.75, y + b * 0.38); g.lineTo(x + b * 0.5, y + b * 0.7); g.closePath(); g.fill(); };
  const drawNow = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!root || !X.book || !stage.clientWidth) return;
    geo();
    const sh = G.sh, dpr = window.devicePixelRatio || 1, Z = G.z * dpr, P = (v) => Math.round(v * Z);
    const pw = Math.round(stage.clientWidth * dpr), ph = Math.round(stage.clientHeight * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = col.bg; g.fillRect(0, 0, pw, ph);
    const hw = G.hw, sel = selOf(sh), hasCf = sh.cf.length > 0, lw = Math.max(1, Math.round(dpr * 0.75));
    const ux = (c) => hw + G.cols.pos(c) - (c < G.fc ? 0 : G.sx), uy = (r) => HH + G.rows.pos(r) - (r < G.fr ? 0 : G.sy);
    const hits = G.hits;
    const pane = (rowsL, colsL, x0, y0, x1, y1) => {
      if (!rowsL.length || !colsL.length || x1 <= x0 || y1 <= y0) return;
      // while nothing has scrolled, long text and joined cells may run on from the frozen part into the rest
      const wideX = colsL[0].f && G.sx === 0, wideY = rowsL[0].f && G.sy === 0;
      g.save(); g.beginPath(); g.rect(P(x0), P(y0), P(wideX ? G.W : x1) - P(x0), P(wideY ? G.H : y1) - P(y0)); g.clip();
      if (sh.grid !== false) {
        g.fillStyle = col.line;
        for (const C of colsL) g.fillRect(P(C.p + C.s) - 1, P(y0), 1, P(y1) - P(y0));
        for (const R of rowsL) g.fillRect(P(x0), P(R.p + R.s) - 1, P(x1) - P(x0), 1);
      }
      const items = [], merged = sh.merges.length ? new Set() : null, c0 = colsL[0].i, scrolling = !colsL[0].f;
      for (const R of rowsL) {
        // long text whose own cell has scrolled off to the left still shows
        if (scrolling) for (let c = c0 - 1; c >= Math.max(G.fc, c0 - 30); c--) { const cell = sh.cells.get(R.i * KEY + c); if (!cell) continue; if (typeof cell.v === 'string' && !(merged && O.mergeAt(sh, R.i, c)) && G.cols.size(c) > 0) items.push({ r: R.i, c, cell, x0: P(ux(c)), y0: P(R.p), x1: P(ux(c + 1)), y1: P(R.p + R.s) }); break; }
        for (const C of colsL) {
          if (merged) { const m = O.mergeAt(sh, R.i, C.i); if (m) { merged.add(m); continue; } }
          const cell = sh.cells.get(R.i * KEY + C.i);
          if (cell) items.push({ r: R.i, c: C.i, cell, x0: P(C.p), y0: P(R.p), x1: P(C.p + C.s), y1: P(R.p + R.s) });
        }
      }
      if (merged) for (const m of merged) items.push({ r: m.r1, c: m.c1, cell: sh.cells.get(m.r1 * KEY + m.c1) || null, x0: P(ux(m.c1)), y0: P(uy(m.r1)), x1: P(ux(m.c2 + 1)), y1: P(uy(m.r2 + 1)), m });
      // fills (a merged cell covers the lines inside it)
      for (const it of items) {
        const cell = it.cell, s = cell && cell.s;
        if (cell && (cell.v != null || cell.f != null)) { const d = shown(sh, it.r, it.c, cell); it.text = d.text; it.v = d.v; it.fc = d.color; if (hasCf && !X.showF) it.cf = O.cfAt(X.book, sh, it.r, it.c, d.v); }
        const bg = (it.cf && it.cf.bg) || (s && s.bg);
        if (it.m) { g.fillStyle = bg || col.bg; g.fillRect(it.x0, it.y0, it.x1 - it.x0 - (bg ? 0 : 1), it.y1 - it.y0 - (bg ? 0 : 1)); }
        else if (bg) { g.fillStyle = bg; g.fillRect(it.x0, it.y0, it.x1 - it.x0, it.y1 - it.y0); }
        if (it.cf && it.cf.bar) { const t = clamp(it.cf.bar.t, 0, 1), w = (it.x1 - it.x0 - 4 * dpr) * t; g.globalAlpha = 0.55; g.fillStyle = it.cf.bar.color; g.fillRect(it.x0 + 2 * dpr, it.y0 + 3 * dpr, w, it.y1 - it.y0 - 6 * dpr - 1); g.globalAlpha = 1; }
      }
      // words and numbers
      g.textBaseline = 'alphabetic';
      for (const it of items) {
        if (!it.text) continue;
        if (X.edit && X.edit.sh === sh && X.edit.r === it.r && X.edit.c === it.c) continue;
        const cell = it.cell, s = cell.s, v = it.v, pad = Math.round(4 * Z), w = it.x1 - it.x0, h = it.y1 - it.y0;
        let text = it.text;
        g.font = fontOf(s, Z, it.cf && it.cf.b);
        const fs = ((s && s.fs) || 11) * 4 / 3 * Z, formula = X.showF && cell.f != null;
        const al = formula ? 'l' : (s && s.al) || (typeof v === 'number' ? 'r' : typeof v === 'boolean' || isErr(v) ? 'c' : 'l'), va = (s && s.va) || 'b';
        const under = (it.cf && it.cf.bg) || (s && s.bg);
        g.fillStyle = (it.cf && it.cf.c) || (s && s.c) || it.fc || (under ? inkOn(under) : col.text);
        let lines = null, tw = 0, clipR = it.x1 - 1;
        if (((s && s.wr) || text.indexOf('\n') >= 0) && !formula) lines = wrapText(text, Math.max(8, w - 2 * pad));
        else {
          tw = measure(text);
          if (typeof v === 'number' && tw > w - pad) {
            // a number never shows cut short: fewer digits, or a row of # when even that does not fit
            let fit = null;
            if (!s || !s.nf) for (let p = 9; p >= 1 && !fit; p--) { const t = String(+v.toPrecision(p)); if (!/e/.test(t) && measure(t) <= w - pad) fit = t; }
            text = fit || '#'.repeat(Math.max(1, Math.floor((w - pad) / Math.max(1, measure('#')))));
            tw = measure(text);
          } else if (al === 'l' && tw > w - 2 * pad && !it.m && (typeof v === 'string' || formula)) {
            // long text runs on over the empty cells to its right, and the lines between them are cleared
            let c2 = it.c, xr = it.x1;
            while (xr - it.x0 < tw + 2 * pad && c2 + 1 < MAXC && !sh.cells.has(it.r * KEY + c2 + 1) && !(merged && O.mergeAt(sh, it.r, c2 + 1)) && xr < pw) { c2++; xr += Math.round(G.cols.size(c2) * Z); }
            if (c2 > it.c) { const fill = g.fillStyle; g.fillStyle = (s && s.bg) || col.bg; g.fillRect(it.x1 - 1, it.y0, Math.min(xr, it.x0 + tw + 2 * pad) - it.x1, h - 1); g.fillStyle = fill; clipR = xr - 1; }
          }
        }
        const need = lines || tw > clipR - it.x0 - pad;
        if (need) { g.save(); g.beginPath(); g.rect(it.x0, it.y0, clipR - it.x0, h); g.clip(); }
        const tx = al === 'r' ? it.x1 - pad - 1 : al === 'c' ? (it.x0 + it.x1) / 2 : it.x0 + pad;
        g.textAlign = al === 'r' ? 'right' : al === 'c' ? 'center' : 'left';
        const mark = (y, wd) => { if (!s || (!s.u && !s.st)) return; const x = al === 'r' ? tx - wd : al === 'c' ? tx - wd / 2 : tx, t = Math.max(1, Math.round(fs / 14)); if (s.u) g.fillRect(x, Math.round(y + fs * 0.12), wd, t); if (s.st) g.fillRect(x, Math.round(y - fs * 0.3), wd, t); };
        if (lines) {
          const lh = fs * 1.25, total = lines.length * lh;
          let y = va === 't' ? it.y0 + 2 * Z : va === 'm' ? (it.y0 + it.y1 - total) / 2 : Math.max(it.y0 + 2 * Z, it.y1 - 2 * Z - total);
          for (const ln of lines) { const by = y + lh * 0.78; g.fillText(ln, tx, by); mark(by, measure(ln)); y += lh; }
        } else { const by = va === 't' ? it.y0 + 2 * Z + fs * 0.85 : va === 'm' ? (it.y0 + it.y1) / 2 + fs * 0.34 : it.y1 - 2 * Z - fs * 0.25; g.fillText(text, tx, by); mark(by, tw); }
        if (need) g.restore();
      }
      // cell borders and the corner that says "there is a note here"
      for (const it of items) {
        const cell = it.cell, s = cell && cell.s;
        if (s && (s.bt || s.bb || s.bl || s.br)) {
          if (s.bt) { g.fillStyle = s.bt; g.fillRect(it.x0 - 1, it.y0 - 1, it.x1 - it.x0 + 1, lw); }
          if (s.bb) { g.fillStyle = s.bb; g.fillRect(it.x0 - 1, it.y1 - 1, it.x1 - it.x0 + 1, lw); }
          if (s.bl) { g.fillStyle = s.bl; g.fillRect(it.x0 - 1, it.y0 - 1, lw, it.y1 - it.y0 + 1); }
          if (s.br) { g.fillStyle = s.br; g.fillRect(it.x1 - 1, it.y0 - 1, lw, it.y1 - it.y0 + 1); }
        }
        if (cell && cell.n) { const t = Math.round(7 * Z); g.fillStyle = col.mark; g.beginPath(); g.moveTo(it.x1 - 1 - t, it.y0); g.lineTo(it.x1 - 1, it.y0); g.lineTo(it.x1 - 1, it.y0 + t); g.closePath(); g.fill(); }
      }
      // the button on each heading of a filtered table
      const f = sh.filter;
      if (f) for (const R of rowsL) { if (R.i !== f.r1) continue; for (const C of colsL) { if (C.i < f.c1 || C.i > f.c2) continue; const b = Math.round(Math.min(16, R.s - 4) * Z), x = P(C.p + C.s) - b - Math.round(3 * Z), y = P(R.p + R.s) - b - Math.round(3 * Z); arrowBox(x, y, b, !!f.cols[C.i]); hits.filter.push({ c: C.i, x0: x / Z, y0: y / Z, x1: (x + b) / Z, y1: (y + b) / Z }); } }
      g.restore();
    };
    const rf = G.vr.filter((x) => x.f), rs = G.vr.filter((x) => !x.f), cf = G.vc.filter((x) => x.f), cs = G.vc.filter((x) => !x.f);
    const ex = hw + G.fx, ey = HH + G.fy;
    pane(rs, cs, ex, ey, G.W, G.H); pane(rf, cs, ex, HH, G.W, ey); pane(rs, cf, hw, ey, ex, G.H); pane(rf, cf, hw, HH, ex, ey);
    // the selection
    const rect = (b) => ({ x0: G.x(b.c1), y0: G.y(b.r1), x1: Math.min(G.xe(b.c2), G.W + 4), y1: Math.min(G.ye(b.r2), G.H + 4) });
    const outline = (b, color, width, dash) => { const q = rect(b); if (q.x1 <= q.x0 || q.y1 <= q.y0) return; const o = width % 2 ? 0.5 : 0; g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.strokeRect(P(q.x0) - o, P(q.y0) - o, P(q.x1) - P(q.x0), P(q.y1) - P(q.y0)); g.setLineDash([]); };
    g.save(); g.beginPath(); g.rect(P(hw), P(HH), pw, ph); g.clip();
    const act = O.mergeAt(sh, sel.r, sel.c) || { r1: sel.r, c1: sel.c, r2: sel.r, c2: sel.c }, aq = rect(act);
    const main = sel.boxes[sel.boxes.length - 1], w2 = Math.max(2, Math.round(2 * dpr));
    for (const b of sel.boxes) {
      const q = rect(b);
      if (q.x1 <= q.x0 || q.y1 <= q.y0) continue;
      if (b.r1 !== b.r2 || b.c1 !== b.c2 || sel.boxes.length > 1) { g.globalAlpha = 0.14; g.fillStyle = col.sel; g.beginPath(); g.rect(P(q.x0), P(q.y0), P(q.x1) - P(q.x0), P(q.y1) - P(q.y0)); if (b === main && aq.x1 > aq.x0 && aq.y1 > aq.y0) g.rect(P(aq.x0), P(aq.y0), P(aq.x1) - P(aq.x0), P(aq.y1) - P(aq.y0)); g.fill('evenodd'); g.globalAlpha = 1; }
    }
    for (const b of sel.boxes) outline(b, col.sel, b === main ? w2 : lw);
    const mq = rect(main);
    if (!X.edit && mq.x1 > mq.x0 && mq.y1 > mq.y0 && mq.x1 <= G.W && mq.y1 <= G.H) { const hs = Math.round(7 * dpr); g.fillStyle = col.bg; g.fillRect(P(mq.x1) - hs / 2 - 2, P(mq.y1) - hs / 2 - 2, hs + 2, hs + 2); g.fillStyle = col.sel; g.fillRect(P(mq.x1) - hs / 2 - 1, P(mq.y1) - hs / 2 - 1, hs, hs); G.handle = { x: mq.x1, y: mq.y1 }; }
    if (X.fillTo) outline(X.fillTo, col.edge, lw, [4 * dpr, 3 * dpr]);
    if (X.clip && X.clip.sheet === sh && X.clip.book === X.book) outline(X.clip.box, col.sel, lw, [5 * dpr, 4 * dpr]);
    if (X.refs) X.refs.forEach((f, i) => { if (f.sheet === sh) outline(f, REFCOL[i % REFCOL.length], w2, null); });
    // the little arrow on a cell that picks from a list
    const vr = O.validAt(sh, sel.r, sel.c);
    if (vr && !X.edit && aq.x1 > aq.x0 && aq.y1 > aq.y0) { const b = Math.round(Math.min(16, (aq.y1 - aq.y0) - 4) * Z), x = P(aq.x1) - b - Math.round(2 * Z), y = P(aq.y0) + Math.round(((aq.y1 - aq.y0) * Z - b) / 2); arrowBox(x, y, b, false); hits.valid = { rule: vr, x0: x / Z, y0: y / Z, x1: (x + b) / Z, y1: (y + b) / Z }; }
    g.restore();
    // the letters across the top and the numbers down the side
    const inCols = (c) => sel.boxes.some((b) => c >= b.c1 && c <= b.c2), inRows = (r) => sel.boxes.some((b) => r >= b.r1 && r <= b.r2);
    const wholeCol = (c) => sel.boxes.some((b) => c >= b.c1 && c <= b.c2 && b.r1 === 0 && b.r2 >= MAXR - 1), wholeRow = (r) => sel.boxes.some((b) => r >= b.r1 && r <= b.r2 && b.c1 === 0 && b.c2 >= MAXC - 1);
    g.font = `600 ${11 * Z}px ${fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const heads = (list, isCol) => {
      for (const it of list) {
        const whole = isCol ? wholeCol(it.i) : wholeRow(it.i), on = whole || (isCol ? inCols(it.i) : inRows(it.i));
        const x0 = isCol ? P(it.p) : 0, y0 = isCol ? 0 : P(it.p), x1 = isCol ? P(it.p + it.s) : P(hw), y1 = isCol ? P(HH) : P(it.p + it.s);
        g.fillStyle = whole ? col.sel : on ? col.headOn : col.head; g.fillRect(x0, y0, x1 - x0, y1 - y0);
        g.fillStyle = col.line; if (isCol) g.fillRect(x1 - 1, y0, 1, y1 - y0); else g.fillRect(x0, y1 - 1, x1 - x0, 1);
        g.fillStyle = whole ? col.selInk : on ? col.text : col.headText;
        if ((isCol ? x1 - x0 : y1 - y0) > 9 * Z) g.fillText(isCol ? K.colName(it.i) : String(it.i + 1), (x0 + x1) / 2, (y0 + y1) / 2 + Z * 0.5);
        const ax = isCol ? G.cols : G.rows;   // a mark where something is hidden just before this one
        if (it.i > 0 && ax.size(it.i - 1) === 0) { g.fillStyle = col.mark; if (isCol) g.fillRect(x0 - 1, y0, Math.max(2, lw + 1), y1 - y0); else g.fillRect(x0, y0 - 1, x1 - x0, Math.max(2, lw + 1)); }
      }
    };
    g.save(); g.beginPath(); g.rect(P(ex), 0, pw, P(HH)); g.clip(); g.fillStyle = col.head; g.fillRect(P(ex), 0, pw, P(HH)); heads(cs, true); g.restore();
    g.save(); g.beginPath(); g.rect(0, P(ey), P(hw), ph); g.clip(); g.fillStyle = col.head; g.fillRect(0, P(ey), P(hw), ph); heads(rs, false); g.restore();
    heads(cf, true); heads(rf, false);
    g.fillStyle = col.head; g.fillRect(0, 0, P(hw), P(HH));
    g.fillStyle = col.edge; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(P(hw) - 4 * dpr, P(HH) - 14 * dpr); g.lineTo(P(hw) - 4 * dpr, P(HH) - 4 * dpr); g.lineTo(P(hw) - 14 * dpr, P(HH) - 4 * dpr); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.fillStyle = col.line; g.fillRect(0, P(HH) - 1, pw, 1); g.fillRect(P(hw) - 1, 0, 1, ph);
    if (G.fr) { g.fillStyle = col.edge; g.fillRect(0, P(ey) - 1, pw, lw); }
    if (G.fc) { g.fillStyle = col.edge; g.fillRect(P(ex) - 1, 0, lw, ph); }
    bars();
    if (X.charts) X.charts.place();
    if (X.edit) placeEditor(); else park();
  };
  const draw = () => { if (!raf && root) raf = requestAnimationFrame(() => { raf = 0; drawNow(); }); };
  X.draw = draw; X.drawNow = drawNow;

  // ---------- scrolling ----------
  const extent = () => {
    const sh = G.sh, vh = G.H - HH - G.fy, vw = G.W - G.hw - G.fx;
    const eh = Math.max(G.rows.pos(Math.min(MAXR, Math.max(sh.maxR, 0) + 40)) - G.fy, G.sy + vh, vh + 1), ew = Math.max(G.cols.pos(Math.min(MAXC, Math.max(sh.maxC, 0) + 12)) - G.fx, G.sx + vw, vw + 1);
    return { vh, vw, eh, ew };
  };
  const bars = () => {
    if (drag && (drag.kind === 'vbar' || drag.kind === 'hbar')) return;
    const e = extent(), tv = vbar.clientHeight, th = hbar.clientWidth;
    const hv = clamp(tv * e.vh / e.eh, 28, tv), hh = clamp(th * e.vw / e.ew, 28, th);
    vbar.firstChild.style.height = hv + 'px'; vbar.firstChild.style.top = (e.eh > e.vh ? (tv - hv) * G.sy / (e.eh - e.vh) : 0) + 'px';
    hbar.firstChild.style.width = hh + 'px'; hbar.firstChild.style.left = (e.ew > e.vw ? (th - hh) * G.sx / (e.ew - e.vw) : 0) + 'px';
  };
  const scrollBy = (dx, dy) => { const v = sheet().view; v.sx = Math.max(0, v.sx + dx); v.sy = Math.max(0, v.sy + dy); draw(); };
  X.scrollBy = scrollBy;
  X.scrollTo = (sx, sy) => { const sh = sheet(), v = sh.view || (sh.view = { sx: 0, sy: 0 }); v.sx = Math.max(0, sx); v.sy = Math.max(0, sy); draw(); };
  // bring a cell into view
  const reveal = (r, c) => {
    if (!G || G.sh !== sheet()) { if (root && X.book && stage.clientWidth) geo(); else return; }
    const sh = sheet(), v = sh.view, rows = G.rows, cols = G.cols, vh = G.H - HH - G.fy - 14 / G.z, vw = G.W - G.hw - G.fx - 14 / G.z;
    if (r >= G.fr) { const top = rows.pos(r) - G.fy, bot = top + rows.size(r); if (top < v.sy) v.sy = top; else if (bot > v.sy + vh) v.sy = Math.min(top, bot - vh + 1); }
    if (c >= G.fc) { const left = cols.pos(c) - G.fx, right = left + cols.size(c); if (left < v.sx) v.sx = left; else if (right > v.sx + vw) v.sx = Math.min(left, right - vw + 1); }
  };
  X.reveal = reveal;
  const onWheel = (e) => {
    e.preventDefault();
    if (!X.book) return;
    if (e.ctrlKey || e.metaKey) return X.setZoom((X.book.zoom || 1) * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    const k = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1, z = X.book.zoom || 1;
    let dx = e.deltaX * k / z, dy = e.deltaY * k / z;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    scrollBy(dx, dy);
  };
  X.setZoom = (z) => { X.book.zoom = clamp(Math.round(z * 100) / 100, 0.5, 2); widths.clear(); ui.status(); drawNow(); };

  // ---------- selecting ----------
  const norm = (a, b, c, d) => ({ r1: Math.min(a, c), c1: Math.min(b, d), r2: Math.max(a, c), c2: Math.max(b, d) });
  const select = (r, c, o = {}) => {
    const sh = sheet(), sel = selOf(sh);
    r = clamp(r, 0, MAXR - 1); c = clamp(c, 0, MAXC - 1);
    if (o.extend) { sel.boxes[sel.boxes.length - 1] = O.growToMerges(sh, norm(sel.ar, sel.ac, r, c)); sel.er = r; sel.ec = c; }
    else {
      const m = O.mergeAt(sh, r, c), b = m ? { r1: m.r1, c1: m.c1, r2: m.r2, c2: m.c2 } : { r1: r, c1: c, r2: r, c2: c };
      if (m) { r = m.r1; c = m.c1; }
      if (o.add) sel.boxes.push(b); else sel.boxes = [b];
      sel.r = sel.ar = sel.er = r; sel.c = sel.ac = sel.ec = c;
    }
    reveal(o.extend ? r : sel.r, o.extend ? c : sel.c); sync();
  };
  const selectBox = (b, r, c) => { const sel = selOf(sheet()); sel.boxes = [{ r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 }]; sel.r = sel.ar = r == null ? b.r1 : r; sel.c = sel.ac = c == null ? b.c1 : c; sel.er = b.r2; sel.ec = b.c2; sync(); };
  X.select = select; X.selectBox = selectBox;
  const snap = () => { const sh = sheet(), s = selOf(sh); return { id: sh.id, r: s.r, c: s.c, ar: s.ar, ac: s.ac, boxes: s.boxes.map((b) => Object.assign({}, b)) }; };
  const unsnap = (p) => { if (!p) return; const i = X.book.sheets.findIndex((s) => s.id === p.id); if (i < 0) return; X.book.active = i; const s = selOf(sheet()); s.r = s.er = p.r; s.c = s.ec = p.c; s.ar = p.ar; s.ac = p.ac; s.boxes = p.boxes.map((b) => Object.assign({}, b)); reveal(s.r, s.c); };
  // after anything changed or the selection moved: the address box, the formula bar, the status bar, the ribbon marks
  const sync = () => {
    if (!root || !X.book) return;
    const sh = sheet(), sel = selOf(sh);
    if (X.book.active >= X.book.sheets.length) X.book.active = X.book.sheets.length - 1;
    if (addrIn && document.activeElement !== addrIn) addrIn.value = K.addr(sel.r, sel.c);
    if (bar && !X.edit) bar.value = B.input(sh, sel.r, sel.c);
    ui.status(); ui.marks(); draw(); focusGrid();
  };
  X.sync = sync;
  // every change goes through here: it is recorded for Undo, the sums are worked out, and the safety copy is asked for
  const act = (label, fn) => {
    const book = X.book, tx = B.begin(book, label);
    if (!tx.sel) tx.sel = snap();
    let out;
    try { out = fn(book, sheet()); } finally { const step = B.commit(book); if (step) { step.sel2 = snap(); touched(); } }
    sync();
    return out;
  };
  X.act = act;
  const touched = () => { X.book.changed = true; X.book.stamp = Date.now(); ui.top(); if (X.charts) X.charts.redraw(); keepSoon(); };
  X.touched = touched;
  const afterStep = (p) => { unsnap(p); if (X.book.active >= X.book.sheets.length) X.book.active = X.book.sheets.length - 1; touched(); if (X.charts) X.charts.rebuild(); ui.tabs(); sync(); };
  X.undo = () => { if (X.edit) cancelEdit(); const s = B.undo(X.book); if (!s) return CC.toast('Nothing to undo.'); afterStep(s.sel); };
  X.redo = () => { if (X.edit) cancelEdit(); const s = B.redo(X.book); if (!s) return CC.toast('Nothing to redo.'); afterStep(s.sel2); };
  X.goSheet = (i) => {
    const pointing = X.edit && pointable();
    if (X.edit && !pointing && !commitEdit()) return;
    X.book.active = clamp(i, 0, X.book.sheets.length - 1);
    if (X.charts) X.charts.rebuild();
    ui.tabs(); sync(); drawNow();
    if (pointing && X.edit) { X.edit.el = bar; bar.focus(); }   // picking cells on another sheet: the typing goes on in the formula bar
  };

  // ---------- typing in a cell ----------
  // The box for typing always holds the cursor while the grid is in use, parked unseen on the selected cell, so
  // dictation, other-language input and anything else that arrives as text (not as key presses) still lands in the cell.
  const idle = (on) => editor.classList.toggle('idle', on);
  const focusGrid = () => {
    if (!root || !X.book || X.edit || modalUp()) return;
    const a = document.activeElement;
    if (a === editor || (a && root.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) return;
    try { editor.focus({ preventScroll: true }); } catch (e) { /* not on the page yet */ }
  };
  X.focusGrid = focusGrid;
  const park = () => { if (!G) return; const sel = selOf(G.sh), z = G.z; idle(true); editor.style.left = clamp(G.x(sel.c) * z, 0, Math.max(0, stage.clientWidth - 4)) + 'px'; editor.style.top = clamp(G.y(sel.r) * z, 0, Math.max(0, stage.clientHeight - 4)) + 'px'; };
  // true when a click on the grid should put that cell's address into the formula being typed
  const pointable = () => { if (!X.edit) return false; const inp = X.edit.el, t = inp.value; if (t[0] !== '=') return false; const at = inp.selectionStart == null ? t.length : inp.selectionStart; if (X.edit.point && X.edit.point.end === at) return true; const ch = t.slice(0, at).replace(/\s+$/, '').slice(-1); return '=+-*/^&(,:<>;'.includes(ch); };
  const placeEditor = () => {
    const e = X.edit;
    if (!e || !G) return;
    if (e.sh !== G.sh) { idle(true); return; }
    const m = O.mergeAt(e.sh, e.r, e.c) || { r1: e.r, c1: e.c, r2: e.r, c2: e.c }, z = G.z, cell = B.get(e.sh, e.r, e.c), s = cell && cell.s;
    const x = G.x(m.c1) * z, y = G.y(m.r1) * z, w = (G.xe(m.c2) - G.x(m.c1)) * z, h = (G.ye(m.r2) - G.y(m.r1)) * z;
    idle(false);
    editor.style.font = fontOf(s, z);
    editor.style.textAlign = s && s.al === 'c' ? 'center' : s && s.al === 'r' ? 'right' : 'left';
    g.save(); g.font = fontOf(s, z);
    const longest = Math.max(...editor.value.split('\n').map((l) => g.measureText(l).width));
    g.restore();
    editor.style.left = x - 1 + 'px'; editor.style.top = y - 1 + 'px';
    editor.style.width = clamp(Math.max(w + 1, longest + 22), 30, Math.max(60, stage.clientWidth - x - 4)) + 'px';
    editor.style.height = Math.max(h + 1, 10) + 'px';
    if (editor.scrollHeight > editor.clientHeight + 2) editor.style.height = Math.min(editor.scrollHeight + 2, Math.max(60, stage.clientHeight - y - 4)) + 'px';
  };
  // the cells a formula being typed points at get coloured frames
  const showRefs = () => { const e = X.edit, t = e ? e.el.value : ''; X.refs = e && t[0] === '=' ? K.refSpans(t.slice(1)).slice(0, 24).map((f) => Object.assign(f, { sheet: f.sh ? B.sheetNamed(X.book, f.sh) : e.sh })) : null; };
  // how: 'enter' (typing over the cell: arrows finish and move on) or 'edit' (changing what is there: arrows move in the text)
  const startEdit = (text, how, inBar) => {
    if (X.edit || !X.book) return;
    const sh = sheet(), sel = selOf(sh);
    X.edit = { sh, r: sel.r, c: sel.c, how, el: inBar ? bar : editor, point: null };
    const t = text == null ? B.input(sh, sel.r, sel.c) : text;
    editor.value = t; bar.value = t;
    root.classList.add('sh-editing');
    reveal(sel.r, sel.c); drawNow(); placeEditor();
    if (!inBar) { editor.focus(); editor.setSelectionRange(t.length, t.length); }
    showRefs(); draw(); showHint();
  };
  const endEdit = () => { X.edit = null; X.refs = null; hideHint(); idle(true); editor.value = ''; editor.style.width = editor.style.height = ''; root.classList.remove('sh-editing'); if (document.activeElement === bar) bar.blur(); focusGrid(); };
  const backTo = (sh) => { const i = X.book.sheets.indexOf(sh); if (i >= 0 && i !== X.book.active) { X.book.active = i; if (X.charts) X.charts.rebuild(); ui.tabs(); } };
  const cancelEdit = () => { if (!X.edit) return; const e = X.edit; endEdit(); backTo(e.sh); sync(); };
  // true when the cell took what was typed; false when it cannot (the typing stays open and a message says why)
  const commitEdit = () => {
    const e = X.edit;
    if (!e) return true;
    let text = e.el.value;
    if (X.book.sheets.indexOf(e.sh) < 0) { endEdit(); sync(); return true; }
    if (text.length > 1 && text[0] === '=') {
      // brackets left open at the end are closed for you
      let t = text;
      for (let k = 0; k < 6; k++) { try { K.parse(t.slice(1)); text = t; break; } catch (err) { if (!/needs a closing|never closed|too early/.test(err.message)) break; t += ')'; } }
    }
    const rule = O.validAt(e.sh, e.r, e.c);
    if (rule && text !== '' && text[0] !== '=') { const items = O.validItems(X.book, e.sh, rule); if (items.length && !items.some((x) => x.toLowerCase() === text.trim().toLowerCase())) { CC.toast('This cell takes one of: ' + items.slice(0, 8).join(', ') + (items.length > 8 ? '…' : ''), 4500); return false; } }
    if (text === B.input(e.sh, e.r, e.c)) { endEdit(); backTo(e.sh); sync(); return true; }
    backTo(e.sh);
    let why = null;
    const tx = B.begin(X.book, 'Typing'); tx.sel = snap();
    try { if (text === '') { const old = B.get(e.sh, e.r, e.c); if (old) B.setCell(X.book, e.sh, e.r, e.c, B.mk(old, { v: null, f: null })); } else why = B.setInput(X.book, e.sh, e.r, e.c, text); }
    finally { const step = B.commit(X.book); if (step) { step.sel2 = snap(); touched(); } }
    if (why) { CC.toast(why, 5000); return false; }
    endEdit(); fitRow(e.sh, e.r); sync();
    return true;
  };
  X.startEdit = startEdit; X.commitEdit = commitEdit; X.cancelEdit = cancelEdit; X.pointable = pointable;
  // a row grows when wrapped text or a second line needs the room (it never shrinks by itself)
  const fitRow = (sh, r) => {
    if (sh.hidR[r] || !g) return;
    let need = 0;
    const cols = axis(sh, false);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    B.eachIn(sh, { r1: r, c1: 0, r2: r, c2: MAXC - 1 }, (rr, c, cell) => {
      const s = cell.s, t = typeof cell.v === 'string' ? cell.v : '';
      if (!t || !((s && s.wr) || t.includes('\n')) || O.mergeAt(sh, r, c)) return;
      g.font = fontOf(s, 1);
      const n = wrapText(t, Math.max(8, cols.size(c) - 8)).length;
      need = Math.max(need, Math.ceil(n * ((s && s.fs) || 11) * 4 / 3 * 1.25 + 6));
    });
    g.restore();
    if (need > (sh.rowH[r] || sh.defH)) sh.rowH = Object.assign({}, sh.rowH, { [r]: Math.min(need, 400) });
  };
  X.fitRow = fitRow;
  // put a cell address into the formula being typed (clicking, dragging or the arrow keys)
  const pointAt = (r, c, more) => {
    const e = X.edit, inp = e.el, t = inp.value;
    r = clamp(r, 0, MAXR - 1); c = clamp(c, 0, MAXC - 1);
    const a = more && e.point ? e.point.r : r, b = more && e.point ? e.point.c : c;
    const bx = norm(a, b, r, c), ref = (sheet() !== e.sh ? K.quoteSheet(sheet().name) + '!' : '') + (bx.r1 === bx.r2 && bx.c1 === bx.c2 ? K.addr(bx.r1, bx.c1) : K.addr(bx.r1, bx.c1) + ':' + K.addr(bx.r2, bx.c2));
    const from = e.point ? e.point.start : inp.selectionStart == null ? t.length : inp.selectionStart, to = e.point ? e.point.end : inp.selectionEnd == null ? t.length : inp.selectionEnd;
    const next = t.slice(0, from) + ref + t.slice(to);
    editor.value = next; bar.value = next;
    e.point = { start: from, end: from + ref.length, r: a, c: b, r2: r, c2: c };
    inp.focus(); inp.setSelectionRange(e.point.end, e.point.end);
    showRefs(); reveal(r, c); placeEditor(); draw(); showHint();
  };
  // ---------- while a formula is typed: the functions its letters could start, and how the function the cursor is in is written ----------
  // "=su" lists SUM, SUMIF …: ↑ ↓ choose, Tab or a click puts the name and its bracket in, Escape puts the list away.
  // Inside a function's brackets one line shows its shape with the part being typed in bold. All of it comes from K.DOCS.
  let fnNames = null, hint = null;   // hint: { list: [names], pick, from, to, word } while names are offered
  const hideHint = () => { hint = null; if (hintEl) { hintEl.style.display = 'none'; hintEl.textContent = ''; } };
  const formulaAt = (t, at) => {
    // what is before the cursor: the name being typed (if any) and the function whose brackets hold the cursor
    let q = false, depth = 0;
    const calls = [];
    for (let i = 1; i < at; i++) {
      const ch = t[i];
      if (ch === '"') q = !q;
      else if (q) continue;
      else if (ch === '(') { const m = /([A-Za-z][A-Za-z0-9_.]*)$/.exec(t.slice(1, i)); calls.push({ name: m ? m[1].toUpperCase() : '', arg: 0 }); depth++; }
      else if (ch === ')') { if (depth) { calls.pop(); depth--; } }
      else if ((ch === ',' || ch === ';') && calls.length) calls[calls.length - 1].arg++;
    }
    if (q) return null;
    const w = /(^|[=+\-*/^&<>(,;:\s%])([A-Za-z][A-Za-z0-9_.]*)$/.exec(t.slice(0, at));
    const word = w && w[1] !== ':' && !/[A-Za-z0-9_.(]/.test(t[at] || '') ? w[2] : '';
    return { word, from: at - word.length, call: calls.length ? calls[calls.length - 1] : null };
  };
  const placeHint = () => {
    const e = X.edit;
    if (e.el === editor) { hintEl.style.left = Math.max(0, editor.offsetLeft) + 'px'; hintEl.style.top = editor.offsetTop + editor.offsetHeight + 2 + 'px'; }
    else { hintEl.style.left = Math.max(0, bar.getBoundingClientRect().left - layer.getBoundingClientRect().left) + 'px'; hintEl.style.top = '2px'; }
    const over = hintEl.offsetLeft + hintEl.offsetWidth - (layer.clientWidth - 4);
    if (over > 0) hintEl.style.left = Math.max(0, hintEl.offsetLeft - over) + 'px';
  };
  const showHint = () => {
    const e = X.edit;
    if (!e || !hintEl || modalUp()) return hideHint();
    const inp = e.el, t = inp.value, at = inp.selectionStart == null ? t.length : inp.selectionStart;
    const f = t[0] === '=' && inp.selectionStart === inp.selectionEnd ? formulaAt(t, at) : null;
    if (!f) return hideHint();
    const keep = hint && hint.word === f.word && hint.from === f.from ? hint.pick : 0;
    hint = null;
    hintEl.textContent = '';
    if (f.word && !(e.hushed === f.from + ':' + f.word)) {
      if (!fnNames) {
        // everyday ones first, then shorter names before longer: "=su" puts SUM ahead of SUBSTITUTE
        const daily = 'SUM AVERAGE COUNT COUNTA IF IFERROR MIN MAX ROUND SUMIF COUNTIF AVERAGEIF VLOOKUP XLOOKUP INDEX MATCH TODAY NOW DATE TEXT CONCAT LEN LEFT RIGHT MID TRIM UPPER LOWER AND OR ABS'.split(' ');
        const rank = (n) => { const i = daily.indexOf(n); return i < 0 ? 99 : i; };
        fnNames = Object.keys(K.DOCS).sort((a, b) => rank(a) - rank(b) || a.length - b.length || (a < b ? -1 : 1));
      }
      const up = f.word.toUpperCase(), list = fnNames.filter((n) => n.startsWith(up)).slice(0, 8);
      if (list.length && !(list.length === 1 && list[0] === up && t[at] === '(')) {
        hint = { list, pick: Math.min(keep, list.length - 1), from: f.from, to: at, word: f.word };
        list.forEach((n, i) => hintEl.appendChild(el('div', { class: 'sh-fnh' + (i === hint.pick ? ' on' : ''), 'data-n': n, onmousedown: (ev) => { ev.preventDefault(); hint.pick = i; takeHint(); } },
          el('b', { class: 'no-t' }, n), el('span', {}, K.DOCS[n].d))));
        hintEl.appendChild(el('div', { class: 'sh-fnsig no-t' }, '=' + K.DOCS[list[hint.pick]].s));
      }
    }
    if (!hint) {
      const d = f.call && K.DOCS[f.call.name];
      if (!d) return hideHint();
      // the shape, with the part being typed in bold: SUM(number1, number2, …) → the second number after one comma
      const m = /^([^(]*\()(.*)(\))$/.exec(d.s), parts = m ? m[2].split(', ') : [];
      const line = el('div', { class: 'sh-fnsig no-t' });
      if (!m || !parts.length || !parts[0]) line.textContent = '=' + d.s;
      else {
        const many = parts[parts.length - 1] === '…', i = Math.min(f.call.arg, parts.length - (many ? 2 : 1));
        line.append('=' + m[1]);
        parts.forEach((p, k) => { if (k) line.append(', '); line.append(k === i ? el('b', {}, p) : p); });
        line.append(m[3]);
      }
      hintEl.append(line, el('div', { class: 'sh-fnh-d' }, d.d));
    }
    hintEl.style.display = 'block';
    placeHint();
  };
  const takeHint = () => {
    const e = X.edit, h = hint;
    if (!e || !h) return;
    const inp = e.el, t = inp.value, name = h.list[h.pick], open = t[h.to] === '(' ? '' : '(';
    const v = t.slice(0, h.from) + name + open + t.slice(h.to), at = h.from + name.length + 1;
    editor.value = v; bar.value = v; e.point = null;
    inp.focus(); inp.setSelectionRange(at, at);
    showRefs(); placeEditor(); draw(); showHint();
  };
  X.formulaAt = formulaAt;
  const onEditInput = (ev) => {
    const e = X.edit, t = ev.target.value;
    // text that arrived without a key press (dictation, a pasted character, the emoji and symbols window) starts the typing
    if (!e) { if (ev.target === editor && X.book && t !== '' && !modalUp()) startEdit(t, 'enter'); else if (ev.target === editor) editor.value = ''; return; }
    if (ev.target === editor) bar.value = t; else editor.value = t; e.point = null; e.hushed = null; showRefs(); placeEditor(); draw(); showHint();
  };
  // F4: A1 → $A$1 → A$1 → $A1 → A1 for the address the cursor is in
  const cycleDollar = () => {
    const inp = X.edit.el, t = inp.value, at = inp.selectionStart, rx = /\$?[A-Za-z]{1,3}\$?\d{1,7}/g;
    let m;
    while ((m = rx.exec(t))) {
      if (at < m.index || at > m.index + m[0].length) continue;
      const p = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(m[0]), n = { 0: 3, 3: 1, 1: 2, 2: 0 }[(p[1] ? 2 : 0) + (p[3] ? 1 : 0)], out = (n & 2 ? '$' : '') + p[2] + (n & 1 ? '$' : '') + p[4], v = t.slice(0, m.index) + out + t.slice(m.index + m[0].length);
      editor.value = v; bar.value = v; inp.setSelectionRange(m.index + out.length, m.index + out.length); X.edit.point = null; showRefs(); draw(); showHint();
      return;
    }
  };

  // ---------- the mouse ----------
  const spot = (e) => {
    const q = stage.getBoundingClientRect(), z = G.z, x = (e.clientX - q.left) / z, y = (e.clientY - q.top) / z;
    const out = { x, y, area: y < HH ? (x < G.hw ? 'corner' : 'col') : x < G.hw ? 'row' : 'cell', r: G.rowAt(Math.max(y, HH)), c: G.colAt(Math.max(x, G.hw)) };
    const near = 4 / z, inside = (h) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1;
    if (out.area === 'col') { if (Math.abs(x - G.xe(out.c)) <= near) out.edge = out.c; else if (x - G.x(out.c) <= near && out.c > 0) out.edge = out.c - 1; }
    if (out.area === 'row') { if (Math.abs(y - G.ye(out.r)) <= near) out.edge = out.r; else if (y - G.y(out.r) <= near && out.r > 0) out.edge = out.r - 1; }
    if (out.area === 'cell') {
      if (G.handle && !X.edit && Math.abs(x - G.handle.x) <= 5 / z && Math.abs(y - G.handle.y) <= 5 / z) out.handle = true;
      for (const f of G.hits.filter) if (inside(f)) out.filter = f.c;
      if (G.hits.valid && inside(G.hits.valid)) out.valid = G.hits.valid.rule;
    }
    return out;
  };
  const grab = (e) => { try { cv.setPointerCapture(e.pointerId); } catch (err) { /* this pointer cannot be held; the drag still works inside the grid */ } };
  const stopDragTimer = () => { if (dragTimer) { clearInterval(dragTimer); dragTimer = 0; } };
  const onDown = (e) => {
    if (e.button !== 0 || !G || !X.book) return;
    const h = spot(e), sh = sheet(), sel = selOf(sh);
    if (X.charts) X.charts.pick(null);
    if (h.area === 'cell' && X.edit && pointable()) { e.preventDefault(); pointAt(h.r, h.c, false); drag = { kind: 'point' }; grab(e); return; }
    e.preventDefault();
    if (X.edit && !commitEdit()) return;
    const ae = document.activeElement; if (ae && ae !== document.body && ae !== editor && root.contains(ae)) ae.blur();
    if (h.filter != null) return ui.menu('filter', h.filter, e);
    if (h.valid) return ui.menu('valid', h.valid, e);
    grab(e);
    if (h.area === 'corner') return selectBox({ r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, sel.r, sel.c);
    if (h.edge != null) { const isCol = h.area === 'col'; drag = { kind: isCol ? 'colsize' : 'rowsize', i: h.edge, at: isCol ? h.x : h.y, was: isCol ? G.cols.size(h.edge) : G.rows.size(h.edge), before: isCol ? sh.colW : sh.rowH }; return; }
    const firstFree = (list) => (list.find((x) => !x.f) || list[0] || { i: 0 }).i;
    if (h.area === 'col') {
      if (e.shiftKey) sel.boxes[sel.boxes.length - 1] = { r1: 0, c1: Math.min(sel.ac, h.c), r2: MAXR - 1, c2: Math.max(sel.ac, h.c) };
      else { const b = { r1: 0, c1: h.c, r2: MAXR - 1, c2: h.c }; if (e.metaKey || e.ctrlKey) sel.boxes.push(b); else sel.boxes = [b]; sel.r = sel.ar = firstFree(G.vr); sel.c = sel.ac = h.c; }
      drag = { kind: 'colsel' }; sync(); return;
    }
    if (h.area === 'row') {
      if (e.shiftKey) sel.boxes[sel.boxes.length - 1] = { r1: Math.min(sel.ar, h.r), c1: 0, r2: Math.max(sel.ar, h.r), c2: MAXC - 1 };
      else { const b = { r1: h.r, c1: 0, r2: h.r, c2: MAXC - 1 }; if (e.metaKey || e.ctrlKey) sel.boxes.push(b); else sel.boxes = [b]; sel.r = sel.ar = h.r; sel.c = sel.ac = firstFree(G.vc); }
      drag = { kind: 'rowsel' }; sync(); return;
    }
    if (h.handle) { drag = { kind: 'fill', src: Object.assign({}, box()) }; return; }
    select(h.r, h.c, { extend: e.shiftKey, add: (e.metaKey || e.ctrlKey) && !e.shiftKey });
    drag = { kind: 'sel' };
  };
  const dragTo = (e) => {
    const h = spot(e), sh = sheet(), sel = selOf(sh);
    switch (drag.kind) {
      case 'point': pointAt(h.r, h.c, true); break;
      case 'sel': if (h.r !== sel.er || h.c !== sel.ec) select(h.r, h.c, { extend: true }); break;
      case 'colsel': sel.boxes[sel.boxes.length - 1] = { r1: 0, c1: Math.min(sel.ac, h.c), r2: MAXR - 1, c2: Math.max(sel.ac, h.c) }; sync(); break;
      case 'rowsel': sel.boxes[sel.boxes.length - 1] = { r1: Math.min(sel.ar, h.r), c1: 0, r2: Math.max(sel.ar, h.r), c2: MAXC - 1 }; sync(); break;
      case 'colsize': sh.colW = Object.assign({}, drag.before, { [drag.i]: Math.round(clamp(drag.was + h.x - drag.at, 4, 1200)) }); draw(); break;
      case 'rowsize': sh.rowH = Object.assign({}, drag.before, { [drag.i]: Math.round(clamp(drag.was + h.y - drag.at, 4, 800)) }); draw(); break;
      case 'fill': { const s = drag.src, dv = h.r < s.r1 ? s.r1 - h.r : h.r > s.r2 ? h.r - s.r2 : 0, dh = h.c < s.c1 ? s.c1 - h.c : h.c > s.c2 ? h.c - s.c2 : 0; X.fillTo = !dv && !dh ? null : dv >= dh ? { r1: Math.min(s.r1, h.r), c1: s.c1, r2: Math.max(s.r2, h.r), c2: s.c2 } : { r1: s.r1, c1: Math.min(s.c1, h.c), r2: s.r2, c2: Math.max(s.c2, h.c) }; draw(); break; }
    }
  };
  const onMove = (e) => {
    if (!G || !X.book) return;
    if (!drag) {
      const h = spot(e);
      cv.style.cursor = h.edge != null ? (h.area === 'col' ? 'col-resize' : 'row-resize') : h.handle ? 'crosshair' : h.filter != null || h.valid ? 'pointer' : h.area === 'cell' ? (X.painter ? 'copy' : 'cell') : 'default';
      const cell = h.area === 'cell' ? B.get(sheet(), h.r, h.c) : null;
      if (cell && cell.n) { tipEl.textContent = cell.n; tipEl.style.display = 'block'; tipEl.style.left = Math.min(G.xe(h.c) * G.z + 6, stage.clientWidth - 230) + 'px'; tipEl.style.top = G.y(h.r) * G.z + 'px'; } else tipEl.style.display = 'none';
      return;
    }
    dragTo(e);
    // near or past an edge while dragging: keep moving that way
    stopDragTimer();
    if (/^(sel|point|fill|colsel|rowsel)$/.test(drag.kind)) {
      const q = stage.getBoundingClientRect(), dx = e.clientX < q.left + G.hw * G.z ? -1 : e.clientX > q.right - 14 ? 1 : 0, dy = e.clientY < q.top + HH * G.z ? -1 : e.clientY > q.bottom - 14 ? 1 : 0;
      if ((dx && drag.kind !== 'rowsel') || (dy && drag.kind !== 'colsel')) { const last = { clientX: e.clientX, clientY: e.clientY }; dragTimer = setInterval(() => { if (!drag || !root) return stopDragTimer(); const v = sheet().view; v.sx = Math.max(0, v.sx + dx * 40); v.sy = Math.max(0, v.sy + dy * 30); drawNow(); dragTo(last); }, 50); }
    }
  };
  const onUp = () => {
    stopDragTimer();
    const d = drag; drag = null;
    if (!d || !X.book) return;
    const sh = sheet();
    if (d.kind === 'colsize' || d.kind === 'rowsize') {
      const isCol = d.kind === 'colsize', name = isCol ? 'colW' : 'rowH', size = sh[name][d.i];
      sh[name] = d.before;
      if (size !== d.before[d.i]) act(isCol ? 'Column width' : 'Row height', (book) => { const b = box(), whole = isCol ? b.r1 === 0 && b.r2 >= MAXR - 1 && d.i >= b.c1 && d.i <= b.c2 : b.c1 === 0 && b.c2 >= MAXC - 1 && d.i >= b.r1 && d.i <= b.r2, next = Object.assign({}, d.before); if (whole && (isCol ? b.c2 - b.c1 : b.r2 - b.r1) < 5000) for (let i = isCol ? b.c1 : b.r1; i <= (isCol ? b.c2 : b.r2); i++) next[i] = size; else next[d.i] = size; B.setProp(book, sh, name, next); });
      else draw();
      return;
    }
    if (d.kind === 'fill') { const to = X.fillTo; X.fillTo = null; if (to) { act('Fill', (book) => O.fill(book, sh, d.src, to)); selectBox(to, selOf(sh).r, selOf(sh).c); } else draw(); return; }
    if (d.kind === 'sel' && X.painter) { const p = X.painter; X.painter = null; act('Copy the look', (book) => O.drop(book, sh, box(), p, 'formats')); ui.ribbon(); }
  };
  const onDbl = (e) => {
    if (!G || !X.book) return;
    const h = spot(e), sh = sheet();
    if (h.edge != null) return h.area === 'col' ? X.fitCols([h.edge]) : X.fitRows([h.edge]);
    if (h.handle) {   // double-click the fill handle: fill down as far as the column beside it goes
      const b = box(), end = O.filled(sh, b.r1, b.c1 - 1) ? O.region(sh, b.r1, b.c1 - 1).r2 : O.filled(sh, b.r1, b.c2 + 1) ? O.region(sh, b.r1, b.c2 + 1).r2 : b.r2;
      if (end > b.r2) { const to = { r1: b.r1, c1: b.c1, r2: end, c2: b.c2 }; act('Fill', (book) => O.fill(book, sh, Object.assign({}, b), to)); selectBox(to, b.r1, b.c1); }
      return;
    }
    if (h.area === 'cell' && !X.edit) startEdit(null, 'edit');
  };
  // the widest text in the column decides
  X.fitCols = (list) => act('Fit the column', (book, sh) => {
    const next = Object.assign({}, sh.colW);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    for (const c of list) { let w = 0, n = 0; B.eachIn(sh, { r1: 0, c1: c, r2: MAXR - 1, c2: c }, (r, cc, cell) => { if (n++ > 20000 || (cell.v == null && cell.f == null) || O.mergeAt(sh, r, c)) return; g.font = fontOf(cell.s, 1); for (const ln of shown(sh, r, c, cell).text.split('\n')) w = Math.max(w, g.measureText(ln).width); }); if (w) next[c] = Math.round(clamp(w + 14, 24, 600)); else delete next[c]; }
    g.restore();
    B.setProp(book, sh, 'colW', next);
  });
  X.fitRows = (list) => act('Fit the row', (book, sh) => { const next = Object.assign({}, sh.rowH); for (const r of list) delete next[r]; B.setProp(book, sh, 'rowH', next); for (const r of list) fitRow(sh, r); });

  // ---------- keys ----------
  const move = (dr, dc, e) => {
    const sh = sheet(), sel = selOf(sh), mod = e && (e.metaKey || e.ctrlKey), ext = !!(e && e.shiftKey);
    let r = ext && sel.er != null ? sel.er : sel.r, c = ext && sel.ec != null ? sel.ec : sel.c;
    if (mod) { const p = O.edge(sh, r, c, dr, dc); r = p.r; c = p.c; }
    else {
      const m = !ext && O.mergeAt(sh, r, c), rows = axis(sh, true), cols = axis(sh, false);
      if (m) { if (dr > 0) r = m.r2; if (dc > 0) c = m.c2; if (dr < 0) r = m.r1; if (dc < 0) c = m.c1; }
      for (let k = 0; k < 200000; k++) { r += dr; c += dc; if (r < 0 || c < 0 || r >= MAXR || c >= MAXC) { r -= dr; c -= dc; break; } if ((dr ? rows.size(r) : cols.size(c)) > 0) break; }
      if ((dr ? rows.size(r) : cols.size(c)) === 0) { r = ext ? sel.er : sel.r; c = ext ? sel.ec : sel.c; }
    }
    select(r, c, { extend: ext });
  };
  // Enter and Tab go through the cells of the selected range, or simply on to the next cell
  const step = (dr, dc) => {
    const sh = sheet(), sel = selOf(sh), b = box(), m = O.mergeAt(sh, b.r1, b.c1);
    if ((b.r1 === b.r2 && b.c1 === b.c2) || (m && m.r2 === b.r2 && m.c2 === b.c2)) return move(dr, dc, null);
    let r = sel.r + dr, c = sel.c + dc;
    if (dr) { if (r > b.r2) { r = b.r1; c = c + 1 > b.c2 ? b.c1 : c + 1; } else if (r < b.r1) { r = b.r2; c = c - 1 < b.c1 ? b.c2 : c - 1; } }
    else if (c > b.c2) { c = b.c1; r = r + 1 > b.r2 ? b.r1 : r + 1; } else if (c < b.c1) { c = b.c2; r = r - 1 < b.r1 ? b.r2 : r - 1; }
    sel.r = r; sel.c = c; reveal(r, c); sync();
  };
  const DIR = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
  const onKey = (e) => {
    if (!root || !X.book || modalUp()) return;
    const t = e.target, mod = e.metaKey || e.ctrlKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, go = (fn) => { e.preventDefault(); fn(); };
    const mine = t === editor || t === bar;
    e.stopPropagation();
    // the section's own small text boxes (the name, the address): Return does their job, Escape leaves them
    if (!mine && isField(t)) { if (k === 'Escape') t.blur(); else if (k === 'Enter' && t._enter) go(() => t._enter()); return; }
    if (X.edit) {
      const ed = X.edit;
      if (hint && !mod && !e.altKey) {
        if (k === 'ArrowDown' || k === 'ArrowUp') return go(() => { hint.pick = (hint.pick + (k === 'ArrowDown' ? 1 : hint.list.length - 1)) % hint.list.length; showHint(); });
        if (k === 'Tab' && !e.shiftKey) return go(takeHint);
        if (k === 'Escape') return go(() => { ed.hushed = hint.from + ':' + hint.word; showHint(); });
      }
      if (k === 'Escape') return go(cancelEdit);
      if (k === 'Enter' && e.altKey) return go(() => { const i = ed.el, a = i.selectionStart, v = i.value.slice(0, a) + '\n' + i.value.slice(i.selectionEnd); editor.value = v; bar.value = v; i.setSelectionRange(a + 1, a + 1); placeEditor(); });
      if (k === 'Enter') return go(() => { if (commitEdit()) step(e.shiftKey ? -1 : 1, 0); });
      if (k === 'Tab') return go(() => { if (commitEdit()) step(0, e.shiftKey ? -1 : 1); });
      if (k === 'F4') return go(cycleDollar);
      if (DIR[k] && !mod && ed.how === 'enter') {
        const d = DIR[k];
        if (pointable()) return go(() => { const p = ed.point && sheet() === G.sh ? { r: ed.point.r2, c: ed.point.c2 } : { r: ed.r, c: ed.c }; pointAt(p.r + d[0], p.c + d[1], e.shiftKey); });
        return go(() => { if (commitEdit()) move(d[0], d[1], null); });
      }
      if (mod && k === 's') return go(() => { if (commitEdit()) X.save(false); });
      return;
    }
    if (X.charts && X.charts.sel && (k === 'Delete' || k === 'Backspace')) return go(() => X.charts.remove(X.charts.sel));
    const sh = sheet(), sel = selOf(sh);
    if (DIR[k]) return go(() => move(DIR[k][0], DIR[k][1], e));
    switch (k) {
      case 'Enter': return go(() => step(e.shiftKey ? -1 : 1, 0));
      case 'Tab': return go(() => step(0, e.shiftKey ? -1 : 1));
      case 'Home': return go(() => (mod ? select(0, 0, { extend: e.shiftKey }) : select(e.shiftKey ? sel.er : sel.r, 0, { extend: e.shiftKey })));
      case 'End': return go(() => { const u = O.used(sh); if (mod) select(Math.max(0, u.r2), Math.max(0, u.c2), { extend: e.shiftKey }); else select(e.shiftKey ? sel.er : sel.r, Math.max(0, u.c2), { extend: e.shiftKey }); });
      case 'PageDown': case 'PageUp': return go(() => { const from = e.shiftKey ? sel.er : sel.r, n = Math.max(1, G.vr.filter((x) => !x.f).length - 2) * (k === 'PageDown' ? 1 : -1), r = clamp(from + n, 0, MAXR - 1); sh.view.sy = Math.max(0, sh.view.sy + G.rows.pos(r) - G.rows.pos(from)); select(r, e.shiftKey ? sel.ec : sel.c, { extend: e.shiftKey }); });
      case 'Delete': case 'Backspace': return go(() => X.clearSel('values'));
      case 'F2': return go(() => startEdit(null, 'edit'));
      case 'Escape': return go(() => { if (X.painter) { X.painter = null; ui.ribbon(); } if (X.clip) { X.clip = null; draw(); } });
    }
    if (mod) {
      const fmt = (p) => X.format && X.format(p);
      const M = { z: () => (e.shiftKey ? X.redo() : X.undo()), y: X.redo, a: () => selectBox({ r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, sel.r, sel.c), b: () => fmt({ b: 'toggle' }), i: () => fmt({ i: 'toggle' }), u: () => fmt({ u: 'toggle' }),
        s: () => X.save(e.shiftKey), f: () => X.find && X.find(false), h: () => X.find && X.find(true), p: () => X.print && X.print(), n: () => X.newDialog(), o: () => X.openDialog(), x: () => X.copy(true), c: () => X.copy(false),
        d: () => X.fillDir && X.fillDir('down'), r: () => X.fillDir && X.fillDir('right'), ';': () => act('Today', (book) => { B.setInput(book, sh, sel.r, sel.c, K.format(Math.floor(K.nowSerial()), 'm/d/yyyy')); }),
        '=': () => X.setZoom((X.book.zoom || 1) + 0.1), '+': () => X.setZoom((X.book.zoom || 1) + 0.1), '-': () => X.setZoom((X.book.zoom || 1) - 0.1), 0: () => X.setZoom(1) };
      if (k === ' ') return go(() => selectBox({ r1: 0, c1: box().c1, r2: MAXR - 1, c2: box().c2 }, sel.r, sel.c));
      if (M[k]) go(M[k]);
      return;   // ⌘V is left alone so it arrives as a paste, with what the other program put on the clipboard
    }
    if (e.altKey && e.code === 'Equal') return go(() => X.quickTotal && X.quickTotal());
    if (k === ' ' && e.shiftKey) return go(() => selectBox({ r1: box().r1, c1: 0, r2: box().r2, c2: MAXC - 1 }, sel.r, sel.c));
    if ((e.key.length === 1 && !e.altKey) || e.key === 'Process' || e.key === 'Dead') startEdit('', 'enter');   // the letter itself lands in the box that just took the cursor
  };
  X.onKey = onKey;
  X.clearSel = (what) => act(what === 'values' ? 'Clear' : 'Clear ' + what, (book, sh) => { for (const b of selOf(sh).boxes) B.clear(book, sh, b, what); });

  // ---------- copy, cut, paste ----------
  const bounded = (b) => { const sh = sheet(); return { r1: b.r1, c1: b.c1, r2: Math.min(b.r2, Math.max(sh.maxR, b.r1)), c2: Math.min(b.c2, Math.max(sh.maxC, b.c1)) }; };
  X.bounded = bounded;
  const elsewhere = (t) => !!t && t.nodeType === 1 && t !== editor && root.contains(t) && isField(t);   // typing in one of the section's own small boxes
  const lift = (cut) => { const sh = sheet(), b = bounded(box()), block = O.lift(X.book, sh, b), text = IO.rowsOf(X.book, sh, b).map((r) => r.map((t) => (/[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t)).join('\t')).join('\n'); X.clip = { block, text, html: IO.toHTML(X.book, sh, b), book: X.book, sheet: sh, box: b, cut: !!cut }; draw(); return X.clip; };
  const onCopy = (e) => {
    if (!root || !X.book) return;
    if (!forced && (modalUp() || X.edit || elsewhere(e.target))) return;
    e.stopPropagation();
    const c = lift(forced ? forced.cut : e.type === 'cut');
    if (forced) forced.done = true;
    e.clipboardData.setData('text/plain', c.text); e.clipboardData.setData('text/html', c.html); e.preventDefault();
  };
  const same = (a, b) => String(a || '').replace(/\r\n?/g, '\n').replace(/\n$/, '') === String(b || '').replace(/\n$/, '');
  // how: 'all' | 'values' | 'formats' | 'formulas'
  X.pasteClip = (how) => {
    const c = X.clip, sh = sheet();
    if (!c) return false;
    let out;
    act(c.cut ? 'Move' : 'Paste', (book) => {
      out = O.drop(book, sh, box(), c.block, how || 'all', c.cut);
      if (!c.cut || c.book !== book || !book.sheets.includes(c.sheet)) return;
      const todo = [];   // the cells that were cut are emptied, except where the pasted ones now are
      B.eachIn(c.sheet, c.box, (r, cc) => { if (!(c.sheet === sh && r >= out.r1 && r <= out.r2 && cc >= out.c1 && cc <= out.c2)) todo.push(r, cc); });
      for (let i = 0; i < todo.length; i += 2) B.setCell(book, c.sheet, todo[i], todo[i + 1], null);
    });
    if (c.cut) X.clip = null;
    selectBox(out, out.r1, out.c1);
    return true;
  };
  X.pasteRows = (rows) => { if (!rows || !rows.length) return; const sh = sheet(), sel = selOf(sh); let out; act('Paste', (book) => { out = O.dropText(book, sh, sel.r, sel.c, rows); }); selectBox(out, out.r1, out.c1); };
  const onPaste = (e) => {
    if (!root || !X.book || modalUp() || X.edit || elsewhere(e.target)) return;
    e.stopPropagation(); e.preventDefault();
    const text = e.clipboardData.getData('text/plain'), html = e.clipboardData.getData('text/html');
    if (X.clip && same(text, X.clip.text)) return X.pasteClip('all');
    X.clip = null;
    X.pasteRows((html && /<table/i.test(html) && IO.parseHTMLTable(html)) || (text ? IO.parseTSV(text) : null));
  };
  // the buttons in the ribbon and the menus (the keys arrive as the events above)
  X.copy = (cut) => {
    if (X.edit && !commitEdit()) return;
    forced = { cut: !!cut, done: false };
    try { document.execCommand('copy'); } catch (err) { /* the other way below */ }
    const did = forced.done; forced = null;
    if (!did) { const c = lift(cut); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c.text).catch(() => {}); }
  };
  X.paste = async (how) => {
    if (X.edit && !commitEdit()) return;
    if (how && how !== 'all') { if (!X.pasteClip(how)) CC.toast('Copy some cells first.'); return; }
    let text = null;
    try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch (e) { text = null; }
    if (X.clip && (text == null || same(text, X.clip.text))) return X.pasteClip('all');
    if (text) { X.clip = null; return X.pasteRows(IO.parseTSV(text)); }
    CC.toast('Nothing to paste. Press ' + (/Mac/.test(navigator.platform) ? '⌘V' : 'Ctrl+V') + ' to paste from another program.', 4500);
  };

  // ---------- workbooks: safety copies, opening, saving ----------
  const keepNow = async (book) => { if (!book || CC.store.retired) return; try { book.kept = book.stamp; await CC.store.set('sheet:' + book.id, { path: book.path || null, changed: !!book.changed, zoom: book.zoom || 1, kind: book.kind || null, json: B.toJSON(book) }); } catch (e) { book.kept = 0; console.warn('sheet safety copy', e); } };
  const keepIndex = () => { if (CC.store.retired) return Promise.resolve(); const names = {}; for (const b of X.books) names[b.id] = b.name; return CC.store.set('sheet-open', { ids: X.books.map((b) => b.id), front: X.book ? X.book.id : null, names }).catch(() => {}); };
  const keepSoon = () => { clearTimeout(keepT); const b = X.book, big = b && b.sheets.reduce((n, s) => n + s.cells.size, 0) > 200000; keepT = setTimeout(() => { keepT = 0; for (const x of X.books) if (x.stamp && x.kept !== x.stamp) keepNow(x); keepIndex(); }, big ? 4000 : 900); };
  X.keepNow = keepNow; X.keepIndex = keepIndex;
  S.beforeQuit = async () => { clearTimeout(keepT); keepT = 0; if (!root) return; if (X.edit && !commitEdit()) cancelEdit(); for (const b of X.books) if (b.stamp && b.kept !== b.stamp) await keepNow(b); await keepIndex(); };
  // the name of the workbook open() would bring back ('' when there is none); opens nothing
  S.lastName = async () => {
    if (root && X.book) return X.book.name;
    try { const idx = await CC.store.get('sheet-open'); if (!idx || !idx.ids || !idx.ids.length) return ''; const id = idx.ids.includes(idx.front) ? idx.front : idx.ids[idx.ids.length - 1]; if (idx.names && idx.names[id]) return idx.names[id]; const o = await CC.store.get('sheet:' + id); return (o && o.json && o.json.name) || ''; } catch (e) { return ''; }
  };
  const show = (book) => { X.book = book; if (!book.zoom) book.zoom = 1; if (book.active >= book.sheets.length) book.active = 0; if (X.charts) X.charts.rebuild(); ui.top(); ui.tabs(); ui.ribbon(); sync(); drawNow(); keepIndex(); };
  X.show = (book) => { if (X.edit && !commitEdit()) return; show(book); };
  const add = (book) => { X.books.push(book); book.stamp = Date.now(); keepNow(book); show(book); return book; };
  X.add = add;
  const uniqueName = (name) => { let n = name, i = 2; while (X.books.some((b) => b.name === n)) n = `${name} ${i++}`; return n; };
  // the ready-made workbooks, for the Home screen: [{ name, sub, words }]
  S.starters = CC.SheetStart ? CC.SheetStart.list.filter((t) => t.id !== 'blank').map((t) => ({ name: t.name, sub: t.sub, words: t.words })) : [];
  S.startFrom = (name) => { const want = String(name || '').trim().toLowerCase(), t = CC.SheetStart && CC.SheetStart.list.find((x) => x.name.toLowerCase() === want || x.id === want); return S.open({ template: t ? t.id : 'blank' }); };
  S.newBook = async (templateId) => {
    if (!root) return S.open({ template: templateId || 'blank' });
    if (X.edit && !commitEdit()) cancelEdit();
    const book = (CC.SheetStart && CC.SheetStart.make(templateId || 'blank')) || B.newBook('Untitled spreadsheet');
    book.name = uniqueName(book.name);
    book.changed = false;
    return add(book);
  };
  X.newDialog = async () => { if (X.edit && !commitEdit()) return; const id = await ui.starters(false); if (id && root) await S.newBook(id); };
  const kindOf = (name, bytes) => (bytes && bytes[0] === 0x50 && bytes[1] === 0x4b ? 'xlsx' : /\.epicsheet$/i.test(name || '') ? 'epicsheet' : /\.(tsv|tab)$/i.test(name || '') ? 'tsv' : /\.(csv|txt)$/i.test(name || '') ? 'csv' : /\.xls[xm]$/i.test(name || '') ? 'xlsx' : bytes && bytes[0] === 0x7b ? 'epicsheet' : 'csv');
  S.openData = async (name, data, path) => {
    if (!root) await S.open({ quiet: true });
    if (X.edit && !commitEdit()) cancelEdit();
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
    if (path) { const have = X.books.find((b) => b.path === path); if (have && have.changed) { show(have); CC.toast('This file is already open here, with changes that are not saved yet.', 4500); return have; } if (have) { X.books.splice(X.books.indexOf(have), 1); CC.store.del('sheet:' + have.id); } }
    const kind = kindOf(name, bytes), base = String(name || 'Spreadsheet').replace(/\.[a-z0-9]+$/i, '');
    let book;
    if (kind === 'xlsx') book = await IO.readXLSX(bytes, name);
    else if (kind === 'epicsheet') book = B.fromJSON(JSON.parse(IO.decodeText(bytes)));
    else book = IO.bookFromRows(base, IO.parseCSV(IO.decodeText(bytes), kind === 'tsv' ? '\t' : null));
    book.name = path ? base : uniqueName(base);
    book.path = path || null; book.kind = kind; book.changed = false;
    if (path && CC.Docs && CC.Docs.remember) CC.Docs.remember(name, path, 'file');
    return add(book);
  };
  S.openFiles = async (files) => {
    files = [...(files || [])];
    if (!root) return S.open({ files });
    let other = 0;
    for (const f of files) {
      if (!/\.(epicsheet|xlsx|xlsm|csv|tsv|tab)$/i.test(f.name)) { other++; continue; }
      try { await S.openData(f.name, new Uint8Array(await f.arrayBuffer()), f.path || null); } catch (e) { console.error(e); CC.toast(`Could not open “${f.name}”: ${e.message || e}`, 6000); }
    }
    if (other) CC.toast('The spreadsheet section opens EPIC spreadsheets, XLSX, CSV and TSV files. Go Home to open other kinds.', 5500);
  };
  S.fromTable = async (rows, name) => {
    if (!root) await S.open({ quiet: true });
    rows = (rows || []).map((r) => [...r]);
    const book = IO.bookFromRows(uniqueName(name || 'Table'), rows), sh = book.sheets[0];
    if (rows.length > 1 && rows[0].length && rows[0].every((x) => x != null && x !== '' && typeof K.parseInput(String(x)).v === 'string')) for (let c = 0; c < rows[0].length; c++) { const cell = B.get(sh, 0, c); if (cell) cell.s = B.styleWith(cell.s, { b: true }); }
    const out = add(book);
    book.changed = true; ui.top();
    return out;
  };
  X.openDialog = async () => {
    if (X.edit && !commitEdit()) return;
    const f = CC.Host.kind && CC.Save && CC.Save.pickToOpen ? await CC.Save.pickToOpen() : await CC.pickFiles('.epicsheet,.xlsx,.csv,.tsv', true);
    if (f && f.length && root) await S.openFiles(f);
  };
  const MIME = { epicsheet: 'application/json', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', tsv: 'text/tab-separated-values' };
  // .epicsheet is JSON text; the others are bytes
  X.bytesFor = async (book, kind) => (kind === 'xlsx' ? IO.writeXLSX(book) : kind === 'csv' || kind === 'tsv' ? IO.csvBytes(IO.toCSV(IO.rowsOf(book, book.sheets[book.active]), kind === 'tsv' ? '\t' : ',')) : JSON.stringify(B.toJSON(book)));
  const lossy = (book, kind) => {
    if (kind === 'epicsheet') return '';
    if (kind !== 'xlsx') return `A ${kind.toUpperCase()} file keeps only what the cells of this one sheet show: no formulas, looks or other sheets.`;
    const extra = book.sheets.some((s) => { if (s.charts.length || s.cf.length) return true; for (const c of s.cells.values()) if (c.n) return true; return false; });
    return extra ? 'Charts, colour rules and notes are not kept in an XLSX file. Save as an EPIC spreadsheet to keep them.' : '';
  };
  const saved = (book, kind) => { book.changed = false; ui.top(); keepNow(book); keepIndex(); const note = lossy(book, kind); CC.toast(note ? 'Saved. ' + note : 'Saved.', note ? 7000 : 2000); return true; };
  X.save = async (as) => {
    const book = X.book;
    if (!book || (X.edit && !commitEdit())) return false;
    try {
      if (book.path && !as && CC.Host.kind) { const kind = book.kind || kindOf(book.path, null); await CC.Save.toPath(book.path, await X.bytesFor(book, kind)); return saved(book, kind); }
      const a = await CC.Save.ask({ heading: 'Save spreadsheet', name: book.name, formats: [{ key: 'epicsheet', label: 'EPIC spreadsheet', ext: 'epicsheet', hint: 'Keeps everything: formulas, looks, charts, notes' }, { key: 'xlsx', label: 'XLSX', ext: 'xlsx', hint: 'Opens in other spreadsheet programs' }, { key: 'csv', label: 'CSV', ext: 'csv', hint: 'Plain values of this sheet, separated by commas' }, { key: 'tsv', label: 'TSV', ext: 'tsv', hint: 'Plain values of this sheet, separated by tabs' }] });
      if (!a) return false;
      const p = await CC.Save.put({ name: a.name + '.' + a.fmt, data: await X.bytesFor(book, a.fmt), place: a.place, mime: MIME[a.fmt] });
      if (!p) return false;
      book.name = a.name;
      if (CC.Host.kind && typeof p === 'string') { book.path = p; book.kind = a.fmt; if (CC.Docs && CC.Docs.remember) CC.Docs.remember(a.name + '.' + a.fmt, p, 'file'); }
      return saved(book, a.fmt);
    } catch (e) { if (/cancel/i.test(String(e && e.message))) return false; console.error(e); CC.toast('Could not save: ' + (e.message || e), 6000); return false; }
  };
  // take a workbook off the list (asking first when it has changes that are in no file)
  X.closeBook = async (book) => {
    if (X.edit && !commitEdit()) return false;
    if (book.changed) {
      if (X.book !== book) show(book);
      const a = await CC.UI.modal(`Close “${book.name}”?`, el('p', { class: 'hint' }, book.path ? 'It has changes that are not saved to its file yet.' : 'It has not been saved to a file yet.'), [['Cancel', null], ['Close without saving', 'drop'], ['Save', 'save', 'accent']]);
      if (!a || !root || (a === 'save' && !(await X.save(false)))) return false;
    }
    const i = X.books.indexOf(book);
    if (i < 0) return true;
    X.books.splice(i, 1);
    await CC.store.del('sheet:' + book.id);
    if (X.clip && X.clip.book === book) X.clip = null;
    if (!X.books.length) { X.book = null; await keepIndex(); await S.close(); if (CC.Start && CC.Start.show) CC.Start.show(true); return true; }
    if (X.book === book) show(X.books[Math.min(i, X.books.length - 1)]); else { ui.top(); keepIndex(); }
    return true;
  };

  // ---------- open and close ----------
  const onBarDown = (which) => (e) => {
    if (e.button !== 0 || !G || !X.book) return;
    e.preventDefault();
    const isV = which === 'v', track = isV ? vbar : hbar, thumb = track.firstChild, q = thumb.getBoundingClientRect(), ext = extent(), v = sheet().view;
    const tq = track.getBoundingClientRect(), len = isV ? tq.height : tq.width, tl = isV ? q.height : q.width, range = isV ? ext.eh - ext.vh : ext.ew - ext.vw, grab = isV ? e.clientY - q.top : e.clientX - q.left;
    if (e.target !== thumb) { if (isV) v.sy = Math.max(0, v.sy + (e.clientY < q.top ? -1 : 1) * ext.vh * 0.9); else v.sx = Math.max(0, v.sx + (e.clientX < q.left ? -1 : 1) * ext.vw * 0.9); draw(); return; }
    drag = { kind: isV ? 'vbar' : 'hbar' };
    const mv = (m) => { if (!root) return up(); const p = clamp((isV ? m.clientY - tq.top : m.clientX - tq.left) - grab, 0, len - tl), f = len > tl ? p / (len - tl) : 0; if (isV) { v.sy = f * range; thumb.style.top = p + 'px'; } else { v.sx = f * range; thumb.style.left = p + 'px'; } drawNow(); };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); drag = null; draw(); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  };
  const onCtx = (e) => {
    e.preventDefault();
    if (!G || !X.book || X.edit) return;
    const h = spot(e), b = box(), sel = selOf(sheet());
    const inside = h.area === 'cell' ? h.r >= b.r1 && h.r <= b.r2 && h.c >= b.c1 && h.c <= b.c2 : h.area === 'col' ? b.r1 === 0 && b.r2 >= MAXR - 1 && h.c >= b.c1 && h.c <= b.c2 : h.area === 'row' ? b.c1 === 0 && b.c2 >= MAXC - 1 && h.r >= b.r1 && h.r <= b.r2 : true;
    if (!inside) { if (h.area === 'cell') select(h.r, h.c); else if (h.area === 'col') selectBox({ r1: 0, c1: h.c, r2: MAXR - 1, c2: h.c }, sel.r, h.c); else selectBox({ r1: h.r, c1: 0, r2: h.r, c2: MAXC - 1 }, h.r, sel.c); }
    ui.menu(h.area, h, e);
  };
  const onDrop = (e) => { e.preventDefault(); e.stopPropagation(); const f = e.dataTransfer && [...e.dataTransfer.files]; if (f && f.length) S.openFiles(f); };
  const goAddr = () => {
    const t = addrIn.value.trim(), m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(.+)$/.exec(t), b = m && K.parseBox(m[3]), named = m && (m[1] || m[2]), shn = named ? B.sheetNamed(X.book, named.replace(/''/g, "'")) : null;
    addrIn.blur();
    if (!b || (named && !shn)) { CC.toast('That is not a cell address. Try B12 or A1:C5.'); return sync(); }
    if (shn && shn !== sheet()) X.goSheet(X.book.sheets.indexOf(shn));
    selectBox(b, b.r1, b.c1); reveal(b.r2, b.c2); reveal(b.r1, b.c1); draw();
  };
  const build = () => {
    cv = el('canvas', { class: 'sh-grid' }); g = cv.getContext('2d');
    editor = el('textarea', { class: 'sh-edit idle no-t', tabindex: '-1', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', rows: 1 });
    tipEl = el('div', { class: 'sh-tip no-t' });
    hintEl = el('div', { class: 'sh-fnhint' });
    layer = el('div', { class: 'sh-layer' }, editor, tipEl, hintEl);
    vbar = el('div', { class: 'sh-vbar' }, el('i')); hbar = el('div', { class: 'sh-hbar' }, el('i'));
    stage = el('div', { class: 'sh-stage' }, cv, layer, vbar, hbar);
    addrIn = el('input', { class: 'sh-addr no-t', title: 'The selected cell. Type an address such as B12 or A1:C5 and press Return to go there.', spellcheck: 'false' });
    addrIn._enter = goAddr;
    bar = el('input', { class: 'sh-bar no-t', title: 'What is in the cell. Start with = to write a formula.', spellcheck: 'false', autocomplete: 'off' });
    probe = el('i', { class: 'sh-probe', style: { display: 'none' } });
    const top = el('header', { class: 'sh-top pe-top cut-top' }), ribbon = el('div', { class: 'sh-ribbon w-ribbon' }), tabs = el('div', { class: 'sh-tabs' }), status = el('div', { class: 'sh-status' });
    root = el('div', { class: 'sh' }, top, ribbon,
      el('div', { class: 'sh-fbar' }, addrIn, el('button', { class: 'sh-fx no-t', title: 'Pick a function from a list, with a plain description of each', onmousedown: (e) => e.preventDefault(), onclick: () => X.pickFunction && X.pickFunction() }, 'fx'), bar),
      stage, el('footer', { class: 'sh-foot' }, tabs, status), probe);
    X.parts = { top, ribbon, tabs, status, stage, layer, cv, editor, bar, addrIn };
  };
  S.isOpen = () => !!root;
  S.open = (opts = {}) => {
    if (opening) return opening.then(() => S.open(opts));
    if (root) return after(opts);
    opening = (async () => {
      build();
      document.body.appendChild(root); document.documentElement.classList.add('sh-on');
      readLook();
      cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp); cv.addEventListener('dblclick', onDbl);
      cv.addEventListener('pointerleave', () => { if (tipEl) tipEl.style.display = 'none'; });
      cv.addEventListener('contextmenu', onCtx); stage.addEventListener('wheel', onWheel, { passive: false });
      stage.addEventListener('mousedown', (e) => { if (e.target !== editor || !X.edit) e.preventDefault(); });   // a click on the grid never takes the cursor out of the typing box
      editor.addEventListener('compositionstart', () => { if (!X.edit && X.book && !modalUp()) startEdit('', 'enter'); });
      vbar.addEventListener('pointerdown', onBarDown('v')); hbar.addEventListener('pointerdown', onBarDown('h'));
      editor.addEventListener('input', onEditInput); bar.addEventListener('input', onEditInput);
      // the cursor moved inside the formula without typing (arrow keys in the text, a click): the hint follows it
      for (const box of [editor, bar]) { box.addEventListener('keyup', (e) => { if (X.edit && !/^(Shift|Meta|Control|Alt|ArrowUp|ArrowDown|Tab|Escape|Enter)$/.test(e.key)) showHint(); }); box.addEventListener('mouseup', () => { if (X.edit) showHint(); }); }
      bar.addEventListener('focus', () => { if (!X.edit && X.book) startEdit(null, 'edit', true); else if (X.edit) X.edit.el = bar; });
      editor.addEventListener('focus', () => { if (X.edit) X.edit.el = editor; });
      root.addEventListener('dragover', (e) => e.preventDefault()); root.addEventListener('drop', onDrop);
      window.addEventListener('keydown', onKey, true); window.addEventListener('copy', onCopy, true); window.addEventListener('cut', onCopy, true); window.addEventListener('paste', onPaste, true);
      ro = new ResizeObserver(() => { if (root && X.book) drawNow(); }); ro.observe(stage);
      // the desktop app's own menu bar (Save, Undo…) acts on the spreadsheet while this section is open
      oldCmd = window.EpicCommand;
      window.EpicCommand = (c) => { const mine = { undo: X.undo, redo: X.redo, save: () => X.save(false), saveAs: () => X.save(true), export: () => X.exportDialog && X.exportDialog(), new: X.newDialog, open: X.openDialog, print: () => X.print && X.print(), present: () => {} }; return root && mine[c] ? mine[c]() : oldCmd && oldCmd(c); };
      if (X.charts) X.charts.init();
      if (X.buildUi) X.buildUi();
      // what was open last time comes back
      try {
        const idx = await CC.store.get('sheet-open');
        for (const id of (idx && idx.ids) || []) {
          try { const o = await CC.store.get('sheet:' + id); if (!o || !o.json) continue; const book = B.fromJSON(o.json); book.id = id; book.path = o.path || null; book.kind = o.kind || null; book.changed = !!o.changed; book.zoom = o.zoom || 1; X.books.push(book); } catch (e) { console.warn('sheet restore', e); }
        }
        const front = X.books.find((b) => idx && b.id === idx.front) || X.books[X.books.length - 1];
        if (front) show(front);
      } catch (e) { console.warn('sheet restore', e); }
    })();
    return opening.then(() => { opening = null; return after(opts); }, (e) => { opening = null; throw e; });
  };
  const after = async (opts) => {
    if (!root) return;
    if (opts.files && opts.files.length) await S.openFiles(opts.files);
    else if (opts.rows) await S.fromTable(opts.rows, opts.name);
    else if (opts.template) await S.newBook(opts.template);
    if (!root) return;
    if (!X.books.length && !opts.quiet) { const id = opts.ask === false ? 'blank' : await ui.starters(true); if (!root) return; if (!X.books.length && !id) { await S.close(); if (CC.Start) CC.Start.show(true); return; } if (!X.books.length) await S.newBook(id); }
    if (X.book) drawNow();
  };
  S.close = async () => {
    if (opening) { try { await opening; } catch (e) { /* closing anyway */ } }
    if (!root) return true;
    await S.beforeQuit();
    if (!root) return true;
    stopDragTimer(); clearTimeout(keepT); keepT = 0;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('keydown', onKey, true); window.removeEventListener('copy', onCopy, true); window.removeEventListener('cut', onCopy, true); window.removeEventListener('paste', onPaste, true);
    if (ro) { ro.disconnect(); ro = null; }
    window.EpicCommand = oldCmd; oldCmd = null;
    if (X.charts) X.charts.free();
    if (X.freeUi) X.freeUi();
    cv.width = cv.height = 0;
    root.remove();
    root = stage = cv = g = layer = editor = bar = addrIn = vbar = hbar = tipEl = probe = null; G = null; drag = null;
    X.books = []; X.book = null; X.clip = null; X.edit = null; X.painter = null; X.fillTo = null; X.refs = null; X.parts = null; widths.clear();
    Object.assign(ui, QUIET());
    document.documentElement.classList.remove('sh-on');
    return true;
  };
  // the app's look changed (light, dark, another theme): read the colours again and redraw
  S.restyle = () => { if (!root) return; readLook(); if (X.charts) X.charts.redraw(true); if (X.book) drawNow(); };
  Object.assign(X, { col, fontOf, snap, geo, kindOf, lossy, MIME, uniqueName, wrapText, isField, modalUp, shown });
  return S;
})();
