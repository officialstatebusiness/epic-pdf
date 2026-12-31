'use strict';
// EPIC PDF — the spreadsheet's functions (SUM, IF, VLOOKUP …) and the one-sentence help shown for each of them in
// the function picker. Each function is written here from its public description; no other code is used.

(() => {
  const K = CC.SheetCalc, { ERR, isErr, Ref, KEY } = K;
  const { ev, scalar, matrix, refEach, each, nums, num, str, bool, cmp, clampRef, isMulti } = K.x;
  const DOCS = (K.DOCS = {});
  // def(name, least, most, how, group, shape, what it does, example[, flags])
  const def = (name, min, max, f, g, s, d, e, flags) => { K.def(name, min, max, f, flags); DOCS[name] = { g, s, d, e }; };
  const MANY = 255;
  // one value from an argument (a cell or a typed value); an error in it stops the function
  const S = (v, ctx) => { const s = scalar(v, ctx); if (isErr(s)) throw s; return s; };
  const N = (v, ctx, dflt) => (v === undefined ? (dflt === undefined ? (() => { throw ERR.VALUE; })() : dflt) : num(S(v, ctx)));
  const T = (v, ctx, dflt) => (v === undefined ? dflt : str(S(v, ctx)));
  const I = (v, ctx, dflt) => Math.trunc(N(v, ctx, dflt));
  const fix = (x) => +x.toPrecision(15);
  const { roundTo, serialOf, ymdOf, weekdayOf, hmsOf } = K;

  // ----- adding up and counting -----
  const M = 'Maths', ST = 'Statistics';
  def('SUM', 1, MANY, (a, c) => fix(nums(a, c).reduce((s, x) => s + x, 0)), M, 'SUM(number1, number2, …)', 'Adds numbers together.', '=SUM(B2:B10)');
  def('AVERAGE', 1, MANY, (a, c) => { const n = nums(a, c); if (!n.length) throw ERR.DIV0; return fix(n.reduce((s, x) => s + x, 0) / n.length); }, ST, 'AVERAGE(number1, number2, …)', 'Gives the average (the mean) of the numbers.', '=AVERAGE(C2:C30)');
  def('MIN', 1, MANY, (a, c) => { const n = nums(a, c); return n.length ? n.reduce((m, x) => (x < m ? x : m), Infinity) : 0; }, ST, 'MIN(number1, number2, …)', 'Gives the smallest number.', '=MIN(C2:C30)');
  def('MAX', 1, MANY, (a, c) => { const n = nums(a, c); return n.length ? n.reduce((m, x) => (x > m ? x : m), -Infinity) : 0; }, ST, 'MAX(number1, number2, …)', 'Gives the largest number.', '=MAX(C2:C30)');
  def('COUNT', 1, MANY, (a, c) => { let n = 0; each(a, c, (v, cells) => { if (typeof v === 'number' || (!cells && (typeof v === 'boolean' || (typeof v === 'string' && typeof K.parseInput(v).v === 'number')))) n++; }); return n; }, ST, 'COUNT(value1, value2, …)', 'Counts how many cells hold a number.', '=COUNT(B2:B40)', { errs: true });
  def('COUNTA', 1, MANY, (a, c) => { let n = 0; each(a, c, () => { n++; }); return n; }, ST, 'COUNTA(value1, value2, …)', 'Counts the cells that are not empty.', '=COUNTA(A2:A40)', { errs: true });
  def('COUNTBLANK', 1, 1, (a, c) => { const r = a[0]; if (!(r instanceof Ref)) return r == null || r === '' ? 1 : 0; let n = 0; refEach(r, c, (v) => { if (v !== '') n++; }); return r.rows * r.cols - n; }, ST, 'COUNTBLANK(range)', 'Counts the empty cells in a range.', '=COUNTBLANK(B2:B40)');
  def('PRODUCT', 1, MANY, (a, c) => { const n = nums(a, c); return n.length ? n.reduce((s, x) => s * x, 1) : 0; }, M, 'PRODUCT(number1, number2, …)', 'Multiplies all the numbers together.', '=PRODUCT(B2:B4)');
  def('SUMSQ', 1, MANY, (a, c) => nums(a, c).reduce((s, x) => s + x * x, 0), M, 'SUMSQ(number1, number2, …)', 'Adds up the squares of the numbers.', '=SUMSQ(3, 4)');
  const sorted = (a, c) => nums(a, c).sort((x, y) => x - y);
  def('MEDIAN', 1, MANY, (a, c) => { const n = sorted(a, c); if (!n.length) throw ERR.NUM; const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; }, ST, 'MEDIAN(number1, number2, …)', 'Gives the middle number when they are put in order.', '=MEDIAN(C2:C30)');
  def('MODE', 1, MANY, (a, c) => { const m = new Map(); let best = null, top = 1; for (const x of nums(a, c)) { const k = (m.get(x) || 0) + 1; m.set(x, k); if (k > top) { top = k; best = x; } } if (best == null) throw ERR.NA; return best; }, ST, 'MODE(number1, number2, …)', 'Gives the number that turns up most often.', '=MODE(C2:C30)');
  const variance = (n, pop) => { const k = n.length; if (k < (pop ? 1 : 2)) throw ERR.DIV0; const mean = n.reduce((s, x) => s + x, 0) / k; return n.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (pop ? k : k - 1); };
  def('VAR', 1, MANY, (a, c) => variance(nums(a, c), false), ST, 'VAR(number1, number2, …)', 'Gives the variance of a sample: how spread out the numbers are.', '=VAR(C2:C30)');
  def('VARP', 1, MANY, (a, c) => variance(nums(a, c), true), ST, 'VARP(number1, number2, …)', 'Gives the variance when the numbers are the whole group, not a sample.', '=VARP(C2:C30)');
  def('STDEV', 1, MANY, (a, c) => Math.sqrt(variance(nums(a, c), false)), ST, 'STDEV(number1, number2, …)', 'Gives the standard deviation of a sample: the usual distance from the average.', '=STDEV(C2:C30)');
  def('STDEVP', 1, MANY, (a, c) => Math.sqrt(variance(nums(a, c), true)), ST, 'STDEVP(number1, number2, …)', 'Gives the standard deviation when the numbers are the whole group.', '=STDEVP(C2:C30)');
  def('LARGE', 2, 2, (a, c) => { const n = sorted([a[0]], c), k = I(a[1], c); if (k < 1 || k > n.length) throw ERR.NUM; return n[n.length - k]; }, ST, 'LARGE(range, k)', 'Gives the k-th largest number (k = 2 is the second largest).', '=LARGE(C2:C30, 2)');
  def('SMALL', 2, 2, (a, c) => { const n = sorted([a[0]], c), k = I(a[1], c); if (k < 1 || k > n.length) throw ERR.NUM; return n[k - 1]; }, ST, 'SMALL(range, k)', 'Gives the k-th smallest number.', '=SMALL(C2:C30, 1)');
  def('RANK', 2, 3, (a, c) => { const x = N(a[0], c), n = nums([a[1]], c), up = a[2] !== undefined && N(a[2], c) !== 0; if (!n.includes(x)) throw ERR.NA; return 1 + n.filter((v) => (up ? v < x : v > x)).length; }, ST, 'RANK(number, range, [order])', 'Gives the place of a number in a list: 1 for the largest (or the smallest when order is 1).', '=RANK(C2, C$2:C$30)');

  // ----- rounding and plain arithmetic -----
  def('ROUND', 1, 2, (a, c) => { const x = N(a[0], c), d = I(a[1], c, 0); if (d >= 0) return roundTo(x, d); const p = Math.pow(10, -d); return Math.sign(x) * Math.round(Math.abs(x) / p) * p; }, M, 'ROUND(number, places)', 'Rounds a number to so many decimal places.', '=ROUND(3.14159, 2)');
  const chop = (x, d, up) => { const p = Math.pow(10, d), v = roundTo(Math.abs(x) * p, 9); return fix(Math.sign(x) * (up ? Math.ceil(v) : Math.floor(v)) / p); };
  def('ROUNDUP', 1, 2, (a, c) => chop(N(a[0], c), I(a[1], c, 0), true), M, 'ROUNDUP(number, places)', 'Rounds a number up, away from zero.', '=ROUNDUP(3.21, 1)');
  def('ROUNDDOWN', 1, 2, (a, c) => chop(N(a[0], c), I(a[1], c, 0), false), M, 'ROUNDDOWN(number, places)', 'Rounds a number down, towards zero.', '=ROUNDDOWN(3.29, 1)');
  def('TRUNC', 1, 2, (a, c) => chop(N(a[0], c), I(a[1], c, 0), false), M, 'TRUNC(number, [places])', 'Cuts off the decimals without rounding.', '=TRUNC(8.9)');
  def('INT', 1, 1, (a, c) => Math.floor(N(a[0], c)), M, 'INT(number)', 'Rounds down to the whole number below.', '=INT(8.9)');
  def('ABS', 1, 1, (a, c) => Math.abs(N(a[0], c)), M, 'ABS(number)', 'Gives the number without its minus sign.', '=ABS(-5)');
  def('SIGN', 1, 1, (a, c) => Math.sign(N(a[0], c)), M, 'SIGN(number)', 'Gives 1 for a positive number, -1 for a negative one, 0 for zero.', '=SIGN(-12)');
  def('SQRT', 1, 1, (a, c) => { const x = N(a[0], c); if (x < 0) throw ERR.NUM; return Math.sqrt(x); }, M, 'SQRT(number)', 'Gives the square root.', '=SQRT(49)');
  def('POWER', 2, 2, (a, c) => { const x = N(a[0], c), y = N(a[1], c); if (x === 0 && y < 0) throw ERR.DIV0; const r = Math.pow(x, y); if (isNaN(r)) throw ERR.NUM; return r; }, M, 'POWER(number, power)', 'Raises a number to a power.', '=POWER(2, 10)');
  def('MOD', 2, 2, (a, c) => { const x = N(a[0], c), d = N(a[1], c); if (d === 0) throw ERR.DIV0; return fix(x - d * Math.floor(x / d)); }, M, 'MOD(number, divisor)', 'Gives what is left over after dividing.', '=MOD(17, 5)');
  def('QUOTIENT', 2, 2, (a, c) => { const d = N(a[1], c); if (d === 0) throw ERR.DIV0; return Math.trunc(N(a[0], c) / d); }, M, 'QUOTIENT(number, divisor)', 'Divides and keeps only the whole part.', '=QUOTIENT(17, 5)');
  const toStep = (up) => (a, c) => { const x = N(a[0], c), s = N(a[1], c, 1); if (s === 0) return 0; if (x > 0 && s < 0) throw ERR.NUM; const k = roundTo(x / s, 9); return fix((up ? Math.ceil(k) : Math.floor(k)) * s); };
  def('CEILING', 1, 2, toStep(true), M, 'CEILING(number, [step])', 'Rounds up to the next multiple of the step.', '=CEILING(4.3, 0.5)');
  def('FLOOR', 1, 2, toStep(false), M, 'FLOOR(number, [step])', 'Rounds down to a multiple of the step.', '=FLOOR(4.3, 0.5)');
  def('MROUND', 2, 2, (a, c) => { const x = N(a[0], c), s = N(a[1], c); if (s === 0) return 0; if (x * s < 0) throw ERR.NUM; return fix(Math.round(roundTo(x / s, 9)) * s); }, M, 'MROUND(number, multiple)', 'Rounds to the nearest multiple.', '=MROUND(17, 5)');
  def('EXP', 1, 1, (a, c) => Math.exp(N(a[0], c)), M, 'EXP(number)', 'Raises e (about 2.718) to a power.', '=EXP(1)');
  def('LN', 1, 1, (a, c) => { const x = N(a[0], c); if (x <= 0) throw ERR.NUM; return Math.log(x); }, M, 'LN(number)', 'Gives the natural logarithm.', '=LN(10)');
  def('LOG', 1, 2, (a, c) => { const x = N(a[0], c), b = N(a[1], c, 10); if (x <= 0 || b <= 0) throw ERR.NUM; if (b === 1) throw ERR.DIV0; return fix(Math.log(x) / Math.log(b)); }, M, 'LOG(number, [base])', 'Gives the logarithm to a base (10 unless you say otherwise).', '=LOG(8, 2)');
  def('LOG10', 1, 1, (a, c) => { const x = N(a[0], c); if (x <= 0) throw ERR.NUM; return Math.log10(x); }, M, 'LOG10(number)', 'Gives the logarithm to base 10.', '=LOG10(1000)');
  def('PI', 0, 0, () => Math.PI, M, 'PI()', 'Gives the number pi, 3.14159…', '=PI()*A2^2');
  def('RAND', 0, 0, () => Math.random(), M, 'RAND()', 'Gives a new random number between 0 and 1 each time the sheet changes.', '=RAND()');
  def('RANDBETWEEN', 2, 2, (a, c) => { const lo = Math.ceil(N(a[0], c)), hi = Math.floor(N(a[1], c)); if (hi < lo) throw ERR.NUM; return lo + Math.floor(Math.random() * (hi - lo + 1)); }, M, 'RANDBETWEEN(lowest, highest)', 'Gives a random whole number between two numbers.', '=RANDBETWEEN(1, 6)');
  def('SIN', 1, 1, (a, c) => Math.sin(N(a[0], c)), M, 'SIN(angle)', 'Gives the sine of an angle in radians.', '=SIN(PI()/2)');
  def('COS', 1, 1, (a, c) => Math.cos(N(a[0], c)), M, 'COS(angle)', 'Gives the cosine of an angle in radians.', '=COS(0)');
  def('TAN', 1, 1, (a, c) => Math.tan(N(a[0], c)), M, 'TAN(angle)', 'Gives the tangent of an angle in radians.', '=TAN(PI()/4)');
  def('ASIN', 1, 1, (a, c) => { const x = N(a[0], c); if (x < -1 || x > 1) throw ERR.NUM; return Math.asin(x); }, M, 'ASIN(number)', 'Gives the angle (in radians) whose sine is the number.', '=ASIN(1)');
  def('ACOS', 1, 1, (a, c) => { const x = N(a[0], c); if (x < -1 || x > 1) throw ERR.NUM; return Math.acos(x); }, M, 'ACOS(number)', 'Gives the angle (in radians) whose cosine is the number.', '=ACOS(0)');
  def('ATAN', 1, 1, (a, c) => Math.atan(N(a[0], c)), M, 'ATAN(number)', 'Gives the angle (in radians) whose tangent is the number.', '=ATAN(1)');
  def('DEGREES', 1, 1, (a, c) => N(a[0], c) * 180 / Math.PI, M, 'DEGREES(radians)', 'Turns radians into degrees.', '=DEGREES(PI())');
  def('RADIANS', 1, 1, (a, c) => N(a[0], c) * Math.PI / 180, M, 'RADIANS(degrees)', 'Turns degrees into radians.', '=RADIANS(180)');
  def('FACT', 1, 1, (a, c) => { const n = I(a[0], c); if (n < 0 || n > 170) throw ERR.NUM; let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; }, M, 'FACT(number)', 'Gives the factorial: 5 gives 5×4×3×2×1.', '=FACT(5)');

  // ----- adding up only what fits a rule -----
  const wild = (p) => new RegExp('^' + p.replace(/~([*?~])|([.+^${}()|[\]\\])|(\*)|(\?)/g, (m, esc, sp, st, q) => (esc ? '\\' + esc : sp ? '\\' + sp : st ? '[\\s\\S]*' : '[\\s\\S]')) + '$', 'i');
  // "apple", ">=10", "<>done", "a*" → a test for one cell value
  const criterion = (c) => {
    if (isErr(c)) return (v) => v === c;
    if (typeof c === 'number') return (v) => v === c;
    if (typeof c === 'boolean') return (v) => v === c;
    if (c == null) return (v) => v == null || v === '';
    const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(c), op = m[1] || '=', rhs = m[2];
    const p = rhs === '' ? { v: null } : K.parseInput(rhs);
    if (typeof p.v === 'number' || typeof p.v === 'boolean') {
      const x = p.v;
      switch (op) {
        case '=': return (v) => v === x || (typeof x === 'number' && typeof v === 'string' && v.trim() !== '' && K.parseInput(v).v === x);
        case '<>': return (v) => v !== x;
        case '<': return (v) => typeof v === typeof x && v < x;
        case '>': return (v) => typeof v === typeof x && v > x;
        case '<=': return (v) => typeof v === typeof x && v <= x;
        default: return (v) => typeof v === typeof x && v >= x;
      }
    }
    if (op === '=' || op === '<>') {
      const rx = rhs === '' ? null : wild(rhs), yes = op === '=';
      if (!rx) return (v) => (v == null || v === '') === yes;
      return (v) => (typeof v === 'string' ? rx.test(v) : false) === yes;
    }
    const y = rhs.toLowerCase();
    return (v) => { if (typeof v !== 'string') return false; const x = v.toLowerCase(); return op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y; };
  };
  K.criterion = criterion;
  const asRef = (v) => { if (!(v instanceof Ref)) throw ERR.VALUE; return v; };
  // walk the cells of several boxes side by side; tests[i] belongs to boxes[i]; hit(rowOffset, colOffset) for cells that pass them all
  const sift = (boxes, tests, ctx, hit) => {
    const first = boxes[0];
    let rows = 1, cols = 1;
    for (const b of boxes) { const k = clampRef(b); rows = Math.max(rows, k.r2 - k.r1 + 1); cols = Math.max(cols, k.c2 - k.c1 + 1); }
    rows = Math.min(rows, first.rows); cols = Math.min(cols, first.cols);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      let ok = true;
      for (let k = 0; k < boxes.length && ok; k++) ok = tests[k](ctx.val(boxes[k].sh, boxes[k].r1 + i, boxes[k].c1 + j));
      if (ok) hit(i, j);
    }
    return { rows, cols };
  };
  const pairs = (a, ctx, from) => { const boxes = [], tests = []; if ((a.length - from) % 2) throw ERR.VALUE; for (let i = from; i < a.length; i += 2) { boxes.push(asRef(a[i])); tests.push(criterion(scalar(a[i + 1], ctx))); } return { boxes, tests }; };
  // the several-rule functions need every range the same size: a shorter one would quietly leave rows out of the answer
  const sameSize = (boxes) => { for (const b of boxes) if (b.rows !== boxes[0].rows || b.cols !== boxes[0].cols) throw ERR.VALUE; };
  const pairsWith = (a, ctx) => { const src = asRef(a[0]), p = pairs(a, ctx, 1); sameSize([src, ...p.boxes]); return { src, p }; };
  const pick = (ref, i, j, ctx) => ctx.val(ref.sh, ref.r1 + i, ref.c1 + j);
  def('SUMIF', 2, 3, (a, c) => { const r = asRef(a[0]), src = a[2] === undefined ? r : asRef(a[2]); let s = 0; sift([r], [criterion(scalar(a[1], c))], c, (i, j) => { const v = pick(src, i, j, c); if (typeof v === 'number') s += v; else if (isErr(v)) throw v; }); return fix(s); }, M, 'SUMIF(range, rule, [sum_range])', 'Adds up only the cells that fit a rule, such as ">50" or "Rent".', '=SUMIF(A2:A40, "Rent", C2:C40)');
  def('COUNTIF', 2, 2, (a, c) => { const r = asRef(a[0]), t = criterion(scalar(a[1], c)); let n = 0; const d = sift([r], [t], c, () => { n++; }); if (t(null)) n += r.rows * r.cols - d.rows * d.cols; return n; }, ST, 'COUNTIF(range, rule)', 'Counts the cells that fit a rule.', '=COUNTIF(D2:D30, ">=60")');
  def('AVERAGEIF', 2, 3, (a, c) => { const r = asRef(a[0]), src = a[2] === undefined ? r : asRef(a[2]); let s = 0, n = 0; sift([r], [criterion(scalar(a[1], c))], c, (i, j) => { const v = pick(src, i, j, c); if (typeof v === 'number') { s += v; n++; } else if (isErr(v)) throw v; }); if (!n) throw ERR.DIV0; return fix(s / n); }, ST, 'AVERAGEIF(range, rule, [average_range])', 'Averages only the cells that fit a rule.', '=AVERAGEIF(B2:B30, "Group A", D2:D30)');
  def('SUMIFS', 3, MANY, (a, c) => { const { src, p } = pairsWith(a, c); let s = 0; sift(p.boxes, p.tests, c, (i, j) => { const v = pick(src, i, j, c); if (typeof v === 'number') s += v; else if (isErr(v)) throw v; }); return fix(s); }, M, 'SUMIFS(sum_range, range1, rule1, range2, rule2, …)', 'Adds up the cells that fit several rules at once.', '=SUMIFS(C2:C40, A2:A40, "Food", B2:B40, ">=1/1/2026")');
  def('COUNTIFS', 2, MANY, (a, c) => { const p = pairs(a, c, 0); sameSize(p.boxes); let n = 0; sift(p.boxes, p.tests, c, () => { n++; }); return n; }, ST, 'COUNTIFS(range1, rule1, range2, rule2, …)', 'Counts the rows that fit several rules at once.', '=COUNTIFS(B2:B30, "Group A", D2:D30, ">=60")');
  def('AVERAGEIFS', 3, MANY, (a, c) => { const { src, p } = pairsWith(a, c); let s = 0, n = 0; sift(p.boxes, p.tests, c, (i, j) => { const v = pick(src, i, j, c); if (typeof v === 'number') { s += v; n++; } else if (isErr(v)) throw v; }); if (!n) throw ERR.DIV0; return fix(s / n); }, ST, 'AVERAGEIFS(average_range, range1, rule1, …)', 'Averages the cells that fit several rules at once.', '=AVERAGEIFS(D2:D30, B2:B30, "Group A", C2:C30, "Present")');
  const bestIfs = (pickBest) => (a, c) => { const { src, p } = pairsWith(a, c); let m = null; sift(p.boxes, p.tests, c, (i, j) => { const v = pick(src, i, j, c); if (typeof v === 'number' && (m == null || pickBest(v, m))) m = v; }); return m == null ? 0 : m; };
  def('MAXIFS', 3, MANY, bestIfs((v, m) => v > m), ST, 'MAXIFS(max_range, range1, rule1, …)', 'Gives the largest number among the rows that fit the rules.', '=MAXIFS(D2:D30, B2:B30, "Group A")');
  def('MINIFS', 3, MANY, bestIfs((v, m) => v < m), ST, 'MINIFS(min_range, range1, rule1, …)', 'Gives the smallest number among the rows that fit the rules.', '=MINIFS(D2:D30, B2:B30, "Group A")');
  def('SUMPRODUCT', 1, MANY, (a, c) => {
    const ms = a.map((x) => matrix(x, c)), rows = Math.max(...ms.map((m) => m.length)), cols = Math.max(...ms.map((m) => m[0].length));
    // lists of different sizes would quietly count the missing places as 0 (a single value still goes with every row)
    for (const m of ms) if (!(m.length === 1 && m[0].length === 1) && (m.length !== rows || m[0].length !== cols)) throw ERR.VALUE;
    let s = 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      let p = 1;
      for (const m of ms) { const row = m.length === 1 && rows > 1 && m[0].length === 1 ? m[0] : m[i], v = row ? (row.length === 1 && m.length === 1 ? row[0] : row[j]) : null; if (isErr(v)) throw v; p *= typeof v === 'number' ? v : typeof v === 'boolean' && ms.length === 1 ? (v ? 1 : 0) : 0; }
      s += p;
    }
    return fix(s);
  }, M, 'SUMPRODUCT(range1, range2, …)', 'Multiplies the ranges cell by cell and adds up the results (handy for weighted totals).', '=SUMPRODUCT(B2:B6, C2:C6)');

  // ----- yes or no -----
  const L = 'Logic';
  const first = (n, ctx) => S(ev(n, ctx), ctx);
  def('IF', 2, 3, (a, c) => (bool(first(a[0], c)) ? ev(a[1], c) : a[2] ? ev(a[2], c) : false), L, 'IF(test, value_if_true, value_if_false)', 'Gives one answer when the test is true and another when it is false.', '=IF(D2>=60, "Pass", "Try again")', { lazy: true });
  def('IFS', 2, MANY, (a, c) => { for (let i = 0; i + 1 < a.length; i += 2) if (bool(first(a[i], c))) return ev(a[i + 1], c); throw ERR.NA; }, L, 'IFS(test1, value1, test2, value2, …)', 'Checks the tests in order and gives the value of the first one that is true.', '=IFS(D2>=90, "A", D2>=80, "B", D2>=70, "C", TRUE, "F")', { lazy: true });
  const logic = (a, c) => { const out = []; each(a.map((n) => ev(n, c)), c, (v, cells) => { if (isErr(v)) throw v; if (typeof v === 'boolean') out.push(v); else if (typeof v === 'number') out.push(v !== 0); else if (!cells) out.push(bool(v)); }); if (!out.length) throw ERR.VALUE; return out; };
  def('AND', 1, MANY, (a, c) => logic(a, c).every(Boolean), L, 'AND(test1, test2, …)', 'Is TRUE only when every test is true.', '=AND(B2>0, B2<=100)', { lazy: true });
  def('OR', 1, MANY, (a, c) => logic(a, c).some(Boolean), L, 'OR(test1, test2, …)', 'Is TRUE when at least one test is true.', '=OR(C2="Yes", D2="Yes")', { lazy: true });
  def('XOR', 1, MANY, (a, c) => logic(a, c).filter(Boolean).length % 2 === 1, L, 'XOR(test1, test2, …)', 'Is TRUE when an odd number of the tests are true.', '=XOR(A2>0, B2>0)', { lazy: true });
  def('NOT', 1, 1, (a, c) => !bool(S(a[0], c)), L, 'NOT(test)', 'Turns TRUE into FALSE and FALSE into TRUE.', '=NOT(A2="")');
  def('TRUE', 0, 0, () => true, L, 'TRUE()', 'The value TRUE.', '=TRUE()');
  def('FALSE', 0, 0, () => false, L, 'FALSE()', 'The value FALSE.', '=FALSE()');
  const tryEv = (n, c) => { let v; try { v = ev(n, c); } catch (e) { if (!isErr(e)) throw e; v = e; } return v; };
  def('IFERROR', 2, 2, (a, c) => { const v = tryEv(a[0], c); return isErr(isMulti(v) ? null : scalar(v, c)) ? ev(a[1], c) : v; }, L, 'IFERROR(value, value_if_error)', 'Gives the value, or something else of your choosing when the value is an error.', '=IFERROR(A2/B2, 0)', { lazy: true });
  def('IFNA', 2, 2, (a, c) => { const v = tryEv(a[0], c); return (isMulti(v) ? null : scalar(v, c)) === ERR.NA ? ev(a[1], c) : v; }, L, 'IFNA(value, value_if_not_found)', 'Gives the value, or something else when a look-up finds nothing.', '=IFNA(VLOOKUP(A2, F:G, 2, FALSE), "Not found")', { lazy: true });
  def('SWITCH', 3, MANY, (a, c) => { const x = first(a[0], c); let i = 1; for (; i + 1 < a.length; i += 2) { const m = first(a[i], c); if (typeof x === typeof m && cmp(x, m) === 0) return ev(a[i + 1], c); } if (i < a.length) return ev(a[i], c); throw ERR.NA; }, L, 'SWITCH(value, match1, result1, match2, result2, …, [otherwise])', 'Compares a value with a list and gives the result that goes with the first match.', '=SWITCH(B2, 1, "Low", 2, "Medium", 3, "High", "?")', { lazy: true });
  def('CHOOSE', 2, MANY, (a, c) => { const i = Math.trunc(num(first(a[0], c))); if (i < 1 || i >= a.length) throw ERR.VALUE; return ev(a[i], c); }, L, 'CHOOSE(number, value1, value2, …)', 'Picks the first, second, third… value from a list by its number.', '=CHOOSE(2, "Red", "Green", "Blue")', { lazy: true });

  // ----- looking things up -----
  const LK = 'Look up';
  // a table to look in, from a box of cells or a typed list
  const grid = (v, ctx) => {
    if (v instanceof Ref) { const b = clampRef(v); return { rows: v.rows, cols: v.cols, usedRows: b.r2 - b.r1 + 1, usedCols: b.c2 - b.c1 + 1, get: (i, j) => ctx.val(v.sh, v.r1 + i, v.c1 + j), ref: v }; }
    const m = matrix(v, ctx);
    return { rows: m.length, cols: m[0].length, usedRows: m.length, usedCols: m[0].length, get: (i, j) => (m[i] ? m[i][j] : null) };
  };
  // a single row or column as a list
  const line = (v, ctx) => { const g = grid(v, ctx), down = g.cols === 1 || g.rows > 1; return { n: down ? g.usedRows : g.usedCols, down, get: (i) => (down ? g.get(i, 0) : g.get(0, i)), g }; };
  const sameKind = (a, b) => (typeof a === 'number') === (typeof b === 'number') && (typeof a === 'string') === (typeof b === 'string') && (typeof a === 'boolean') === (typeof b === 'boolean');
  // where x is in a list: how = 0 the very same, 1 the last one not above x (list in rising order), -1 the last one not below x (falling order)
  const seek = (x, list, how, back) => {
    if (how === 0) {
      const rx = typeof x === 'string' && /[*?]/.test(x) ? wild(x) : null;
      for (let k = 0; k < list.n; k++) { const i = back ? list.n - 1 - k : k, v = list.get(i); if (v == null) continue; if (rx ? typeof v === 'string' && rx.test(v) : sameKind(v, x) && cmp(v, x) === 0) return i; }
      return -1;
    }
    let best = -1;
    for (let i = 0; i < list.n; i++) { const v = list.get(i); if (v == null || !sameKind(v, x)) continue; const k = cmp(v, x); if (k === 0) return i; if (how === 1 ? k < 0 : k > 0) best = i; else break; }
    return best;
  };
  def('MATCH', 2, 3, (a, c) => { const x = S(a[0], c), how = a[2] === undefined ? 1 : Math.sign(N(a[2], c)), i = seek(x, line(a[1], c), how); if (i < 0) throw ERR.NA; return i + 1; }, LK, 'MATCH(value, range, [0])', 'Tells you where a value is in a row or column: 1 for the first cell, 2 for the second… Put 0 at the end for an exact match.', '=MATCH("Ben", A2:A30, 0)');
  def('VLOOKUP', 3, 4, (a, c) => { const x = S(a[0], c), g = grid(a[1], c), col = I(a[2], c), near = a[3] === undefined ? true : bool(S(a[3], c)); if (col < 1) throw ERR.VALUE; if (col > g.cols) throw ERR.REF; const i = seek(x, { n: g.usedRows, get: (k) => g.get(k, 0) }, near ? 1 : 0); if (i < 0) throw ERR.NA; return g.get(i, col - 1); }, LK, 'VLOOKUP(value, table, column_number, FALSE)', 'Finds a value in the first column of a table and gives what is in the same row, so many columns along. End with FALSE for an exact match.', '=VLOOKUP("Ben", A2:D30, 4, FALSE)');
  def('HLOOKUP', 3, 4, (a, c) => { const x = S(a[0], c), g = grid(a[1], c), row = I(a[2], c), near = a[3] === undefined ? true : bool(S(a[3], c)); if (row < 1) throw ERR.VALUE; if (row > g.rows) throw ERR.REF; const j = seek(x, { n: g.usedCols, get: (k) => g.get(0, k) }, near ? 1 : 0); if (j < 0) throw ERR.NA; return g.get(row - 1, j); }, LK, 'HLOOKUP(value, table, row_number, FALSE)', 'Like VLOOKUP, but looks along the top row and gives a value from a row further down.', '=HLOOKUP("Week 3", B1:H5, 3, FALSE)');
  def('XLOOKUP', 3, 6, (a, c) => {
    const x = S(a[0], c), look = line(a[1], c), ret = grid(a[2], c), mm = a[4] === undefined ? 0 : I(a[4], c), back = a[5] !== undefined && I(a[5], c) < 0;
    let i = seek(x, look, 0, back);
    if (i < 0 && (mm === -1 || mm === 1)) { let best = null; for (let k = 0; k < look.n; k++) { const v = look.get(k); if (v == null || !sameKind(v, x)) continue; const d = cmp(v, x); if ((mm === -1 ? d < 0 : d > 0) && (best == null || (mm === -1 ? cmp(v, look.get(best)) > 0 : cmp(v, look.get(best)) < 0))) best = k; } i = best == null ? -1 : best; }
    if (i < 0) { if (a[3] !== undefined) return a[3]; throw ERR.NA; }
    return look.down ? ret.get(i, 0) : ret.get(0, i);
  }, LK, 'XLOOKUP(value, look_in, give_back, [if_not_found])', 'Finds a value in one row or column and gives what sits beside it in another. The simplest way to look something up.', '=XLOOKUP("Ben", A2:A30, D2:D30, "Not found")');
  def('INDEX', 2, 3, (a, c) => {
    const g = grid(a[0], c);
    let r = I(a[1], c, 0), k = a[2] === undefined ? null : I(a[2], c);
    if (k == null) { if (g.rows === 1 && g.cols > 1) { k = r; r = 1; } else k = g.cols === 1 ? 1 : 0; }
    if (r < 0 || k < 0 || r > g.rows || k > g.cols) throw ERR.REF;
    if (g.ref) { const f = g.ref; return new Ref(f.sh, r ? f.r1 + r - 1 : f.r1, k ? f.c1 + k - 1 : f.c1, r ? f.r1 + r - 1 : f.r2, k ? f.c1 + k - 1 : f.c2); }
    return g.get(Math.max(0, r - 1), Math.max(0, k - 1));
  }, LK, 'INDEX(range, row_number, [column_number])', 'Gives the cell at a given row and column of a range.', '=INDEX(B2:E30, 5, 2)');
  def('ROW', 0, 1, (a, c) => (a[0] instanceof Ref ? a[0].r1 + 1 : a[0] === undefined ? c.r + 1 : (() => { throw ERR.VALUE; })()), LK, 'ROW([cell])', 'Gives the row number of a cell (of this cell when left empty).', '=ROW()');
  def('COLUMN', 0, 1, (a, c) => (a[0] instanceof Ref ? a[0].c1 + 1 : a[0] === undefined ? c.c + 1 : (() => { throw ERR.VALUE; })()), LK, 'COLUMN([cell])', 'Gives the column number of a cell (A is 1, B is 2…).', '=COLUMN()');
  def('ROWS', 1, 1, (a) => (a[0] instanceof Ref ? a[0].rows : Array.isArray(a[0]) ? a[0].length : 1), LK, 'ROWS(range)', 'Counts the rows in a range.', '=ROWS(A2:A30)');
  def('COLUMNS', 1, 1, (a) => (a[0] instanceof Ref ? a[0].cols : Array.isArray(a[0]) ? a[0][0].length : 1), LK, 'COLUMNS(range)', 'Counts the columns in a range.', '=COLUMNS(B1:H1)');

  // ----- words -----
  const TX = 'Text';
  def('CONCAT', 1, MANY, (a, c) => { let s = ''; each(a, c, (v) => { s += str(v); }); return s; }, TX, 'CONCAT(text1, text2, …)', 'Joins pieces of text into one.', '=CONCAT(A2, " ", B2)');
  def('CONCATENATE', 1, MANY, (a, c) => a.map((v) => T(v, c, '')).join(''), TX, 'CONCATENATE(text1, text2, …)', 'Joins pieces of text into one (the older name for CONCAT).', '=CONCATENATE(A2, " ", B2)');
  def('TEXTJOIN', 3, MANY, (a, c) => { const d = T(a[0], c, ''), skip = bool(S(a[1], c)), out = []; for (const x of a.slice(2)) { if (isMulti(x)) { for (const row of matrix(x, c)) for (const v of row) { if (isErr(v)) throw v; if (!(skip && (v == null || v === ''))) out.push(str(v)); } } else { const v = S(x, c); if (!(skip && (v == null || v === ''))) out.push(str(v)); } } return out.join(d); }, TX, 'TEXTJOIN(separator, skip_empty, text1, text2, …)', 'Joins pieces of text with something between them, such as a comma.', '=TEXTJOIN(", ", TRUE, A2:A6)');
  def('LEFT', 1, 2, (a, c) => { const n = I(a[1], c, 1); if (n < 0) throw ERR.VALUE; return T(a[0], c).slice(0, n); }, TX, 'LEFT(text, [how_many])', 'Gives the first letters of a text.', '=LEFT(A2, 3)');
  def('RIGHT', 1, 2, (a, c) => { const n = I(a[1], c, 1), t = T(a[0], c); if (n < 0) throw ERR.VALUE; return n ? t.slice(-n) : ''; }, TX, 'RIGHT(text, [how_many])', 'Gives the last letters of a text.', '=RIGHT(A2, 4)');
  def('MID', 3, 3, (a, c) => { const s = I(a[1], c), n = I(a[2], c); if (s < 1 || n < 0) throw ERR.VALUE; return T(a[0], c).slice(s - 1, s - 1 + n); }, TX, 'MID(text, start, how_many)', 'Gives letters from the middle of a text.', '=MID(A2, 4, 2)');
  def('LEN', 1, 1, (a, c) => T(a[0], c).length, TX, 'LEN(text)', 'Counts the letters in a text (spaces count too).', '=LEN(A2)');
  def('UPPER', 1, 1, (a, c) => T(a[0], c).toUpperCase(), TX, 'UPPER(text)', 'Turns a text into CAPITAL LETTERS.', '=UPPER(A2)');
  def('LOWER', 1, 1, (a, c) => T(a[0], c).toLowerCase(), TX, 'LOWER(text)', 'Turns a text into small letters.', '=LOWER(A2)');
  def('PROPER', 1, 1, (a, c) => T(a[0], c).toLowerCase().replace(/(^|[^\p{L}'’])(\p{L})/gu, (m, x, y) => x + y.toUpperCase()), TX, 'PROPER(text)', 'Gives Each Word A Capital Letter.', '=PROPER(A2)');
  def('TRIM', 1, 1, (a, c) => T(a[0], c).replace(/ +/g, ' ').replace(/^ | $/g, ''), TX, 'TRIM(text)', 'Removes spaces at the start and end, and doubles in between.', '=TRIM(A2)');
  def('SUBSTITUTE', 3, 4, (a, c) => { const t = T(a[0], c), o = T(a[1], c), w = T(a[2], c); if (!o) return t; if (a[3] === undefined) return t.split(o).join(w); const k = I(a[3], c); if (k < 1) throw ERR.VALUE; let at = -1; for (let i = 0; i < k; i++) { at = t.indexOf(o, at + 1); if (at < 0) return t; } return t.slice(0, at) + w + t.slice(at + o.length); }, TX, 'SUBSTITUTE(text, old, new)', 'Swaps one piece of a text for another, wherever it turns up.', '=SUBSTITUTE(A2, "Mr", "Mx")');
  def('REPLACE', 4, 4, (a, c) => { const t = T(a[0], c), s = I(a[1], c), n = I(a[2], c); if (s < 1 || n < 0) throw ERR.VALUE; return t.slice(0, s - 1) + T(a[3], c) + t.slice(s - 1 + n); }, TX, 'REPLACE(text, start, how_many, new)', 'Swaps the letters at a given place for new ones.', '=REPLACE(A2, 1, 3, "New")');
  def('FIND', 2, 3, (a, c) => { const s = I(a[2], c, 1), w = T(a[1], c); if (s < 1 || s > w.length + 1) throw ERR.VALUE; const i = w.indexOf(T(a[0], c), s - 1); if (i < 0) throw ERR.VALUE; return i + 1; }, TX, 'FIND(what, in_text, [start])', 'Tells you where a piece of text begins inside another (capitals matter).', '=FIND("@", A2)');
  def('SEARCH', 2, 3, (a, c) => { const s = I(a[2], c, 1), w = T(a[1], c), f = T(a[0], c); if (s < 1 || s > w.length + 1) throw ERR.VALUE; const rx = new RegExp(wild(f).source.slice(1, -1), 'i'), m = rx.exec(w.slice(s - 1)); if (!m) throw ERR.VALUE; return m.index + s; }, TX, 'SEARCH(what, in_text, [start])', 'Like FIND, but capitals do not matter and * stands for any letters.', '=SEARCH("ben", A2)');
  def('REPT', 2, 2, (a, c) => { const n = I(a[1], c), t = T(a[0], c); if (n < 0 || t.length * n > 32767) throw ERR.VALUE; return t.repeat(n); }, TX, 'REPT(text, times)', 'Repeats a text so many times.', '=REPT("★", B2)');
  def('TEXT', 2, 2, (a, c) => { const v = S(a[0], c), p = typeof v === 'string' ? K.parseInput(v).v : v; return K.format(typeof p === 'number' ? p : v, T(a[1], c)); }, TX, 'TEXT(value, "format")', 'Writes a number or date out as text in the format you give.', '=TEXT(B2, "mmm d, yyyy")');
  def('VALUE', 1, 1, (a, c) => num(S(a[0], c)), TX, 'VALUE(text)', 'Turns text that looks like a number into a real number.', '=VALUE("12.5")');
  def('EXACT', 2, 2, (a, c) => T(a[0], c) === T(a[1], c), TX, 'EXACT(text1, text2)', 'Is TRUE when two texts are exactly the same, capitals included.', '=EXACT(A2, B2)');
  def('CHAR', 1, 1, (a, c) => { const n = I(a[0], c); if (n < 1 || n > 1114111) throw ERR.VALUE; return String.fromCodePoint(n); }, TX, 'CHAR(number)', 'Gives the character with that number (10 is a new line).', '=CHAR(65)');
  def('CODE', 1, 1, (a, c) => { const t = T(a[0], c); if (!t) throw ERR.VALUE; return t.codePointAt(0); }, TX, 'CODE(text)', 'Gives the number of the first character.', '=CODE("A")');

  // ----- dates and times -----
  const DT = 'Date and time';
  const day = (v, ctx) => { const x = N(v, ctx); if (x < 0 || x >= 2958466) throw ERR.NUM; return x; };
  const monthEnd = (y, m) => serialOf(y, m + 1, 0);
  def('TODAY', 0, 0, () => Math.floor(K.nowSerial()), DT, 'TODAY()', 'Gives today’s date. It moves on by itself each day.', '=TODAY()');
  def('NOW', 0, 0, () => K.nowSerial(), DT, 'NOW()', 'Gives the date and time right now.', '=NOW()');
  def('DATE', 3, 3, (a, c) => { let y = I(a[0], c); if (y < 0 || y > 9999) throw ERR.NUM; if (y < 1900) y += 1900; const s = serialOf(y, I(a[1], c), I(a[2], c)); if (s < 0 || s >= 2958466) throw ERR.NUM; return s; }, DT, 'DATE(year, month, day)', 'Builds a date from a year, a month and a day.', '=DATE(2026, 9, 1)');
  def('TIME', 3, 3, (a, c) => { const s = I(a[0], c) * 3600 + I(a[1], c) * 60 + I(a[2], c); if (s < 0) throw ERR.NUM; return (s % 86400) / 86400; }, DT, 'TIME(hour, minute, second)', 'Builds a time of day.', '=TIME(14, 30, 0)');
  def('YEAR', 1, 1, (a, c) => ymdOf(day(a[0], c)).y, DT, 'YEAR(date)', 'Gives the year of a date.', '=YEAR(A2)');
  def('MONTH', 1, 1, (a, c) => ymdOf(day(a[0], c)).m, DT, 'MONTH(date)', 'Gives the month of a date as a number from 1 to 12.', '=MONTH(A2)');
  def('DAY', 1, 1, (a, c) => ymdOf(day(a[0], c)).d, DT, 'DAY(date)', 'Gives the day of the month, from 1 to 31.', '=DAY(A2)');
  def('HOUR', 1, 1, (a, c) => hmsOf(day(a[0], c)).h, DT, 'HOUR(time)', 'Gives the hour of a time, from 0 to 23.', '=HOUR(A2)');
  def('MINUTE', 1, 1, (a, c) => hmsOf(day(a[0], c)).mi, DT, 'MINUTE(time)', 'Gives the minutes of a time.', '=MINUTE(A2)');
  def('SECOND', 1, 1, (a, c) => hmsOf(day(a[0], c)).s, DT, 'SECOND(time)', 'Gives the seconds of a time.', '=SECOND(A2)');
  def('WEEKDAY', 1, 2, (a, c) => { const w = weekdayOf(day(a[0], c)), t = I(a[1], c, 1); if (t === 1 || t === 17) return w + 1; if (t === 2 || t === 11) return ((w + 6) % 7) + 1; if (t === 3) return (w + 6) % 7; if (t >= 12 && t <= 16) return ((w - (t - 10) + 7) % 7) + 1; throw ERR.NUM; }, DT, 'WEEKDAY(date, [2])', 'Gives the day of the week as a number: Sunday is 1 (or Monday is 1 when you add ", 2").', '=WEEKDAY(A2, 2)');
  def('WEEKNUM', 1, 2, (a, c) => { const s = Math.floor(day(a[0], c)), t = I(a[1], c, 1);
    if (t === 21) { const th = s + 3 - ((weekdayOf(s) + 6) % 7), j = serialOf(ymdOf(th).y, 1, 1); return Math.floor((th - j) / 7) + 1; }   // ISO weeks: the week with the year's first Thursday is week 1
    const first = t === 1 || t === 17 ? 0 : t === 2 || t === 11 ? 1 : t >= 12 && t <= 16 ? t - 10 : -1;   // the day a week starts on, 0 = Sunday
    if (first < 0) throw ERR.NUM;
    const j1 = serialOf(ymdOf(s).y, 1, 1); return Math.floor((s - j1 + (weekdayOf(j1) - first + 7) % 7) / 7) + 1; }, DT, 'WEEKNUM(date, [2])', 'Gives the number of the week in the year.', '=WEEKNUM(A2)');
  def('DATEDIF', 3, 3, (a, c) => {
    const s = Math.floor(day(a[0], c)), e = Math.floor(day(a[1], c)), u = T(a[2], c).toUpperCase();
    if (s > e) throw ERR.NUM;
    const A = ymdOf(s), B = ymdOf(e), months = (B.y - A.y) * 12 + (B.m - A.m) - (B.d < A.d ? 1 : 0);
    switch (u) {
      case 'D': return e - s;
      case 'M': return months;
      case 'Y': return Math.floor(months / 12);
      case 'YM': return months % 12;
      case 'MD': return B.d >= A.d ? B.d - A.d : ymdOf(monthEnd(B.y, B.m - 1)).d - A.d + B.d;
      case 'YD': { let t = serialOf(B.y, A.m, A.d); if (t > e) t = serialOf(B.y - 1, A.m, A.d); return e - t; }
    }
    throw ERR.NUM;
  }, DT, 'DATEDIF(start, end, "Y")', 'Counts the whole years ("Y"), months ("M") or days ("D") between two dates.', '=DATEDIF(B2, TODAY(), "Y")');
  def('EDATE', 2, 2, (a, c) => { const d = ymdOf(day(a[0], c)), n = I(a[1], c), end = ymdOf(monthEnd(d.y, d.m + n)); return serialOf(end.y, end.m, Math.min(d.d, end.d)); }, DT, 'EDATE(date, months)', 'Gives the same day so many months later (or earlier, with a minus).', '=EDATE(A2, 3)');
  def('EOMONTH', 2, 2, (a, c) => { const d = ymdOf(day(a[0], c)); return monthEnd(d.y, d.m + I(a[1], c)); }, DT, 'EOMONTH(date, months)', 'Gives the last day of the month, so many months away.', '=EOMONTH(A2, 0)');
  def('DAYS', 2, 2, (a, c) => Math.floor(N(a[0], c)) - Math.floor(N(a[1], c)), DT, 'DAYS(end, start)', 'Counts the days between two dates.', '=DAYS(B2, A2)');
  const daysOff = (v, ctx) => { const set = new Set(); if (v !== undefined) each([v], ctx, (x) => { if (typeof x === 'number') set.add(Math.floor(x)); else if (isErr(x)) throw x; }); return set; };
  const working = (s, off) => { const w = weekdayOf(s); return w !== 0 && w !== 6 && !off.has(s); };
  def('NETWORKDAYS', 2, 3, (a, c) => { let s = Math.floor(day(a[0], c)), e = Math.floor(day(a[1], c)), sign = 1; if (s > e) { [s, e] = [e, s]; sign = -1; } const off = daysOff(a[2], c); let n = 0; if (e - s > 400000) throw ERR.NUM; for (let d = s; d <= e; d++) if (working(d, off)) n++; return n * sign; }, DT, 'NETWORKDAYS(start, end, [days_off])', 'Counts the working days (Monday to Friday) between two dates, leaving out any days off you list.', '=NETWORKDAYS(A2, B2, H2:H10)');
  def('WORKDAY', 2, 3, (a, c) => { let d = Math.floor(day(a[0], c)), n = I(a[1], c); const off = daysOff(a[2], c), step = n < 0 ? -1 : 1; if (Math.abs(n) > 400000) throw ERR.NUM; while (n !== 0) { d += step; if (d < 0) throw ERR.NUM; if (working(d, off)) n -= step; } return d; }, DT, 'WORKDAY(start, days, [days_off])', 'Gives the date so many working days after a start date.', '=WORKDAY(A2, 10)');
  def('DATEVALUE', 1, 1, (a, c) => Math.floor(num(T(a[0], c))), DT, 'DATEVALUE(text)', 'Turns a date written as text into a real date.', '=DATEVALUE("3/14/2026")');

  // ----- finding out about a cell -----
  const IN = 'Checks';
  const raw = (v, ctx) => (isMulti(v) ? v : scalar(v, ctx));
  def('ISBLANK', 1, 1, (a, c) => raw(a[0], c) == null, IN, 'ISBLANK(cell)', 'Is TRUE when the cell is empty.', '=ISBLANK(B2)', { errs: true });
  def('ISNUMBER', 1, 1, (a, c) => typeof raw(a[0], c) === 'number', IN, 'ISNUMBER(value)', 'Is TRUE when the value is a number.', '=ISNUMBER(B2)', { errs: true });
  def('ISTEXT', 1, 1, (a, c) => typeof raw(a[0], c) === 'string', IN, 'ISTEXT(value)', 'Is TRUE when the value is text.', '=ISTEXT(B2)', { errs: true });
  def('ISLOGICAL', 1, 1, (a, c) => typeof raw(a[0], c) === 'boolean', IN, 'ISLOGICAL(value)', 'Is TRUE when the value is TRUE or FALSE.', '=ISLOGICAL(B2)', { errs: true });
  def('ISERROR', 1, 1, (a, c) => isErr(raw(a[0], c)), IN, 'ISERROR(value)', 'Is TRUE when the value is an error such as #DIV/0!.', '=ISERROR(A2/B2)', { errs: true });
  def('ISNA', 1, 1, (a, c) => raw(a[0], c) === ERR.NA, IN, 'ISNA(value)', 'Is TRUE when a look-up found nothing (#N/A).', '=ISNA(MATCH(A2, F:F, 0))', { errs: true });
  def('ISEVEN', 1, 1, (a, c) => Math.trunc(N(a[0], c)) % 2 === 0, IN, 'ISEVEN(number)', 'Is TRUE when the number is even.', '=ISEVEN(A2)');
  def('ISODD', 1, 1, (a, c) => Math.abs(Math.trunc(N(a[0], c)) % 2) === 1, IN, 'ISODD(number)', 'Is TRUE when the number is odd.', '=ISODD(A2)');
  def('NA', 0, 0, () => ERR.NA, IN, 'NA()', 'Gives the “not available” value #N/A.', '=NA()');

  // ----- money -----
  const FI = 'Money';
  def('PMT', 3, 5, (a, c) => { const r = N(a[0], c), n = N(a[1], c), pv = N(a[2], c), fv = N(a[3], c, 0), t = N(a[4], c, 0) ? 1 : 0; if (n === 0) throw ERR.NUM; if (r === 0) return -(pv + fv) / n; const k = Math.pow(1 + r, n); return -(r * (pv * k + fv)) / ((1 + r * t) * (k - 1)); }, FI, 'PMT(rate, payments, amount)', 'Works out the regular payment on a loan. Use the rate for one payment period (a yearly rate divided by 12 for monthly payments).', '=PMT(5%/12, 60, 20000)');
  def('FV', 3, 5, (a, c) => { const r = N(a[0], c), n = N(a[1], c), p = N(a[2], c), pv = N(a[3], c, 0), t = N(a[4], c, 0) ? 1 : 0; if (r === 0) return -(pv + p * n); const k = Math.pow(1 + r, n); return -(pv * k + p * (1 + r * t) * (k - 1) / r); }, FI, 'FV(rate, payments, payment, [starting_amount])', 'Works out what savings will be worth after regular payments at a steady rate.', '=FV(4%/12, 120, -100)');
  def('PV', 3, 5, (a, c) => { const r = N(a[0], c), n = N(a[1], c), p = N(a[2], c), fv = N(a[3], c, 0), t = N(a[4], c, 0) ? 1 : 0; if (r === 0) return -(fv + p * n); const k = Math.pow(1 + r, n); return -(fv + p * (1 + r * t) * (k - 1) / r) / k; }, FI, 'PV(rate, payments, payment)', 'Works out what a run of future payments is worth today.', '=PV(5%/12, 60, -377.42)');
  def('NPV', 2, MANY, (a, c) => { const r = N(a[0], c); let s = 0, i = 1; for (const x of nums(a.slice(1), c)) s += x / Math.pow(1 + r, i++); return s; }, FI, 'NPV(rate, amount1, amount2, …)', 'Works out what a list of future amounts is worth today at a given rate.', '=NPV(8%, B2:B6)');

  K.GROUPS = ['Maths', 'Statistics', 'Logic', 'Look up', 'Text', 'Date and time', 'Checks', 'Money'];
  // the one-sentence description of a function, for "Explain this formula"
  K.describe = (name) => (DOCS[name] ? DOCS[name].d : '');
})();
