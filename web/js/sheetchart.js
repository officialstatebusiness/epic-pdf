'use strict';
// EPIC PDF — charts for the spreadsheet. Every chart is drawn by the code below on a canvas of its own that floats
// over the grid: column, stacked column, bar, line, area, pie, doughnut and scatter. A chart is a small record kept
// with its sheet: { id, type, range, x, y, w, h, title, legend, xTitle, yTitle, head, labels, byRows }.
// The first half (reading the numbers, drawing) needs no page, so tests/sheet/run.js can check it.

CC.SheetChart = (() => {
  const C = {};
  const K = CC.SheetCalc, B = CC.SheetBook, { KEY, isErr } = K;
  C.TYPES = [['column', 'Column'], ['stacked', 'Stacked column'], ['bar', 'Bar'], ['line', 'Line'], ['area', 'Area'], ['pie', 'Pie'], ['doughnut', 'Doughnut'], ['scatter', 'Scatter']];
  const ROWS = 2000, COLS = 40;

  // the cells of the chart's range as a table (hidden and filtered-out rows left out)
  const table = (book, sh, ch) => {
    const b = ch.range, r2 = Math.min(b.r2, Math.max(sh.maxR, b.r1)), c2 = Math.min(b.c2, Math.max(sh.maxC, b.c1)), out = [];
    for (let r = b.r1; r <= r2 && out.length < ROWS; r++) {
      if (sh.hidR[r] || sh.filtR[r]) continue;
      const row = [];
      for (let c = b.c1; c <= c2 && row.length < COLS; c++) { if (sh.hidC[c]) continue; const cell = sh.cells.get(r * KEY + c), v = cell ? B.value(book, sh, r, c) : null; row.push({ v, t: cell ? K.format(v, cell.s && cell.s.nf) : '', nf: cell && cell.s && cell.s.nf }); }
      out.push(row);
    }
    if (!ch.byRows) return out;
    const flip = [];
    for (let c = 0; c < (out[0] || []).length; c++) flip.push(out.map((row) => row[c]));
    return flip;
  };
  // does the first row hold names, does the first column hold labels? (asked once, when a chart is made)
  C.guess = (book, sh, box) => {
    const m = table(book, sh, { range: box }), num = (x) => x && typeof x.v === 'number', text = (x) => x && typeof x.v === 'string';
    if (!m.length || !m[0].length) return { head: false, labels: false };
    const body = m.slice(1), head = m.length > 1 && m[0].some(text) && body.some((r) => r.some(num)) && !m[0].slice(1).some(num);
    const rows = head ? body : m, labels = m[0].length > 1 && (rows.some((r) => text(r[0])) || (head && rows.every((r) => !r[0] || r[0].v == null || /^(date|time)$/.test(K.formatKind(r[0].nf)))) || (head && (m[0][0].v == null || text(m[0][0])) && m[0].length > 2 && rows.every((r) => num(r[0])) && rows.every((r, i) => !i || r[0].v > rows[i - 1][0].v)));
    return { head, labels };
  };
  // { cats: ['Jan', …], series: [{ name, vals: [number|null, …] }], xs: numbers for a scatter, nf: how the numbers are written }
  C.data = (book, sh, ch) => {
    const m = table(book, sh, ch), head = ch.head && m.length > 1, labels = (ch.labels || ch.type === 'scatter') && m.length && m[0].length > 1;   // a scatter always reads its first column as the place along the bottom
    const rows = head ? m.slice(1) : m, c0 = labels ? 1 : 0, series = [];
    let nf = null;
    const cats = rows.map((r, i) => (labels && r[0] && r[0].t !== '' ? r[0].t : String(i + 1)));
    for (let c = c0; c < (m[0] || []).length; c++) {
      const vals = rows.map((r) => { const x = r[c]; if (x && typeof x.v === 'number') { if (nf == null && x.nf) nf = x.nf; return x.v; } return null; });
      // a column of words between the numbers (a "Team" column, say) is not something to draw
      if (vals.some((v) => v != null) || c === (m[0] || []).length - 1 && !series.length) series.push({ name: head && m[0][c] && m[0][c].t !== '' ? m[0][c].t : 'Series ' + (c - c0 + 1), vals });
    }
    // a scatter needs numbers along the bottom; when the first column is words, the rows are simply counted 1, 2, 3 …
    const numbered = labels && rows.some((r) => r[0] && typeof r[0].v === 'number');
    const xs = numbered ? rows.map((r) => (r[0] && typeof r[0].v === 'number' ? r[0].v : null)) : rows.map((r, i) => i + 1);
    return { cats, series, xs, nf, xnf: numbered && rows[0] && rows[0][0] ? rows[0][0].nf : null, empty: !series.some((s) => s.vals.some((v) => v != null)) };
  };

  // tidy steps for an axis: 0, 20, 40… rather than 0, 17.3, 34.6…
  C.ticks = (lo, hi, want = 5) => {
    if (!(hi > lo)) { hi = lo + 1; if (lo > 0) lo = 0; }
    const raw = (hi - lo) / want, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, out = [];
    for (let v = a, i = 0; v <= b + step * 1e-6 && i < 60; v = a + ++i * step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return { lo: a, hi: b, step, list: out };
  };
  const plain = (v) => { const a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toPrecision(3) + 'B' : a >= 1e6 ? +(v / 1e6).toPrecision(3) + 'M' : (+v.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 }); };
  const writer = (nf) => { const kind = nf ? K.formatKind(nf) : 'general'; return kind === 'general' || kind === 'number' || kind === 'text' ? plain : (v) => K.format(v, nf); };
  const cut = (g, t, max) => { if (g.measureText(t).width <= max) return t; let n = t.length; while (n > 1 && g.measureText(t.slice(0, n) + '…').width > max) n--; return t.slice(0, n) + '…'; };

  // Draw the chart into g, in a box W wide and H tall. look: { bg, text, muted, line, font, colors: [...] }
  C.paint = (g, W, H, ch, d, look) => {
    const font = (px, bold) => `${bold ? '600 ' : ''}${px}px ${look.font || 'sans-serif'}`, colorOf = (i) => look.colors[i % look.colors.length];
    g.save();
    g.fillStyle = look.bg; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
    let top = 10, bottom = H - 10, left = 12, right = W - 12;
    if (ch.title) { g.font = font(14, true); g.fillStyle = look.text; g.textAlign = 'center'; g.fillText(cut(g, ch.title, W - 24), W / 2, top + 9); top += 28; }
    const round = ch.type === 'pie' || ch.type === 'doughnut', s0 = d.series[0];
    if (d.empty || !s0 || ch.gone) { g.font = font(12); g.fillStyle = look.muted; g.textAlign = 'center'; g.fillText(ch.gone ? 'The cells this chart drew were deleted.' : 'No numbers in the chosen cells yet.', W / 2, (top + bottom) / 2); g.restore(); return; }
    // the key: which colour is what
    const keys = round ? d.cats.map((t, i) => ({ t, i })).filter((k) => s0.vals[k.i] > 0) : d.series.map((s, i) => ({ t: s.name, i }));
    if (ch.legend !== false && keys.length && (round || keys.length > 1 || ch.head)) {
      g.font = font(11);
      const lines = [[]];
      let x = 0;
      for (const k of keys.slice(0, 24)) { k.t = cut(g, k.t, 150); k.w = 16 + g.measureText(k.t).width + 14; if (x + k.w > W - 24 && lines[lines.length - 1].length) { if (lines.length === 3) break; lines.push([]); x = 0; } lines[lines.length - 1].push(k); x += k.w; }
      bottom -= lines.length * 17;
      lines.forEach((ln, li) => {
        let lx = (W - ln.reduce((s, k) => s + k.w, 0) + 14) / 2;
        const y = bottom + 12 + li * 17;
        for (const k of ln) { g.fillStyle = colorOf(k.i); g.fillRect(lx, y - 5, 10, 10); g.fillStyle = look.text; g.textAlign = 'left'; g.fillText(k.t, lx + 15, y); lx += k.w; }
      });
      bottom -= 4;
    }
    const fmt = writer(d.nf);
    if (round) {
      const vals = s0.vals.map((v) => (v > 0 ? v : 0)), sum = vals.reduce((a, b) => a + b, 0), cx = W / 2, cy = (top + bottom) / 2, R = Math.max(10, Math.min(right - left, bottom - top) / 2 - 4);
      if (!(sum > 0)) { g.font = font(12); g.fillStyle = look.muted; g.textAlign = 'center'; g.fillText('A pie needs numbers above zero.', cx, cy); g.restore(); return; }
      let a = -Math.PI / 2;
      vals.forEach((v, i) => {
        if (!v) return;
        const b = a + (v / sum) * Math.PI * 2;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a, b); g.closePath(); g.fillStyle = colorOf(i); g.fill();
        g.strokeStyle = look.bg; g.lineWidth = 1.5; g.stroke();
        a = b;
      });
      if (ch.type === 'doughnut') { g.beginPath(); g.arc(cx, cy, R * 0.56, 0, Math.PI * 2); g.fillStyle = look.bg; g.fill(); }
      a = -Math.PI / 2; g.font = font(11, true); g.textAlign = 'center';
      vals.forEach((v) => { if (!v) return; const b = a + (v / sum) * Math.PI * 2, mid = (a + b) / 2, rr = R * (ch.type === 'doughnut' ? 0.78 : 0.66); if (v / sum >= 0.05 && R > 40) { const t = Math.round((v / sum) * 100) + '%'; g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(t, cx + Math.cos(mid) * rr + 0.7, cy + Math.sin(mid) * rr + 0.7); g.fillStyle = '#ffffff'; g.fillText(t, cx + Math.cos(mid) * rr, cy + Math.sin(mid) * rr); } a = b; });
      g.restore(); return;
    }
    const n = d.cats.length, ns = d.series.length, flat = ch.type === 'bar', scatter = ch.type === 'scatter', stacked = ch.type === 'stacked';
    // how far the numbers reach
    let lo = Infinity, hi = -Infinity;
    if (stacked) for (let i = 0; i < n; i++) { let p = 0, q = 0; for (const s of d.series) { const v = s.vals[i]; if (v > 0) p += v; else if (v < 0) q += v; } hi = Math.max(hi, p); lo = Math.min(lo, q); }
    else for (const s of d.series) for (const v of s.vals) if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!scatter && ch.type !== 'line') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } else if (lo > 0 && lo < (hi - lo) * 2) lo = 0;
    const T = C.ticks(lo, hi, Math.max(2, Math.min(6, Math.floor((flat ? right - left : bottom - top) / (flat ? 70 : 34)))));
    let X = null;
    if (scatter) { let a = Infinity, b = -Infinity; for (const v of d.xs) if (v != null) { if (v < a) a = v; if (v > b) b = v; } if (a > 0 && a < (b - a) * 2) a = 0; X = C.ticks(a === Infinity ? 0 : a, b === -Infinity ? 1 : b, Math.max(2, Math.min(7, Math.floor((right - left) / 80)))); }
    if (ch.xTitle) { g.font = font(11); g.fillStyle = look.muted; g.textAlign = 'center'; g.fillText(cut(g, ch.xTitle, W - 40), W / 2, bottom - 6); bottom -= 18; }
    if (ch.yTitle) { g.save(); g.font = font(11); g.fillStyle = look.muted; g.textAlign = 'center'; g.translate(left + 6, (top + bottom) / 2); g.rotate(-Math.PI / 2); g.fillText(cut(g, ch.yTitle, bottom - top), 0, 0); g.restore(); left += 18; }
    g.font = font(10.5);
    const vLabels = T.list.map(fmt), xfmt = writer(d.xnf), cLabels = scatter ? X.list.map(xfmt) : d.cats;
    if (flat) { left += Math.min((right - left) * 0.34, Math.max(...cLabels.map((t) => g.measureText(t).width), 10) + 8); bottom -= 18; right -= 8; }
    else { left += Math.max(...vLabels.map((t) => g.measureText(t).width), 10) + 8; bottom -= 18; top += 4; right -= scatter ? 10 : 2; }
    const pw = right - left, ph = bottom - top;
    if (pw < 30 || ph < 30) { g.restore(); return; }
    const vy = (v) => bottom - ((v - T.lo) / (T.hi - T.lo)) * ph, vx = (v) => left + ((v - T.lo) / (T.hi - T.lo)) * pw;
    // lines across for each step, with its number
    g.lineWidth = 1;
    T.list.forEach((v, i) => {
      g.strokeStyle = v === 0 ? look.muted : look.line; g.beginPath();
      if (flat) { const x = Math.round(vx(v)) + 0.5; g.moveTo(x, top); g.lineTo(x, bottom); } else { const y = Math.round(vy(v)) + 0.5; g.moveTo(left, y); g.lineTo(right, y); }
      g.stroke(); g.fillStyle = look.muted;
      if (flat) { g.textAlign = 'center'; g.fillText(vLabels[i], vx(v), bottom + 10); } else { g.textAlign = 'right'; g.fillText(vLabels[i], left - 6, vy(v)); }
    });
    if (scatter) {
      const px = (v) => left + ((v - X.lo) / (X.hi - X.lo)) * pw;
      X.list.forEach((v, i) => { const x = Math.round(px(v)) + 0.5; g.strokeStyle = look.line; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke(); g.fillStyle = look.muted; g.textAlign = 'center'; g.fillText(cLabels[i], px(v), bottom + 10); });
      d.series.forEach((s, si) => { g.fillStyle = colorOf(si); s.vals.forEach((v, i) => { if (v == null || d.xs[i] == null) return; g.beginPath(); g.arc(px(d.xs[i]), vy(v), 3.6, 0, Math.PI * 2); g.fill(); }); });
      g.restore(); return;
    }
    const slot = (flat ? ph : pw) / Math.max(1, n);
    // the names along the other side (some are skipped when they would run into each other)
    g.fillStyle = look.muted;
    if (flat) { const every = Math.max(1, Math.ceil(14 / slot)); g.textAlign = 'right'; d.cats.forEach((t, i) => { if (i % every === 0) g.fillText(cut(g, t, left - 16), left - 6, top + slot * (i + 0.5)); }); }
    else { const widest = Math.min(90, Math.max(...d.cats.map((t) => g.measureText(t).width), 4)), every = Math.max(1, Math.ceil((widest + 8) / slot)); g.textAlign = 'center'; d.cats.forEach((t, i) => { if (i % every === 0) g.fillText(cut(g, t, Math.max(slot * every - 6, 24)), left + slot * (i + 0.5), bottom + 10); }); }
    const zero = flat ? vx(Math.max(T.lo, Math.min(0, T.hi))) : vy(Math.max(T.lo, Math.min(0, T.hi)));
    if (ch.type === 'column' || flat) {
      const group = slot * 0.74, bw = Math.max(1, group / ns);
      d.series.forEach((s, si) => { g.fillStyle = colorOf(si); s.vals.forEach((v, i) => { if (v == null) return; const at = slot * i + (slot - group) / 2 + bw * si; if (flat) { const x = vx(v); g.fillRect(Math.min(x, zero), top + at, Math.abs(x - zero), Math.max(1, bw - 1)); } else { const y = vy(v); g.fillRect(left + at, Math.min(y, zero), Math.max(1, bw - 1), Math.abs(y - zero)); } }); });
    } else if (stacked) {
      const bw = slot * 0.66;
      for (let i = 0; i < n; i++) { let p = 0, q = 0; d.series.forEach((s, si) => { const v = s.vals[i]; if (!v) return; const from = v > 0 ? p : q, to = from + v; if (v > 0) p = to; else q = to; g.fillStyle = colorOf(si); const y0 = vy(from), y1 = vy(to); g.fillRect(left + slot * i + (slot - bw) / 2, Math.min(y0, y1), bw, Math.abs(y1 - y0)); }); }
    } else {
      // line and area: gaps in the numbers are gaps in the line
      d.series.forEach((s, si) => {
        const runs = [];
        let run = null;
        s.vals.forEach((v, i) => { if (v == null) { run = null; return; } if (!run) runs.push((run = [])); run.push([left + slot * (i + 0.5), vy(v)]); });
        for (const pts of runs) {
          if (ch.type === 'area') { g.beginPath(); g.moveTo(pts[0][0], zero); for (const p of pts) g.lineTo(p[0], p[1]); g.lineTo(pts[pts.length - 1][0], zero); g.closePath(); g.globalAlpha = 0.3; g.fillStyle = colorOf(si); g.fill(); g.globalAlpha = 1; }
          g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.strokeStyle = colorOf(si); g.lineWidth = 2; g.stroke();
          if (n <= 60 || pts.length === 1) { g.fillStyle = colorOf(si); for (const p of pts) { g.beginPath(); g.arc(p[0], p[1], 2.8, 0, Math.PI * 2); g.fill(); } }
        }
      });
    }
    g.restore();
  };
  void isErr;

  // ---------- the charts floating over the grid ----------
  if (!CC.Sheet) return C;
  const X = CC.Sheet._, el = CC.el, O = CC.SheetOps, T = (X.charts = { sel: null });
  const FIXED = ['#3b82c4', '#e2703a', '#3aa76d', '#9c5fd0', '#d4a017', '#2aa5b5', '#d1527a', '#7a8794'];
  C.COLORS = FIXED;   // (also what an XLSX file's charts are coloured with)
  let host = null, look = null, live = null;
  const els = new Map();
  const lookNow = () => {
    if (look) return look;
    const probe = el('i', { style: { position: 'absolute', visibility: 'hidden' } });
    X.root.appendChild(probe);
    const colors = FIXED.map((fb, i) => { probe.style.color = `var(--sheet-chart-${i + 1}, ${i === 0 ? 'var(--accent)' : fb})`; return getComputedStyle(probe).color || fb; });
    probe.remove();
    return (look = { bg: X.col.bg, text: X.col.text, muted: X.col.headText, line: X.col.line, font: getComputedStyle(X.root).fontFamily, colors });
  };
  C.lookNow = lookNow;
  const find = (id) => X.sh.charts.find((c) => c.id === id) || null;
  const change = (label, id, patch) => X.act(label, (book, sh) => B.setProp(book, sh, 'charts', patch ? sh.charts.map((c) => (c.id === id ? Object.assign({}, c, patch) : c)) : sh.charts.filter((c) => c.id !== id)));
  const paint = (rec) => {
    const ch = rec.ch, z = X.G ? X.G.z : 1, dpr = window.devicePixelRatio || 1, w = Math.max(40, ch.w), h = Math.max(40, ch.h);
    rec.cv.width = Math.round(w * z * dpr); rec.cv.height = Math.round(h * z * dpr);
    const g = rec.cv.getContext('2d');
    g.setTransform(z * dpr, 0, 0, z * dpr, 0, 0);
    C.paint(g, w, h, ch, C.data(X.book, X.sh, ch), lookNow());
    rec.z = z; rec.dpr = dpr;
  };
  const startDrag = (rec, e, size) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (X.edit && !X.commitEdit()) return;
    T.pick(rec.ch);
    const z = X.G.z, x0 = e.clientX, y0 = e.clientY, was = { x: rec.ch.x, y: rec.ch.y, w: rec.ch.w, h: rec.ch.h };
    let now = null;
    const mv = (m) => { const dx = (m.clientX - x0) / z, dy = (m.clientY - y0) / z; now = size ? { w: Math.max(160, Math.round(was.w + dx)), h: Math.max(110, Math.round(was.h + dy)) } : { x: Math.max(0, Math.round(was.x + dx)), y: Math.max(0, Math.round(was.y + dy)) }; rec.ch = Object.assign({}, rec.ch, now); if (size) paint(rec); T.place(); };
    const up = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); live = null; if (now && X.book) change(size ? 'Resize chart' : 'Move chart', rec.ch.id, now); };
    live = up;
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  };
  const make = (ch) => {
    const cv = el('canvas'), grip = el('i', { class: 'sh-chart-size', title: 'Drag to resize' });
    const box = el('div', { class: 'sh-chart', title: 'Drag to move. Double-click to change. Right-click for more.' }, cv, grip), rec = { ch, el: box, cv };
    box.addEventListener('pointerdown', (e) => startDrag(rec, e, false));
    grip.addEventListener('pointerdown', (e) => startDrag(rec, e, true));
    box.addEventListener('dblclick', (e) => { e.preventDefault(); T.edit(rec.ch); });
    box.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); T.pick(rec.ch); T.menu(rec.ch, e); });
    host.appendChild(box);
    els.set(ch.id, rec);
    return rec;
  };
  T.init = () => { host = el('div', { class: 'sh-charts' }); X.parts.layer.insertBefore(host, X.parts.layer.firstChild); look = null; };
  T.free = () => { if (live) live(); for (const r of els.values()) r.cv.width = r.cv.height = 0; els.clear(); host = null; look = null; T.sel = null; };
  // the list of charts on the sheet in front changed (or the numbers did): make, repaint, take away
  T.redraw = (restyle) => {
    if (!host || !X.book) return;
    if (restyle) look = null;
    const seen = new Set();
    for (const ch of X.sh.charts) { const rec = els.get(ch.id) || make(ch); rec.ch = ch; seen.add(ch.id); paint(rec); }
    for (const [id, rec] of els) if (!seen.has(id)) { rec.cv.width = rec.cv.height = 0; rec.el.remove(); els.delete(id); }
    if (T.sel && !seen.has(T.sel.id)) T.sel = null;
    for (const [id, rec] of els) rec.el.classList.toggle('on', !!T.sel && T.sel.id === id);
    T.place();
  };
  T.rebuild = () => { if (!host) return; for (const r of els.values()) { r.cv.width = r.cv.height = 0; r.el.remove(); } els.clear(); T.sel = null; T.redraw(); };
  // called with every redraw of the grid: charts ride along with the cells under them
  T.place = () => {
    const G = X.G;
    if (!host || !G || !els.size) { if (host) host.style.display = els.size ? '' : 'none'; return; }
    const z = G.z, dpr = window.devicePixelRatio || 1;
    host.style.display = ''; host.style.left = G.hw * z + 'px'; host.style.top = G.hh * z + 'px';
    for (const rec of els.values()) { if (rec.z !== z || rec.dpr !== dpr) paint(rec); const s = rec.el.style, ch = rec.ch; s.left = (ch.x - G.sx) * z + 'px'; s.top = (ch.y - G.sy) * z + 'px'; s.width = ch.w * z + 'px'; s.height = ch.h * z + 'px'; }
  };
  T.pick = (ch) => { if ((T.sel && T.sel.id) === (ch && ch.id)) return; T.sel = ch || null; for (const [id, rec] of els) rec.el.classList.toggle('on', !!ch && ch.id === id); };
  T.remove = (ch) => { T.sel = null; change('Delete chart', ch.id, null); };
  // a new chart of the selected cells (or of the table the cursor is in)
  T.add = (type) => {
    const sh = X.sh, b = X.box(), sel = X.sel();
    let range = b.r1 !== b.r2 || b.c1 !== b.c2 ? X.bounded(b) : O.region(sh, sel.r, sel.c);
    range = { r1: range.r1, c1: range.c1, r2: range.r2, c2: range.c2 };
    const d0 = C.data(X.book, sh, Object.assign({ range }, C.guess(X.book, sh, range)));
    if (d0.empty) { CC.toast('Select the cells with the numbers first (with their headings), then pick a chart.', 4500); return null; }
    // beside the numbers when there is room, else under them, else on their other side: never on top of them if it can be helped
    const G = X.G, w = 460, h = 290, vw = G.W - G.hw - 16, vh = G.H - G.hh - 16, cA = X.axis(sh, false), rA = X.axis(sh, true), fit = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    const right = cA.pos(range.c2 + 1) - G.sx + 24, under = rA.pos(range.r2 + 1) - G.sy + 16, left = cA.pos(range.c1) - G.sx - w - 24;
    let px, py;
    if (right + w <= vw - 8) { px = right; py = fit(rA.pos(range.r1) - G.sy, 16, vh - h - 14); }
    else if (under + h <= vh - 8) { px = fit(cA.pos(range.c1) - G.sx, 20, vw - w - 14); py = under; }
    else if (left >= 8) { px = left; py = fit(rA.pos(range.r1) - G.sy, 16, vh - h - 14); }
    else { px = fit(right, 20, vw - w - 14); py = fit(under, 16, vh - h - 14); }
    const ch = Object.assign({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), type: type || 'column', range, x: Math.round(G.sx + px), y: Math.round(G.sy + py), w, h, title: d0.series.length === 1 && d0.series[0].name ? String(d0.series[0].name) : '', legend: true, xTitle: '', yTitle: '', byRows: false }, C.guess(X.book, sh, range));
    X.act('Add chart', (book) => B.setProp(book, sh, 'charts', sh.charts.concat([ch])));
    T.pick(find(ch.id));
    return ch;
  };
  T.png = (ch, scale = 2) => { const cv = el('canvas'); cv.width = Math.round(ch.w * scale); cv.height = Math.round(ch.h * scale); const g = cv.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); C.paint(g, ch.w, ch.h, ch, C.data(X.book, X.sh, ch), lookNow()); return cv; };
  T.copy = async (ch) => {
    const cv = T.png(ch);
    try {
      if (CC.Host.kind) await CC.Host.call('copyImage', { b64: cv.toDataURL('image/png').split(',')[1] });
      else await navigator.clipboard.write([new ClipboardItem({ 'image/png': await CC.canvasToBlob(cv, 'image/png') })]);
      CC.toast('Chart copied as a picture. Paste it into a design or a document.', 3500);
    } catch (e) { CC.toast('Could not copy the picture here. Use “Save as PNG” instead.', 4500); }
    cv.width = cv.height = 0;
  };
  T.save = async (ch) => { const cv = T.png(ch), blob = await CC.canvasToBlob(cv, 'image/png'); cv.width = cv.height = 0; try { await CC.saveOut(CC.safeName(ch.title || X.book.name + ' chart') + '.png', blob, 'image/png'); } catch (e) { CC.toast('Could not save: ' + (e.message || e), 5000); } };
  T.menu = (ch, e) => CC.UI.popMenu(e, [['Change chart…', () => T.edit(ch)], ...C.TYPES.filter((t) => t[0] !== ch.type).slice(0, 4).map((t) => ['Change to: ' + t[1], () => change('Chart type', ch.id, { type: t[0] })]), null, ['Copy as picture', () => T.copy(find(ch.id) || ch)], ['Save as PNG…', () => T.save(find(ch.id) || ch)], null, ['Delete chart', () => T.remove(ch)]]);
  T.edit = async (ch) => {
    ch = find(ch.id) || ch;
    const h = CC.UI.h, v = Object.assign({}, ch), text = (key, ph) => el('input', { type: 'text', value: v[key] || '', placeholder: ph || '', oninput: (e) => { v[key] = e.target.value; } });
    const range = el('input', { type: 'text', class: 'no-t', value: K.boxText(ch.range), spellcheck: 'false' });
    const body = el('div', { class: 'sh-form' },
      h.row('Kind', h.sel(C.TYPES, v.type, (t) => { v.type = t; })),
      h.row('Cells', range),
      h.row('', h.check('The first row holds the names', v.head, (on) => { v.head = on; })),
      h.row('', h.check('The first column holds the labels', v.labels, (on) => { v.labels = on; })),
      h.row('', h.check('Each row is one set of numbers (not each column)', v.byRows, (on) => { v.byRows = on; })),
      h.row('Title', text('title', 'Shown above the chart')),
      h.row('Bottom label', text('xTitle', 'For example: Month')),
      h.row('Side label', text('yTitle', 'For example: Sales')),
      h.row('', h.check('Show the key (which colour is what)', v.legend !== false, (on) => { v.legend = on; })));
    const a = await CC.UI.modal('Chart', body, [['Delete chart', 'del'], ['Cancel', null], ['Done', 'ok', 'accent']]);
    if (!a || !X.book || !find(ch.id)) return;
    if (a === 'del') return T.remove(ch);
    const b = K.parseBox(range.value.trim().replace(/\$/g, ''));
    if (!b) CC.toast('“' + range.value + '” is not a range of cells, so the chart keeps the cells it had. Try A1:C7.', 5000);
    change('Change chart', ch.id, { type: v.type, range: b ? { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 } : ch.range, gone: b ? false : ch.gone, head: !!v.head, labels: !!v.labels, byRows: !!v.byRows, title: v.title.trim(), xTitle: v.xTitle.trim(), yTitle: v.yTitle.trim(), legend: v.legend !== false });
  };
  return C;
})();
