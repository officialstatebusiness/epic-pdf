'use strict';
// QR codes, written for EPIC PDF from the public QR code standard (byte mode, all four
// error-correction levels, versions 1–40, automatic mask choice). Also adds a 'qr' element.

CC.QR = (() => {
  const Q = {};
  // error-correction codewords per block and number of blocks, per level (L, M, Q, H) and version (index 1–40)
  const ECC = {
    L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  };
  const BLOCKS = {
    L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  };
  const LEVEL_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  const rawModules = (v) => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; }
    return r;
  };
  const dataCodewords = (v, l) => Math.floor(rawModules(v) / 8) - ECC[l][v] * BLOCKS[l][v];
  const alignPositions = (v) => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2, size = v * 4 + 17;
    const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let p = size - 7, i = 0; i < n - 1; i++, p -= step) out.splice(1, 0, p);
    return out;
  };

  // ---------- Reed–Solomon over GF(256), polynomial 0x11D ----------
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const generator = (deg) => {
    let g = [1];
    for (let i = 0; i < deg; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); } g = next; }
    return g; // highest power first, g[0] = 1
  };
  const remainder = (data, gen) => {
    const deg = gen.length - 1, r = new Array(deg).fill(0);
    for (const b of data) { const f = b ^ r[0]; r.shift(); r.push(0); if (f) for (let i = 0; i < deg; i++) r[i] ^= mul(gen[i + 1], f); }
    return r;
  };

  // ---------- building the symbol ----------
  Q.encode = (text, level = 'M') => {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1;
    for (; v <= 40; v++) { const cap = dataCodewords(v, level) * 8, need = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8; if (need <= cap) break; }
    if (v > 40) throw new Error('Too much text for one QR code.');
    // bits
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); bytes.forEach((b) => put(b, 8));
    const capBits = dataCodewords(v, level) * 8;
    put(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    // blocks + error correction, interleaved
    const nb = BLOCKS[level][v], ecLen = ECC[level][v], raw = Math.floor(rawModules(v) / 8);
    const shortLen = Math.floor(raw / nb), nShort = nb - (raw % nb), gen = generator(ecLen);
    const blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) { const len = shortLen - ecLen + (i < nShort ? 0 : 1); const d = data.slice(k, k + len); k += len; blocks.push({ d, e: remainder(d, gen) }); }
    const out = [];
    const maxD = Math.max(...blocks.map((b) => b.d.length));
    for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
    for (let i = 0; i < ecLen; i++) for (const b of blocks) out.push(b.e[i]);
    // matrix
    const size = v * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = alignPositions(v);
    for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    const drawFormat = (mask) => {
      const d = (LEVEL_BITS[level] << 3) | mask;
      let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    drawFormat(0);
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); }
    }
    // place data in the zig-zag
    let i = 0;
    const totalBits = out.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!fn[y][x] && i < totalBits) { mod[y][x] = ((out[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    // try all masks, keep the cleanest
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const apply = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };
    const penalty = () => {
      let p = 0;
      const line = (get) => { for (let a = 0; a < size; a++) { let run = 1; for (let b = 1; b <= size; b++) { if (b < size && get(a, b) === get(a, b - 1)) run++; else { if (run >= 5) p += run - 2; run = 1; } } } };
      line((a, b) => mod[a][b]); line((a, b) => mod[b][a]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) p += 3; }
      const pat = [true, false, true, true, true, false, true];
      for (let y = 0; y < size; y++) for (let x = 0; x + 7 <= size; x++) {
        let row = true, col = true;
        for (let q = 0; q < 7; q++) { if (mod[y][x + q] !== pat[q]) row = false; if (mod[x + q][y] !== pat[q]) col = false; }
        const light = (get, s, e) => { for (let q = s; q < e; q++) { const val = get(q); if (val === undefined || val) return false; } return true; };
        if (row && (light((q) => mod[y][x + 7 + q], 0, 4) || light((q) => mod[y][x - 1 - q], 0, 4))) p += 40;
        if (col && (light((q) => (mod[x + 7 + q] || [])[y], 0, 4) || light((q) => (mod[x - 1 - q] || [])[y], 0, 4))) p += 40;
      }
      let dark = 0; for (const r of mod) for (const c of r) if (c) dark++;
      p += Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
      return p;
    };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) { apply(m); drawFormat(m); const pp = penalty(); if (pp < bestP) { bestP = pp; best = m; } apply(m); }
    apply(best); drawFormat(best);
    return { size, version: v, modules: mod };
  };

  // ---------- the QR element ----------
  const cache = new Map();
  Q.matrix = (text, level) => { const key = level + '|' + text; let m = cache.get(key); if (!m) { m = Q.encode(text, level); cache.set(key, m); if (cache.size > 40) cache.delete(cache.keys().next().value); } return m; };
  CC.make.qr = (p = {}) => Object.assign({
    id: CC.uid('q'), kind: 'qr', name: 'QR code', x: 0, y: 0, w: 220, h: 220, rot: 0, opacity: 1, blend: 'source-over', locked: false, hidden: false, group: null, shadow: null, flipX: false, flipY: false,
    text: 'https://example.com', level: 'M', fg: '#17181d', bg: '#ffffff', quiet: 2, round: false,
  }, p);
  CC.R.kinds.qr = (ctx, n) => {
    let m;
    try { m = Q.matrix(n.text || ' ', n.level || 'M'); } catch (e) { ctx.fillStyle = '#d62828'; ctx.fillRect(0, 0, n.w, n.h); return; }
    const q = n.quiet ?? 2, cells = m.size + q * 2, s = Math.min(n.w, n.h) / cells;
    if (n.bg) { ctx.fillStyle = n.bg; ctx.fillRect(0, 0, n.w, n.h); }
    ctx.fillStyle = n.fg || '#000';
    ctx.beginPath();
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.modules[y][x]) {
      const px = (x + q) * s, py = (y + q) * s;
      if (n.round) { ctx.moveTo(px + s, py + s / 2); ctx.arc(px + s / 2, py + s / 2, s * 0.48, 0, Math.PI * 2); } else ctx.rect(px - 0.02, py - 0.02, s + 0.04, s + 0.04);
    }
    ctx.fill();
  };
  Q.dialog = async (node) => {
    const n = node || null;
    let kind = 'link', vals = { link: n ? n.text : 'https://', text: '', ssid: '', pass: '', sec: 'WPA', name: '', phone: '', email: '', subject: '' }, level = n ? n.level : 'M', fg = n ? n.fg : '#17181d', bg = n ? n.bg : '#ffffff', round = n ? !!n.round : false;
    const prev = CC.el('canvas', { width: 320, height: 320, class: 'qrprev' });
    const build = () => kind === 'link' ? vals.link : kind === 'text' ? vals.text : kind === 'wifi' ? `WIFI:T:${vals.sec};S:${vals.ssid.replace(/([\\;,:"])/g, '\\$1')};P:${vals.pass.replace(/([\\;,:"])/g, '\\$1')};;` : kind === 'contact' ? `MECARD:N:${vals.name};TEL:${vals.phone};EMAIL:${vals.email};;` : kind === 'email' ? `mailto:${vals.email}${vals.subject ? '?subject=' + encodeURIComponent(vals.subject) : ''}` : `tel:${vals.phone}`;
    const redraw = () => { const x = prev.getContext('2d'); x.clearRect(0, 0, 320, 320); CC.R.kinds.qr(x, { text: build() || ' ', level, fg, bg, w: 320, h: 320, quiet: 2, round }); };
    const body = CC.el('div');
    const inp = (k, ph, type = 'text') => CC.el('input', { class: 'wide-in', type, value: vals[k], placeholder: ph, oninput: (e) => { vals[k] = e.target.value; redraw(); } });
    const draw = () => {
      body.innerHTML = '';
      const h = CC.UI.h;
      body.append(h.seg([['link', 'Link'], ['text', 'Text'], ['wifi', 'Wi-Fi'], ['contact', 'Contact'], ['email', 'Email'], ['phone', 'Phone']], kind, (v) => { kind = v; draw(); }));
      if (kind === 'link') body.append(inp('link', 'https://…'));
      if (kind === 'text') body.append(inp('text', 'Any text'));
      if (kind === 'wifi') body.append(inp('ssid', 'Network name'), inp('pass', 'Password'), h.row('Security', h.sel([['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'None']], vals.sec, (v) => { vals.sec = v; redraw(); })));
      if (kind === 'contact') body.append(inp('name', 'Name'), inp('phone', 'Phone'), inp('email', 'Email'));
      if (kind === 'email') body.append(inp('email', 'name@example.com'), inp('subject', 'Subject (optional)'));
      if (kind === 'phone') body.append(inp('phone', '+1 555 0100'));
      body.append(h.row('Error fix', h.seg([['L', 'Low'], ['M', 'Medium'], ['Q', 'High'], ['H', 'Max']], level, (v) => { level = v; redraw(); })),
        h.row('Colours', h.colorBtn(fg, (c) => { fg = c; redraw(); }), h.colorBtn(bg, (c) => { bg = c; redraw(); }, true)), h.check('Round dots', round, (v) => { round = v; redraw(); }), prev,
        CC.el('p', { class: 'hint' }, 'Keep strong contrast (dark dots on a light background) so every phone can read it.'));
      redraw();
    };
    draw();
    const r = await CC.UI.h.modal(n ? 'Edit QR code' : 'QR code', body, [['Cancel', null], [n ? 'Update' : 'Add to page', 'ok', 'accent']]);
    if (r !== 'ok') return;
    const text = build();
    try { Q.encode(text, level); } catch (e) { return CC.toast(e.message); }
    if (n) { Object.assign(n, { text, level, fg, bg, round }); CC.E.commit(); return; }
    const p = CC.E.activePage(), s = Math.round(Math.min(p.w, p.h) * 0.25);
    CC.E.add(CC.make.qr({ text, level, fg, bg, round, w: s, h: s }), p, true, true);
  };
  return Q;
})();
