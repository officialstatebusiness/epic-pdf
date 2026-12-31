'use strict';
// EPIC PDF — what can be done to the cells of a sheet in one go: carry on a series, sort, filter, remove
// duplicates, split text into columns, merge, find and replace, copy and paste blocks, conditional formats,
// the sums in the status bar, and finding the edge of a block of data. No screen code. Written for this app.

CC.SheetOps = (() => {
  const O = {};
  const K = CC.SheetCalc, B = CC.SheetBook, { KEY, MAXR, MAXC, isErr } = K;
  const filled = (sh, r, c) => { const x = sh.cells.get(r * KEY + c); return !!x && (x.v != null || x.f != null); };
  O.filled = filled;
  const hits = (a, b) => a.r1 <= b.r2 && a.r2 >= b.r1 && a.c1 <= b.c2 && a.c2 >= b.c1;
  O.hits = hits;
  // a copy of a cell for another place; a formula is moved along (dr, dc) unless `asIs`
  const carry = (cell, dr, dc, asIs) => {
    if (!cell) return null;
    const out = { v: cell.v };
    if (cell.f != null) {
      const ast = B.astOf(cell);
      if (ast && !asIs && (dr || dc)) { const m = K.moveAst(ast, dr, dc); out.f = m === ast ? cell.f : K.toText(m); out.ast = m; } else { out.f = cell.f; out.ast = ast; }
    }
    if (cell.s) out.s = cell.s;
    if (cell.n) out.n = cell.n;
    return out;
  };
  O.carry = carry;

  // ---------- merged cells ----------
  O.mergeAt = (sh, r, c) => {
    const list = sh.merges;
    if (!list.length) return null;
    if (sh._mFor !== list) {
      sh._mFor = list; sh._mIdx = null;
      let area = 0;
      for (const m of list) area += (m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1);
      if (area <= 400000) { const idx = (sh._mIdx = new Map()); for (const m of list) for (let i = m.r1; i <= m.r2; i++) for (let j = m.c1; j <= m.c2; j++) idx.set(i * KEY + j, m); }
    }
    if (sh._mIdx) return sh._mIdx.get(r * KEY + c) || null;
    for (const m of list) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return m;
    return null;
  };
  // a box made larger until no merged cell sticks out of it
  O.growToMerges = (sh, box) => {
    if (!sh.merges.length) return box;
    let b = Object.assign({}, box), again = true;
    while (again) { again = false; for (const m of sh.merges) if (hits(m, b) && (m.r1 < b.r1 || m.r2 > b.r2 || m.c1 < b.c1 || m.c2 > b.c2)) { b = { r1: Math.min(b.r1, m.r1), c1: Math.min(b.c1, m.c1), r2: Math.max(b.r2, m.r2), c2: Math.max(b.c2, m.c2) }; again = true; } }
    return b;
  };
  O.merge = (book, sh, box) => {
    if (box.r1 === box.r2 && box.c1 === box.c2) return;
    let keep = null;
    B.eachIn(sh, box, (r, c, cell) => { if (!keep && (cell.v != null || cell.f != null)) keep = { r, c, cell }; });
    const todo = [];
    B.eachIn(sh, box, (r, c, cell) => { if (r !== box.r1 || c !== box.c1) todo.push(r, c, cell); });
    const first = B.get(sh, box.r1, box.c1);
    if (keep && (keep.r !== box.r1 || keep.c !== box.c1)) B.setCell(book, sh, box.r1, box.c1, Object.assign(carry(keep.cell, 0, 0, true), first && first.s ? { s: first.s } : keep.cell.s ? { s: keep.cell.s } : {}));
    for (let i = 0; i < todo.length; i += 3) B.setCell(book, sh, todo[i], todo[i + 1], B.mk(todo[i + 2], { v: null, f: null }));
    B.setProp(book, sh, 'merges', sh.merges.filter((m) => !hits(m, box)).concat([{ r1: box.r1, c1: box.c1, r2: box.r2, c2: box.c2 }]));
  };
  O.unmerge = (book, sh, box) => { const left = sh.merges.filter((m) => !hits(m, box)); const any = left.length !== sh.merges.length; if (any) B.setProp(book, sh, 'merges', left); return any; };

  // ---------- finding the way around ----------
  // where ⌘/Ctrl + arrow lands: the end of the block of data, or the next block, or the edge of the sheet
  O.edge = (sh, r, c, dr, dc) => {
    const ok = (y, x) => y >= 0 && x >= 0 && y < MAXR && x < MAXC;
    if (!ok(r + dr, c + dc)) return { r, c };
    if (filled(sh, r, c) && filled(sh, r + dr, c + dc)) { while (ok(r + dr, c + dc) && filled(sh, r + dr, c + dc)) { r += dr; c += dc; } return { r, c }; }
    let y = r + dr, x = c + dc;
    while (ok(y, x) && y <= sh.maxR && x <= sh.maxC) { if (filled(sh, y, x)) return { r: y, c: x }; y += dr; x += dc; }
    return { r: dr > 0 ? MAXR - 1 : dr < 0 ? 0 : r, c: dc > 0 ? MAXC - 1 : dc < 0 ? 0 : c };
  };
  // the block of touching filled cells around a cell (what "the table I am in" means)
  O.region = (sh, r, c) => {
    const b = { r1: r, c1: c, r2: r, c2: c };
    const rowHas = (y, x1, x2) => { if (y < 0 || y > sh.maxR) return false; for (let x = Math.max(0, x1); x <= Math.min(sh.maxC, x2); x++) if (filled(sh, y, x)) return true; return false; };
    const colHas = (x, y1, y2) => { if (x < 0 || x > sh.maxC) return false; for (let y = Math.max(0, y1); y <= Math.min(sh.maxR, y2); y++) if (filled(sh, y, x)) return true; return false; };
    for (let turn = 0, grew = true; grew && turn < 100000; turn++) {
      grew = false;
      while (rowHas(b.r2 + 1, b.c1 - 1, b.c2 + 1)) { b.r2++; grew = true; }
      while (rowHas(b.r1 - 1, b.c1 - 1, b.c2 + 1)) { b.r1--; grew = true; }
      while (colHas(b.c2 + 1, b.r1 - 1, b.r2 + 1)) { b.c2++; grew = true; }
      while (colHas(b.c1 - 1, b.r1 - 1, b.r2 + 1)) { b.c1--; grew = true; }
    }
    // rows and columns that came in through a corner only may be empty: trim them
    while (b.r1 < r && !rowHas(b.r1, b.c1, b.c2)) b.r1++;
    while (b.c1 < c && !colHas(b.c1, b.r1, b.r2)) b.c1++;
    return b;
  };
  // the box that holds everything on the sheet
  O.used = (sh) => { let r2 = -1, c2 = -1; for (const [k, cell] of sh.cells) { if (cell.v == null && cell.f == null) continue; const r = Math.floor(k / KEY), c = k - r * KEY; if (r > r2) r2 = r; if (c > c2) c2 = c; } return { r1: 0, c1: 0, r2, c2 }; };
  // Sum / Average / Count / Min / Max of the selected boxes
  O.stats = (book, sh, list) => {
    let sum = 0, n = 0, count = 0, min = Infinity, max = -Infinity;
    const seen = list.length > 1 ? new Set() : null;
    for (const box of list) B.eachIn(sh, box, (r, c, cell) => {
      if (seen) { const k = r * KEY + c; if (seen.has(k)) return; seen.add(k); }
      const v = cell.dirty ? B.value(book, sh, r, c) : cell.v;
      if (v == null) return;
      count++;
      if (typeof v === 'number') { sum += v; n++; if (v < min) min = v; if (v > max) max = v; }
    });
    return { sum: +sum.toPrecision(15), n, count, min: n ? min : 0, max: n ? max : 0, avg: n ? +(sum / n).toPrecision(15) : 0 };
  };

  // ---------- carrying a series on ----------
  const DAYS = K.DAYS, MONTHS = K.MONTHS;
  const nameIn = (list, t) => { const w = String(t).trim().toLowerCase(); let i = list.findIndex((x) => x.toLowerCase() === w); if (i >= 0) return { i, short: false }; i = list.findIndex((x) => x.slice(0, 3).toLowerCase() === w); return i >= 0 && w.length === 3 ? { i, short: true } : null; };
  const dress = (name, like, short) => { const t = short ? name.slice(0, 3) : name; return like === like.toUpperCase() ? t.toUpperCase() : like === like.toLowerCase() ? t.toLowerCase() : t; };
  const evenStep = (a) => { const d = a[1] - a[0]; for (let i = 2; i < a.length; i++) if (Math.abs(a[i] - a[i - 1] - d) > 1e-9 * Math.max(1, Math.abs(d))) return null; return d; };
  // cells: the ones being carried on, in order. Gives fn(t) for place t (0 is the first source cell; t may be
  // below 0 when filling backwards): { v } for a worked-out value, or { from } to copy source cell number `from`.
  O.series = (cells) => {
    const m = cells.length, wrap = (t) => ((t % m) + m) % m, copy = (t) => ({ from: wrap(t) });
    if (!m || cells.some((x) => !x || x.f != null || x.v == null)) return copy;
    const vals = cells.map((x) => x.v);
    if (vals.every((v) => typeof v === 'number')) {
      const kind = K.formatKind(cells[0].s && cells[0].s.nf);
      if (m === 1) return kind === 'date' ? (t) => ({ v: vals[0] + t, from: 0 }) : copy;
      if (kind === 'date' && vals.every((v) => Number.isInteger(v))) {
        // the same day of each month (or every so many months)
        const d = vals.map(K.ymdOf), mo = d.map((x) => x.y * 12 + x.m - 1), step = evenStep(mo);
        if (step && d.every((x) => x.d === d[0].d)) return (t) => { const q = mo[0] + step * t, end = K.ymdOf(K.serialOf(Math.floor(q / 12), (q % 12 + 12) % 12 + 2, 0)); return { v: K.serialOf(end.y, end.m, Math.min(d[0].d, end.d)), from: wrap(t) }; };
      }
      const step = evenStep(vals);
      return step == null ? copy : (t) => ({ v: K.roundTo(vals[0] + step * t, 10), from: wrap(t) });
    }
    if (!vals.every((v) => typeof v === 'string')) return copy;
    for (const list of [DAYS, MONTHS]) {
      const hit = vals.map((v) => nameIn(list, v));
      if (!hit.every(Boolean) || !hit.every((h) => h.short === hit[0].short)) continue;
      const n = list.length;
      let step = 1;
      if (m > 1) { step = ((hit[1].i - hit[0].i) % n + n) % n; if (!hit.every((h, k) => h.i === ((hit[0].i + step * k) % n + n) % n)) return copy; if (!step) return copy; }
      return (t) => ({ v: dress(list[(((hit[0].i + step * t) % n) + n) % n], vals[0].trim(), hit[0].short), from: wrap(t) });
    }
    const parts = vals.map((v) => /^([\s\S]*?)(\d+)$/.exec(v));
    if (parts.every(Boolean) && parts.every((p) => p[1] === parts[0][1])) {
      const nums = parts.map((p) => +p[2]), step = m === 1 ? 1 : evenStep(nums), width = parts[0][2][0] === '0' ? parts[0][2].length : 0, pre = parts[0][1];
      if (step == null || !step) return copy;
      const quarter = /^(q|quarter ?)$/i.test(pre) && nums.every((x) => x >= 1 && x <= 4);
      return (t) => { let x = nums[0] + step * t; if (quarter) x = (((x - 1) % 4) + 4) % 4 + 1; return x < 0 ? copy(t) : { v: pre + String(x).padStart(width, '0'), from: wrap(t) }; };
    }
    return copy;
  };
  // src: the cells being dragged from; dst: the whole box after the drag (it contains src)
  O.fill = (book, sh, src, dst) => {
    const vertical = dst.r1 < src.r1 || dst.r2 > src.r2;
    const put = (r, c, sr, sc, spec, line) => {
      const from = line[spec.from];
      let cell = carry(from, r - sr, c - sc, false);
      if ('v' in spec) cell = B.mk(from, { v: spec.v, f: null });
      B.setCell(book, sh, r, c, cell);
    };
    if (vertical) {
      for (let c = src.c1; c <= src.c2; c++) {
        const line = []; for (let r = src.r1; r <= src.r2; r++) line.push(B.get(sh, r, c) || null);
        const gen = O.series(line);
        for (let r = dst.r1; r <= dst.r2; r++) { if (r >= src.r1 && r <= src.r2) continue; const spec = gen(r - src.r1); put(r, c, src.r1 + spec.from, c, spec, line); }
      }
    } else {
      for (let r = src.r1; r <= src.r2; r++) {
        const line = []; for (let c = src.c1; c <= src.c2; c++) line.push(B.get(sh, r, c) || null);
        const gen = O.series(line);
        for (let c = dst.c1; c <= dst.c2; c++) { if (c >= src.c1 && c <= src.c2) continue; const spec = gen(c - src.c1); put(r, c, r, src.c1 + spec.from, spec, line); }
      }
    }
  };

  // ---------- copy and paste ----------
  // a block lifted off the sheet: { rows, cols, r, c (where it came from), cells: [[cell|null]], merges }
  O.lift = (book, sh, box) => {
    const r2 = Math.min(box.r2, Math.max(sh.maxR, box.r1)), c2 = Math.min(box.c2, Math.max(sh.maxC, box.c1)), cells = [];
    for (let r = box.r1; r <= r2; r++) { const row = []; for (let c = box.c1; c <= c2; c++) { const cell = B.get(sh, r, c); if (cell && cell.dirty) B.value(book, sh, r, c); row.push(cell || null); } cells.push(row); }
    return { r: box.r1, c: box.c1, rows: r2 - box.r1 + 1, cols: c2 - box.c1 + 1, cells, merges: sh.merges.filter((m) => m.r1 >= box.r1 && m.r2 <= r2 && m.c1 >= box.c1 && m.c2 <= c2).map((m) => ({ r1: m.r1 - box.r1, c1: m.c1 - box.c1, r2: m.r2 - box.r1, c2: m.c2 - box.c1 })) };
  };
  // how: 'all' · 'values' (answers only, no formulas) · 'formats' (looks only) · 'formulas' (no looks); asIs keeps formulas word for word (cut and paste)
  O.drop = (book, sh, box, block, how, asIs) => {
    const tr = Math.max(1, Math.floor((box.r2 - box.r1 + 1) / block.rows)), tc = Math.max(1, Math.floor((box.c2 - box.c1 + 1) / block.cols));
    const rows = (box.r2 - box.r1 + 1) % block.rows === 0 ? tr : 1, cols = (box.c2 - box.c1 + 1) % block.cols === 0 ? tc : 1;
    const out = { r1: box.r1, c1: box.c1, r2: Math.min(MAXR - 1, box.r1 + rows * block.rows - 1), c2: Math.min(MAXC - 1, box.c1 + cols * block.cols - 1) };
    if (how === 'all' && sh.merges.some((m) => hits(m, out))) B.setProp(book, sh, 'merges', sh.merges.filter((m) => !hits(m, out)));
    for (let r = out.r1; r <= out.r2; r++) for (let c = out.c1; c <= out.c2; c++) {
      const i = (r - out.r1) % block.rows, j = (c - out.c1) % block.cols, src = block.cells[i][j], old = B.get(sh, r, c);
      let cell;
      if (how === 'values') cell = B.mk(old, { v: src ? src.v : null, f: null, s: src && src.s && src.s.nf ? B.styleWith(old && old.s, { nf: src.s.nf }) : old && old.s });
      else if (how === 'formats') { cell = B.mk(old, { s: src ? src.s : undefined }); if (cell && old && old.f != null) { cell.ast = old.ast; cell.v = old.v; } }
      else { cell = carry(src, r - (block.r + i), c - (block.c + j), asIs); if (how === 'formulas' && cell) { if (old && old.s) cell.s = old.s; else delete cell.s; } }
      B.setCell(book, sh, r, c, cell);
    }
    if (how === 'all' && block.merges.length) {
      const add = [];
      for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) for (const m of block.merges) add.push({ r1: out.r1 + a * block.rows + m.r1, c1: out.c1 + b * block.cols + m.c1, r2: out.r1 + a * block.rows + m.r2, c2: out.c1 + b * block.cols + m.c2 });
      B.setProp(book, sh, 'merges', sh.merges.concat(add.filter((m) => m.r2 < MAXR && m.c2 < MAXC)));
    }
    return out;
  };
  // rows of text from outside (another program, a web page): typed in cell by cell
  O.dropText = (book, sh, r, c, rows) => {
    let w = 1;
    for (let i = 0; i < rows.length && r + i < MAXR; i++) { w = Math.max(w, rows[i].length); for (let j = 0; j < rows[i].length && c + j < MAXC; j++) { const t = rows[i][j]; if (t === '' || t == null) { if (B.get(sh, r + i, c + j)) B.setCell(book, sh, r + i, c + j, B.mk(B.get(sh, r + i, c + j), { v: null, f: null })); } else if (B.setInput(book, sh, r + i, c + j, String(t))) B.setValue(book, sh, r + i, c + j, String(t)); } }
    return { r1: r, c1: c, r2: Math.min(MAXR - 1, r + Math.max(1, rows.length) - 1), c2: Math.min(MAXC - 1, c + w - 1) };
  };

  // ---------- sorting ----------
  const collator = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null;
  const kindOf = (v) => (v == null || v === '' ? 9 : typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
  O.compare = (a, b) => {
    const ka = kindOf(a), kb = kindOf(b);
    if (ka !== kb) return ka - kb;
    if (ka === 0) return a - b;
    if (ka === 1) return collator ? collator.compare(a, b) : a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0;
    if (ka === 2) return (a ? 1 : 0) - (b ? 1 : 0);
    return 0;
  };
  // does the first row of a box look like headings? (words on top of numbers, or bold on top of plain)
  O.hasHeader = (book, sh, box) => {
    if (box.r2 <= box.r1) return false;
    let words = 0, any = 0, differs = 0;
    for (let c = box.c1; c <= Math.min(box.c2, sh.maxC); c++) {
      const a = B.get(sh, box.r1, c), b = B.get(sh, box.r1 + 1, c), va = a ? B.value(book, sh, box.r1, c) : null, vb = b ? B.value(book, sh, box.r1 + 1, c) : null;
      if (va == null) continue;
      any++;
      if (typeof va === 'string') words++;
      if ((typeof va === 'string' && vb != null && typeof vb !== 'string') || ((a.s && a.s.b) && !(b && b.s && b.s.b))) differs++;
    }
    return any > 0 && words === any && differs > 0;
  };
  // keys: [{ c, desc }]. Rows of the box are put in order; empty cells always go last. Gives a sentence when it cannot be done.
  O.sort = (book, sh, box, keys, header) => {
    if (sh.merges.some((m) => hits(m, box))) return 'There are merged cells in this range. Unmerge them first, then sort.';
    const r0 = box.r1 + (header ? 1 : 0), r2 = Math.min(box.r2, sh.maxR), c2 = Math.min(box.c2, sh.maxC), n = r2 - r0 + 1;
    if (n < 2) return null;
    const vals = keys.map((k) => { const col = new Array(n); for (let i = 0; i < n; i++) col[i] = B.value(book, sh, r0 + i, k.c); return col; });
    const order = Array.from({ length: n }, (x, i) => i);
    order.sort((a, b) => {
      for (let k = 0; k < keys.length; k++) { const x = vals[k][a], y = vals[k][b], bx = kindOf(x) === 9, by = kindOf(y) === 9; if (bx || by) { if (bx && by) continue; return bx ? 1 : -1; } const d = O.compare(x, y); if (d) return keys[k].desc ? -d : d; }
      return a - b;
    });
    if (order.every((x, i) => x === i)) return null;
    const fresh = new Map(sh.cells), old = sh.cells;
    for (let i = 0; i < n; i++) {
      const from = r0 + order[i], to = r0 + i;
      if (from === to) continue;
      for (let c = box.c1; c <= c2; c++) { const cell = old.get(from * KEY + c); if (cell) fresh.set(to * KEY + c, cell.f != null ? carry(cell, to - from, 0, false) : cell); else fresh.delete(to * KEY + c); }
    }
    B.swapCells(book, sh, fresh);
    return null;
  };

  // ---------- filtering ----------
  const numOf = (x) => { if (typeof x === 'number') return x; const p = K.parseInput(String(x == null ? '' : x).trim()); return typeof p.v === 'number' ? p.v : null; };
  // crit: { vals: [shown texts that stay] } and/or { op, a, b }
  O.filterTest = (crit, v, text) => {
    if (!crit) return true;
    if (crit.vals && !crit.vals.includes(text)) return false;
    if (!crit.op) return true;
    const t = text.toLowerCase(), a = String(crit.a == null ? '' : crit.a).toLowerCase();
    switch (crit.op) {
      case 'contains': return t.includes(a);
      case 'notcontains': return !t.includes(a);
      case 'begins': return t.startsWith(a);
      case 'ends': return t.endsWith(a);
      case 'blank': return v == null || v === '';
      case 'nonblank': return !(v == null || v === '');
      case 'eq': { const x = numOf(crit.a); return x != null && typeof v === 'number' ? v === x : t === a; }
      case 'ne': { const x = numOf(crit.a); return x != null && typeof v === 'number' ? v !== x : t !== a; }
    }
    if (typeof v !== 'number') return false;
    const x = numOf(crit.a), y = numOf(crit.b);
    switch (crit.op) {
      case 'gt': return x != null && v > x;
      case 'ge': return x != null && v >= x;
      case 'lt': return x != null && v < x;
      case 'le': return x != null && v <= x;
      case 'between': return x != null && y != null && v >= Math.min(x, y) && v <= Math.max(x, y);
      case 'top': return crit._cut != null && v >= crit._cut;
      case 'bottom': return crit._cut != null && v <= crit._cut;
    }
    return true;
  };
  const filterEnd = (sh, f) => { let r = Math.min(f.r2, Math.max(sh.maxR, f.r1)); const has = (y) => { for (let c = f.c1; c <= f.c2; c++) if (filled(sh, y, c)) return true; return false; }; while (r < sh.maxR && has(r + 1)) r++; return r; };
  // work out again which rows the filter hides
  O.applyFilter = (book, sh) => {
    const f = sh.filter, hide = {};
    if (!f) { if (Object.keys(sh.filtR).length) B.setProp(book, sh, 'filtR', {}); return 0; }
    const r2 = filterEnd(sh, f), cols = Object.keys(f.cols).map(Number).filter((c) => f.cols[c]);
    for (const c of cols) {
      const crit = f.cols[c];
      if (crit.op === 'top' || crit.op === 'bottom') { const nums = []; for (let r = f.r1 + 1; r <= r2; r++) { const v = B.value(book, sh, r, c); if (typeof v === 'number') nums.push(v); } nums.sort((x, y) => (crit.op === 'top' ? y - x : x - y)); const k = Math.max(1, Math.floor(numOf(crit.a) || 10)); crit._cut = nums.length ? nums[Math.min(k, nums.length) - 1] : null; }
    }
    let n = 0;
    if (cols.length) for (let r = f.r1 + 1; r <= r2; r++) { for (const c of cols) if (!O.filterTest(f.cols[c], B.value(book, sh, r, c), B.text(book, sh, r, c))) { hide[r] = 1; n++; break; } }
    if (r2 !== f.r2) B.setProp(book, sh, 'filter', Object.assign({}, f, { r2 }));
    B.setProp(book, sh, 'filtR', hide);
    return n;
  };
  O.setFilter = (book, sh, box) => { B.setProp(book, sh, 'filter', box ? { r1: box.r1, c1: box.c1, r2: box.r2, c2: box.c2, cols: {} } : null); O.applyFilter(book, sh); };
  O.filterCol = (book, sh, c, crit) => { const f = sh.filter; if (!f) return; const cols = Object.assign({}, f.cols); if (crit) cols[c] = crit; else delete cols[c]; B.setProp(book, sh, 'filter', Object.assign({}, f, { cols })); O.applyFilter(book, sh); };
  // what a column of the filtered table holds, for the tick list: [{ text, n }], in order
  O.filterValues = (book, sh, c) => {
    const f = sh.filter, m = new Map();
    if (!f) return [];
    const r2 = filterEnd(sh, f), others = Object.keys(f.cols).map(Number).filter((x) => x !== c && f.cols[x]);
    for (let r = f.r1 + 1; r <= r2; r++) {
      if (others.some((x) => !O.filterTest(f.cols[x], B.value(book, sh, r, x), B.text(book, sh, r, x)))) continue;   // rows another column already hides are left out
      const t = B.text(book, sh, r, c), e = m.get(t);
      if (e) e.n++; else m.set(t, { text: t, n: 1, v: B.value(book, sh, r, c) });
    }
    return [...m.values()].sort((a, b) => O.compare(a.v, b.v) || (a.text < b.text ? -1 : 1));
  };

  // ---------- tidying data ----------
  // rows whose chosen columns repeat an earlier row are taken out; the rest of the box closes up. Gives how many went.
  O.dedupe = (book, sh, box, cols, header) => {
    const r0 = box.r1 + (header ? 1 : 0), r2 = Math.min(box.r2, sh.maxR), c2 = Math.min(box.c2, Math.max(sh.maxC, box.c1));
    const seen = new Set(), keep = [];
    for (let r = r0; r <= r2; r++) { const key = cols.map((c) => { const v = B.value(book, sh, r, c); return v == null ? '' : typeof v === 'string' ? 's' + v.toLowerCase() : typeof v + ':' + String(v); }).join('\u0001'); if (!seen.has(key)) { seen.add(key); keep.push(r); } }
    const gone = r2 - r0 + 1 - keep.length;
    if (gone <= 0) return 0;
    const rows = keep.map((r) => { const row = []; for (let c = box.c1; c <= c2; c++) row.push(B.get(sh, r, c) || null); return row; });
    for (let i = 0; r0 + i <= r2; i++) for (let c = box.c1; c <= c2; c++) {
      const to = r0 + i;
      if (i < keep.length) { if (keep[i] !== to) B.setCell(book, sh, to, c, carry(rows[i][c - box.c1], to - keep[i], 0, false)); } else if (B.get(sh, to, c)) B.setCell(book, sh, to, c, null);
    }
    return gone;
  };
  // "a, b, c" in one cell → three cells. Text in quotes stays in one piece.
  O.splitLine = (t, delim) => {
    const out = [];
    let cur = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === '"') { if (q && t[i + 1] === '"') { cur += '"'; i++; } else q = !q; continue; }
      if (!q && t.startsWith(delim, i)) { out.push(cur); cur = ''; i += delim.length - 1; continue; }
      cur += ch;
    }
    out.push(cur);
    return delim === ' ' ? out.filter((x) => x !== '') : out;
  };
  O.split = (book, sh, box, delim) => {
    const c = box.c1, todo = [];
    let n = 0;
    B.eachIn(sh, { r1: box.r1, c1: c, r2: box.r2, c2: c }, (r, cc, cell) => { if (cell.f == null && typeof cell.v === 'string' && cell.v.includes(delim)) todo.push(r, cell.v); });
    for (let i = 0; i < todo.length; i += 2) { const parts = O.splitLine(todo[i + 1], delim); if (parts.length < 2) continue; n++; parts.forEach((p, j) => { if (c + j < MAXC && B.setInput(book, sh, todo[i], c + j, p.trim())) B.setValue(book, sh, todo[i], c + j, p.trim()); }); }
    return n;
  };

  // ---------- find and replace ----------
  // opts: { text, matchCase, whole (the whole cell), formulas (look inside formulas) }; gives fn(cell text) → true/false and the pattern
  const finder = (o) => { const esc = o.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), rx = new RegExp(o.whole ? '^' + esc + '$' : esc, o.matchCase ? 'g' : 'gi'); return rx; };
  const hay = (book, sh, r, c, cell, o) => (o.formulas && cell.f != null ? '=' + cell.f : cell.f != null ? B.text(book, sh, r, c) : typeof cell.v === 'string' ? cell.v : B.text(book, sh, r, c));
  // every place the text is found: [{ r, c }], in reading order
  O.findAll = (book, sh, o, box) => {
    if (!o.text) return [];
    const rx = finder(o), out = [];
    B.eachIn(sh, box || { r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, (r, c, cell) => { if (cell.v == null && cell.f == null) return; rx.lastIndex = 0; if (rx.test(hay(book, sh, r, c, cell, o))) out.push({ r, c }); });
    return out.sort((a, b) => a.r - b.r || a.c - b.c);
  };
  // swaps the text in the given cells; gives how many cells changed
  O.replaceIn = (book, sh, o, withText, places) => {
    const rx = finder(o);
    let n = 0;
    for (const p of places) {
      const cell = B.get(sh, p.r, p.c);
      if (!cell) continue;
      if (cell.f != null) { if (!o.formulas) continue; rx.lastIndex = 0; const next = ('=' + cell.f).replace(rx, () => withText); if (next !== '=' + cell.f && !B.setInput(book, sh, p.r, p.c, next)) n++; continue; }
      const was = typeof cell.v === 'string' ? cell.v : B.input(sh, p.r, p.c);
      rx.lastIndex = 0;
      const next = was.replace(rx, () => withText);
      if (next === was) continue;
      if (next === '') B.setCell(book, sh, p.r, p.c, B.mk(cell, { v: null })); else if (B.setInput(book, sh, p.r, p.c, next)) B.setValue(book, sh, p.r, p.c, next);
      n++;
    }
    return n;
  };

  // ---------- conditional formats ----------
  // a rule: { r1, c1, r2, c2, type, a, b, bg, c, bold } for gt lt ge le eq ne between contains top bottom dup;
  // { type: 'scale', lo, mid, hi } (colours); { type: 'bar', color }
  const mix = (a, b, t) => { const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16), ch = (i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0'); return '#' + ch(0) + ch(1) + ch(2); };
  O.mix = mix;
  const cache = new WeakMap();
  const statOf = (book, sh, rule) => {
    let s = cache.get(rule);
    if (s && s.rev === book.rev) return s;
    s = { rev: book.rev, min: Infinity, max: -Infinity, cut: null, dup: null };
    const nums = [], seen = rule.type === 'dup' ? new Map() : null;
    B.eachIn(sh, rule, (r, c, cell) => { const v = cell.dirty ? B.value(book, sh, r, c) : cell.v; if (typeof v === 'number') { nums.push(v); if (v < s.min) s.min = v; if (v > s.max) s.max = v; } if (seen && v != null) { const k = typeof v === 'string' ? v.toLowerCase() : v; seen.set(k, (seen.get(k) || 0) + 1); } });
    if (rule.type === 'top' || rule.type === 'bottom') { nums.sort((x, y) => (rule.type === 'top' ? y - x : x - y)); const k = Math.max(1, Math.floor(numOf(rule.a) || 10)); s.cut = nums.length ? nums[Math.min(k, nums.length) - 1] : null; }
    s.dup = seen;
    cache.set(rule, s);
    return s;
  };
  const paint = (rule) => { const o = {}; if (rule.bg) o.bg = rule.bg; if (rule.c) o.c = rule.c; if (rule.bold) o.b = true; return o; };
  // what the rules add to one cell's look: null, or { bg, c, b, bar: { t, color } }
  O.cfAt = (book, sh, r, c, v) => {
    let out = null;
    for (const rule of sh.cf) {
      if (r < rule.r1 || r > rule.r2 || c < rule.c1 || c > rule.c2 || v == null) continue;
      let hit = null;
      const num = typeof v === 'number';
      switch (rule.type) {
        case 'gt': case 'lt': case 'ge': case 'le': { const x = numOf(rule.a); if (num && x != null && (rule.type === 'gt' ? v > x : rule.type === 'lt' ? v < x : rule.type === 'ge' ? v >= x : v <= x)) hit = paint(rule); break; }
        case 'between': { const x = numOf(rule.a), y = numOf(rule.b); if (num && x != null && y != null && v >= Math.min(x, y) && v <= Math.max(x, y)) hit = paint(rule); break; }
        case 'eq': case 'ne': { const x = numOf(rule.a), same = num && x != null ? v === x : String(isErr(v) ? v.code : v).toLowerCase() === String(rule.a == null ? '' : rule.a).toLowerCase(); if (same === (rule.type === 'eq')) hit = paint(rule); break; }
        case 'contains': if (String(isErr(v) ? v.code : typeof v === 'string' ? v : K.format(v, null)).toLowerCase().includes(String(rule.a == null ? '' : rule.a).toLowerCase())) hit = paint(rule); break;
        case 'top': case 'bottom': { const s = statOf(book, sh, rule); if (num && s.cut != null && (rule.type === 'top' ? v >= s.cut : v <= s.cut)) hit = paint(rule); break; }
        case 'dup': { const s = statOf(book, sh, rule); if ((s.dup.get(typeof v === 'string' ? v.toLowerCase() : v) || 0) > 1) hit = paint(rule); break; }
        case 'scale': { if (!num) break; const s = statOf(book, sh, rule), t = s.max > s.min ? (v - s.min) / (s.max - s.min) : 0.5; hit = { bg: rule.mid ? (t < 0.5 ? mix(rule.lo, rule.mid, t * 2) : mix(rule.mid, rule.hi, t * 2 - 1)) : mix(rule.lo, rule.hi, t) }; break; }
        case 'bar': { if (!num) break; const s = statOf(book, sh, rule), lo = Math.min(0, s.min), span = Math.max(s.max, 0) - lo; hit = { bar: { t: span > 0 ? (v - lo) / span : 0, color: rule.color || '#5b9bd5' } }; break; }
      }
      if (hit) out = Object.assign(out || {}, hit);
    }
    return out;
  };

  // ---------- pick-from-a-list cells ----------
  // a rule: { r1, c1, r2, c2, list: ['Yes', 'No'] } or { …, src: 'Sheet2!A1:A9' }
  O.validAt = (sh, r, c) => { for (let i = sh.valid.length - 1; i >= 0; i--) { const v = sh.valid[i]; if (r >= v.r1 && r <= v.r2 && c >= v.c1 && c <= v.c2) return v; } return null; };
  O.validItems = (book, sh, rule) => {
    if (!rule.src) return (rule.list || []).map(String);
    const m = /^(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(.+)$/.exec(rule.src), box = m && K.parseBox(m[3]), from = m && (m[1] || m[2]) ? B.sheetNamed(book, (m[1] || m[2]).replace(/''/g, "'")) : sh, out = [];
    if (!box || !from) return [];
    B.eachIn(from, box, (r, c) => { const t = B.text(book, from, r, c); if (t !== '' && !out.includes(t)) out.push(t); });
    return out;
  };

  // ---------- quick total ----------
  // where totals should go for a selection, and what they add up: [{ r, c, f }] (empty when there is nothing to add)
  O.quickTotal = (book, sh, box) => {
    const isNum = (r, c) => r >= 0 && c >= 0 && typeof B.value(book, sh, r, c) === 'number';
    const out = [];
    if (box.r1 === box.r2 && box.c1 === box.c2) {
      const r = box.r1, c = box.c1;
      let a = r - 1;
      while (a >= 0 && isNum(a, c)) a--;
      if (a < r - 1) return [{ r, c, f: `SUM(${K.addr(a + 1, c)}:${K.addr(r - 1, c)})` }];
      a = c - 1;
      while (a >= 0 && isNum(r, a)) a--;
      if (a < c - 1) return [{ r, c, f: `SUM(${K.addr(r, a + 1)}:${K.addr(r, c - 1)})` }];
      return out;
    }
    const r2 = Math.min(box.r2, sh.maxR), c2 = Math.min(box.c2, sh.maxC);
    if (box.r1 === box.r2) {
      // one row: the total goes at its right end
      let last = c2; while (last >= box.c1 && !filled(sh, box.r1, last)) last--;
      let any = false; for (let c = box.c1; c <= last; c++) if (isNum(box.r1, c)) any = true;
      if (any && last + 1 < MAXC) out.push({ r: box.r1, c: last + 1, f: `SUM(${K.addr(box.r1, box.c1)}:${K.addr(box.r1, last)})` });
      return out;
    }
    let last = r2;
    const rowEmpty = (r) => { for (let c = box.c1; c <= c2; c++) if (filled(sh, r, c)) return false; return true; };
    while (last >= box.r1 && rowEmpty(last)) last--;
    if (last < box.r1) return out;
    let first = box.r1;
    for (let c = box.c1; c <= c2; c++) { let any = false; for (let r = box.r1; r <= last; r++) if (isNum(r, c)) { any = true; break; } if (!any) continue; let top = first; while (top <= last && !isNum(top, c)) top++; out.push({ r: last + 1, c, f: `SUM(${K.addr(top, c)}:${K.addr(last, c)})` }); }
    return out.filter((t) => t.r < MAXR);
  };

  return O;
})();
