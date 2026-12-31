'use strict';
// EPIC PDF spreadsheet: logic tests. Run with:  node tests/sheet/run.js   (add a file name to keep the XLSX it writes)
// Loads the files that need no page (formulas, workbook, operations, files, starters, chart numbers) with a small
// stand-in for the browser, prints one line per group and a total, and ends with a non-zero code when a check fails.
// The buttons, dialogs and menus have their own scripted check in the browser: tests/sheet/dev.html?test=1
const fs = require('fs'), vm = require('vm'), path = require('path');
globalThis.window = globalThis;
const load = (f) => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../../web/js', f + '.js'), 'utf8'), { filename: f + '.js' });
load('util');                                    // CC, CC.zip
globalThis.CC.Media = { ACCEPT: '' };
load('import');                                  // CC.I.unzip / CC.I.rezip (the zip helpers the XLSX reader and writer call)
for (const f of ['sheetcalc', 'sheetfn', 'sheetbook', 'sheetops', 'sheetio', 'sheetstart', 'sheetchart']) load(f);
const K = CC.SheetCalc, B = CC.SheetBook, O = CC.SheetOps, IO = CC.SheetIO, C = CC.SheetChart;

let pass = 0, fail = 0, groupFails = 0;
const bad = (name, extra) => { fail++; groupFails++; console.log('    FAIL ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
const ok = (name, cond, extra) => { if (cond) pass++; else bad(name, extra); };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
const near = (name, a, b, tol = 1e-6) => ok(name, typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), { got: a, want: b });
const group = async (name, fn) => { const p0 = pass; groupFails = 0; try { await fn(); } catch (e) { bad('threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); } console.log(`${groupFails ? 'BAD ' : 'ok  '} ${name.padEnd(46)} ${pass - p0} passed${groupFails ? ', ' + groupFails + ' FAILED' : ''}`); };

// a workbook to work in
const A = (a) => K.parseAddr(a);
const mkBook = () => { const book = B.newBook('Test'); return book; };
const set = (book, sh, a, text) => { const p = A(a); return B.run(book, 'set', () => B.setInput(book, sh, p.r, p.c, String(text))); };
const val = (book, sh, a) => { const p = A(a); const v = B.value(book, sh, p.r, p.c); return K.isErr(v) ? v.code : v; };
const txt = (book, sh, a) => { const p = A(a); return B.text(book, sh, p.r, p.c); };
const inp = (sh, a) => { const p = A(a); return B.input(sh, p.r, p.c); };
const fill = (book, sh, a, rows) => { const p = A(a); B.run(book, 'fill', () => rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null && v !== undefined) B.setInput(book, sh, p.r + r, p.c + c, String(v)); }))); };
const box = (t) => K.parseBox(t);

const dataBook = () => {
  const book = mkBook(), sh = book.sheets[0];
  B.run(book, 'names', () => { B.renameSheet(book, sh, 'Data'); B.addSheet(book, 'Other'); B.addSheet(book, 'My sheet'); });
  book.active = 0;
  fill(book, sh, 'A1', [[10, 3, 'apple', 'TRUE'], [20, 1, 'Banana', 'FALSE'], [30, 4, 'cherry', 'x'], [40, 1, 'apple', 7], [50, 5]]);
  fill(book, sh, 'F1', [['Ann', 90, 'A'], ['Ben', 72.5, 'C'], ['Cy', 64, 'D'], ['Dee', 88, 'B']]);
  fill(book, sh, 'J1', [['3/14/2026'], ['12/25/2026']]);
  fill(book, sh, 'L1', [['Q1', 'Q2', 'Q3'], [100, 200, 300]]);
  fill(book, book.sheets[1], 'A1', [[7]]);
  fill(book, book.sheets[2], 'A1', [[1, 2], [3, 5]]);
  return book;
};

(async () => {
  const used = new Set();
  const book = dataBook(), sh = book.sheets[0];
  let row = 200;
  // one formula, put in a cell far from the data, and what it gives
  const calc = (f) => { for (const m of f.matchAll(/([A-Z][A-Z0-9]*)\(/g)) used.add(m[1]); const r = row++; B.run(book, 'f', () => B.setInput(book, sh, r, 25, '=' + f)); const v = B.value(book, sh, r, 25); return K.isErr(v) ? v.code : v; };
  const T = (f, want, tol) => { const got = calc(f); if (typeof want === 'function') ok('=' + f, !!want(got), { got }); else if (typeof want === 'number') near('=' + f, got, want, tol); else eq('=' + f, got, want); };

  await group('formulas: operators and values', () => {
    T('1+2*3', 7); T('(1+2)*3', 9); T('10/4', 2.5); T('2^10', 1024); T('2^3^2', 64); T('-2^2', 4); T('-A1', -10); T('+A1', 10); T('50%', 0.5); T('200*10%', 20);
    T('"a"&"b"&1', 'ab1'); T('1<2', true); T('2>=2', true); T('1<=0', false); T('1<>2', true); T('1=1', true); T('"a"="A"', true); T('"b">"a"', true); T('"3"+4', 7);
    T('TRUE', true); T('FALSE', false); T('TRUE+1', 2); T('A1', 10); T('$A$1+A$2+$A3', 60); T('SUM(A1:A5)', 150); T('SUM(A:A)', 150); T('SUM(1:1)', 10 + 3 + 90 + 46095); T('SUM($A$1:B2)', 34);
    T('Other!A1*2', 14); T("SUM('My sheet'!A1:B2)", 11); T("'My sheet'!B2+Other!$A$1", 12); T('SUM(Other!A:A)', 7);
    T('1.5e3', 1500); T('  1 +  2 ', 3); T('"say ""hi"""', 'say "hi"'); T('A5&""', '50'); T('C5&"x"', 'x'); T('C5+1', 1);
  });

  await group('formulas: error values', () => {
    T('1/0', '#DIV/0!'); T('"x"+1', '#VALUE!'); T('NOSUCH(1)', '#NAME?'); T('abc', '#NAME?'); T('Nope!A1', '#REF!'); T('#REF!+1', '#REF!'); T('SQRT(-1)', '#NUM!'); T('VLOOKUP("Zed",F1:H4,2,FALSE)', '#N/A');
    T('A1+NA()', '#N/A'); T('SUM(A1:A5,1/0)', '#DIV/0!'); T('IFERROR(1/0,"oops")', 'oops'); T('ISERROR(1/0)', true); T('IF(TRUE,1,1/0)', 1); T('LOG(0)', '#NUM!'); T('MOD(5,0)', '#DIV/0!'); T('AVERAGE(C1:C3)', '#DIV/0!');
    for (const code of ['#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#N/A', '#NUM!', '#LOOP!']) ok('friendly words for ' + code, typeof K.ERRTEXT[code] === 'string' && K.ERRTEXT[code].length > 20, K.ERRTEXT[code]);
    for (const [f, msg] of [['SUM(1,2', /bracket|closing|early/i], ['1+', /early|missing|after/i], ['SUM(1))', /bracket/i], ['"abc', /quote/i]]) { let m = ''; try { K.parse(f); } catch (e) { m = e.message; } ok('says what is wrong with =' + f, msg.test(m), m); }
  });

  await group('formulas: maths and statistics', () => {
    T('SUM(A1:A5,B1:B5,2)', 166); T('AVERAGE(A1:A5)', 30); T('MIN(B1:B5)', 1); T('MAX(B1:B5)', 5); T('COUNT(D1:D5)', 1); T('COUNTA(D1:D5)', 4); T('COUNTBLANK(C1:D5)', 2); T('PRODUCT(B1:B5)', 60);
    T('MEDIAN(B1:B5)', 3); T('MEDIAN(1,2,3,4)', 2.5); T('MODE(B1:B5)', 1); T('STDEV(A1:A5)', Math.sqrt(250)); T('VAR(A1:A5)', 250); T('STDEVP(A1:A5)', Math.sqrt(200)); T('VARP(A1:A5)', 200);
    T('LARGE(A1:A5,2)', 40); T('SMALL(A1:A5,2)', 20); T('RANK(30,A1:A5)', 3); T('RANK(10,A1:A5,1)', 1); T('SUMSQ(B1:B5)', 52);
    T('ROUND(2.345,2)', 2.35); T('ROUND(1.005,2)', 1.01); T('ROUND(2.5,0)', 3); T('ROUND(-2.5,0)', -3); T('ROUND(1234.567,-2)', 1200); T('ROUNDUP(2.341,2)', 2.35); T('ROUNDDOWN(2.349,2)', 2.34);
    T('INT(-2.5)', -3); T('TRUNC(-2.5)', -2); T('TRUNC(3.789,2)', 3.78); T('ABS(-4)', 4); T('SQRT(16)', 4); T('POWER(2,10)', 1024); T('MOD(10,3)', 1); T('MOD(-1,3)', 2); T('CEILING(2.1,0.5)', 2.5); T('FLOOR(2.9,0.5)', 2.5);
    T('EXP(0)', 1); T('LN(1)', 0); T('LOG(100)', 2); T('LOG(8,2)', 3); T('LOG10(1000)', 3); T('PI()', Math.PI); T('SIN(0)', 0); T('COS(0)', 1); T('TAN(0)', 0); T('SIGN(-3)', -1); T('FACT(5)', 120); T('QUOTIENT(7,2)', 3); T('MROUND(7,5)', 5);
    T('DEGREES(PI())', 180); T('RADIANS(180)', Math.PI); T('ASIN(1)', Math.PI / 2); T('ACOS(1)', 0); T('ATAN(1)', Math.PI / 4); T('ISEVEN(4)', true); T('ISODD(4)', false);
    T('RAND()', (v) => typeof v === 'number' && v >= 0 && v < 1); T('RANDBETWEEN(3,5)', (v) => v === 3 || v === 4 || v === 5);
    T('0.1+0.2=0.3', true); T('1-0.9', 0.1);
  });

  await group('formulas: logic and conditions', () => {
    T('IF(A1>5,"big","small")', 'big'); T('IF(A1>50,"big")', false); T('IFS(A1>50,"x",A1>5,"y")', 'y'); T('IFS(FALSE,1)', '#N/A'); T('AND(TRUE,A1=10)', true); T('OR(FALSE,A1=11)', false); T('NOT(TRUE)', false); T('XOR(TRUE,TRUE)', false);
    T('IFNA(VLOOKUP("Zed",F1:H4,2,FALSE),"none")', 'none'); T('SWITCH(2,1,"one",2,"two","other")', 'two'); T('SWITCH(9,1,"one","other")', 'other'); T('SWITCH(9,1,"one")', '#N/A'); T('CHOOSE(2,"a","b","c")', 'b'); T('TRUE()', true); T('FALSE()', false); T('ISNA(NA())', true);
    T('SUMIF(A1:A5,">25")', 120); T('SUMIF(C1:C4,"apple",A1:A4)', 50); T('COUNTIF(C1:C5,"apple")', 2); T('COUNTIF(A1:A5,">=30")', 3); T('COUNTIF(C1:C5,"*an*")', 1); T('COUNTIF(A1:A5,20)', 1); T('COUNTIF(C1:C4,"<>apple")', 2);
    T('AVERAGEIF(A1:A5,"<30")', 15); T('SUMIFS(A1:A5,B1:B5,1,A1:A5,">20")', 40); T('COUNTIFS(B1:B5,1,A1:A5,">20")', 1); T('AVERAGEIFS(A1:A5,B1:B5,">=3")', 30); T('MAXIFS(A1:A5,B1:B5,1)', 40); T('MINIFS(A1:A5,B1:B5,1)', 20); T('SUMPRODUCT(A1:A5,B1:B5)', 460);
    // ranges of different sizes: an error, not an answer with rows quietly left out (as other spreadsheet programs do)
    T('SUMIFS(A1:A5,B1:B4,1)', '#VALUE!'); T('SUMIFS(A1:A4,B1:B5,1)', '#VALUE!'); T('SUMIFS(A1:A5,B1:B5,1,A1:A4,">20")', '#VALUE!'); T('SUMIFS(A1:A5,A1:B5,">0")', '#VALUE!');
    T('COUNTIFS(B1:B5,1,A1:A4,">20")', '#VALUE!'); T('AVERAGEIFS(A1:A4,B1:B5,">=3")', '#VALUE!'); T('MAXIFS(A1:A5,B1:B3,1)', '#VALUE!'); T('MINIFS(A2:A5,B1:B5,1)', '#VALUE!');
    T('SUMPRODUCT(A1:A5,B1:B4)', '#VALUE!'); T('SUMPRODUCT(A1:A5,A1:B5)', '#VALUE!');
    // the same size anywhere on the sheet is fine; whole columns too; one-rule functions keep their sum range's own start
    T('SUMIFS(A2:A5,B1:B4,1)', 80); T('COUNTIFS(A:A,">20",B:B,1)', 1); T('SUMIFS(A:A,B:B,1)', 60); T('SUMIF(B1:B5,1,A1:A2)', 60); T('SUMPRODUCT(A1:A5,2)', 300); T('SUMPRODUCT(A1:B5)', 164);
    T('ISBLANK(C5)', true); T('ISBLANK(A1)', false); T('ISNUMBER(A1)', true); T('ISNUMBER(C1)', false); T('ISTEXT(C1)', true); T('ISLOGICAL(D1)', true);
  });

  await group('formulas: looking things up', () => {
    T('VLOOKUP("Ben",F1:H4,2,FALSE)', 72.5); T('VLOOKUP("ben",F1:H4,3,FALSE)', 'C'); T('VLOOKUP(35,A1:B5,2)', 4); T('VLOOKUP(5,A1:B5,2)', '#N/A'); T('HLOOKUP("Q2",L1:N2,2,FALSE)', 200);
    T('XLOOKUP("Cy",F1:F4,H1:H4)', 'D'); T('XLOOKUP("Zed",F1:F4,H1:H4,"none")', 'none'); T('XLOOKUP("Zed",F1:F4,H1:H4)', '#N/A'); T('INDEX(F1:H4,2,3)', 'C'); T('INDEX(A1:A5,4)', 40); T('INDEX(A1:B5,9,1)', '#REF!');
    T('MATCH("Cy",F1:F4,0)', 3); T('MATCH(35,A1:A5)', 3); T('MATCH("Zed",F1:F4,0)', '#N/A'); T('INDEX(G1:G4,MATCH("Dee",F1:F4,0))', 88); T('ROW(B7)', 7); T('COLUMN(C1)', 3); T('ROWS(A1:B5)', 5); T('COLUMNS(A1:B5)', 2);
  });

  await group('formulas: text', () => {
    T('CONCAT("a","b",1)', 'ab1'); T('CONCATENATE("x","y")', 'xy'); T('TEXTJOIN(", ",TRUE,C1:C5)', 'apple, Banana, cherry, apple'); T('LEFT("hello",2)', 'he'); T('LEFT("hello")', 'h'); T('RIGHT("hello",3)', 'llo'); T('MID("hello",2,3)', 'ell'); T('LEN("hello")', 5);
    T('UPPER("abc")', 'ABC'); T('LOWER("AbC")', 'abc'); T('PROPER("hello wORLD")', 'Hello World'); T('TRIM("  a   b  ")', 'a b'); T('SUBSTITUTE("a-b-c","-","+")', 'a+b+c'); T('SUBSTITUTE("a-b-c","-","+",2)', 'a-b+c'); T('REPLACE("abcdef",2,3,"XY")', 'aXYef');
    T('FIND("c","abcabc")', 3); T('FIND("C","abc")', '#VALUE!'); T('SEARCH("C","abc")', 3); T('REPT("ab",3)', 'ababab'); T('TEXT(1234.5,"#,##0.00")', '1,234.50'); T('TEXT(0.25,"0%")', '25%'); T('TEXT(J1,"mmmm d, yyyy")', 'March 14, 2026');
    T('VALUE("12.5")', 12.5); T('VALUE("abc")', '#VALUE!'); T('EXACT("a","A")', false); T('EXACT("a","a")', true); T('CHAR(65)', 'A'); T('CODE("A")', 65); T('LEN(A1)', 2); T('UPPER(C2)&"!"', 'BANANA!');
  });

  await group('formulas: dates, times and money', () => {
    T('DATE(2026,3,14)', 46095); T('J1', 46095); T('J2', 46381); T('YEAR(J1)', 2026); T('MONTH(J1)', 3); T('DAY(J1)', 14); T('WEEKDAY(J1)', 7); T('WEEKDAY(J1,2)', 6); T('DATE(2026,14,1)', 46054 + 365); T('DATE(2026,3,0)', 46081);
    T('HOUR(0.75)', 18); T('MINUTE(TIME(12,15,0))', 15); T('SECOND(TIME(1,2,3))', 3); T('TIME(12,0,0)', 0.5); T('DATEDIF(DATE(2020,1,15),J1,"Y")', 6); T('DATEDIF(DATE(2020,1,15),J1,"M")', 73); T('DATEDIF(DATE(2020,1,15),J1,"D")', 2250);
    T('EDATE(DATE(2026,1,31),1)', 46081); T('EOMONTH(J1,0)', 46112); T('EOMONTH(J1,1)', 46142); T('DAYS(J2,J1)', 286); T('J2-J1', 286); T('NETWORKDAYS(DATE(2026,3,9),DATE(2026,3,20))', 10); T('WORKDAY(DATE(2026,3,13),1)', 46097);
    T('WEEKDAY(J1,11)', 6); T('WEEKDAY(J1,13)', 4); T('WEEKDAY(J1,16)', 1); T('WEEKDAY(J1,17)', 7); T('WEEKDAY(J1,4)', '#NUM!');
    T('WEEKNUM(DATE(2025,1,5))', 2); T('WEEKNUM(DATE(2025,1,5),2)', 1); T('WEEKNUM(DATE(2025,1,6),11)', 2); T('WEEKNUM(DATE(2025,1,3),15)', 2); T('WEEKNUM(DATE(2025,1,1),3)', '#NUM!');
    T('WEEKNUM(DATE(2024,12,30),21)', 1); T('WEEKNUM(DATE(2021,1,3),21)', 53); T('WEEKNUM(DATE(2027,1,1),21)', 53); T('WEEKNUM(DATE(2025,6,15),21)', 24);
    T('WEEKNUM(DATE(2026,1,1))', 1); T('DATEVALUE("3/14/2026")', 46095); T('TODAY()', (v) => v === Math.floor(K.nowSerial())); T('NOW()>=TODAY()', true); T('YEAR(TODAY())>=2026', true); T('DATE(1900,3,1)', 61); T('DATE(2024,2,29)', 45351);
    T('PMT(0.05/12,60,10000)', -188.7123364, 1e-7); T('FV(0.06/12,120,-100)', 16387.93468, 1e-7); T('PV(0.05,10,-1000)', 7721.734929, 1e-7); T('NPV(0.1,100,200,300)', 100 / 1.1 + 200 / 1.21 + 300 / 1.331); T('PMT(0,10,1000)', -100);
  });

  await group('formulas: every function is covered and described', () => {
    const all = Object.keys(K.FN), missed = all.filter((n) => !used.has(n));
    eq('functions with no test', missed, []);
    ok('at least the asked-for functions exist', 'SUM AVERAGE MIN MAX COUNT COUNTA COUNTBLANK PRODUCT MEDIAN MODE STDEV VAR LARGE SMALL RANK IF IFS AND OR NOT IFERROR IFNA SWITCH CHOOSE ROUND ROUNDUP ROUNDDOWN INT TRUNC ABS SQRT POWER MOD CEILING FLOOR EXP LN LOG LOG10 PI RAND RANDBETWEEN SIN COS TAN SUMIF COUNTIF AVERAGEIF SUMIFS COUNTIFS AVERAGEIFS SUMPRODUCT VLOOKUP HLOOKUP XLOOKUP INDEX MATCH CONCAT CONCATENATE TEXTJOIN LEFT RIGHT MID LEN UPPER LOWER PROPER TRIM SUBSTITUTE REPLACE FIND SEARCH REPT TEXT VALUE EXACT TODAY NOW DATE YEAR MONTH DAY HOUR MINUTE WEEKDAY DATEDIF EDATE EOMONTH DAYS NETWORKDAYS ISBLANK ISNUMBER ISTEXT ISERROR PMT FV PV NPV'.split(' ').every((n) => K.FN[n] && typeof K.FN[n].f === 'function'));
    for (const n of all) {
      const d = K.DOCS[n];
      if (!d || !d.d || !d.s || !d.e || !K.GROUPS.includes(d.g)) { bad('no description for ' + n); continue; }
      let good = true; try { const ast = K.parse(d.e.replace(/^=/, '')); good = K.toText(ast).length > 0; } catch (e) { good = false; }
      ok('example for ' + n + ' is a real formula', good, d.e);
    }
    const steps = K.explain(K.parse('IF(SUM(A1:A5)>100,"big","small")'), B.ctx(book, sh, 300, 0), K.describe);
    ok('explain gives the steps', steps.length >= 4 && steps[0].value === '“big”' && steps.some((s) => /Adds/.test(s.what || '')) && steps.some((s) => /larger than/.test(s.what || '')), steps);
  });

  await group('recalculation and circles', () => {
    const b = mkBook(), s = b.sheets[0];
    fill(b, s, 'A1', [[1], [2], ['=A1+A2'], ['=A3*10'], ['=SUM(A1:A4)']]);
    eq('first pass', [val(b, s, 'A3'), val(b, s, 'A4'), val(b, s, 'A5')], [3, 30, 36]);
    set(b, s, 'A1', 5); eq('a change runs through', [val(b, s, 'A3'), val(b, s, 'A4'), val(b, s, 'A5')], [7, 70, 84]);
    set(b, s, 'C1', '=C2'); set(b, s, 'C2', '=C1'); eq('two cells that use each other', [val(b, s, 'C1'), val(b, s, 'C2')], ['#LOOP!', '#LOOP!']);
    set(b, s, 'C2', 4); eq('mended circle recovers', [val(b, s, 'C1'), val(b, s, 'C2')], [4, 4]);
    set(b, s, 'D1', '=D1+1'); eq('a cell that uses itself', val(b, s, 'D1'), '#LOOP!'); set(b, s, 'D2', '=SUM(D1:D3)'); eq('a range that holds its own cell', val(b, s, 'D2'), '#LOOP!');
    set(b, s, 'E1', '=IF(TRUE,1,E1)'); ok('circle only through the branch not taken', val(b, s, 'E1') === 1 || val(b, s, 'E1') === '#LOOP!');
    B.run(b, 'chain', () => { B.setValue(b, s, 0, 7, 1); for (let r = 1; r < 6000; r++) B.setFormula(b, s, r, 7, `H${r}+1`); });
    eq('a chain 6,000 cells deep', B.value(b, s, 5999, 7), 6000); set(b, s, 'H1', 11); eq('and it follows a change', B.value(b, s, 5999, 7), 6010);
    // only what depends on a change is worked out again
    let count = 0; const real = K.FN.ABS.f; K.FN.ABS.f = (...a) => { count++; return real(...a); };
    fill(b, s, 'J1', [[1, '=ABS(J1)'], [2, '=ABS(J2)'], [3, '=ABS(J3)']]); B.calc(b); count = 0; set(b, s, 'J2', -9); B.calc(b); eq('only the cell that depends on the change is redone', [count, val(b, s, 'K2')], [1, 9]); K.FN.ABS.f = real;
    set(b, s, 'M1', '=RAND()'); const r1 = val(b, s, 'M1'); B.calc(b, true); ok('RAND changes when asked to work out again', val(b, s, 'M1') !== r1);
    const o = B.addSheet(b, 'Two'); B.run(b, 'x', () => { B.setInput(b, o, 0, 0, '=Sheet1!A5*2'); }); eq('other sheet follows', B.value(b, o, 0, 0), 168); b.active = 0; set(b, s, 'A2', 3); eq('and updates', B.value(b, o, 0, 0), 192);
  });

  await group('references follow inserted and deleted rows and columns', () => {
    const b = mkBook(), s = b.sheets[0], o = B.run(b, 'o', () => B.addSheet(b, 'Two')); b.active = 0;
    fill(b, s, 'A1', [[1, 10], [2, 20], [3, 30], ['=SUM(A1:A3)', '=B1+$B$2+B$3'], ['=A1*2']]);
    B.run(b, 'x', () => { B.setInput(b, o, 0, 0, '=Sheet1!A2+SUM(Sheet1!B1:B3)'); B.setInput(b, o, 1, 0, '=SUM(Sheet1!A:A)'); });
    B.run(b, 'ins', () => B.shift(b, s, 'row', 1, 2));
    eq('insert rows: the sum grows, others move', [inp(s, 'A6'), inp(s, 'B6'), inp(s, 'A7'), val(b, s, 'A6'), val(b, s, 'B6')], ['=SUM(A1:A5)', '=B1+$B$4+B$5', '=A1*2', 6, 60]);
    eq('insert rows: the other sheet follows', [B.input(o, 0, 0), B.value(b, o, 0, 0)], ['=Sheet1!A4+SUM(Sheet1!B1:B5)', 62]);
    B.undo(b); eq('undo insert', [inp(s, 'A4'), inp(s, 'B4'), B.input(o, 0, 0)], ['=SUM(A1:A3)', '=B1+$B$2+B$3', '=Sheet1!A2+SUM(Sheet1!B1:B3)']);
    B.run(b, 'del', () => B.shift(b, s, 'row', 1, -1));
    eq('delete a row inside a range: it shrinks', [inp(s, 'A3'), val(b, s, 'A3')], ['=SUM(A1:A2)', 4]);
    eq('delete a row a formula points at: #REF!', [inp(s, 'B3'), val(b, s, 'B3'), B.input(o, 0, 0)], ['=B1+#REF!+B$2', '#REF!', '=#REF!+SUM(Sheet1!B1:B2)']);
    B.undo(b); eq('undo delete', [inp(s, 'B4'), val(b, s, 'B4')], ['=B1+$B$2+B$3', 60]);
    B.run(b, 'insc', () => B.shift(b, s, 'col', 0, 1));
    eq('insert a column', [inp(s, 'B4'), inp(s, 'C4'), B.input(o, 1, 0), val(b, s, 'C4')], ['=SUM(B1:B3)', '=C1+$C$2+C$3', '=SUM(Sheet1!B:B)', 60]);
    B.run(b, 'delc', () => B.shift(b, s, 'col', 1, -1));
    eq('delete the column the numbers were in', [inp(s, 'B4'), val(b, s, 'B5')], ['=B1+$B$2+B$3', null]);
    ok('a whole range deleted gives #REF!', /#REF!/.test(B.input(o, 1, 0)), B.input(o, 1, 0));
    B.undo(b); B.undo(b); eq('two undos', [inp(s, 'A4'), val(b, s, 'A4'), B.input(o, 1, 0)], ['=SUM(A1:A3)', 6, '=SUM(Sheet1!A:A)']);
    eq('a copied formula on its own', K.moveFormula('A1+B$2+$C3+D4:E5', 2, 1), 'B3+C$2+$C5+E6:F7');
    eq('inserted rows on their own', [K.shiftFormula('SUM(A1:A9)+B5', true, 'S', 'row', 2, 3), K.shiftFormula('S!A5+A5', false, 'S', 'row', 0, 1), K.shiftFormula('A5+B:B', true, 'S', 'col', 0, -1)], ['SUM(A1:A12)+B8', 'S!A6+A5', '#REF!+A:A']);
    eq('copying to the left edge gives #REF!', K.moveFormula('A1+1', 0, -1), '#REF!+1');
    // merged cells, list rules, colour rules, charts and the filter move with the rows
    fill(b, s, 'D1', [['h1', 'h2'], [1, 2], [3, 4]]);
    B.run(b, 'p', () => { O.merge(b, s, box('D8:E8')); B.setProp(b, s, 'cf', [{ r1: 1, c1: 3, r2: 2, c2: 4, type: 'gt', a: 2, bg: '#ff0000' }]); B.setProp(b, s, 'valid', [{ r1: 1, c1: 3, r2: 2, c2: 3, list: ['a'] }]); B.setProp(b, s, 'charts', [{ id: 'c', type: 'column', range: { r1: 0, c1: 3, r2: 2, c2: 4 }, x: 0, y: 0, w: 300, h: 200 }]); });
    B.run(b, 'ins2', () => B.shift(b, s, 'row', 0, 3));
    eq('they move down with the rows', [s.merges[0], s.cf[0].r1, s.valid[0].r2, s.charts[0].range.r1], [{ r1: 10, c1: 3, r2: 10, c2: 4 }, 4, 5, 3]);
    B.run(b, 'ren', () => B.renameSheet(b, s, 'Year 2026')); eq('rename follows into formulas', B.input(o, 1, 0), "=SUM('Year 2026'!A:A)");
    eq('renameFormula on its own', K.renameFormula("Sheet1!A1+'Sheet1'!B2+Sheet10!A1", 'Sheet1', "Bob's"), "'Bob''s'!A1+'Bob''s'!B2+Sheet10!A1");
    eq('a name that is taken is refused', B.run(b, 'ren2', () => B.renameSheet(b, s, 'two')), false);
  });

  await group('fill handle: copies and series', () => {
    const b = mkBook(), s = b.sheets[0];
    const down = (seed, n) => { B.run(b, 'clear', () => B.clear(b, s, box('A1:A40'), 'all')); fill(b, s, 'A1', seed.map((v) => [v])); B.run(b, 'fill', () => O.fill(b, s, { r1: 0, c1: 0, r2: seed.length - 1, c2: 0 }, { r1: 0, c1: 0, r2: seed.length + n - 1, c2: 0 })); const out = []; for (let r = seed.length; r < seed.length + n; r++) out.push(B.text(b, s, r, 0)); return out; };
    eq('1, 2 goes on', down([1, 2], 3), ['3', '4', '5']); eq('one number copies', down([7], 2), ['7', '7']); eq('10, 20', down([10, 20], 2), ['30', '40']); eq('5, 3 counts down', down([5, 3], 3), ['1', '-1', '-3']);
    eq('Mon, Tue', down(['Mon', 'Tue'], 6), ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon']); eq('Monday alone', down(['Monday'], 2), ['Tuesday', 'Wednesday']); eq('Jan, Feb', down(['Jan', 'Feb'], 2), ['Mar', 'Apr']); eq('November', down(['November'], 3), ['December', 'January', 'February']);
    eq('dates by the day', down(['3/30/2026'], 3), ['3/31/2026', '4/1/2026', '4/2/2026']); eq('dates by the week', down(['3/2/2026', '3/9/2026'], 2), ['3/16/2026', '3/23/2026']);
    eq('text with a number', down(['Week 1'], 3), ['Week 2', 'Week 3', 'Week 4']); eq('plain text copies', down(['yes', 'no'], 3), ['yes', 'no', 'yes']); eq('quarters come round again', down(['Q1', 'Q2'], 3), ['Q3', 'Q4', 'Q1']);
    B.run(b, 'c', () => B.clear(b, s, box('A1:F40'), 'all')); fill(b, s, 'A1', [[1, 2, '=A1+B1'], [3, 4], [5, 6]]);
    B.run(b, 'f', () => O.fill(b, s, box('C1:C1'), box('C1:C3'))); eq('formulas keep their relative cells', [inp(s, 'C2'), inp(s, 'C3'), val(b, s, 'C3')], ['=A2+B2', '=A3+B3', 11]);
    fill(b, s, 'A5', [['=$A$1+A1']]); B.run(b, 'f', () => O.fill(b, s, box('A5:A5'), box('A5:C5'))); eq('fill right, with a fixed cell', [inp(s, 'B5'), inp(s, 'C5')], ['=$A$1+B1', '=$A$1+C1']);
    B.run(b, 's', () => B.setStyle(b, s, 0, 2, { b: true, nf: '0.00' })); B.run(b, 'f', () => O.fill(b, s, box('C1:C1'), box('C1:C3'))); eq('the look is copied too', [B.get(s, 2, 2).s.b, txt(b, s, 'C3')], [true, '11.00']);
    fill(b, s, 'E10', [[4], [5]]); B.run(b, 'f', () => O.fill(b, s, box('E10:E11'), box('E7:E11'))); eq('filling upwards counts back', [txt(b, s, 'E9'), txt(b, s, 'E7')], ['3', '1']);
    eq('quick total under a column', O.quickTotal(b, s, box('A4:A4')), [{ r: 3, c: 0, f: 'SUM(A1:A3)' }]);
  });

  await group('sorting', () => {
    const b = mkBook(), s = b.sheets[0];
    fill(b, s, 'A1', [['Name', 'Team', 'Score'], ['cy', 'Red', 7], ['Ann', 'Blue', 12], ['bo', 'Red', 9], ['Dee', 'Blue', 12], ['Eve', 'Red']]);
    const col = (c, r1 = 1, r2 = 5) => { const out = []; for (let r = r1; r <= r2; r++) out.push(B.text(b, s, r, c)); return out; };
    ok('headings are noticed', O.hasHeader(b, s, box('A1:C6')) === true); ok('and their absence', O.hasHeader(b, s, box('A2:C6')) === false);
    B.run(b, 's', () => O.sort(b, s, box('A1:C6'), [{ c: 0 }], true)); eq('A to Z, capitals do not matter, heading stays', [txt(b, s, 'A1'), ...col(0)], ['Name', 'Ann', 'bo', 'cy', 'Dee', 'Eve']);
    B.run(b, 's', () => O.sort(b, s, box('A1:C6'), [{ c: 2, desc: true }], true)); eq('largest first, empty last', col(2), ['12', '12', '9', '7', '']); eq('whole rows moved', col(0)[4], 'Eve');
    B.run(b, 's', () => O.sort(b, s, box('A1:C6'), [{ c: 1 }, { c: 2, desc: true }, { c: 0, desc: true }], true)); eq('three keys', col(0), ['Dee', 'Ann', 'bo', 'cy', 'Eve']);
    B.undo(b); eq('undo sort', col(0)[4], 'Eve');
    fill(b, s, 'E1', [[3], ['b'], [1], ['a'], ['TRUE'], [2]]); B.run(b, 's', () => O.sort(b, s, box('E1:E6'), [{ c: 4 }], false)); eq('numbers, then words, then TRUE/FALSE', col(4, 0, 5), ['1', '2', '3', 'a', 'b', 'TRUE']);
    fill(b, s, 'G1', [[2, '=G1*10'], [1, '=G2*10']]); B.run(b, 's', () => O.sort(b, s, box('G1:H2'), [{ c: 6 }], false)); eq('formulas travel with their row', [val(b, s, 'G1'), inp(s, 'H1'), val(b, s, 'H1'), val(b, s, 'H2')], [1, '=G1*10', 10, 20]);
    B.run(b, 'm', () => O.merge(b, s, box('A8:B9'))); ok('joined cells stop a sort with a clear sentence', typeof B.run(b, 's', () => O.sort(b, s, box('A1:C9'), [{ c: 0 }], true)) === 'string');
    eq('compare', [O.compare(1, 2) < 0, O.compare('b', 'A') > 0, O.compare(5, 'a') < 0, O.compare(null, 1) > 0, O.compare('item 10', 'item 9') > 0], [true, true, true, true, true]);
  });

  await group('filter, repeats, split, find and replace', () => {
    const b = mkBook(), s = b.sheets[0];
    fill(b, s, 'A1', [['Name', 'Team', 'Score'], ['Cy', 'Red', 7], ['Ann', 'Blue', 12], ['Bo', 'Red', 9], ['Dee', 'Blue', 12], ['Ann', 'Blue', 12], ['Fay', '', 3]]);
    const hidden = () => Object.keys(s.filtR).map(Number).sort((x, y) => x - y);
    B.run(b, 'f', () => O.setFilter(b, s, box('A1:C7'))); eq('values to pick from', O.filterValues(b, s, 1).map((v) => v.text + ':' + v.n), ['Blue:3', 'Red:2', ':1']);
    B.run(b, 'f', () => O.filterCol(b, s, 1, { vals: ['Red'] })); eq('pick values', hidden(), [2, 4, 5, 6]);
    B.run(b, 'f', () => O.filterCol(b, s, 2, { op: 'gt', a: 8 })); eq('and a number condition on another column', hidden(), [1, 2, 4, 5, 6]);
    B.run(b, 'f', () => { O.filterCol(b, s, 1, null); O.filterCol(b, s, 2, null); }); eq('cleared', hidden(), []);
    B.run(b, 'f', () => O.filterCol(b, s, 0, { op: 'contains', a: 'a' })); eq('text contains', hidden(), [1, 3, 4]);
    B.run(b, 'f', () => O.filterCol(b, s, 0, null)); B.run(b, 'f', () => O.filterCol(b, s, 2, { op: 'between', a: 7, b: 9 })); eq('between', hidden(), [2, 4, 5, 6]);
    for (const [crit, v, want] of [[{ op: 'eq', a: 12 }, 12, true], [{ op: 'ne', a: 12 }, 12, false], [{ op: 'lt', a: 5 }, 3, true], [{ op: 'ge', a: 5 }, 5, true], [{ op: 'le', a: 5 }, 6, false], [{ op: 'begins', a: 'an' }, 'Ann', true], [{ op: 'ends', a: 'x' }, 'Ann', false], [{ op: 'blank' }, null, true], [{ op: 'notblank' }, null, false]]) eq('test ' + JSON.stringify(crit), !!O.filterTest(crit, v, v == null ? '' : String(v)), want);
    B.undo(b); B.undo(b); B.run(b, 'f', () => O.setFilter(b, s, null)); eq('filter off shows everything', hidden(), []);
    eq('remove repeats', B.run(b, 'd', () => O.dedupe(b, s, box('A1:C7'), [0, 1, 2], true)), 1); eq('later rows move up', [txt(b, s, 'A6'), txt(b, s, 'A7')], ['Fay', '']);
    eq('repeats by one column only', B.run(b, 'd', () => O.dedupe(b, s, box('A1:C6'), [1], true)), 2);
    fill(b, s, 'E1', [['a, b,c'], ['"x, y",z'], ['one']]); eq('text to columns', B.run(b, 'sp', () => O.split(b, s, box('E1:E3'), ',')), 2); eq('pieces', [txt(b, s, 'E1'), txt(b, s, 'F1'), txt(b, s, 'G1'), txt(b, s, 'E2'), txt(b, s, 'F2'), txt(b, s, 'E3')], ['a', 'b', 'c', 'x, y', 'z', 'one']);
    fill(b, s, 'J1', [['Cat', 'cat food', '=LEN("cat")'], ['concat', 'CAT']]);
    eq('find', O.findAll(b, s, { text: 'cat' }, box('J1:L2')).length, 4); eq('match capitals', O.findAll(b, s, { text: 'cat', matchCase: true }, box('J1:L2')).length, 2); eq('whole cell', O.findAll(b, s, { text: 'cat', whole: true }, box('J1:L2')).length, 2); eq('inside formulas', O.findAll(b, s, { text: 'cat', formulas: true }, box('J1:L2')).length, 5);
    eq('replace', B.run(b, 'r', () => O.replaceIn(b, s, { text: 'cat' }, 'dog', O.findAll(b, s, { text: 'cat' }, box('J1:L2')))), 4); eq('replaced', [txt(b, s, 'J1'), txt(b, s, 'K1'), txt(b, s, 'J2'), inp(s, 'L1')], ['dog', 'dog food', 'condog', '=LEN("cat")']);
  });

  await group('colour rules, lists, merged cells, statistics', () => {
    const b = mkBook(), s = b.sheets[0];
    fill(b, s, 'A1', [[1, 'red apple'], [5, 'pear'], [9, 'Apple pie'], [5, 'plum']]);
    const rule = (r) => { s.cf = [Object.assign({ r1: 0, c1: 0, r2: 3, c2: 1 }, r)]; return [0, 1, 2, 3].map((i) => !!O.cfAt(b, s, i, r.col || 0, B.value(b, s, i, r.col || 0))); };
    eq('greater than', rule({ type: 'gt', a: 4, bg: '#f00' }), [false, true, true, true]); eq('less than', rule({ type: 'lt', a: 5, bg: '#f00' }), [true, false, false, false]); eq('between', rule({ type: 'between', a: 2, b: 6, bg: '#f00' }), [false, true, false, true]);
    eq('equal', rule({ type: 'eq', a: 9, bg: '#f00' }), [false, false, true, false]); eq('text contains', rule({ type: 'contains', a: 'apple', bg: '#f00', col: 1 }), [true, false, true, false]);
    s.cf = [{ r1: 0, c1: 0, r2: 3, c2: 0, type: 'top', a: 1, bg: '#f00' }]; eq('top 1', [0, 1, 2, 3].map((i) => !!O.cfAt(b, s, i, 0, B.value(b, s, i, 0))), [false, false, true, false]);
    s.cf = [{ r1: 0, c1: 0, r2: 3, c2: 0, type: 'dup', bg: '#f00' }]; eq('values that repeat', [0, 1, 2, 3].map((i) => !!O.cfAt(b, s, i, 0, B.value(b, s, i, 0))), [false, true, false, true]);
    s.cf = [{ r1: 0, c1: 0, r2: 3, c2: 0, type: 'scale', lo: '#ff0000', mid: '#ffff00', hi: '#00ff00' }]; const sc = [0, 1, 2].map((i) => O.cfAt(b, s, i, 0, B.value(b, s, i, 0)).bg); ok('colour scale runs low to high', sc[0] !== sc[1] && sc[1] !== sc[2] && /^(#|rgb)/.test(sc[0]), sc);
    s.cf = [{ r1: 0, c1: 0, r2: 3, c2: 0, type: 'bar', color: '#3366cc' }]; const bars = [0, 1, 2].map((i) => O.cfAt(b, s, i, 0, B.value(b, s, i, 0)).bar.t); ok('bars grow with the number', bars[0] < bars[1] && bars[1] < bars[2] && bars[2] === 1, bars);
    s.cf = [];
    s.valid = [{ r1: 0, c1: 3, r2: 9, c2: 3, list: ['Yes', 'No'] }, { r1: 0, c1: 4, r2: 9, c2: 4, src: 'B1:B4' }];
    eq('a list typed in', O.validItems(b, s, O.validAt(s, 2, 3)), ['Yes', 'No']); eq('a list taken from cells', O.validItems(b, s, O.validAt(s, 2, 4)), ['red apple', 'pear', 'Apple pie', 'plum']); eq('no list elsewhere', O.validAt(s, 2, 5), null);
    B.run(b, 'm', () => O.merge(b, s, box('A6:C7'))); eq('merge', [O.mergeAt(s, 6, 2), O.mergeAt(s, 7, 2)], [{ r1: 5, c1: 0, r2: 6, c2: 2 }, null]); eq('a box grows to whole merged cells', O.growToMerges(s, box('B7:B7')), { r1: 5, c1: 0, r2: 6, c2: 2 });
    ok('unmerge', B.run(b, 'u', () => O.unmerge(b, s, box('A6:A6'))) && s.merges.length === 0);
    const st = O.stats(b, s, [box('A1:B4')]); eq('sum, average, count, min, max', [st.sum, st.avg, st.count, st.n, st.min, st.max], [20, 5, 8, 4, 1, 9]);
    eq('edge of the data', [O.edge(s, 0, 0, 1, 0), O.edge(s, 3, 0, 1, 0).r, O.edge(s, 0, 0, 0, 1)], [{ r: 3, c: 0 }, K.MAXR - 1, { r: 0, c: 1 }]); eq('the table around a cell', O.region(s, 1, 1), { r1: 0, c1: 0, r2: 3, c2: 1 });
    B.run(b, 'n', () => B.setNote(b, s, 0, 0, 'hello')); eq('note', B.get(s, 0, 0).n, 'hello'); B.run(b, 'c', () => B.clear(b, s, box('A1:A1'), 'notes')); ok('note cleared, value kept', !B.get(s, 0, 0).n && val(b, s, 'A1') === 1);
  });

  await group('undo and redo', () => {
    const b = mkBook(), s = b.sheets[0];
    set(b, s, 'A1', 1); set(b, s, 'A2', '=A1+1'); B.run(b, 'st', () => B.setStyle(b, s, 0, 0, { b: true, bg: '#ffee00' })); B.run(b, 'w', () => B.setProp(b, s, 'colW', { 0: 140 })); B.run(b, 'fr', () => B.setProp(b, s, 'freeze', { r: 1, c: 0 }));
    const snap = () => JSON.stringify(B.toJSON(b).sheets);
    const after = snap(); for (let i = 0; i < 5; i++) B.undo(b); eq('five undos empty the sheet', [s.cells.size, s.colW, s.freeze], [0, {}, { r: 0, c: 0 }]); for (let i = 0; i < 5; i++) B.redo(b); eq('five redos bring everything back', snap(), after);
    eq('nothing more to redo', B.redo(b), null); B.undo(b); set(b, s, 'B1', 5); eq('a new change forgets the redo list', b.redo.length, 0);
    for (let i = 0; i < 260; i++) set(b, s, 'C1', i); ok('undo memory is bounded', b.undo.length <= 200, b.undo.length);
    const n = b.undo.length; B.run(b, 'nothing', () => {}); eq('an empty step is not recorded', b.undo.length, n);
    const o = B.run(b, 'add', () => B.addSheet(b, 'Two')); eq('sheet added', b.sheets.length, 2); B.undo(b); eq('undo sheet', b.sheets.length, 1); B.redo(b); eq('redo sheet', b.sheets[1].name, 'Two');
    B.run(b, 'rm', () => B.removeSheet(b, b.sheets[1])); eq('last sheet cannot go', B.run(b, 'rm', () => B.removeSheet(b, b.sheets[0])), false);
    B.run(b, 'cp', () => B.copySheet(b, s)); ok('copy of a sheet', b.sheets.length === 2 && b.sheets[1].name !== s.name && B.input(b.sheets[1], 1, 0) === '=A1+1');
    B.run(b, 'mv', () => B.moveSheet(b, b.sheets[1], 0)); eq('moved', b.sheets[1], s);
  });

  await group('typing: what is a number, a date, text', () => {
    const P = (t) => K.parseInput(t);
    eq('number', P('1234.5').v, 1234.5); eq('thousands', [P('1,234,567').v, K.formatKind(P('1,234,567').nf)], [1234567, 'number']); eq('negative', P('-7').v, -7); eq('brackets are negative', P('(12)').v, -12);
    eq('money', [P('$1,250.50').v, K.formatKind(P('$1,250.50').nf)], [1250.5, 'currency']); eq('percent', [P('12.5%').v, K.formatKind(P('12.5%').nf)], [0.125, 'percent']);
    eq('date m/d/y', [P('3/14/2026').v, K.formatKind(P('3/14/2026').nf)], [46095, 'date']); eq('date y-m-d', P('2026-03-14').v, 46095); eq('date in words', P('March 14, 2026').v, 46095); eq('14 Mar 2026', P('14 Mar 2026').v, 46095); eq('two-digit year', P('3/14/26').v, 46095);
    eq('time', [P('6:00 PM').v, K.formatKind(P('6:00 PM').nf)], [0.75, 'time']); eq('24 hour time', P('18:30').v, 18.5 / 24); eq('TRUE', P('true').v, true); eq('FALSE', P('FALSE').v, false);
    eq('text', P('hello').v, 'hello'); eq('an apostrophe keeps it as text', P("'007").v, '007'); eq('not a date', typeof P('1.5.24').v, 'string'); eq('a part number stays text', P('12-AB').v, '12-AB'); eq('a phone number stays text', typeof P('555-0100').v, 'string');
    eq('leading zeros are kept as typed when text', P('007').v, 7); eq('empty', P('').v, null); eq('exponent', P('1e3').v, 1000); eq('fraction of a day is not made from a ratio', typeof P('1:2:3:4').v, 'string');
    const b = mkBook(), s = b.sheets[0];
    eq('a broken formula is refused with a sentence', typeof set(b, s, 'A1', '=SUM(1,'), 'string'); eq('and nothing is kept', B.get(s, 0, 0), undefined);
    eq('a good one gives nothing back', set(b, s, 'A1', '=sum(1,2)'), null); eq('names are put in capitals', inp(s, 'A1'), '=SUM(1,2)');
    set(b, s, 'A2', '3/14/2026'); eq('what the edit box shows for a date', inp(s, 'A2'), '3/14/2026'); set(b, s, 'A3', '50%'); eq('and for a percent', inp(s, 'A3'), '50%'); set(b, s, 'A4', "'=not a formula"); eq('text that starts with =', [val(b, s, 'A4'), inp(s, 'A4')], ['=not a formula', "'=not a formula"]);
    B.run(b, 'tx', () => B.setStyle(b, s, 5, 0, { nf: '@' })); set(b, s, 'A6', '0042'); eq('a plain-text cell keeps what is typed', val(b, s, 'A6'), '0042');
  });

  await group('number formats', () => {
    const f = (v, nf) => K.format(v, nf);
    eq('general', [f(1234.5), f(0.1 + 0.2), f(1e21), f(-0), f(true), f('x'), f(null), f(123456789012), f(0.000001234)], ['1234.5', '0.3', '1E+21', '0', 'TRUE', 'x', '', '123456789012', '0.000001234']);
    eq('0.00', [f(2, '0.00'), f(2.345, '0.00'), f(-2.5, '0.00'), f(1.005, '0.00')], ['2.00', '2.35', '-2.50', '1.01']); eq('#,##0', [f(1234567.8, '#,##0'), f(999, '#,##0'), f(-1234, '#,##0'), f(1234.567, '#,##0.00')], ['1,234,568', '999', '-1,234', '1,234.57']);
    eq('currency', [f(1234.5, '$#,##0.00'), f(-5, '$#,##0.00'), f(0, '$#,##0.00')], ['$1,234.50', '-$5.00', '$0.00']); eq('percent', [f(0.256, '0%'), f(0.256, '0.0%'), f(1, '0%')], ['26%', '25.6%', '100%']);
    eq('dates', [f(46095, 'm/d/yyyy'), f(46095, 'mmmm d, yyyy'), f(46095, 'yyyy-mm-dd'), f(46095, 'ddd, mmm d'), f(46095, 'dddd'), f(46095, 'd-mmm-yy'), f(46095, 'mm/dd/yy')], ['3/14/2026', 'March 14, 2026', '2026-03-14', 'Sat, Mar 14', 'Saturday', '14-Mar-26', '03/14/26']);
    eq('times', [f(0.75, 'h:mm AM/PM'), f(0.5, 'h:mm'), f(0.75, 'hh:mm:ss'), f(46095.25, 'm/d/yyyy h:mm'), f(1.5, '[h]:mm')], ['6:00 PM', '12:00', '18:00:00', '3/14/2026 6:00', '36:00']);
    eq('text and sections', [f(12, '@'), f('hi', '0.00'), f(-3, '0;(0)'), f(0, '0;-0;"none"'), f(5, '0 "kg"'), f(1234, '0.0E+0')], ['12', 'hi', '(3)', 'none', '5 kg', '1.2E+3']);
    eq('fractions (# ?/?, XLSX formats 12 and 13)', [f(0.25, '# ?/?'), f(1.25, '# ?/?'), f(1, '# ?/?'), f(3.14159, '# ??/??'), f(1.5, '?/?'), f(0.6, '# ?/8'), f(0.123, '# ??/100'), f(-1.5, '# ?/?'), f(1.99, '# ?/?'), f(0.5, '0 ?/?'), f(-0.75, '# ?/?;(# ?/?)')],
      [' 1/4', '1 1/4', '1    ', '3 14/99', '3/2', ' 5/8', ' 12/100', '-1 1/2', '2    ', '0 1/2', '( 3/4)']);
    eq('more decimals leaves a fraction alone', K.nfDecimals('# ?/?', 1), '# ?/?');
    eq('colour from a format', [K.formatInfo(-3, '0;[Red]-0').color != null, K.formatInfo(3, '0;[Red]-0').color == null], [true, true]);
    eq('kind of a format', ['', '0.00', '#,##0', '$#,##0.00', '0%', 'm/d/yyyy', 'h:mm AM/PM', '@', 'mmmm yyyy', '[h]:mm'].map(K.formatKind), ['general', 'number', 'number', 'currency', 'percent', 'date', 'time', 'text', 'date', 'time']);
    eq('more and fewer decimals', [K.nfDecimals('0.00', 1), K.nfDecimals('0.00', -1), K.nfDecimals('0', -1), K.nfDecimals('$#,##0.00', 1), K.nfDecimals('0%', 1), K.nfDecimals('', 1, 2.5), K.nfDecimals('#,##0', 1)], ['0.000', '0.0', '0', '$#,##0.000', '0.0%', '0.00', '#,##0.0']);
    eq('serial numbers and dates', [K.serialOf(2026, 3, 14), K.ymdOf(46095), K.weekdayOf(46095), K.serialOf(1900, 3, 1), K.ymdOf(61), K.ymdOf(45351)], [46095, { y: 2026, m: 3, d: 14 }, 6, 61, { y: 1900, m: 3, d: 1 }, { y: 2024, m: 2, d: 29 }]);
    eq('addresses', [K.colName(0), K.colName(25), K.colName(26), K.colName(701), K.colName(702), K.colIndex('ZZ'), K.addr(0, 0), K.parseAddr('$AB$12'), K.boxText({ r1: 0, c1: 0, r2: 4, c2: 1 }), K.parseBox('B2:A1')], ['A', 'Z', 'AA', 'ZZ', 'AAA', 701, 'A1', { r: 11, c: 27 }, 'A1:B5', { r1: 0, c1: 0, r2: 1, c2: 1 }]);
    const rt = ['SUM(A1:B2)', "'My sheet'!A1+1", '-(1+2)*3', '2^-1', 'IF(A1>=2,"y","n")', 'A:A', '$1:$3', '1+2%', '"a""b"', 'SUM(A1,,B1)', 'Sheet2!$A$1:$B$2', '1<>2', '#N/A', 'TRUE', '-A1%'];
    eq('formulas read back the same', rt.map((t) => K.toText(K.parse(t))), rt);
    eq('cells a formula uses', K.refSpans("SUM(A1:B2)+C3+'X y'!D4").map((s) => [s.r1, s.c1, s.r2, s.c2, s.sh]), [[0, 0, 1, 1, null], [2, 2, 2, 2, null], [3, 3, 3, 3, 'X y']]);
  });

  await group('CSV and TSV round trip', () => {
    const rows = [['Name', 'Note', 'Amount'], ['Ann', 'said "hi", then left', '12.50'], ['Bo', 'two\nlines', '-3'], ['', ' padded ', ''], ['Zoë', 'naïve — café', '1,234']];
    const csv = IO.toCSV(rows); eq('written with quotes where needed', csv.split('\r\n')[1], 'Ann,"said ""hi"", then left",12.50'); eq('reads back equal', IO.parseCSV(csv), rows); eq('TSV reads back equal', IO.parseCSV(IO.toCSV(rows, '\t'), '\t'), rows);
    eq('line endings of every kind', IO.parseCSV('a,b\r\n1,2\r3,4\n'), [['a', 'b'], ['1', '2'], ['3', '4']]); eq('semicolons are noticed', [IO.guessDelim('a;b;c\n1;2;3'), IO.parseCSV('a;b\n"x;y";2')], [';', [['a', 'b'], ['x;y', '2']]]); eq('tabs are noticed', IO.guessDelim('a\tb\n1\t2'), '\t');
    const bytes = IO.csvBytes(csv); eq('encoding mark is written', [bytes[0], bytes[1], bytes[2]], [0xef, 0xbb, 0xbf]); eq('and taken off when read', IO.parseCSV(IO.decodeText(bytes)), rows);
    const u16 = new Uint8Array([0xff, 0xfe, ...[...'a,é\n'].flatMap((ch) => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8])]); eq('two-byte text is read', IO.decodeText(u16), 'a,é\n');
    eq('old one-byte text does not turn to boxes', IO.decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 'café');
    const b = IO.bookFromRows('T', IO.parseCSV('Item,Qty,When,Ok\nTape,3,3/14/2026,TRUE\n007,1.50,,\n')), s = b.sheets[0];
    eq('a CSV becomes typed cells', [val(b, s, 'B2'), val(b, s, 'C2'), val(b, s, 'D2'), val(b, s, 'A3'), txt(b, s, 'C2')], [3, 46095, true, '007', '3/14/2026']);
    eq('and goes out as what is shown', IO.toCSV(IO.rowsOf(b, s)), 'Item,Qty,When,Ok\r\nTape,3,3/14/2026,TRUE\r\n007,1.5\r\n');
    eq('pasted text with tabs', IO.parseTSV('a\tb\r\n1\t"x\ny"\n'), [['a', 'b'], ['1', 'x\ny']]);
    eq('pasted HTML table', IO.parseHTMLTable('<meta charset="utf-8"><table><tr><th>A &amp; B</th><td colspan="2">wide</td></tr><tr><td>1<br>2</td><td> x </td><td>&#233;&nbsp;!</td></tr></table>'), [['A & B', 'wide', ''], ['1\n2', 'x', 'é !']]);
    ok('copy as an HTML table', /<table[^>]*>.*<td[^>]*>Tape<\/td>/.test(IO.toHTML(b, s, box('A1:D3'))));
  });

  await group('XLSX round trip', async () => {
    const b = B.newBook('Round trip'), s = b.sheets[0];
    B.run(b, 'build', () => {
      B.renameSheet(b, s, 'Marks & more');
      [['Name', 'Score', 'When', 'Note'], ['Ann <A>', 90, '3/14/2026', 'said "hi"'], ['Ben & Co', 72.5, '12/25/2026', 'two\nlines'], ['Total', '=SUM(B2:B3)', '=MAX(C2:C3)', '=XLOOKUP("Ann <A>",A2:A3,B2:B3)'], ['Share', '=B2/B4', '=TRUE', '=1/0'], ['Text', "'0042", '=B2>B3', '=IFS(B2>80,"high",TRUE,"low")']].forEach((row, r) => row.forEach((v, c) => B.setInput(b, s, r, c, v)));
      B.setStyle(b, s, 0, 0, { b: true, i: true, u: true, st: true, fs: 14, c: '#aa0000', bg: '#ffee00', al: 'c', va: 'm', wr: true, bt: '#000000', bb: '#112233', bl: '#445566', br: '#778899' });
      B.setStyle(b, s, 1, 1, { nf: '0.00' }); B.setStyle(b, s, 3, 1, { nf: '$#,##0.00', b: true }); B.setStyle(b, s, 4, 1, { nf: '0.0%' }); B.setStyle(b, s, 1, 2, { nf: 'mmmm d, yyyy', al: 'r' }); B.setStyle(b, s, 2, 0, { al: 'l', va: 't' });
      B.setProp(b, s, 'colW', { 0: 140, 3: 60 }); B.setProp(b, s, 'rowH', { 0: 36, 2: 48 }); B.setProp(b, s, 'hidR', { 11: 1 }); B.setProp(b, s, 'hidC', { 4: 1 }); B.setProp(b, s, 'freeze', { r: 1, c: 1 }); B.setProp(b, s, 'color', '#3366cc'); B.setProp(b, s, 'grid', false);
      O.merge(b, s, box('A8:C9')); B.setInput(b, s, 7, 0, 'joined'); O.setFilter(b, s, box('A1:D3')); B.setProp(b, s, 'valid', [{ r1: 1, c1: 5, r2: 9, c2: 5, list: ['Yes', 'No thanks'] }, { r1: 1, c1: 6, r2: 9, c2: 6, src: 'A2:A3' }]);
      const two = B.addSheet(b, 'Second'); B.setInput(b, two, 0, 0, "='Marks & more'!B4*2"); B.setInput(b, two, 99, 30, 'far'); B.setInput(b, two, 1, 0, '=SUM(\'Marks & more\'!B:B)');
      const three = B.addSheet(b, 'Empty one'); B.setProp(b, three, 'freeze', { r: 2, c: 0 });
    });
    b.active = 0;
    const bytes = await IO.writeXLSX(b);
    ok('bytes are a zip', bytes instanceof Uint8Array && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes.length > 1500, bytes.length);
    if (process.argv[2]) fs.writeFileSync(process.argv[2], bytes);          // node run.js <file.xlsx> keeps the written workbook to look at
    const z = await CC.I.unzip(bytes), names = z.names.slice().sort(), parts = {}; for (const n of names) parts[n] = await z.text(n);
    for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml']) ok('package has ' + n, names.includes(n), names);
    const dec = (n) => parts[n];
    ok('every part is well-formed XML', names.every((n) => { try { const t = dec(n); IO.xml(t); return /^<\?xml/.test(t); } catch (e) { return false; } }));
    ok('text is escaped', /Ann &lt;A&gt;/.test(dec('xl/sharedStrings.xml')) && /Marks &amp; more/.test(dec('xl/workbook.xml')));
    ok('newer functions carry their prefix', /_xlfn\.XLOOKUP/.test(dec('xl/worksheets/sheet1.xml')) && /_xlfn\.IFS/.test(dec('xl/worksheets/sheet1.xml')));
    const r = await IO.readXLSX(bytes, 'Round trip.xlsx'), t = r.sheets[0];
    eq('sheet names', r.sheets.map((x) => x.name), ['Marks & more', 'Second', 'Empty one']);
    let diff = null; for (let i = 0; i < b.sheets.length && !diff; i++) { const x = b.sheets[i], y = r.sheets[i]; if (x.cells.size !== y.cells.size) diff = `sheet ${i}: ${x.cells.size} cells became ${y.cells.size}`; for (const [k] of x.cells) { const rr = Math.floor(k / K.KEY), c = k - rr * K.KEY; const a = [B.value(b, x, rr, c), B.input(x, rr, c), B.text(b, x, rr, c)], z = [B.value(r, y, rr, c), B.input(y, rr, c), B.text(r, y, rr, c)]; if (JSON.stringify(a) !== JSON.stringify(z)) { diff = `${x.name}!${K.addr(rr, c)}: ${JSON.stringify(a)} became ${JSON.stringify(z)}`; break; } } }
    eq('every value, formula and shown text is equal', diff, null);
    const st = (sheet, a) => { const p = A(a), cell = B.get(sheet, p.r, p.c); return Object.assign({}, cell && cell.s); };
    eq('bold, italic, underline, strike, size, colours, alignment, wrap, borders', st(t, 'A1'), st(s, 'A1'));
    eq('number formats', [st(t, 'B2').nf, st(t, 'B4'), st(t, 'B5').nf, st(t, 'C2')], ['0.00', { b: true, nf: '$#,##0.00' }, '0.0%', { al: 'r', nf: 'mmmm d, yyyy' }]); eq('alignment alone', st(t, 'A3'), { al: 'l', va: 't' });
    eq('column widths', [t.colW[0], t.colW[3]], [140, 60]); eq('row heights', [t.rowH[0], t.rowH[2]], [36, 48]); eq('hidden rows and columns', [t.hidR, t.hidC], [{ 11: 1 }, { 4: 1 }]);
    eq('frozen panes', [t.freeze, r.sheets[1].freeze, r.sheets[2].freeze], [{ r: 1, c: 1 }, { r: 0, c: 0 }, { r: 2, c: 0 }]); eq('merged cells', t.merges, [{ r1: 7, c1: 0, r2: 8, c2: 2 }]); eq('tab colour', (t.color || '').toLowerCase(), '#3366cc'); eq('grid lines off', t.grid, false);
    eq('filter (it had grown to the rows of data under it)', t.filter && [t.filter.r1, t.filter.c1, t.filter.r2, t.filter.c2], [0, 0, 5, 3]); eq('lists', t.valid.map((v) => v.list || v.src), [['Yes', 'No thanks'], 'A2:A3']);
    eq('errors and booleans', [val(r, t, 'D5'), val(r, t, 'C5'), val(r, t, 'C6'), val(r, t, 'B6')], ['#DIV/0!', true, true, '0042']); eq('far cell', B.value(r, r.sheets[1], 99, 30), 'far'); eq('cross-sheet formula', [B.input(r.sheets[1], 0, 0), B.value(r, r.sheets[1], 0, 0)], ["='Marks & more'!B4*2", 325]);
    const again = await IO.writeXLSX(r), r2 = await IO.readXLSX(again, 'x'); eq('a second trip changes nothing', JSON.stringify(B.toJSON(r2).sheets.map((x) => [x.name, x.cells])), JSON.stringify(B.toJSON(r).sheets.map((x) => [x.name, x.cells])));
    // a file made by hand the way other programs write: shared formulas, inline strings, theme colours, parts this reader does not know
    const hand = {
      '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="0"/><sheets><sheet name="Plan" sheetId="7" r:id="rId9"/><sheet name="Broken" sheetId="8" r:id="rId10"/></sheets><definedNames><definedName name="x">Plan!$A$1</definedName></definedNames></workbook>',
      'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="x/worksheet" Target="worksheets/odd name.xml"/><Relationship Id="rId10" Type="x/worksheet" Target="worksheets/missing.xml"/><Relationship Id="rId3" Type="x/sharedStrings" Target="strings.xml"/><Relationship Id="rId4" Type="x/styles" Target="styles.xml"/></Relationships>',
      'xl/strings.xml': '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>plain</t></si><si><r><rPr><b/></rPr><t>rich </t></r><r><t xml:space="preserve">text</t></r><rPh><t>ignored</t></rPh></si></sst>',
      'xl/styles.xml': '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.000"/></numFmts><fonts><font><sz val="11"/></font><font><b/><sz val="11"/><color theme="1"/></font></fonts><fills><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/></patternFill></fill></fills><borders><border/></borders><cellXfs><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="164" fontId="1" fillId="2" borderId="0" applyNumberFormat="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0"/></cellXfs><mysteryPart><x/></mysteryPart></styleSheet>',
      'xl/worksheets/odd name.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="2" max="3" width="20" customWidth="1"/></cols><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>in line</t></is></c><c r="D1" t="str"><f>A1&amp;"!"</f><v>plain!</v></c></row>' +
        '<row r="2"><c r="A2" s="1"><v>1.5</v></c><c r="B2"><f t="shared" ref="B2:B4" si="0">A2*2</f><v>3</v></c><c r="C2" s="2"><v>46095</v></c><c r="D2" s="3"><v>0.5</v></c><c r="E2" t="b"><v>1</v></c><c r="F2" t="e"><v>#N/A</v></c></row>' +
        '<row r="3"><c r="A3"><v>2</v></c><c r="B3"><f t="shared" si="0"/><v>4</v></c></row><row r="4"><c r="A4"><v>3</v></c><c r="B4"><f t="shared" si="0"/><v>6</v></c><c r="C4"><f>SUM(B2:B4)</f></c></row>' +
        '</sheetData><somethingNew attr="1"><deep/></somethingNew><mergeCells count="1"><mergeCell ref="A6:B6"/></mergeCells></worksheet>',
    };
    const enc = new TextEncoder(), zipped = await CC.zip(Object.entries(hand).map(([name, text]) => ({ name, data: enc.encode(text) })));
    const hb = await IO.readXLSX(zipped instanceof Uint8Array ? zipped : new Uint8Array(await zipped.arrayBuffer()), 'hand.xlsx'), hs = hb.sheets[0];
    eq('a sheet whose part is missing does not stop the file', hb.sheets.map((x) => x.name)[0], 'Plan');
    eq('shared, rich and in-line text', [val(hb, hs, 'A1'), val(hb, hs, 'B1'), val(hb, hs, 'C1'), val(hb, hs, 'D1')], ['plain', 'rich text', 'in line', 'plain!']);
    eq('shared formulas are spread out', [inp(hs, 'B2'), inp(hs, 'B3'), inp(hs, 'B4'), val(hb, hs, 'B4'), val(hb, hs, 'C4')], ['=A2*2', '=A3*2', '=A4*2', 6, 13]);
    eq('built-in and custom number formats', [txt(hb, hs, 'A2'), txt(hb, hs, 'C2'), txt(hb, hs, 'D2')], ['1.500', '3/14/2026', '50%']); eq('booleans and errors', [val(hb, hs, 'E2'), val(hb, hs, 'F2')], [true, '#N/A']);
    eq('fill, bold, pane, width, merge', [st(hs, 'A2').bg, st(hs, 'A2').b, hs.freeze, hs.colW[1] > 100 && hs.colW[1] === hs.colW[2], hs.merges], ['#00ff00', true, { r: 1, c: 0 }, true, [{ r1: 5, c1: 0, r2: 5, c2: 1 }]]);
    let threw = false; try { await IO.readXLSX(new Uint8Array([1, 2, 3, 4]), 'bad.xlsx'); } catch (e) { threw = /spreadsheet|file|zip|read/i.test(e.message || ''); } ok('a file that is not a spreadsheet says so', threw);
  });

  await group('XLSX drop-down lists other programs can read', async () => {
    const b = B.newBook('Lists'), s = b.sheets[0], long = Array.from({ length: 60 }, (_, i) => 'Choice number ' + (i + 1));
    B.run(b, 'build', () => {
      B.setProp(b, s, 'valid', [{ r1: 0, c1: 0, r2: 9, c2: 0, list: ['Yes', 'No, thanks', 'say "hi"'] }, { r1: 0, c1: 1, r2: 9, c2: 1, list: long }, { r1: 0, c1: 2, r2: 9, c2: 2, list: ['Red', 'Green'] }, { r1: 0, c1: 3, r2: 9, c2: 3, src: 'F1:F3' }]);
      B.addSheet(b, 'EPIC lists');   // a sheet of the owner's with the helper's name: the helper takes another
    });
    const bytes = await IO.writeXLSX(b);
    if (process.argv[3]) fs.writeFileSync(process.argv[3], bytes);
    const z = await CC.I.unzip(bytes), wb = await z.text('xl/workbook.xml'), s1 = await z.text('xl/worksheets/sheet1.xml');
    ok('the hidden sheet of choices is in the file', /<sheet name="EPIC lists 2" sheetId="3" state="hidden" r:id="rId3"\/>/.test(wb), wb);
    ok('lists with a comma or a quote, and long ones, point at it', s1.includes("<formula1>'EPIC lists 2'!$A$1:$A$3</formula1>") && s1.includes("<formula1>'EPIC lists 2'!$B$1:$B$60</formula1>"), s1);
    ok('short plain lists stay a list in the file', s1.includes('<formula1>&quot;Red,Green&quot;</formula1>') && s1.includes('<formula1>F1:F3</formula1>'));
    ok('every part is well-formed XML', (await Promise.all(z.names.map(async (n) => { try { IO.xml(await z.text(n)); return true; } catch (e) { return false; } }))).every(Boolean));
    const r = await IO.readXLSX(bytes, 'Lists.xlsx'), t = r.sheets[0];
    eq('reading it back: the same sheets, no hidden one', r.sheets.map((x) => x.name), ['Sheet1', 'EPIC lists']);
    eq('…and the same choices, commas and quotes kept', t.valid.map((v) => v.list || v.src), [['Yes', 'No, thanks', 'say "hi"'], long, ['Red', 'Green'], 'F1:F3']);
  });

  await group('XLSX colour rules', async () => {
    const b = B.newBook('Rules'), s = b.sheets[0];
    const at = (a, o) => Object.assign(box(a), o);
    const rules = [
      at('B2:B9', { type: 'gt', a: 80, bg: '#cfead6' }), at('B2:B9', { type: 'lt', a: 0, c: '#c0392b', bold: true }), at('C2:C9', { type: 'between', a: 10, b: 20, bg: '#fbe3a6' }),
      at('D2:D9', { type: 'eq', a: 'Yes', bg: '#cfead6' }), at('D2:D9', { type: 'ne', a: 'No', c: '#2f5d8a' }), at('E2:E9', { type: 'contains', a: 'urgent "now" & <soon>', bold: true }),
      at('F2:F9', { type: 'top', a: 3, bg: '#dbe8f6' }), at('F2:F9', { type: 'bottom', a: 2, bg: '#f6c9c4' }), at('G2:G9', { type: 'dup', c: '#aa0000' }),
      at('H2:H9', { type: 'scale', lo: '#f8696b', mid: '#ffeb84', hi: '#63be7b' }), at('I2:I9', { type: 'scale', lo: '#ffffff', hi: '#5a8ac6' }), at('J2', { type: 'bar', color: '#3aa76d' }),
    ];
    B.run(b, 'build', () => {
      for (let r = 1; r <= 8; r++) [r * 15 - 30, r * 3, ['Yes', 'No', 'Maybe'][r % 3], ['urgent "now" & <soon>', 'later'][r % 2], r * r, ['x', 'y', 'x', 'z'][r % 4], r, r * 2].forEach((v, c) => B.setInput(b, s, r, c + 1, String(v)));
      B.setInput(b, s, 1, 9, '0.4'); B.setProp(b, s, 'cf', rules);
    });
    const norm = (list) => list.map((r) => JSON.stringify(Object.keys(r).sort().map((k) => [k, typeof r[k] === 'string' ? r[k].toLowerCase() : r[k]])));
    const bytes = await IO.writeXLSX(b), z = await CC.I.unzip(bytes), sheet = await z.text('xl/worksheets/sheet1.xml'), styles = await z.text('xl/styles.xml');
    ok('the sheet and styles are well-formed', (() => { try { IO.xml(sheet); IO.xml(styles); return true; } catch (e) { return false; } })());
    eq('one rule each, in the standard kinds', [...sheet.matchAll(/<cfRule type="(\w+)"/g)].map((m) => m[1]), ['cellIs', 'cellIs', 'cellIs', 'cellIs', 'cellIs', 'containsText', 'top10', 'top10', 'duplicateValues', 'colorScale', 'colorScale', 'dataBar']);
    eq('the last rule here is first in the file (priority 1)', [...sheet.matchAll(/priority="(\d+)"/g)].map((m) => +m[1]), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    ok('rules sit between the merged cells and the lists, as the file format orders them', sheet.indexOf('</sheetData>') < sheet.indexOf('<conditionalFormatting') && !/<conditionalFormatting[\s\S]*<mergeCells/.test(sheet));
    ok('their looks are in the styles (dxfs), each once (two rules share one)', /<dxfs count="(\d+)">/.test(styles) && +/<dxfs count="(\d+)">/.exec(styles)[1] === 8 && styles.indexOf('<dxfs') > styles.indexOf('</cellStyles>'), /<dxfs[^>]*>/.exec(styles));
    ok('text in a rule is escaped', /text="urgent &quot;now&quot; &amp; &lt;soon&gt;"/.test(sheet) && /SEARCH\(&quot;urgent &quot;&quot;now&quot;&quot; &amp; &lt;soon&gt;&quot;,E2\)/.test(sheet));
    const r = await IO.readXLSX(bytes, 'Rules.xlsx'), t = r.sheets[0];
    eq('every rule comes back the same', norm(t.cf), norm(rules));
    let same = true; for (let row = 1; row <= 8; row++) for (let c = 1; c <= 9; c++) { const v1 = B.value(b, s, row, c), v2 = B.value(r, t, row, c); if (JSON.stringify(O.cfAt(b, s, row, c, v1)) !== JSON.stringify(O.cfAt(r, t, row, c, v2))) same = false; }
    ok('and every cell is painted the same', same);
    const r2 = await IO.readXLSX(await IO.writeXLSX(r), 'x'); eq('a second trip changes nothing', norm(r2.sheets[0].cf), norm(rules));
    // the way other programs write them: theme colours, a fill colour as fgColor, kinds this app does not have
    const hand = {
      '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': '<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/></font></fonts><fills count="1"><fill><patternFill/></fill></fills><borders count="1"><border/></borders><cellXfs count="1"><xf/></cellXfs>' +
        '<dxfs count="2"><dxf><font><b/><color rgb="FF9C0006"/></font><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFC6EFCE"/></patternFill></fill></dxf></dxfs></styleSheet>',
      'xl/worksheets/sheet1.xml': '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>5</v></c></row></sheetData>' +
        '<conditionalFormatting sqref="A1:A10 C1:C10"><cfRule type="cellIs" dxfId="0" priority="2" operator="lessThan"><formula>0</formula></cfRule><cfRule type="cellIs" dxfId="1" priority="1" operator="greaterThan"><formula>$B$1</formula></cfRule></conditionalFormatting>' +
        '<conditionalFormatting sqref="B1:B10"><cfRule type="expression" dxfId="0" priority="3"><formula>MOD(ROW(),2)=0</formula></cfRule><cfRule type="top10" dxfId="1" priority="4" percent="1" rank="10"/><cfRule type="aboveAverage" dxfId="1" priority="5"/><cfRule type="top10" dxfId="1" priority="6" rank="5"/></conditionalFormatting></worksheet>',
    };
    const enc = new TextEncoder(), zipped = await CC.zip(Object.entries(hand).map(([name, text]) => ({ name, data: enc.encode(text) })));
    const hb = await IO.readXLSX(zipped instanceof Uint8Array ? zipped : new Uint8Array(await zipped.arrayBuffer()), 'hand.xlsx');
    eq('another program\'s rules: the kinds this app has, every range, their looks; a rule pointing at a cell and other kinds are left out', norm(hb.sheets[0].cf),
      norm([at('B1:B10', { type: 'top', a: 5, bg: '#c6efce' }), at('A1:A10', { type: 'lt', a: 0, bold: true, c: '#9c0006', bg: '#ffc7ce' }), at('C1:C10', { type: 'lt', a: 0, bold: true, c: '#9c0006', bg: '#ffc7ce' })]));
  });

  await group('XLSX charts that skip a column, and everything in one file', async () => {
    const b = B.newBook('Skip'), s = b.sheets[0];
    B.run(b, 'build', () => {
      [['Month', 'Sales', 'Costs', 'Tax'], ['Jan', 120, 80, 9], ['Feb', 150, 95, 11], ['Mar', 90, 70, 6]].forEach((r, i) => r.forEach((v, c) => B.setInput(b, s, i, c, String(v))));
      B.setProp(b, s, 'valid', [{ r1: 1, c1: 5, r2: 3, c2: 5, list: ['Yes', 'No, thanks'] }]);
      B.setProp(b, s, 'cf', [Object.assign(box('B2:B4'), { type: 'gt', a: 100, bg: '#cfead6' })]);
    });
    s.charts = [{ id: 'c1', type: 'column', range: box('A1:D4'), x: 300, y: 20, w: 420, h: 260, title: 'All three', legend: true, xTitle: '', yTitle: '', head: true, labels: true, byRows: false }];
    const bytes = await IO.writeXLSX(b), all = await IO.readXLSX(bytes, 'Skip.xlsx'), t = all.sheets[0];
    eq('one file keeps the list, the colour rule and the chart together', [t.valid.map((v) => v.list), t.cf.map((r) => r.type), t.charts.map((c) => K.boxText(c.range))], [[['Yes', 'No, thanks']], ['gt'], ['A1:D4']]);
    const z = await CC.I.unzip(bytes), parts = [];
    for (const name of z.names) {
      let text = await z.text(name);
      if (name === 'xl/charts/chart1.xml') { const sers = text.match(/<c:ser>[\s\S]*?<\/c:ser>/g); eq('three series were written', sers.length, 3); text = text.replace(sers[1], ''); }   // B and D, not C
      parts.push({ name, data: new TextEncoder().encode(text) });
    }
    const zipped = await CC.zip(parts), back = await IO.readXLSX(zipped instanceof Uint8Array ? zipped : new Uint8Array(await zipped.arrayBuffer()), 'Skip.xlsx');
    eq('a chart of B and D only is not turned into one that also draws C', back.sheets[0].charts.length, 0);
  });

  await group('XLSX charts', async () => {
    const b = B.newBook('Charts'), s = b.sheets[0];
    const rows = [['Month', 'Sales', 'Costs', 'Note'], ['Jan', 120, 80, 'quiet'], ['Feb', 150, 95, ''], ['Mar', 90, 70, 'snow'], ['Apr', 180, 110, '']];
    B.run(b, 'build', () => {
      B.renameSheet(b, s, "Ann's plan");
      rows.forEach((r, i) => r.forEach((v, c) => B.setInput(b, s, i, c, String(v))));
      [[1, 2.5], [2, 3.1], [4, 4.8], [7, 6.2]].forEach((r, i) => r.forEach((v, c) => B.setInput(b, s, 10 + i, c, String(v))));
      B.setProp(b, s, 'colW', { 0: 120 }); B.setProp(b, s, 'rowH', { 2: 40 });
    });
    const mk = (type, range, o) => Object.assign({ id: 'c' + type, type, range: box(range), x: 300, y: 20, w: 420, h: 260, title: '', legend: true, xTitle: '', yTitle: '', head: true, labels: true, byRows: false }, o);
    s.charts = [mk('column', 'A1:D5', { title: 'Sales & costs <2026>', xTitle: 'Month', yTitle: 'Dollars' }), mk('stacked', 'A1:C5', { x: 150, y: 70 }), mk('bar', 'A1:C5', { legend: false, xTitle: 'Dollars', yTitle: 'Month' }),
      mk('line', 'A1:C5', { byRows: true }), mk('area', 'B2:C5', { head: false, labels: false }), mk('pie', 'A1:B5', { title: 'Share' }), mk('doughnut', 'A1:B5'), mk('scatter', 'A11:B14', { head: false }),
      mk('column', 'A1:B5', { gone: true })];
    const bytes = await IO.writeXLSX(b), z = await CC.I.unzip(bytes), names = z.names;
    eq('a chart part for each chart still on the sheet, one drawing for the sheet', [names.filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).length, names.filter((n) => /^xl\/drawings\/drawing\d+\.xml$/.test(n)).length], [8, 1]);
    const ct = await z.text('[Content_Types].xml'), sheet = await z.text('xl/worksheets/sheet1.xml'), drawing = await z.text('xl/drawings/drawing1.xml'), c1 = await z.text('xl/charts/chart1.xml');
    ok('the parts are listed, and the list comes first in the file', /drawing\+xml/.test(ct) && (ct.match(/drawingml\.chart\+xml/g) || []).length === 8 && names[0] === '[Content_Types].xml', names[0]);
    ok('every part is well-formed', await (async () => { for (const n of names) { try { IO.xml(await z.text(n)); } catch (e) { return false; } } return true; })());
    ok('the sheet points at its drawing, after its margins', /<pageMargins[^>]*\/><drawing r:id="rId1"\/><\/worksheet>$/.test(sheet) && /Target="\.\.\/drawings\/drawing1\.xml"/.test(await z.text('xl/worksheets/_rels/sheet1.xml.rels')));
    eq('eight anchors', (drawing.match(/<xdr:twoCellAnchor/g) || []).length, 8);
    ok('series point at the cells, the sheet name quoted', c1.includes("<c:f>'Ann''s plan'!$B$2:$B$5</c:f>") && c1.includes("<c:f>'Ann''s plan'!$B$1</c:f>") && c1.includes("<c:f>'Ann''s plan'!$A$2:$A$5</c:f>"));
    ok('with the numbers kept beside them', /<c:numCache>.*<c:pt idx="3"><c:v>180<\/c:v><\/c:pt>/.test(c1) && /<c:strCache>.*<c:v>Apr<\/c:v>/.test(c1));
    ok('a column of words is not a series', !/\$D\$2/.test(c1) && (c1.match(/<c:ser>/g) || []).length === 2);
    ok('the title is escaped', c1.includes('<a:t>Sales &amp; costs &lt;2026&gt;</a:t>'));
    const r = await IO.readXLSX(bytes, 'Charts.xlsx'), t = r.sheets[0];
    const keep = ['type', 'range', 'title', 'legend', 'xTitle', 'yTitle', 'head', 'labels', 'byRows'];
    const pick = (ch) => JSON.stringify(keep.map((k) => [k, ch[k]]));
    // as drawn: a column of words is not drawn, so it is not in the range that comes back; a key only where one shows
    const shown = (c) => Object.assign({}, c, { range: c.id === 'ccolumn' ? box('A1:C5') : c.range, legend: c.legend !== false && (/pie|doughnut/.test(c.type) || C.data(b, s, c).series.length > 1 || c.head) });
    eq('every chart comes back the same, as drawn', t.charts.map(pick), s.charts.filter((c) => !c.gone).map((c) => pick(shown(c))));
    ok('in the same place and size (within a pixel)', t.charts.every((c, i) => { const o = s.charts[i]; return ['x', 'y', 'w', 'h'].every((k) => Math.abs(c[k] - o[k]) <= 1); }), t.charts.map((c) => [c.x, c.y, c.w, c.h]));
    eq('and reading the same numbers', t.charts.map((c) => JSON.stringify(C.data(r, t, c))), s.charts.filter((c) => !c.gone).map((c) => JSON.stringify(C.data(b, s, c))));
    const r2 = await IO.readXLSX(await IO.writeXLSX(r), 'x'); eq('a second trip changes nothing', r2.sheets[0].charts.map(pick), t.charts.map(pick));
    // the way other programs write them: their own prefixes, a chart held by one corner, kinds this app does not draw,
    // a chart fed from another sheet
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const chartOf = (inner) => '<?xml version="1.0"?><cs:chartSpace xmlns:cs="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:d="http://schemas.openxmlformats.org/drawingml/2006/main"><cs:chart><cs:title><cs:tx><cs:rich><d:p><d:r><d:t>From elsewhere</d:t></d:r></d:p></cs:rich></cs:tx></cs:title><cs:plotArea>' + inner + '</cs:plotArea></cs:chart></cs:chartSpace>';
    const hand = {
      '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
      '_rels/.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<?xml version="1.0"?><workbook ${NS}><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="/xl/worksheets/sheet1.xml"/></Relationships>`,
      'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v></c></row><row r="2"><c r="A2"><v>3</v></c><c r="B2"><v>4</v></c></row></sheetData><drawing r:id="rIdD"/></worksheet>`,
      'xl/worksheets/_rels/sheet1.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdD" Type="${REL}/drawing" Target="../drawings/d.xml"/></Relationships>`,
      'xl/drawings/d.xml': '<?xml version="1.0"?><x:wsDr xmlns:x="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:d="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:q="' + REL + '">' +
        ['1', '2', '3'].map((n) => `<x:oneCellAnchor><x:from><x:col>3</x:col><x:colOff>0</x:colOff><x:row>1</x:row><x:rowOff>0</x:rowOff></x:from><x:ext cx="${400 * 9525}" cy="${250 * 9525}"/><x:graphicFrame><d:graphic><d:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><cs:chart xmlns:cs="http://schemas.openxmlformats.org/drawingml/2006/chart" q:id="c${n}"/></d:graphicData></d:graphic></x:graphicFrame><x:clientData/></x:oneCellAnchor>`).join('') + '</x:wsDr>',
      'xl/drawings/_rels/d.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${['1', '2', '3'].map((n) => `<Relationship Id="c${n}" Type="${REL}/chart" Target="../charts/c${n}.xml"/>`).join('')}</Relationships>`,
      'xl/charts/c1.xml': chartOf('<cs:lineChart><cs:grouping val="standard"/><cs:ser><cs:idx val="0"/><cs:val><cs:numRef><cs:f>Data!$B$1:$B$2</cs:f></cs:numRef></cs:val></cs:ser></cs:lineChart><cs:catAx><cs:axPos val="b"/><cs:title><cs:tx><cs:rich><d:p><d:r><d:t>Along</d:t></d:r></d:p></cs:rich></cs:tx></cs:title></cs:catAx>'),
      'xl/charts/c2.xml': chartOf('<cs:radarChart><cs:ser><cs:val><cs:numRef><cs:f>Data!$B$1:$B$2</cs:f></cs:numRef></cs:val></cs:ser></cs:radarChart>'),
      'xl/charts/c3.xml': chartOf('<cs:barChart><cs:barDir val="col"/><cs:ser><cs:val><cs:numRef><cs:f>Other!$B$1:$B$2</cs:f></cs:numRef></cs:val></cs:ser></cs:barChart>'),
    };
    const enc = new TextEncoder(), zipped = await CC.zip(Object.entries(hand).map(([name, text]) => ({ name, data: enc.encode(text) })));
    const hb = await IO.readXLSX(zipped instanceof Uint8Array ? zipped : new Uint8Array(await zipped.arrayBuffer()), 'hand.xlsx'), hc = hb.sheets[0].charts;
    eq('another program\'s chart: kind, cells, title, axis title, place and size; radar and other-sheet charts left out', hc.map((c) => [c.type, K.boxText(c.range), c.title, c.xTitle, c.head, c.labels, c.legend, c.x, c.y, c.w, c.h]),
      [['line', 'B1:B2', 'From elsewhere', 'Along', false, false, false, 3 * 64, 20, 400, 250]]);
  });

  await group('project file (.epicsheet)', () => {
    const b = CC.SheetStart.make('budget'), j = B.toJSON(b), text = JSON.stringify(j);
    eq('format and version', [j.format, j.version], ['epic-sheet', 1]); ok('it is plain JSON text', typeof text === 'string' && text.length > 500 && JSON.parse(text).sheets.length === 1);
    const r = B.fromJSON(JSON.parse(text)), s = r.sheets[0], o = b.sheets[0];
    eq('everything comes back', JSON.stringify(B.toJSON(r)), text); eq('charts, rules and looks too', [s.charts.length, s.cf.length, s.colW, s.freeze], [o.charts.length, o.cf.length, o.colW, o.freeze]);
    eq('and it still calculates', [txt(r, s, 'B7'), (() => { set(r, s, 'B5', 4000); return txt(r, s, 'B7'); })()], ['$3,350.00', '$4,150.00']);
    let threw = false; try { B.fromJSON({ format: 'something else' }); } catch (e) { threw = true; } ok('another kind of file is refused', threw);
    const odd = B.fromJSON({ format: 'epic-sheet', version: 1, name: 'Odd', sheets: [{ name: 'S', cells: [[0, 0, 1, 0], ['not a cell'], [-4, 2, 9, 0], [1, 0, 5, 99], [2, 0, null, 0, 'A1+A2'], 'junk'], merges: [{ r1: 3, c1: 0, r2: 1, c2: 0 }, 7], freeze: 'no', surprise: [1, 2] }], extra: true }), os = odd.sheets[0];
    eq('unknown and broken pieces are skipped', [os.cells.size, B.value(odd, os, 0, 0), B.value(odd, os, 1, 0), B.value(odd, os, 2, 0), os.merges, os.freeze], [3, 1, 5, 6, [], { r: 0, c: 0 }]);
  });

  await group('starters', () => {
    const list = CC.SheetStart.list;
    eq('the starters', list.map((t) => t.id), ['blank', 'budget', 'gradebook', 'attendance', 'timetable', 'todo', 'invoice', 'mileage', 'calendar', 'packing', 'savings']);
    for (const t of list) {
      const b = CC.SheetStart.make(t.id), s = b.sheets[0]; let errs = 0, formulas = 0;
      for (const [k, cell] of s.cells) { const r = Math.floor(k / K.KEY), c = k - r * K.KEY; if (cell.f != null) formulas++; if (K.isErr(B.value(b, s, r, c))) errs++; }
      ok(`${t.id}: builds with no error values`, errs === 0, errs); ok(`${t.id}: has a name, a line about it and search words`, !!(t.name && t.sub && typeof t.words === 'string'));
      if (t.id !== 'blank') ok(`${t.id}: has real formulas`, formulas >= 3, formulas); else eq('blank is empty', s.cells.size, 0);
      eq(`${t.id}: survives the project file`, JSON.stringify(B.toJSON(B.fromJSON(JSON.parse(JSON.stringify(B.toJSON(b)))))), JSON.stringify(B.toJSON(b)));
      ok(`${t.id}: nothing waits to be undone`, b.undo.length === 0 && !b.changed);
    }
    const g = CC.SheetStart.make('gradebook'), gs = g.sheets[0]; eq('grade book: weighted average and letter', [txt(g, gs, 'G7'), txt(g, gs, 'H7'), txt(g, gs, 'G11'), txt(g, gs, 'H11'), txt(g, gs, 'G6')], ['89.0%', 'B', '61.0%', 'D', '100%']);
    set(g, gs, 'F7', 100); eq('grade book: a new mark changes the letter', [txt(g, gs, 'G7'), txt(g, gs, 'H7')], ['92.1%', 'A']);
    const bu = CC.SheetStart.make('budget'), bs = bu.sheets[0]; eq('budget: totals', [txt(bu, bs, 'B7'), txt(bu, bs, 'C18'), txt(bu, bs, 'C20'), txt(bu, bs, 'C21')], ['$3,350.00', '$2,699.05', '$590.95', '82%']);
    const iv = CC.SheetStart.make('invoice'), is = iv.sheets[0]; eq('invoice: subtotal, tax, total', [txt(iv, is, 'D19'), txt(iv, is, 'D20'), txt(iv, is, 'D21')], ['$331.00', '$26.48', '$357.48']);
    const cal = CC.SheetStart.make('calendar'), cs = cal.sheets[0]; set(cal, cs, 'A1', '2/1/2027'); const days = []; for (let r = 3; r < 15; r += 2) for (let c = 0; c < 7; c++) { const t = B.text(cal, cs, r, c); if (t) days.push([t, c]); }
    eq('calendar: February 2027 starts on a Monday and has 28 days', [txt(cal, cs, 'A1'), days.length, days[0], days[27]], ['February 2027', 28, ['1', 1], ['28', 0]]);
    const td = CC.SheetStart.make('todo'), ts = td.sheets[0]; ok('to-do list: has a done column that is a list', ts.valid.length >= 1 && O.validItems(td, ts, ts.valid[0]).length >= 2);
  });

  await group('charts: reading the cells and the scale', () => {
    const b = mkBook(), s = b.sheets[0];
    fill(b, s, 'A1', [['Month', 'Apples', 'Pears'], ['Jan', 12, 7], ['Feb', 15, 9], ['Mar', 9, 11]]);
    const gs = C.guess(b, s, box('A1:C4')); eq('headings and labels are noticed', gs, { head: true, labels: true });
    const d = C.data(b, s, Object.assign({ type: 'column', range: box('A1:C4') }, gs)); eq('categories and series', [d.cats, d.series.map((x) => [x.name, x.vals])], [['Jan', 'Feb', 'Mar'], [['Apples', [12, 15, 9]], ['Pears', [7, 9, 11]]]]);
    const byRows = C.data(b, s, Object.assign({ type: 'column', range: box('A1:C4'), byRows: true }, gs)); eq('each row as a series', [byRows.cats, byRows.series.map((x) => x.name)], [['Apples', 'Pears'], ['Jan', 'Feb', 'Mar']]);
    eq('numbers only', C.guess(b, s, box('B2:C4')), { head: false, labels: false }); eq('no numbers at all', C.data(b, s, { type: 'pie', range: box('A1:A4'), head: true, labels: false }).empty, true);
    fill(b, s, 'E1', [['Name', 'Team', 'Score'], ['Ann', 'Red', 3], ['Bo', 'Blue', 5]]); eq('a column of words is left out', C.data(b, s, { type: 'column', range: box('E1:G3'), head: true, labels: true }).series.map((x) => x.name), ['Score']);
    fill(b, s, 'I1', [['x', 'y'], [1, 2], [2, 4], [4, 8]]); eq('scatter reads x from the first column', C.data(b, s, { type: 'scatter', range: box('I1:J4'), head: true, labels: false }).xs, [1, 2, 4]);
    eq('scatter counts the rows when the first column is words', C.data(b, s, { type: 'scatter', range: box('A1:C4'), head: true, labels: true }).xs, [1, 2, 3]);
    set(b, s, 'B2', 100); eq('the chart follows the cells', C.data(b, s, Object.assign({ type: 'column', range: box('A1:C4') }, gs)).series[0].vals[0], 100);
    const t = C.ticks(0, 487, 5), t2 = C.ticks(-12, 31, 5), t3 = C.ticks(0.2, 0.93, 4);
    ok('round steps', t.list[0] === 0 && t.list[t.list.length - 1] >= 487 && t.list[1] - t.list[0] === 100, t.list); ok('below zero', t2.list[0] <= -12 && t2.list.includes(0) && t2.list[t2.list.length - 1] >= 31, t2.list); ok('small numbers', t3.list.length >= 3 && t3.list[t3.list.length - 1] >= 0.93, t3.list);
    eq('eight kinds of chart', C.TYPES.map((x) => x[0]), ['column', 'stacked', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter']);
    // every kind draws without a page (a stand-in for the canvas that only counts the calls)
    const calls = { n: 0 }, g = new Proxy({}, { get: (o, k) => (k === 'measureText' ? (x) => ({ width: String(x).length * 6 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k in o ? o[k] : (...a) => { calls.n++; }), set: (o, k, v) => { o[k] = v; return true; } });
    const look = { bg: '#ffffff', text: '#111111', muted: '#666666', line: '#dddddd', font: 'sans-serif', colors: ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8'] };
    for (const [type] of C.TYPES) { calls.n = 0; let err = null; try { C.paint(g, 460, 290, { type, title: 'T', legend: true, xTitle: 'x', yTitle: 'y' }, C.data(b, s, Object.assign({ type, range: box('A1:C4') }, gs)), look); } catch (e) { err = e.message; } ok(`${type} draws`, !err && calls.n > 20, err || calls.n); }
    let err = null; try { C.paint(g, 460, 290, { type: 'column', gone: true }, { cats: [], series: [], xs: [], empty: true }, look); C.paint(g, 60, 40, { type: 'pie', title: 'tiny', legend: true }, d, look); } catch (e) { err = e.message; } ok('an empty or tiny chart does not break', !err, err);
  });

  await group('printing: pages as HTML', () => {
    const b = CC.SheetStart.make('gradebook'), s = b.sheets[0];
    const html = IO.printHTML(b, [s], { w: 816, h: 1056, margin: 48, fit: true, repeat: true, grid: true, head: false, title: 'Grade book' });
    ok('a whole page', /^<!DOCTYPE html>/i.test(html) && /<\/html>\s*$/.test(html)); ok('paper size and margin', /@page\s*\{[^}]*size:\s*816px 1056px[^}]*margin:\s*48px/.test(html), (html.match(/@page[^}]*\}/) || [''])[0]);
    ok('heading row repeats', /<thead>[\s\S]*Student[\s\S]*<\/thead>/.test(html)); ok('values as shown', html.includes('89.0%') && html.includes('Student H')); ok('no scripts', !/<script/i.test(html));
    ok('looks are carried', /font-weight:\s*(bold|700)/.test(html) && /background(-color)?:\s*#/.test(html));
    const wide = B.newBook('W'), ws = wide.sheets[0]; B.run(wide, 'w', () => { for (let c = 0; c < 30; c++) for (let r = 0; r < 3; r++) B.setValue(wide, ws, r, c, `r${r}c${c}`); });
    const one = IO.printHTML(wide, [ws], { w: 816, h: 1056, margin: 48, fit: true }), many = IO.printHTML(wide, [ws], { w: 816, h: 1056, margin: 48, fit: false });
    eq('fit to width: one table', (one.match(/<table/g) || []).length, 1); ok('not fitted: the columns go on to further pages', (many.match(/<table/g) || []).length > 1, (many.match(/<table/g) || []).length); ok('every cell is printed once', (many.match(/r1c\d+</g) || []).length === 30);
    const head = IO.printHTML(wide, [ws], { w: 1056, h: 816, margin: 24, fit: true, head: true }); ok('letters and numbers when asked', />AD</.test(head) && /size:\s*1056px 816px/.test(head));
    const sel = IO.printHTML(wide, [ws], { w: 816, h: 1056, margin: 48, fit: true, box: box('B2:C2') }); ok('only the selected cells', sel.includes('r1c1') && sel.includes('r1c2') && !sel.includes('r0c0') && !sel.includes('r1c3'));
    const esc = B.newBook('E'); B.run(esc, 'e', () => B.setValue(esc, esc.sheets[0], 0, 0, '<b>&"x"</b>')); ok('text is escaped', IO.printHTML(esc, esc.sheets, { w: 816, h: 1056, margin: 48 }).includes('&lt;b&gt;&amp;'));
    const sp = B.newBook('S'), ss = sp.sheets[0]; B.run(sp, 's', () => { B.setInput(sp, ss, 0, 0, 'A long line of words that will not fit in one narrow cell'); B.setInput(sp, ss, 1, 0, 'short'); B.setInput(sp, ss, 1, 3, '5'); });
    const spill = IO.printHTML(sp, [ss], { w: 816, h: 1056, margin: 48, grid: true });
    ok('long text runs on across the empty cells beside it', /overflow:visible"><div style="width:[\d.]+px;overflow:hidden">A long line/.test(spill) && /border-left-style:hidden/.test(spill) && !/<h1>/.test(spill) && />short</.test(spill));
    ok('each sheet is named when several are printed', /<h1>Grades<\/h1>/.test(IO.printHTML(b, [s, s], { w: 816, h: 1056, margin: 48, fit: true })), s.name);
    ok('two sheets, two sections', (IO.printHTML(b, [s, s], { w: 816, h: 1056, margin: 48, fit: true }).match(/<table/g) || []).length === 2);
  });

  await group('large sheets stay quick', () => {
    const b = mkBook(), s = b.sheets[0], t0 = Date.now();
    B.run(b, 'big', () => { for (let r = 0; r < 100000; r++) { B.setValue(b, s, r, 0, r); B.setValue(b, s, r, 1, 'row ' + r); B.setFormula(b, s, r, 2, `A${r + 1}*2`); } for (let c = 3; c < 702; c += 7) B.setValue(b, s, (c * 131) % 100000, c, c); B.setFormula(b, s, 0, 701, 'SUM(C1:C100000)'); });
    const t1 = Date.now(); eq('100,000 rows by 702 columns: the sum', B.value(b, s, 0, 701), 99999 * 100000); const t2 = Date.now();
    set(b, s, 'A50000', 0); eq('one change, one new sum', B.value(b, s, 0, 701), 99999 * 100000 - 2 * 49999); const t3 = Date.now();
    B.run(b, 'ins', () => B.shift(b, s, 'row', 10, 1)); eq('insert a row near the top', [B.input(s, 100000, 2), B.input(s, 0, 701)], ['=A100001*2', '=SUM(C1:C100001)']); const t4 = Date.now();
    B.undo(b); eq('and undo it', B.input(s, 99999, 2), '=A100000*2'); const t5 = Date.now();
    B.run(b, 'sort', () => O.sort(b, s, { r1: 0, c1: 0, r2: 99999, c2: 2 }, [{ c: 0, desc: true }], false)); eq('sort 100,000 rows', [B.value(b, s, 0, 0), B.value(b, s, 0, 2)], [99999, 199998]); const t6 = Date.now();
    eq('used area', O.used(s), { r1: 0, c1: 0, r2: 99999, c2: 701 });
    const ms = { fill: t1 - t0, firstSum: t2 - t1, change: t3 - t2, insertRow: t4 - t3, undo: t5 - t4, sort: t6 - t5 };
    ok('timings (ms) ' + JSON.stringify(ms), ms.fill < 6000 && ms.firstSum < 3000 && ms.change < 500 && ms.insertRow < 6000 && ms.undo < 6000 && ms.sort < 8000, ms);
    console.log('     timings in ms: ' + JSON.stringify(ms));
  });

  await group('The XML reader under XLSX files', async () => {
    const ev = (x) => { const out = []; IO.sax(x, { open: (n, a, self) => out.push('<' + n + Object.keys(a).map((k) => ' ' + k + '=' + a[k]).join('') + (self ? '/' : '')), close: (n) => out.push('</' + n), text: (t) => out.push('"' + t) }); return out.join(' '); };
    eq('tags, attributes, text', ev('<a x="1" y=\'2\'><b>hi</b><c/></a>'), '<a x=1 y=2 <b "hi </b <c/ </c </a');
    eq('a > inside double quotes', ev('<a t="1 > 0" u="z"/><b/>'), '<a t=1 > 0 u=z/ </a <b/ </b');
    eq("a > inside single quotes, with a \" in them", ev("<a t='x>\"y' u=\"'\"/>z<d/>"), '<a t=x>"y u=\'/ </a "z <d/ </d');
    eq('prefixed names and escaped attributes', ev('<x:row r="&lt;1&gt;"><x:c/></x:row>'), '<row r=<1> <c/ </c </row');
    eq('comments, declarations and CDATA', ev('<?xml version="1.0"?><!-- <a> --><!DOCTYPE z><a><![CDATA[1 < 2 & 3]]></a>'), '<a "1 < 2 &amp; 3 </a');
    eq('a quote left open does not swallow the rest', ev('<a t="oops><b>after</b>'), '<a <b "after </b');
  });

  console.log(`\nTOTAL ${pass + fail} checks: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
