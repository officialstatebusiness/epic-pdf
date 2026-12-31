'use strict';
// Document model: a design is a list of pages; each page holds a flat, ordered list of
// elements (bottom first). Elements that belong together share a `group` tag instead of
// being nested, which keeps editing, undo and export simple.

CC.GAP = 90; // space between pages on the canvas

CC.PAGE_PRESETS = [
  { key: 'square', name: 'Square post', w: 1080, h: 1080 },
  { key: 'story', name: 'Story / tall video', w: 1080, h: 1920 },
  { key: 'wide', name: 'Presentation 16:9', w: 1920, h: 1080 },
  { key: 'thumb', name: 'Video thumbnail', w: 1280, h: 720 },
  { key: 'a4', name: 'A4 document', w: 794, h: 1123 },
  { key: 'letter', name: 'US Letter document', w: 816, h: 1056 },
  { key: 'poster', name: 'Poster 18 × 24 in', w: 1728, h: 2304 },
  { key: 'flyer', name: 'Flyer 5 × 7 in', w: 480, h: 672 },
  { key: 'card', name: 'Business card', w: 336, h: 192 },
  { key: 'banner', name: 'Web banner', w: 1500, h: 500 },
  { key: 'cover', name: 'Profile cover', w: 1640, h: 624 },
  { key: 'logo', name: 'Logo', w: 500, h: 500 },
];

CC.FONT_FALLBACK = {
  'Avenir Next': '"Segoe UI", Arial, sans-serif',
  'Helvetica Neue': 'Helvetica, Arial, sans-serif',
  Futura: '"Century Gothic", "Trebuchet MS", sans-serif',
  'Gill Sans': '"Gill Sans MT", Calibri, sans-serif',
  Optima: 'Candara, "Segoe UI", sans-serif',
  Didot: '"Bodoni MT", Georgia, serif',
  Baskerville: '"Baskerville Old Face", Georgia, serif',
  'Hoefler Text': 'Constantia, Georgia, serif',
  Palatino: '"Palatino Linotype", Georgia, serif',
  Copperplate: '"Copperplate Gothic Light", Georgia, serif',
  'Snell Roundhand': '"Segoe Script", "Brush Script MT", cursive',
  'Bradley Hand': '"Segoe Print", "Ink Free", cursive',
  'Marker Felt': '"Ink Free", "Comic Sans MS", cursive',
  'Chalkboard SE': '"Comic Sans MS", cursive',
  'American Typewriter': '"Courier New", monospace',
  Menlo: 'Consolas, "Courier New", monospace',
  Rockwell: '"Rockwell", Georgia, serif',
  Impact: '"Arial Black", sans-serif',
};

CC.FONT_LIST = [
  'Avenir Next', 'Helvetica Neue', 'Arial', 'Arial Black', 'Verdana', 'Trebuchet MS', 'Futura', 'Gill Sans', 'Optima',
  'Segoe UI', 'Calibri', 'Candara', 'Bahnschrift', 'Tahoma', 'Impact', 'Georgia', 'Times New Roman', 'Didot',
  'Baskerville', 'Hoefler Text', 'Palatino', 'Cambria', 'Constantia', 'Rockwell', 'Copperplate', 'Big Caslon',
  'Snell Roundhand', 'Bradley Hand', 'Marker Felt', 'Chalkboard SE', 'Noteworthy', 'Segoe Script', 'Segoe Print',
  'Ink Free', 'Comic Sans MS', 'Brush Script MT', 'American Typewriter', 'Courier New', 'Menlo', 'Consolas',
];

CC.newPage = (w = 1080, h = 1080) => ({ id: CC.uid('p'), name: '', w, h, bg: '#ffffff', items: [] });

CC.newDoc = (w, h) => ({
  format: 'epic-pdf',
  version: 2,
  id: CC.uid('d'),
  meta: {}, bookmarks: [], attachments: [],
  title: 'Untitled design',
  pages: [CC.newPage(w, h)],
  assets: {},
  fonts: {},
  palette: ['#17181d', '#ffffff', '#ff6a3d', '#ffb627', '#ff6f91', '#ffc75f'],
});

const base = (kind, p) => Object.assign({
  id: CC.uid(kind[0]), kind, name: '', x: 0, y: 0, w: 100, h: 100, rot: 0, opacity: 1, blend: 'source-over',
  locked: false, hidden: false, group: null, shadow: null, flipX: false, flipY: false,
}, p);

CC.make = {
  text: (p = {}) => base('text', Object.assign({
    w: 400, h: 60, text: 'Your text here', font: 'Avenir Next', size: 48, weight: 400, italic: false,
    underline: false, strike: false, align: 'left', color: '#17181d', lh: 1.2, ls: 0, upper: false,
    list: 'none', wrap: true, bg: null, bgPad: 0, bgRadius: 0, stroke: null, strokeW: 0,
  }, p)),
  shape: (p = {}) => base('shape', Object.assign({
    shape: 'rect', fill: '#ff6a3d', stroke: null, strokeW: 0, dash: false, radius: null,
  }, p)),
  line: (p = {}) => base('line', Object.assign({
    w: 300, h: 24, stroke: '#17181d', strokeW: 6, dash: false, start: 'none', end: 'none', round: true,
  }, p)),
  image: (p = {}) => base('image', Object.assign({
    asset: null, fit: { zoom: 1, fx: 0.5, fy: 0.5 }, mask: null, radius: 0, filter: null, stroke: null, strokeW: 0,
  }, p)),
  path: (p = {}) => base('path', Object.assign({
    pts: [], closed: false, smooth: true, fill: null, stroke: '#17181d', strokeW: 6,
  }, p)),
  video: (p = {}) => base('video', Object.assign({
    w: 640, h: 360, asset: null, fit: 'cover', radius: 0, stroke: null, strokeW: 0,
    autoplay: true, loop: false, muted: false, volume: 1, rate: 1, trimStart: 0, trimEnd: 0, poster: 0,
    advanceOnEnd: false, hideInShow: false, playAcross: false,
  }, p)),
  chart: (p = {}) => base('chart', Object.assign({
    w: 520, h: 340, chart: 'bar', data: 'Mon, 12\nTue, 19\nWed, 9\nThu, 24\nFri, 16',
    colors: ['#ff6a3d', '#ffb627', '#ff6f91', '#ffc75f', '#45d483', '#ff9f45'], font: 'Avenir Next', color: '#17181d', size: 18,
  }, p)),
};

// Where each page sits on the endless canvas (pages are stacked top to bottom, centred).
CC.layoutPages = (doc) => {
  const pos = {};
  let y = 0;
  for (const p of doc.pages) {
    pos[p.id] = { x: -p.w / 2, y };
    y += p.h + CC.GAP;
  }
  return pos;
};

// Corner points of an element (page coordinates), honouring rotation.
CC.corners = (n) => {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, a = (n.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const dx = (sx * n.w) / 2, dy = (sy * n.h) / 2;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  });
};
CC.aabb = (nodes) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) for (const [x, y] of CC.corners(n)) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
// Point (page coords) → element-local coords (0..w, 0..h before rotation)
CC.toLocal = (n, px, py) => {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, a = (-n.rot * Math.PI) / 180;
  const dx = px - cx, dy = py - cy;
  return [dx * Math.cos(a) - dy * Math.sin(a) + n.w / 2, dx * Math.sin(a) + dy * Math.cos(a) + n.h / 2];
};

// ---------- pieces of an opened PDF ----------
// A piece remembers how it was when the PDF was opened (`pdf`). While it still matches, the original page
// is left showing: text pieces are not drawn and the patch under a piece (`forId`) stays hidden. As soon as
// a piece differs from its snapshot, or is gone, it "wakes": it is drawn normally and its patch appears.
const PDF_KEYS = ['x', 'y', 'rot', 'hidden', 'opacity', 'flipX', 'flipY', 'text', 'size', 'font', 'weight', 'italic', 'underline', 'strike', 'color', 'bg', 'stroke', 'align', 'lh', 'ls', 'upper', 'list', 'wrap', 'asset', 'radius', 'mask', 'fill', 'strokeW', 'dash', 'shape'];
const pdfVal = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : v);   // a gradient fill is compared as text
CC.pdfSnap = (n) => {
  const o = {};
  for (const k of PDF_KEYS) if (n[k] === null || ['string', 'number', 'boolean'].includes(typeof n[k])) o[k] = n[k]; else if (k === 'fill' && n[k] && typeof n[k] === 'object') o[k] = pdfVal(n[k]);
  if (n.kind !== 'text') { o.w = n.w; o.h = n.h; }   // a text box's size follows its words
  return o;
};
CC.wakePdf = (page, alsoId) => {
  let asleep = false, woke = false, shown = null;
  for (const n of page.items) {
    if (!n.pdf) continue;
    let changed = n.id === alsoId || !!n.filter || !!n.art || !!n.shadow || !!n.link;
    if (!changed) for (const k in n.pdf) if (pdfVal(n[k]) !== n.pdf[k]) { changed = true; break; }
    if (changed) { delete n.pdf; woke = true; } else asleep = true;
  }
  let ids = null;
  for (const c of page.items) {
    if (!c.forId || !c.hidden) continue;
    if (!ids) { ids = new Map(); for (const n of page.items) ids.set(n.id, n); }
    const piece = ids.get(c.forId);
    if (!piece || !piece.pdf) {
      c.hidden = false; woke = true;
      // the patch of a form of its own takes that form's outline now (kept once, not twice, while the piece sleeps);
      // if the piece is gone already, a plain box in the paper's colour stands in
      if (c.shape === 'custom' && !c.d) {
        if (piece && piece.d) { c.d = piece.d; if (piece.evenodd) c.evenodd = true; }
        else { const half = (c.strokeW || 0) / 2; c.shape = 'rect'; c.fill = c.fill || c.stroke; c.stroke = null; c.strokeW = 0; c.x -= half; c.y -= half; c.w += half * 2; c.h += half * 2; delete c.ring; delete c.loose; c.loose = true; }
      }
      if (!c.txt && !(piece && piece.kind === 'text')) (shown || (shown = [])).push(c);
    }
  }
  // A patch that has just appeared hides the original page under it, and with it every sleeping piece that was painted
  // on top of that spot (the words on a bar, the dot in a table cell). Those wake too, so they are drawn again:
  // quietly when they lie wholly on a plain box patch (their own patch is not needed any more and goes), normally
  // otherwise. Patches of words do not pass this on (a moved line must not wake the whole paragraph).
  while (shown && shown.length) {
    const c = shown.pop(); let at = c.thin ? -1 : page.items.findIndex((n) => n.id === c.forId);
    const full = !c.ring && !c.loose;                     // a plain box: it hides everything in it
    const pad = full ? -1 : (c.strokeW || 0) / 2;         // (a plain patch is one pixel larger than its piece)
    const x0 = c.x - pad, y0 = c.y - pad, x1 = c.x + c.w + pad, y1 = c.y + c.h + pad;
    const inset = (c.strokeW || 0) + (c.radius || 0) * 0.3 + 1;
    for (let i = 0; i < page.items.length; i++) {
      const q = page.items[i];
      if (!q.pdf || q.id === c.forId || (at >= 0 && i < at)) continue;
      const ix = Math.min(q.x + q.w, x1) - Math.max(q.x, x0), iy = Math.min(q.y + q.h, y1) - Math.max(q.y, y0);
      if (ix <= 1.5 || iy <= 1.5) continue;
      // the outline of a box hides only what crosses it, not what lies inside
      if (c.ring && c.shape === 'rect' && q.x >= c.x + inset && q.y >= c.y + inset && q.x + q.w <= c.x + c.w - inset && q.y + q.h <= c.y + c.h - inset) continue;
      if (c.ring && c.shape === 'ellipse') {
        const rx = c.w / 2 - inset, ry = c.h / 2 - inset, cx = c.x + c.w / 2, cy = c.y + c.h / 2;
        const within = (px, py) => rx > 0 && ry > 0 && ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
        if (within(q.x, q.y) && within(q.x + q.w, q.y) && within(q.x, q.y + q.h) && within(q.x + q.w, q.y + q.h)) continue;
      }
      delete q.pdf;
      const own = page.items.find((n) => n.forId === q.id && n.hidden);
      if (!own) continue;
      if (full && q.x >= x0 - 1.5 && q.y >= y0 - 1.5 && q.x + q.w <= x1 + 1.5 && q.y + q.h <= y1 + 1.5) {
        // (the list is one shorter now: step back, or the piece after this one would be passed over and stay hidden - 2.10)
        const k = page.items.indexOf(own); page.items.splice(k, 1); if (k <= i) i--; if (at >= 0 && k < at) at--;
      }
      else { own.hidden = false; if (own.shape === 'custom' && !own.d && q.d) { own.d = q.d; if (q.evenodd) own.evenodd = true; } if (q.kind !== 'text') shown.push(own); }
    }
  }
  void asleep;
  return woke;
};

// ---------- undo / redo ----------
// Each step stores the before/after JSON of the pages and title. Pictures live in
// doc.assets, which only ever grows during a session, so steps stay small.
CC.History = class {
  constructor(getDoc) { this.getDoc = getDoc; this.reset(); }
  snap() { const d = this.getDoc(); return JSON.stringify({ t: d.title, p: d.pages, pal: d.palette, s: d.show || null, m: d.meta || {}, b: d.bookmarks || [], a: (d.attachments || []).map((x) => x.id) }); }
  reset() { this.undoStack = []; this.redoStack = []; this.last = this.snap(); }
  commit() {
    const now = this.snap();
    if (now === this.last) return false;
    this.undoStack.push(this.last);
    this.times = this.times || [];
    this.times.push(Date.now());
    // keep undo memory bounded (big documents): at most 300 steps or ~80 MB of text
    let total = this.undoStack.reduce((a, x) => a + x.length, 0);
    while (this.undoStack.length > 300 || (total > 8e7 && this.undoStack.length > 5)) { total -= this.undoStack.shift().length; this.times.shift(); }
    this.redoStack = [];
    this.last = now;
    return true;
  }
  apply(s) {
    const d = this.getDoc(), o = JSON.parse(s);
    d.title = o.t; d.pages = o.p; d.palette = o.pal || d.palette; d.show = o.s || undefined; d.meta = o.m || {}; d.bookmarks = o.b || [];
    if (o.a && d.attachments) { const keep = new Set(o.a); const all = (this.atts = Object.assign(this.atts || {}, Object.fromEntries(d.attachments.map((x) => [x.id, x])))); d.attachments = o.a.map((id) => all[id]).filter(Boolean); void keep; }
    this.last = s;
  }
  undo() { if (!this.undoStack.length) return false; this.redoStack.push(this.last); this.apply(this.undoStack.pop()); return true; }
  redo() { if (!this.redoStack.length) return false; this.undoStack.push(this.last); this.apply(this.redoStack.pop()); return true; }
};

// Drop pictures no element uses any more (done when saving).
CC.pruneAssets = (doc) => {
  const used = new Set();
  for (const p of doc.pages) for (const n of p.items) if (n.asset) used.add(n.asset);
  if (doc.show && doc.show.music) used.add(doc.show.music);
  for (const p of doc.pages) if (p.bgImage && p.bgImage.asset) used.add(p.bgImage.asset);
  if (doc.wm && doc.wm.image) used.add(doc.wm.image);
  if (doc.cut) { for (const c of doc.cut.clips || []) if (c.asset) used.add(c.asset); for (const o of doc.cut.titles || []) if (o.asset) used.add(o.asset); for (const m of doc.cut.tracks || []) used.add(m.asset); if (doc.cut.music && doc.cut.music.asset) used.add(doc.cut.music.asset); }   // the video editor's clips
  const out = {};
  for (const [k, v] of Object.entries(doc.assets)) if (used.has(k)) out[k] = v;
  return out;
};

CC.validateDoc = (d) => {
  if (!d || !Array.isArray(d.pages) || !d.pages.length) throw new Error('This file is not an EPIC PDF design.');
  d.assets = d.assets || {};
  d.fonts = d.fonts || {};
  d.palette = d.palette || CC.newDoc().palette;
  d.title = d.title || 'Untitled design';
  d.id = d.id || CC.uid('d'); d.meta = d.meta || {}; d.bookmarks = d.bookmarks || []; d.attachments = d.attachments || [];
  for (const p of d.pages) { p.id = p.id || CC.uid('p'); p.items = p.items || []; }
  return d;
};
