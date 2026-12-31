'use strict';
// EPIC graphics: original decorations built from editable shapes, lines and drawn paths —
// dividers, badges, labels, frames, doodles, bursts, speech bubbles, nature, arrows,
// celebration pieces and patterns — plus extra line icons. Colours come from the design's
// palette so they fit whatever is on the page, and every piece can be recoloured.

(() => {
  const S = (o) => CC.make.shape(o), T = (o) => CC.make.text(o), L = (o) => CC.make.line(o), PA = (o) => CC.make.path(o);
  const A = CC.withAlpha;
  const TAU = Math.PI * 2;
  // points around a curve, normalised to a 0–1 box
  const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const ring = (n, rf, rot = -Math.PI / 2) => Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * TAU, r = rf(i); return [0.5 + 0.5 * r * Math.cos(a), 0.5 + 0.5 * r * Math.sin(a)]; });
  const stroke = (o) => PA(Object.assign({ closed: false, smooth: true, fill: null, strokeW: 6 }, o));
  const filled = (o) => PA(Object.assign({ closed: true, smooth: true, stroke: null, strokeW: 0 }, o));
  const lbl = (text, o) => { const t = T(Object.assign({ text, weight: 800, wrap: false, align: 'center', font: 'Avenir Next' }, o)); CC.R.fitText(t); return t; };
  const center = (t, cx, cy) => { t.x = cx - t.w / 2; t.y = cy - t.h / 2; return t; };

  // each: [name, group, make(u, p)] — u is the base size, p the palette {ink, a, b, c, light}
  const G = [];
  const add = (group, name, make) => G.push({ group, name, make });

  // ---------- dividers ----------
  add('Dividers', 'Diamond rule', (u, p) => [L({ x: 0, y: u * 0.05 - 3, w: u * 0.42, h: 6, stroke: p.ink, strokeW: u * 0.006 }), S({ shape: 'diamond', x: u * 0.46, y: 0, w: u * 0.08, h: u * 0.1, fill: p.a }), L({ x: u * 0.58, y: u * 0.05 - 3, w: u * 0.42, h: 6, stroke: p.ink, strokeW: u * 0.006 })]);
  add('Dividers', 'Dotted trail', (u, p) => Array.from({ length: 11 }, (_, i) => S({ shape: 'ellipse', x: i * u * 0.09, y: 0, w: u * (i % 5 === 0 ? 0.04 : 0.022), h: u * (i % 5 === 0 ? 0.04 : 0.022), fill: i % 5 === 0 ? p.a : p.ink })));
  add('Dividers', 'Wave line', (u, p) => [stroke({ w: u, h: u * 0.08, pts: curve(32, (t) => [t, 0.5 + 0.45 * Math.sin(t * TAU * 3)]), stroke: p.a, strokeW: u * 0.012 })]);
  add('Dividers', 'Double rule', (u, p) => [L({ x: 0, y: 0, w: u, h: 6, stroke: p.ink, strokeW: u * 0.008 }), L({ x: 0, y: u * 0.025, w: u, h: 6, stroke: p.ink, strokeW: u * 0.003 })]);
  add('Dividers', 'Flourish', (u, p) => [stroke({ w: u, h: u * 0.16, pts: [[0, 0.5], [0.2, 0.2], [0.35, 0.8], [0.5, 0.5], [0.65, 0.2], [0.8, 0.8], [1, 0.5]], stroke: p.ink, strokeW: u * 0.007 }), S({ shape: 'ellipse', x: u * 0.48, y: u * 0.06, w: u * 0.04, h: u * 0.04, fill: p.a })]);
  add('Dividers', 'Leafy vine', (u, p) => { const out = [stroke({ w: u, h: u * 0.06, pts: curve(20, (t) => [t, 0.5 + 0.3 * Math.sin(t * TAU)]), stroke: p.b, strokeW: u * 0.006 })]; for (let i = 1; i < 6; i++) out.push(filled({ x: (u * i) / 6 - u * 0.03, y: i % 2 ? -u * 0.03 : u * 0.03, w: u * 0.06, h: u * 0.05, pts: [[0, 1], [0.5, 0], [1, 1], [0.5, 0.75]], fill: p.b, rot: i % 2 ? -30 : 30 })); return out; });
  add('Dividers', 'Stars row', (u, p) => Array.from({ length: 5 }, (_, i) => S({ shape: i === 2 ? 'star' : 'sparkle', x: i * u * 0.22, y: i === 2 ? 0 : u * 0.02, w: u * (i === 2 ? 0.12 : 0.07), h: u * (i === 2 ? 0.12 : 0.07), fill: i === 2 ? p.a : p.b })));
  add('Dividers', 'Zigzag', (u, p) => [stroke({ w: u, h: u * 0.06, pts: curve(14, (t) => [t, Math.round(t * 14) % 2 ? 0 : 1]), smooth: false, stroke: p.ink, strokeW: u * 0.008 })]);

  // ---------- badges & labels ----------
  const seal = (word, sub) => (u, p) => [S({ shape: 'star8', x: 0, y: 0, w: u * 0.5, h: u * 0.5, fill: p.a, rot: 10 }), S({ shape: 'ellipse', x: u * 0.07, y: u * 0.07, w: u * 0.36, h: u * 0.36, fill: null, stroke: p.light, strokeW: u * 0.006, dash: true }), center(lbl(word, { size: u * 0.09, color: p.light }), u * 0.25, u * 0.23), center(lbl(sub, { size: u * 0.035, color: p.light, weight: 600 }), u * 0.25, u * 0.31)];
  add('Badges & labels', 'Sale seal', seal('SALE', 'this week'));
  add('Badges & labels', 'New seal', seal('NEW', 'just in'));
  add('Badges & labels', 'Best seller', seal('BEST', 'seller'));
  add('Badges & labels', 'Free shipping', seal('FREE', 'shipping'));
  const tagPill = (word) => (u, p) => { const t = lbl(word, { size: u * 0.06, color: p.light }); const w = t.w + u * 0.1, h = t.h + u * 0.05; return [S({ shape: 'rounded', x: 0, y: 0, w, h, radius: h / 2, fill: p.ink }), center(t, w / 2, h / 2)]; };
  ['HOT', 'LIMITED', '50% OFF', 'SOLD OUT', 'COMING SOON', 'ONLINE ONLY'].forEach((w) => add('Badges & labels', w[0] + w.slice(1).toLowerCase() + ' pill', tagPill(w)));
  add('Badges & labels', 'Price tag', (u, p) => [S({ shape: 'tag', x: 0, y: 0, w: u * 0.42, h: u * 0.2, fill: p.a }), S({ shape: 'ellipse', x: u * 0.33, y: u * 0.085, w: u * 0.03, h: u * 0.03, fill: p.light }), center(lbl('$29', { size: u * 0.09, color: p.light }), u * 0.15, u * 0.1)]);
  add('Badges & labels', 'Corner ribbon', (u, p) => [filled({ x: 0, y: 0, w: u * 0.4, h: u * 0.4, pts: [[0, 0], [0.45, 0], [1, 0.55], [1, 1]], smooth: false, fill: p.a }), Object.assign(center(lbl('NEW', { size: u * 0.05, color: p.light }), u * 0.24, u * 0.15), { rot: 45 })]);
  add('Badges & labels', 'Award rosette', (u, p) => [filled({ x: u * 0.1, y: u * 0.26, w: u * 0.12, h: u * 0.22, pts: [[0, 0], [1, 0], [1, 1], [0.5, 0.8], [0, 1]], smooth: false, fill: p.b }), filled({ x: u * 0.24, y: u * 0.26, w: u * 0.12, h: u * 0.22, pts: [[0, 0], [1, 0], [1, 1], [0.5, 0.8], [0, 1]], smooth: false, fill: p.b }), filled({ x: 0, y: 0, w: u * 0.46, h: u * 0.46, pts: ring(24, (i) => (i % 2 ? 0.86 : 1)), fill: p.a }), S({ shape: 'ellipse', x: u * 0.08, y: u * 0.08, w: u * 0.3, h: u * 0.3, fill: p.light }), center(lbl('1st', { size: u * 0.08, color: p.ink }), u * 0.23, u * 0.23)]);
  add('Badges & labels', 'Stamp circle', (u, p) => [S({ shape: 'ring', x: 0, y: 0, w: u * 0.44, h: u * 0.44, fill: p.ink }), Object.assign(lbl('QUALITY · HANDMADE · ', { size: u * 0.032, color: p.ink, ls: 10, art: { type: 'none', curve: 300 } }), { x: u * 0.04, y: u * 0.02 }), center(lbl('★', { size: u * 0.12, color: p.a }), u * 0.22, u * 0.22)]);

  // ---------- frames ----------
  add('Frames', 'Corner brackets', (u, p) => { const s = u * 0.12, w = u * 0.8, h = u * 0.55, k = u * 0.008; const br = (x, y, pts) => stroke({ x, y, w: s, h: s, pts, smooth: false, stroke: p.ink, strokeW: k });
    return [br(0, 0, [[0, 1], [0, 0], [1, 0]]), br(w - s, 0, [[0, 0], [1, 0], [1, 1]]), br(0, h - s, [[0, 0], [0, 1], [1, 1]]), br(w - s, h - s, [[1, 0], [1, 1], [0, 1]])]; });
  add('Frames', 'Scalloped circle', (u, p) => [filled({ x: 0, y: 0, w: u * 0.6, h: u * 0.6, pts: ring(48, (i) => (i % 2 ? 0.94 : 1)), fill: p.a }), S({ shape: 'ellipse', x: u * 0.05, y: u * 0.05, w: u * 0.5, h: u * 0.5, fill: p.light })]);
  add('Frames', 'Double border', (u, p) => [S({ shape: 'rect', x: 0, y: 0, w: u * 0.8, h: u * 0.55, fill: null, stroke: p.ink, strokeW: u * 0.008 }), S({ shape: 'rect', x: u * 0.025, y: u * 0.025, w: u * 0.75, h: u * 0.5, fill: null, stroke: p.ink, strokeW: u * 0.003 })]);
  add('Frames', 'Instant-photo frame', (u, p) => [S({ shape: 'rect', x: 0, y: 0, w: u * 0.5, h: u * 0.6, fill: '#ffffff', shadow: { x: 0, y: 8, blur: 20, color: 'rgba(0,0,0,0.2)' }, rot: -4 }), Object.assign(CC.make.image({ x: u * 0.035, y: u * 0.035, w: u * 0.43, h: u * 0.43, name: 'Photo' }), { rot: -4 })]);
  add('Frames', 'Arch window', (u, p) => [S({ shape: 'arch', x: u * 0.03, y: u * 0.03, w: u * 0.42, h: u * 0.6, fill: p.b }), CC.make.image({ mask: 'arch', x: 0, y: 0, w: u * 0.42, h: u * 0.6, name: 'Photo' })]);
  add('Frames', 'Circle photo + ring', (u, p) => [S({ shape: 'ring', x: 0, y: 0, w: u * 0.52, h: u * 0.52, fill: p.a }), CC.make.image({ mask: 'ellipse', x: u * 0.04, y: u * 0.04, w: u * 0.44, h: u * 0.44, name: 'Photo' })]);
  add('Frames', 'Tape corners', (u, p) => [S({ shape: 'rect', x: 0, y: 0, w: u * 0.7, h: u * 0.5, fill: p.light, stroke: A(p.ink, 0.15), strokeW: 1.5 }), S({ shape: 'rect', x: -u * 0.04, y: -u * 0.01, w: u * 0.16, h: u * 0.05, fill: A(p.b, 0.6), rot: -35 }), S({ shape: 'rect', x: u * 0.58, y: u * 0.45, w: u * 0.16, h: u * 0.05, fill: A(p.b, 0.6), rot: -35 })]);
  add('Frames', 'Ticket outline', (u, p) => [S({ shape: 'rounded', x: 0, y: 0, w: u * 0.8, h: u * 0.32, radius: u * 0.03, fill: null, stroke: p.ink, strokeW: u * 0.006 }), L({ x: u * 0.48, y: u * 0.16 - 3, w: u * 0.3, h: 6, stroke: p.ink, strokeW: u * 0.005, dash: true, rot: 90 })]);

  // ---------- doodles ----------
  const doodle = (name, pts, o = {}) => add('Doodles', name, (u, p) => [stroke(Object.assign({ w: u * (o.w || 0.5), h: u * (o.h || 0.5), pts: typeof pts === 'function' ? pts() : pts, stroke: o.color ? p[o.color] : p.ink, strokeW: u * 0.012 }, o.extra || {}))]);
  doodle('Squiggle', () => curve(40, (t) => [t, 0.5 + 0.4 * Math.sin(t * TAU * 4)]), { h: 0.1 });
  doodle('Spiral', () => curve(80, (t) => { const a = t * TAU * 3, r = 0.05 + 0.45 * t; return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]; }));
  doodle('Underline swoosh', [[0, 0.7], [0.3, 0.4], [0.7, 0.3], [1, 0.5], [0.6, 0.65], [0.2, 0.9]], { h: 0.12, color: 'a' });
  doodle('Loop arrow', () => curve(40, (t) => [t, 0.6 - 0.35 * Math.sin(t * Math.PI) + 0.25 * Math.sin(t * TAU * 1.5)]), { h: 0.25 });
  doodle('Scribble circle', () => curve(60, (t) => { const a = t * TAU * 1.15; return [0.5 + 0.48 * Math.cos(a) * (1 - 0.05 * t), 0.5 + 0.42 * Math.sin(a)]; }), { h: 0.4, color: 'a' });
  doodle('Heart doodle', () => curve(50, (t) => { const a = t * TAU; return [0.5 + 0.48 * Math.pow(Math.sin(a), 3), 0.45 - 0.4 * (0.8125 * Math.cos(a) - 0.3125 * Math.cos(2 * a) - 0.125 * Math.cos(3 * a) - 0.0625 * Math.cos(4 * a))]; }), { color: 'a' });
  doodle('Star doodle', () => { const r = ring(10, (i) => (i % 2 ? 0.42 : 1)); return r.concat([r[0]]); }, { extra: { smooth: false } });
  doodle('Cloud doodle', () => { const r = ring(36, (i) => 0.78 + 0.22 * Math.abs(Math.sin(i * Math.PI / 6))); return r.concat([r[0]]).map(([x, y]) => [x, 0.25 + y * 0.6]); });
  doodle('Zig bolt', [[0.6, 0], [0.25, 0.55], [0.55, 0.5], [0.35, 1]], { w: 0.25, extra: { smooth: false } });
  add('Doodles', 'Sparkle cluster', (u, p) => [S({ shape: 'sparkle', x: 0, y: u * 0.08, w: u * 0.2, h: u * 0.2, fill: p.a }), S({ shape: 'sparkle', x: u * 0.2, y: 0, w: u * 0.1, h: u * 0.1, fill: p.b }), S({ shape: 'sparkle', x: u * 0.22, y: u * 0.22, w: u * 0.07, h: u * 0.07, fill: p.ink })]);
  add('Doodles', 'Motion lines', (u, p) => [0, 1, 2].map((i) => L({ x: i * u * 0.05, y: i * u * 0.06, w: u * (0.35 - i * 0.08), h: 6, stroke: p.ink, strokeW: u * 0.01, round: true })));
  add('Doodles', 'Dashed path', (u, p) => [stroke({ w: u * 0.8, h: u * 0.3, pts: [[0, 0.9], [0.25, 0.1], [0.55, 0.8], [0.8, 0.2], [1, 0.4]], stroke: p.ink, strokeW: u * 0.008, dash: true }), S({ shape: 'heart', x: u * 0.76, y: u * 0.02, w: u * 0.08, h: u * 0.07, fill: p.a })]);

  // ---------- bursts & confetti ----------
  add('Bursts & confetti', 'Sunburst', (u, p) => [filled({ w: u * 0.6, h: u * 0.6, pts: ring(32, (i) => (i % 2 ? 0.55 : 1)), smooth: false, fill: p.a })]);
  add('Bursts & confetti', 'Comic boom', (u, p) => [filled({ w: u * 0.62, h: u * 0.46, pts: ring(18, (i) => [1, 0.62, 0.92, 0.55, 0.98, 0.6][i % 6]), smooth: false, fill: p.b, stroke: p.ink, strokeW: u * 0.008 }), center(lbl('POW!', { size: u * 0.1, color: p.ink, font: 'Impact', weight: 400 }), u * 0.31, u * 0.23)]);
  add('Bursts & confetti', 'Confetti scatter', (u, p) => { let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; return Array.from({ length: 22 }, (_, i) => S({ shape: ['rect', 'ellipse', 'triangle'][i % 3], x: r() * u * 0.7, y: r() * u * 0.5, w: u * 0.03, h: u * (i % 3 === 0 ? 0.012 : 0.03), rot: r() * 360, fill: [p.a, p.b, p.c, p.ink][i % 4] })); });
  add('Bursts & confetti', 'Firework', (u, p) => { const out = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; out.push(L({ x: u * 0.25 + Math.cos(a) * u * 0.14 - u * 0.06, y: u * 0.25 + Math.sin(a) * u * 0.14 - 3, w: u * 0.12, h: 6, stroke: i % 2 ? p.a : p.b, strokeW: u * 0.01, round: true, rot: (a * 180) / Math.PI })); } out.push(S({ shape: 'ellipse', x: u * 0.23, y: u * 0.23, w: u * 0.04, h: u * 0.04, fill: p.c })); return out; });
  add('Bursts & confetti', 'Ray fan', (u, p) => Array.from({ length: 7 }, (_, i) => L({ x: u * 0.25 - u * 0.12, y: u * 0.3, w: u * 0.24, h: 6, stroke: p.a, strokeW: u * 0.012, round: true, rot: -90 + (i - 3) * 22 })));
  add('Bursts & confetti', 'Streamers', (u, p) => [p.a, p.b, p.c].map((col, i) => stroke({ x: i * u * 0.12, y: 0, w: u * 0.1, h: u * 0.5, pts: curve(20, (t) => [0.5 + 0.45 * Math.sin(t * TAU * 2 + i), t]), stroke: col, strokeW: u * 0.014 })));

  // ---------- speech bubbles ----------
  const bubble = (name, shape, o = {}) => add('Speech bubbles', name, (u, p) => [S(Object.assign({ shape, x: 0, y: 0, w: u * 0.6, h: u * 0.42, fill: p.light, stroke: p.ink, strokeW: u * 0.008 }, o)), center(lbl(o.say || 'Hello!', { size: u * 0.07, color: p.ink }), u * 0.3, u * 0.17)]);
  bubble('Chat bubble', 'bubble');
  bubble('Cloud thought', 'cloud', { say: 'Hmm…' });
  add('Speech bubbles', 'Thought trail', (u, p) => [S({ shape: 'cloud', x: u * 0.1, y: 0, w: u * 0.5, h: u * 0.32, fill: p.light, stroke: p.ink, strokeW: u * 0.007 }), S({ shape: 'ellipse', x: u * 0.08, y: u * 0.34, w: u * 0.06, h: u * 0.05, fill: p.light, stroke: p.ink, strokeW: u * 0.006 }), S({ shape: 'ellipse', x: u * 0.03, y: u * 0.42, w: u * 0.035, h: u * 0.03, fill: p.light, stroke: p.ink, strokeW: u * 0.005 })]);
  add('Speech bubbles', 'Shout box', (u, p) => [filled({ w: u * 0.6, h: u * 0.42, pts: ring(16, (i) => (i % 2 ? 0.8 : 1)), smooth: false, fill: p.b, stroke: p.ink, strokeW: u * 0.008 }), center(lbl('WOW', { size: u * 0.09, color: p.ink, font: 'Impact', weight: 400 }), u * 0.3, u * 0.21)]);
  add('Speech bubbles', 'Text message', (u, p) => [S({ shape: 'rounded', x: 0, y: 0, w: u * 0.6, h: u * 0.16, radius: u * 0.08, fill: p.a }), filled({ x: u * 0.48, y: u * 0.12, w: u * 0.08, h: u * 0.07, pts: [[0, 0], [1, 1], [0.6, 0]], smooth: false, fill: p.a }), center(lbl('On my way!', { size: u * 0.05, color: p.light, weight: 600 }), u * 0.3, u * 0.08)]);

  // ---------- nature ----------
  add('Nature', 'Leaf', (u, p) => [filled({ w: u * 0.24, h: u * 0.44, pts: [[0.5, 0], [0.95, 0.45], [0.5, 1], [0.05, 0.45]], fill: p.b }), L({ x: u * 0.12 - u * 0.2, y: u * 0.22 - 3, w: u * 0.4, h: 6, stroke: p.light, strokeW: u * 0.006, rot: 90 })]);
  add('Nature', 'Flower', (u, p) => { const out = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; out.push(S({ shape: 'ellipse', x: u * 0.2 + Math.cos(a) * u * 0.1 - u * 0.08, y: u * 0.2 + Math.sin(a) * u * 0.1 - u * 0.08, w: u * 0.16, h: u * 0.16, fill: p.a })); } out.push(S({ shape: 'ellipse', x: u * 0.15, y: u * 0.15, w: u * 0.1, h: u * 0.1, fill: p.c })); return out; });
  add('Nature', 'Sun', (u, p) => [filled({ w: u * 0.44, h: u * 0.44, pts: ring(24, (i) => (i % 2 ? 0.72 : 1)), smooth: false, fill: p.c }), S({ shape: 'ellipse', x: u * 0.08, y: u * 0.08, w: u * 0.28, h: u * 0.28, fill: p.a })]);
  add('Nature', 'Moon & stars', (u, p) => [S({ shape: 'moon', x: 0, y: u * 0.05, w: u * 0.3, h: u * 0.3, fill: p.c }), S({ shape: 'sparkle', x: u * 0.32, y: 0, w: u * 0.08, h: u * 0.08, fill: p.c }), S({ shape: 'sparkle', x: u * 0.36, y: u * 0.22, w: u * 0.05, h: u * 0.05, fill: p.c })]);
  add('Nature', 'Mountains', (u, p) => [filled({ w: u * 0.7, h: u * 0.35, pts: [[0, 1], [0.3, 0.1], [0.5, 0.55], [0.68, 0.25], [1, 1]], smooth: false, fill: p.b }), filled({ x: u * 0.17, y: u * 0.035, w: u * 0.08, h: u * 0.06, pts: [[0, 1], [0.5, 0], [1, 1], [0.7, 0.8], [0.5, 1], [0.3, 0.8]], smooth: false, fill: p.light })]);
  add('Nature', 'Ocean waves', (u, p) => [0, 1, 2].map((i) => stroke({ x: 0, y: i * u * 0.06, w: u * 0.7, h: u * 0.06, pts: curve(30, (t) => [t, 0.5 + 0.45 * Math.sin(t * TAU * 3 + i)]), stroke: [p.a, p.b, p.c][i], strokeW: u * 0.012 })));
  add('Nature', 'Tree', (u, p) => [S({ shape: 'rect', x: u * 0.13, y: u * 0.3, w: u * 0.04, h: u * 0.15, fill: p.ink }), filled({ w: u * 0.3, h: u * 0.36, pts: ring(20, (i) => 0.85 + 0.15 * Math.sin(i * 2.1)), fill: p.b })]);
  add('Nature', 'Raindrops', (u, p) => [[0, 0], [0.14, 0.1], [0.28, 0.02], [0.08, 0.24], [0.22, 0.28]].map(([x, y]) => S({ shape: 'drop', x: x * u, y: y * u, w: u * 0.07, h: u * 0.1, fill: p.a })));
  add('Nature', 'Snowflake', (u, p) => { const out = []; for (let i = 0; i < 3; i++) out.push(L({ x: 0, y: u * 0.2 - 3, w: u * 0.4, h: 6, stroke: p.a, strokeW: u * 0.012, rot: i * 60, round: true, start: 'dot', end: 'dot' })); return out; });
  add('Nature', 'Cactus', (u, p) => [S({ shape: 'rounded', x: u * 0.11, y: 0, w: u * 0.1, h: u * 0.4, radius: u * 0.05, fill: p.b }), S({ shape: 'rounded', x: 0, y: u * 0.12, w: u * 0.08, h: u * 0.16, radius: u * 0.04, fill: p.b }), S({ shape: 'rounded', x: u * 0.24, y: u * 0.08, w: u * 0.08, h: u * 0.14, radius: u * 0.04, fill: p.b }), S({ shape: 'trapezoid', x: u * 0.06, y: u * 0.38, w: u * 0.2, h: u * 0.1, fill: p.a, rot: 180 })]);

  // ---------- arrows ----------
  add('Arrows', 'Curved arrow', (u, p) => [stroke({ w: u * 0.5, h: u * 0.3, pts: curve(20, (t) => [t, 0.9 - Math.sin(t * Math.PI) * 0.8]), stroke: p.ink, strokeW: u * 0.012 }), filled({ x: u * 0.43, y: u * 0.22, w: u * 0.1, h: u * 0.1, pts: [[0, 0], [1, 0.6], [0.2, 1]], smooth: false, fill: p.ink })]);
  add('Arrows', 'Bold arrow', (u, p) => [S({ shape: 'arrow', w: u * 0.5, h: u * 0.3, fill: p.a })]);
  add('Arrows', 'Chevrons', (u, p) => [0, 1, 2].map((i) => S({ shape: 'chevron', x: i * u * 0.12, y: 0, w: u * 0.14, h: u * 0.2, fill: A(p.a, 0.4 + i * 0.3) })));
  add('Arrows', 'Hand-drawn arrow', (u, p) => [stroke({ w: u * 0.5, h: u * 0.1, pts: [[0, 0.6], [0.3, 0.45], [0.6, 0.55], [1, 0.5]], stroke: p.ink, strokeW: u * 0.01 }), stroke({ x: u * 0.42, y: -u * 0.02, w: u * 0.08, h: u * 0.14, pts: [[0, 0], [1, 0.5], [0, 1]], smooth: false, stroke: p.ink, strokeW: u * 0.01 })]);
  add('Arrows', 'Circular arrows', (u, p) => [stroke({ w: u * 0.36, h: u * 0.36, pts: curve(30, (t) => { const a = -Math.PI / 2 + t * TAU * 0.82; return [0.5 + 0.45 * Math.cos(a), 0.5 + 0.45 * Math.sin(a)]; }), stroke: p.a, strokeW: u * 0.014 }), filled({ x: u * 0.08, y: u * 0.01, w: u * 0.08, h: u * 0.08, pts: [[0, 0], [1, 0.5], [0, 1]], smooth: false, fill: p.a })]);
  add('Arrows', 'Up trend', (u, p) => [stroke({ w: u * 0.5, h: u * 0.3, pts: [[0, 1], [0.3, 0.6], [0.5, 0.75], [1, 0]], smooth: false, stroke: p.b, strokeW: u * 0.014 }), filled({ x: u * 0.43, y: -u * 0.02, w: u * 0.09, h: u * 0.09, pts: [[0, 0], [1, 0], [1, 1]], smooth: false, fill: p.b })]);

  // ---------- celebration ----------
  add('Celebration', 'Balloons', (u, p) => [p.a, p.b, p.c].flatMap((col, i) => [stroke({ x: u * (0.08 + i * 0.12), y: u * 0.2, w: u * 0.04, h: u * 0.25, pts: curve(10, (t) => [0.5 + 0.4 * Math.sin(t * TAU), t]), stroke: p.ink, strokeW: u * 0.003 }), S({ shape: 'drop', x: u * (0.03 + i * 0.12), y: i === 1 ? -u * 0.03 : 0, w: u * 0.13, h: u * 0.18, fill: col, rot: 180 })]));
  add('Celebration', 'Bunting', (u, p) => { const out = [stroke({ w: u * 0.8, h: u * 0.08, pts: curve(12, (t) => [t, Math.sin(t * Math.PI) * 0.9]), stroke: p.ink, strokeW: u * 0.004 })]; for (let i = 0; i < 7; i++) { const t = (i + 0.5) / 7; out.push(filled({ x: t * u * 0.8 - u * 0.04, y: Math.sin(t * Math.PI) * u * 0.072, w: u * 0.08, h: u * 0.1, pts: [[0, 0], [1, 0], [0.5, 1]], smooth: false, fill: [p.a, p.b, p.c][i % 3] })); } return out; });
  add('Celebration', 'Party hat', (u, p) => [filled({ w: u * 0.24, h: u * 0.34, pts: [[0.5, 0], [1, 1], [0, 1]], smooth: false, fill: p.a }), S({ shape: 'ellipse', x: u * 0.09, y: -u * 0.04, w: u * 0.06, h: u * 0.06, fill: p.c }), stroke({ x: u * 0.04, y: u * 0.12, w: u * 0.16, h: u * 0.18, pts: [[0.3, 0], [0.7, 0.5], [0.2, 1]], stroke: p.light, strokeW: u * 0.008 })]);
  add('Celebration', 'Gift box', (u, p) => [S({ shape: 'rect', x: 0, y: u * 0.1, w: u * 0.32, h: u * 0.24, fill: p.a }), S({ shape: 'rect', x: -u * 0.02, y: u * 0.06, w: u * 0.36, h: u * 0.07, fill: p.a }), S({ shape: 'rect', x: u * 0.14, y: u * 0.06, w: u * 0.04, h: u * 0.28, fill: p.c }), S({ shape: 'heart', x: u * 0.06, y: -u * 0.02, w: u * 0.2, h: u * 0.1, fill: p.c })]);
  add('Celebration', 'Cake', (u, p) => [S({ shape: 'rounded', x: 0, y: u * 0.16, w: u * 0.36, h: u * 0.18, radius: u * 0.02, fill: p.a }), stroke({ x: 0, y: u * 0.16, w: u * 0.36, h: u * 0.05, pts: curve(16, (t) => [t, 0.5 + 0.5 * Math.sin(t * TAU * 3)]), stroke: p.light, strokeW: u * 0.012 }), ...[0.08, 0.17, 0.26].map((x) => S({ shape: 'rect', x: x * u, y: u * 0.06, w: u * 0.025, h: u * 0.1, fill: p.b })), ...[0.08, 0.17, 0.26].map((x) => S({ shape: 'drop', x: x * u - u * 0.005, y: u * 0.015, w: u * 0.035, h: u * 0.05, fill: p.c }))]);
  add('Celebration', 'Hearts trio', (u, p) => [S({ shape: 'heart', x: 0, y: u * 0.06, w: u * 0.16, h: u * 0.14, fill: p.a, rot: -12 }), S({ shape: 'heart', x: u * 0.14, y: 0, w: u * 0.2, h: u * 0.18, fill: p.b }), S({ shape: 'heart', x: u * 0.32, y: u * 0.08, w: u * 0.12, h: u * 0.1, fill: p.c, rot: 14 })]);
  add('Celebration', 'Trophy', (u, p) => [filled({ x: u * 0.05, y: 0, w: u * 0.24, h: u * 0.2, pts: [[0, 0], [1, 0], [0.8, 0.85], [0.5, 1], [0.2, 0.85]], fill: p.c }), S({ shape: 'ring', x: -u * 0.02, y: u * 0.02, w: u * 0.1, h: u * 0.1, fill: p.c }), S({ shape: 'ring', x: u * 0.26, y: u * 0.02, w: u * 0.1, h: u * 0.1, fill: p.c }), S({ shape: 'rect', x: u * 0.15, y: u * 0.2, w: u * 0.04, h: u * 0.08, fill: p.c }), S({ shape: 'rounded', x: u * 0.08, y: u * 0.28, w: u * 0.18, h: u * 0.05, radius: u * 0.01, fill: p.ink })]);

  // ---------- patterns & accents ----------
  add('Patterns & accents', 'Dot grid', (u, p) => { const out = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) out.push(S({ shape: 'ellipse', x: x * u * 0.07, y: y * u * 0.07, w: u * 0.018, h: u * 0.018, fill: p.a })); return out; });
  add('Patterns & accents', 'Plus grid', (u, p) => { const out = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) out.push(S({ shape: 'plus', x: x * u * 0.09, y: y * u * 0.09, w: u * 0.035, h: u * 0.035, fill: p.b })); return out; });
  add('Patterns & accents', 'Diagonal stripes', (u, p) => Array.from({ length: 8 }, (_, i) => S({ shape: 'rect', x: i * u * 0.06, y: 0, w: u * 0.025, h: u * 0.3, fill: p.a, rot: 25 })));
  add('Patterns & accents', 'Blob duo', (u, p) => [S({ shape: 'blob', w: u * 0.4, h: u * 0.36, fill: A(p.a, 0.85), rot: 10 }), S({ shape: 'blob', x: u * 0.2, y: u * 0.16, w: u * 0.28, h: u * 0.26, fill: A(p.b, 0.85), rot: -40 })]);
  add('Patterns & accents', 'Circle stack', (u, p) => [p.a, p.b, p.c].map((col, i) => S({ shape: 'ellipse', x: i * u * 0.1, y: 0, w: u * 0.22, h: u * 0.22, fill: A(col, 0.8), blend: 'multiply' })));
  add('Patterns & accents', 'Half-moon trio', (u, p) => [p.a, p.b, p.c].map((col, i) => S({ shape: 'half', x: i * u * 0.18, y: 0, w: u * 0.16, h: u * 0.08, fill: col, rot: i % 2 ? 180 : 0 })));
  add('Patterns & accents', 'Corner swoosh', (u, p) => [filled({ w: u * 0.5, h: u * 0.5, pts: [[0, 0], [1, 0], [0.75, 0.15], [0.3, 0.3], [0.15, 0.75], [0, 1]], fill: p.a })]);
  add('Patterns & accents', 'Grain dots', (u, p) => { let s = 3; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; return Array.from({ length: 40 }, () => S({ shape: 'ellipse', x: r() * u * 0.5, y: r() * u * 0.3, w: u * 0.01, h: u * 0.01, fill: A(p.ink, 0.5) })); });
  add('Patterns & accents', 'Rainbow arcs', (u, p) => [p.a, p.b, p.c].map((col, i) => S({ shape: 'arch', x: i * u * 0.05, y: i * u * 0.05, w: u * (0.5 - i * 0.1), h: u * (0.5 - i * 0.1), fill: col })));

  // ---------- placing a graphic ----------
  const palette = (doc) => { const pal = doc.palette || []; const vivid = pal.filter((c) => CC.luma(c) > 0.2 && CC.luma(c) < 0.85); return { ink: pal[0] || '#17181d', light: pal[1] || '#ffffff', a: vivid[0] || '#ff6a3d', b: vivid[1] || '#2c9a5b', c: vivid[2] || '#ffb627' }; };
  CC.GRAPHICS = G;
  CC.makeGraphic = (g, u, doc) => {
    const items = g.make(u, palette(doc)).filter(Boolean);
    const grp = CC.uid('g');
    items.forEach((n) => { n.group = items.length > 1 ? grp : null; n.name = n.name || g.name; if (n.kind === 'text') CC.R.fitText(n); });
    return items;
  };
  CC.graphicThumb = (g, doc, size = 64) => {
    const items = CC.makeGraphic(g, 200, doc), bb = CC.aabb(items);
    const c = document.createElement('canvas'); c.width = c.height = size * 2;
    const x = c.getContext('2d'), s = (size * 2 * 0.86) / Math.max(bb.w, bb.h, 1);
    x.translate(size - (bb.x + bb.w / 2) * s, size - (bb.y + bb.h / 2) * s); x.scale(s, s);
    CC.R.badges = true; try { for (const n of items) CC.R.paintNode(x, n, doc, s); } finally { CC.R.badges = false; }
    c.style.width = c.style.height = size + 'px';
    return c;
  };

  // ---------- extra line icons (original outlines in a 100×100 box) ----------
  Object.assign(CC.ICONS, {
    camera: 'M10 30 L32 30 L40 18 L60 18 L68 30 L90 30 L90 82 L10 82 Z M50 40 C61 40 68 47 68 56 C68 65 61 72 50 72 C39 72 32 65 32 56 C32 47 39 40 50 40 Z',
    music: 'M36 76 C36 84 28 88 22 86 C16 84 14 76 20 72 C26 68 36 70 36 76 Z M36 76 L36 20 L82 12 L82 66 M82 66 C82 74 74 78 68 76 C62 74 60 66 66 62 C72 58 82 60 82 66 Z M36 34 L82 26',
    gift: 'M14 38 L86 38 L86 54 L14 54 Z M20 54 L20 90 L80 90 L80 54 M50 38 L50 90 M50 38 C40 20 22 24 28 34 C32 40 50 38 50 38 C50 38 68 40 72 34 C78 24 60 20 50 38',
    cart: 'M8 16 L22 16 L32 66 L80 66 L90 32 L26 32 M38 84 C38 88 34 90 32 88 C30 86 32 82 36 82 Z M74 84 C74 88 70 90 68 88 C66 86 68 82 72 82 Z',
    phone: 'M30 8 L70 8 L70 92 L30 92 Z M44 82 L56 82 M44 16 L56 16',
    calendar: 'M12 22 L88 22 L88 88 L12 88 Z M12 40 L88 40 M32 12 L32 30 M68 12 L68 30 M28 56 L36 56 M46 56 L54 56 M64 56 L72 56 M28 72 L36 72 M46 72 L54 72',
    clock: 'M50 10 C72 10 90 28 90 50 C90 72 72 90 50 90 C28 90 10 72 10 50 C10 28 28 10 50 10 Z M50 26 L50 50 L66 60',
    bulb: 'M36 70 C28 62 22 54 22 42 C22 26 34 12 50 12 C66 12 78 26 78 42 C78 54 72 62 64 70 L64 78 L36 78 Z M38 88 L62 88',
    leaf: 'M18 84 C18 40 46 16 88 14 C86 56 62 84 18 84 Z M18 84 L62 40',
    coffee: 'M16 34 L72 34 L68 82 L20 82 Z M72 44 C86 44 88 64 70 66 M32 12 C28 18 36 22 32 28 M46 12 C42 18 50 22 46 28',
    plane: 'M10 54 L44 46 L64 14 L72 16 L62 46 L88 42 L92 50 L60 60 L46 88 L38 86 L44 60 L12 62 Z',
    book: 'M50 22 C40 14 24 14 12 18 L12 84 C24 80 40 80 50 88 C60 80 76 80 88 84 L88 18 C76 14 60 14 50 22 Z M50 22 L50 88',
    pencil: 'M66 12 L88 34 L36 86 L12 88 L14 64 Z M58 20 L80 42',
    gear: 'M50 32 C60 32 68 40 68 50 C68 60 60 68 50 68 C40 68 32 60 32 50 C32 40 40 32 50 32 Z M44 8 L56 8 L58 20 L70 26 L80 18 L88 28 L80 38 L84 50 L92 52 L92 62 L80 64 L74 76 L82 86 L72 94 L62 84 L50 88 L48 96 L38 94 L38 82 L26 76 L16 84 L8 74 L18 64 L14 50 L4 48 L6 36 L18 36 L24 24 L16 14 L26 6 L36 16 Z',
    lock: 'M20 44 L80 44 L80 90 L20 90 Z M32 44 L32 30 C32 8 68 8 68 30 L68 44 M50 60 L50 74',
    chat: 'M10 16 L90 16 L90 66 L42 66 L22 86 L26 66 L10 66 Z M28 36 L72 36 M28 50 L58 50',
    user: 'M50 12 C62 12 70 20 70 32 C70 44 62 52 50 52 C38 52 30 44 30 32 C30 20 38 12 50 12 Z M14 90 C14 70 30 60 50 60 C70 60 86 70 86 90',
    users: 'M36 18 C46 18 52 25 52 34 C52 43 46 50 36 50 C26 50 20 43 20 34 C20 25 26 18 36 18 Z M6 86 C6 68 18 58 36 58 C54 58 66 68 66 86 M66 20 C74 20 80 26 80 34 C80 42 74 48 66 48 M74 58 C86 60 94 70 94 84',
    globe: 'M50 10 C72 10 90 28 90 50 C90 72 72 90 50 90 C28 90 10 72 10 50 C10 28 28 10 50 10 Z M10 50 L90 50 M50 10 C36 24 36 76 50 90 M50 10 C64 24 64 76 50 90 M18 28 L82 28 M18 72 L82 72',
    trophy: 'M28 12 L72 12 L72 34 C72 50 62 60 50 60 C38 60 28 50 28 34 Z M28 18 L12 18 C12 34 20 40 28 40 M72 18 L88 18 C88 34 80 40 72 40 M50 60 L50 76 M32 88 L68 88 L64 76 L36 76 Z',
    rocket: 'M50 6 C66 18 72 38 66 64 L34 64 C28 38 34 18 50 6 Z M50 30 C55 30 58 33 58 38 C58 43 55 46 50 46 C45 46 42 43 42 38 C42 33 45 30 50 30 Z M34 50 L20 66 L22 80 L36 70 M66 50 L80 66 L78 80 L64 70 M42 72 L50 92 L58 72',
    sun: 'M50 30 C61 30 70 39 70 50 C70 61 61 70 50 70 C39 70 30 61 30 50 C30 39 39 30 50 30 Z M50 6 L50 18 M50 82 L50 94 M6 50 L18 50 M82 50 L94 50 M19 19 L27 27 M73 73 L81 81 M19 81 L27 73 M73 27 L81 19',
    moon: 'M66 10 C42 14 28 36 32 58 C36 78 56 92 78 88 C62 84 50 70 50 52 C50 34 58 20 66 10 Z',
    cloud: 'M28 80 C14 80 8 70 10 60 C12 50 22 46 30 48 C30 30 44 20 58 24 C70 28 76 38 74 48 C86 46 94 56 92 66 C90 76 82 80 74 80 Z',
    umbrella: 'M8 50 C10 26 28 12 50 12 C72 12 90 26 92 50 C84 44 74 44 68 50 C62 44 56 44 50 50 C44 44 38 44 32 50 C26 44 16 44 8 50 Z M50 50 L50 82 C50 90 40 92 38 84',
    flag: 'M18 92 L18 10 M18 14 C40 6 54 26 82 16 L82 54 C54 64 40 44 18 52',
    key: 'M30 30 C42 30 50 38 50 50 C50 62 42 70 30 70 C18 70 10 62 10 50 C10 38 18 30 30 30 Z M50 50 L90 50 L90 62 M76 50 L76 60',
    bag: 'M14 34 L86 34 L80 90 L20 90 Z M34 34 L34 24 C34 8 66 8 66 24 L66 34',
    bike: 'M24 52 C34 52 42 60 42 70 C42 80 34 88 24 88 C14 88 6 80 6 70 C6 60 14 52 24 52 Z M76 52 C86 52 94 60 94 70 C94 80 86 88 76 88 C66 88 58 80 58 70 C58 60 66 52 76 52 Z M24 70 L42 40 L66 40 L76 70 M42 40 L54 70 L66 40 M36 28 L50 28',
    paw: 'M50 54 C64 54 74 70 70 80 C66 88 56 84 50 84 C44 84 34 88 30 80 C26 70 36 54 50 54 Z M24 34 C30 34 34 40 32 48 C30 54 22 54 18 48 C16 42 18 34 24 34 Z M76 34 C82 34 84 42 82 48 C78 54 70 54 68 48 C66 40 70 34 76 34 Z M40 16 C46 16 48 24 46 30 C44 36 36 36 34 30 C32 24 34 16 40 16 Z M60 16 C66 16 68 24 66 30 C64 36 56 36 54 30 C52 24 54 16 60 16 Z',
    car: 'M8 64 L8 50 L20 46 L30 28 L70 28 L80 46 L92 50 L92 64 Z M22 64 C22 70 26 74 30 74 C34 74 38 70 38 64 M62 64 C62 70 66 74 70 74 C74 74 78 70 78 64 M30 46 L70 46',
    tag: 'M10 10 L50 10 L90 50 L50 90 L10 50 Z M30 24 C34 24 36 26 36 30 C36 34 34 36 30 36 C26 36 24 34 24 30 C24 26 26 24 30 24 Z',
    wifi: 'M8 40 C32 16 68 16 92 40 M20 54 C38 36 62 36 80 54 M32 68 C44 58 56 58 68 68 M50 80 L50 82',
    download: 'M50 10 L50 66 M28 44 L50 66 L72 44 M12 74 L12 90 L88 90 L88 74',
    share: 'M74 12 C82 12 88 18 88 26 C88 34 82 40 74 40 C66 40 60 34 60 26 C60 18 66 12 74 12 Z M26 36 C34 36 40 42 40 50 C40 58 34 64 26 64 C18 64 12 58 12 50 C12 42 18 36 26 36 Z M74 60 C82 60 88 66 88 74 C88 82 82 88 74 88 C66 88 60 82 60 74 C60 66 66 60 74 60 Z M38 44 L62 32 M38 56 L62 68',
    search: 'M42 12 C59 12 72 25 72 42 C72 59 59 72 42 72 C25 72 12 59 12 42 C12 25 25 12 42 12 Z M64 64 L90 90',
    play: 'M50 10 C72 10 90 28 90 50 C90 72 72 90 50 90 C28 90 10 72 10 50 C10 28 28 10 50 10 Z M40 32 L68 50 L40 68 Z',
    spark: 'M50 6 C54 36 64 46 94 50 C64 54 54 64 50 94 C46 64 36 54 6 50 C36 46 46 36 50 6 Z',
    diamond: 'M28 14 L72 14 L92 38 L50 90 L8 38 Z M8 38 L92 38 M36 14 L50 38 L64 14 M50 38 L50 90',
    crown: 'M10 76 L14 28 L34 50 L50 18 L66 50 L86 28 L90 76 Z M12 88 L88 88',
    smile: 'M50 10 C72 10 90 28 90 50 C90 72 72 90 50 90 C28 90 10 72 10 50 C10 28 28 10 50 10 Z M34 38 L34 42 M66 38 L66 42 M30 58 C38 72 62 72 70 58',
  });
})();
