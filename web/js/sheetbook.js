'use strict';
// EPIC PDF — a workbook in memory. Sheets hold only the cells that have something in them (a map from
// row * 16384 + column to the cell), so a sheet with a hundred thousand rows costs what its filled cells cost.
// This file keeps the cells, knows which formulas look at which cells, works out only what a change touched (in
// the right order, however long the chain), records every change so it can be undone, moves everything when rows
// or columns are put in or taken out, and turns a workbook into the .epicsheet project file and back.
// No screen code. Written for this app.

CC.SheetBook = (() => {
  const B = {};
  const K = CC.SheetCalc, { KEY, MAXR, MAXC, ERR, isErr } = K;
  const uid = (p) => p + Math.random().toString(36).slice(2, 9);

  // ---------- looks ----------
  // A cell's look is a small frozen object shared by every cell that looks the same:
  // b i u st (bold, italic, underline, strike) · fs (size in points) · c (text colour) · bg (fill) · al (l c r) ·
  // va (t m b) · wr (wrap) · nf (number format) · bt bb bl br (border colours)
  const looks = new Map();
  B.style = (o) => {
    if (!o) return undefined;
    const keys = Object.keys(o).filter((k) => o[k] != null && o[k] !== false && o[k] !== '').sort();
    if (!keys.length) return undefined;
    const clean = {};
    for (const k of keys) clean[k] = o[k];
    const id = JSON.stringify(clean);
    let s = looks.get(id);
    if (!s) { if (looks.size > 30000) looks.clear(); s = Object.freeze(clean); looks.set(id, s); }
    return s;
  };
  B.styleWith = (s, patch) => B.style(Object.assign({}, s || {}, patch));

  // ---------- sheets and books ----------
  B.newSheet = (name) => ({
    id: uid('s'), name, color: null, cells: new Map(), maxR: -1, maxC: -1,
    colW: {}, rowH: {}, hidR: {}, hidC: {}, filtR: {}, merges: [], freeze: { r: 0, c: 0 }, filter: null, cf: [], valid: [], charts: [],
    defW: 96, defH: 24, grid: true,
    dep1: new Map(), depB: new Map(), depC: new Map(), depBig: new Set(),
  });
  B.newBook = (name) => ({ id: uid('b'), name: name || 'Untitled spreadsheet', path: null, sheets: [B.newSheet('Sheet1')], active: 0, changed: false, rev: 0, undo: [], redo: [], tx: null, txDepth: 0, queue: [], vol: new Set(), cost: 0 });
  B.sheetNamed = (book, name) => { const n = String(name).toLowerCase(); for (const s of book.sheets) if (s.name.toLowerCase() === n) return s; return null; };
  // a name no other sheet has: "Sheet2", "Marks (2)" …
  B.freeName = (book, base) => {
    base = String(base || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
    if (!B.sheetNamed(book, base)) return base;
    const m = /^(.*?)(\d+)$/.exec(base);
    for (let i = m ? +m[2] + 1 : 2; ; i++) { const n = m ? m[1] + i : `${base.slice(0, 26)} (${i})`; if (!B.sheetNamed(book, n)) return n; }
  };
  B.get = (sh, r, c) => sh.cells.get(r * KEY + c);
  // a cell is { v, f, s, n }: value, formula (without the =), look, note. Cells are replaced, never changed in
  // place, so an undo step can simply keep the old ones.
  const mk = (old, patch) => {
    const v = 'v' in patch ? patch.v : old ? old.v : null, f = 'f' in patch ? patch.f : old ? old.f : null;
    const s = 's' in patch ? patch.s : old ? old.s : undefined, n = 'n' in patch ? patch.n : old ? old.n : undefined;
    if ((v == null || v === '') && f == null && !s && !n) return null;
    const cell = { v: v === '' ? null : v };
    if (f != null) cell.f = f;
    if (s) cell.s = s;
    if (n) cell.n = n;
    return cell;
  };
  B.mk = mk;

  // ---------- who looks at whom ----------
  const bucket = (r, c) => (r >> 7) * 2048 + (c >> 3);
  const add1 = (map, k, cell) => { const cur = map.get(k); if (!cur) map.set(k, cell); else if (Array.isArray(cur)) cur.push(cell); else map.set(k, [cur, cell]); };
  const del1 = (map, k, cell) => { const cur = map.get(k); if (cur === cell) map.delete(k); else if (Array.isArray(cur)) { const i = cur.indexOf(cell); if (i >= 0) cur.splice(i, 1); if (cur.length === 1) map.set(k, cur[0]); else if (!cur.length) map.delete(k); } };
  const astOf = (cell) => { if (cell.ast === undefined) { try { cell.ast = K.parse(cell.f); } catch (e) { cell.ast = null; } } return cell.ast; };
  B.astOf = astOf;
  const register = (book, cell) => {
    const ast = astOf(cell);
    cell.reg = null;
    if (!ast) return;
    if (ast.vol) book.vol.add(cell);
    const reg = [];
    for (const d of K.depsOf(ast)) {
      const sh = d.sh == null ? cell.at.sh : B.sheetNamed(book, d.sh);
      if (!sh) continue;
      if (d.r1 === d.r2 && d.c1 === d.c2) { const k = d.r1 * KEY + d.c1; add1(sh.dep1, k, cell); reg.push(sh.dep1, k); continue; }
      const rec = { r1: d.r1, c1: d.c1, r2: d.r2, c2: d.c2, cell };
      const rb = (d.r2 >> 7) - (d.r1 >> 7) + 1, cb = (d.c2 >> 3) - (d.c1 >> 3) + 1;
      if (rb * cb <= 64) {
        for (let i = d.r1 >> 7; i <= d.r2 >> 7; i++) for (let j = d.c1 >> 3; j <= d.c2 >> 3; j++) { const k = i * 2048 + j; let set = sh.depB.get(k); if (!set) sh.depB.set(k, (set = new Set())); set.add(rec); reg.push(set, rec); }
      } else if (d.c2 - d.c1 < 16) {
        for (let j = d.c1; j <= d.c2; j++) { let set = sh.depC.get(j); if (!set) sh.depC.set(j, (set = new Set())); set.add(rec); reg.push(set, rec); }
      } else { sh.depBig.add(rec); reg.push(sh.depBig, rec); }
    }
    cell.reg = reg;
  };
  const unregister = (book, cell) => {
    const reg = cell.reg;
    book.vol.delete(cell);
    if (!reg) return;
    for (let i = 0; i < reg.length; i += 2) { if (reg[i] instanceof Map) del1(reg[i], reg[i + 1], cell); else reg[i].delete(reg[i + 1]); }
    cell.reg = null;
  };
  const mark = (book, cell) => { if (cell.dirty) return false; cell.dirty = true; book.queue.push(cell); return true; };
  const markAll = (book) => { for (const sh of book.sheets) for (const cell of sh.cells.values()) if (cell.f != null && cell.ast) mark(book, cell); };
  // everything that looks at these cells (and what looks at that, and so on) needs working out again
  const poke = (book, list) => {
    const q = list;
    let work = 0;
    const hit = (cell) => { if (mark(book, cell)) q.push(cell.at.sh, cell.at.r, cell.at.c); };
    while (q.length) {
      const c = q.pop(), r = q.pop(), sh = q.pop();
      const one = sh.dep1.get(r * KEY + c);
      if (one) { if (Array.isArray(one)) { for (let i = 0; i < one.length; i++) hit(one[i]); work += one.length; } else hit(one); }
      const b = sh.depB.get(bucket(r, c));
      if (b) { work += b.size; for (const rec of b) if (r >= rec.r1 && r <= rec.r2 && c >= rec.c1 && c <= rec.c2) hit(rec.cell); }
      const cl = sh.depC.get(c);
      if (cl) { work += cl.size; for (const rec of cl) if (r >= rec.r1 && r <= rec.r2) hit(rec.cell); }
      if (sh.depBig.size) { work += sh.depBig.size; for (const rec of sh.depBig) if (r >= rec.r1 && r <= rec.r2 && c >= rec.c1 && c <= rec.c2) hit(rec.cell); }
      if (work > 4e6) { markAll(book); return; }
    }
  };
  // start again from nothing: after rows moved, a sheet was added or renamed, or an undo of such a step
  B.rebuild = (book) => {
    book.vol.clear(); book.queue = [];
    for (const sh of book.sheets) { sh.dep1 = new Map(); sh.depB = new Map(); sh.depC = new Map(); sh.depBig = new Set(); }
    for (const sh of book.sheets) {
      let maxR = -1, maxC = -1;
      for (const [k, cell] of sh.cells) {
        const r = Math.floor(k / KEY), c = k - r * KEY;
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
        if (cell.f != null) { cell.at = { sh, r, c }; cell.dirty = false; cell.busy = false; }
      }
      sh.maxR = maxR; sh.maxC = maxC;
    }
    for (const sh of book.sheets) for (const cell of sh.cells.values()) if (cell.f != null) register(book, cell);
  };

  // ---------- working formulas out ----------
  class Defer { constructor(cell) { this.cell = cell; } }
  const LIMIT = 120;
  const engine = (book) => {
    if (book.ctx) return book.ctx;
    let depth = 0;
    const ctx = { sh: null, r: 0, c: 0, find: (name) => B.sheetNamed(book, name) };
    const run = (cell) => {
      const sh = ctx.sh, r = ctx.r, c = ctx.c;
      cell.busy = true; depth++;
      try {
        ctx.sh = cell.at.sh; ctx.r = cell.at.r; ctx.c = cell.at.c;
        cell.v = K.evaluate(cell.ast, ctx);
        cell.dirty = false;
      } finally { cell.busy = false; depth--; ctx.sh = sh; ctx.r = r; ctx.c = c; }
    };
    ctx.val = (sh, r, c) => {
      const cell = sh.cells.get(r * KEY + c);
      if (!cell) return null;
      if (cell.dirty) {
        if (cell.busy) return ERR.LOOP;
        if (depth >= LIMIT) throw new Defer(cell);
        run(cell);
      }
      return cell.v;
    };
    // one cell's value made current, however long the chain of cells behind it is: when the chain gets deep the
    // work is set aside, the far end is done first, and the rest is picked up again from there
    ctx.settle = (cell) => {
      const stack = [cell], waiting = new Set(stack);
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (!top.dirty) { stack.pop(); waiting.delete(top); continue; }
        try { depth = 0; run(top); stack.pop(); waiting.delete(top); } catch (e) {
          if (!(e instanceof Defer)) { depth = 0; throw e; }
          if (waiting.has(e.cell)) { e.cell.v = ERR.LOOP; e.cell.dirty = false; }   // it is waiting for itself: a circle
          else { stack.push(e.cell); waiting.add(e.cell); }
        }
      }
      depth = 0;
    };
    return (book.ctx = ctx);
  };
  B.ctx = (book, sh, r, c) => { const x = engine(book); x.sh = sh; x.r = r || 0; x.c = c || 0; return x; };
  // everything that is waiting gets worked out now
  B.calc = (book, volatile) => {
    const ctx = engine(book);
    if (volatile && book.vol.size) { const list = []; for (const cell of book.vol) if (cell.at && mark(book, cell)) list.push(cell.at.sh, cell.at.r, cell.at.c); poke(book, list); }
    const q = book.queue;
    book.queue = [];
    for (let i = 0; i < q.length; i++) if (q[i].dirty) { try { ctx.settle(q[i]); } catch (e) { q[i].v = ERR.VALUE; q[i].dirty = false; console.warn('sheet', e); } }
    book.rev++;
  };
  B.value = (book, sh, r, c) => { const cell = sh.cells.get(r * KEY + c); if (!cell) return null; if (cell.dirty) engine(book).settle(cell); return cell.v; };
  // what the cell shows
  B.text = (book, sh, r, c) => { const cell = sh.cells.get(r * KEY + c); if (!cell) return ''; if (cell.dirty) engine(book).settle(cell); return K.format(cell.v, cell.s && cell.s.nf); };
  // what the formula bar shows
  B.input = (sh, r, c) => { const cell = sh.cells.get(r * KEY + c); return !cell ? '' : cell.f != null ? '=' + cell.f : K.editText(cell.v, cell.s && cell.s.nf); };
  // a one-off sum on the side: "=A1*2" worked out as if it stood in (r, c), without putting it anywhere
  B.peek = (book, sh, r, c, formula) => { try { return K.evaluate(K.parse(formula), B.ctx(book, sh, r, c)); } catch (e) { return isErr(e) ? e : ERR.VALUE; } };

  // ---------- changes, recorded so they can be taken back ----------
  B.begin = (book, label) => { if (book.txDepth++ === 0) book.tx = { label: label || 'Change', cells: new Map(), props: new Map(), maps: new Map(), book: null, struct: false, touched: [], n: 0 }; return book.tx; };
  B.commit = (book) => {
    if (--book.txDepth > 0) return null;
    const tx = book.tx;
    book.tx = null;
    if (!tx.cells.size && !tx.props.size && !tx.maps.size && !tx.book) return null;
    const step = { label: tx.label, cells: [], props: [], maps: [], book: null, struct: tx.struct, sel: tx.sel || null, cost: 200 };
    for (const [sh, m] of tx.cells) { const keys = [...m.keys()]; step.cells.push({ sh, keys, before: keys.map((k) => m.get(k)), after: keys.map((k) => sh.cells.get(k)) }); step.cost += keys.length * 48; }
    for (const [sh, m] of tx.props) for (const [name, before] of m) { step.props.push({ sh, name, before, after: sh[name] }); step.cost += 400; }
    for (const [sh, before] of tx.maps) { step.maps.push({ sh, before, after: sh.cells }); step.cost += (before.size + sh.cells.size) * 60; }
    if (tx.book) step.book = { before: tx.book, after: { sheets: book.sheets.slice(), active: book.active } };
    if (tx.struct) { B.rebuild(book); markAll(book); } else if (tx.touched.length > 150000) markAll(book); else poke(book, tx.touched);
    B.calc(book, true);
    book.undo.push(step); book.redo = []; book.cost += step.cost;
    while (book.undo.length > 200 || (book.cost > 160e6 && book.undo.length > 1)) book.cost -= book.undo.shift().cost;
    book.changed = true;
    return step;
  };
  B.run = (book, label, fn) => { B.begin(book, label); try { return fn(); } finally { B.commit(book); } };
  const noteCell = (book, sh, k, old) => { const tx = book.tx; if (!tx) return; let m = tx.cells.get(sh); if (!m) tx.cells.set(sh, (m = new Map())); if (!m.has(k)) m.set(k, old); };
  // The one door every cell change goes through. `cell` is a new cell from mk(), or null to empty the place.
  B.setCell = (book, sh, r, c, cell) => {
    const k = r * KEY + c, old = sh.cells.get(k);
    if (old === cell || (!old && !cell)) return;
    noteCell(book, sh, k, old);
    if (old && old.f != null) unregister(book, old);
    if (cell) {
      sh.cells.set(k, cell);
      if (r > sh.maxR) sh.maxR = r;
      if (c > sh.maxC) sh.maxC = c;
      if (cell.f != null) { cell.at = { sh, r, c }; cell.dirty = false; register(book, cell); if (cell.ast) mark(book, cell); else if (cell.v == null) cell.v = ERR.NAME; }
    } else sh.cells.delete(k);
    if (book.tx) book.tx.touched.push(sh, r, c); else poke(book, [sh, r, c]);
  };
  B.setProp = (book, sh, name, value) => { const tx = book.tx; if (tx) { let m = tx.props.get(sh); if (!m) tx.props.set(sh, (m = new Map())); if (!m.has(name)) m.set(name, sh[name]); } sh[name] = value; };
  const swapCells = (book, sh, fresh) => { const tx = book.tx; if (tx) { if (!tx.maps.has(sh)) tx.maps.set(sh, sh.cells); tx.struct = true; } sh.cells = fresh; };
  B.swapCells = swapCells;
  B.setSheets = (book, sheets, active) => { const tx = book.tx; if (tx) { if (!tx.book) tx.book = { sheets: book.sheets.slice(), active: book.active }; tx.struct = true; } book.sheets = sheets; book.active = Math.max(0, Math.min(sheets.length - 1, active)); };

  // what is typed into a cell. Gives back null, or a sentence saying why the formula cannot be read.
  B.setInput = (book, sh, r, c, text) => {
    const old = B.get(sh, r, c), nf = old && old.s && old.s.nf;
    if (text.length > 1 && text[0] === '=') {
      let ast;
      try { ast = K.parse(text.slice(1)); } catch (e) { return e.message || 'This formula could not be read.'; }
      const cell = mk(old, { v: null, f: K.toText(ast) });
      cell.ast = ast;
      B.setCell(book, sh, r, c, cell);
      return null;
    }
    if (nf === '@') { B.setCell(book, sh, r, c, mk(old, { v: text, f: null })); return null; }
    const p = K.parseInput(text);
    let s = old && old.s;
    if (p.nf && (!nf || /^general$/i.test(nf) || K.formatKind(nf) !== K.formatKind(p.nf)) && !(nf && K.formatKind(p.nf) === 'number')) s = B.styleWith(s, { nf: p.nf });
    B.setCell(book, sh, r, c, mk(old, { v: p.v, f: null, s }));
    return null;
  };
  B.setValue = (book, sh, r, c, v) => B.setCell(book, sh, r, c, mk(B.get(sh, r, c), { v, f: null }));
  B.setFormula = (book, sh, r, c, f) => { const cell = mk(B.get(sh, r, c), { v: null, f }); B.setCell(book, sh, r, c, cell); };
  B.setStyle = (book, sh, r, c, patch) => { const old = B.get(sh, r, c), s = B.styleWith(old && old.s, patch); if ((old && old.s) === s) return; const cell = mk(old, { s }); if (cell && old && old.f != null) { cell.ast = old.ast; cell.v = old.v; } B.setCell(book, sh, r, c, cell); };
  B.setNote = (book, sh, r, c, n) => { const old = B.get(sh, r, c), cell = mk(old, { n: n || undefined }); if (cell && old && old.f != null) cell.ast = old.ast; B.setCell(book, sh, r, c, cell); };
  // every filled cell in a box: fn(r, c, cell). Looks only where something can be.
  B.eachIn = (sh, box, fn) => {
    const r2 = Math.min(box.r2, sh.maxR), c2 = Math.min(box.c2, sh.maxC);
    if (box.r1 > r2 || box.c1 > c2) return;
    const area = (r2 - box.r1 + 1) * (c2 - box.c1 + 1);
    if (area <= sh.cells.size * 3 || area < 4096) { for (let r = box.r1; r <= r2; r++) for (let c = box.c1; c <= c2; c++) { const cell = sh.cells.get(r * KEY + c); if (cell) fn(r, c, cell); } return; }
    const keys = [];
    for (const k of sh.cells.keys()) { const r = Math.floor(k / KEY), c = k - r * KEY; if (r >= box.r1 && r <= r2 && c >= box.c1 && c <= c2) keys.push(k); }
    keys.sort((a, b) => a - b);
    for (const k of keys) { const r = Math.floor(k / KEY); fn(r, k - r * KEY, sh.cells.get(k)); }
  };
  // what: 'values' (what is in the cells) · 'formats' (how they look) · 'notes' · 'all'
  B.clear = (book, sh, box, what) => {
    const todo = [];
    B.eachIn(sh, box, (r, c, cell) => todo.push(r, c, cell));
    for (let i = 0; i < todo.length; i += 3) {
      const old = todo[i + 2];
      const cell = what === 'all' ? null : what === 'formats' ? mk(old, { s: undefined }) : what === 'notes' ? mk(old, { n: undefined }) : mk(old, { v: null, f: null });
      if (cell && old.f != null && cell.f != null) { cell.ast = old.ast; cell.v = old.v; }
      B.setCell(book, sh, todo[i], todo[i + 1], cell);
    }
  };

  // ---------- undo and redo ----------
  const apply = (book, step, way) => {
    if (step.book) { book.sheets = step.book[way].sheets.slice(); book.active = step.book[way].active; }
    for (const m of step.maps) m.sh.cells = m[way];
    const touched = [];
    for (const g of step.cells) {
      const sh = g.sh, list = g[way];
      for (let i = 0; i < g.keys.length; i++) {
        const k = g.keys[i], cur = sh.cells.get(k), cell = list[i], r = Math.floor(k / KEY), c = k - r * KEY;
        if (!step.struct && cur && cur.f != null) unregister(book, cur);
        if (cell) {
          sh.cells.set(k, cell);
          if (r > sh.maxR) sh.maxR = r;
          if (c > sh.maxC) sh.maxC = c;
          if (!step.struct && cell.f != null) { cell.at = { sh, r, c }; cell.dirty = false; register(book, cell); if (cell.ast) mark(book, cell); }
        } else sh.cells.delete(k);
        touched.push(sh, r, c);
      }
    }
    for (const p of step.props) p.sh[p.name] = p[way];
    if (step.struct) { B.rebuild(book); markAll(book); } else if (touched.length > 150000) markAll(book); else poke(book, touched);
    B.calc(book, true);
    book.changed = true;
  };
  B.undo = (book) => { const s = book.undo.pop(); if (!s) return null; apply(book, s, 'before'); book.redo.push(s); return s; };
  B.redo = (book) => { const s = book.redo.pop(); if (!s) return null; apply(book, s, 'after'); book.undo.push(s); return s; };

  // ---------- rows and columns put in or taken out ----------
  // a box after such a move; null when all of it was taken out
  B.shiftBox = (b, axis, at, n) => {
    const row = axis === 'row', lo = row ? b.r1 : b.c1, hi = row ? b.r2 : b.c2, max = (row ? MAXR : MAXC) - 1;
    let a = lo, z = hi;
    if (n > 0) { if (a >= at) a += n; if (z >= at) z += n; if (a > max) return null; z = Math.min(z, max); }
    else { const end = at - n - 1; if (lo >= at && hi <= end) return null; a = lo > end ? lo + n : lo >= at ? at : lo; z = hi > end ? hi + n : hi >= at ? at - 1 : hi; }
    return row ? Object.assign({}, b, { r1: a, r2: z }) : Object.assign({}, b, { c1: a, c2: z });
  };
  const shiftIdx = (o, at, n) => { const out = {}; for (const k of Object.keys(o)) { const i = +k; if (n > 0) out[i >= at ? i + n : i] = o[k]; else if (i < at) out[i] = o[k]; else if (i > at - n - 1) out[i + n] = o[k]; } return out; };
  const boxes = (list, axis, at, n) => list.map((b) => B.shiftBox(b, axis, at, n)).filter(Boolean);
  // n > 0 puts n empty rows (axis 'row') or columns ('col') in before `at`; n < 0 takes -n of them out, starting at `at`
  B.shift = (book, sh, axis, at, n) => {
    if (!n) return;
    const row = axis === 'row', fresh = new Map(), end = at - n - 1, max = row ? MAXR : MAXC;
    for (const [k, cell] of sh.cells) {
      let r = Math.floor(k / KEY), c = k - r * KEY;
      const p = row ? r : c;
      let np = p;
      if (n > 0) { if (p >= at) np = p + n; } else if (p >= at) { if (p <= end) continue; np = p + n; }
      if (np >= max) continue;
      if (row) r = np; else c = np;
      let out = cell;
      if (cell.f != null) {
        const ast = astOf(cell), moved = ast ? K.shiftAst(ast, true, sh.name, axis, at, n) : null;
        out = { v: cell.v, f: moved && moved !== ast ? K.toText(moved) : cell.f };
        if (cell.s) out.s = cell.s;
        if (cell.n) out.n = cell.n;
        out.ast = moved || null;
      }
      fresh.set(r * KEY + c, out);
    }
    swapCells(book, sh, fresh);
    for (const other of book.sheets) {
      if (other === sh) continue;
      const todo = [];
      for (const [k, cell] of other.cells) { if (cell.f == null) continue; const ast = astOf(cell); if (!ast) continue; const moved = K.shiftAst(ast, false, sh.name, axis, at, n); if (moved !== ast) todo.push(k, cell, moved); }
      for (let i = 0; i < todo.length; i += 3) { const k = todo[i], old = todo[i + 1], cell = mk(old, { f: K.toText(todo[i + 2]) }); cell.ast = todo[i + 2]; B.setCell(book, other, Math.floor(k / KEY), k % KEY, cell); }
    }
    B.setProp(book, sh, row ? 'rowH' : 'colW', shiftIdx(row ? sh.rowH : sh.colW, at, n));
    B.setProp(book, sh, row ? 'hidR' : 'hidC', shiftIdx(row ? sh.hidR : sh.hidC, at, n));
    if (row) B.setProp(book, sh, 'filtR', shiftIdx(sh.filtR, at, n));
    B.setProp(book, sh, 'merges', boxes(sh.merges, axis, at, n).filter((m) => m.r1 !== m.r2 || m.c1 !== m.c2));
    B.setProp(book, sh, 'cf', boxes(sh.cf, axis, at, n));
    B.setProp(book, sh, 'valid', boxes(sh.valid, axis, at, n));
    B.setProp(book, sh, 'charts', sh.charts.map((ch) => { const b = B.shiftBox(ch.range, axis, at, n); return b ? Object.assign({}, ch, { range: b }) : Object.assign({}, ch, { gone: true }); }));
    if (sh.filter) { const f = B.shiftBox(sh.filter, axis, at, n); B.setProp(book, sh, 'filter', f ? Object.assign(f, { cols: row ? sh.filter.cols : shiftIdx(sh.filter.cols, at, n) }) : null); if (!f) B.setProp(book, sh, 'filtR', {}); }
    const fz = row ? sh.freeze.r : sh.freeze.c;
    if (fz > at) { const nz = n > 0 ? fz + n : Math.max(at, fz + n); B.setProp(book, sh, 'freeze', row ? { r: nz, c: sh.freeze.c } : { r: sh.freeze.r, c: nz }); }
  };

  // ---------- sheets ----------
  B.addSheet = (book, name, at) => { const sh = B.newSheet(B.freeName(book, name || 'Sheet1')); const list = book.sheets.slice(); const i = at == null ? list.length : at; list.splice(i, 0, sh); B.setSheets(book, list, i); return sh; };
  B.removeSheet = (book, sh) => { if (book.sheets.length < 2) return false; const i = book.sheets.indexOf(sh); B.setSheets(book, book.sheets.filter((s) => s !== sh), i < book.active ? book.active - 1 : Math.min(book.active, book.sheets.length - 2)); return true; };
  B.moveSheet = (book, sh, to) => { const list = book.sheets.filter((s) => s !== sh); to = Math.max(0, Math.min(list.length, to)); list.splice(to, 0, sh); B.setSheets(book, list, to); };
  // a new name for a sheet; every formula that names the sheet follows
  B.renameSheet = (book, sh, name) => {
    name = String(name).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
    if (!name || name === sh.name) return !!name;
    const clash = B.sheetNamed(book, name);
    if (clash && clash !== sh) return false;
    const was = sh.name;
    for (const s of book.sheets) {
      const todo = [];
      for (const [k, cell] of s.cells) { if (cell.f == null) continue; const ast = astOf(cell); if (!ast) continue; const next = K.renameAst(ast, was, name); if (next !== ast) todo.push(k, cell, next); }
      for (let i = 0; i < todo.length; i += 3) { const k = todo[i], cell = mk(todo[i + 1], { f: K.toText(todo[i + 2]) }); cell.ast = todo[i + 2]; cell.v = todo[i + 1].v; B.setCell(book, s, Math.floor(k / KEY), k % KEY, cell); }
    }
    B.setProp(book, sh, 'name', name);
    if (book.tx) book.tx.struct = true;
    return true;
  };
  // a second copy of a sheet, placed right after it
  B.copySheet = (book, sh) => {
    const d = B.newSheet(B.freeName(book, sh.name + ' copy'));
    for (const [k, cell] of sh.cells) { const c = { v: cell.v }; if (cell.f != null) { c.f = cell.f; c.ast = cell.ast; } if (cell.s) c.s = cell.s; if (cell.n) c.n = cell.n; d.cells.set(k, c); }
    for (const p of ['colW', 'rowH', 'hidR', 'hidC', 'filtR', 'merges', 'freeze', 'filter', 'cf', 'valid', 'charts']) d[p] = JSON.parse(JSON.stringify(sh[p]));
    d.charts = d.charts.map((c) => Object.assign(c, { id: uid('c') }));
    d.color = sh.color; d.defW = sh.defW; d.defH = sh.defH; d.grid = sh.grid;
    const list = book.sheets.slice(), i = list.indexOf(sh) + 1;
    list.splice(i, 0, d);
    B.setSheets(book, list, i);
    return d;
  };

  // ---------- the project file (.epicsheet) ----------
  const enc = (v) => (isErr(v) ? { e: v.code } : v === undefined ? null : v);
  const dec = (v) => (v && typeof v === 'object' ? K.errOf(v.e) || ERR.VALUE : v);
  B.toJSON = (book) => {
    const styles = [], idx = new Map();
    const sid = (s) => { if (!s) return 0; let i = idx.get(s); if (!i) { styles.push(s); i = styles.length; idx.set(s, i); } return i; };
    const sheets = book.sheets.map((sh) => {
      const keys = [...sh.cells.keys()].sort((a, b) => a - b), cells = [];
      for (const k of keys) {
        const cell = sh.cells.get(k), r = Math.floor(k / KEY), row = [r, k - r * KEY, enc(cell.dirty ? B.value(book, sh, r, k - r * KEY) : cell.v), sid(cell.s)];
        if (cell.f != null || cell.n) row.push(cell.f != null ? cell.f : null);
        if (cell.n) row.push(cell.n);
        cells.push(row);
      }
      return { name: sh.name, color: sh.color, defW: sh.defW, defH: sh.defH, grid: sh.grid, colW: sh.colW, rowH: sh.rowH, hidR: sh.hidR, hidC: sh.hidC, filtR: sh.filtR, merges: sh.merges, freeze: sh.freeze, filter: sh.filter, cf: sh.cf.map((r) => { const o = Object.assign({}, r); delete o._s; return o; }), valid: sh.valid, charts: sh.charts, cells };
    });
    return { format: 'epic-sheet', version: 1, name: book.name, active: book.active, styles, sheets };
  };
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const boxOk = (b) => b && [b.r1, b.c1, b.r2, b.c2].every((x) => Number.isInteger(x) && x >= 0) && b.r1 <= b.r2 && b.c1 <= b.c2 && b.r2 < MAXR && b.c2 < MAXC;
  B.fromJSON = (j) => {
    if (!j || j.format !== 'epic-sheet' || !Array.isArray(j.sheets) || !j.sheets.length) throw new Error('That is not an EPIC spreadsheet.');
    const book = B.newBook(String(j.name || 'Untitled spreadsheet'));
    const styles = (Array.isArray(j.styles) ? j.styles : []).map((s) => B.style(obj(s)));
    book.sheets = [];
    for (const src of j.sheets) {
      const sh = B.newSheet(B.freeName(book, src.name || 'Sheet1'));
      sh.color = typeof src.color === 'string' ? src.color : null;
      if (src.defW > 10) sh.defW = +src.defW;
      if (src.defH > 6) sh.defH = +src.defH;
      sh.grid = src.grid !== false;
      for (const p of ['colW', 'rowH', 'hidR', 'hidC', 'filtR']) sh[p] = obj(src[p]);
      sh.merges = (Array.isArray(src.merges) ? src.merges : []).filter(boxOk);
      sh.cf = (Array.isArray(src.cf) ? src.cf : []).filter(boxOk);
      sh.valid = (Array.isArray(src.valid) ? src.valid : []).filter(boxOk);
      sh.charts = (Array.isArray(src.charts) ? src.charts : []).filter((c) => c && boxOk(c.range));
      sh.filter = boxOk(src.filter) ? Object.assign({ cols: {} }, src.filter) : null;
      const fz = obj(src.freeze);
      sh.freeze = { r: Math.max(0, fz.r | 0), c: Math.max(0, fz.c | 0) };
      for (const row of Array.isArray(src.cells) ? src.cells : []) {
        if (!Array.isArray(row) || !(row[0] >= 0 && row[0] < MAXR && row[1] >= 0 && row[1] < MAXC)) continue;
        const cell = { v: dec(row[2]) };
        if (row[3] && styles[row[3] - 1]) cell.s = styles[row[3] - 1];
        if (typeof row[4] === 'string') cell.f = row[4];
        if (typeof row[5] === 'string') cell.n = row[5];
        if (cell.v == null && cell.f == null && !cell.s && !cell.n) continue;
        sh.cells.set(row[0] * KEY + row[1], cell);
      }
      book.sheets.push(sh);
    }
    book.active = Math.max(0, Math.min(book.sheets.length - 1, j.active | 0));
    B.rebuild(book);
    // the answers saved in the file are kept as they are; only formulas without one, and ones that change by themselves, are worked out
    for (const sh of book.sheets) for (const cell of sh.cells.values()) if (cell.f != null && cell.ast && (cell.v == null || cell.ast.vol)) mark(book, cell);
    B.calc(book, false);
    book.rev = 0;
    return book;
  };
  // after cells were put straight into the maps (opening a file): find who looks at whom; all = work every formula out
  B.settle = (book, all) => { B.rebuild(book); for (const sh of book.sheets) for (const cell of sh.cells.values()) if (cell.f != null && cell.ast && (all || cell.v == null || cell.ast.vol)) mark(book, cell); B.calc(book, false); };

  B._ = { register, unregister, poke, mark, markAll, Defer };
  return B;
})();
