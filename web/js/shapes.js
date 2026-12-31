'use strict';
// Shape and icon library. Every outline lives in a 100×100 box using absolute
// M/L/C/Q/Z commands only, then gets stretched to the element's real size.

(() => {
  const poly = (n, inner = 0, rot = -90) => {
    const pts = [], total = inner ? n * 2 : n;
    for (let i = 0; i < total; i++) {
      const a = ((rot + (360 / total) * i) * Math.PI) / 180;
      const r = inner && i % 2 ? inner : 50;
      pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
    }
    return 'M' + pts.join(' L') + ' Z';
  };
  // circle made of four cubic arcs (k = 0.5523)
  const circ = (cx, cy, r) => {
    const k = r * 0.5523;
    return `M${cx} ${cy - r} C${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} C${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} C${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} C${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} Z`;
  };

  CC.SHAPES = {
    rect: { label: 'Square', d: 'M0 0 L100 0 L100 100 L0 100 Z' },
    rounded: { label: 'Rounded', d: 'M0 0 L100 0 L100 100 L0 100 Z', radius: 18 },
    ellipse: { label: 'Circle', d: circ(50, 50, 50) },
    triangle: { label: 'Triangle', d: 'M50 0 L100 100 L0 100 Z' },
    rtriangle: { label: 'Corner triangle', d: 'M0 0 L100 100 L0 100 Z' },
    diamond: { label: 'Diamond', d: 'M50 0 L100 50 L50 100 L0 50 Z' },
    pentagon: { label: 'Pentagon', d: poly(5) },
    hexagon: { label: 'Hexagon', d: poly(6, 0, 0) },
    octagon: { label: 'Octagon', d: poly(8, 0, -67.5) },
    star: { label: 'Star', d: poly(5, 20) },
    star8: { label: 'Burst', d: poly(12, 36) },
    sparkle: { label: 'Sparkle', d: 'M50 0 C54 34 66 46 100 50 C66 54 54 66 50 100 C46 66 34 54 0 50 C34 46 46 34 50 0 Z' },
    heart: { label: 'Heart', d: 'M50 92 C20 70 0 52 0 30 C0 12 14 0 29 0 C39 0 46 6 50 14 C54 6 61 0 71 0 C86 0 100 12 100 30 C100 52 80 70 50 92 Z' },
    arrow: { label: 'Arrow block', d: 'M0 34 L60 34 L60 8 L100 50 L60 92 L60 66 L0 66 Z' },
    chevron: { label: 'Chevron', d: 'M0 0 L64 0 L100 50 L64 100 L0 100 L36 50 Z' },
    plus: { label: 'Plus', d: 'M36 0 L64 0 L64 36 L100 36 L100 64 L64 64 L64 100 L36 100 L36 64 L0 64 L0 36 L36 36 Z' },
    bubble: { label: 'Speech bubble', d: 'M10 0 L90 0 Q100 0 100 10 L100 62 Q100 72 90 72 L42 72 L18 96 L22 72 L10 72 Q0 72 0 62 L0 10 Q0 0 10 0 Z' },
    cloud: { label: 'Cloud', d: 'M24 86 C10 86 0 76 0 63 C0 51 9 42 21 41 C22 25 35 13 51 13 C64 13 75 21 79 33 C91 34 100 44 100 57 C100 73 88 86 72 86 Z' },
    blob: { label: 'Blob', d: 'M52 2 C74 0 96 14 98 38 C100 60 88 70 84 82 C78 98 54 100 36 96 C14 92 0 76 2 54 C4 34 14 30 22 18 C30 6 40 3 52 2 Z' },
    moon: { label: 'Moon', d: 'M62 4 C38 8 22 28 22 52 C22 76 42 96 66 96 C78 96 88 92 96 84 C90 86 84 87 78 87 C52 87 32 67 32 42 C32 26 44 10 62 4 Z' },
    bolt: { label: 'Bolt', d: 'M58 0 L16 56 L46 56 L38 100 L84 40 L54 40 Z' },
    drop: { label: 'Drop', d: 'M50 0 C50 0 14 44 14 64 C14 84 30 100 50 100 C70 100 86 84 86 64 C86 44 50 0 50 0 Z' },
    arch: { label: 'Arch', d: 'M0 100 L0 50 C0 22 22 0 50 0 C78 0 100 22 100 50 L100 100 Z' },
    half: { label: 'Half circle', d: 'M0 100 C0 45 22 0 50 0 C78 0 100 45 100 100 Z' },
    parallel: { label: 'Slant', d: 'M24 0 L100 0 L76 100 L0 100 Z' },
    trapezoid: { label: 'Trapezoid', d: 'M22 0 L78 0 L100 100 L0 100 Z' },
    ribbon: { label: 'Ribbon', d: 'M0 20 L100 20 L86 50 L100 80 L0 80 L14 50 Z' },
    ring: { label: 'Ring', d: circ(50, 50, 50) + ' ' + circ(50, 50, 32), evenodd: true },
    tag: { label: 'Tag', d: 'M0 0 L72 0 L100 50 L72 100 L0 100 Z' },
    shield: { label: 'Badge', d: 'M50 0 L96 14 L96 48 C96 74 76 92 50 100 C24 92 4 74 4 48 L4 14 Z' },
  };

  // Line icons (drawn with a stroke). Each is an original outline in the same 100×100 box.
  CC.ICONS = {
    check: 'M14 52 L40 76 L86 24',
    close: 'M20 20 L80 80 M80 20 L20 80',
    home: 'M10 48 L50 12 L90 48 M22 38 L22 88 L78 88 L78 38 M42 88 L42 62 L58 62 L58 88',
    mail: 'M8 22 L92 22 L92 80 L8 80 Z M8 24 L50 56 L92 24',
    pin: 'M50 94 C36 76 18 58 18 38 C18 20 32 6 50 6 C68 6 82 20 82 38 C82 58 64 76 50 94 Z M50 26 C57 26 62 31 62 38 C62 45 57 50 50 50 C43 50 38 45 38 38 C38 31 43 26 50 26 Z',
    phone: 'M30 8 L42 32 L32 42 C38 56 46 64 58 70 L68 60 L92 72 L86 90 C50 92 10 52 12 14 Z',
    clock: circ(50, 50, 42) + ' M50 22 L50 50 L70 62',
    calendar: 'M10 18 L90 18 L90 90 L10 90 Z M10 38 L90 38 M30 6 L30 28 M70 6 L70 28 M26 56 L38 56 M46 56 L58 56 M66 56 L78 56 M26 72 L38 72 M46 72 L58 72',
    search: circ(42, 42, 30) + ' M64 64 L92 92',
    user: circ(50, 32, 20) + ' M14 94 C14 72 30 58 50 58 C70 58 86 72 86 94',
    heart: 'M50 88 C22 68 6 52 6 32 C6 16 18 8 30 8 C40 8 46 14 50 22 C54 14 60 8 70 8 C82 8 94 16 94 32 C94 52 78 68 50 88 Z',
    star: poly(5, 20),
    sun: circ(50, 50, 20) + ' M50 4 L50 18 M50 82 L50 96 M4 50 L18 50 M82 50 L96 50 M17 17 L27 27 M73 73 L83 83 M17 83 L27 73 M73 27 L83 17',
    moon: 'M66 8 C44 12 28 30 28 52 C28 76 46 94 70 94 C80 94 88 90 94 84 C88 86 82 86 78 86 C54 86 36 66 36 42 C36 28 48 14 66 8 Z',
    bolt: 'M58 4 L18 56 L46 56 L38 96 L82 40 L54 40 Z',
    leaf: 'M14 88 C14 40 40 12 90 10 C90 60 62 86 14 88 Z M14 88 L62 40',
    music: 'M36 76 L36 18 L84 8 L84 66 M36 30 L84 20 ' + circ(26, 76, 11) + ' ' + circ(74, 66, 11),
    camera: 'M8 30 L28 30 L36 16 L64 16 L72 30 L92 30 L92 84 L8 84 Z ' + circ(50, 56, 17),
    gift: 'M10 34 L90 34 L90 52 L10 52 Z M16 52 L16 92 L84 92 L84 52 M50 34 L50 92 M50 34 C40 14 20 14 24 28 C26 34 40 34 50 34 C60 34 74 34 76 28 C80 14 60 14 50 34',
    cart: 'M4 12 L20 12 L32 66 L84 66 L94 28 L24 28 ' + circ(38, 84, 7) + ' ' + circ(78, 84, 7),
    smile: circ(50, 50, 42) + ' M32 60 C40 72 60 72 68 60 M36 38 L36 42 M64 38 L64 42',
    flag: 'M18 94 L18 8 M18 10 C40 0 52 22 82 10 L82 56 C52 68 40 46 18 56',
    bell: 'M50 8 C30 8 22 26 22 44 L22 64 L12 76 L88 76 L78 64 L78 44 C78 26 70 8 50 8 Z M40 86 C42 94 58 94 60 86',
    chat: 'M10 14 L90 14 L90 68 L44 68 L22 88 L26 68 L10 68 Z',
    lock: 'M18 44 L82 44 L82 92 L18 92 Z M30 44 L30 30 C30 16 40 8 50 8 C60 8 70 16 70 30 L70 44',
    globe: circ(50, 50, 42) + ' M8 50 L92 50 M50 8 C30 30 30 70 50 92 C70 70 70 30 50 8',
    trophy: 'M28 10 L72 10 L72 40 C72 54 62 62 50 62 C38 62 28 54 28 40 Z M28 18 L12 18 C12 34 18 40 28 42 M72 18 L88 18 C88 34 82 40 72 42 M50 62 L50 78 M32 90 L68 90 L64 78 L36 78 Z',
    play: circ(50, 50, 42) + ' M40 32 L68 50 L40 68 Z',
    download: 'M50 10 L50 66 M28 46 L50 68 L72 46 M14 78 L14 90 L86 90 L86 78',
    pencil: 'M14 86 L20 64 L70 14 L86 30 L36 80 Z M60 24 L76 40',
    coffee: 'M14 34 L72 34 L66 88 L20 88 Z M72 44 C90 42 90 66 70 66 M30 8 C26 16 34 18 30 26 M46 8 C42 16 50 18 46 26',
    plane: 'M8 54 L92 14 L66 90 L48 62 Z M48 62 L92 14',
    paw: circ(50, 66, 18) + ' ' + circ(22, 42, 9) + ' ' + circ(78, 42, 9) + ' ' + circ(36, 20, 9) + ' ' + circ(64, 20, 9),
    flower: circ(50, 50, 10) + ' ' + circ(50, 22, 16) + ' ' + circ(78, 50, 16) + ' ' + circ(50, 78, 16) + ' ' + circ(22, 50, 16),
  };

  // ---- path parsing ----
  const cache = new Map();
  CC.parsePath = (d) => {
    if (cache.has(d)) return cache.get(d);
    const toks = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
    const out = [];
    let i = 0;
    const need = { M: 2, L: 2, C: 6, Q: 4, Z: 0 };
    let cmd = 'M';
    while (i < toks.length) {
      if (/[MLCQZ]/i.test(toks[i])) cmd = toks[i++].toUpperCase();
      const n = need[cmd];
      const seg = [cmd];
      for (let k = 0; k < n; k++) seg.push(parseFloat(toks[i++]));
      out.push(seg);
      if (cmd === 'M') cmd = 'L';
      if (cmd === 'Z' && n === 0 && i < toks.length && !/[MLCQZ]/i.test(toks[i])) i++;
    }
    cache.set(d, out);
    return out;
  };

  // scale 0..100 commands into w×h
  CC.scaleCmds = (cmds, w, h) => {
    const sx = w / 100, sy = h / 100;
    return cmds.map((c) => {
      const o = [c[0]];
      for (let k = 1; k < c.length; k++) o.push(c[k] * (k % 2 ? sx : sy));
      return o;
    });
  };

  CC.cmdsToPath2D = (cmds) => {
    const p = new Path2D();
    for (const c of cmds) {
      if (c[0] === 'M') p.moveTo(c[1], c[2]);
      else if (c[0] === 'L') p.lineTo(c[1], c[2]);
      else if (c[0] === 'C') p.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
      else if (c[0] === 'Q') p.quadraticCurveTo(c[1], c[2], c[3], c[4]);
      else p.closePath();
    }
    return p;
  };

  CC.cmdsToD = (cmds) => cmds.map((c) => c[0] + c.slice(1).map((v) => CC.round(v, 2)).join(' ')).join(' ');

  // rounded rectangle as commands
  CC.roundRectCmds = (w, h, r) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    if (!r) return [['M', 0, 0], ['L', w, 0], ['L', w, h], ['L', 0, h], ['Z']];
    const k = r * 0.4477;
    return [
      ['M', r, 0], ['L', w - r, 0], ['C', w - k, 0, w, k, w, r], ['L', w, h - r], ['C', w, h - k, w - k, h, w - r, h],
      ['L', r, h], ['C', k, h, 0, h - k, 0, h - r], ['L', 0, r], ['C', 0, k, k, 0, r, 0], ['Z'],
    ];
  };

  // Smooth curve through points (Catmull–Rom turned into cubic Béziers).
  CC.ptsCmds = (pts, w, h, closed, smooth) => {
    const P = pts.map(([x, y]) => [x * w, y * h]);
    if (!P.length) return [];
    const out = [['M', P[0][0], P[0][1]]];
    const n = P.length;
    if (!smooth || n < 3) {
      for (let i = 1; i < n; i++) out.push(['L', P[i][0], P[i][1]]);
    } else {
      const get = (i) => (closed ? P[(i + n) % n] : P[CC.clamp(i, 0, n - 1)]);
      const segs = closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
        out.push(['C', p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]]);
      }
    }
    if (closed) out.push(['Z']);
    return out;
  };

  // The outline of any element (in its own w×h space). Used for drawing, masks and SVG.
  // Outlines that came with a document are remembered only a few hundred at a time: the list must not grow with every
  // file that is opened (the built-in outlines above are few and stay).
  const own = new Map();
  const ownPath = (d) => {
    let c = own.get(d);
    if (!c) { if (own.size >= 400) own.clear(); const keep = cache.get(d); c = CC.parsePath(d); if (!keep) cache.delete(d); own.set(d, c); }
    return c;
  };
  CC.outlineCmds = (n, key) => {
    key = key || n.shape;
    if (n.kind === 'path') return CC.ptsCmds(n.pts, n.w, n.h, n.closed, n.smooth);
    if (key === 'rect' || key === 'rounded' || !key) {
      const r = n.radius != null ? n.radius : key === 'rounded' ? Math.min(n.w, n.h) * 0.18 : 0;
      return CC.roundRectCmds(n.w, n.h, r);
    }
    if (key.startsWith('icon:')) return CC.scaleCmds(CC.parsePath(CC.ICONS[key.slice(5)] || ''), n.w, n.h);
    if (key === 'custom' && n.d) return CC.scaleCmds(ownPath(n.d), n.w, n.h);   // a form of its own (from an opened PDF)
    const s = CC.SHAPES[key] || CC.SHAPES.rect;
    return CC.scaleCmds(CC.parsePath(s.d), n.w, n.h);
  };

  // Ramer–Douglas–Peucker simplification for freehand strokes
  CC.simplify = (pts, tol) => {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      let best = -1, bi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
        if (d > best) { best = d; bi = i; }
      }
      if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
})();
