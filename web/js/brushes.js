'use strict';
// Brush styles for the paint tool. Each style is a small recipe: the stroke is walked at even steps and the
// recipe leaves a "dab" at each step (a line, a few hairs, a puff, a shape). Everything is drawn by this
// file's own code onto the paint layer; nothing is a picture loaded from somewhere.
//
//   CC.Brushes.list                 [{ id, name, group }]
//   CC.Brushes.begin(id, o)         start a stroke   o = { size, color, k }  (size in layer pixels, k = pixels per page unit)
//   CC.Brushes.to(st, ctx, x, y)    carry the stroke on to a point; returns the box that changed [x0, y0, x1, y1] or null
//   CC.Brushes.end(st, ctx)         finish (draws the last little piece); returns the changed box or null
//   CC.Brushes.preview(id, w, h)    a small picture of the style

CC.Brushes = (() => {
  const B = {};
  const TAU = Math.PI * 2;
  const defs = new Map();
  B.list = [];
  B.groups = ['Light & space', 'Paint & pencil', 'Nature', 'Patterns'];
  const def = (id, name, group, o) => { defs.set(id, Object.assign({ id, name, group, step: 0.1, reach: 1.2 }, o)); B.list.push({ id, name, group }); };
  B.has = (id) => defs.has(id);
  B.name = (id) => (defs.get(id) || {}).name || id;

  // ---------- small helpers ----------
  const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const css = (c, a = 1) => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${a})`;
  const mix = (c, d, f) => ({ r: c.r + (d.r - c.r) * f, g: c.g + (d.g - c.g) * f, b: c.b + (d.b - c.b) * f });
  const WHITE = { r: 255, g: 255, b: 255 }, BLACK = { r: 0, g: 0, b: 0 };
  const lighten = (c, f) => mix(c, WHITE, f), darken = (c, f) => mix(c, BLACK, f);
  const hsl = (h, s, l) => {
    h = ((h % 360) + 360) % 360;
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255 };
  };
  const toHsl = (c) => {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  };
  // the colour turned round the colour wheel; greys get a little colour so the turn can be seen
  const turn = (c, deg) => { const [h, s, l] = toHsl(c); return hsl(h + deg, Math.max(s, 0.55), CC.clamp(l, 0.35, 0.72)); };
  const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const seg = (c, x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  // a soft round puff of the colour, made once per stroke and stamped at any size
  const puff = (col) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, css(col, 1)); g.addColorStop(0.35, css(col, 0.55)); g.addColorStop(0.7, css(col, 0.15)); g.addColorStop(1, css(col, 0));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return cv;
  };
  const stamp = (c, sprite, x, y, r, a) => { if (r <= 0 || a <= 0) return; c.globalAlpha = a; c.drawImage(sprite, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };
  const hair = (t) => Math.max(0.6, t.k * 0.55);   // the thinnest line that still shows

  // ================= Light & space =================
  def('lightning', 'Lightning', 'Light & space', {
    step: 0.3, reach: 3.0,
    dab(t, p) {
      const { c, S, rnd, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      const j = (rnd() - 0.5) * S * 0.9, x = p.x + nx * j, y = p.y + ny * j;
      const fx = s.x ?? p.x, fy = s.y ?? p.y;
      c.lineCap = 'round';
      for (const [w, a, col] of [[0.5, 0.07, t.col], [0.24, 0.16, t.col], [0.07, 1, lighten(t.col, 0.75)]]) { c.strokeStyle = css(col, a); c.lineWidth = Math.max(hair(t), S * w); seg(c, fx, fy, x, y); }
      if (rnd() < 0.2) {   // a side fork that thins out
        let bx = x, by = y, ang = p.a + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.8);
        const n = 3 + Math.floor(rnd() * 4);
        for (let i = 0; i < n; i++) {
          ang += (rnd() - 0.5) * 0.9;
          const ex = bx + Math.cos(ang) * S * 0.38, ey = by + Math.sin(ang) * S * 0.38, f = 1 - i / n;
          c.strokeStyle = css(t.col, 0.14 * f); c.lineWidth = Math.max(hair(t), S * 0.16 * f); seg(c, bx, by, ex, ey);
          c.strokeStyle = css(lighten(t.col, 0.7), 0.85 * f); c.lineWidth = Math.max(hair(t), S * 0.04 * f); seg(c, bx, by, ex, ey);
          bx = ex; by = ey;
        }
      }
      s.x = x; s.y = y;
    },
  });
  def('veins', 'Nebula veins', 'Light & space', {
    step: 0.1, reach: 1.6,
    dab(t, p) {
      const { c, S, rnd, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      s.j = (s.j || 0) * 0.82 + (rnd() - 0.5) * S * 0.22;
      const x = p.x + nx * s.j, y = p.y + ny * s.j;
      c.lineCap = 'round'; c.lineWidth = hair(t);
      c.strokeStyle = css(t.col, 0.2);
      for (let i = 0; i < 7; i++) {   // fine hairs off the vein
        const side = rnd() < 0.5 ? 1 : -1, ang = p.a + side * (Math.PI / 2 + (rnd() - 0.5) * 1.1), len = S * (0.12 + rnd() * rnd() * 0.95);
        seg(c, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      }
      c.strokeStyle = css(lighten(t.col, 0.8), 0.95); c.lineWidth = Math.max(hair(t), S * 0.045);
      seg(c, s.x ?? x, s.y ?? y, x, y);
      if (rnd() < 0.06) stamp(c, t.puff, x, y, S * 0.22, 0.8);
      s.x = x; s.y = y;
    },
  });
  def('stardust', 'Star dust', 'Light & space', {
    step: 0.22, reach: 1.4,
    dab(t) {
      const { c, S, rnd } = t, p = t.p;
      for (let i = 0; i < 4; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * S * 0.9, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, big = rnd() < 0.07;
        c.fillStyle = css(lighten(t.col, 0.3 + rnd() * 0.6), 0.5 + rnd() * 0.5);
        dot(c, x, y, t.k * (0.5 + rnd() * 1.2) * (big ? 2 : 1));
        if (big) { const L = S * (0.12 + rnd() * 0.2); c.strokeStyle = css(lighten(t.col, 0.7), 0.8); c.lineWidth = hair(t); seg(c, x - L, y, x + L, y); seg(c, x, y - L, x, y + L); stamp(c, t.puff, x, y, L * 0.9, 0.6); }
      }
    },
  });
  def('comet', 'Comet tail', 'Light & space', {
    step: 0.08, reach: 3.4,
    dab(t, p) {
      const { c, S, rnd } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      c.lineCap = 'round'; c.lineWidth = hair(t); c.strokeStyle = css(lighten(t.col, 0.35), 0.1);
      for (let i = 0; i < 5; i++) {
        const o = (rnd() - 0.5) * S * 0.55, ang = p.a + Math.PI + (rnd() - 0.5) * 0.3, len = S * (0.8 + rnd() * 2.2), x = p.x + nx * o, y = p.y + ny * o;
        seg(c, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      }
      stamp(c, t.puff, p.x, p.y, S * 0.32, 0.22);
    },
  });
  def('aurora', 'Aurora', 'Light & space', {
    step: 0.05, reach: 2.6,
    dab(t, p) {
      const { c, S, s } = t;
      s.ph = s.ph ?? t.rnd() * 9;
      const h = S * (1.25 + 0.75 * Math.sin(p.d / (S * 1.1) + s.ph) + 0.25 * Math.sin(p.d / (S * 0.23))), col = turn(t.col, Math.sin(p.d / (S * 5) + s.ph) * 70);
      const g = c.createLinearGradient(p.x, p.y, p.x, p.y - h);
      g.addColorStop(0, css(lighten(col, 0.3), 0.42)); g.addColorStop(0.35, css(col, 0.2)); g.addColorStop(1, css(col, 0));
      c.strokeStyle = g; c.lineWidth = Math.max(1, S * 0.07); c.lineCap = 'butt';
      seg(c, p.x, p.y, p.x + Math.sin(p.d / (S * 0.6)) * S * 0.06, p.y - h);
    },
  });
  def('wiretube', 'Wire tube', 'Light & space', {
    step: 0.2, reach: 1.0,
    dab(t, p) {
      const { c, S, s } = t, N = 8, R = S / 2, nx = -Math.sin(p.a), ny = Math.cos(p.a), tx = Math.cos(p.a), ty = Math.sin(p.a);
      s.ph = (s.ph || 0) + 0.11;
      const ring = [];
      for (let i = 0; i < N; i++) {
        const a = s.ph + (i / N) * TAU, u = Math.cos(a) * R, v = Math.sin(a) * R * (p.i ? 0.34 : 1);
        ring.push(p.i ? [p.x + nx * u + tx * v, p.y + ny * u + ty * v] : [p.x + Math.cos(a) * R, p.y + Math.sin(a) * R]);
      }
      c.lineWidth = hair(t) * (p.i ? 1 : 1.8); c.strokeStyle = css(lighten(t.col, 0.25), p.i ? 0.5 : 0.95);
      c.beginPath(); ring.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke();
      if (s.ring) { c.strokeStyle = css(t.col, 0.3); c.lineWidth = hair(t); for (let i = 0; i < N; i++) seg(c, s.ring[i][0], s.ring[i][1], ring[i][0], ring[i][1]); }
      s.ring = ring;
    },
  });
  def('silk', 'Silk strands', 'Light & space', {
    step: 0.05, reach: 1.0,
    init(t) { t.s.o = Array.from({ length: 30 }, () => ({ o: t.rnd() * 2 - 1, ph: t.rnd() * TAU, f: 0.6 + t.rnd() * 1.6 })); },
    dab(t, p) {
      const { c, S, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a), open = Math.min(1, p.d / (S * 2.5));
      c.lineWidth = hair(t); c.lineCap = 'round'; c.strokeStyle = css(lighten(t.col, 0.2), 0.34);
      for (const q of s.o) {
        const off = q.o * (S / 2) * open * (0.72 + 0.28 * Math.sin(p.d / (S * q.f) + q.ph)), x = p.x + nx * off, y = p.y + ny * off;
        if (q.x !== undefined) seg(c, q.x, q.y, x, y);
        q.x = x; q.y = y;
      }
    },
  });
  def('mesh', 'Mesh ribbon', 'Light & space', {
    step: 0.07, reach: 1.0,
    dab(t, p) {
      const { c, S, s } = t;
      s.ph = s.ph ?? t.rnd() * 6;
      const ang = p.a + Math.PI / 2 + Math.sin(p.d / (S * 2.2) + s.ph) * 1.25, hw = (S / 2) * (0.55 + 0.45 * Math.cos(p.d / (S * 3.1) + s.ph));
      const L = [p.x + Math.cos(ang) * hw, p.y + Math.sin(ang) * hw], R = [p.x - Math.cos(ang) * hw, p.y - Math.sin(ang) * hw];
      c.lineWidth = hair(t);
      c.strokeStyle = css(t.col, 0.22); seg(c, L[0], L[1], R[0], R[1]);
      if (s.L) {
        c.strokeStyle = css(lighten(t.col, 0.3), 0.55); seg(c, s.L[0], s.L[1], L[0], L[1]); seg(c, s.R[0], s.R[1], R[0], R[1]);
        c.strokeStyle = css(t.col, 0.13); seg(c, s.L[0], s.L[1], R[0], R[1]);
      }
      s.L = L; s.R = R;
    },
  });
  def('plasma', 'Plasma cloud', 'Light & space', {
    step: 0.09, reach: 1.5,
    dab(t, p) {
      const { c, S, rnd, s } = t;
      c.lineWidth = hair(t); c.lineCap = 'round'; c.strokeStyle = css(t.col, 0.13);
      for (let i = 0; i < 11; i++) {
        const a0 = rnd() * TAU, r0 = rnd() * S * 0.32, x = p.x + Math.cos(a0) * r0, y = p.y + Math.sin(a0) * r0, a1 = a0 + (rnd() - 0.5) * 1.4, len = S * (0.12 + rnd() * 0.5);
        seg(c, x, y, x + Math.cos(a1) * len, y + Math.sin(a1) * len);
      }
      stamp(c, t.puff, p.x, p.y, S * 0.55, 0.05);
      s.jx = (s.jx || 0) * 0.8 + (rnd() - 0.5) * S * 0.2; s.jy = (s.jy || 0) * 0.8 + (rnd() - 0.5) * S * 0.2;
      const x = p.x + s.jx, y = p.y + s.jy;
      c.strokeStyle = css(lighten(t.col, 0.8), 0.9); c.lineWidth = Math.max(hair(t), S * 0.05); seg(c, s.x ?? x, s.y ?? y, x, y);
      s.x = x; s.y = y;
    },
  });
  def('helix', 'Helix', 'Light & space', {
    step: 0.045, reach: 1.0,
    dab(t, p) {
      const { c, S } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      for (let j = 0; j < 3; j++) {
        const th = p.d / (S * 0.55) + (j * TAU) / 3, off = Math.sin(th) * S * 0.5, depth = (Math.cos(th) + 1) / 2;
        c.fillStyle = css(lighten(t.col, depth * 0.5), 0.3 + depth * 0.7);
        dot(c, p.x + nx * off, p.y + ny * off, Math.max(t.k * 0.6, S * (0.02 + depth * 0.035)));
      }
    },
  });
  def('sparkle', 'Sparkles', 'Light & space', {
    step: 0.55, reach: 1.6,
    dab(t, p) {
      const { c, S, rnd } = t, a = rnd() * TAU, r = rnd() * S * 0.7, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, R = S * (0.16 + rnd() * 0.4), w = R * 0.16, rot = (rnd() - 0.5) * 0.5;
      stamp(c, t.puff, x, y, R * 0.8, 0.5);
      c.fillStyle = css(lighten(t.col, 0.75), 1);
      c.beginPath();
      for (let i = 0; i < 8; i++) { const ang = rot + (i * TAU) / 8, rr = i % 2 ? w : R; i ? c.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr) : c.moveTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
      c.closePath(); c.fill();
    },
  });
  def('fireflies', 'Fireflies', 'Light & space', {
    step: 0.5, reach: 1.7,
    dab(t, p) {
      const { c, S, rnd } = t;
      for (let i = 0; i < 2; i++) {
        const a = rnd() * TAU, r = rnd() * S, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, R = S * (0.1 + rnd() * 0.28);
        stamp(c, t.puff, x, y, R, 0.5 + rnd() * 0.4);
        c.fillStyle = css(lighten(t.col, 0.85), 1); dot(c, x, y, Math.max(t.k * 0.6, R * 0.12));
      }
    },
  });
  def('neon', 'Neon tube', 'Light & space', {
    step: 0.06, reach: 1.0,
    dab(t, p) {
      const { c, S } = t;
      stamp(c, t.puff, p.x, p.y, S * 0.5, 0.09);
      c.strokeStyle = css(lighten(t.col, 0.82), 1); c.lineWidth = Math.max(hair(t), S * 0.13); c.lineCap = 'round';
      seg(c, p.px, p.py, p.x + 0.01, p.y);
    },
  });
  def('web', 'Light web', 'Light & space', {
    step: 0.2, reach: 2.0,
    init(t) { t.s.pts = []; },
    dab(t, p) {
      const { c, S, rnd, s } = t, R2 = (S * 1.7) ** 2;
      c.lineWidth = hair(t); c.lineCap = 'round';
      c.strokeStyle = css(lighten(t.col, 0.3), 0.75); seg(c, p.px, p.py, p.x, p.y);
      c.strokeStyle = css(t.col, 0.16);
      for (let i = Math.max(0, s.pts.length - 500); i < s.pts.length; i++) {
        const q = s.pts[i], dx = q[0] - p.x, dy = q[1] - p.y, d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 4 && rnd() < 0.45) seg(c, p.x + dx * 0.15, p.y + dy * 0.15, q[0] - dx * 0.15, q[1] - dy * 0.15);
      }
      s.pts.push([p.x, p.y]);
    },
  });

  // ================= Paint & pencil =================
  def('chalk', 'Chalk', 'Paint & pencil', {
    step: 0.07, reach: 0.8,
    dab(t, p) {
      const { c, S, rnd } = t, n = Math.max(6, Math.round(S * 0.5 / Math.max(1, t.k))), g = Math.max(1, t.k);
      c.fillStyle = css(t.col, 0.5);
      for (let i = 0; i < n; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * S / 2; c.fillRect(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, g * (0.7 + rnd()), g * (0.7 + rnd())); }
    },
  });
  def('charcoal', 'Charcoal', 'Paint & pencil', {
    step: 0.06, reach: 0.9,
    dab(t, p) {
      const { c, S, rnd } = t, n = Math.max(4, Math.round(S * 0.22 / Math.max(1, t.k)));
      stamp(c, t.puff, p.x, p.y, S * 0.55, 0.06);
      c.strokeStyle = css(darken(t.col, 0.15), 0.3); c.lineWidth = Math.max(1, t.k);
      for (let i = 0; i < n; i++) {
        const o = (rnd() - 0.5) * S, ang = p.a + (rnd() - 0.5) * 0.5, len = S * (0.08 + rnd() * 0.2), x = p.x - Math.sin(p.a) * o, y = p.y + Math.cos(p.a) * o;
        seg(c, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      }
    },
  });
  def('crayon', 'Crayon', 'Paint & pencil', {
    step: 0.06, reach: 0.8,
    init(t) { const n = CC.clamp(Math.round(t.S / (1.3 * Math.max(1, t.k))), 5, 70); t.s.b = Array.from({ length: n }, (_, i) => ({ o: (i / (n - 1)) * 2 - 1 + (t.rnd() - 0.5) * 0.05, wax: 0.45 + t.rnd() * 0.5 })); },
    dab(t, p) {
      const { c, S, rnd, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      c.lineWidth = Math.max(1, t.k * 1.35); c.lineCap = 'round'; c.strokeStyle = css(t.col, 0.55);
      for (const q of s.b) {
        const x = p.x + nx * q.o * S / 2, y = p.y + ny * q.o * S / 2;
        if (q.x !== undefined && rnd() < q.wax) seg(c, q.x, q.y, x, y);
        q.x = x; q.y = y;
      }
    },
  });
  def('water', 'Watercolour', 'Paint & pencil', {
    step: 0.12, reach: 1.1, alpha: 0.85,
    dab(t, p) {
      const { c, S, rnd } = t, R = S * (0.5 + rnd() * 0.22), x = p.x + (rnd() - 0.5) * S * 0.18, y = p.y + (rnd() - 0.5) * S * 0.18;
      stamp(c, t.puff, x, y, R, 0.07);
      c.strokeStyle = css(darken(t.col, 0.1), 0.02); c.lineWidth = Math.max(1, S * 0.04); c.beginPath(); c.arc(x, y, R * 0.62, 0, TAU); c.stroke();
    },
  });
  const bristles = (t, lo, hi) => {
    const n = CC.clamp(Math.round(t.S / (1.7 * Math.max(1, t.k))), lo, hi);
    t.s.b = Array.from({ length: n }, (_, i) => ({ o: (i / (n - 1)) * 2 - 1, sh: (t.rnd() - 0.5) * 0.36, w: 0.9 + t.rnd() * 1.2, on: t.rnd() < 0.8 }));
  };
  def('oil', 'Oil bristles', 'Paint & pencil', {
    step: 0.04, reach: 0.8,
    init(t) { bristles(t, 6, 64); },
    dab(t, p) {
      const { c, S, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      c.lineCap = 'round';
      for (const q of s.b) {
        const x = p.x + nx * q.o * S / 2, y = p.y + ny * q.o * S / 2;
        if (q.x !== undefined) { c.strokeStyle = css(q.sh > 0 ? lighten(t.col, q.sh) : darken(t.col, -q.sh), 0.92); c.lineWidth = Math.max(1, t.k * 1.7 * q.w); seg(c, q.x, q.y, x, y); }
        q.x = x; q.y = y;
      }
    },
  });
  def('dry', 'Dry brush', 'Paint & pencil', {
    step: 0.05, reach: 0.8,
    init(t) { bristles(t, 6, 56); },
    dab(t, p) {
      const { c, S, rnd, s } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      c.lineCap = 'butt'; c.strokeStyle = css(t.col, 0.72);
      for (const q of s.b) {
        if (rnd() < 0.09 + Math.abs(q.o) * 0.08) q.on = !q.on;
        const x = p.x + nx * q.o * S / 2, y = p.y + ny * q.o * S / 2;
        if (q.x !== undefined && q.on) { c.lineWidth = Math.max(1, t.k * 1.2 * q.w); seg(c, q.x, q.y, x, y); }
        q.x = x; q.y = y;
      }
    },
  });
  def('ink', 'Speed ink', 'Paint & pencil', {
    step: 0.04, reach: 0.8,
    dab(t, p) {
      const { c, S, s } = t, want = S * CC.clamp(1.1 - p.v / (S * 0.7), 0.14, 1);
      s.w = s.w === undefined ? want * 0.6 : s.w + (want - s.w) * 0.12;
      c.strokeStyle = css(t.col, 1); c.lineCap = 'round'; c.lineWidth = Math.max(hair(t), s.w);
      seg(c, p.px, p.py, p.x + 0.01, p.y);
    },
  });
  def('airbrush', 'Airbrush', 'Paint & pencil', { step: 0.07, reach: 1.0, dab(t, p) { stamp(t.c, t.puff, p.x, p.y, t.S * 0.62, 0.08); } });
  def('splatter', 'Splatter', 'Paint & pencil', {
    step: 0.45, reach: 3.0,
    dab(t, p) {
      const { c, S, rnd } = t;
      c.fillStyle = css(t.col, 1);
      for (let i = 0; i < 5; i++) {
        const a = rnd() * TAU, far = rnd() * rnd(), r = far * S * 2.3, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, R = S * (0.03 + rnd() * 0.2) * (1 - far * 0.8);
        dot(c, x, y, Math.max(t.k * 0.5, R));
        if (rnd() < 0.3) dot(c, x + Math.cos(a) * R * 1.8, y + Math.sin(a) * R * 1.8, Math.max(t.k * 0.4, R * 0.3));
      }
    },
  });
  def('sponge', 'Sponge', 'Paint & pencil', {
    step: 0.3, reach: 1.0,
    dab(t, p) {
      const { c, S, rnd } = t;
      c.fillStyle = css(t.col, 0.45);
      const cx = p.x + (rnd() - 0.5) * S * 0.3, cy = p.y + (rnd() - 0.5) * S * 0.3;
      for (let i = 0; i < 16; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * S * 0.5; dot(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.max(t.k * 0.6, S * (0.03 + rnd() * 0.09))); }
    },
  });
  def('stipple', 'Stipple dots', 'Paint & pencil', {
    step: 0.16, reach: 0.8,
    dab(t, p) {
      const { c, S, rnd } = t, R = Math.max(t.k * 0.8, S * 0.035);
      c.fillStyle = css(t.col, 1);
      for (let i = 0; i < 3; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * S / 2; dot(c, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, R); }
    },
  });
  def('hatch', 'Hatching', 'Paint & pencil', {
    step: 0.15, reach: 1.0,
    dab(t, p) {
      const { c, S, rnd } = t, ang = -Math.PI / 4 + (rnd() - 0.5) * 0.16, L = S * (0.4 + rnd() * 0.15), x = p.x + (rnd() - 0.5) * S * 0.1, y = p.y + (rnd() - 0.5) * S * 0.1;
      c.strokeStyle = css(t.col, 0.82); c.lineCap = 'round'; c.lineWidth = Math.max(hair(t), S * 0.03);
      seg(c, x - Math.cos(ang) * L, y - Math.sin(ang) * L, x + Math.cos(ang) * L, y + Math.sin(ang) * L);
    },
  });
  def('smoke', 'Smoke', 'Paint & pencil', {
    step: 0.2, reach: 2.4,
    dab(t, p) { const { c, S, rnd } = t; stamp(c, t.puff, p.x + (rnd() - 0.5) * S * 0.7, p.y - rnd() * S * 0.7, S * (0.6 + rnd() * 0.7), 0.05); },
  });

  // ================= Nature =================
  def('fur', 'Fur', 'Nature', {
    step: 0.05, reach: 1.3,
    dab(t, p) {
      const { c, S, rnd } = t, nx = -Math.sin(p.a), ny = Math.cos(p.a);
      c.lineWidth = hair(t) * 1.2; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const side = rnd() < 0.5 ? 1 : -1, o = (rnd() - 0.5) * S * 0.3, x = p.x + nx * o, y = p.y + ny * o;
        const ang = p.a + side * (0.5 + rnd() * 0.8), len = S * (0.3 + rnd() * 0.35), ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
        c.strokeStyle = css(rnd() < 0.5 ? lighten(t.col, rnd() * 0.25) : darken(t.col, rnd() * 0.25), 0.65);
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(p.a) * len * 0.5, y + Math.sin(p.a) * len * 0.5, ex, ey); c.stroke();
      }
    },
  });
  def('grass', 'Grass', 'Nature', {
    step: 0.1, reach: 2.2,
    dab(t, p) {
      const { c, S, rnd } = t, x = p.x + (rnd() - 0.5) * S * 0.3, y = p.y + (rnd() - 0.5) * S * 0.12, h = S * (0.7 + rnd() * 1.1), lean = (rnd() - 0.5) * S * 0.9, w = Math.max(t.k, S * (0.035 + rnd() * 0.035));
      c.fillStyle = css(rnd() < 0.5 ? lighten(t.col, rnd() * 0.3) : darken(t.col, rnd() * 0.3), 0.95);
      c.beginPath(); c.moveTo(x - w, y); c.quadraticCurveTo(x - w + lean * 0.2, y - h * 0.6, x + lean, y - h); c.quadraticCurveTo(x + w + lean * 0.25, y - h * 0.55, x + w, y); c.closePath(); c.fill();
    },
  });
  def('vine', 'Leafy vine', 'Nature', {
    step: 0.1, reach: 1.4,
    dab(t, p) {
      const { c, S, rnd, s } = t;
      c.strokeStyle = css(darken(t.col, 0.25), 1); c.lineWidth = Math.max(hair(t), S * 0.06); c.lineCap = 'round'; seg(c, p.px, p.py, p.x + 0.01, p.y);
      s.next = s.next ?? S * 0.3;
      if (p.d < s.next) return;
      s.next = p.d + S * (0.5 + rnd() * 0.3); s.side = -(s.side || 1);
      const ang = p.a + s.side * (0.7 + rnd() * 0.5), L = S * (0.55 + rnd() * 0.35), W = L * 0.3, ex = p.x + Math.cos(ang) * L, ey = p.y + Math.sin(ang) * L, mx = (p.x + ex) / 2, my = (p.y + ey) / 2, qx = -Math.sin(ang) * W, qy = Math.cos(ang) * W;
      c.fillStyle = css(rnd() < 0.5 ? lighten(t.col, rnd() * 0.2) : t.col, 1);
      c.beginPath(); c.moveTo(p.x, p.y); c.quadraticCurveTo(mx + qx, my + qy, ex, ey); c.quadraticCurveTo(mx - qx, my - qy, p.x, p.y); c.fill();
      c.strokeStyle = css(darken(t.col, 0.3), 0.8); c.lineWidth = hair(t); seg(c, p.x, p.y, ex, ey);
    },
  });
  def('bubbles', 'Bubbles', 'Nature', {
    step: 0.5, reach: 1.4,
    dab(t, p) {
      const { c, S, rnd } = t, a = rnd() * TAU, r = rnd() * S * 0.55, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, R = S * (0.1 + rnd() * 0.28);
      c.fillStyle = css(t.col, 0.08); dot(c, x, y, R);
      c.strokeStyle = css(t.col, 0.85); c.lineWidth = Math.max(hair(t), R * 0.1); c.beginPath(); c.arc(x, y, R, 0, TAU); c.stroke();
      c.strokeStyle = css(lighten(t.col, 0.7), 0.9); c.lineCap = 'round'; c.beginPath(); c.arc(x, y, R * 0.68, Math.PI * 1.1, Math.PI * 1.45); c.stroke();
    },
  });

  // ================= Patterns =================
  def('dots', 'Dotted line', 'Patterns', { step: 1.5, reach: 0.8, dab(t, p) { t.c.fillStyle = css(t.col, 1); dot(t.c, p.x, p.y, t.S / 2); } });
  def('dashes', 'Dashes', 'Patterns', {
    step: 0.08, reach: 0.8,
    dab(t, p) {
      if ((p.d % (t.S * 2.6)) > t.S * 1.5) return;
      t.c.strokeStyle = css(t.col, 1); t.c.lineCap = 'round'; t.c.lineWidth = Math.max(hair(t), t.S * 0.42); seg(t.c, p.px, p.py, p.x + 0.01, p.y);
    },
  });
  def('rails', 'Twin lines', 'Patterns', {
    step: 0.06, reach: 0.8,
    dab(t, p) {
      const { c, S, s } = t, nx = -Math.sin(p.a) * S / 2, ny = Math.cos(p.a) * S / 2, L = [p.x + nx, p.y + ny], R = [p.x - nx, p.y - ny];
      c.strokeStyle = css(t.col, 1); c.lineCap = 'round'; c.lineWidth = Math.max(hair(t), S * 0.12);
      if (s.L) { seg(c, s.L[0], s.L[1], L[0], L[1]); seg(c, s.R[0], s.R[1], R[0], R[1]); }
      s.L = L; s.R = R;
    },
  });
  def('zigzag', 'Zigzag', 'Patterns', {
    step: 0.5, reach: 0.9,
    dab(t, p) {
      const { c, S, s } = t;
      s.side = -(s.side || 1);
      const x = p.x - Math.sin(p.a) * s.side * S / 2, y = p.y + Math.cos(p.a) * s.side * S / 2;
      c.strokeStyle = css(t.col, 1); c.lineCap = c.lineJoin = 'round'; c.lineWidth = Math.max(hair(t), S * 0.14);
      if (s.x !== undefined) seg(c, s.x, s.y, x, y);
      s.x = x; s.y = y;
    },
  });
  def('coil', 'Coil', 'Patterns', {
    step: 0.035, reach: 1.0,
    dab(t, p) {
      const { c, S, s } = t, th = p.d / (S * 0.2), u = Math.sin(th) * S / 2, v = Math.cos(th) * S * 0.32;
      const x = p.x - Math.sin(p.a) * u + Math.cos(p.a) * v, y = p.y + Math.cos(p.a) * u + Math.sin(p.a) * v;
      c.strokeStyle = css(t.col, 1); c.lineCap = 'round'; c.lineWidth = Math.max(hair(t), S * 0.07);
      if (s.x !== undefined) seg(c, s.x, s.y, x, y);
      s.x = x; s.y = y;
    },
  });
  def('stars', 'Star trail', 'Patterns', {
    step: 1.1, reach: 0.9,
    dab(t, p) {
      const { c, S, rnd } = t, rot = rnd() * TAU, R = S * (0.38 + rnd() * 0.14);
      c.fillStyle = css(t.col, 1); c.beginPath();
      for (let i = 0; i < 10; i++) { const a = rot + (i * TAU) / 10, r = i % 2 ? R * 0.42 : R; i ? c.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r) : c.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); }
      c.closePath(); c.fill();
    },
  });
  def('confetti', 'Confetti', 'Patterns', {
    step: 0.28, reach: 1.4,
    dab(t, p) {
      const { c, S, rnd } = t;
      for (let i = 0; i < 2; i++) {
        const a = rnd() * TAU, r = rnd() * S * 0.8, w = S * (0.12 + rnd() * 0.1);
        c.save(); c.translate(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); c.rotate(rnd() * TAU);
        c.fillStyle = css(hsl(rnd() * 360, 0.85, 0.56), 1); c.fillRect(-w / 2, -w / 4, w, w / 2); c.restore();
      }
    },
  });
  def('rainbow', 'Rainbow', 'Patterns', {
    step: 0.04, reach: 0.8,
    dab(t, p) { const { c, S } = t; c.strokeStyle = css(hsl(p.d / (S * 5) * 360, 0.9, 0.56), 1); c.lineCap = 'round'; c.lineWidth = S; seg(c, p.px, p.py, p.x + 0.01, p.y); },
  });
  def('pixel', 'Pixel blocks', 'Patterns', {
    step: 0.2, reach: 1.0,
    dab(t, p) {
      const { c, S } = t, cell = Math.max(2, Math.round(S / 4)), R = S / 2;
      c.fillStyle = css(t.col, 1);
      for (let gx = Math.floor((p.x - R) / cell); gx <= Math.floor((p.x + R) / cell); gx++) for (let gy = Math.floor((p.y - R) / cell); gy <= Math.floor((p.y + R) / cell); gy++) {
        const cx = (gx + 0.5) * cell - p.x, cy = (gy + 0.5) * cell - p.y;
        if (cx * cx + cy * cy <= R * R) c.fillRect(gx * cell, gy * cell, cell, cell);
      }
    },
  });

  // ---------- the stroke walker ----------
  B.alpha = (id) => (defs.get(id) || {}).alpha || 1;
  B.begin = (id, o) => {
    const d = defs.get(id); if (!d) return null;
    const col = CC.parseColor(o.color || '#000');
    const t = { d, S: Math.max(1, o.size), k: o.k || 1, col, rnd: rng(o.seed || (Math.random() * 1e9) | 0), s: {}, puff: null };
    const st = { t, step: Math.max(0.75, d.step * t.S), reach: d.reach * t.S + 3, n: 0, dist: 0, left: 0, raw: [], last: null, mid: null, ang: 0, v: 0, box: null };
    t.puff = puff(col);
    if (d.init) d.init(t);
    return st;
  };
  const grow = (st, x, y) => {
    const r = st.reach, b = st.box;
    if (!b) st.box = [x - r, y - r, x + r, y + r];
    else { if (x - r < b[0]) b[0] = x - r; if (y - r < b[1]) b[1] = y - r; if (x + r > b[2]) b[2] = x + r; if (y + r > b[3]) b[3] = y + r; }
  };
  const dabAt = (st, c, x, y) => {
    const t = st.t, l = st.last || [x, y];
    const p = { x, y, px: l[0], py: l[1], a: st.ang, d: st.dist, i: st.n, v: st.v };
    t.c = c; t.p = p;
    c.save(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    try { t.d.dab(t, p); } finally { c.restore(); }
    grow(st, x, y); grow(st, l[0], l[1]);
    st.last = [x, y]; st.n++;
  };
  // walk a straight piece, leaving a dab every `step`
  const walk = (st, c, x, y) => {
    const f = st.at; if (!f) { st.at = [x, y]; dabAt(st, c, x, y); return; }
    let dx = x - f[0], dy = y - f[1], len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const ang = Math.atan2(dy, dx), ux = dx / len, uy = dy / len;
    let pos = 0;
    while (st.left + (len - pos) >= st.step) {
      const adv = st.step - st.left; pos += adv; st.dist += adv; st.left = 0;
      // turn towards the new direction a little at a time, so bristles don't flick round at corners
      let da = ang - st.ang; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      st.ang += da * (st.n < 2 ? 1 : 0.5);
      dabAt(st, c, f[0] + ux * pos, f[1] + uy * pos);
    }
    st.left += len - pos; st.dist += len - pos;
    st.at = [x, y];
  };
  // smooth the hand's points into curves (through the middles of each pair), then walk the curve
  const curve = (st, c, a, ctrl, b) => {
    const n = Math.max(1, Math.ceil((Math.hypot(ctrl[0] - a[0], ctrl[1] - a[1]) + Math.hypot(b[0] - ctrl[0], b[1] - ctrl[1])) / 3));
    for (let i = 1; i <= n; i++) { const u = i / n, v = 1 - u; walk(st, c, v * v * a[0] + 2 * v * u * ctrl[0] + u * u * b[0], v * v * a[1] + 2 * v * u * ctrl[1] + u * u * b[1]); }
  };
  B.to = (st, c, x, y) => {
    st.box = null;
    const r = st.raw;
    if (!r.length) { r.push([x, y]); walk(st, c, x, y); return st.box; }
    const prev = r[r.length - 1];
    st.v = st.v * 0.6 + Math.hypot(x - prev[0], y - prev[1]) * 0.4;
    const mid = [(prev[0] + x) / 2, (prev[1] + y) / 2];
    if (r.length === 1) walk(st, c, mid[0], mid[1]); else curve(st, c, st.mid, prev, mid);
    st.mid = mid; r.push([x, y]); if (r.length > 3) r.shift();
    return st.box;
  };
  B.end = (st, c) => {
    st.box = null;
    const r = st.raw; if (r.length > 1) walk(st, c, r[r.length - 1][0], r[r.length - 1][1]);
    return st.box;
  };

  // ---------- small pictures of each style ----------
  const shown = new Map();
  const LIGHT = '#cfeaf5', TILE = '#2a2c31';
  const path = (w, h, n = 46) => Array.from({ length: n }, (_, i) => { const u = i / (n - 1); return [w * (0.1 + u * 0.8), h * (0.52 - Math.sin(u * TAU) * 0.26)]; });
  B.preview = (id, w = 96, h = 48) => {
    const key = id + w + 'x' + h; let cv = shown.get(key); if (cv) return cv;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv = document.createElement('canvas'); cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + 'px'; cv.style.height = h + 'px';
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    c.fillStyle = TILE; c.fillRect(0, 0, w, h);
    const pts = path(w, h);
    if (defs.has(id)) {
      const d = defs.get(id), big = ['dots', 'stars', 'zigzag', 'sparkle', 'bubbles', 'fireflies', 'vine'].includes(id);
      const st = B.begin(id, { size: h * (d.reach > 2 ? 0.2 : big ? 0.3 : 0.36), color: LIGHT, k: 1, seed: 7 });
      const lay = document.createElement('canvas'); lay.width = cv.width; lay.height = cv.height; const lc = lay.getContext('2d'); lc.scale(dpr, dpr);
      for (const [x, y] of pts) B.to(st, lc, x, y); B.end(st, lc);
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = B.alpha(id); c.drawImage(lay, 0, 0); c.restore();
    } else {   // the seven plain brushes the editor draws itself
      const S = h * 0.3;
      c.strokeStyle = c.fillStyle = LIGHT; c.lineJoin = c.lineCap = 'round'; c.lineWidth = S;
      const line = () => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
      if (id === 'pencil') { c.lineWidth = Math.max(1, S * 0.18); line(); }
      else if (id === 'marker') { c.lineCap = 'square'; c.globalAlpha = 0.5; line(); }
      else if (id === 'soft') { c.shadowColor = LIGHT; c.shadowBlur = S * 0.8; c.lineWidth = S * 0.6; line(); }
      else if (id === 'glow') { c.shadowColor = LIGHT; c.shadowBlur = S * 1.2; c.lineWidth = S * 0.45; line(); }
      else if (id === 'spray') { const r = rng(3); for (const [x, y] of pts) for (let i = 0; i < 10; i++) { const a = r() * TAU, q = Math.sqrt(r()) * S * 0.8; c.fillRect(x + Math.cos(a) * q, y + Math.sin(a) * q, 1, 1); } }
      else if (id === 'nib') { const nx = S * 0.35, ny = -S * 0.35; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; c.beginPath(); c.moveTo(ax - nx, ay - ny); c.lineTo(ax + nx, ay + ny); c.lineTo(bx + nx, by + ny); c.lineTo(bx - nx, by - ny); c.closePath(); c.fill(); } }
      else line();
    }
    shown.set(key, cv);
    return cv;
  };

  return B;
})();
