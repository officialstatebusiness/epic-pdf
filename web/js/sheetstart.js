'use strict';
// EPIC PDF — the ready-made spreadsheets a new workbook can start from. Each is a small original example with real
// formulas: type over the sample numbers and the totals follow. Every name in them is a plain stand-in
// ("Student A", "Client name"), never a real person or business.

CC.SheetStart = (() => {
  const T = {};
  const K = CC.SheetCalc, B = CC.SheetBook, { KEY } = K;
  // colours that read well on a light sheet and on a dark one
  const INK = '#ffffff', HEAD = '#2f5d8a', SOFT = '#dbe8f6', GOOD = '#cfead6', WARN = '#fbe3a6', BAD = '#f6c9c4', EDGE = '#8a96a3', DIM = '#7a8794';
  const H = { b: true, bg: HEAD, c: INK, al: 'c', va: 'm' }, HL = { b: true, bg: HEAD, c: INK, va: 'm' }, TITLE = { b: true, fs: 18 }, SUB = { i: true, c: DIM }, TOTAL = { b: true, bt: EDGE }, MONEY = '$#,##0.00', DATE = 'm/d/yyyy';
  // a small pen for writing cells straight into a new sheet
  const pen = (sh) => {
    const put = (a, v, s) => { if ((v === null || v === undefined || v === '') && !s) return; const p = K.parseAddr(a), cell = {}; if (typeof v === 'string' && v.length > 1 && v[0] === '=') { cell.v = null; cell.f = K.toText(K.parse(v.slice(1))); } else cell.v = v === undefined ? null : v; if (s) cell.s = B.style(s); sh.cells.set(p.r * KEY + p.c, cell); };
    const row = (a, vals, s) => { const p = K.parseAddr(a); vals.forEach((v, i) => { if (v !== undefined) put(K.addr(p.r, p.c + i), v, typeof s === 'function' ? s(i, v) : s); }); };
    const look = (range, patch) => { const b = K.parseBox(range); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const k = r * KEY + c, cell = sh.cells.get(k) || { v: null }; sh.cells.set(k, Object.assign({}, cell, { s: B.styleWith(cell.s, patch) })); } };
    const widths = (o) => { for (const n of Object.keys(o)) sh.colW[K.colIndex(n)] = o[n]; };
    const heights = (o) => { for (const n of Object.keys(o)) sh.rowH[+n - 1] = o[n]; };
    const box = (range, extra) => Object.assign(K.parseBox(range), extra);
    const title = (text, sub) => { put('A1', text, TITLE); sh.rowH[0] = 34; if (sub) put('A2', sub, SUB); };
    return { put, row, look, widths, heights, box, title, list: (range, items) => sh.valid.push(box(range, { list: items })), rule: (range, rule) => sh.cf.push(box(range, rule)), merge: (range) => sh.merges.push(K.parseBox(range)) };
  };
  const book = (name, tab, fill) => { const bk = B.newBook(name), sh = bk.sheets[0]; sh.name = tab; fill(pen(sh), sh, bk); B.settle(bk, true); bk.changed = false; return bk; };
  const today = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), serial: K.serialOf(d.getFullYear(), d.getMonth() + 1, d.getDate()) }; };
  const chart = (sh, o) => sh.charts.push(Object.assign({ id: 'c' + (sh.charts.length + 1) + Date.now().toString(36), type: 'column', x: 0, y: 0, w: 440, h: 280, title: '', legend: true, xTitle: '', yTitle: '', head: true, labels: true, byRows: false }, o));

  T.list = [
    { id: 'blank', name: 'Blank', sub: 'An empty sheet', words: 'empty new plain', make: () => B.newBook('Untitled spreadsheet') },

    { id: 'budget', name: 'Budget', sub: 'Planned and actual money for a month, with totals', words: 'money month income expenses spending household finance',
      make: () => book('Budget', 'Budget', (p, sh) => {
        p.title('Monthly budget', 'Type your own numbers over the examples. The totals work themselves out.');
        p.row('A4', ['Income', 'Planned', 'Actual', 'Difference'], (i) => (i ? H : HL));
        [['Pay', 3200, 3200], ['Other income', 150, 90]].forEach((r, i) => { const n = 5 + i; p.row('A' + n, [r[0], r[1], r[2], `=C${n}-B${n}`], (j) => (j ? { nf: MONEY } : null)); });
        p.row('A7', ['Total income', '=SUM(B5:B6)', '=SUM(C5:C6)', '=C7-B7'], (i) => Object.assign({}, TOTAL, i ? { nf: MONEY } : {}));
        p.row('A9', ['Expenses', 'Planned', 'Actual', 'Difference'], (i) => (i ? H : HL));
        const out = [['Rent or mortgage', 1200, 1200], ['Groceries', 450, 487.35], ['Power and water', 180, 171.2], ['Getting around', 160, 142], ['Phone and internet', 95, 95], ['Insurance', 140, 140], ['Fun', 120, 163.5], ['Savings', 300, 300]];
        out.forEach((r, i) => { const n = 10 + i; p.row('A' + n, [r[0], r[1], r[2], `=B${n}-C${n}`], (j) => (j ? { nf: MONEY } : null)); });
        p.row('A18', ['Total expenses', '=SUM(B10:B17)', '=SUM(C10:C17)', '=B18-C18'], (i) => Object.assign({}, TOTAL, i ? { nf: MONEY } : {}));
        p.row('A20', ['Left over', '=B7-B18', '=C7-C18'], (i) => (i ? { b: true, nf: MONEY, bg: SOFT } : { b: true, bg: SOFT }));
        p.row('A21', ['Share of income spent', '=IF(B7=0,0,B18/B7)', '=IF(C7=0,0,C18/C7)'], (i) => (i ? { nf: '0%' } : null));
        p.rule('D5:D18', { type: 'lt', a: 0, c: '#c0392b', bold: true });
        p.widths({ A: 190, B: 110, C: 110, D: 110 });
        chart(sh, { type: 'column', range: K.parseBox('A9:C17'), x: 560, y: 70, title: 'Planned and actual' });
      }) },

    { id: 'gradebook', name: 'Grade book', sub: 'Students down, assignments across, weighted average and letter grade', words: 'grades marks class students teacher scores school weighted',
      make: () => book('Grade book', 'Grades', (p, sh) => {
        p.title('Grade book', 'Change the names, the points possible and the weights. Averages and letters follow.');
        p.row('A4', ['Student', 'Homework 1', 'Homework 2', 'Quiz 1', 'Project', 'Final test', 'Average', 'Grade'], (i) => (i ? Object.assign({}, H, { wr: true }) : HL));
        p.row('A5', ['Points possible', 20, 20, 50, 100, 100], (i) => ({ bg: SOFT, b: !i }));
        p.row('A6', ['Weight', 0.1, 0.1, 0.2, 0.25, 0.35, '=SUM(B6:F6)'], (i) => ({ bg: SOFT, b: !i, nf: i ? '0%' : null }));
        const marks = [[18, 17, 44, 88, 91], [20, 19, 47, 95, 96], [15, 12, 38, 72, 70], [19, 20, 41, 90, 84], [11, 14, 30, 65, 58], [17, 18, 45, 80, 77], [20, 20, 49, 98, 93], [13, 9, 27, 60, 52]];
        marks.forEach((m, i) => {
          const n = 7 + i;
          p.row('A' + n, ['Student ' + 'ABCDEFGH'[i], ...m, `=(B${n}/B$5*B$6+C${n}/C$5*C$6+D${n}/D$5*D$6+E${n}/E$5*E$6+F${n}/F$5*F$6)/SUM($B$6:$F$6)`, `=IFS(G${n}>=0.9,"A",G${n}>=0.8,"B",G${n}>=0.7,"C",G${n}>=0.6,"D",TRUE,"F")`], (j) => (j === 6 ? { nf: '0.0%', b: true } : j === 7 ? { al: 'c', b: true } : null));
        });
        p.row('A16', ['Class average', ...'BCDEF'.split('').map((c) => `=AVERAGE(${c}7:${c}14)`), '=AVERAGE(G7:G14)'], (i) => Object.assign({}, TOTAL, { nf: i === 6 ? '0.0%' : i ? '0.0' : null }));
        p.row('A17', ['Highest', ...'BCDEF'.split('').map((c) => `=MAX(${c}7:${c}14)`), '=MAX(G7:G14)'], (i) => (i === 6 ? { nf: '0.0%' } : null));
        p.row('A18', ['Lowest', ...'BCDEF'.split('').map((c) => `=MIN(${c}7:${c}14)`), '=MIN(G7:G14)'], (i) => (i === 6 ? { nf: '0.0%' } : null));
        p.rule('G7:G14', { type: 'lt', a: 0.6, bg: BAD });
        p.rule('G7:G14', { type: 'ge', a: 0.9, bg: GOOD });
        p.widths({ A: 150, B: 92, C: 92, D: 80, E: 80, F: 86, G: 86, H: 70 });
        p.heights({ 4: 38 });
        sh.freeze = { r: 6, c: 1 };
      }) },

    { id: 'attendance', name: 'Attendance', sub: 'Mark P, A or L for each day; the counts add themselves', words: 'register roll present absent late class students teacher',
      make: () => book('Attendance', 'Attendance', (p, sh) => {
        const t = today(), days = [];
        for (let d = 1; days.length < 20 && d <= 31; d++) { const w = new Date(t.y, t.m - 1, d); if (w.getMonth() !== t.m - 1) break; if (w.getDay() % 6) days.push(K.serialOf(t.y, t.m, d)); }
        const last = K.colName(days.length), c = (i) => K.colName(days.length + i);
        p.title('Attendance', 'P = present, A = absent, L = late. Click a cell and pick from its list, or just type the letter.');
        p.put('A4', 'Student', HL);
        p.row('B4', days, { b: true, bg: HEAD, c: INK, al: 'c', va: 'm', nf: 'ddd d', wr: true });
        p.row(c(1) + '4', ['Present', 'Absent', 'Late', 'Here'], H);
        for (let i = 0; i < 10; i++) {
          const n = 5 + i, marks = days.map((d, j) => ((i * 7 + j * 3) % 23 === 0 ? 'A' : (i * 5 + j) % 19 === 0 ? 'L' : 'P'));
          p.row('A' + n, ['Student ' + 'ABCDEFGHIJ'[i], ...marks], (j) => (j ? { al: 'c' } : null));
          p.row(c(1) + n, [`=COUNTIF(B${n}:${last}${n},"P")`, `=COUNTIF(B${n}:${last}${n},"A")`, `=COUNTIF(B${n}:${last}${n},"L")`, `=IF(COUNTA(B${n}:${last}${n})=0,"",(${c(1)}${n}+${c(3)}${n})/COUNTA(B${n}:${last}${n}))`], (j) => ({ al: 'c', b: j === 3, nf: j === 3 ? '0%' : null }));
        }
        p.put('A16', 'Present each day', TOTAL);
        days.forEach((d, j) => p.put(K.colName(1 + j) + '16', `=COUNTIF(${K.colName(1 + j)}5:${K.colName(1 + j)}14,"P")`, Object.assign({ al: 'c' }, TOTAL)));
        p.list(`B5:${last}14`, ['P', 'A', 'L']);
        p.rule(`B5:${last}14`, { type: 'eq', a: 'A', bg: BAD });
        p.rule(`B5:${last}14`, { type: 'eq', a: 'L', bg: WARN });
        sh.colW[0] = 140; for (let j = 1; j <= days.length; j++) sh.colW[j] = 44; for (let j = 1; j <= 4; j++) sh.colW[days.length + j] = 70;
        p.heights({ 4: 40 });
        sh.freeze = { r: 4, c: 1 };
      }) },

    { id: 'timetable', name: 'Timetable', sub: 'A class schedule for the week; change the start time and the rest follows', words: 'schedule class week lessons periods school planner',
      make: () => book('Timetable', 'Week', (p, sh) => {
        p.title('Class timetable', 'Change the first start time or the length of a lesson and every time below moves with it.');
        p.row('A3', ['First lesson starts', 8 / 24], (i) => (i ? { nf: 'h:mm AM/PM', bg: SOFT, b: true } : null));
        p.row('A4', ['Length of a lesson', 1 / 24], (i) => (i ? { nf: 'h:mm', bg: SOFT, b: true } : null));
        p.row('A6', ['Starts', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], H);
        const plan = [['Maths', 'Reading', 'Maths', 'Reading', 'Maths'], ['Reading', 'Maths', 'Science', 'Maths', 'Writing'], ['Break', 'Break', 'Break', 'Break', 'Break'], ['Science', 'Writing', 'History', 'Science', 'Art'], ['Lunch', 'Lunch', 'Lunch', 'Lunch', 'Lunch'], ['History', 'Art', 'Sport', 'Music', 'Sport'], ['Music', 'Sport', 'Writing', 'Art', 'Free study']];
        plan.forEach((r, i) => { const n = 7 + i; p.put('A' + n, i ? `=A${n - 1}+$B$4` : '=B3', { nf: 'h:mm AM/PM', b: true, al: 'c', va: 'm' }); p.row('B' + n, r, (j, v) => ({ al: 'c', va: 'm', wr: true, bg: v === 'Break' || v === 'Lunch' ? WARN : null, bb: EDGE, br: EDGE })); sh.rowH[n - 1] = 40; });
        p.row('A15', ['Lessons this week', '=COUNTA(B7:F13)-COUNTIF(B7:F13,"Break")-COUNTIF(B7:F13,"Lunch")'], { b: true });
        p.row('A16', ['The day ends at', '=A13+B4'], (i) => (i ? { nf: 'h:mm AM/PM', b: true } : { b: true }));
        p.widths({ A: 150, B: 120, C: 120, D: 120, E: 120, F: 120 });
        p.heights({ 6: 30 });
      }) },

    { id: 'todo', name: 'To-do list', sub: 'Tasks with a done column, due dates and a count of what is left', words: 'tasks checklist todo done plan chores jobs',
      make: () => book('To-do list', 'To do', (p, sh) => {
        const t = today();
        p.title('To-do list', 'Pick Yes in the Done column when a task is finished.');
        p.row('A3', ['Done so far', '=COUNTIF(A6:A30,"Yes")', 'of', '=COUNTA(B6:B30)'], (i) => ({ b: i !== 2, al: i ? 'c' : null }));
        p.row('A4', ['Progress', '=IF(D3=0,0,B3/D3)'], (i) => (i ? { nf: '0%', b: true } : null));
        p.row('A5', ['Done', 'Task', 'Due', 'Importance', 'Days left', 'Notes'], H);
        const tasks = [['Yes', 'Write the list', -2, 'High'], ['No', 'First task', 1, 'High'], ['No', 'Second task', 3, 'Medium'], ['No', 'Third task', 7, 'Low'], ['No', 'Something for later', 14, 'Low']];
        tasks.forEach((r, i) => { const n = 6 + i; p.row('A' + n, [r[0], r[1], t.serial + r[2], r[3], `=IF(OR(C${n}="",A${n}="Yes"),"",C${n}-TODAY())`], (j) => (j === 0 || j === 3 || j === 4 ? { al: 'c' } : j === 2 ? { nf: DATE } : null)); });
        for (let n = 11; n <= 30; n++) p.put('E' + n, `=IF(OR(C${n}="",A${n}="Yes"),"",C${n}-TODAY())`, { al: 'c' });
        p.look('C11:C30', { nf: DATE }); p.look('A11:A30', { al: 'c' }); p.look('D11:D30', { al: 'c' });
        p.list('A6:A30', ['Yes', 'No']); p.list('D6:D30', ['High', 'Medium', 'Low']);
        p.rule('A6:A30', { type: 'eq', a: 'Yes', bg: GOOD });
        p.rule('E6:E30', { type: 'lt', a: 0, bg: BAD });
        p.rule('D6:D30', { type: 'eq', a: 'High', bold: true });
        p.rule('B4:B4', { type: 'bar', color: '#3aa76d' });
        p.widths({ A: 110, B: 260, C: 100, D: 100, E: 86, F: 240 });
        sh.freeze = { r: 5, c: 0 };
      }) },

    { id: 'invoice', name: 'Invoice', sub: 'A bill for services: lines, subtotal, tax and total', words: 'bill services invoice client charge payment hours rate freelance',
      make: () => book('Invoice', 'Invoice', (p, sh) => {
        const t = today();
        p.put('A1', 'Invoice', { b: true, fs: 22 }); sh.rowH[0] = 40;
        p.put('A2', 'Your name or business', { b: true }); p.put('A3', 'Your address, phone and email', SUB);
        p.row('C2', ['Invoice number', 1001], (i) => (i ? { al: 'r', bg: SOFT } : { b: true, al: 'r' }));
        p.row('C3', ['Date', t.serial], (i) => (i ? { nf: DATE, bg: SOFT } : { b: true, al: 'r' }));
        p.row('C4', ['Pay by', '=D3+30'], (i) => (i ? { nf: DATE } : { b: true, al: 'r' }));
        p.put('A5', 'Bill to', { b: true }); p.put('A6', 'Client name'); p.put('A7', 'Client address', SUB);
        p.row('A9', ['What was done', 'Hours or amount', 'Rate', 'Total'], (i) => (i ? H : HL));
        [['First service', 4, 45], ['Second service', 2.5, 45], ['Materials', 1, 38.5]].forEach((r, i) => { const n = 10 + i; p.row('A' + n, [r[0], r[1], r[2], `=B${n}*C${n}`], (j) => ({ bb: '#c9d1d9', nf: j >= 2 ? MONEY : null })); });
        for (let n = 13; n <= 17; n++) p.row('A' + n, [null, null, null, `=IF(B${n}="","",B${n}*C${n})`], (j) => ({ bb: '#c9d1d9', nf: j >= 2 ? MONEY : null }));
        p.row('C19', ['Subtotal', '=SUM(D10:D17)'], (i) => ({ al: 'r', nf: i ? MONEY : null }));
        p.row('B20', ['Tax rate', 0.08, '=D19*C20'], (i) => (i === 1 ? { nf: '0.0%', bg: SOFT } : { al: 'r', nf: i ? MONEY : null }));
        p.row('C21', ['Total due', '=D19+D20'], (i) => ({ b: true, fs: 13, al: 'r', bt: EDGE, nf: i ? MONEY : null }));
        p.put('A23', 'Thank you. Please pay by the date above.', SUB);
        p.widths({ A: 280, B: 130, C: 120, D: 130 });
        sh.grid = false;
      }) },

    { id: 'mileage', name: 'Mileage and expense log', sub: 'Trips and costs by date, with what to claim and totals by kind', words: 'miles travel expenses claim log car trips receipts costs',
      make: () => book('Mileage and expense log', 'Log', (p, sh) => {
        const t = today();
        p.title('Mileage and expense log', 'Miles are paid at the rate in B3. Check the rate that applies to you and type it there.');
        p.row('A3', ['Paid per mile', 0.7], (i) => (i ? { nf: MONEY, bg: SOFT, b: true } : { b: true }));
        p.row('A5', ['Date', 'What for', 'Kind', 'Miles', 'Cost', 'To claim'], (i) => (i === 1 ? HL : H));
        const rows = [[-9, 'Visit to a client', 'Mileage', 42, null], [-8, 'Lunch at the meeting', 'Meals', null, 18.4], [-6, 'Paper and pens', 'Supplies', null, 27.15], [-3, 'Trip to the workshop', 'Mileage', 118, null], [-3, 'Parking', 'Travel', null, 12], [-1, 'Delivery run', 'Mileage', 23.5, null]];
        rows.forEach((r, i) => { const n = 6 + i; p.row('A' + n, [t.serial + r[0], r[1], r[2], r[3], r[4], `=IF(AND(D${n}="",E${n}=""),"",D${n}*$B$3+E${n})`], (j) => (j === 0 ? { nf: DATE } : j >= 4 ? { nf: MONEY } : j === 2 ? { al: 'c' } : null)); });
        for (let n = 12; n <= 40; n++) p.put('F' + n, `=IF(AND(D${n}="",E${n}=""),"",D${n}*$B$3+E${n})`, { nf: MONEY });
        p.look('A12:A40', { nf: DATE }); p.look('E12:E40', { nf: MONEY }); p.look('C12:C40', { al: 'c' });
        const kinds = ['Mileage', 'Meals', 'Supplies', 'Travel', 'Other'];
        p.list('C6:C40', kinds);
        p.row('H5', ['Kind', 'Total'], H);
        kinds.forEach((k, i) => p.row('H' + (6 + i), [k, `=SUMIF($C$6:$C$40,H${6 + i},$F$6:$F$40)`], (j) => (j ? { nf: MONEY } : null)));
        p.row('H11', ['Everything', '=SUM(F6:F40)'], (i) => Object.assign({}, TOTAL, i ? { nf: MONEY } : {}));
        p.row('H12', ['Miles driven', '=SUM(D6:D40)'], (i) => (i ? { nf: '#,##0.0' } : null));
        p.widths({ A: 96, B: 230, C: 100, D: 76, E: 90, F: 100, G: 30, H: 120, I: 110 });
        sh.freeze = { r: 5, c: 0 };
      }) },

    { id: 'calendar', name: 'Calendar month', sub: 'A month to write in; type any date at the top and the days rearrange', words: 'calendar month planner dates days diary',
      make: () => book('Calendar', 'Month', (p, sh) => {
        p.put('A1', '=DATE(YEAR(TODAY()),MONTH(TODAY()),1)', { b: true, fs: 20, nf: 'mmmm yyyy', va: 'm', al: 'c' }); p.merge('A1:G1'); sh.rowH[0] = 44;
        p.put('A2', 'This shows the month we are in. To show another, click the name above and type a date such as 9/1/2027.', SUB);
        p.row('A3', ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], H); sh.rowH[2] = 28;
        for (let w = 0; w < 6; w++) {
          const n = 4 + w * 2;
          for (let d = 0; d < 7; d++) {
            const k = w * 7 + d + 1, col = K.colName(d), day = `$A$1-WEEKDAY($A$1)+${k}`;
            p.put(col + n, `=IF(MONTH(${day})=MONTH($A$1),${day},"")`, { nf: 'd', b: true, al: 'l', bg: SOFT, bl: EDGE, br: EDGE, bt: EDGE });
            p.put(col + (n + 1), null, { wr: true, va: 't', bl: EDGE, br: EDGE, bb: EDGE });
          }
          sh.rowH[n - 1] = 22; sh.rowH[n] = 62;
        }
        for (let d = 0; d < 7; d++) sh.colW[d] = 124;
        sh.grid = false;
      }) },

    { id: 'packing', name: 'Packing list', sub: 'What to bring, how many, and what is already in the bag', words: 'packing trip travel holiday luggage camping checklist',
      make: () => book('Packing list', 'Packing', (p, sh) => {
        p.title('Packing list', 'Pick Yes in the Packed column as things go into the bag.');
        p.row('A3', ['Packed', '=COUNTIF(D6:D40,"Yes")', 'of', '=COUNTA(A6:A40)'], (i) => ({ b: i !== 2, al: i ? 'c' : null }));
        p.row('A4', ['Things still to pack', '=SUMIF(D6:D40,"<>Yes",C6:C40)'], (i) => ({ b: !!i, al: i ? 'c' : null }));
        p.row('A5', ['Item', 'Kind', 'How many', 'Packed'], (i) => (i ? H : HL));
        const items = [['Shirts', 'Clothes', 4, 'Yes'], ['Trousers', 'Clothes', 2, 'Yes'], ['Socks', 'Clothes', 5, 'No'], ['Jacket', 'Clothes', 1, 'No'], ['Toothbrush', 'Wash bag', 1, 'Yes'], ['Soap', 'Wash bag', 1, 'No'], ['Phone charger', 'Devices', 1, 'No'], ['Book', 'Other', 1, 'No'], ['Tickets and papers', 'Papers', 1, 'No'], ['Snacks', 'Food', 3, 'No']];
        items.forEach((r, i) => p.row('A' + (6 + i), r, (j) => (j >= 2 ? { al: 'c' } : null)));
        p.look('C16:D40', { al: 'c' });
        p.list('D6:D40', ['Yes', 'No']); p.list('B6:B40', ['Clothes', 'Wash bag', 'Devices', 'Papers', 'Food', 'Other']);
        p.rule('D6:D40', { type: 'eq', a: 'Yes', bg: GOOD });
        p.widths({ A: 220, B: 120, C: 96, D: 96 });
        sh.freeze = { r: 5, c: 0 };
      }) },

    { id: 'savings', name: 'Savings goal', sub: 'A target, what has been put aside so far, and how far there is to go', words: 'saving money goal target fund deposits plan',
      make: () => book('Savings goal', 'Savings', (p, sh) => {
        const t = today();
        p.title('Savings goal', 'Type what you are saving for and the amount, then add a line each time you put money aside.');
        p.row('A4', ['Saving for', 'Something worth waiting for'], (i) => (i ? { bg: SOFT } : { b: true }));
        p.row('A5', ['Goal', 2000], (i) => (i ? { nf: MONEY, bg: SOFT, b: true } : { b: true }));
        p.row('A6', ['Saved so far', '=SUM(B12:B60)'], (i) => (i ? { nf: MONEY } : { b: true }));
        p.row('A7', ['Still to go', '=MAX(0,B5-B6)'], (i) => (i ? { nf: MONEY } : { b: true }));
        p.row('A8', ['Progress', '=IF(B5=0,0,MIN(1,B6/B5))'], (i) => (i ? { nf: '0%', b: true } : { b: true }));
        p.row('A9', ['Deposits still needed at this pace', '=IF(COUNT(B12:B60)=0,"",ROUNDUP(B7/AVERAGE(B12:B60),0))'], (i) => (i ? { al: 'r' } : { b: true, wr: true })); sh.rowH[8] = 38;
        p.row('A11', ['Date', 'Put aside', 'Running total'], H);
        [[-70, 150], [-56, 150], [-42, 200], [-28, 120], [-14, 180], [0, 150]].forEach((r, i) => { const n = 12 + i; p.row('A' + n, [t.serial + r[0], r[1], `=IF(B${n}="","",SUM(B$12:B${n}))`], (j) => ({ nf: j ? MONEY : DATE })); });
        for (let n = 18; n <= 60; n++) p.put('C' + n, `=IF(B${n}="","",SUM(B$12:B${n}))`, { nf: MONEY });
        p.look('A18:A60', { nf: DATE }); p.look('B18:B60', { nf: MONEY });
        p.rule('B8:B8', { type: 'bar', color: '#3aa76d' });
        p.widths({ A: 190, B: 190, C: 130 });
        chart(sh, { type: 'area', range: K.parseBox('A11:C17'), x: 560, y: 60, title: 'Growing total', head: true, labels: true });
      }) },
  ];
  T.make = (id) => { const t = T.list.find((x) => x.id === id); try { return t ? t.make() : null; } catch (e) { console.error('starter', id, e); return null; } };
  return T;
})();
