'use strict';
// EPIC PDF — the spreadsheet's arithmetic. Cell addresses, reading a formula (letters → tokens → a tree), working
// the tree out, rewriting the addresses in it when rows or columns move, number and date formats, and making sense
// of what is typed into a cell. There is no screen code in here, so all of it can be checked on its own
// (tests/sheet/run.js). The functions themselves (SUM, IF, VLOOKUP …) are in sheetfn.js.
// Written for this app; no other code is used. Dates are day numbers, counted the way XLSX files count them.

CC.SheetCalc = (() => {
  const K = {};
  const MAXR = 1048576, MAXC = 16384, KEY = 16384;   // a cell's key in a sheet's map is row * KEY + column
  K.MAXR = MAXR; K.MAXC = MAXC; K.KEY = KEY;

  // ---------- addresses ----------
  const colName = (c) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; };
  const colIndex = (s) => { let n = 0; for (let i = 0; i < s.length; i++) n = n * 26 + ((s.charCodeAt(i) & 31)); return n - 1; };
  const addr = (r, c) => colName(c) + (r + 1);
  K.colName = colName; K.colIndex = colIndex; K.addr = addr;
  // "B7", "$B$7" → { r, c }; "B2:D9", "B:D", "3:8" → a box; anything else → null
  K.parseAddr = (t) => { const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(String(t).trim()); if (!m) return null; const c = colIndex(m[1]), r = +m[2] - 1; return c < MAXC && r >= 0 && r < MAXR ? { r, c } : null; };
  K.parseBox = (t) => {
    t = String(t).trim().replace(/\$/g, '');
    let m;
    if ((m = /^([A-Za-z]{1,3})(\d{1,7}):([A-Za-z]{1,3})(\d{1,7})$/.exec(t))) { const a = K.parseAddr(m[1] + m[2]), b = K.parseAddr(m[3] + m[4]); return a && b ? { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) } : null; }
    if ((m = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(t))) { const a = colIndex(m[1]), b = colIndex(m[2]); return Math.max(a, b) < MAXC ? { r1: 0, c1: Math.min(a, b), r2: MAXR - 1, c2: Math.max(a, b) } : null; }
    if ((m = /^(\d{1,7}):(\d{1,7})$/.exec(t))) { const a = +m[1] - 1, b = +m[2] - 1; return a >= 0 && b >= 0 && Math.max(a, b) < MAXR ? { r1: Math.min(a, b), c1: 0, r2: Math.max(a, b), c2: MAXC - 1 } : null; }
    const a = K.parseAddr(t);
    return a ? { r1: a.r, c1: a.c, r2: a.r, c2: a.c } : null;
  };
  K.boxText = (b) => (b.r1 === b.r2 && b.c1 === b.c2 ? addr(b.r1, b.c1) : b.r1 === 0 && b.r2 >= MAXR - 1 ? colName(b.c1) + ':' + colName(b.c2) : b.c1 === 0 && b.c2 >= MAXC - 1 ? (b.r1 + 1) + ':' + (b.r2 + 1) : addr(b.r1, b.c1) + ':' + addr(b.r2, b.c2));

  // ---------- error values ----------
  class Err { constructor(code) { this.code = code; } toString() { return this.code; } }
  const ERR = { DIV0: new Err('#DIV/0!'), VALUE: new Err('#VALUE!'), REF: new Err('#REF!'), NAME: new Err('#NAME?'), NA: new Err('#N/A'), NUM: new Err('#NUM!'), NULL: new Err('#NULL!'), LOOP: new Err('#LOOP!') };
  const BYCODE = {}; for (const k of Object.keys(ERR)) BYCODE[ERR[k].code] = ERR[k];
  const isErr = (v) => v instanceof Err;
  K.Err = Err; K.ERR = ERR; K.isErr = isErr; K.errOf = (code) => BYCODE[String(code).toUpperCase()] || null;
  // said in plain words when a cell with the error is selected
  K.ERRTEXT = {
    '#DIV/0!': 'This formula divides by zero or by an empty cell. Check the cell it divides by.',
    '#VALUE!': 'This formula got words where it needs a number (or the other way round). Check the cells it uses.',
    '#REF!': 'This formula points at a cell, row, column or sheet that is no longer there.',
    '#NAME?': 'There is a name in this formula that is not a function. Check the spelling, and put words in "quotes".',
    '#N/A': 'The value being looked for was not found.',
    '#NUM!': 'The number is impossible or too large, like the square root of a negative number.',
    '#NULL!': 'Two ranges in this formula do not meet.',
    '#LOOP!': 'This formula uses its own answer, directly or through other cells, so it can never finish. Change one of the cells in the circle.',
  };

  // ---------- reading a formula: letters → tokens ----------
  const RX_CELL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![\p{L}\p{N}_.])/u;
  const RX_NUM = /^(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/;
  const RX_ID = /^[\p{L}_\\][\p{L}\p{N}_.]*/u;
  const RX_ERR = /^#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|LOOP!)/i;
  const lex = (s) => {
    const out = [], n = s.length;
    let i = 0;
    const push = (o, len) => { o.pos = i; o.end = i + len; out.push(o); i += len; };
    while (i < n) {
      const ch = s[i];
      if (ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\u00a0') { i++; continue; }
      if (ch === '"') {
        let j = i + 1, v = '';
        for (;;) { if (j >= n) throw new SyntaxError('A piece of text in "quotes" is not closed.'); if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; }
        push({ t: 'str', v }, j + 1 - i); continue;
      }
      if (ch === "'") {
        let j = i + 1, v = '';
        for (;;) { if (j >= n) throw new SyntaxError("A sheet name in 'quotes' is not closed."); if (s[j] === "'") { if (s[j + 1] === "'") { v += "'"; j += 2; continue; } break; } v += s[j++]; }
        if (s[j + 1] !== '!') throw new SyntaxError("A sheet name in 'quotes' needs a ! and a cell after it.");
        push({ t: 'sheet', v }, j + 2 - i); continue;
      }
      const rest = s.slice(i);
      let m;
      if ((m = RX_ERR.exec(rest))) { push({ t: 'err', v: m[0].toUpperCase() }, m[0].length); continue; }
      if ((m = RX_CELL.exec(rest)) && colIndex(m[2]) < MAXC && +m[4] >= 1 && +m[4] <= MAXR) {
        const after = rest.slice(m[0].length);
        if (after[0] === '!') { push({ t: 'sheet', v: m[0] }, m[0].length + 1); continue; }
        if (!/^\s*\(/.test(after)) { push({ t: 'cell', c: colIndex(m[2]), r: +m[4] - 1, ac: !!m[1], ar: !!m[3] }, m[0].length); continue; }
      }
      if (ch === '$') {
        if ((m = /^\$([A-Za-z]{1,3})(?![\p{L}\p{N}_.$])/u.exec(rest)) && colIndex(m[1]) < MAXC) { push({ t: 'col', c: colIndex(m[1]), abs: true }, m[0].length); continue; }
        if ((m = /^\$(\d{1,7})(?![\d.])/.exec(rest)) && +m[1] >= 1 && +m[1] <= MAXR) { push({ t: 'row', r: +m[1] - 1, abs: true }, m[0].length); continue; }
        throw new SyntaxError('There is a $ where it does not belong.');
      }
      if ((m = RX_NUM.exec(rest))) { push({ t: 'num', v: parseFloat(m[0]), raw: m[0] }, m[0].length); continue; }
      if ((m = RX_ID.exec(rest))) {
        if (rest[m[0].length] === '!') { push({ t: 'sheet', v: m[0] }, m[0].length + 1); continue; }
        push({ t: 'id', v: m[0] }, m[0].length); continue;
      }
      const two = rest.slice(0, 2);
      if (two === '<=' || two === '>=' || two === '<>') { push({ t: 'op', v: two }, 2); continue; }
      if ('+-*/^&=<>%(),:;{}'.includes(ch)) { push({ t: 'op', v: ch }, 1); continue; }
      throw new SyntaxError(`A formula cannot use “${ch}” here.`);
    }
    return out;
  };
  K.lex = lex;

  // ---------- tokens → a tree ----------
  const VOLATILE = new Set(['RAND', 'RANDBETWEEN', 'NOW', 'TODAY']);
  const mkRef = (sh, a, b) => {
    const n = { t: 'ref', k: a === b ? 'cell' : 'range', sh, r1: a.r, c1: a.c, r2: b.r, c2: b.c, a1r: a.ar, a1c: a.ac, a2r: b.ar, a2c: b.ac };
    if (n.r1 > n.r2) { [n.r1, n.r2] = [n.r2, n.r1]; [n.a1r, n.a2r] = [n.a2r, n.a1r]; }
    if (n.c1 > n.c2) { [n.c1, n.c2] = [n.c2, n.c1]; [n.a1c, n.a2c] = [n.a2c, n.a1c]; }
    return n;
  };
  const parse = (src) => {
    const tk = lex(src);
    let p = 0, vol = false;
    const isOp = (v, at = p) => !!tk[at] && tk[at].t === 'op' && tk[at].v === v;
    const need = (v, why) => { if (!isOp(v)) throw new SyntaxError(why); p++; };
    const colTok = (t) => (t && t.t === 'col' ? t : t && t.t === 'id' && /^[A-Za-z]{1,3}$/.test(t.v) && colIndex(t.v) < MAXC ? { c: colIndex(t.v), abs: false } : null);
    const rowTok = (t) => (t && t.t === 'row' ? t : t && t.t === 'num' && /^\d{1,7}$/.test(t.raw) && t.v >= 1 && t.v <= MAXR ? { r: t.v - 1, abs: false } : null);
    const colRange = (sh) => { const a = colTok(tk[p]), b = isOp(':', p + 1) ? colTok(tk[p + 2]) : null; if (!a || !b) throw new SyntaxError('A whole-column range looks like B:D.'); p += 3; const lo = a.c <= b.c ? a : b, hi = lo === a ? b : a; return { t: 'ref', k: 'cols', sh, r1: 0, r2: MAXR - 1, c1: lo.c, c2: hi.c, a1c: lo.abs, a2c: hi.abs, a1r: false, a2r: false }; };
    const rowRange = (sh) => { const a = rowTok(tk[p]), b = isOp(':', p + 1) ? rowTok(tk[p + 2]) : null; if (!a || !b) throw new SyntaxError('A whole-row range looks like 2:5.'); p += 3; const lo = a.r <= b.r ? a : b, hi = lo === a ? b : a; return { t: 'ref', k: 'rows', sh, c1: 0, c2: MAXC - 1, r1: lo.r, r2: hi.r, a1r: lo.abs, a2r: hi.abs, a1c: false, a2c: false }; };
    const reference = (sh) => {
      const t = tk[p];
      if (t && t.t === 'cell') { p++; let b = t; if (isOp(':') && tk[p + 1] && tk[p + 1].t === 'cell') { b = tk[p + 1]; p += 2; } return mkRef(sh, t, b); }
      if (t && t.t === 'err' && sh != null) { p++; return { t: 'err', v: t.v }; }
      if (colTok(t) && isOp(':', p + 1)) return colRange(sh);
      if (rowTok(t) && isOp(':', p + 1)) return rowRange(sh);
      throw new SyntaxError('A cell address is missing after the sheet name.');
    };
    const primary = () => {
      const t = tk[p];
      if (!t) throw new SyntaxError('The formula stops too early.');
      switch (t.t) {
        case 'num': if (isOp(':', p + 1) && rowTok(t) && rowTok(tk[p + 2])) return rowRange(null); p++; return { t: 'num', v: t.v };
        case 'row': return rowRange(null);
        case 'col': return colRange(null);
        case 'str': p++; return { t: 'str', v: t.v };
        case 'err': p++; return { t: 'err', v: t.v };
        case 'sheet': p++; return reference(t.v);
        case 'cell': return reference(null);
        case 'id': {
          const up = t.v.toUpperCase();
          if (isOp('(', p + 1)) {
            p += 2;
            const args = [];
            if (isOp(')')) p++;
            else for (;;) {
              if (isOp(',') || isOp(';') || isOp(')')) args.push({ t: 'empty' }); else args.push(expr());
              if (isOp(',') || isOp(';')) { p++; if (isOp(')')) { args.push({ t: 'empty' }); p++; break; } continue; }
              need(')', `${up} needs a closing bracket “)”.`); break;
            }
            if (VOLATILE.has(up)) vol = true;
            return { t: 'call', name: up, args };
          }
          if (isOp(':', p + 1) && colTok(t) && colTok(tk[p + 2])) return colRange(null);
          p++;
          if (up === 'TRUE' || up === 'FALSE') return { t: 'bool', v: up === 'TRUE' };
          return { t: 'name', v: t.v };
        }
        case 'op':
          if (t.v === '(') { p++; const x = expr(); need(')', 'A bracket “(” is opened but never closed.'); return { t: 'paren', x }; }
          if (t.v === '{') {
            p++;
            const rows = [[]];
            for (;;) {
              let sign = 1;
              if (isOp('-')) { sign = -1; p++; } else if (isOp('+')) p++;
              const a = tk[p];
              if (!a) throw new SyntaxError('A list in { } is not closed.');
              if (a.t === 'num') rows[rows.length - 1].push(sign * a.v);
              else if (a.t === 'str') rows[rows.length - 1].push(a.v);
              else if (a.t === 'err') rows[rows.length - 1].push(BYCODE[a.v]);
              else if (a.t === 'id' && /^(true|false)$/i.test(a.v)) rows[rows.length - 1].push(/^t/i.test(a.v));
              else throw new SyntaxError('A list in { } can only hold numbers and text.');
              p++;
              if (isOp(',')) { p++; continue; }
              if (isOp(';')) { p++; rows.push([]); continue; }
              need('}', 'A list in { } is not closed.'); break;
            }
            const w = Math.max(...rows.map((r) => r.length));
            for (const r of rows) while (r.length < w) r.push(ERR.NA);
            return { t: 'array', v: rows };
          }
      }
      throw new SyntaxError(t.t === 'op' ? `“${t.v}” is in a place where a value should be.` : 'This part of the formula could not be read.');
    };
    const postfix = () => { let x = primary(); while (isOp('%')) { p++; x = { t: 'pct', x }; } return x; };
    const unary = () => { if (isOp('-') || isOp('+')) { const op = tk[p++].v; return { t: 'un', op, x: unary() }; } return postfix(); };
    const level = (next, ops) => () => { let a = next(); while (tk[p] && tk[p].t === 'op' && ops.includes(tk[p].v)) { const op = tk[p++].v; a = { t: 'bin', op, a, b: next() }; } return a; };
    const pow = level(unary, ['^']), mul = level(pow, ['*', '/']), add = level(mul, ['+', '-']), cat = level(add, ['&']), cmpE = level(cat, ['=', '<>', '<', '>', '<=', '>=']);
    const expr = () => cmpE();
    if (!tk.length) throw new SyntaxError('There is nothing after the = sign.');
    const ast = expr();
    if (p < tk.length) throw new SyntaxError(tk[p].t === 'op' && tk[p].v === ')' ? 'There is a closing bracket “)” too many.' : 'Something is missing between two parts of the formula (a +, a comma, or a bracket).');
    if (vol) ast.vol = true;
    return ast;
  };
  K.parse = parse;

  // ---------- a tree → letters again ----------
  const RX_PLAIN = /^[\p{L}_][\p{L}\p{N}_.]*$/u;
  const quoteSheet = (s) => (RX_PLAIN.test(s) && !/^\$?[A-Za-z]{1,3}\$?\d{1,7}$/.test(s) && !/^(true|false)$/i.test(s) ? s : "'" + String(s).replace(/'/g, "''") + "'");
  K.quoteSheet = quoteSheet;
  const refText = (n) => {
    if (n.bad) return '#REF!';
    const p = n.sh != null ? quoteSheet(n.sh) + '!' : '';
    if (n.k === 'cols') return p + (n.a1c ? '$' : '') + colName(n.c1) + ':' + (n.a2c ? '$' : '') + colName(n.c2);
    if (n.k === 'rows') return p + (n.a1r ? '$' : '') + (n.r1 + 1) + ':' + (n.a2r ? '$' : '') + (n.r2 + 1);
    const a = (n.a1c ? '$' : '') + colName(n.c1) + (n.a1r ? '$' : '') + (n.r1 + 1);
    return n.k === 'cell' ? p + a : p + a + ':' + (n.a2c ? '$' : '') + colName(n.c2) + (n.a2r ? '$' : '') + (n.r2 + 1);
  };
  const lit = (v) => (typeof v === 'string' ? '"' + v.replace(/"/g, '""') + '"' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : isErr(v) ? v.code : String(v));
  const toText = (n) => {
    switch (n.t) {
      case 'num': case 'str': case 'bool': return lit(n.v);
      case 'err': return n.v;
      case 'name': return n.v;
      case 'empty': return '';
      case 'ref': return refText(n);
      case 'un': return n.op + toText(n.x);
      case 'pct': return toText(n.x) + '%';
      case 'paren': return '(' + toText(n.x) + ')';
      case 'bin': return toText(n.a) + n.op + toText(n.b);
      case 'call': return n.name + '(' + n.args.map(toText).join(',') + ')';
      case 'array': return '{' + n.v.map((r) => r.map(lit).join(',')).join(';') + '}';
    }
    return '';
  };
  K.toText = toText; K.refText = refText;

  // ---------- rewriting the addresses inside a tree ----------
  const mapRefs = (n, fn) => {
    switch (n.t) {
      case 'ref': return fn(n);
      case 'un': case 'pct': case 'paren': { const x = mapRefs(n.x, fn); return x === n.x ? n : Object.assign({}, n, { x }); }
      case 'bin': { const a = mapRefs(n.a, fn), b = mapRefs(n.b, fn); return a === n.a && b === n.b ? n : Object.assign({}, n, { a, b }); }
      case 'call': { let ch = false; const args = n.args.map((x) => { const y = mapRefs(x, fn); if (y !== x) ch = true; return y; }); return ch ? Object.assign({}, n, { args }) : n; }
    }
    return n;
  };
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const bad = (f) => Object.assign({}, f, { bad: true });
  // Rows or columns were put in (n > 0) or taken out (n < 0) at `at` on the sheet `target`. `own` says whether the
  // formula itself lives on that sheet (addresses without a sheet name then mean that sheet).
  K.shiftAst = (ast, own, target, axis, at, n) => mapRefs(ast, (f) => {
    if (f.bad || (f.sh == null ? !own : !same(f.sh, target))) return f;
    const row = axis === 'row';
    if (f.k === (row ? 'cols' : 'rows')) return f;
    const lo = row ? f.r1 : f.c1, hi = row ? f.r2 : f.c2, max = row ? MAXR : MAXC;
    let a = lo, b = hi;
    if (n > 0) { if (a >= at) a += n; if (b >= at) b += n; if (b >= max) return bad(f); }
    else {
      const end = at - n - 1;                       // the last row or column taken out
      if (lo >= at && hi <= end) return bad(f);
      a = lo > end ? lo + n : lo >= at ? at : lo;
      b = hi > end ? hi + n : hi >= at ? at - 1 : hi;
    }
    if (a === lo && b === hi) return f;
    return Object.assign({}, f, row ? { r1: a, r2: b } : { c1: a, c2: b });
  });
  // The formula is copied dr rows down and dc columns right: addresses without $ follow it.
  K.moveAst = (ast, dr, dc) => mapRefs(ast, (f) => {
    if (f.bad || (!dr && !dc)) return f;
    const g = Object.assign({}, f);
    if (f.k !== 'cols') { if (!f.a1r) g.r1 += dr; if (!f.a2r) g.r2 += dr; }
    if (f.k !== 'rows') { if (!f.a1c) g.c1 += dc; if (!f.a2c) g.c2 += dc; }
    if (g.r1 < 0 || g.r2 < 0 || g.c1 < 0 || g.c2 < 0 || g.r1 >= MAXR || g.r2 >= MAXR || g.c1 >= MAXC || g.c2 >= MAXC) return bad(f);
    if (g.r1 > g.r2) { [g.r1, g.r2] = [g.r2, g.r1]; [g.a1r, g.a2r] = [g.a2r, g.a1r]; }
    if (g.c1 > g.c2) { [g.c1, g.c2] = [g.c2, g.c1]; [g.a1c, g.a2c] = [g.a2c, g.a1c]; }
    return g;
  });
  K.renameAst = (ast, was, now) => mapRefs(ast, (f) => (f.sh != null && same(f.sh, was) ? Object.assign({}, f, { sh: now }) : f));
  // every box a formula looks at: [{ sh (name or null), r1, c1, r2, c2 }]
  K.depsOf = (ast) => { const out = []; mapRefs(ast, (f) => { if (!f.bad) out.push(f); return f; }); return out; };
  // the same three as text → text (a formula that cannot be read comes back as it was)
  const viaText = (fn) => (text, ...a) => { let ast; try { ast = parse(text); } catch (e) { return text; } const out = fn(ast, ...a); return out === ast ? text : toText(out); };
  K.shiftFormula = viaText(K.shiftAst); K.moveFormula = viaText(K.moveAst); K.renameFormula = viaText(K.renameAst);
  // where the addresses sit in a formula being typed (for the coloured boxes on the grid): [{ pos, end, sh, r1, c1, r2, c2 }]
  K.refSpans = (text) => {
    let tk; try { tk = lex(text); } catch (e) { return []; }
    const out = [];
    for (let i = 0; i < tk.length; i++) {
      const t = tk[i];
      if (t.t !== 'cell') continue;
      const sh = i && tk[i - 1].t === 'sheet' ? tk[i - 1].v : null, start = sh != null ? tk[i - 1].pos : t.pos;
      let b = t;
      if (tk[i + 1] && tk[i + 1].t === 'op' && tk[i + 1].v === ':' && tk[i + 2] && tk[i + 2].t === 'cell') { b = tk[i + 2]; i += 2; }
      out.push({ pos: start, end: b.end, sh, r1: Math.min(t.r, b.r), c1: Math.min(t.c, b.c), r2: Math.max(t.r, b.r), c2: Math.max(t.c, b.c) });
    }
    return out;
  };

  // ---------- values ----------
  // A box of cells handed to a function. Nothing is copied: the function reads what it needs.
  class Ref {
    constructor(sh, r1, c1, r2, c2) { this.sh = sh; this.r1 = r1; this.c1 = c1; this.r2 = r2; this.c2 = c2; }
    get rows() { return this.r2 - this.r1 + 1; }
    get cols() { return this.c2 - this.c1 + 1; }
    get one() { return this.r1 === this.r2 && this.c1 === this.c2; }
  }
  K.Ref = Ref;
  const isMulti = (v) => Array.isArray(v) || (v instanceof Ref && !v.one);
  const general = (v) => {
    if (!isFinite(v)) return '#NUM!';
    if (v === 0) return '0';
    const a = Math.abs(v);
    // long whole numbers (a bar code, an account number) are shown in full, not as 1.23E+11
    if (a >= 1e15 || a < 1e-7) { const [m, e] = v.toExponential(5).split('e'); return String(+m) + 'E' + (e[0] === '-' ? '-' : '+') + e.slice(1).padStart(2, '0'); }
    return String(+v.toPrecision(a >= 1e10 ? 15 : 10));
  };
  K.general = general;
  const str = (v) => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' ? general(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : isErr(v) ? (() => { throw v; })() : String(v));
  const num = (v) => {
    if (typeof v === 'number') return v;
    if (v == null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (isErr(v)) throw v;
    if (typeof v === 'string') { const p = K.parseInput(v.trim()); if (typeof p.v === 'number') return p.v; }
    throw ERR.VALUE;
  };
  const bool = (v) => {
    if (typeof v === 'boolean') return v;
    if (v == null) return false;
    if (typeof v === 'number') return v !== 0;
    if (isErr(v)) throw v;
    if (/^true$/i.test(v)) return true;
    if (/^false$/i.test(v)) return false;
    throw ERR.VALUE;
  };
  const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 0);
  // numbers before words before TRUE/FALSE; an empty cell counts as 0, "" or FALSE, whichever the other side is
  const cmp = (a, b) => {
    if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
    if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 1) { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
    if (ra === 0 && a !== b && Math.abs(a - b) <= 4e-16 * Math.max(Math.abs(a), Math.abs(b))) return 0;   // 0.1+0.2 is 0.3
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const tidy = (x) => (typeof x === 'number' ? (isFinite(x) ? x : ERR.NUM) : x === undefined ? null : x);
  const binop = (op, a, b) => {
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    try {
      switch (op) {
        case '&': return str(a) + str(b);
        case '=': return cmp(a, b) === 0;
        case '<>': return cmp(a, b) !== 0;
        case '<': return cmp(a, b) < 0;
        case '>': return cmp(a, b) > 0;
        case '<=': return cmp(a, b) <= 0;
        case '>=': return cmp(a, b) >= 0;
      }
      const x = num(a), y = num(b);
      switch (op) {
        case '+': return tidy(x + y);
        case '-': return tidy(x - y);
        case '*': return tidy(x * y);
        case '/': return y === 0 ? ERR.DIV0 : tidy(x / y);
        case '^': { if (x === 0 && y < 0) return ERR.DIV0; const r = Math.pow(x, y); return isNaN(r) ? ERR.NUM : tidy(r); }
      }
    } catch (e) { if (isErr(e)) return e; throw e; }
    return ERR.VALUE;
  };

  // one value out of whatever a part of a formula gave (a box of cells gives the cell on the formula's own row or column)
  const scalar = (v, ctx) => {
    if (v instanceof Ref) {
      if (v.one) return ctx.val(v.sh, v.r1, v.c1);
      if (v.c1 === v.c2 && ctx.r >= v.r1 && ctx.r <= v.r2) return ctx.val(v.sh, ctx.r, v.c1);
      if (v.r1 === v.r2 && ctx.c >= v.c1 && ctx.c <= v.c2) return ctx.val(v.sh, v.r1, ctx.c);
      return ERR.VALUE;
    }
    if (Array.isArray(v)) return v.length && v[0].length ? v[0][0] : null;
    return v === undefined ? null : v;
  };
  // the part of a box that can hold anything (whole columns stop at the last used row)
  const clampRef = (ref) => ({ r1: ref.r1, c1: ref.c1, r2: Math.max(ref.r1, Math.min(ref.r2, ref.sh.maxR)), c2: Math.max(ref.c1, Math.min(ref.c2, ref.sh.maxC)) });
  const matrix = (v, ctx) => {
    if (Array.isArray(v)) return v;
    if (v instanceof Ref) { const b = clampRef(v), out = []; for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push(ctx.val(v.sh, r, c)); out.push(row); } return out; }
    return [[v === undefined ? null : v]];
  };
  // every filled cell of a box, in reading order: fn(value, rowOffset, colOffset)
  const refEach = (ref, ctx, fn) => {
    const sh = ref.sh, b = clampRef(ref);
    if (ref.r1 > sh.maxR || ref.c1 > sh.maxC) return;
    const area = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
    if (area <= 4096 || area <= sh.cells.size * 3) {
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { if (!sh.cells.has(r * KEY + c)) continue; const v = ctx.val(sh, r, c); if (v != null) fn(v, r - b.r1, c - b.c1); }
      return;
    }
    const keys = [];
    for (const k of sh.cells.keys()) { const r = Math.floor(k / KEY), c = k - r * KEY; if (r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2) keys.push(k); }
    keys.sort((x, y) => x - y);
    for (const k of keys) { const r = Math.floor(k / KEY), c = k - r * KEY, v = ctx.val(sh, r, c); if (v != null) fn(v, r - b.r1, c - b.c1); }
  };
  // every value in a function's arguments: fn(value, fromCells)
  const each = (args, ctx, fn) => {
    for (const a of args) {
      if (a instanceof Ref) refEach(a, ctx, (v) => fn(v, true));
      else if (Array.isArray(a)) { for (const row of a) for (const v of row) if (v != null) fn(v, true); }
      else if (a !== undefined) fn(a, false);
    }
  };
  // the numbers in a function's arguments, the way SUM counts them: words and TRUE/FALSE in cells are passed over,
  // typed straight into the formula they are turned into numbers; an error anywhere stops everything
  const nums = (args, ctx) => {
    const out = [];
    each(args, ctx, (v, cells) => {
      if (typeof v === 'number') out.push(v);
      else if (isErr(v)) throw v;
      else if (!cells && v != null) out.push(num(v));
    });
    return out;
  };

  // ---------- working a tree out ----------
  const FN = {};
  K.FN = FN;
  const guard = (fn) => { try { return tidy(fn()); } catch (e) { if (isErr(e)) return e; throw e; } };
  const ev = (n, ctx) => {
    switch (n.t) {
      case 'num': case 'str': case 'bool': return n.v;
      case 'err': return BYCODE[n.v] || ERR.VALUE;
      case 'empty': return undefined;
      case 'name': return ERR.NAME;
      case 'array': return n.v;
      case 'paren': return ev(n.x, ctx);
      case 'ref': { if (n.bad) return ERR.REF; const sh = n.sh == null ? ctx.sh : ctx.find(n.sh); return sh ? new Ref(sh, n.r1, n.c1, n.r2, n.c2) : ERR.REF; }
      case 'un': { const v = ev(n.x, ctx); if (isMulti(v)) return matrix(v, ctx).map((row) => row.map((x) => (isErr(x) ? x : guard(() => (n.op === '-' ? -num(x) : num(x)))))); const s = scalar(v, ctx); return isErr(s) ? s : guard(() => (n.op === '-' ? -num(s) : num(s))); }
      case 'pct': { const v = ev(n.x, ctx); if (isMulti(v)) return matrix(v, ctx).map((row) => row.map((x) => (isErr(x) ? x : guard(() => num(x) / 100)))); const s = scalar(v, ctx); return isErr(s) ? s : guard(() => num(s) / 100); }
      case 'bin': {
        const va = ev(n.a, ctx), vb = ev(n.b, ctx);
        if (!isMulti(va) && !isMulti(vb)) return binop(n.op, scalar(va, ctx), scalar(vb, ctx));
        const A = matrix(va, ctx), B = matrix(vb, ctx), rows = Math.max(A.length, B.length), cols = Math.max(A[0].length, B[0].length), out = [];
        const at = (M, i, j) => { const r = M.length === 1 ? M[0] : M[i]; if (!r) return ERR.NA; return r.length === 1 ? r[0] : j < r.length ? r[j] : ERR.NA; };
        for (let i = 0; i < rows; i++) { const row = []; for (let j = 0; j < cols; j++) row.push(binop(n.op, at(A, i, j), at(B, i, j))); out.push(row); }
        return out;
      }
      case 'call': {
        const f = FN[n.name];
        if (!f) return ERR.NAME;
        if (n.args.length < f.min || n.args.length > f.max) return ERR.NA;
        if (f.lazy) return guard(() => f.f(n.args, ctx));
        const args = new Array(n.args.length);
        for (let i = 0; i < args.length; i++) { const v = ev(n.args[i], ctx); if (!f.errs && isErr(v)) return v; args[i] = v; }
        return guard(() => f.f(args, ctx));
      }
    }
    return ERR.VALUE;
  };
  // ctx: { sh, r, c, find(name) → sheet or null, val(sheet, r, c) → value }. A sheet needs cells (Map), maxR, maxC.
  K.evaluate = (ast, ctx) => { const v = scalar(ev(ast, ctx), ctx); return v == null ? 0 : v; };
  // def(name, min, max, fn, flags): flags.lazy = fn gets the un-worked argument trees; flags.errs = fn wants to see error values
  K.def = (name, min, max, f, flags) => { FN[name] = Object.assign({ f, min, max }, flags || {}); };
  K.x = { ev, scalar, matrix, refEach, each, nums, num, str, bool, cmp, clampRef, isMulti, guard, tidy };

  // ---------- dates as day numbers ----------
  // Day 1 is 1 January 1900. The file format also has a 29 February 1900, which never happened; it is kept (as day
  // 60) so that every later date has the number other programs expect.
  const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30);
  const serialOf = (y, m, d) => { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); t.setUTCHours(0, 0, 0, 0); let s = Math.round((t.getTime() - EPOCH) / DAY); if (s < 61) s -= 1; return s; };
  const ymdOf = (s) => { s = Math.floor(s); if (s === 60) return { y: 1900, m: 2, d: 29 }; const t = new Date(EPOCH + (s < 60 ? s + 1 : s) * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
  const weekdayOf = (s) => { s = Math.floor(s); return new Date(EPOCH + (s < 60 ? s + 1 : s) * DAY).getUTCDay(); };   // 0 = Sunday
  const hmsOf = (v) => { let sec = Math.round((v - Math.floor(v)) * 86400); if (sec >= 86400) sec = 86399; return { h: Math.floor(sec / 3600), mi: Math.floor(sec / 60) % 60, s: sec % 60 }; };
  const nowSerial = () => { const d = new Date(); return serialOf(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
  K.serialOf = serialOf; K.ymdOf = ymdOf; K.weekdayOf = weekdayOf; K.hmsOf = hmsOf; K.nowSerial = nowSerial;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  K.MONTHS = MONTHS; K.DAYS = DAYS;

  // ---------- number formats (the pattern language XLSX files use: 0.00, #,##0, 0%, m/d/yyyy, h:mm AM/PM, @ …) ----------
  const roundTo = (x, d) => { if (d > 15) return x; const r = Number(Math.round(Number(Math.abs(x) + 'e' + d)) + 'e-' + d); return isFinite(r) ? (x < 0 ? -r : r) : x; };
  K.roundTo = roundTo;
  const compiled = new Map();
  const compileSection = (s) => {
    const tk = [];
    let color = null, i = 0, m;
    while (i < s.length) {
      const ch = s[i], rest = s.slice(i);
      if (ch === '"') { const j = s.indexOf('"', i + 1); tk.push({ t: 'lit', v: s.slice(i + 1, j < 0 ? s.length : j) }); i = j < 0 ? s.length : j + 1; continue; }
      if (ch === '\\') { tk.push({ t: 'lit', v: s[i + 1] || '' }); i += 2; continue; }
      if (ch === '_') { tk.push({ t: 'lit', v: ' ' }); i += 2; continue; }
      if (ch === '*') { i += 2; continue; }
      if (ch === '[') {
        const j = s.indexOf(']', i), body = s.slice(i + 1, j < 0 ? s.length : j);
        if (/^(h+|m+|s+)$/i.test(body)) tk.push({ t: 'el', v: body[0].toLowerCase() });
        else if (body[0] === '$') tk.push({ t: 'lit', v: body.slice(1).split('-')[0] });
        else if (/^(black|blue|cyan|green|magenta|red|white|yellow)$/i.test(body)) color = { black: '#000000', blue: '#1f4fd8', cyan: '#0a8ea0', green: '#1c8a3c', magenta: '#b0189a', red: '#d02b2b', white: '#ffffff', yellow: '#b58a00' }[body.toLowerCase()];
        i = j < 0 ? s.length : j + 1; continue;
      }
      if (/^general/i.test(rest)) { tk.push({ t: 'gen' }); i += 7; continue; }
      if ((m = /^(am\/pm|a\/p)/i.exec(rest))) { tk.push({ t: 'ap', v: m[0] }); i += m[0].length; continue; }
      if ((m = /^(y+|m+|d+|h+|s+)/i.exec(rest))) { tk.push({ t: 'dt', v: m[0].toLowerCase() }); i += m[0].length; continue; }
      if (ch === '0' || ch === '#' || ch === '?') { tk.push({ t: 'dig', v: ch }); i++; continue; }
      if (ch === '.') { tk.push({ t: 'dot' }); i++; continue; }
      if (ch === ',') { tk.push({ t: 'com' }); i++; continue; }
      if (ch === '%') { tk.push({ t: 'pct' }); i++; continue; }
      if (ch === '@') { tk.push({ t: 'at' }); i++; continue; }
      if ((m = /^E([+-])/i.exec(rest))) { tk.push({ t: 'exp', v: m[1] }); i += 2; continue; }
      tk.push({ t: 'lit', v: ch }); i++;
    }
    const has = (t) => tk.some((x) => x.t === t);
    const sec = { tk, color, kind: has('dt') || has('ap') || has('el') ? 'date' : has('dig') ? 'num' : has('at') ? 'text' : has('gen') ? 'general' : 'lit' };
    if (sec.kind === 'date') {
      // m is minutes right after hours or right before seconds, otherwise the month
      const d = tk.filter((x) => x.t === 'dt' || x.t === 'el');
      d.forEach((x, k) => { if (x.t === 'dt' && x.v[0] === 'm' && x.v.length <= 2) { const pv = d[k - 1], nx = d[k + 1]; if ((pv && pv.v[0] === 'h') || (nx && nx.v[0] === 's')) x.min = true; } });
      sec.ap = has('ap');
    }
    if (sec.kind === 'num') {
      const dot = tk.findIndex((x) => x.t === 'dot'), ex = tk.findIndex((x) => x.t === 'exp'), stop = ex >= 0 ? ex : tk.length;
      const intT = tk.slice(0, dot >= 0 ? dot : stop), decT = dot >= 0 ? tk.slice(dot + 1, stop) : [];
      const digs = (a) => a.filter((x) => x.t === 'dig');
      sec.minInt = digs(intT).filter((x) => x.v === '0').length;
      sec.dec = digs(decT).length;
      sec.minDec = digs(decT).reduce((n, x, k) => (x.v === '0' ? k + 1 : n), 0);
      let lastDig = -1; intT.forEach((x, k) => { if (x.t === 'dig') lastDig = k; });
      sec.group = intT.some((x, k) => x.t === 'com' && k < lastDig && intT.slice(0, k).some((y) => y.t === 'dig'));
      sec.scale = intT.filter((x, k) => x.t === 'com' && k > lastDig).length + (dot < 0 ? 0 : 0);
      sec.pct = tk.filter((x) => x.t === 'pct').length;
      sec.exp = ex >= 0 ? digs(tk.slice(ex + 1)).length : 0;
      sec.hasInt = digs(intT).length > 0;
      // a fraction: "# ?/?", "# ??/??", "?/8", "# ?/100" (the slash comes in as a literal)
      const sl = tk.findIndex((x) => x.t === 'lit' && x.v === '/');
      if (sl > 0 && ex < 0 && dot < 0 && tk[sl - 1].t === 'dig') {
        let a = sl - 1; while (a > 0 && tk[a - 1].t === 'dig') a--;
        const head = tk.slice(0, a);
        let lastInt = -1; head.forEach((x, k) => { if (x.t === 'dig') lastInt = k; });
        let b = sl + 1, fixed = '', denW = 0;
        if (tk[b] && tk[b].t === 'lit' && /^[1-9]$/.test(tk[b].v)) { while (b < tk.length && ((tk[b].t === 'lit' && /^\d$/.test(tk[b].v)) || (tk[b].t === 'dig' && tk[b].v === '0'))) fixed += tk[b++].v; }   // ?/100: a fixed bottom
        else while (b < tk.length && tk[b].t === 'dig') { denW++; b++; }
        if (denW || +fixed > 0) {
          sec.frac = {
            pre: head.slice(0, lastInt < 0 ? a : head.findIndex((x) => x.t === 'dig')),
            intT: lastInt < 0 ? [] : head.slice(head.findIndex((x) => x.t === 'dig'), lastInt + 1),
            mid: lastInt < 0 ? [] : head.slice(lastInt + 1),
            numW: sl - a, denW: denW || fixed.length, fixed: denW ? 0 : +fixed, post: tk.slice(b),
          };
          sec.frac.minInt = sec.frac.intT.filter((x) => x.t === 'dig' && x.v === '0').length;
        }
      }
    }
    return sec;
  };
  const compile = (nf) => {
    let c = compiled.get(nf);
    if (c) return c;
    const parts = [];
    let cur = '', q = false, br = false;
    for (let i = 0; i < nf.length; i++) {
      const ch = nf[i];
      if (ch === '"') q = !q; else if (!q && ch === '[') br = true; else if (!q && ch === ']') br = false;
      if (ch === '\\' && !q) { cur += ch + (nf[i + 1] || ''); i++; continue; }
      if (ch === ';' && !q && !br) { parts.push(cur); cur = ''; } else cur += ch;
    }
    parts.push(cur);
    c = parts.map(compileSection);
    if (compiled.size > 500) compiled.clear();
    compiled.set(nf, c);
    return c;
  };
  const groupInt = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const fmtDate = (sec, v) => {
    if (v < 0 || v >= 2958466) return '#####';
    let day = Math.floor(v), secs = Math.round((v - day) * 86400);
    if (secs >= 86400) { day++; secs = 0; }
    const d = ymdOf(day), H = Math.floor(secs / 3600), M = Math.floor(secs / 60) % 60, S = secs % 60, wd = weekdayOf(day);
    let out = '';
    for (const t of sec.tk) {
      if (t.t === 'lit') out += t.v;
      else if (t.t === 'ap') out += t.v.length > 3 ? (H < 12 ? 'AM' : 'PM') : (H < 12 ? 'A' : 'P');
      else if (t.t === 'com') out += ',';
      else if (t.t === 'dot') out += '.';
      else if (t.t === 'el') out += t.v === 'h' ? Math.floor(v * 24 + 1e-9) : t.v === 'm' ? Math.floor(v * 1440 + 1e-9) : Math.round(v * 86400);
      else if (t.t === 'dt') {
        const n = t.v.length;
        switch (t.v[0]) {
          case 'y': out += n <= 2 ? pad2(d.y % 100) : d.y; break;
          case 'm': out += t.min ? (n >= 2 ? pad2(M) : M) : n >= 5 ? MONTHS[d.m - 1][0] : n === 4 ? MONTHS[d.m - 1] : n === 3 ? MONTHS[d.m - 1].slice(0, 3) : n === 2 ? pad2(d.m) : d.m; break;
          case 'd': out += n >= 4 ? DAYS[wd] : n === 3 ? DAYS[wd].slice(0, 3) : n === 2 ? pad2(d.d) : d.d; break;
          case 'h': { const h = sec.ap ? (H % 12 || 12) : H; out += n >= 2 ? pad2(h) : h; break; }
          case 's': out += n >= 2 ? pad2(S) : S; break;
        }
      }
    }
    return out;
  };
  // the nearest fraction whose bottom has at most `w` digits (or is exactly `fixed`): [top, bottom]
  const nearFrac = (x, w, fixed) => {
    if (fixed) return [Math.round(x * fixed), fixed];
    const most = Math.pow(10, Math.min(w, 4)) - 1;
    let bn = Math.round(x), bd = 1, be = Math.abs(x - bn);
    for (let d = 2; d <= most && be > 1e-12; d++) { const n = Math.round(x * d), e = Math.abs(x - n / d); if (e < be - 1e-15) { bn = n; bd = d; be = e; } }
    return [bn, bd];
  };
  const lits = (a) => a.map((t) => (t.t === 'lit' ? t.v : t.t === 'com' ? ',' : t.t === 'pct' ? '%' : '')).join('');
  const fmtFrac = (sec, x) => {
    const f = sec.frac;
    for (let k = 0; k < sec.pct; k++) x *= 100;
    let ip = f.intT.length ? Math.floor(x) : 0;
    let [n, d] = nearFrac(f.intT.length ? x - ip : x, f.denW, f.fixed);
    if (f.intT.length && n >= d) { ip += Math.floor(n / d); n %= d; }
    const qs = (run, s, end) => { const w = run.length; if (s.length >= w) return s; const pad = run.slice(0, w - s.length).map((t) => (t.v === '0' ? '0' : t.v === '?' ? ' ' : '')).join(''); return end ? s + pad.replace(/0/g, ' ') : pad + s; };
    const numRun = sec.tk.slice(0, sec.tk.findIndex((t) => t.t === 'lit' && t.v === '/')).slice(-f.numW);
    let fr = qs(numRun, String(n)) + '/' + (f.fixed ? String(d) : String(d).padEnd(f.denW, ' '));
    let is = '';
    if (f.intT.length) {
      is = ip || f.minInt ? String(ip).padStart(f.minInt, '0') : '';
      if (sec.group) is = groupInt(is);
      if (n === 0) { fr = ' '.repeat(fr.length); if (!is) is = '0'; }
      else if (!is) return lits(f.pre) + ' '.repeat(lits(f.mid).length) + fr + lits(f.post);
    }
    return lits(f.pre) + is + lits(f.mid) + fr + lits(f.post);
  };
  const fmtNum = (sec, x) => {
    x = Math.abs(x);
    if (sec.frac) return fmtFrac(sec, x);
    for (let k = 0; k < sec.pct; k++) x *= 100;
    for (let k = 0; k < sec.scale; k++) x /= 1000;
    let ip, dp = '', ex = '';
    if (sec.exp) {
      let e = x === 0 ? 0 : Math.floor(Math.log10(x)), mnt = x === 0 ? 0 : roundTo(x / Math.pow(10, e), sec.dec);
      if (mnt >= 10) { mnt /= 10; e++; }
      [ip, dp = ''] = mnt.toFixed(sec.dec).split('.');
      ex = String(Math.abs(e)).padStart(sec.exp, '0'); ex = (e < 0 ? '-' : '+') + ex;
    } else {
      const s = x >= 1e21 ? String(x) : roundTo(x, sec.dec).toFixed(sec.dec);
      [ip, dp = ''] = s.split('.');
      while (dp.length > sec.minDec && dp.endsWith('0')) dp = dp.slice(0, -1);
    }
    if (ip.length < sec.minInt) ip = ip.padStart(sec.minInt, '0');
    if (ip === '0' && sec.minInt === 0 && sec.hasInt && dp) ip = '';
    if (sec.group) ip = groupInt(ip);
    let out = '', intDone = false, decDone = false, afterDot = false, afterExp = false;
    for (const t of sec.tk) {
      if (t.t === 'lit') out += t.v;
      else if (t.t === 'pct') out += '%';
      else if (t.t === 'dig') { if (afterExp) continue; if (!afterDot) { if (!intDone) { out += ip; intDone = true; } } else if (!decDone) { out += dp; decDone = true; } }
      else if (t.t === 'dot') { if (!intDone) { out += ip; intDone = true; } afterDot = true; if (dp) out += '.'; }
      else if (t.t === 'exp') { out += 'E' + (ex[0] === '-' ? '-' : t.v === '+' ? '+' : '') + ex.slice(1); afterExp = true; }
    }
    return out;
  };
  // what a cell shows: { text, color } (color only when the format asks for one, as in [Red])
  K.formatInfo = (v, nf) => {
    if (v == null) return { text: '' };
    if (isErr(v)) return { text: v.code };
    if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE' };
    if (!nf || /^general$/i.test(nf)) return { text: typeof v === 'number' ? general(v) : String(v) };
    const secs = compile(nf);
    if (typeof v === 'string') {
      const s = secs.length >= 4 ? secs[3] : secs.find((x) => x.kind === 'text');
      if (!s) return { text: v };
      return { text: s.tk.map((t) => (t.t === 'at' ? v : t.t === 'lit' ? t.v : '')).join(''), color: s.color };
    }
    let s = secs[0], neg = false;
    if (secs.length >= 3 && v === 0) s = secs[2];
    else if (secs.length >= 2 && v < 0) s = secs[1];
    else if (v < 0) neg = true;
    let text;
    if (s.kind === 'date') text = fmtDate(s, v);
    else if (s.kind === 'num') text = (neg ? '-' : '') + fmtNum(s, v);
    else if (s.kind === 'general' || s.kind === 'text') text = s.tk.map((t) => (t.t === 'lit' ? t.v : t.t === 'gen' || t.t === 'at' ? general(s === secs[1] ? Math.abs(v) : v) : '')).join('');
    else text = s.tk.map((t) => (t.t === 'com' ? ',' : t.t === 'dot' ? '.' : t.v || '')).join('');
    return { text, color: s.color };
  };
  K.format = (v, nf) => K.formatInfo(v, nf).text;
  // 'general' | 'number' | 'currency' | 'percent' | 'date' | 'time' | 'text'
  K.formatKind = (nf) => {
    if (!nf || /^general$/i.test(nf)) return 'general';
    if (nf === '@') return 'text';
    const s = compile(nf)[0];
    if (s.kind === 'date') return s.tk.some((t) => t.t === 'dt' && /^[yd]/.test(t.v)) || s.tk.some((t) => t.t === 'dt' && t.v[0] === 'm' && !t.min) ? 'date' : 'time';
    if (s.kind === 'num') return s.pct ? 'percent' : s.tk.some((t) => t.t === 'lit' && /[$€£¥₩₹]/.test(t.v)) ? 'currency' : 'number';
    return s.kind === 'text' ? 'text' : 'general';
  };
  // one decimal place more (+1) or fewer (−1)
  K.nfDecimals = (nf, by, sample) => {
    if (!nf || /^general$/i.test(nf)) { const t = typeof sample === 'number' ? general(sample) : '0', d = /E/.test(t) ? 0 : (t.split('.')[1] || '').length; nf = '0' + (d ? '.' + '0'.repeat(Math.min(d, 9)) : ''); }
    if (K.formatKind(nf) === 'date' || K.formatKind(nf) === 'time' || nf === '@') return nf;
    const secs = [];
    let cur = '', q = false;
    for (const ch of nf) { if (ch === '"') q = !q; if (ch === ';' && !q) { secs.push(cur); cur = ''; } else cur += ch; }
    secs.push(cur);
    return secs.map((s) => {
      if (!/[0#]/.test(s.replace(/"[^"]*"/g, ''))) return s;
      if (/[0#?]\/[0-9#?]/.test(s.replace(/"[^"]*"/g, ''))) return s;   // a fraction (# ?/?) has no decimal places
      const m = /\.([0#?]+)/.exec(s);
      if (m) { const d = m[1].length + by; return d <= 0 ? s.replace(/\.[0#?]+/, '') : d > 15 ? s : s.replace(/\.[0#?]+/, '.' + '0'.repeat(d)); }
      if (by < 0) return s;
      let last = -1, inQ = false;
      for (let i = 0; i < s.length; i++) { if (s[i] === '"') inQ = !inQ; else if (!inQ && (s[i] === '0' || s[i] === '#')) last = i; }
      return last < 0 ? s : s.slice(0, last + 1) + '.0' + s.slice(last + 1);
    }).join(';');
  };

  // ---------- what was typed → a value ----------
  const MON3 = MONTHS.map((m) => m.slice(0, 3).toLowerCase());
  const monthOf = (w) => { const i = MON3.indexOf(String(w).slice(0, 3).toLowerCase()); return i >= 0 && MONTHS[i].toLowerCase().startsWith(String(w).toLowerCase().replace(/\.$/, '')) ? i + 1 : 0; };
  const okDate = (y, m, d) => { if (y < 100) y += y < 30 ? 2000 : 1900; if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1) return null; const s = serialOf(y, m, d), b = ymdOf(s); return b.m === m && b.d === d ? s : null; };
  const timeOf = (t) => {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])\.?m?\.?$|^(\d{1,2}):(\d{2})(?::(\d{2}))?$|^(\d{1,2})\s*([ap])\.?m\.?$/i.exec(t);
    if (!m) return null;
    let h = +(m[1] || m[5] || m[8]), mi = +(m[2] || m[6] || 0), s = +(m[3] || m[7] || 0);
    const ap = (m[4] || m[9] || '').toLowerCase();
    if (mi > 59 || s > 59) return null;
    if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === 'p' ? 12 : 0); } else if (h > 23) return null;
    return { v: (h * 3600 + mi * 60 + s) / 86400, nf: ap ? (m[3] ? 'h:mm:ss AM/PM' : 'h:mm AM/PM') : m[3] || m[7] ? 'h:mm:ss' : 'h:mm' };
  };
  // { v } and, when the way it was typed says so, the format to show it in ({ nf })
  K.parseInput = (text) => {
    if (text == null || text === '') return { v: null };
    if (text[0] === "'") return { v: text.slice(1), text: true };
    const s = String(text).trim();
    if (!s) return { v: text };
    const c0 = s.charCodeAt(0);
    if (!(c0 >= 48 && c0 <= 57) && !'+-.($€£¥'.includes(s[0]) && !/^[A-Za-z]/.test(s)) return { v: text };
    if (/^true$/i.test(s)) return { v: true };
    if (/^false$/i.test(s)) return { v: false };
    let m;
    if ((m = /^(\()?([-+]?)\s*([$€£¥]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)([eE][-+]?\d+)?\s*(%?)(\))?$/.exec(s)) && !!m[1] === !!m[7]) {
      let v = parseFloat(m[4].replace(/,/g, '') + (m[5] || ''));
      if (m[2] === '-' || m[1]) v = -v;
      const dec = (m[4].split('.')[1] || '').length;
      if (m[6]) return { v: roundTo(v / 100, 15), nf: dec ? '0.' + '0'.repeat(Math.min(dec, 9)) + '%' : '0%' };
      if (m[3]) return { v, nf: (m[3] === '$' ? '$' : `"${m[3]}"`) + '#,##0.00' };
      if (m[4].includes(',')) return { v, nf: dec ? '#,##0.' + '0'.repeat(Math.min(dec, 9)) : '#,##0' };
      return { v };
    }
    if (c0 >= 48 && c0 <= 57) {
      // a date, perhaps with a time after it
      const sp = /^(\S+)(?:[ T]+(\d{1,2}:\d{2}.*))?$/.exec(s);
      const dpart = sp ? sp[1] : s, tpart = sp && sp[2] ? timeOf(sp[2].trim()) : null;
      let d = null, nf = 'm/d/yyyy';
      if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dpart))) { d = okDate(+m[1], +m[2], +m[3]); nf = 'yyyy-mm-dd'; }
      else if ((m = /^(\d{1,2})([/-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(dpart))) d = okDate(+m[4], +m[1], +m[3]);
      else if ((m = /^(\d{1,2})\/(\d{1,2})$/.exec(dpart))) d = okDate(new Date().getFullYear(), +m[1], +m[2]);
      if (d != null && (!sp || !sp[2] || tpart)) return tpart ? { v: d + tpart.v, nf: nf + ' ' + tpart.nf } : { v: d, nf };
      const t = timeOf(s);
      if (t) return t;
      if ((m = /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?(?:[ -,]+(\d{2}|\d{4}))?$/.exec(s)) && monthOf(m[2])) { d = okDate(m[3] ? +m[3] : new Date().getFullYear(), monthOf(m[2]), +m[1]); if (d != null) return { v: d, nf: m[3] ? 'd mmm yyyy' : 'd mmm' }; }
      return { v: text };
    }
    if ((m = /^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(s)) && monthOf(m[1])) { const d = okDate(m[3] ? +m[3] : new Date().getFullYear(), monthOf(m[1]), +m[2]); if (d != null) return { v: d, nf: m[3] ? 'mmm d, yyyy' : 'mmm d' }; }
    if ((m = /^([A-Za-z]{3,9})\.? (\d{4})$/.exec(s)) && monthOf(m[1])) { const d = okDate(+m[2], monthOf(m[1]), 1); if (d != null) return { v: d, nf: 'mmm yyyy' }; }
    return { v: text };
  };
  // what the formula bar shows for a value, so that typing it back gives the same value
  K.editText = (v, nf) => {
    if (v == null) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (isErr(v)) return v.code;
    if (typeof v === 'string') return typeof K.parseInput(v).v === 'string' && v[0] !== "'" && v[0] !== '=' ? v : "'" + v;
    const kind = K.formatKind(nf);
    if (kind === 'date' && v >= 0 && v < 2958466) { const f = v - Math.floor(v); return K.format(v, f > 1e-9 ? 'm/d/yyyy h:mm:ss' : 'm/d/yyyy'); }
    if (kind === 'time' && v >= 0 && v < 1) return K.format(v, 'h:mm:ss AM/PM');
    if (kind === 'percent') return String(+(v * 100).toPrecision(15)) + '%';
    return String(+v.toPrecision(15));
  };

  // ---------- "Explain this formula" ----------
  // The parts of a formula from the outside in, each with what it means and what it gives right now.
  K.explain = (ast, ctx, describe) => {
    const out = [];
    const show = (v) => { const s = scalar(v, ctx); return isMulti(v) ? null : s == null ? 'empty' : isErr(s) ? s.code : typeof s === 'string' ? '“' + s + '”' : str(s); };
    const OPS = { '+': (a, b) => `Adds ${a} and ${b}.`, '-': (a, b) => `Takes ${b} away from ${a}.`, '*': (a, b) => `Multiplies ${a} by ${b}.`, '/': (a, b) => `Divides ${a} by ${b}.`, '^': (a, b) => `Raises ${a} to the power ${b}.`, '&': (a, b) => `Joins ${a} and ${b} into one piece of text.`,
      '=': (a, b) => `Checks whether ${a} is the same as ${b}.`, '<>': (a, b) => `Checks whether ${a} is different from ${b}.`, '<': (a, b) => `Checks whether ${a} is smaller than ${b}.`, '>': (a, b) => `Checks whether ${a} is larger than ${b}.`, '<=': (a, b) => `Checks whether ${a} is ${b} or smaller.`, '>=': (a, b) => `Checks whether ${a} is ${b} or larger.` };
    const walk = (n, depth) => {
      if (n.t === 'paren') return walk(n.x, depth);
      if (n.t === 'num' || n.t === 'str' || n.t === 'bool' || n.t === 'empty') return;
      let v; try { v = ev(n, ctx); } catch (e) { v = isErr(e) ? e : ERR.VALUE; }
      const row = { depth, text: toText(n), value: show(v) };
      if (n.t === 'call') row.what = describe(n.name) || (FN[n.name] ? '' : 'This is not a function EPIC PDF knows.');
      else if (n.t === 'ref') row.what = n.bad ? 'A cell that is no longer there.' : n.k === 'cell' ? 'The value in that cell.' : n.k === 'cols' ? 'Every cell in ' + (n.c1 === n.c2 ? 'that column.' : 'those columns.') : n.k === 'rows' ? 'Every cell in ' + (n.r1 === n.r2 ? 'that row.' : 'those rows.') : `The ${(n.r2 - n.r1 + 1) * (n.c2 - n.c1 + 1)} cells from ${addr(n.r1, n.c1)} to ${addr(n.r2, n.c2)}.`;
      else if (n.t === 'bin') row.what = OPS[n.op] ? OPS[n.op](toText(n.a), toText(n.b)) : '';
      else if (n.t === 'un') row.what = n.op === '-' ? 'The negative of what follows.' : '';
      else if (n.t === 'pct') row.what = 'A percentage: the number divided by 100.';
      else if (n.t === 'name') row.what = 'An unknown name. Words need "quotes" around them.';
      else if (n.t === 'err') row.what = K.ERRTEXT[n.v] || '';
      out.push(row);
      if (n.t === 'call') n.args.forEach((a) => walk(a, depth + 1));
      else if (n.t === 'bin') { walk(n.a, depth + 1); walk(n.b, depth + 1); }
      else if (n.t === 'un' || n.t === 'pct') walk(n.x, depth + 1);
    };
    walk(ast, 0);
    return out;
  };

  return K;
})();
