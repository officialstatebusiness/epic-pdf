'use strict';
// EPIC PDF 2.6: thirty more tools, most of them here.
//   Arrange: arrange in a circle, copies around a centre, grid of copies, mirror copy, swap places, shuffle places,
//            hand-placed tilt.
//   Make:    name seal, key-fret page border, product barcode (EAN-13), month calendar, word cloud, big symbol,
//            placeholder text, palette card, the lacquer & gold palette, copy the colour code, and nine lucky-motif
//            graphics (Shapes & graphics ▸ Lucky motifs).
//   Pages:   remove blank pages, a notes page after every page.
//   Write:   most-used words, tidy spaces, remove empty lines, today's date, divider, placeholder text, copy all as
//            plain text.
//   Start screen: a tip each time it opens.
// Elsewhere: the slideshow spotlight and break screen (present.js), following the computer's light or dark setting
// (ui.js and the desktop apps), the Make menu button (index.html).
// Everything is built from ordinary shapes, lines, paths and text, so every piece stays editable. Nothing goes online.

CC.Lucky = (() => {
  const L = {};
  const el = CC.el, E = () => CC.E, U = () => CC.UI;
  const RED = '#c8102e', GOLD = '#e8b04a', INK = '#1a1214', CREAM = '#fbf3e2';
  const TAU = Math.PI * 2;

  // ---------- helpers ----------
  const S = (o) => CC.make.shape(o), LN = (o) => CC.make.line(o), PA = (o) => CC.make.path(o);
  const T = (o) => { const t = CC.make.text(Object.assign({ wrap: false }, o)); CC.R.fitText(t); return t; };
  const centre = (n) => [n.x + n.w / 2, n.y + n.h / 2];
  const setCentre = (n, cx, cy) => { n.x = cx - n.w / 2; n.y = cy - n.h / 2; };
  const movable = () => E().selNodes().filter((n) => !n.locked);
  const need = (k, msg) => { const s = movable(); if (s.length < k) { CC.toast(msg); return null; } return s; };
  const done = (ids) => { const ed = E(); if (ids) ed.select(ids); ed.commit(); ed.emit('select'); };
  // copies with new ids; each copy keeps its own inner groups
  const fresh = (nodes) => { const m = {}; return CC.clone(nodes).map((n) => { n.id = CC.uid(n.kind[0]); if (n.group) n.group = m[n.group] || (m[n.group] = CC.uid('g')); return n; }); };
  // turn pieces round a point (their places and their own angle)
  const turn = (items, cx, cy, deg) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    for (const n of items) { const [x, y] = centre(n), dx = x - cx, dy = y - cy; setCentre(n, cx + dx * c - dy * s, cy + dx * s + dy * c); n.rot = (((n.rot || 0) + deg) % 360 + 360) % 360; }
    return items;
  };
  // a path from points in page units (the path keeps them as 0–1 inside its box)
  const poly = (pts, o) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1), ox = x0 - (w - (x1 - x0)) / 2, oy = y0 - (h - (y1 - y0)) / 2;
    return PA(Object.assign({ x: ox, y: oy, w, h, pts: pts.map(([x, y]) => [(x - ox) / w, (y - oy) / h]), closed: false, smooth: true, fill: null }, o));
  };
  const spiral = (cx, cy, r0, r1, a0, turns, dir, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const f = i / n, a = a0 + dir * f * turns * TAU, r = r0 + (r1 - r0) * f; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  // put pieces made anywhere into the middle of the page as one group, and select them
  const place = (items, name, at) => {
    const ed = E(), p = ed.activePage(), bb = CC.aabb(items), [cx, cy] = at || [p.w / 2, p.h / 2];
    const g = items.length > 1 ? CC.uid('g') : null;
    for (const n of items) { n.x += cx - (bb.x + bb.w / 2); n.y += cy - (bb.y + bb.h / 2); n.group = g; if (name && !n.name) n.name = name; p.items.push(n); }
    ed.page = p.id; ed.setTool('select'); done(items.map((n) => n.id));
    return items;
  };
  const ask = async (title, body, ok = 'Make it') => (await U().modal(title, body, [['Cancel', null], [ok, 'ok', 'accent']])) === 'ok';
  const unit = () => { const p = E().activePage(); return Math.min(p.w, p.h); };
  const pal = () => E().doc.palette || [];
  const inkCol = () => pal().find((c) => CC.luma(c) < 0.3) || INK;
  const accent = () => pal().find((c) => CC.luma(c) >= 0.2 && CC.luma(c) <= 0.75) || RED;
  // copy words: the modern clipboard where it is allowed, otherwise the classic way (needs the click that asked)
  L.copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* not allowed here */ }
    const ta = el('textarea', { style: { position: 'fixed', left: '-9999px', top: '0' } }); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove(); return ok;
  };

  // ======================= ARRANGE =======================
  // 1. arrange in a circle: the selected things are set evenly round a circle, first one at the top
  L.circle = () => {
    const s = need(3, 'Select three or more things to arrange in a circle.'); if (!s) return;
    const bb = CC.aabb(s), cx = bb.x + bb.w / 2, cy = bb.y + bb.h / 2;
    const span = s.reduce((a, n) => a + Math.max(n.w, n.h), 0);
    const r = Math.max(Math.min(bb.w, bb.h) / 2, (span * 1.15) / TAU, 40);
    s.forEach((n, i) => { const a = -Math.PI / 2 + (i / s.length) * TAU; setCentre(n, cx + r * Math.cos(a), cy + r * Math.sin(a)); });
    done(); CC.toast(`Arranged ${s.length} things in a circle.`);
  };
  // 2. copies around a centre: one petal becomes a flower, one ray a sun
  L.around = async () => {
    const s = need(1, 'Select what to repeat first (a petal, a shape, a word).'); if (!s) return;
    const p = E().activePage(), bb = CC.aabb(s), sc = [bb.x + bb.w / 2, bb.y + bb.h / 2];
    const near = Math.hypot(sc[0] - p.w / 2, sc[1] - p.h / 2) < Math.max(bb.w, bb.h) * 0.6;
    const pivot = near ? [sc[0], sc[1] + Math.max(bb.w, bb.h)] : [p.w / 2, p.h / 2];
    let count = 8;
    const h = U().h;
    if (!(await ask('Copies around a centre', el('div', {}, h.row('How many in all', h.num(count, (v) => (count = v), { min: 2, max: 72 })),
      el('p', { class: 'hint' }, near ? 'They turn round a point just below the selection.' : 'They turn round the middle of the page.'))))) return;
    count = CC.clamp(Math.round(count) || 8, 2, 72);
    const g = CC.uid('g'), made = [];
    s.forEach((n) => (n.group = g));
    for (let k = 1; k < count; k++) for (const n of turn(fresh(s), pivot[0], pivot[1], (k * 360) / count)) { n.group = g; made.push(n); }
    p.items.push(...made); done(s.concat(made).map((n) => n.id));
  };
  // 3. grid of copies (step and repeat): rows × columns with a gap
  L.grid = async () => {
    const s = need(1, 'Select what to repeat first.'); if (!s) return;
    let rows = 3, cols = 3, gap = Math.round(unit() * 0.02);
    const h = U().h;
    if (!(await ask('Grid of copies', el('div', { class: 'grid2' }, h.row('Rows', h.num(rows, (v) => (rows = v), { min: 1, max: 30 })), h.row('Columns', h.num(cols, (v) => (cols = v), { min: 1, max: 30 })), h.row('Gap', h.num(gap, (v) => (gap = v))))))) return;
    rows = CC.clamp(Math.round(rows) || 1, 1, 30); cols = CC.clamp(Math.round(cols) || 1, 1, 30); gap = +gap || 0;
    if (rows * cols < 2) return;
    const bb = CC.aabb(s), made = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (!r && !c) continue;
      for (const n of fresh(s)) { n.x += c * (bb.w + gap); n.y += r * (bb.h + gap); made.push(n); }
    }
    E().activePage().items.push(...made); done(s.concat(made).map((n) => n.id));
    CC.toast(`Made ${made.length ? rows * cols - 1 : 0} copies.`);
  };
  // 4. mirror copy: a flipped twin to the right, for symmetrical layouts. Words stay readable (they move, not flip).
  L.mirror = () => {
    const s = need(1, 'Select what to mirror first.'); if (!s) return;
    const bb = CC.aabb(s), axis = bb.x + bb.w, made = fresh(s);
    for (const n of made) { const [x, y] = centre(n); setCentre(n, 2 * axis - x, y); if (n.kind !== 'text') n.flipX = !n.flipX; n.rot = (360 - (n.rot || 0)) % 360; }
    E().activePage().items.push(...made); done(made.map((n) => n.id));
  };
  // 5. swap the places of two things
  L.swap = () => {
    const s = movable(); if (s.length !== 2) return CC.toast('Select exactly two things to swap their places.');
    const [a, b] = s, ca = centre(a), cb = centre(b); setCentre(a, cb[0], cb[1]); setCentre(b, ca[0], ca[1]); done();
  };
  // 6. shuffle the places of the selected things (never leaves them all where they were)
  L.shuffle = () => {
    const s = need(2, 'Select two or more things to shuffle.'); if (!s) return;
    const spots = s.map(centre); let order;
    do { order = spots.map((_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } } while (order.every((v, i) => v === i));
    s.forEach((n, i) => setCentre(n, spots[order[i]][0], spots[order[i]][1])); done();
  };
  // 7. hand-placed tilt: each one turns a few degrees, like photos laid on a table
  L.tilt = () => {
    const s = need(1, 'Select what to tilt first.'); if (!s) return;
    s.forEach((n) => { n.rot = (((n.rot || 0) + (Math.random() * 2 - 1) * 6) % 360 + 360) % 360; });
    done(); CC.toast('Tilted a little. Press again for another mix.');
  };

  // ======================= MAKE =======================
  // 8. name seal: up to four letters in a red square, stamped a little crooked
  L.seal = async () => {
    const i = el('input', { class: 'wide-in', maxlength: 4, placeholder: 'AB' });
    if (!(await ask('Name seal', el('div', {}, el('p', { class: 'hint' }, 'Up to four letters or numbers, such as your initials.'), i)))) return;
    const txt = i.value.replace(/\s+/g, '').toUpperCase().slice(0, 4);
    if (!txt) return;
    const u = unit() * 0.22, lines = txt.length <= 2 ? txt : txt.slice(0, 2) + '\n' + txt.slice(2);
    const t = T({ text: lines, font: 'Georgia', weight: 700, size: u * (txt.length === 1 ? 0.62 : txt.length === 2 ? 0.4 : 0.34), color: CREAM, align: 'center', lh: 1 });
    setCentre(t, u / 2, u / 2);
    const items = [S({ shape: 'rounded', x: 0, y: 0, w: u, h: u, radius: u * 0.06, fill: RED }),
      S({ shape: 'rounded', x: u * 0.07, y: u * 0.07, w: u * 0.86, h: u * 0.86, radius: u * 0.03, fill: null, stroke: CREAM, strokeW: Math.max(2, u * 0.025) }), t];
    place(turn(items, u / 2, u / 2, -4), 'Name seal');
  };
  // 9. key-fret page border: a double frame with key-fret hooks in the corners, behind everything on the page
  L.border = async () => {
    let col = RED;
    const h = U().h, choice = h.sel([[RED, 'Red'], [GOLD, 'Gold'], [INK, 'Ink'], [accent(), 'Palette colour']], col, (v) => (col = v));
    if (!(await ask('Key-fret page border', el('div', {}, h.row('Colour', choice))))) return;
    const ed = E(), p = ed.activePage(), m = Math.min(p.w, p.h), ins = m * 0.04, sw = Math.max(2, m * 0.006), k = m * 0.085, i2 = ins + sw * 3;
    const items = [S({ shape: 'rect', x: ins, y: ins, w: p.w - 2 * ins, h: p.h - 2 * ins, fill: null, stroke: col, strokeW: sw * 1.6 }),
      S({ shape: 'rect', x: i2, y: i2, w: p.w - 2 * i2, h: p.h - 2 * i2, fill: null, stroke: col, strokeW: sw * 0.6 })];
    const A = [[0.05, 0.85], [0.05, 0.05], [0.85, 0.05]], B = [[0.3, 0.6], [0.3, 0.3], [0.6, 0.3], [0.6, 0.48]], o = ins + sw * 6;
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const x = fx ? p.w - o - k : o, y = fy ? p.h - o - k : o, f = (pts) => pts.map(([a, b]) => [x + (fx ? 1 - a : a) * k, y + (fy ? 1 - b : b) * k]);
      items.push(poly(f(A), { smooth: false, stroke: col, strokeW: sw }), poly(f(B), { smooth: false, stroke: col, strokeW: sw }));
    }
    const g = CC.uid('g'); items.forEach((n) => { n.group = g; n.name = 'Page border'; });
    p.items.unshift(...items); ed.page = p.id; done(items.map((n) => n.id));
  };
  // 10. product barcode, EAN-13 (the 13-digit kind printed on shop goods). The pattern follows the public standard.
  const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const EAN_FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  L.eanCheck = (d12) => { let s = 0; for (let i = 0; i < 12; i++) s += +d12[i] * (i % 2 ? 3 : 1); return (10 - (s % 10)) % 10; };
  L.eanBits = (code) => {
    const d = code.split('').map(Number), par = EAN_FIRST[d[0]];
    const R = (n) => EAN_L[n].replace(/./g, (c) => (c === '0' ? '1' : '0')), G = (n) => R(n).split('').reverse().join('');
    let b = '101';
    for (let i = 1; i <= 6; i++) b += par[i - 1] === 'L' ? EAN_L[d[i]] : G(d[i]);
    b += '01010';
    for (let i = 7; i <= 12; i++) b += R(d[i]);
    return b + '101';
  };
  L.barcode = async (given) => {
    let raw = given;
    if (raw == null) raw = await U().prompt('Product barcode: 12 or 13 digits', '');
    if (raw == null) return;
    let code = String(raw).replace(/\D/g, '');
    if (code.length === 12) code += L.eanCheck(code);
    else if (code.length === 13) { const c = L.eanCheck(code); if (+code[12] !== c) return CC.toast(`The last digit should be ${c}. Please check the number.`, 5000); }
    else return CC.toast('A product barcode (EAN-13) has 12 or 13 digits.');
    const bits = L.eanBits(code), mw = (unit() * 0.5) / 95, H = mw * 60, guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
    const items = [S({ shape: 'rect', x: -mw * 11, y: -mw * 4, w: mw * 113, h: H + mw * 18, fill: '#ffffff', name: 'Barcode background' })];
    for (let i = 0; i < 95;) {
      if (bits[i] !== '1') { i++; continue; }
      let j = i; while (j < 95 && bits[j] === '1') j++;
      items.push(S({ shape: 'rect', x: i * mw, y: 0, w: (j - i) * mw, h: guard.has(i) ? H + mw * 5 : H, fill: '#000000' }));
      i = j;
    }
    const num = (text, cx) => { const t = T({ text, font: 'Avenir Next', weight: 500, size: mw * 9, color: '#000000', ls: mw * 1.4 }); setCentre(t, cx, H + mw * 6); return t; };
    items.push(num(code[0], -mw * 5.5), num(code.slice(1, 7), mw * 24), num(code.slice(7), mw * 71));
    place(items, 'Barcode ' + code);
    return code;
  };
  // 11. month calendar: the month's name, the weekdays and the dates, in the app's language
  L.calendar = async (preset) => {
    const now = new Date(), lang = (CC.T && CC.T.lang) || 'en';
    let y = now.getFullYear(), m = now.getMonth(), mon = lang === 'en' ? '0' : '1';
    if (!preset) {
      const h = U().h, names = Array.from({ length: 12 }, (_, i) => [String(i), new Date(2026, i, 1).toLocaleDateString(lang, { month: 'long' })]);
      const body = el('div', { class: 'grid2' }, h.row('Month', h.sel(names, String(m), (v) => (m = +v))), h.row('Year', h.num(y, (v) => (y = v), { min: 1900, max: 2200 })),
        h.row('Weeks start on', h.sel([['0', new Date(2026, 0, 4).toLocaleDateString(lang, { weekday: 'long' })], ['1', new Date(2026, 0, 5).toLocaleDateString(lang, { weekday: 'long' })]], mon, (v) => (mon = v))));
      if (!(await ask('Month calendar', body))) return;
    } else ({ y, m, mon } = preset);
    y = CC.clamp(Math.round(y) || now.getFullYear(), 1900, 2200);
    const p = E().activePage(), first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), lead = (first.getDay() - (+mon) + 7) % 7;
    const rows = Math.ceil((lead + days) / 7);
    let cell = p.w * 0.8 / 7;
    const rowH = () => cell * 0.78, total = () => cell * 0.9 + cell * 0.45 + rows * rowH();
    if (total() > p.h * 0.86) cell *= (p.h * 0.86) / total();
    const ink = inkCol(), acc = accent(), items = [];
    const title = T({ text: first.toLocaleDateString(lang, { month: 'long', year: 'numeric' }), font: 'Georgia', weight: 700, size: cell * 0.42, color: ink });
    title.x = 0; title.y = 0; items.push(title);
    const top = cell * 0.9;
    for (let c = 0; c < 7; c++) {
      const wd = new Date(2026, 0, 4 + ((c + (+mon)) % 7)).toLocaleDateString(lang, { weekday: 'short' });
      const t = T({ text: wd, font: 'Avenir Next', weight: 700, size: cell * 0.17, color: acc, upper: true, ls: cell * 0.01 });
      t.x = c * cell + cell * 0.08; t.y = top; items.push(t);
    }
    const gridTop = top + cell * 0.45, sw = Math.max(1, cell * 0.012);
    for (let r = 0; r <= rows; r++) items.push(LN({ x: 0, y: gridTop + r * rowH() - 3, w: cell * 7, h: 6, stroke: CC.withAlpha(ink, r ? 0.25 : 0.6), strokeW: r ? sw : sw * 2, round: false }));
    for (let d = 1; d <= days; d++) {
      const k = lead + d - 1, c = k % 7, r = Math.floor(k / 7), weekday = (c + (+mon)) % 7;
      const t = T({ text: String(d), font: 'Avenir Next', weight: 600, size: cell * 0.24, color: weekday === 0 ? acc : ink });
      t.x = c * cell + cell * 0.08; t.y = gridTop + r * rowH() + cell * 0.06; items.push(t);
    }
    place(items, 'Calendar');
    return items.length;
  };
  // 12. word cloud: the words used most, biggest first, packed round the middle
  const STOP = new Set(('a an and are as at be but by for from has have he her his i in is it its of on or our she so that the their them they this to was we were what when which who will with you your not no yes do did does can could would should there here than then into out up down over about just also more most very all any each some such only own same too been being had having am me my us him hers let get got one two may might must shall how why where these those other while if else because until upon via per') .split(' '));
  L.counts = (text) => {
    const m = new Map();
    for (const w0 of (String(text).toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [])) {
      const w = w0.replace(/['’]s$/, '').replace(/[-'’]+$/, '');
      if (STOP.has(w) || (w.length < 3 && /^[a-z]+$/.test(w)) || /^\d{1,2}$/.test(w)) continue;
      m.set(w, (m.get(w) || 0) + 1);
    }
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const someText = () => {
    const sel = E().selNodes().filter((n) => n.kind === 'text').map((n) => n.text).join('\n');
    if (sel.trim()) return sel;
    const wb = CC.W && CC.W.x && CC.W.x.body && CC.W.x.body.innerText;
    if (wb && wb.trim().length > 40) return wb;
    return E().activePage().items.filter((n) => n.kind === 'text').map((n) => n.text).join('\n');
  };
  L.wordCloud = async (given) => {
    let text = given;
    if (text == null) {
      const ta = el('textarea', { class: 'wide-in', rows: 7, style: { width: '100%' } }); ta.value = someText().slice(0, 20000);
      if (!(await ask('Word cloud', el('div', {}, el('p', { class: 'hint' }, 'Paste or type the text. The words used most come out biggest.'), ta)))) return;
      text = ta.value;
    }
    const top = L.counts(text).slice(0, 40);
    if (top.length < 2) return CC.toast('There are not enough different words to make a cloud.');
    const big = unit() * 0.11, small = big * 0.26, cmax = top[0][1], cmin = top[top.length - 1][1];
    const cols = pal().filter((c) => { const l = CC.luma(c); return l > 0.05 && l < 0.8; }); if (!cols.length) cols.push(RED, GOLD, INK);
    const boxes = [], items = [], pad = big * 0.05;
    const hit = (b) => boxes.some((o) => b.x < o.x + o.w + pad && b.x + b.w + pad > o.x && b.y < o.y + o.h + pad && b.y + b.h + pad > o.y);
    top.forEach(([w, c], i) => {
      const f = cmax === cmin ? 1 : Math.sqrt((c - cmin) / (cmax - cmin));
      const t = T({ text: w, font: 'Avenir Next', weight: i < 3 ? 800 : 600, size: small + (big - small) * f, color: cols[i % cols.length] });
      if (i % 5 === 3) t.rot = 270;
      for (let th = 0, step = 0; step < 5000; step++, th += 0.25) {
        const r = small * 0.18 * th;
        setCentre(t, Math.cos(th) * r * 1.5, Math.sin(th) * r);
        const b = CC.aabb([t]);
        if (!hit(b)) { boxes.push(b); items.push(t); break; }
      }
    });
    place(items, 'Word cloud');
    return items.length;
  };
  // 13. big symbol: one character, large, ready to colour
  const SYMBOLS = '★ ☆ ♥ ♡ ✓ ✗ ✦ ✧ ◆ ◇ ● ○ ▲ △ ■ □ ➜ ← ↑ ↓ ↔ ☀ ☁ ☂ ☃ ❄ ♪ ♫ ✿ ❀ ✂ ✎ ✉ ☎ ⌛ ∞ © ® ™ € £ ¥ $ % & @ № § ¶ ½ ° ± ×'.split(' ');
  L.symbol = async () => {
    let pick = null;
    const grid = el('div', { class: 'lk-syms no-t' }, SYMBOLS.map((c) => el('button', { onclick: (e) => { pick = c; e.currentTarget.closest('.modal').querySelector('.modal-actions .accent').click(); } }, c)));
    if (!(await ask('Big symbol', el('div', {}, el('p', { class: 'hint' }, 'Pick one to put on the page.'), grid), 'Add')) || !pick) return;
    place([T({ text: pick, size: unit() * 0.28, color: accent(), font: 'Avenir Next', weight: 700 })], 'Symbol ' + pick);
  };
  // 14. placeholder text, written for this app: shows how text will sit until the real words arrive
  L.FILLER = 'Your words go here. This short paragraph only shows how the text will sit on the page: its size, the length of its lines and the room it needs. Replace it with your own words when you are ready.';
  L.placeholder = () => {
    const p = E().activePage(), size = Math.max(12, unit() * 0.032);
    place([CC.make.text({ text: L.FILLER, wrap: true, w: p.w * 0.6, size, lh: 1.45, color: inkCol(), font: 'Avenir Next' })].map((t) => { CC.R.fitText(t); return t; }), 'Placeholder text');
  };
  // 15. palette card: a swatch and its code for every colour in the design's palette
  L.paletteCard = () => {
    const cols = pal(); if (!cols.length) return;
    const sw = unit() * 0.12, gap = sw * 0.18, items = [];
    cols.forEach((c, i) => {
      items.push(S({ shape: 'rounded', x: i * (sw + gap), y: 0, w: sw, h: sw, radius: sw * 0.12, fill: c, stroke: CC.luma(c) > 0.92 ? '#d8d2c4' : null, strokeW: CC.luma(c) > 0.92 ? Math.max(1, sw * 0.02) : 0 }));
      const t = T({ text: CC.toHex6(c).toUpperCase(), font: 'Avenir Next', weight: 600, size: sw * 0.14, color: inkCol() });
      setCentre(t, i * (sw + gap) + sw / 2, sw + sw * 0.18); items.push(t);
    });
    place(items, 'Palette card');
  };
  // 16. the lacquer & gold palette (also listed in Looks ▸ Palette ideas)
  L.LACQUER = ['#1a1214', '#fbf3e2', '#c8102e', '#e8b04a', '#2e6b5e', '#f2c661'];
  L.lacquer = () => { E().doc.palette = L.LACQUER.slice(); E().commit(); CC.toast('Palette set to lacquer & gold. Looks ▸ Recolour design with palette puts it on the page.', 5000); };
  // 17. copy the colour code of the selected thing (its fill, or its text or line colour)
  L.colourOf = (n) => { const v = n.kind === 'text' ? n.color : n.kind === 'line' || n.kind === 'path' && !n.fill ? n.stroke : n.fill || n.stroke; return !v ? null : typeof v === 'string' ? CC.toHex6(v).toUpperCase() : v.stops ? CC.toHex6(v.stops[0][1]).toUpperCase() : null; };
  L.copyColour = async () => {
    const n = E().selNodes()[0]; if (!n) return CC.toast('Select something coloured first.');
    const c = L.colourOf(n); if (!c) return CC.toast('That has no single colour to copy.');
    CC.toast((await L.copyText(c)) ? `Copied ${c}` : `The colour is ${c}`);
  };

  // ======================= PAGES =======================
  // 18. remove blank pages: nothing on them, no picture behind, plain white
  L.isBlank = (p) => !p.items.length && !p.bgImage && (!p.bg || (typeof p.bg === 'string' && CC.luma(p.bg) > 0.97));
  L.removeBlank = async (sure) => {
    const ed = E(), blank = ed.doc.pages.filter(L.isBlank);
    if (!blank.length) return CC.toast('No blank pages ✓');
    const keep = ed.doc.pages.filter((p) => !blank.includes(p));
    if (!keep.length) return CC.toast('Every page is blank, so they stay.');
    if (!sure && (await U().modal('Remove blank pages', el('p', {}, `${blank.length} blank page${blank.length > 1 ? 's' : ''} will go. Undo brings ${blank.length > 1 ? 'them' : 'it'} back.`), [['Cancel', null], ['Remove', 'ok', 'accent']])) !== 'ok') return;
    ed.doc.pages = keep; if (!keep.some((p) => p.id === ed.page)) ed.page = keep[0].id;
    ed.sel.clear(); ed.commit(); ed.emit('select'); if (CC.Docs.renderSoon) CC.Docs.renderSoon();
    CC.toast(`Removed ${blank.length} blank page${blank.length > 1 ? 's' : ''}.`);
    return blank.length;
  };
  // 19. a notes page after every page (lined or blank), for handouts and study sheets
  L.notesPages = async (style) => {
    const ed = E();
    if (!style) {
      let v = 'lined';
      if (!(await ask('Notes page after every page', el('div', {}, U().h.row('Notes pages', U().h.sel([['lined', 'Lined'], ['blank', 'Blank']], v, (x) => (v = x)))), 'Add'))) return;
      style = v;
    }
    const list = ed.doc.pages.slice(), out = [];
    for (const p of list) {
      out.push(p);
      const n = CC.newPage(p.w, p.h); n.name = 'Notes';
      if (style === 'lined') {
        const ink = '#9b927f', step = p.h / 22, sw = Math.max(1, p.h / 900);
        const t = T({ text: 'Notes', font: 'Georgia', weight: 700, size: p.h * 0.03, color: '#6b6355' }); t.x = p.w * 0.08; t.y = p.h * 0.06; n.items.push(t);
        for (let y = p.h * 0.16; y < p.h * 0.93; y += step) n.items.push(LN({ x: p.w * 0.08, y: y - 3, w: p.w * 0.84, h: 6, stroke: ink, strokeW: sw, round: false, name: 'Line' }));
      }
      out.push(n);
    }
    ed.doc.pages = out; ed.sel.clear(); ed.commit(); ed.emit('select'); if (CC.Docs.renderSoon) CC.Docs.renderSoon();
    CC.toast(`Added ${list.length} notes page${list.length > 1 ? 's' : ''}.`);
    return list.length;
  };

  // ======================= LUCKY MOTIFS (graphics) =======================
  // Nine traditional decorations, drawn here from shapes and paths: lantern, cloud scroll, key-fret band, plum
  // blossom, round lattice window, folding fan, bamboo, hanging knot, moon over hills. Recolour them like any piece.
  const motifs = [
    ['Red lantern', (u) => [
      S({ shape: 'rect', x: u * 0.245, y: 0, w: u * 0.01, h: u * 0.09, fill: GOLD }),
      S({ shape: 'rounded', x: u * 0.16, y: u * 0.075, w: u * 0.18, h: u * 0.05, radius: u * 0.012, fill: GOLD }),
      S({ shape: 'ellipse', x: 0, y: u * 0.1, w: u * 0.5, h: u * 0.42, fill: { kind: 'radial', stops: [[0, '#ff6a4f'], [1, '#a50f22']] } }),
      S({ shape: 'ellipse', x: u * 0.1, y: u * 0.1, w: u * 0.3, h: u * 0.42, fill: null, stroke: GOLD, strokeW: u * 0.007 }),
      S({ shape: 'ellipse', x: u * 0.19, y: u * 0.1, w: u * 0.12, h: u * 0.42, fill: null, stroke: GOLD, strokeW: u * 0.007 }),
      S({ shape: 'rounded', x: u * 0.16, y: u * 0.5, w: u * 0.18, h: u * 0.05, radius: u * 0.012, fill: GOLD }),
      S({ shape: 'ellipse', x: u * 0.23, y: u * 0.55, w: u * 0.04, h: u * 0.04, fill: GOLD }),
      S({ shape: 'rounded', x: u * 0.215, y: u * 0.585, w: u * 0.07, h: u * 0.17, radius: u * 0.01, fill: RED }),
      S({ shape: 'rect', x: u * 0.215, y: u * 0.6, w: u * 0.07, h: u * 0.018, fill: GOLD })]],
    ['Cloud scroll', (u) => {
      const w = u * 0.026, o = { stroke: RED, strokeW: w };
      return [poly(spiral(0, 0, u * 0.015, u * 0.13, Math.PI, 1.3, 1), o), poly(spiral(u * 0.26, -u * 0.03, u * 0.012, u * 0.09, 0, 1.2, -1), o),
        poly([[u * 0.04, -u * 0.124], [u * 0.1, -u * 0.19], [u * 0.2, -u * 0.2], [u * 0.288, -u * 0.116]], o),
        poly([[-u * 0.13, u * 0.0], [-u * 0.02, u * 0.13], [u * 0.14, u * 0.1], [u * 0.27, u * 0.065], [u * 0.42, u * 0.08]], o)];
    }],
    ['Key-fret band', (u) => {
      const n = 8, t = u / n, k = t / 16, sw = Math.max(1, k * 1.2), out = [LN({ x: 0, y: k * 0.7 - 3, w: u, h: 6, stroke: RED, strokeW: sw, round: false }), LN({ x: 0, y: k * 11.3 - 3, w: u, h: 6, stroke: RED, strokeW: sw, round: false })];
      for (let i = 0; i < n; i++) out.push(poly([[13, 11.3], [13, 3], [3, 3], [3, 9], [10, 9], [10, 5.5], [6.5, 5.5]].map(([x, y]) => [i * t + x * k, y * k]), { smooth: false, stroke: RED, strokeW: sw }));
      return out;
    }],
    ['Plum blossom', (u) => {
      const out = [poly([[-u * 0.34, u * 0.3], [-u * 0.2, u * 0.16], [-u * 0.17, u * 0.05], [0, 0]], { stroke: '#3b2a22', strokeW: u * 0.03 })];
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * TAU) / 5; const pe = S({ shape: 'ellipse', w: u * 0.17, h: u * 0.17, fill: '#f29aac' }); setCentre(pe, Math.cos(a) * u * 0.1, Math.sin(a) * u * 0.1); out.push(pe); }
      const c = S({ shape: 'ellipse', w: u * 0.08, h: u * 0.08, fill: GOLD }); setCentre(c, 0, 0); out.push(c);
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + ((i + 0.5) * TAU) / 5; const d = S({ shape: 'ellipse', w: u * 0.022, h: u * 0.022, fill: RED }); setCentre(d, Math.cos(a) * u * 0.06, Math.sin(a) * u * 0.06); out.push(d); }
      return out;
    }],
    ['Round lattice window', (u) => {
      const r = u * 0.25, ri = r * 0.94, sw = u * 0.012, out = [S({ shape: 'ellipse', x: -r, y: -r, w: 2 * r, h: 2 * r, fill: null, stroke: RED, strokeW: u * 0.03 })];
      for (const off of [-0.5, 0, 0.5]) {
        const y = off * ri, half = Math.sqrt(ri * ri - y * y);
        out.push(LN({ x: -half, y: y - 3, w: 2 * half, h: 6, stroke: RED, strokeW: sw, round: false }));
        const v = LN({ x: -half, y: -3, w: 2 * half, h: 6, stroke: RED, strokeW: sw, round: false }); setCentre(v, y, 0); v.rot = 90; out.push(v);
      }
      out.push(S({ shape: 'rect', x: -r * 0.25, y: -r * 0.25, w: r * 0.5, h: r * 0.5, fill: null, stroke: RED, strokeW: sw }));
      return out;
    }],
    ['Folding fan', (u) => {
      const R = u * 0.5, r = u * 0.14, a0 = (200 * Math.PI) / 180, a1 = (340 * Math.PI) / 180, arc = (rad, from, to) => Array.from({ length: 33 }, (_, i) => { const a = from + ((to - from) * i) / 32; return [Math.cos(a) * rad, Math.sin(a) * rad]; });
      const out = [poly(arc(R, a0, a1).concat(arc(r, a1, a0)), { closed: true, smooth: false, fill: '#f6e2c0', stroke: RED, strokeW: u * 0.012 })];
      // the ribs run from the pivot to the edge; a small sprig of plum on the paper (no plain disc: that would read as a flag)
      for (let i = 0; i <= 10; i++) { const a = a0 + ((a1 - a0) * i) / 10; out.push(poly([[Math.cos(a) * u * 0.02, Math.sin(a) * u * 0.02], [Math.cos(a) * R * (i % 10 ? 0.97 : 1), Math.sin(a) * R * (i % 10 ? 0.97 : 1)]], { smooth: false, stroke: '#9c6b28', strokeW: u * (i % 10 ? 0.006 : 0.014) })); }
      out.push(poly([[-u * 0.22, -u * 0.22], [-u * 0.12, -u * 0.3], [u * 0.02, -u * 0.33], [u * 0.16, -u * 0.38]], { stroke: '#4a3226', strokeW: u * 0.01 }));
      for (const [x, y, k] of [[-u * 0.1, -u * 0.31, 1], [u * 0.06, -u * 0.35, 0.8], [u * 0.16, -u * 0.38, 0.65]]) { const b = S({ shape: 'ellipse', w: u * 0.05 * k, h: u * 0.05 * k, fill: RED }); setCentre(b, x, y); out.push(b); }
      const pin = S({ shape: 'ellipse', w: u * 0.045, h: u * 0.045, fill: GOLD }); setCentre(pin, 0, 0); out.push(pin);
      return out;
    }],
    ['Bamboo', (u) => {
      const out = [], green = '#3f8f5a', node = '#2c6a42', leaf = '#2f6b45';
      [[0, 0.62, 0.05], [u * 0.12, 0.5, 0.2], [u * 0.22, 0.56, 0.1]].forEach(([x, hf, y0]) => {
        const seg = u * 0.12, w = u * 0.045, n = Math.round((hf * u) / seg);
        for (let i = 0; i < n; i++) { out.push(S({ shape: 'rounded', x, y: y0 * u + i * seg, w, h: seg - u * 0.008, radius: w * 0.3, fill: green })); out.push(S({ shape: 'rect', x: x - w * 0.08, y: y0 * u + (i + 1) * seg - u * 0.012, w: w * 1.16, h: u * 0.01, fill: node })); }
      });
      [[u * 0.05, u * 0.2, -30], [u * 0.17, u * 0.3, 25], [u * 0.27, u * 0.16, -15], [-u * 0.02, u * 0.38, 200]].forEach(([x, y, rot]) => {
        const lf = poly([[0, u * 0.03], [u * 0.06, 0], [u * 0.2, u * 0.03], [u * 0.06, u * 0.06]], { closed: true, smooth: true, fill: leaf, stroke: null, strokeW: 0 }); lf.x += x; lf.y += y; lf.rot = (rot + 360) % 360; out.push(lf);
      });
      return out;
    }],
    ['Hanging knot', (u) => {
      const s = u * 0.26, sw = u * 0.022, grid = [S({ shape: 'rect', x: -s / 2, y: -s / 2, w: s, h: s, fill: null, stroke: RED, strokeW: sw })];
      for (const off of [-1 / 6, 1 / 6]) {
        grid.push(LN({ x: -s / 2, y: off * s - 3, w: s, h: 6, stroke: RED, strokeW: sw * 0.8, round: false }));
        const v = LN({ x: -s / 2, y: -3, w: s, h: 6, stroke: RED, strokeW: sw * 0.8, round: false }); setCentre(v, off * s, 0); v.rot = 90; grid.push(v);
      }
      turn(grid, 0, 0, 45);
      const d = s * Math.SQRT1_2, out = grid;
      for (const [x, y] of [[-d - u * 0.04, 0], [d + u * 0.04, 0]]) { const lp = S({ shape: 'ellipse', w: u * 0.09, h: u * 0.09, fill: null, stroke: RED, strokeW: sw }); setCentre(lp, x, y); out.push(lp); }
      out.push(S({ shape: 'rect', x: -u * 0.006, y: -d - u * 0.12, w: u * 0.012, h: u * 0.12, fill: RED }));
      out.push(S({ shape: 'ellipse', x: -u * 0.025, y: d - u * 0.005, w: u * 0.05, h: u * 0.05, fill: GOLD }));
      out.push(S({ shape: 'rounded', x: -u * 0.04, y: d + u * 0.04, w: u * 0.08, h: u * 0.2, radius: u * 0.01, fill: RED }));
      out.push(S({ shape: 'rect', x: -u * 0.04, y: d + u * 0.06, w: u * 0.08, h: u * 0.02, fill: GOLD }));
      return out;
    }],
    ['Moon over hills', (u) => [
      S({ shape: 'ellipse', x: u * 0.5, y: 0, w: u * 0.22, h: u * 0.22, fill: '#f6e3a8' }),
      poly([[0, u * 0.5], [u * 0.12, u * 0.32], [u * 0.3, u * 0.22], [u * 0.48, u * 0.36], [u * 0.62, u * 0.3], [u * 0.8, u * 0.4], [u * 0.8, u * 0.5]], { closed: true, smooth: true, fill: '#8a1a28', stroke: null, strokeW: 0 }),
      poly([[u * 0.1, u * 0.5], [u * 0.3, u * 0.36], [u * 0.5, u * 0.41], [u * 0.7, u * 0.33], [u * 0.92, u * 0.44], [u * 0.92, u * 0.5]], { closed: true, smooth: true, fill: '#3a0b12', stroke: null, strokeW: 0 })]],
  ];
  if (CC.GRAPHICS) for (const [name, make] of motifs) CC.GRAPHICS.push({ group: 'Lucky motifs', name, make: (u) => make(u) });

  // ======================= WRITE =======================
  const W = CC.W, X = () => W.x;
  L.writeCounts = () => L.counts(X().body.innerText || '');
  const mostUsed = () => {
    const top = L.writeCounts().slice(0, 30);
    if (!top.length) return CC.toast('There are no words to count yet.');
    U().modal('Most-used words', el('div', {}, el('p', { class: 'hint' }, 'Small common words (the, and, of…) are left out.'),
      el('table', { class: 'lk-words' }, top.map(([w, c], i) => el('tr', {}, el('td', {}, String(i + 1)), el('td', { class: 'no-t' }, w), el('td', {}, String(c)))))), [['Close', null, 'accent']]);
  };
  // double spaces between words, and spaces before , . ) or after ( — the spaces French puts before ; : ! ? are kept
  L.tidyText = (v) => { let n = 0; const out = v.replace(/(\S)[  ]{2,}(?=\S)/g, (m, a) => { n++; return a + ' '; }).replace(/[  ]+([,.)])/g, (m, a) => { n++; return a; }).replace(/\([  ]+/g, () => { n++; return '('; }); return [out, n]; };
  L.tidySpaces = () => {
    let n = 0;
    const tw = document.createTreeWalker(X().body, NodeFilter.SHOW_TEXT);
    for (let t; (t = tw.nextNode());) {
      if (t.parentElement && t.parentElement.closest('pre,code')) continue;
      const [v, k] = L.tidyText(t.nodeValue);
      if (k) { n += k; t.nodeValue = v; }
    }
    if (n) X().changed();
    CC.toast(n ? `Tidied the spacing in ${n} place${n > 1 ? 's' : ''}.` : 'The spacing already looks tidy ✓');
    return n;
  };
  L.removeEmptyLines = () => {
    const body = X().body, KEEP = 'img,table,hr,video,audio,svg,canvas,iframe,input,.pagebreak,.footnotes,sup';
    const blocks = [...body.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,blockquote')].filter((b) => b.parentNode === body && !b.classList.contains('pagebreak') && !b.classList.contains('footnotes') && !b.textContent.replace(/[\s ​]/g, '') && !b.querySelector(KEEP));
    const left = body.children.length - blocks.length, gone = left > 0 ? blocks : blocks.slice(1);
    gone.forEach((b) => b.remove());
    if (gone.length) X().changed();
    CC.toast(gone.length ? `Removed ${gone.length} empty line${gone.length > 1 ? 's' : ''}.` : 'No empty lines ✓');
    return gone.length;
  };
  L.today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  L.DIVIDER = '<p style="text-align:center;letter-spacing:.6em;color:#b3122a">◆ ✦ ◆</p><p><br></p>';
  if (W && W.extra) {
    W.extra.review.push((g, tb) => g(tb('📊 Most-used words', () => mostUsed(), 'The words this document uses most'), tb('␣ Tidy spaces', () => L.tidySpaces(), 'Double spaces become single; stray spaces before commas and full stops go'), tb('¶ Remove empty lines', () => L.removeEmptyLines(), 'Takes out empty paragraphs')));
    W.extra.insert.push((g, tb) => g(tb('📅 Today’s date', () => X().ex('insertText', L.today()), 'Types today’s date'), tb('◆ Divider', () => X().insertHTML(L.DIVIDER), 'A centred ornament between sections'), tb('Placeholder text', () => X().insertHTML(`<p>${CC.esc(L.FILLER)}</p>`), 'A paragraph to stand in until the real words arrive')));
    W.extra.file.push((g, tb) => g(tb('📋 Copy all as plain text', async () => CC.toast((await L.copyText(X().body.innerText || '')) ? 'Copied the whole document as plain text ✓' : 'Copy is blocked here.'), 'Copies every word, without formatting')));
  }

  // ======================= START SCREEN TIP =======================
  L.TIPS = [
    'Press S during a slideshow for a spotlight that follows the pointer.',
    'Press C during a slideshow for a short-break screen with a countdown.',
    'Arrange ▸ Arrange in a circle sets the selected things round a circle.',
    'Make ▸ Name seal turns your initials into a red stamp.',
    'Hold Space and drag to move around the page.',
    'The command palette (View menu) finds any tool by its name.',
    'Drop a PDF, a picture or a DOCX file anywhere on the window to open it.',
    'In Write, Polish ▸ Most-used words shows the words you lean on.',
    'Make ▸ Word cloud turns any text into a picture of its words.',
    'Copy style and Paste style (Edit menu) move a look from one thing to another.',
    'Arrange ▸ Copies around a centre makes flowers, suns and badges from one shape.',
    'View ▸ Follow the computer’s light or dark setting switches night and day for you.',
  ];
  L.tip = () => L.TIPS[Math.floor(Math.random() * L.TIPS.length)];

  // ======================= MENUS AND COMMANDS =======================
  const d = () => U().mode === 'design';
  const arrange = () => [['Arrange in a circle', L.circle], ['Copies around a centre…', L.around], ['Grid of copies…', L.grid], ['Mirror copy', L.mirror], ['Swap places', L.swap], ['Shuffle places', L.shuffle], ['Hand-placed tilt', L.tilt]];
  const make = () => [['Name seal…', L.seal], ['Key-fret page border…', L.border], ['Product barcode…', () => L.barcode()], ['Month calendar…', () => L.calendar()], ['Word cloud…', () => L.wordCloud()], ['Big symbol…', L.symbol], ['Placeholder text', L.placeholder], null,
    ['Lucky motifs (graphics)', () => U().showGraphics('Lucky motifs')], ['Palette card', L.paletteCard], ['Use the lacquer & gold palette', L.lacquer], ['Copy the colour code', L.copyColour]];
  const pages = () => [['Remove blank pages…', () => L.removeBlank()], ['Notes page after every page…', () => L.notesPages()]];
  if (U() && U().menuMore) {
    (U().menuMore.Arrange = U().menuMore.Arrange || []).push(arrange, pages);
    (U().menuMore.Make = U().menuMore.Make || []).push(make);
  }
  if (CC.Cmd) {
    const id = (s) => 'lk.' + s.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    const add = (group, list) => list.filter(Boolean).forEach(([label, run]) => CC.Cmd.add({ id: id(label), label: label.replace(/…$/, '…'), group, run, when: d }));
    add('Arrange', arrange()); add('Make', make()); add('Pages', pages());
  }
  return L;
})();
