'use strict';
// The EPIC starter collection: 180 more original designs across 20 kinds of project, built
// from EPIC's own layout recipes, colour palettes, font pairings and wording. Each starter is
// a different recipe + palette + type + words combination, and every piece stays editable.

(() => {
  const T = (o) => CC.make.text(o);
  const S = (o) => CC.make.shape(o);
  const L = (o) => CC.make.line(o);
  const IMG = (o) => CC.make.image(o);
  const PATH = (o) => CC.make.path(o);
  const lin = (angle, ...cols) => ({ kind: 'linear', angle, stops: cols.map((c, i) => [i / (cols.length - 1), c]) });
  const rad = (...cols) => ({ kind: 'radial', stops: cols.map((c, i) => [i / (cols.length - 1), c]) });
  const A = CC.withAlpha;

  // ---------- palettes: bg, ink (text), a1 (main accent), a2 (second accent), soft (tint) ----------
  const PAL = [
    { n: 'Ember', bg: '#fff8f0', ink: '#1f1a17', a1: '#ff6a3d', a2: '#ffb627', soft: '#ffe7d6' },
    { n: 'Lagoon', bg: '#f0fbfa', ink: '#0d2b2f', a1: '#0fa3a3', a2: '#ffcf56', soft: '#cdeeee' },
    { n: 'Plum night', bg: '#1d1430', ink: '#fbf2ff', a1: '#d96bff', a2: '#ffd166', soft: '#33244f' },
    { n: 'Sage', bg: '#f4f6ef', ink: '#25301f', a1: '#6b8f5a', a2: '#d9a441', soft: '#dfe7d4' },
    { n: 'Berry', bg: '#fff3f6', ink: '#2c1220', a1: '#d6336c', a2: '#7048e8', soft: '#ffd9e5' },
    { n: 'Ink & gold', bg: '#111317', ink: '#f6efe1', a1: '#d4a845', a2: '#7f8a99', soft: '#22262d' },
    { n: 'Citrus', bg: '#fffde8', ink: '#1e2a12', a1: '#7cc800', a2: '#ff8a00', soft: '#f1f7c5' },
    { n: 'Coastal', bg: '#f3f7fb', ink: '#14263d', a1: '#2f6fdf', a2: '#ff7a59', soft: '#dbe7f7' },
    { n: 'Terracotta', bg: '#fbf3ec', ink: '#3b2219', a1: '#c4613a', a2: '#2f6b5b', soft: '#f1dccd' },
    { n: 'Bubblegum', bg: '#fff5fb', ink: '#341437', a1: '#ff5fa2', a2: '#36c5f0', soft: '#ffd9ee' },
    { n: 'Forest', bg: '#0f2a22', ink: '#eef7ef', a1: '#5fd18e', a2: '#f2c14e', soft: '#173d31' },
    { n: 'Mono pop', bg: '#ffffff', ink: '#111111', a1: '#111111', a2: '#ff3b30', soft: '#eeeeee' },
    { n: 'Lavender', bg: '#f6f3ff', ink: '#231b3d', a1: '#7b5cff', a2: '#ff9eb5', soft: '#e3dcff' },
    { n: 'Sunset', bg: '#2a1838', ink: '#fff4e6', a1: '#ff7849', a2: '#ffc94a', soft: '#45264f' },
    { n: 'Mint cream', bg: '#f2fbf6', ink: '#13322a', a1: '#22b07d', a2: '#ff6b6b', soft: '#d3f2e3' },
    { n: 'Denim', bg: '#eef2f8', ink: '#16213a', a1: '#3b5ba5', a2: '#f4b63f', soft: '#d5def0' },
    { n: 'Rosewood', bg: '#fbf1ef', ink: '#3a1d1d', a1: '#a83c48', a2: '#d9b38c', soft: '#f1d7d3' },
    { n: 'Electric', bg: '#0b0e1a', ink: '#eaf3ff', a1: '#00e0ff', a2: '#ff3df2', soft: '#151b33' },
    { n: 'Honey', bg: '#fff9eb', ink: '#2e2210', a1: '#e9a116', a2: '#4f7cac', soft: '#fbe8bb' },
    { n: 'Clay & sky', bg: '#f7f1ea', ink: '#2b2520', a1: '#b87958', a2: '#6aa5c9', soft: '#ecdccd' },
    { n: 'Peach', bg: '#fff4ee', ink: '#3a2420', a1: '#ff8f6b', a2: '#6c63ff', soft: '#ffe0d4' },
    { n: 'Olive', bg: '#f5f3e8', ink: '#2a2a18', a1: '#7a7d2d', a2: '#c75b39', soft: '#e7e4cc' },
    { n: 'Midnight', bg: '#0e1726', ink: '#e8eef8', a1: '#ffb547', a2: '#4ec9b0', soft: '#18253a' },
    { n: 'Blush & navy', bg: '#fdf2f2', ink: '#172341', a1: '#172341', a2: '#e98f99', soft: '#f6dcdc' },
  ];
  // ---------- font pairings: head, body, accent (script) ----------
  const FONTS = [
    { h: 'Futura', hw: 800, b: 'Avenir Next', s: 'Snell Roundhand' },
    { h: 'Didot', hw: 700, b: 'Avenir Next', s: 'Snell Roundhand' },
    { h: 'Avenir Next', hw: 900, b: 'Georgia', s: 'Bradley Hand' },
    { h: 'Georgia', hw: 700, b: 'Gill Sans', s: 'Snell Roundhand' },
    { h: 'Impact', hw: 400, b: 'Helvetica Neue', s: 'Marker Felt' },
    { h: 'Baskerville', hw: 700, b: 'Optima', s: 'Snell Roundhand' },
    { h: 'Arial Black', hw: 900, b: 'Verdana', s: 'Marker Felt' },
    { h: 'Copperplate', hw: 700, b: 'Baskerville', s: 'Snell Roundhand' },
    { h: 'Rockwell', hw: 700, b: 'Avenir Next', s: 'Bradley Hand' },
    { h: 'Helvetica Neue', hw: 800, b: 'Helvetica Neue', s: 'Noteworthy' },
    { h: 'Optima', hw: 700, b: 'Palatino', s: 'Snell Roundhand' },
    { h: 'Marker Felt', hw: 700, b: 'Avenir Next', s: 'Chalkboard SE' },
  ];

  // a small seeded random so every starter always looks the same
  const rng = (seed) => { seed = (Math.imul(seed, 2654435761) >>> 0) % 2147483646 + 1; const next = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; next(); next(); next(); return next; };

  // ---------- helpers that size text to its space ----------
  // never split a word across lines, and never run past the space given
  const brokenWord = (t) => t.wrap && CC.R.layout(t).lines.some((ln) => ln.start > 0 && !/\s/.test(t.text[ln.start - 1] || ' '));
  const fit = (t, maxH, minSize = 6) => { CC.R.fitText(t); let guard = 0; while ((t.h > maxH || brokenWord(t)) && t.size > minSize && guard++ < 50) { t.size *= 0.93; CC.R.fitText(t); } return t; };
  const fitW = (t, maxW, minSize = 6) => { t.wrap = false; CC.R.fitText(t); let guard = 0; while (t.w > maxW && t.size > minSize && guard++ < 40) { t.size *= 0.92; CC.R.fitText(t); } return t; };
  const centerX = (t, w) => { t.x = (w - t.w) / 2; return t; };

  // ctx: { w, h, b (min side), P, F, C (words), r (random) }
  const title = (c, { maxH, ...o }) => fit(T(Object.assign({ text: c.C.t, font: c.F.h, weight: c.F.hw, color: c.P.ink, lh: 1.02, size: c.b * 0.12 }, o)), maxH || c.h * 0.4);
  const body = (c, { maxH, ...o }) => fit(T(Object.assign({ text: c.C.s || ' ', font: c.F.b, weight: 400, color: A(c.P.ink, 0.8), lh: 1.35, size: c.b * 0.04 }, o)), maxH || c.h * 0.2);
  const kicker = (c, o) => T(Object.assign({ text: (c.C.k || '').toUpperCase(), font: c.F.b, weight: 700, color: c.P.a1, ls: 20, size: c.b * 0.026 }, o));
  const pill = (c, text, x, y, o = {}) => {
    const t = T({ text, font: c.F.b, weight: 700, color: o.ink || c.P.bg, size: o.size || c.b * 0.032, wrap: false });
    CC.R.fitText(t);
    const pw = t.w + t.size * 2.2, ph = t.h + t.size * 1.1, g = CC.uid('g');
    const px = o.center ? x - pw / 2 : x;
    const box = S({ shape: 'rounded', x: px, y, w: pw, h: ph, radius: ph / 2, fill: o.fill || c.P.a1, group: g, name: 'Button' });
    t.x = px + (pw - t.w) / 2; t.y = y + (ph - t.h) / 2; t.group = g;
    return [box, t];
  };

  // ---------- layout recipes ----------
  const R = {};
  R.split = (c) => { const { w, h, b, P } = c; const sw = w > h ? w * 0.46 : w; const sh = w > h ? h : h * 0.5; return [
    S({ shape: 'rect', x: 0, y: 0, w: sw, h: sh, fill: P.a1 }),
    S({ shape: 'ellipse', x: sw - b * 0.18, y: sh - b * 0.18, w: b * 0.36, h: b * 0.36, fill: P.a2 }),
    title(c, { x: b * 0.07, y: sh * 0.25, w: sw - b * 0.14, color: P.bg, maxH: sh * 0.55 }),
    kicker(c, { x: b * 0.07, y: sh * 0.12, w: sw - b * 0.14, color: P.bg }),
    body(c, { x: w > h ? sw + b * 0.07 : b * 0.07, y: w > h ? h * 0.3 : sh + b * 0.12, w: w > h ? w - sw - b * 0.14 : w - b * 0.14 }),
    ...pill(c, c.C.c || 'Learn more', w > h ? sw + b * 0.07 : b * 0.07, w > h ? h * 0.66 : h - b * 0.2),
  ]; };
  R.circle = (c) => { const { w, h, b, P } = c; const d = b * 0.78; return [
    S({ shape: 'ellipse', x: (w - d) / 2, y: (h - d) / 2 - b * 0.04, w: d, h: d, fill: P.soft }),
    S({ shape: 'ring', x: (w - d * 1.12) / 2, y: (h - d * 1.12) / 2 - b * 0.04, w: d * 1.12, h: d * 1.12, fill: A(P.a1, 0.35) }),
    centerX(kicker(c, { y: h / 2 - b * 0.25, w: d * 0.8, align: 'center' }), w),
    centerX(title(c, { y: h / 2 - b * 0.17, w: d * 0.82, align: 'center', maxH: b * 0.3 }), w),
    centerX(body(c, { y: h / 2 + b * 0.16, w: d * 0.7, align: 'center', maxH: b * 0.12 }), w),
    S({ shape: 'sparkle', x: w / 2 + d * 0.36, y: h / 2 - d * 0.48, w: b * 0.07, h: b * 0.07, fill: P.a2 }),
  ]; };
  R.frame = (c) => { const { w, h, b, P } = c; const m = b * 0.05; return [
    S({ shape: 'rect', x: m, y: m, w: w - m * 2, h: h - m * 2, fill: null, stroke: P.a1, strokeW: b * 0.006 }),
    S({ shape: 'rect', x: m * 1.5, y: m * 1.5, w: w - m * 3, h: h - m * 3, fill: null, stroke: A(P.a1, 0.5), strokeW: b * 0.002 }),
    centerX(kicker(c, { y: h * 0.2, w: w * 0.7, align: 'center', color: A(P.ink, 0.7) }), w),
    centerX(title(c, { y: h * 0.27, w: w * 0.76, align: 'center', font: c.F.h, maxH: h * 0.36 }), w),
    S({ shape: 'diamond', x: w / 2 - b * 0.015, y: h * 0.66, w: b * 0.03, h: b * 0.03, fill: P.a1 }),
    L({ x: w / 2 - b * 0.22, y: h * 0.66 + b * 0.005, w: b * 0.17, h: 6, stroke: P.a1, strokeW: b * 0.002 }),
    L({ x: w / 2 + b * 0.05, y: h * 0.66 + b * 0.005, w: b * 0.17, h: 6, stroke: P.a1, strokeW: b * 0.002 }),
    centerX(body(c, { y: h * 0.71, w: w * 0.66, align: 'center', maxH: h * 0.15 }), w),
  ]; };
  R.band = (c) => { const { w, h, b, P } = c; const bw = Math.hypot(w, h) * 1.2, bh = b * 0.36; return [
    S({ shape: 'rect', x: (w - bw) / 2, y: h * 0.5 - bh / 2, w: bw, h: bh, fill: P.a1, rot: -8 }),
    S({ shape: 'rect', x: (w - bw) / 2, y: h * 0.5 - bh / 2 + bh * 0.82, w: bw, h: bh * 0.12, fill: P.a2, rot: -8 }),
    Object.assign(centerX(title(c, { y: h * 0.5 - b * 0.1, w: w * 0.86, align: 'center', color: P.bg, maxH: bh * 0.7 }), w), { rot: -8 }),
    centerX(kicker(c, { y: h * 0.12, w: w * 0.8, align: 'center' }), w),
    centerX(body(c, { y: h * 0.78, w: w * 0.76, align: 'center', maxH: h * 0.14 }), w),
  ]; };
  R.topbar = (c) => { const { w, h, b, P } = c; const bar = Math.max(b * 0.12, h * 0.1); const items = [
    S({ shape: 'rect', x: 0, y: 0, w, h: bar, fill: P.a1 }),
    T({ x: b * 0.06, y: bar * 0.34, w: w - b * 0.12, text: (c.C.k || 'Update').toUpperCase(), font: c.F.b, weight: 800, color: P.bg, ls: 16, size: bar * 0.26 }),
    title(c, { x: b * 0.06, y: bar + b * 0.07, w: w - b * 0.12, maxH: h * 0.3 }),
  ];
    const t = items[2], list = (c.C.l || ['First thing', 'Second thing', 'Third thing']);
    let y = t.y + t.h + b * 0.06;
    list.forEach((li) => { items.push(S({ shape: 'ellipse', x: b * 0.06, y: y + b * 0.012, w: b * 0.025, h: b * 0.025, fill: P.a2 })); const x = T({ x: b * 0.11, y, w: w - b * 0.18, text: li, font: c.F.b, size: b * 0.036, color: P.ink }); CC.R.fitText(x); items.push(x); y += x.h + b * 0.03; });
    items.push(...pill(c, c.C.c || 'Join us', b * 0.06, Math.min(h - b * 0.16, y + b * 0.04)));
    return items; };
  R.blobs = (c) => { const { w, h, b, P } = c; return [
    S({ shape: 'blob', x: -b * 0.2, y: -b * 0.18, w: b * 0.6, h: b * 0.55, fill: P.a2, rot: 15 }),
    S({ shape: 'blob', x: w - b * 0.38, y: h - b * 0.42, w: b * 0.6, h: b * 0.6, fill: P.a1, rot: -30 }),
    S({ shape: 'ellipse', x: w - b * 0.28, y: b * 0.12, w: b * 0.1, h: b * 0.1, fill: P.soft }),
    S({ shape: 'star', x: b * 0.1, y: h - b * 0.24, w: b * 0.08, h: b * 0.08, fill: P.a1, rot: 12 }),
    centerX(kicker(c, { y: h * 0.3, w: w * 0.8, align: 'center' }), w),
    centerX(title(c, { y: h * 0.36, w: w * 0.78, align: 'center', maxH: h * 0.3 }), w),
    centerX(body(c, { y: h * 0.68, w: w * 0.66, align: 'center', maxH: h * 0.12 }), w),
  ]; };
  R.tiles = (c) => { const { w, h, b, P } = c; const s = b * 0.2, gx = w - s * 2 - b * 0.08, gy = b * 0.08; const words = c.C.l || ['Fresh', 'Bold', 'Easy', 'Yours']; const out = [];
    [P.a1, P.a2, P.soft, P.ink].forEach((col, i) => { const x = gx + (i % 2) * (s + b * 0.02), y = gy + Math.floor(i / 2) * (s + b * 0.02); out.push(S({ shape: 'rounded', x, y, w: s, h: s, radius: s * 0.18, fill: col })); const t = T({ x, y: y + s * 0.38, w: s, text: words[i] || '', align: 'center', font: c.F.b, weight: 700, size: s * 0.15, color: i === 3 ? P.bg : i === 2 ? P.ink : P.bg }); out.push(t); });
    out.push(title(c, { x: b * 0.07, y: h * 0.5, w: w - b * 0.14, maxH: h * 0.3 }), body(c, { x: b * 0.07, y: h * 0.82, w: w * 0.7, maxH: h * 0.12 }));
    return out; };
  R.stripes = (c) => { const { w, h, b, P } = c; const out = []; const n = 7, sw = w / (n * 2);
    for (let i = 0; i < n; i++) out.push(S({ shape: 'rect', x: i * sw * 2, y: 0, w: sw, h, fill: A(P.a1, 0.12) }));
    const bw = w * 0.76, bh = h * 0.46;
    out.push(S({ shape: 'rect', x: (w - bw) / 2 + b * 0.02, y: (h - bh) / 2 + b * 0.02, w: bw, h: bh, fill: P.a1 }), S({ shape: 'rect', x: (w - bw) / 2, y: (h - bh) / 2, w: bw, h: bh, fill: P.bg, stroke: P.ink, strokeW: b * 0.005 }));
    out.push(centerX(kicker(c, { y: (h - bh) / 2 + bh * 0.12, w: bw * 0.8, align: 'center' }), w), centerX(title(c, { y: (h - bh) / 2 + bh * 0.24, w: bw * 0.86, align: 'center', maxH: bh * 0.44 }), w), centerX(body(c, { y: (h - bh) / 2 + bh * 0.74, w: bw * 0.8, align: 'center', maxH: bh * 0.2 }), w));
    return out; };
  R.arch = (c) => { const { w, h, b, P } = c; const aw = w > h ? w * 0.36 : w * 0.62, ah = w > h ? h * 0.76 : h * 0.5; const ax = w > h ? w * 0.56 : (w - aw) / 2, ay = w > h ? (h - ah) / 2 : b * 0.08; return [
    S({ shape: 'arch', x: ax + b * 0.025, y: ay + b * 0.025, w: aw, h: ah, fill: P.a2 }),
    IMG({ mask: 'arch', x: ax, y: ay, w: aw, h: ah, name: 'Photo (drop a picture here)' }),
    kicker(c, { x: b * 0.07, y: w > h ? h * 0.24 : ay + ah + b * 0.06, w: w > h ? w * 0.44 : w - b * 0.14 }),
    title(c, { x: b * 0.07, y: w > h ? h * 0.3 : ay + ah + b * 0.1, w: w > h ? w * 0.44 : w - b * 0.14, maxH: w > h ? h * 0.4 : h * 0.22 }),
    body(c, { x: b * 0.07, y: w > h ? h * 0.72 : h - b * 0.17, w: w > h ? w * 0.42 : w - b * 0.14, maxH: b * 0.1 }),
  ]; };
  R.photohalf = (c) => { const { w, h, b, P } = c; const land = w >= h; const iw = land ? w * 0.5 : w, ih = land ? h : h * 0.55; return [
    IMG({ x: land ? w - iw : 0, y: 0, w: iw, h: ih, name: 'Photo (drop a picture here)' }),
    S({ shape: 'rect', x: land ? w - iw - b * 0.015 : 0, y: land ? 0 : ih, w: land ? b * 0.015 : w, h: land ? h : b * 0.015, fill: P.a1 }),
    kicker(c, { x: b * 0.07, y: land ? h * 0.22 : ih + b * 0.06, w: (land ? w - iw : w) - b * 0.14 }),
    title(c, { x: b * 0.07, y: land ? h * 0.28 : ih + b * 0.1, w: (land ? w - iw : w) - b * 0.14, maxH: land ? h * 0.4 : (h - ih) * 0.45 }),
    body(c, { x: b * 0.07, y: land ? h * 0.7 : h - b * 0.14, w: (land ? w - iw : w) - b * 0.14, maxH: b * 0.1 }),
  ]; };
  R.badge = (c) => { const { w, h, b, P } = c; const d = b * 0.62; return [
    S({ shape: 'star8', x: (w - d) / 2, y: (h - d) / 2 - b * 0.06, w: d, h: d, fill: P.a1, rot: 8 }),
    S({ shape: 'ellipse', x: (w - d * 0.72) / 2, y: (h - d * 0.72) / 2 - b * 0.06, w: d * 0.72, h: d * 0.72, fill: null, stroke: P.bg, strokeW: b * 0.006, dash: true }),
    centerX(title(c, { y: h / 2 - b * 0.18, w: d * 0.62, align: 'center', color: P.bg, maxH: d * 0.42 }), w),
    centerX(kicker(c, { y: h / 2 - d * 0.3, w: d * 0.6, align: 'center', color: P.bg }), w),
    centerX(body(c, { y: h / 2 + d * 0.5, w: w * 0.8, align: 'center', maxH: h * 0.14 }), w),
  ]; };
  R.wave = (c) => { const { w, h, b, P } = c; const wv = (y0, amp, col, ph) => { const pts = []; for (let i = 0; i <= 12; i++) pts.push([i / 12, 0.5 + 0.5 * Math.sin(i / 12 * Math.PI * 2 + ph) * amp]); pts.push([1, 1], [0, 1]); return PATH({ x: 0, y: y0, w, h: h - y0, pts, closed: true, smooth: true, fill: col, stroke: null, strokeW: 0 }); }; return [
    wv(h * 0.62, 0.12, A(P.a2, 0.7), 0), wv(h * 0.7, 0.1, P.a1, 1.6),
    kicker(c, { x: b * 0.08, y: h * 0.14, w: w * 0.8 }),
    title(c, { x: b * 0.08, y: h * 0.2, w: w * 0.84, maxH: h * 0.32 }),
    body(c, { x: b * 0.08, y: h * 0.5, w: w * 0.7, maxH: h * 0.1 }),
  ]; };
  R.huge = (c) => { const { w, h, b, P } = c; const t = T({ text: c.C.t.split(/\s+/)[0].toUpperCase(), font: c.F.h, weight: c.F.hw, color: A(P.a1, 0.16), size: b * 0.5, wrap: false, x: -b * 0.04, y: h * 0.1, lh: 0.9 }); CC.R.fitText(t); return [
    t, title(c, { x: b * 0.08, y: h * 0.46, w: w * 0.84, maxH: h * 0.26 }),
    L({ x: b * 0.08, y: h * 0.42, w: b * 0.12, h: 8, stroke: P.a1, strokeW: b * 0.012 }),
    body(c, { x: b * 0.08, y: h * 0.76, w: w * 0.6, maxH: h * 0.12 }),
    T({ x: w - b * 0.3, y: h - b * 0.08, w: b * 0.25, text: c.C.k || '', align: 'right', font: c.F.b, size: b * 0.022, color: A(P.ink, 0.6) }),
  ]; };
  R.ticket = (c) => { const { w, h, b, P } = c; const m = b * 0.07, tw = w - m * 2, th = h - m * 2, stub = w > h ? tw * 0.27 : th * 0.25; const out = [
    S({ shape: 'rounded', x: m, y: m, w: tw, h: th, radius: b * 0.04, fill: P.a1 }),
  ];
    if (w > h) { out.push(L({ x: m + tw - stub - th / 2, y: h / 2 - 4, w: th, h: 8, stroke: P.bg, strokeW: b * 0.012, dash: true, rot: 90 })); out.push(T({ x: m + tw - stub + b * 0.02, y: h / 2 - b * 0.04, w: stub - b * 0.04, text: 'ADMIT\nONE', align: 'center', font: c.F.h, weight: 800, color: P.bg, size: b * 0.07, lh: 1 })); }
    else { out.push(L({ x: m, y: m + th - stub, w: tw, h: 8, stroke: P.bg, strokeW: b * 0.012, dash: true })); out.push(centerX(T({ y: m + th - stub + b * 0.06, w: tw * 0.8, text: 'ADMIT ONE', align: 'center', font: c.F.h, weight: 800, color: P.bg, size: b * 0.07 }), w)); }
    const iw = w > h ? tw - stub - b * 0.1 : tw - b * 0.1;
    out.push(kicker(c, { x: m + b * 0.05, y: m + b * 0.06, w: iw, color: P.a2 }), title(c, { x: m + b * 0.05, y: m + b * 0.11, w: iw, color: P.bg, maxH: (w > h ? th : th - stub) * 0.5 }), body(c, { x: m + b * 0.05, y: m + (w > h ? th : th - stub) - b * 0.17, w: iw, color: A(P.bg, 0.85), maxH: b * 0.12 }));
    return out; };
  R.confetti = (c) => { const { w, h, b, P, r } = c; const out = []; const kinds = ['ellipse', 'triangle', 'rect', 'star', 'sparkle'];
    for (let i = 0; i < 34; i++) { const s = b * (0.015 + r() * 0.035); out.push(S({ shape: kinds[i % kinds.length], x: r() * w, y: r() < 0.5 ? r() * h * 0.28 : h * 0.72 + r() * h * 0.28, w: s, h: s, rot: r() * 360, fill: [P.a1, P.a2, P.soft, P.ink][i % 4], opacity: 0.85 })); }
    out.push(centerX(T({ y: h * 0.3, w: w * 0.8, text: c.C.k || 'Hooray', align: 'center', font: c.F.s, size: b * 0.08, color: P.a1 }), w), centerX(title(c, { y: h * 0.4, w: w * 0.8, align: 'center', maxH: h * 0.24 }), w), centerX(body(c, { y: h * 0.62, w: w * 0.7, align: 'center', maxH: h * 0.1 }), w));
    return out; };
  R.bignum = (c) => { const { w, h, b, P } = c; const n = T({ x: b * 0.06, y: h * 0.08, text: c.C.n || '01', font: c.F.h, weight: 900, size: b * 0.36, color: P.a1, wrap: false, lh: 0.95 }); CC.R.fitText(n); return [
    S({ shape: 'ellipse', x: w - b * 0.48, y: -b * 0.16, w: b * 0.64, h: b * 0.64, fill: P.soft }), n,
    title(c, { x: b * 0.07, y: n.y + n.h + b * 0.02, w: w - b * 0.14, maxH: h * 0.3 }),
    body(c, { x: b * 0.07, y: h * 0.78, w: w * 0.7, maxH: h * 0.14 }),
  ]; };
  R.polaroid = (c) => { const { w, h, b, P } = c; const s = b * 0.42, out = [];
    [[-7, -0.18], [5, 0.12]].forEach(([rot, dx], i) => { const x = w / 2 + dx * b - s / 2, y = h * 0.1 + i * b * 0.05; out.push(S({ shape: 'rect', x, y, w: s, h: s * 1.18, fill: '#ffffff', rot, shadow: { x: 0, y: 8, blur: 22, color: 'rgba(0,0,0,0.18)' } }), IMG({ x: x + s * 0.07, y: y + s * 0.07, w: s * 0.86, h: s * 0.86, rot, name: 'Photo (drop a picture here)' })); });
    out.push(centerX(title(c, { y: h * 0.1 + s * 1.32, w: w * 0.84, align: 'center', font: c.F.s, weight: 400, maxH: h * 0.2 }), w), centerX(body(c, { y: h - b * 0.14, w: w * 0.8, align: 'center', maxH: b * 0.09 }), w));
    return out; };
  R.quote = (c) => { const { w, h, b, P } = c; return [
    S({ shape: 'rect', x: 0, y: 0, w: b * 0.03, h, fill: P.a1 }),
    T({ x: b * 0.08, y: h * 0.08, w: b * 0.3, text: '“', font: 'Georgia', weight: 700, size: b * 0.34, color: P.a2, lh: 1 }),
    title(c, { x: b * 0.1, y: h * 0.32, w: w - b * 0.2, font: c.F.h === 'Impact' ? 'Georgia' : c.F.h, italic: true, weight: 500, maxH: h * 0.42, lh: 1.2 }),
    T({ x: b * 0.1, y: h * 0.8, w: w - b * 0.2, text: '— ' + (c.C.s || ''), font: c.F.b, weight: 600, size: b * 0.032, color: P.a1 }),
  ]; };
  R.sunburst = (c) => { const { w, h, b, P } = c; const out = []; const cx = w / 2, cy = h * 0.42, len = Math.hypot(w, h);
    for (let i = 0; i < 18; i++) { const a = (i / 18) * 360; out.push(PATH({ x: cx - len, y: cy - len, w: len * 2, h: len * 2, pts: [[0.5, 0.5], [0.5 + 0.5 * Math.cos((a - 4.5) * Math.PI / 180), 0.5 + 0.5 * Math.sin((a - 4.5) * Math.PI / 180)], [0.5 + 0.5 * Math.cos((a + 4.5) * Math.PI / 180), 0.5 + 0.5 * Math.sin((a + 4.5) * Math.PI / 180)]], closed: true, smooth: false, fill: A(P.a2, 0.22), stroke: null, strokeW: 0, locked: true, name: 'Ray' })); }
    const d = b * 0.5;
    out.push(S({ shape: 'ellipse', x: cx - d / 2, y: cy - d / 2, w: d, h: d, fill: P.a1 }), centerX(title(c, { y: cy - d * 0.3, w: d * 0.84, align: 'center', color: P.bg, maxH: d * 0.6 }), w), centerX(body(c, { y: h * 0.76, w: w * 0.76, align: 'center', maxH: h * 0.14 }), w));
    return out; };
  R.ribbon = (c) => { const { w, h, b, P } = c; const rw = w * 0.92, rh = b * 0.24, ry = h * 0.34; return [
    S({ shape: 'ribbon', x: (w - rw) / 2, y: ry, w: rw, h: rh, fill: P.a1 }),
    ((t) => { t.y = ry + (rh * 0.78 - t.h) / 2; return centerX(t, w); })(fitW(T({ text: c.C.t.replace(/\n/g, ' ').toUpperCase(), font: c.F.h, weight: c.F.hw, color: P.bg, size: rh * 0.36, align: 'center' }), rw * 0.62)),
    centerX(T({ y: h * 0.18, w: w * 0.8, text: c.C.k || '', align: 'center', font: c.F.s, size: b * 0.07, color: P.ink }), w),
    centerX(body(c, { y: ry + rh + b * 0.08, w: w * 0.74, align: 'center', maxH: h * 0.22 }), w),
    S({ shape: 'sparkle', x: w * 0.14, y: h * 0.16, w: b * 0.06, h: b * 0.06, fill: P.a2 }), S({ shape: 'sparkle', x: w * 0.8, y: h * 0.74, w: b * 0.05, h: b * 0.05, fill: P.a2 }),
  ]; };
  R.corners = (c) => { const { w, h, b, P } = c; const s = b * 0.3; return [
    PATH({ x: 0, y: 0, w: s, h: s, pts: [[0, 0], [1, 0], [0, 1]], closed: true, smooth: false, fill: P.a1, stroke: null, strokeW: 0 }),
    PATH({ x: w - s, y: h - s, w: s, h: s, pts: [[1, 0], [1, 1], [0, 1]], closed: true, smooth: false, fill: P.a1, stroke: null, strokeW: 0 }),
    PATH({ x: w - s * 0.6, y: 0, w: s * 0.6, h: s * 0.6, pts: [[0, 0], [1, 0], [1, 1]], closed: true, smooth: false, fill: P.a2, stroke: null, strokeW: 0 }),
    centerX(T({ y: h * 0.24, w: w * 0.8, text: c.C.k || '', align: 'center', font: c.F.s, size: b * 0.06, color: P.a1 }), w),
    centerX(title(c, { y: h * 0.34, w: w * 0.78, align: 'center', maxH: h * 0.3 }), w),
    centerX(body(c, { y: h * 0.68, w: w * 0.66, align: 'center', maxH: h * 0.12 }), w),
  ]; };
  R.pills = (c) => { const { w, h, b, P } = c; const out = [title(c, { x: b * 0.07, y: h * 0.12, w: w - b * 0.14, maxH: h * 0.3 })]; let y = out[0].y + out[0].h + b * 0.06;
    (c.C.l || ['Monday', 'Wednesday', 'Friday']).forEach((li, i) => { out.push(...pill(c, li, b * 0.07, y, { fill: [P.a1, P.a2, P.soft][i % 3], ink: i % 3 === 2 ? P.ink : P.bg, size: b * 0.036 })); y += b * 0.1; });
    out.push(body(c, { x: b * 0.07, y: Math.min(h - b * 0.14, y + b * 0.04), w: w * 0.8, maxH: b * 0.1 }));
    return out; };
  R.orbit = (c) => { const { w, h, b, P } = c; const out = []; [0.95, 0.7, 0.45].forEach((k, i) => out.push(S({ shape: 'ellipse', x: w * 0.7 - b * k / 2, y: h * 0.32 - b * k / 2, w: b * k, h: b * k, fill: null, stroke: A(P.a1, 0.25 + i * 0.2), strokeW: b * 0.003 })));
    out.push(S({ shape: 'ellipse', x: w * 0.7 - b * 0.1, y: h * 0.32 - b * 0.1, w: b * 0.2, h: b * 0.2, fill: P.a1 }), S({ shape: 'ellipse', x: w * 0.7 + b * 0.32, y: h * 0.32 - b * 0.04, w: b * 0.06, h: b * 0.06, fill: P.a2 }), S({ shape: 'ellipse', x: w * 0.7 - b * 0.3, y: h * 0.32 + b * 0.2, w: b * 0.04, h: b * 0.04, fill: P.a2 }));
    out.push(kicker(c, { x: b * 0.07, y: h * 0.58, w: w * 0.8 }), title(c, { x: b * 0.07, y: h * 0.63, w: w * 0.86, maxH: h * 0.22 }), body(c, { x: b * 0.07, y: h * 0.88, w: w * 0.8, maxH: b * 0.07 }));
    return out; };
  R.dots = (c) => { const { w, h, b, P } = c; const out = []; const g = b * 0.05;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) out.push(S({ shape: 'ellipse', x: w - b * 0.36 + x * g, y: b * 0.06 + y * g, w: g * 0.28, h: g * 0.28, fill: A(P.a1, 0.5) }));
    out.push(S({ shape: 'rounded', x: b * 0.06, y: h * 0.4, w: w - b * 0.12, h: h * 0.5, radius: b * 0.04, fill: P.soft }), kicker(c, { x: b * 0.1, y: h * 0.45, w: w * 0.7 }), title(c, { x: b * 0.1, y: h * 0.5, w: w - b * 0.2, maxH: h * 0.24 }), body(c, { x: b * 0.1, y: h * 0.76, w: w - b * 0.2, maxH: h * 0.1 }));
    return out; };
  R.sticker = (c) => { const { w, h, b, P } = c; const d = b * 0.3, out = [];
    out.push(kicker(c, { x: b * 0.07, y: h * 0.16, w: w * 0.7 }), title(c, { x: b * 0.07, y: h * 0.22, w: w - b * 0.14, maxH: h * 0.42 }), body(c, { x: b * 0.07, y: h * 0.7, w: w * 0.6, maxH: h * 0.14 }));
    out.push(S({ shape: 'star8', x: w - d - b * 0.06, y: h - d - b * 0.06, w: d, h: d, fill: P.a2, rot: 14 }), Object.assign(T({ x: w - d - b * 0.06, y: h - d * 0.64 - b * 0.06, w: d, text: c.C.c || 'NEW', align: 'center', font: c.F.h, weight: 900, size: d * 0.22, color: P.ink }), { rot: 14 }));
    return out; };
  R.timeline = (c) => { const { w, h, b, P } = c; const out = [title(c, { x: b * 0.07, y: h * 0.1, w: w - b * 0.14, maxH: h * 0.3 })]; const steps = c.C.l || ['Plan', 'Build', 'Launch', 'Grow']; const y = h * 0.62, x0 = b * 0.1, x1 = w - b * 0.1;
    out.push(L({ x: x0, y: y - 4, w: x1 - x0, h: 8, stroke: A(P.ink, 0.25), strokeW: b * 0.006 }));
    steps.forEach((s, i) => { const x = x0 + ((x1 - x0) * i) / Math.max(1, steps.length - 1); out.push(S({ shape: 'ellipse', x: x - b * 0.025, y: y - b * 0.025, w: b * 0.05, h: b * 0.05, fill: i % 2 ? P.a2 : P.a1 })); out.push(T({ x: x - b * 0.12, y: y + b * 0.05, w: b * 0.24, text: s, align: 'center', font: c.F.b, weight: 700, size: b * 0.032, color: P.ink })); });
    out.push(body(c, { x: b * 0.07, y: h * 0.82, w: w * 0.8, maxH: h * 0.12 }));
    return out; };
  R.stack = (c) => { const { w, h, b, P } = c; const cw = w * 0.7, ch = h * 0.5; const x = (w - cw) / 2, y = h * 0.22; return [
    S({ shape: 'rounded', x: x + b * 0.06, y: y - b * 0.06, w: cw, h: ch, radius: b * 0.04, fill: P.a2, rot: 4 }),
    S({ shape: 'rounded', x: x + b * 0.03, y: y - b * 0.03, w: cw, h: ch, radius: b * 0.04, fill: P.a1, rot: 2 }),
    S({ shape: 'rounded', x, y, w: cw, h: ch, radius: b * 0.04, fill: P.bg, stroke: P.ink, strokeW: b * 0.004 }),
    centerX(kicker(c, { y: y + ch * 0.14, w: cw * 0.8, align: 'center' }), w),
    centerX(title(c, { y: y + ch * 0.26, w: cw * 0.84, align: 'center', maxH: ch * 0.5 }), w),
    centerX(body(c, { y: y + ch + b * 0.08, w: w * 0.76, align: 'center', maxH: h * 0.16 }), w),
  ]; };
  R.horizon = (c) => { const { w, h, b, P } = c; const d = b * 0.5; const out = [S({ shape: 'half', x: (w - d) / 2, y: h * 0.42 - d / 2, w: d, h: d / 2, fill: P.a2 })];
    for (let i = 0; i < 5; i++) out.push(S({ shape: 'rounded', x: (w - d * (1.2 - i * 0.15)) / 2, y: h * 0.44 + i * b * 0.03, w: d * (1.2 - i * 0.15), h: b * 0.012, radius: b * 0.006, fill: P.a1, opacity: 1 - i * 0.15 }));
    out.push(centerX(kicker(c, { y: h * 0.16, w: w * 0.8, align: 'center' }), w), centerX(title(c, { y: h * 0.6, w: w * 0.82, align: 'center', maxH: h * 0.22 }), w), centerX(body(c, { y: h * 0.84, w: w * 0.74, align: 'center', maxH: h * 0.1 }), w));
    return out; };
  R.diagonal = (c) => { const { w, h, b, P } = c; return [
    PATH({ x: 0, y: 0, w, h, pts: [[0, 0.62], [1, 0.38], [1, 1], [0, 1]], closed: true, smooth: false, fill: P.a1, stroke: null, strokeW: 0 }),
    PATH({ x: 0, y: 0, w, h, pts: [[0, 0.66], [1, 0.42], [1, 0.46], [0, 0.7]], closed: true, smooth: false, fill: P.a2, stroke: null, strokeW: 0 }),
    kicker(c, { x: b * 0.07, y: h * 0.1, w: w * 0.8 }),
    title(c, { x: b * 0.07, y: h * 0.16, w: w * 0.86, maxH: h * 0.3 }),
    body(c, { x: b * 0.07, y: h * 0.8, w: w * 0.7, color: P.bg, maxH: h * 0.14 }),
  ]; };
  R.gradient = (c) => { const { w, h, b, P } = c; return [
    S({ shape: 'ellipse', x: -b * 0.3, y: -b * 0.3, w: b * 1.1, h: b * 1.1, fill: rad(A(P.a1, 0.75), A(P.a1, 0)) }),
    S({ shape: 'ellipse', x: w - b * 0.7, y: h - b * 0.8, w: b * 1.1, h: b * 1.1, fill: rad(A(P.a2, 0.7), A(P.a2, 0)) }),
    centerX(kicker(c, { y: h * 0.28, w: w * 0.8, align: 'center', color: P.ink }), w),
    centerX(title(c, { y: h * 0.34, w: w * 0.84, align: 'center', maxH: h * 0.3 }), w),
    centerX(body(c, { y: h * 0.68, w: w * 0.7, align: 'center', maxH: h * 0.12 }), w),
  ]; };

  // ---------- structured recipes for documents ----------
  R.resume = (c) => { const { w, h, b, P } = c; const side = w * 0.32, out = [S({ shape: 'rect', x: 0, y: 0, w: side, h, fill: P.soft })];
    out.push(IMG({ mask: 'ellipse', x: side * 0.2, y: h * 0.05, w: side * 0.6, h: side * 0.6, name: 'Your photo' }));
    const sec = (x, y, wd, head, lines) => { const hd = T({ x, y, w: wd, text: head.toUpperCase(), font: c.F.b, weight: 800, size: b * 0.018, color: P.a1, ls: 16 }); out.push(hd, L({ x, y: y + b * 0.03, w: wd, h: 4, stroke: A(P.a1, 0.4), strokeW: 1.2 })); let yy = y + b * 0.045; for (const ln of lines) { const t = T({ x, y: yy, w: wd, text: ln, font: c.F.b, size: b * 0.016, color: P.ink, lh: 1.4 }); CC.R.fitText(t); out.push(t); yy += t.h + b * 0.012; } return yy + b * 0.02; };
    let y = h * 0.05 + side * 0.66;
    y = sec(side * 0.12, y, side * 0.76, 'Contact', ['hello@yourname.example', '555 0101', 'Your City']);
    y = sec(side * 0.12, y, side * 0.76, 'Skills', (c.C.l || ['Planning', 'Writing', 'Design', 'Teamwork']));
    sec(side * 0.12, y, side * 0.76, 'Languages', ['English — fluent', 'Spanish — conversational']);
    out.push(fit(T({ x: side + b * 0.06, y: h * 0.06, w: w - side - b * 0.1, text: c.C.t, font: c.F.h, weight: c.F.hw, size: b * 0.07, color: P.ink, lh: 1 }), h * 0.12));
    out.push(T({ x: side + b * 0.06, y: h * 0.06 + out[out.length - 1].h + b * 0.01, w: w - side - b * 0.1, text: (c.C.k || 'Your title').toUpperCase(), font: c.F.b, weight: 600, size: b * 0.02, color: P.a1, ls: 14 }));
    let y2 = h * 0.24;
    y2 = sec(side + b * 0.06, y2, w - side - b * 0.12, 'Profile', [c.C.s]);
    y2 = sec(side + b * 0.06, y2, w - side - b * 0.12, 'Experience', ['Role title — Company, 2022 – now', 'What you made better, with a number to show it.', 'Role title — Company, 2019 – 2022', 'A project you led and what it changed.']);
    sec(side + b * 0.06, y2, w - side - b * 0.12, 'Education', ['Qualification — School, year', 'Certificate — Organisation, year']);
    return out; };
  R.menu = (c) => { const { w, h, b, P } = c; const out = [S({ shape: 'rect', x: b * 0.04, y: b * 0.04, w: w - b * 0.08, h: h - b * 0.08, fill: null, stroke: P.a1, strokeW: b * 0.004 })];
    out.push(centerX(T({ y: h * 0.06, w: w * 0.8, text: c.C.k || 'Kitchen', align: 'center', font: c.F.s, size: b * 0.06, color: P.a1 }), w), centerX(title(c, { y: h * 0.11, w: w * 0.8, align: 'center', maxH: h * 0.12 }), w));
    const groups = c.C.g || [['Starters', ['Warm bread & whipped butter', 'Soup of the day', 'Crispy greens']], ['Mains', ['Slow-roast vegetables', 'Market fish, lemon & herbs', 'House pasta']], ['Sweet', ['Honey cake', 'Seasonal fruit & cream']]];
    let y = h * 0.28;
    groups.forEach(([head, items], gi) => {
      out.push(centerX(T({ y, w: w * 0.7, text: head.toUpperCase(), align: 'center', font: c.F.b, weight: 800, size: b * 0.024, ls: 20, color: P.a1 }), w));
      y += b * 0.05;
      items.forEach((it, k) => { out.push(T({ x: w * 0.14, y, w: w * 0.56, text: it, font: c.F.b, size: b * 0.022, color: P.ink }), T({ x: w * 0.72, y, w: w * 0.14, text: String(8 + ((gi * 5 + k * 3) % 14)), align: 'right', font: c.F.b, weight: 700, size: b * 0.022, color: P.ink })); y += b * 0.042; });
      y += b * 0.04;
    });
    out.push(centerX(body(c, { y: h - b * 0.12, w: w * 0.7, align: 'center', size: b * 0.018, maxH: b * 0.06 }), w));
    return out; };
  R.certificate = (c) => { const { w, h, b, P } = c; const m = b * 0.05; return [
    S({ shape: 'rect', x: m, y: m, w: w - m * 2, h: h - m * 2, fill: null, stroke: P.a1, strokeW: b * 0.012 }),
    S({ shape: 'rect', x: m * 1.6, y: m * 1.6, w: w - m * 3.2, h: h - m * 3.2, fill: null, stroke: P.a1, strokeW: b * 0.002 }),
    centerX(T({ y: h * 0.16, w: w * 0.8, text: (c.C.k || 'Certificate').toUpperCase(), align: 'center', font: c.F.h, weight: 700, size: b * 0.07, ls: 14, color: P.ink }), w),
    centerX(T({ y: h * 0.31, w: w * 0.6, text: 'proudly presented to', align: 'center', font: c.F.b, size: b * 0.03, color: A(P.ink, 0.7) }), w),
    centerX(T({ y: h * 0.38, w: w * 0.8, text: 'Recipient Name', align: 'center', font: c.F.s, size: b * 0.12, color: P.a1 }), w),
    L({ x: w * 0.25, y: h * 0.56, w: w * 0.5, h: 6, stroke: A(P.ink, 0.3), strokeW: 1.5 }),
    centerX(fit(T({ y: h * 0.6, w: w * 0.62, text: c.C.s, align: 'center', font: c.F.b, size: b * 0.03, color: P.ink, lh: 1.4 }), h * 0.12), w),
    S({ shape: ['star8', 'shield', 'hexagon', 'ellipse'][c.i % 4], x: w / 2 - b * 0.08, y: h * 0.72, w: b * 0.16, h: b * 0.16, fill: P.a2 }),
    T({ x: w * 0.12, y: h * 0.8, w: w * 0.22, text: 'Date', align: 'center', font: c.F.b, size: b * 0.022, color: A(P.ink, 0.6) }), L({ x: w * 0.12, y: h * 0.79, w: w * 0.22, h: 4, stroke: A(P.ink, 0.4), strokeW: 1 }),
    T({ x: w * 0.66, y: h * 0.8, w: w * 0.22, text: 'Signature', align: 'center', font: c.F.b, size: b * 0.022, color: A(P.ink, 0.6) }), L({ x: w * 0.66, y: h * 0.79, w: w * 0.22, h: 4, stroke: A(P.ink, 0.4), strokeW: 1 }),
  ]; };
  R.planner = (c) => { const { w, h, b, P } = c; const out = [title(c, { x: b * 0.07, y: b * 0.06, w: w - b * 0.14, maxH: h * 0.1 }), T({ x: b * 0.07, y: b * 0.06 + b * 0.09, w: w * 0.6, text: c.C.k || 'Week of ____', font: c.F.b, size: b * 0.022, color: A(P.ink, 0.6) })];
    const days = c.C.l || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend'];
    const top = h * 0.17, colW = (w - b * 0.17) / 2, rowH = (h - top - b * 0.07) / Math.ceil(days.length / 2);
    days.forEach((d, i) => { const x = b * 0.07 + (i % 2) * (colW + b * 0.03), y = top + Math.floor(i / 2) * rowH; out.push(S({ shape: 'rounded', x, y, w: colW, h: rowH - b * 0.02, radius: b * 0.02, fill: i % 3 === 0 ? P.soft : null, stroke: A(P.ink, 0.15), strokeW: 1.2 }), T({ x: x + b * 0.02, y: y + b * 0.015, w: colW * 0.8, text: d.toUpperCase(), font: c.F.b, weight: 800, size: b * 0.018, ls: 10, color: P.a1 }));
      for (let k = 0; k < 4; k++) { const ly = y + b * 0.06 + k * (rowH - b * 0.09) / 4; out.push(S({ shape: 'ellipse', x: x + b * 0.02, y: ly, w: b * 0.016, h: b * 0.016, fill: null, stroke: A(P.ink, 0.4), strokeW: 1 }), L({ x: x + b * 0.05, y: ly + b * 0.012, w: colW - b * 0.08, h: 4, stroke: A(P.ink, 0.12), strokeW: 1 })); } });
    return out; };
  R.newsletter = (c) => { const { w, h, b, P } = c; const out = [S({ shape: 'rect', x: 0, y: 0, w, h: h * 0.16, fill: P.a1 }),
    T({ x: b * 0.07, y: h * 0.035, w: w * 0.7, text: c.C.k || 'The Weekly', font: c.F.h, weight: c.F.hw, size: b * 0.07, color: P.bg }),
    T({ x: b * 0.07, y: h * 0.11, w: w - b * 0.14, text: 'Issue 12 · ' + new Date(2026, 0, 1).getFullYear(), font: c.F.b, size: b * 0.018, color: A(P.bg, 0.8) }),
    title(c, { x: b * 0.07, y: h * 0.2, w: w - b * 0.14, size: b * 0.06, maxH: h * 0.12 })];
    out.push(IMG({ x: b * 0.07, y: h * 0.33, w: w - b * 0.14, h: h * 0.24, name: 'Feature photo' }));
    const colW = (w - b * 0.17) / 2;
    (c.C.g || [['This week', c.C.s], ['Coming up', 'Dates for your diary, reminders and a friendly nudge about what is next.']]).forEach(([head, txt], i) => {
      const x = b * 0.07 + i * (colW + b * 0.03);
      out.push(T({ x, y: h * 0.6, w: colW, text: head, font: c.F.h, weight: 700, size: b * 0.03, color: P.a1 }), fit(T({ x, y: h * 0.64, w: colW, text: txt + ' ' + txt, font: c.F.b, size: b * 0.019, lh: 1.5, color: P.ink }), h * 0.26));
    });
    return out; };
  R.card = (c) => { const { w, h, b, P } = c; if (c.i % 3 === 2) return [
    S({ shape: 'rect', x: 0, y: 0, w, h: h * 0.3, fill: P.a1 }),
    S({ shape: 'ellipse', x: w - h * 0.42, y: h * 0.08, w: h * 0.34, h: h * 0.34, fill: P.a2 }),
    fitW(T({ x: w * 0.07, y: h * 0.38, text: c.C.t, font: c.F.h, weight: c.F.hw, size: h * 0.13, color: P.ink }), w * 0.6),
    T({ x: w * 0.07, y: h * 0.56, w: w * 0.6, text: c.C.k || 'Your role', font: c.F.b, weight: 600, size: h * 0.065, color: P.a1 }),
    T({ x: w * 0.07, y: h * 0.7, w: w * 0.86, text: 'hello@example.com · 555 0123 · example.com', font: c.F.b, size: h * 0.055, color: A(P.ink, 0.75) }),
  ];
  const side = c.i % 3 === 0; return [
    S({ shape: 'rect', x: side ? 0 : w * 0.66, y: 0, w: w * 0.34, h, fill: P.a1 }),
    S({ shape: c.r() < 0.5 ? 'ellipse' : 'diamond', x: (side ? w * 0.17 : w * 0.83) - h * 0.15, y: h * 0.35, w: h * 0.3, h: h * 0.3, fill: P.a2 }),
    fit(T({ x: side ? w * 0.4 : w * 0.06, y: h * 0.2, w: w * 0.56, text: c.C.t, font: c.F.h, weight: c.F.hw, size: h * 0.14, color: P.ink, lh: 1 }), h * 0.3),
    T({ x: side ? w * 0.4 : w * 0.06, y: h * 0.46, w: w * 0.56, text: c.C.k || 'Your role', font: c.F.b, weight: 600, size: h * 0.07, color: P.a1 }),
    T({ x: side ? w * 0.4 : w * 0.06, y: h * 0.62, w: w * 0.56, text: 'hello@example.com\n555 0123 · example.com', font: c.F.b, size: h * 0.062, color: A(P.ink, 0.75), lh: 1.4 }),
  ]; };
  R.logo = (c) => { const { w, h, b, P } = c; const d = b * 0.42, shapes = ['hexagon', 'ellipse', 'shield', 'diamond', 'rounded', 'drop', 'star8', 'arch']; const sh = shapes[Math.floor(c.r() * shapes.length)]; const ini = c.C.t.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase(); return [
    S({ shape: sh, x: (w - d) / 2, y: h * 0.16, w: d, h: d, fill: P.a1, radius: sh === 'rounded' ? d * 0.24 : null }),
    centerX(fitW(T({ y: h * 0.16 + d * 0.3, text: ini, font: c.F.h, weight: 900, size: d * 0.36, color: P.bg, align: 'center' }), d * 0.7), w),
    centerX(fitW(T({ y: h * 0.16 + d + b * 0.06, text: c.C.t.toUpperCase(), font: c.F.h, weight: c.F.hw, size: b * 0.08, color: P.ink, ls: 6 }), w * 0.86), w),
    centerX(fitW(T({ y: h * 0.16 + d + b * 0.18, text: c.C.k || 'Est. 2026', font: c.F.b, size: b * 0.035, color: A(P.ink, 0.65), ls: 20 }), w * 0.8), w),
  ]; };
  R.slide = (c) => { const { w, h, b, P } = c; const variant = c.i % 3; const out = [];
    if (variant === 0) out.push(S({ shape: 'rect', x: 0, y: h - b * 0.025, w, h: b * 0.025, fill: P.a1 }), kicker(c, { x: b * 0.1, y: h * 0.28, w: w * 0.6 }), title(c, { x: b * 0.1, y: h * 0.34, w: w * 0.62, size: b * 0.12, maxH: h * 0.36 }), body(c, { x: b * 0.1, y: h * 0.74, w: w * 0.5, maxH: h * 0.12 }), S({ shape: 'ellipse', x: w * 0.72, y: h * 0.2, w: b * 0.5, h: b * 0.5, fill: P.a2 }), S({ shape: 'ring', x: w * 0.68, y: h * 0.14, w: b * 0.62, h: b * 0.62, fill: A(P.a1, 0.4) }));
    else if (variant === 1) { out.push(S({ shape: 'rect', x: 0, y: 0, w: w * 0.34, h, fill: P.a1 }), T({ x: b * 0.08, y: h * 0.12, w: w * 0.2, text: c.C.n || '01', font: c.F.h, weight: 900, size: b * 0.2, color: P.bg }), title(c, { x: w * 0.4, y: h * 0.14, w: w * 0.54, maxH: h * 0.24 })); let y = h * 0.44; (c.C.l || ['A clear first point', 'A second point with detail', 'A closing thought']).forEach((li) => { out.push(S({ shape: 'rounded', x: w * 0.4, y: y + b * 0.012, w: b * 0.03, h: b * 0.03, radius: b * 0.008, fill: P.a2 }), fit(T({ x: w * 0.4 + b * 0.06, y, w: w * 0.5, text: li, font: c.F.b, size: b * 0.04, color: P.ink }), b * 0.1)); y += b * 0.1; }); }
    else out.push(IMG({ x: 0, y: 0, w, h, name: 'Background photo', opacity: 0.9 }), S({ shape: 'rect', x: 0, y: 0, w, h, fill: lin(90, A(P.ink, 0), A(P.ink, 0.75)) }), title(c, { x: b * 0.1, y: h * 0.55, w: w * 0.8, color: P.bg, maxH: h * 0.24 }), body(c, { x: b * 0.1, y: h * 0.82, w: w * 0.6, color: A(P.bg, 0.9), maxH: h * 0.1 }));
    return out; };
  R.thumbnail = (c) => { const { w, h, b, P } = c; const t = fit(T({ x: b * 0.06, y: h * 0.14, w: w * 0.56, text: c.C.t.toUpperCase(), font: c.F.h, weight: c.F.hw, size: b * 0.2, color: P.bg, stroke: P.ink, strokeW: b * 0.006, lh: 0.95 }), h * 0.6); return [
    S({ shape: 'rect', x: 0, y: 0, w, h, fill: lin(120, P.a1, P.a2) }),
    IMG({ mask: 'ellipse', x: w * 0.58, y: h * 0.08, w: h * 0.84, h: h * 0.84, name: 'Your face or product' }),
    t,
    ...pill(c, c.C.c || 'NEW', b * 0.06, h - b * 0.2, { fill: P.ink, ink: P.a2, size: b * 0.055 }),
    S({ shape: 'arrow', x: w * 0.48, y: h * 0.62, w: b * 0.16, h: b * 0.12, fill: P.bg, rot: -20 }),
  ]; };
  R.banner = (c) => { const { w, h, b, P } = c; return [
    S({ shape: 'rect', x: 0, y: 0, w: w * 0.04, h, fill: P.a1 }),
    S({ shape: 'ellipse', x: w * 0.74, y: -h * 0.4, w: h * 1.4, h: h * 1.4, fill: P.soft }),
    S({ shape: 'ellipse', x: w * 0.86, y: h * 0.5, w: h * 0.5, h: h * 0.5, fill: P.a2 }),
    kicker(c, { x: w * 0.08, y: h * 0.22, w: w * 0.6, size: h * 0.06 }),
    fit(T({ x: w * 0.08, y: h * 0.32, w: w * 0.6, text: c.C.t.replace(/\n/g, ' '), font: c.F.h, weight: c.F.hw, size: h * 0.2, color: P.ink, lh: 1 }), h * 0.36),
    ...pill(c, c.C.c || 'Shop now', w * 0.08, h * 0.72, { size: h * 0.06 }),
  ]; };

  // ---------- the 20 collections: size, recipes, words (title, sub, kicker, button, list) ----------
  const W = (t, s, k, cta, l, n) => ({ t, s, k, c: cta, l, n });
  const COLLECTIONS = [
    { cat: 'Social posts', w: 1080, h: 1080, r: ['circle', 'blobs', 'tiles', 'sticker', 'gradient', 'dots', 'diagonal', 'orbit', 'stack'], words: [
      W('Slow mornings\nare a lifestyle', 'Coffee first, plans later. Tag a friend who gets it.', 'Weekend mood'), W('New drop\nthis Friday', 'Limited run. Set a reminder so you don\'t miss it.', 'Coming soon', 'Remind me', ['Small batch', 'Handmade', 'Local', 'Yours']),
      W('5 habits that\nchanged my year', 'Swipe for the little things that made a big difference.', 'Save this post'), W('We\'re hiring!', 'Join a small team doing big things. Link in bio.', 'Careers', 'Apply'),
      W('Thank you\nfor 10K', 'Every like, share and kind word — thank you for being here.', 'Milestone'), W('Ask me\nanything', 'Drop your questions below. I\'ll answer them live on Sunday.', 'Q&A'),
      W('Meal prep\nmade easy', 'Three bowls, one hour, five days of lunches sorted.', 'Kitchen tips'), W('Plant care\n101', 'Light, water, patience. Your leafy friends will thank you.', 'Green thumb'),
      W('Find your\nquiet place', 'A gentle reminder to step outside today.', 'Daily note') ] },
    { cat: 'Stories', w: 1080, h: 1920, r: ['wave', 'arch', 'photohalf', 'topbar', 'confetti', 'horizon', 'polaroid', 'pills', 'band'], words: [
      W('Swipe up for\nthe recipe', 'Ten minutes, five ingredients, zero fuss.', 'Tonight\'s dinner'), W('Weekend\nflash sale', 'Everything 30% off until Sunday midnight.', 'Don\'t miss it'),
      W('Behind the\nscenes', 'A peek at how the magic actually happens.', 'Studio diary'), W('This or that?', 'Vote in the poll and I\'ll post the winner tomorrow.', 'Your pick'),
      W('Countdown\nis on', 'Three days to go. Are you ready?', 'Launch week'), W('Morning\nroutine', 'Stretch, sunlight, slow breakfast.', 'Day in the life', 'Watch', ['6:30 wake', '7:00 walk', '7:30 coffee']),
      W('Travel diary:\nthe coast', 'Salt air, long walks and the best chips of my life.', 'Postcard'), W('New post\nis live', 'Tap the link to read the whole story.', 'On the blog'),
      W('Weekly goals', 'Small steps add up. Here\'s what I\'m working on.', 'Check in', 'Share yours', ['Read 3 chapters', 'Walk every day', 'Call grandma']) ] },
    { cat: 'Posters', w: 794, h: 1123, r: ['band', 'huge', 'sunburst', 'stripes', 'frame', 'diagonal', 'ribbon', 'horizon', 'gradient'], words: [
      W('Summer\nmarket', 'Makers, music and food trucks every Saturday in June.', 'Town square'), W('Open mic\nnight', 'Bring a song, a poem or just your applause.', 'Thursdays 7 PM'),
      W('Community\nclean-up', 'Gloves and snacks provided. Bring a friend.', 'Join us'), W('Film club', 'Classic movies under the stars. Free popcorn.', 'Every second Friday'),
      W('Art show', 'Twelve local artists, one weekend, all welcome.', 'Gallery 14'), W('Book swap', 'Leave one, take one. Coffee is on us.', 'Library hall'),
      W('Yoga in\nthe park', 'All levels welcome. Bring a mat and some water.', 'Sunday mornings'), W('Lost cat', 'Grey and white, answers to Biscuit. Please call 555 0199.', 'Have you seen me?'),
      W('Jazz\nevening', 'Live trio, candlelight and small plates.', 'The Blue Room') ] },
    { cat: 'Flyers', w: 480, h: 672, r: ['topbar', 'split', 'pills', 'badge', 'ticket', 'corners', 'wave', 'dots', 'stack'], words: [
      W('Dog walking', 'Reliable, friendly and insured. Your pup is in good hands.', 'Local service', 'Call 555 0144', ['30 or 60 min walks', 'Puppy visits', 'Weekend care']),
      W('Math tutoring', 'Patient one-to-one help for ages 8 to 16.', 'After school', 'Book a trial', ['Homework help', 'Exam prep', 'Confidence']),
      W('Garage sale', 'Furniture, books, toys and more. Everything must go!', 'Saturday 8 AM'), W('Bake sale', 'Cakes, cookies and pies. All money goes to the school trip.', 'Friday lunch'),
      W('Fitness\nbootcamp', 'Six weeks to feel stronger. Outdoor classes, all levels.', 'Starts Monday', 'Sign up', ['Mon', 'Wed', 'Fri']),
      W('House\ncleaning', 'Sparkling homes, flexible times, honest prices.', 'Free quote', 'Get a quote'), W('Piano lessons', 'Learn the songs you love. Kids and adults welcome.', 'All ages'),
      W('Grand\nopening', 'Free samples, music and a surprise for the first 50 guests.', 'You\'re invited'), W('Lost & found\npets', 'Report a missing pet or one you\'ve found nearby.', 'Neighbourhood help') ] },
    { cat: 'Invitations', w: 1080, h: 1350, r: ['frame', 'confetti', 'corners', 'arch', 'ribbon', 'circle', 'polaroid', 'horizon', 'blobs'], words: [
      W('Leo turns 7!', 'Saturday 12 July · 2 PM · Bring your swimsuit!', 'Party time'), W('Baby shower', 'Celebrating Mia & Sam · Sunday 3 August · 11 AM', 'Little one on the way'),
      W('Housewarming', 'New keys, new home, old friends. 14 Elm Road, 7 PM.', 'Come on over'), W('Graduation\ndinner', 'Join us to celebrate Ava · Friday 20 June · 6 PM', 'Class of 2026'),
      W('Garden party', 'Lemonade, lawn games and long tables. Saturday afternoon.', 'Summer gathering'), W('Retirement\nlunch', 'Forty years of hard work deserves a feast.', 'Cheers to Pat'),
      W('Engagement\nparty', 'Help us toast to Nora & James. Drinks from 7.', 'She said yes'), W('Movie night', 'Popcorn, pyjamas and a double feature in the den.', 'Sleepover'),
      W('Holiday\nget-together', 'Cocoa, carols and cookies. Saturday 20 December.', 'Season\'s greetings') ] },
    { cat: 'Presentations', w: 1920, h: 1080, r: ['slide', 'slide', 'slide', 'slide', 'slide', 'slide', 'slide', 'slide', 'slide'], words: [
      W('Quarterly review', 'Highlights, numbers and what we learned.', 'Team update', null, ['Revenue up 18%', 'Two new markets', 'Churn halved'], '01'),
      W('Project kickoff', 'Goals, roles and the plan for the next six weeks.', 'Welcome', null, ['Why we\'re doing this', 'Who does what', 'How we\'ll know it worked'], '02'),
      W('Our story', 'From a kitchen table to a team of twenty.', 'About us', null, null, '03'), W('The problem', 'What our customers keep telling us.', 'Context', null, ['It takes too long', 'It costs too much', 'Nobody explains it'], '04'),
      W('Our solution', 'Simple, fast and built for real people.', 'Product', null, ['Set up in minutes', 'Fair monthly price', 'Help when you need it'], '05'),
      W('Roadmap', 'Where we\'re heading this year.', 'Next steps', null, ['Spring: beta', 'Summer: launch', 'Autumn: grow'], '06'),
      W('Thank you', 'Questions? Let\'s talk.', 'The end', null, null, '07'), W('Lesson plan', 'Today\'s topic: how plants make food from light.', 'Science class', null, ['Watch', 'Discuss', 'Try it'], '08'),
      W('Workshop', 'Hands-on session — bring a laptop and curiosity.', 'Session 1', null, ['Warm-up', 'Build', 'Share'], '09') ] },
    { cat: 'Business cards', w: 336, h: 192, r: ['card', 'card', 'card', 'card', 'card', 'card', 'card', 'card', 'card'], words: [
      W('Jordan Reyes', '', 'Interior designer'), W('Sam Okafor', '', 'Wedding photographer'), W('Riley Chen', '', 'Software developer'), W('Morgan Blake', '', 'Florist'),
      W('Alex Novak', '', 'Personal trainer'), W('Taylor Brooks', '', 'Real estate agent'), W('Casey Lin', '', 'Graphic artist'), W('Jamie Ortiz', '', 'Baker & owner'), W('Avery Shah', '', 'Consultant') ] },
    { cat: 'Résumés', w: 816, h: 1056, r: ['resume'], words: [
      W('Jordan Reyes', 'Designer who turns messy problems into calm, clear experiences. Happiest when sketching with a team.', 'Product designer', null, ['Research', 'Prototyping', 'Visual design', 'Workshops']),
      W('Sam Okafor', 'Organised, warm and quick on my feet — I keep busy kitchens running smoothly.', 'Restaurant manager', null, ['Scheduling', 'Stock control', 'Training', 'Food safety']),
      W('Riley Chen', 'I build reliable software and explain it in plain words.', 'Software engineer', null, ['JavaScript', 'Testing', 'APIs', 'Mentoring']),
      W('Morgan Blake', 'Caring nurse with eight years on busy wards and a steady hand in a crisis.', 'Registered nurse', null, ['Patient care', 'Triage', 'Records', 'Teamwork']),
      W('Alex Novak', 'Teacher who makes maths feel like a puzzle, not a test.', 'Secondary teacher', null, ['Lesson planning', 'Assessment', 'Coaching', 'Clubs']),
      W('Taylor Brooks', 'Numbers person with a people side: clear reports, calm deadlines.', 'Accountant', null, ['Bookkeeping', 'Tax', 'Payroll', 'Audits']),
      W('Casey Lin', 'Storyteller with a camera. Short films, ads and documentaries.', 'Video editor', null, ['Editing', 'Colour', 'Sound', 'Motion']),
      W('Jamie Ortiz', 'Friendly, fast learner looking for my first job in retail.', 'Student', null, ['Customer service', 'Cash handling', 'Languages', 'Reliability']),
      W('Avery Shah', 'I help small businesses grow with simple, honest marketing.', 'Marketing lead', null, ['Strategy', 'Social media', 'Email', 'Analytics']) ] },
    { cat: 'Menus', w: 794, h: 1123, r: ['menu'], words: [
      W('The Corner Café', 'Open daily 7 AM – 4 PM · Ask about our gluten-free bakes', 'Welcome to'), W('Sunday Brunch', 'Served 10 AM – 2 PM · Bottomless coffee', 'Lazy mornings'),
      W('Harvest Table', 'Seasonal plates from local farms', 'Dinner menu'), W('Little Bites', 'For our smallest guests', 'Kids menu'), W('Garden Bar', 'Cocktails, mocktails & small plates', 'Evening'),
      W('Taco Tuesday', 'Every Tuesday from 5 PM', 'Weekly special'), W('Wedding Dinner', 'Nora & James · 14 September', 'Menu'), W('Bakery Board', 'Baked fresh every morning', 'Today'), W('Tea Room', 'Loose-leaf teas & homemade scones', 'Afternoon tea') ] },
    { cat: 'Certificates', w: 1123, h: 794, r: ['certificate'], words: [
      W('Achievement', 'For outstanding effort and a brilliant attitude all term.', 'Certificate of achievement'), W('Completion', 'For successfully completing the Beginners Coding Course.', 'Certificate of completion'),
      W('Appreciation', 'With heartfelt thanks for your volunteering this year.', 'Certificate of appreciation'), W('Excellence', 'For excellence in creative writing.', 'Award of excellence'),
      W('Employee', 'Employee of the Month — for going above and beyond.', 'Award'), W('Participation', 'For taking part in the Spring Science Fair.', 'Certificate of participation'),
      W('Graduation', 'Has completed all requirements of the programme.', 'Diploma'), W('Gift', 'This voucher entitles the holder to one relaxing spa day.', 'Gift certificate'), W('Training', 'Has completed First Aid at Work training.', 'Certificate of training') ] },
    { cat: 'Quotes', w: 1080, h: 1080, r: ['quote', 'quote', 'quote', 'circle', 'frame', 'gradient', 'quote', 'corners', 'quote'], words: [
      W('Start where you are. Use what you have. Do what you can.', 'Everyday wisdom'), W('Small steps every day add up to big changes.', 'Today\'s reminder'),
      W('Be the reason someone smiles today.', 'Kindness note'), W('Done is better than perfect.', 'Maker\'s motto'), W('Rest is part of the work.', 'Gentle truth'),
      W('Bloom where you are planted.', 'Garden saying'), W('You don\'t have to see the whole staircase, just the first step.', 'Courage'),
      W('Collect moments, not things.', 'Travel thought'), W('Your pace is still progress.', 'Keep going') ] },
    { cat: 'Video thumbnails', w: 1280, h: 720, r: ['thumbnail'], words: [
      W('I tried it\nfor 30 days', '', '', 'NEW'), W('Room\nmakeover', '', '', 'BEFORE/AFTER'), W('5-minute\ndinners', '', '', 'EASY'), W('Honest\nreview', '', '', 'WORTH IT?'),
      W('Beginner\nguide', '', '', 'PART 1'), W('Day in\nmy life', '', '', 'VLOG'), W('Packing\ntips', '', '', 'TRAVEL'), W('Budget\nbreakdown', '', '', '$$$'), W('Garden\ntour', '', '', 'SPRING') ] },
    { cat: 'Web banners', w: 1500, h: 500, r: ['banner'], words: [
      W('Spring collection is here', '', 'New season', 'Shop now'), W('Free delivery this weekend', '', 'Limited time', 'Order today'), W('Learn something new', '', 'Online courses', 'Browse'),
      W('Book your table', '', 'Now open', 'Reserve'), W('Join our newsletter', '', 'Stay in the loop', 'Sign up'), W('Summer camp places open', '', 'Ages 6–12', 'Enrol'),
      W('Handmade with love', '', 'Our story', 'Read more'), W('Big winter sale', '', 'Up to 50% off', 'See deals'), W('Welcome to the studio', '', 'Portfolio', 'View work') ] },
    { cat: 'Greeting cards', w: 1080, h: 1350, r: ['corners', 'confetti', 'circle', 'horizon', 'ribbon', 'blobs', 'frame', 'sunburst', 'gradient'], words: [
      W('Happy\nbirthday!', 'Wishing you cake, laughter and a year full of good surprises.', 'Hooray'), W('Thank you', 'Your kindness meant more than you know.', 'With love'),
      W('Get well soon', 'Sending warm soup vibes and big hugs.', 'Thinking of you'), W('Congratulations!', 'You did it — so proud of you.', 'Cheers'), W('Happy\nanniversary', 'Here\'s to many more years of adventures.', 'Forever'),
      W('Welcome\nbaby!', 'A tiny person with a big future.', 'Hello world'), W('Season\'s\ngreetings', 'Peace, joy and plenty of cocoa.', 'Warm wishes'), W('Good luck!', 'You\'ve got this.', 'New chapter'), W('Miss you', 'Counting down until we meet again.', 'Far away') ] },
    { cat: 'Tickets', w: 1200, h: 480, r: ['ticket'], words: [
      W('Summer Concert', 'Saturday 9 August · Gates 6 PM · Row F, Seat 12', 'Live in the park'), W('Theatre Night', 'The Glass Garden · Friday 8 PM · Stalls', 'Opening week'),
      W('Raffle', 'Draw on 1 December · No. 0427', 'School fair'), W('Film Premiere', 'Screen 2 · Thursday 7:30 PM', 'Red carpet'), W('Gala Dinner', 'The Grand Hall · Black tie', 'Charity evening'),
      W('Workshop Pass', 'Saturday 10 AM – 4 PM · Lunch included', 'Pottery basics'), W('Museum Entry', 'Valid any day this month', 'Day pass'), W('Boarding Pass', 'Gate 14 · Seat 21A · Boarding 9:10', 'Holiday'), W('VIP Pass', 'All areas · All weekend', 'Festival') ] },
    { cat: 'Planners', w: 816, h: 1056, r: ['planner'], words: [
      W('Weekly planner', '', 'Week of ________'), W('Meal plan', '', 'This week\'s menu', null, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend']),
      W('Workout log', '', 'Sweat diary', null, ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Rest day']), W('Study schedule', '', 'Exam season', null, ['Maths', 'English', 'Science', 'History', 'Languages', 'Review']),
      W('Chore chart', '', 'Family jobs', null, ['Kitchen', 'Laundry', 'Bathroom', 'Garden', 'Pets', 'Bins']), W('Trip planner', '', 'Adventure awaits', null, ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Packing', 'Budget']),
      W('Habit tracker', '', 'Month ________', null, ['Water', 'Sleep', 'Move', 'Read', 'Gratitude', 'No phone']), W('Project plan', '', 'Milestones', null, ['Research', 'Design', 'Build', 'Test', 'Launch', 'Review']),
      W('Garden planner', '', 'This season', null, ['Seeds', 'Water', 'Weed', 'Harvest', 'Compost', 'Notes']) ] },
    { cat: 'Newsletters', w: 816, h: 1056, r: ['newsletter'], words: [
      W('Big news from the garden club', 'Our tomatoes won first prize and we have new members joining every week.', 'Green Fingers'), W('School term update', 'Sports day is moving to Friday and the book fair is back in March.', 'Class Notes'),
      W('Studio news', 'We moved into a bigger space with more light and room for workshops.', 'The Studio Letter'), W('Neighbourhood notes', 'The street party is on and the new crossing is finally open.', 'Our Street'),
      W('Family update', 'A new puppy, a big move and a very proud graduate.', 'Home News'), W('Team bulletin', 'Welcome to our three new starters and well done on a record quarter.', 'Inside Track'),
      W('Church community', 'Harvest festival donations, choir practice and the summer fête.', 'Parish Post'), W('Book club picks', 'This month we\'re reading a cosy mystery set by the sea.', 'Turning Pages'), W('Shop news', 'New products, a loyalty card and late opening on Thursdays.', 'Counter Talk') ] },
    { cat: 'Logos', w: 500, h: 500, r: ['logo'], words: [
      W('Willow Studio', '', 'Design & craft'), W('Hearth Bakery', '', 'Since 2026'), W('North Peak', '', 'Outdoor gear'), W('Bloom Florals', '', 'Fresh flowers'), W('Brightside Cafe', '', 'Coffee & cake'),
      W('Tidewater', '', 'Surf school'), W('Copper Kettle', '', 'Tea house'), W('Little Fox', '', 'Kids clothing'), W('Orbit Labs', '', 'Science club') ] },
    { cat: 'Sales & prices', w: 1080, h: 1080, r: ['badge', 'sticker', 'band', 'bignum', 'stripes', 'split', 'sunburst', 'pills', 'diagonal'], words: [
      W('50% OFF', 'Everything in store this weekend only.', 'Flash sale', 'SALE'), W('Buy one\nget one', 'On all candles, all week.', 'Treat yourself', 'BOGO'),
      W('Price list', 'Haircut 25 · Colour 60 · Blow-dry 20', 'Salon', 'BOOK', ['Cut & style', 'Colour', 'Treatments']), W('New arrivals', 'Fresh styles just landed.', 'Shop the drop', 'NEW'),
      W('Free gift', 'With every order over 40.', 'This week', 'FREE', null, '1'), W('Last chance', 'Sale ends tonight at midnight.', 'Final hours', 'HURRY'),
      W('Happy hour', 'Half-price drinks 5 – 7 PM.', 'Every weekday', '5–7'), W('Packages', 'Pick the plan that suits you.', 'Pricing', 'SAVE', ['Basic · 19', 'Plus · 39', 'Pro · 79']), W('Clearance', 'Up to 70% off end-of-line stock.', 'Everything must go', '70%') ] },
    { cat: 'Wedding', w: 1080, h: 1350, r: ['frame', 'arch', 'corners', 'circle', 'polaroid', 'horizon', 'ribbon', 'frame', 'arch'], words: [
      W('Nora & James', 'Saturday 14 September 2026 · The Old Barn · 3 PM', 'Together with their families'), W('Save the date', 'Mia & Leo · 6 June 2026 · Lake House', 'We\'re getting married'),
      W('Welcome', 'To the wedding of Ava & Sam. Please find your seat.', 'Hello & thank you'), W('Order of the day', 'Ceremony 2 PM · Drinks 3 PM · Dinner 5 PM · Dancing 8 PM', 'Timeline'),
      W('Table 7', 'Rosewood', 'Your seat'), W('Thank you', 'For celebrating with us — it meant the world.', 'With love'), W('Bridal shower', 'Brunch for Nora · Sunday 10 AM', 'Showering the bride'),
      W('Rehearsal dinner', 'Friday 13 September · 7 PM', 'The night before'), W('Just married', 'Mr & Mrs Hale', 'Hello forever') ] },
  ];

  // ---------- build the catalogue ----------
  const out = [];
  COLLECTIONS.forEach((col, ci) => {
    col.words.forEach((words, i) => {
      const recipe = col.r[i % col.r.length];
      const P = PAL[(ci * 7 + i * 5) % PAL.length];
      const F = FONTS[(ci * 5 + i * 7) % FONTS.length];
      const bgKind = (ci + i) % 5;
      const bg = P.bg === '#ffffff' || bgKind !== 4 ? P.bg : lin(160, P.bg, P.soft);
      const name = (words.t || words.k || col.cat).replace(/\n/g, ' ');
      out.push({
        id: `epic-${ci}-${i}`, name: name.length > 26 ? name.slice(0, 25) + '…' : name, cat: col.cat, w: col.w, h: col.h, bg,
        items: () => {
          const ctx = { w: col.w, h: col.h, b: Math.min(col.w, col.h), P, F, C: words, i, r: rng(1000 + ci * 37 + i * 11) };
          const items = R[recipe](ctx);
          for (const n of items) if (n.kind === 'text') CC.R.fitText(n);
          return items;
        },
      });
    });
  });
  CC.TEMPLATES.push(...out);
  CC.TEMPLATE_CATS = ['All', ...new Set(CC.TEMPLATES.map((t) => t.cat))];
  CC.EPIC_PALETTES = PAL;
})();
