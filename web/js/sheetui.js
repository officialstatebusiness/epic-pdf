'use strict';
// EPIC PDF — the spreadsheet's bars: the header (Home, name, Save, the open workbooks, Undo and Redo), the ribbon
// (Format · Insert · Formulas · Data · View), the sheet tabs, the status bar and the right-click menus. The ribbon
// uses the same class names as the Write ribbon, so every look of the app styles both the same way.

(() => {
  if (!CC.Sheet) return;
  const S = CC.Sheet, X = S._, el = CC.el, K = CC.SheetCalc, B = CC.SheetBook, O = CC.SheetOps, { MAXR, MAXC, isErr } = K;
  const D = () => X.dlg, menu = (e, items) => CC.UI.popMenu(e, items.filter((x) => x !== undefined));
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform), CMD = MAC ? '⌘' : 'Ctrl+';
  let tab = 'format', statT = 0, topSig = '';
  const LINE = '#6b7684';
  // a ribbon button: finishes any typing first, and never takes the cursor away from the grid
  const ok = () => !X.edit || X.commitEdit();
  const tb = (label, fn, title, key) => el('button', Object.assign({ class: 'wbtn', title: title || label, onmousedown: (e) => e.preventDefault(), onclick: (e) => { if (X.book && ok()) fn(e); } }, key ? { 'data-k': key } : {}), label);
  const g = (...kids) => el('div', { class: 'wgroup' }, ...kids);
  const lab = (t) => el('span', { class: 'wlab' }, t);
  const pick = (opts, onPick, title, key) => el('select', Object.assign({ title, onchange: (e) => { const v = e.target.value; e.target.blur(); if (X.book && ok()) onPick(v); X.focusGrid(); } }, key ? { 'data-k': key } : {}), opts.map(([v, l]) => el('option', { value: v }, l)));

  // ---------- changing the look of the selected cells ----------
  // every selected place; a whole column or row stops a little past the data so it stays quick
  const eachSel = (fn) => {
    const sh = X.sh;
    for (const b of X.sel().boxes) {
      const wholeC = b.r1 === 0 && b.r2 >= MAXR - 1, wholeR = b.c1 === 0 && b.c2 >= MAXC - 1;
      const r2 = Math.min(b.r2, Math.max(sh.maxR, b.r1, wholeC ? 199 : 0)), c2 = Math.min(b.c2, Math.max(sh.maxC, b.c1, wholeR ? 25 : 0));
      if ((r2 - b.r1 + 1) * (c2 - b.c1 + 1) > 300000) { const todo = []; B.eachIn(sh, b, (r, c) => { todo.push(r, c); }); for (let i = 0; i < todo.length; i += 2) fn(todo[i], todo[i + 1]); continue; }
      for (let r = b.r1; r <= r2; r++) for (let c = b.c1; c <= c2; c++) fn(r, c);
    }
  };
  const lookAt = () => { const sel = X.sel(), cell = B.get(X.sh, sel.r, sel.c); return (cell && cell.s) || {}; };
  X.format = (patch) => X.act('Format', (book, sh) => { const cur = lookAt(), p = {}; for (const k of Object.keys(patch)) p[k] = patch[k] === 'toggle' ? !cur[k] : patch[k]; eachSel((r, c) => B.setStyle(book, sh, r, c, p)); });
  const decimals = (by) => { const sel = X.sel(), v = B.value(X.book, X.sh, sel.r, sel.c); X.format({ nf: K.nfDecimals(lookAt().nf || '', by, typeof v === 'number' ? v : 0) }); };
  const borders = (kind) => X.act('Borders', (book, sh) => {
    for (const raw of X.sel().boxes) {
      const b = X.bounded(raw);
      if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 300000) { CC.toast('That is a very large area. Select fewer cells for borders.', 4000); continue; }
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) {
        const p = kind === 'none' ? { bt: null, bb: null, bl: null, br: null } : kind === 'all' ? { bt: LINE, bb: LINE, bl: LINE, br: LINE } : {};
        if (kind === 'outside') { if (r === b.r1) p.bt = LINE; if (r === b.r2) p.bb = LINE; if (c === b.c1) p.bl = LINE; if (c === b.c2) p.br = LINE; }
        if (kind === 'bottom' && r === b.r2) p.bb = LINE;
        if (kind === 'top' && r === b.r1) p.bt = LINE;
        if (Object.keys(p).length) B.setStyle(book, sh, r, c, p);
      }
    }
  });
  const mergeToggle = () => { const sh = X.sh, sel = X.sel(), b = X.bounded(X.box()); if (O.mergeAt(sh, sel.r, sel.c)) return X.act('Unmerge', (book) => O.unmerge(book, sh, b)); if (b.r1 === b.r2 && b.c1 === b.c2) return CC.toast('Select two or more cells next to each other, then merge.', 3500); if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) > 50000) return CC.toast('That is too many cells to merge into one.', 3500); X.act('Merge', (book) => O.merge(book, sh, b)); X.selectBox(b, b.r1, b.c1); };
  const painter = () => { if (X.painter) X.painter = null; else { X.painter = O.lift(X.book, X.sh, X.bounded(X.box())); CC.toast('Now click or drag over the cells that should look the same.', 3500); } drawRibbon(); };

  // ---------- rows, columns, panes ----------
  const span = (axis) => { const b = X.box(); return axis === 'row' ? [b.r1, b.r2] : [b.c1, b.c2]; };
  const insert = (axis, after) => { const [a, z] = span(axis), n = z - a + 1; if (n > 5000) return CC.toast(`Select just the ${axis === 'row' ? 'rows' : 'columns'} where the new ones should go.`, 4000); X.act(axis === 'row' ? 'Insert rows' : 'Insert columns', (book, sh) => B.shift(book, sh, axis, after ? z + 1 : a, n)); };
  const remove = (axis) => { const [a, z] = span(axis), n = z - a + 1; if (n > 100000) return CC.toast(`That is the whole sheet. Select just the ${axis === 'row' ? 'rows' : 'columns'} to take out.`, 4500); X.act(axis === 'row' ? 'Delete rows' : 'Delete columns', (book, sh) => B.shift(book, sh, axis, a, -n)); const s = X.sel(); X.select(axis === 'row' ? a : s.r, axis === 'row' ? s.c : a); };
  const hide = (axis) => { const [a, z] = span(axis), name = axis === 'row' ? 'hidR' : 'hidC'; if (z - a > 20000) return CC.toast('Select fewer ' + (axis === 'row' ? 'rows' : 'columns') + ' to hide.', 3500); X.act('Hide', (book, sh) => { const next = Object.assign({}, sh[name]); for (let i = a; i <= z; i++) next[i] = 1; B.setProp(book, sh, name, next); }); };
  const unhide = (axis) => { const [a, z] = span(axis), name = axis === 'row' ? 'hidR' : 'hidC'; X.act('Show', (book, sh) => { const next = {}; for (const k of Object.keys(sh[name])) if (+k < a - 1 || +k > z + 1) next[k] = 1; B.setProp(book, sh, name, next); }); };
  const unhideAll = () => X.act('Show everything hidden', (book, sh) => { B.setProp(book, sh, 'hidR', {}); B.setProp(book, sh, 'hidC', {}); });
  const freeze = (r, c) => {
    const G = X.G, sh = X.sh;
    if (G && (X.axis(sh, true).pos(r) > (G.H - G.hh) * 0.7 || X.axis(sh, false).pos(c) > (G.W - G.hw) * 0.7)) return CC.toast('That would keep more in place than fits on the screen. Pick a cell nearer the top left.', 5000);
    X.act(r || c ? 'Freeze' : 'Unfreeze', (book) => B.setProp(book, sh, 'freeze', { r, c }));
    X.scrollTo(0, 0);
  };
  const freezeMenu = (e) => { const s = X.sel(), f = X.sh.freeze; menu(e.currentTarget, [['Keep the first row in view', () => freeze(1, 0)], ['Keep the first column in view', () => freeze(0, 1)], [`Keep everything above and left of ${K.addr(s.r, s.c)} in view`, () => freeze(s.r, s.c)], f.r || f.c ? null : undefined, f.r || f.c ? ['Let everything scroll again', () => freeze(0, 0)] : undefined]); };
  X.fillDir = (dir) => { const sh = X.sh, b = X.bounded(X.box()); if (dir === 'down' ? b.r2 === b.r1 : b.c2 === b.c1) return CC.toast(dir === 'down' ? 'Select the cell to copy and the cells below it, then fill down.' : 'Select the cell to copy and the cells to its right, then fill right.', 4000); const src = dir === 'down' ? { r1: b.r1, c1: b.c1, r2: b.r1, c2: b.c2 } : { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c1 }; X.act('Fill', (book) => { const block = O.lift(book, sh, src); O.drop(book, sh, b, block, 'all'); }); };

  // ---------- quick sums ----------
  X.quickTotal = (fn) => {
    const sh = X.sh, list = O.quickTotal(X.book, sh, X.bounded(X.box()));
    if (!list.length) return CC.toast('Click the empty cell under a column of numbers (or at the end of a row), then press this again.', 5000);
    X.act('Quick total', (book) => { for (const t of list) { const old = B.get(sh, t.r, t.c); B.setFormula(book, sh, t.r, t.c, fn && fn !== 'SUM' ? t.f.replace(/^SUM\(/, fn + '(') : t.f); if (old && old.s) B.setStyle(book, sh, t.r, t.c, old.s); } });
    X.select(list[0].r, list[0].c); if (list.length > 1) X.select(list[list.length - 1].r, list[list.length - 1].c, { extend: true });
  };
  const today = () => X.act('Today', (book, sh) => { const s = X.sel(); B.setInput(book, sh, s.r, s.c, K.format(Math.floor(K.nowSerial()), 'm/d/yyyy')); });

  // ---------- the header ----------
  const goHome = async () => { await S.close(); if (CC.Start && CC.Start.show) CC.Start.show(true); };
  const fileMenu = (e) => menu(e.currentTarget, [['New spreadsheet…', X.newDialog, CMD + 'N'], ['Open…', X.openDialog, CMD + 'O'], null, ['Save', () => X.save(false), CMD + 'S'], ['Save as… (EPIC, XLSX, CSV, TSV)', () => X.save(true)], null, ['Print or make a PDF…', () => D().print(), CMD + 'P']]);
  const stateText = (b) => (b.changed ? 'Edited' : b.path ? 'Saved' : '');
  const drawTop = () => {
    const top = X.parts && X.parts.top, book = X.book;
    if (!top) return;
    const sig = X.books.map((b) => b.id + '\u0001' + b.name).join('\u0002') + '\u0003' + (book ? book.id : '');
    if (sig !== topSig || !top.firstChild) {
      topSig = sig; top.textContent = '';
      const name = el('input', { class: 'sh-name no-t', value: book ? book.name : '', title: 'The name of this spreadsheet. Click to change it.', spellcheck: 'false', onchange: (e) => { const v = CC.safeName(e.target.value).slice(0, 120); if (!X.book) return; if (v && v !== X.book.name) { X.book.name = v; X.touched(); X.keepIndex(); } else e.target.value = X.book.name; } });
      name._enter = () => name.blur();
      const hb = (label, fn, title, cls) => el('button', { class: 'sh-hb pe-menu ' + (cls || ''), title, onmousedown: (e) => e.preventDefault(), onclick: (e) => { if (ok()) fn(e); } }, label);
      top.append(
        hb('⌂ Home', goHome, 'Back to the start screen. Your spreadsheets stay as they are and come back next time.', 'sh-home'),
        hb('File ▾', fileMenu, 'New, open, save as, print, PDF'),
        name, hb('Save', () => X.save(false), `Save to a file (${CMD}S)`, 'sh-save'), el('span', { class: 'sh-state' }),
        el('div', { class: 'sh-chips' }, X.books.map((b) => el('div', { class: 'sh-chip' + (b === book ? ' on' : ''), title: b.path || b.name },
          el('button', { class: 'sh-chip-name no-t', title: b === book ? 'The spreadsheet you are looking at' : 'Show this spreadsheet', onmousedown: (e) => e.preventDefault(), onclick: () => { if (b !== X.book) X.show(b); } }, b.name),
          el('button', { class: 'sh-chip-x', title: 'Close this spreadsheet', onmousedown: (e) => e.preventDefault(), onclick: () => X.closeBook(b) }, '×')))),
        hb('+', X.newDialog, 'Start another spreadsheet', 'sh-plus'),
        el('span', { class: 'spacer' }),
        hb('↶ Undo', X.undo, `Take back the last change (${CMD}Z)`, 'sh-undo'), hb('↷ Redo', X.redo, `Do it again (${MAC ? '⇧⌘Z' : 'Ctrl+Y'})`, 'sh-redo'));
    }
    if (!book) return;
    const chips = top.querySelector('.sh-chips'), mine = chips && chips.querySelector('.sh-chip.on');       // keep the open one in sight when there are many
    if (mine && (mine.offsetLeft < chips.scrollLeft || mine.offsetLeft + mine.offsetWidth > chips.scrollLeft + chips.clientWidth)) chips.scrollLeft = Math.max(0, mine.offsetLeft - (chips.clientWidth - mine.offsetWidth) / 2);
    const st = top.querySelector('.sh-state');
    st.textContent = stateText(book); st.classList.toggle('dirty', !!book.changed);
    st.title = book.changed ? 'Your changes are kept safe on this computer as you work. Press Save to put them in a file.' : book.path ? 'Everything is in the file ' + book.path : '';
    top.querySelector('.sh-undo').disabled = !book.undo.length; top.querySelector('.sh-redo').disabled = !book.redo.length;
  };

  // ---------- the ribbon ----------
  const NF = [['', 'General'], ['0.00', 'Number'], ['#,##0', 'Thousands'], ['$#,##0.00', 'Currency'], ['0%', 'Percent'], ['m/d/yyyy', 'Date'], ['mmmm d, yyyy', 'Long date'], ['h:mm AM/PM', 'Time'], ['@', 'Plain text']];
  const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];
  const colorBtn = (glyph, title, key, none) => { const b = tb(el('span', { class: 'sh-ink' }, glyph, el('i')), (e) => X.pop.color(e.currentTarget, lookAt()[key] || null, (c) => X.format({ [key]: c }), none), title, 'c-' + key); return b; };
  const chartMenu = (e) => menu(e.currentTarget, CC.SheetChart.TYPES.map((t) => [t[1], () => X.charts.add(t[0])]));
  const TABS = [['format', 'Format'], ['insert', 'Insert'], ['formulas', 'Formulas'], ['data', 'Data'], ['view', 'View']];
  const BARS = {
    format: () => [
      g(tb('Paste', () => X.paste('all'), `Paste (${CMD}V)`), tb('▾', (e) => menu(e.currentTarget, [['Paste', () => X.paste('all')], ['Paste the answers only (no formulas)', () => X.paste('values')], ['Paste the look only', () => X.paste('formats')], ['Paste the formulas only', () => X.paste('formulas')]]), 'More ways to paste'), tb('Cut', () => X.copy(true), `Cut (${CMD}X)`), tb('Copy', () => X.copy(false), `Copy (${CMD}C)`), tb('Copy look', painter, 'Copy the look of the selected cells, then click the cells that should look the same', 'painter')),
      g(pick(SIZES.map((s) => [s, s]), (v) => X.format({ fs: +v === 11 ? null : +v }), 'Text size', 'fs'), tb(el('b', {}, 'B'), () => X.format({ b: 'toggle' }), `Bold (${CMD}B)`, 'b'), tb(el('i', {}, 'I'), () => X.format({ i: 'toggle' }), `Italic (${CMD}I)`, 'i'), tb(el('u', {}, 'U'), () => X.format({ u: 'toggle' }), `Underline (${CMD}U)`, 'u'), tb(el('s', {}, 'S'), () => X.format({ st: 'toggle' }), 'Strike through', 'st'), colorBtn('A', 'Text colour', 'c', 'Automatic'), colorBtn('▰', 'Fill colour (the cell\'s background)', 'bg', 'No fill')),
      g(tb('⇤', () => X.format({ al: 'l' }), 'Line up on the left', 'al-l'), tb('↔', () => X.format({ al: 'c' }), 'Centre', 'al-c'), tb('⇥', () => X.format({ al: 'r' }), 'Line up on the right', 'al-r'), tb('⤒', () => X.format({ va: 't' }), 'Top of the cell', 'va-t'), tb('↕', () => X.format({ va: 'm' }), 'Middle of the cell', 'va-m'), tb('⤓', () => X.format({ va: 'b' }), 'Bottom of the cell (the usual place)', 'va-b'), tb('↵ Wrap', () => { X.format({ wr: 'toggle' }); const b = X.bounded(X.box()); for (let r = b.r1; r <= Math.min(b.r2, b.r1 + 500); r++) X.fitRow(X.sh, r); X.draw(); }, 'Wrap long text onto more lines inside the cell', 'wr')),
      g(pick(NF, (v) => X.format({ nf: v || null }), 'How numbers and dates are shown', 'nf'), tb('$', () => X.format({ nf: '$#,##0.00' }), 'Currency'), tb('%', () => X.format({ nf: '0%' }), 'Percent'), tb(',', () => X.format({ nf: '#,##0' }), 'Thousands separator'), tb('.0←', () => decimals(1), 'Show one more decimal place'), tb('.0→', () => decimals(-1), 'Show one less decimal place')),
      g(tb('▦ Borders', (e) => menu(e.currentTarget, [['All the lines', () => borders('all')], ['Around the outside', () => borders('outside')], ['Along the bottom', () => borders('bottom')], ['Along the top', () => borders('top')], null, ['No borders', () => borders('none')]]), 'Lines around the selected cells'), tb('⊞ Merge', mergeToggle, 'Join the selected cells into one, or split a joined cell again', 'merge'), tb('⌫ Clear look', () => X.clearSel('formats'), 'Take away colours, sizes, borders and number formats; what is typed stays')),
    ],
    insert: () => [
      g(lab('Rows'), tb('↑ Above', () => insert('row', false), 'Put new rows above the selected ones'), tb('↓ Below', () => insert('row', true), 'Put new rows below the selected ones'), tb('✕ Delete', () => remove('row'), 'Take the selected rows out; formulas that pointed at them are adjusted')),
      g(lab('Columns'), tb('← Left', () => insert('col', false), 'Put new columns to the left of the selected ones'), tb('→ Right', () => insert('col', true), 'Put new columns to the right of the selected ones'), tb('✕ Delete', () => remove('col'), 'Take the selected columns out; formulas that pointed at them are adjusted')),
      g(lab('Chart'), tb('▮ Column', () => X.charts.add('column'), 'A column chart of the selected numbers'), tb('〜 Line', () => X.charts.add('line'), 'A line chart of the selected numbers'), tb('◔ Pie', () => X.charts.add('pie'), 'A pie chart of the selected numbers'), tb('More ▾', chartMenu, 'Bar, stacked, area, doughnut, scatter')),
      g(tb('✎ Note', () => D().note(), 'Add a note to this cell, or change it'), tb('▾ List', () => D().valid(), 'Make these cells a drop-down list of choices'), tb('Today', today, `Put today's date in the cell (${CMD};)`), tb('fx Function', () => D().functions(), 'Pick a function from a list')),
    ],
    formulas: () => [
      g(tb('Σ Quick total', () => X.quickTotal('SUM'), `Add up the numbers above or beside the cursor (${MAC ? '⌥=' : 'Alt+='})`), tb('Average', () => X.quickTotal('AVERAGE'), 'The average of the numbers above or beside'), tb('Count', () => X.quickTotal('COUNT'), 'How many numbers there are above or beside'), tb('Largest', () => X.quickTotal('MAX'), 'The largest of the numbers above or beside'), tb('Smallest', () => X.quickTotal('MIN'), 'The smallest of the numbers above or beside')),
      g(tb('fx All functions', () => D().functions(), 'Every function, with a plain description and an example'), tb('? Explain this formula', () => D().explain(), 'Shows, piece by piece, how the selected cell gets its answer')),
      g(tb('Show formulas', () => { X.showF = !X.showF; drawRibbon(); X.drawNow(); }, 'Show the formulas in the cells instead of their answers', 'showf'), tb('Work out again', () => { B.calc(X.book, true); X.charts.redraw(); X.sync(); }, 'Work every formula out again (TODAY, NOW and RAND change)')),
      g(tb('Fill down', () => X.fillDir('down'), `Copy the top cell of the selection into the cells below (${CMD}D)`), tb('Fill right', () => X.fillDir('right'), `Copy the left cell of the selection into the cells to its right (${CMD}R)`)),
    ],
    data: () => [
      g(tb('A→Z', () => D().sortQuick(false), 'Sort the table by this column: A to Z, smallest first'), tb('Z→A', () => D().sortQuick(true), 'Sort the table by this column: Z to A, largest first'), tb('Sort…', () => D().sort(), 'Sort by one, two or three columns')),
      g(tb('▽ Filter', () => D().filterToggle(), 'Put a small arrow on each heading to choose which rows show', 'filter'), tb('Show all', () => { const sh = X.sh; if (sh.filter) X.act('Show all rows', (book) => { B.setProp(book, sh, 'filter', Object.assign({}, sh.filter, { cols: {} })); O.applyFilter(book, sh); }); }, 'Show every row again; the arrows stay')),
      g(tb('Find', () => D().find(false), `Find text on this sheet (${CMD}F)`), tb('Replace', () => D().find(true), `Find text and put something else in its place (${CMD}H)`)),
      g(tb('Remove repeats', () => D().dedupe(), 'Take out rows that repeat an earlier row'), tb('Text to columns', () => D().split(), 'Cut each selected cell into pieces at a comma, tab or other mark')),
      g(tb('Colour rules', () => D().rules(), 'Colour cells by what is in them: above a number, top ten, colour scales, bars'), tb('Clear rules', () => D().rulesClear(), 'Take every colour rule off this sheet'), tb('▾ List', () => D().valid(), 'Make these cells a drop-down list of choices'), tb('✎ Note', () => D().note(), 'Add a note to this cell, or change it')),
    ],
    view: () => [
      g(tb('Freeze ▾', freezeMenu, 'Keep headings in view while the rest scrolls', 'freeze')),
      g(lab('Hide'), tb('Rows', () => hide('row'), 'Hide the selected rows'), tb('Columns', () => hide('col'), 'Hide the selected columns'), tb('Show hidden', (e) => menu(e.currentTarget, [['Show hidden rows in the selection', () => unhide('row')], ['Show hidden columns in the selection', () => unhide('col')], null, ['Show everything hidden on this sheet', unhideAll]]), 'Bring hidden rows or columns back')),
      g(lab('Fit'), tb('Column', () => { const b = X.box(), list = []; for (let c = b.c1; c <= Math.min(b.c2, b.c1 + 200, Math.max(X.sh.maxC, b.c1)); c++) list.push(c); X.fitCols(list); }, 'Make the selected columns as wide as their longest entry (or double-click the edge of a column letter)'), tb('Row', () => { const b = X.box(), list = []; for (let r = b.r1; r <= Math.min(b.r2, b.r1 + 2000, Math.max(X.sh.maxR, b.r1)); r++) list.push(r); X.fitRows(list); }, 'Set the selected rows back to the height their text needs')),
      g(tb('Grid lines', () => X.act('Grid lines', (book, sh) => B.setProp(book, sh, 'grid', sh.grid === false)), 'Show or hide the faint lines between cells', 'grid'), tb('Show formulas', () => { X.showF = !X.showF; drawRibbon(); X.drawNow(); }, 'Show the formulas in the cells instead of their answers', 'showf')),
      g(lab('Zoom'), tb('−', () => X.setZoom((X.book.zoom || 1) - 0.1), 'Smaller'), tb('100%', () => X.setZoom(1), 'Normal size'), tb('+', () => X.setZoom((X.book.zoom || 1) + 0.1), 'Larger')),
      g(tb('Print or PDF…', () => D().print(), 'Print this spreadsheet or save it as a PDF')),
    ],
  };
  const drawRibbon = () => {
    const r = X.parts && X.parts.ribbon;
    if (!r) return;
    r.textContent = '';
    r.appendChild(el('div', { class: 'w-tabs' }, TABS.map(([k, l]) => el('button', { class: tab === k ? 'on' : '', title: l + ' tools', onmousedown: (e) => e.preventDefault(), onclick: () => { tab = k; drawRibbon(); } }, l))));
    r.appendChild(el('div', { class: 'w-bar' }, BARS[tab]()));
    marks();
  };
  // which buttons are lit and what the boxes say follows the selected cell
  const marks = () => {
    const r = X.parts && X.parts.ribbon;
    if (!r || !X.book) return;
    const s = lookAt(), sh = X.sh, sel = X.sel(), al = s.al || '', va = s.va || 'b';
    const on = { b: !!s.b, i: !!s.i, u: !!s.u, st: !!s.st, wr: !!s.wr, 'al-l': al === 'l', 'al-c': al === 'c', 'al-r': al === 'r', 'va-t': va === 't', 'va-m': va === 'm', 'va-b': s.va === 'b', merge: !!O.mergeAt(sh, sel.r, sel.c), painter: !!X.painter, showf: X.showF, filter: !!sh.filter, grid: sh.grid !== false, freeze: !!(sh.freeze.r || sh.freeze.c) };
    for (const b of r.querySelectorAll('[data-k]')) {
      const k = b.dataset.k;
      if (k in on) b.classList.toggle('on', on[k]);
      else if (k === 'fs') { if (b !== document.activeElement) b.value = String(s.fs || 11); }
      else if (k === 'nf') { if (b !== document.activeElement) { const kind = K.formatKind(s.nf || ''), nf = s.nf || ''; b.value = NF.some((o) => o[0] === nf) ? nf : kind === 'number' ? (nf.includes(',') ? '#,##0' : '0.00') : kind === 'currency' ? '$#,##0.00' : kind === 'percent' ? '0%' : kind === 'date' ? 'm/d/yyyy' : kind === 'time' ? 'h:mm AM/PM' : kind === 'text' ? '@' : ''; } }
      else if (k === 'c-c' || k === 'c-bg') { const i = b.querySelector('.sh-ink i'); if (i) i.style.background = s[k.slice(2)] || 'transparent'; }
    }
  };

  // ---------- sheet tabs ----------
  const renameSheet = async (sh) => { const v = await CC.UI.prompt('Name of this sheet', sh.name); if (v == null || !X.book || !X.book.sheets.includes(sh)) return; let done = true; X.act('Rename sheet', (book) => { done = B.renameSheet(book, sh, v); }); if (!done) CC.toast('Another sheet already has that name, or the name is empty.', 4000); drawTabs(); };
  const addSheet = () => { X.act('Add sheet', (book) => { B.addSheet(book, 'Sheet' + (book.sheets.length + 1), book.active + 1); }); X.charts.rebuild(); drawTabs(); X.sync(); };
  const deleteSheet = async (sh) => {
    if (X.book.sheets.length < 2) return CC.toast('A spreadsheet needs at least one sheet.', 3000);
    if (sh.cells.size && !(await CC.UI.modal(`Delete the sheet “${sh.name}”?`, el('p', { class: 'hint' }, 'Formulas on other sheets that use it will show #REF!. Undo brings it back.'), [['Cancel', null], ['Delete', 'ok', 'accent']]))) return;
    if (!X.book || !X.book.sheets.includes(sh)) return;
    X.act('Delete sheet', (book) => B.removeSheet(book, sh)); X.charts.rebuild(); drawTabs(); X.sync();
  };
  const tabMenu = (sh, i, e) => menu(e, [['Rename…', () => renameSheet(sh)], ['Make a copy', () => { X.act('Copy sheet', (book) => B.copySheet(book, sh)); X.charts.rebuild(); drawTabs(); X.sync(); }], ['Tab colour…', () => X.pop.color(e, sh.color || null, (c) => { X.act('Tab colour', (book) => B.setProp(book, sh, 'color', c || null)); drawTabs(); }, 'No colour')], null,
    i > 0 ? ['Move left', () => { X.act('Move sheet', (book) => B.moveSheet(book, sh, i - 1)); drawTabs(); X.sync(); }] : undefined, i < X.book.sheets.length - 1 ? ['Move right', () => { X.act('Move sheet', (book) => B.moveSheet(book, sh, i + 1)); drawTabs(); X.sync(); }] : undefined, null, ['Delete', () => deleteSheet(sh)]]);
  const drawTabs = () => {
    const t = X.parts && X.parts.tabs, book = X.book;
    if (!t) return;
    t.textContent = '';
    if (!book) return;
    t.append(el('button', { class: 'sh-tab-add', title: 'Add a sheet', onmousedown: (e) => e.preventDefault(), onclick: () => { if (ok()) addSheet(); } }, '+'),
      ...book.sheets.map((sh, i) => el('button', { class: 'sh-tab no-t' + (i === book.active ? ' on' : ''), title: 'Double-click to rename. Right-click for more.', style: sh.color ? { boxShadow: `inset 0 -3px 0 ${sh.color}` } : {}, onmousedown: (e) => e.preventDefault(), onclick: () => { if (i !== X.book.active) X.goSheet(i); }, ondblclick: () => { if (ok()) renameSheet(sh); }, oncontextmenu: (e) => { e.preventDefault(); if (ok()) tabMenu(sh, i, e); } }, sh.name)));
    const onEl = t.querySelector('.sh-tab.on'); if (onEl && onEl.scrollIntoView) onEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  // ---------- status bar ----------
  const buildStatus = () => {
    const st = X.parts.status;
    st.textContent = '';
    const zoom = el('input', { type: 'range', class: 'sh-zoom', min: 50, max: 200, step: 10, value: 100, title: 'Zoom', oninput: (e) => X.book && X.setZoom(+e.target.value / 100), onchange: (e) => { e.target.blur(); X.focusGrid(); } });
    st.append(el('span', { class: 'sh-says' }), el('span', { class: 'sh-stats no-t' }), el('button', { class: 'sh-zb', title: 'Smaller', onclick: () => X.book && X.setZoom((X.book.zoom || 1) - 0.1) }, '−'), zoom, el('button', { class: 'sh-zb', title: 'Larger', onclick: () => X.book && X.setZoom((X.book.zoom || 1) + 0.1) }, '+'), el('button', { class: 'sh-zpct no-t', title: 'Back to 100%', onclick: () => X.book && X.setZoom(1) }, '100%'));
  };
  const stats = () => {
    statT = 0;
    const st = X.parts && X.parts.status;
    if (!st || !X.book) return;
    const sh = X.sh, sel = X.sel(), s = O.stats(X.book, sh, sel.boxes), out = st.querySelector('.sh-stats');
    const cell = B.get(sh, sel.r, sel.c), nf = cell && cell.s && cell.s.nf, kind = K.formatKind(nf || ''), w = (v) => (/^(currency|percent|date|time)$/.test(kind) ? K.format(v, nf) : (Math.round(v * 1e6) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 4 }));
    out.textContent = '';
    if (s.count > 1) { const parts = s.n > 0 ? [['Sum', kind === 'date' ? null : w(s.sum)], ['Average', w(s.avg)], ['Count', s.count], ['Min', w(s.min)], ['Max', w(s.max)]] : [['Count', s.count]]; for (const [k, v] of parts) if (v != null) out.append(el('span', {}, el('i', {}, k + ' '), el('b', {}, String(v)))); }
  };
  const status = () => {
    const st = X.parts && X.parts.status;
    if (!st || !X.book) return;
    const sh = X.sh, sel = X.sel(), cell = B.get(sh, sel.r, sel.c), v = cell ? B.value(X.book, sh, sel.r, sel.c) : null, says = st.querySelector('.sh-says');
    // friendly words for an error value, a note, or a hint while a look is being copied
    says.textContent = isErr(v) ? `${v.code}  ${K.ERRTEXT[v.code] || ''}` : X.painter ? 'Click or drag over the cells that should get the copied look. Esc to stop.' : cell && cell.n ? 'Note: ' + cell.n : sh.filter && Object.keys(sh.filter.cols).length ? `Filtered: ${Object.keys(sh.filtR).length} rows are hidden.` : '';
    says.classList.toggle('warn', isErr(v));
    const z = Math.round((X.book.zoom || 1) * 100), zi = st.querySelector('.sh-zoom');
    if (zi !== document.activeElement) zi.value = z;
    st.querySelector('.sh-zpct').textContent = z + '%';
    clearTimeout(statT); statT = 0;
    let area = 0; for (const b of sel.boxes) { const u = X.bounded(b); area += (u.r2 - u.r1 + 1) * (u.c2 - u.c1 + 1); }
    if (area > 40000) statT = setTimeout(stats, 140); else stats();
  };

  // ---------- right-click menus ----------
  const gridMenu = (area, hit, e) => {
    const sel = X.sel(), sh = X.sh, cell = B.get(sh, sel.r, sel.c), base = [['Cut', () => X.copy(true), CMD + 'X'], ['Copy', () => X.copy(false), CMD + 'C'], ['Paste', () => X.paste('all'), CMD + 'V'], ['Paste the answers only', () => X.paste('values')], ['Paste the look only', () => X.paste('formats')], null];
    if (area === 'col') return menu(e, [...base, ['Insert columns to the left', () => insert('col', false)], ['Insert columns to the right', () => insert('col', true)], ['Delete these columns', () => remove('col')], null, ['Hide', () => hide('col')], ['Show hidden columns', () => unhide('col')], ['Make as wide as the longest entry', () => { const b = X.box(), list = []; for (let c = b.c1; c <= Math.min(b.c2, b.c1 + 200); c++) list.push(c); X.fitCols(list); }], null, ['Sort the table A → Z by this column', () => D().sortQuick(false)], ['Sort the table Z → A by this column', () => D().sortQuick(true)], ['Clear what is in them', () => X.clearSel('values')]]);
    if (area === 'row') return menu(e, [...base, ['Insert rows above', () => insert('row', false)], ['Insert rows below', () => insert('row', true)], ['Delete these rows', () => remove('row')], null, ['Hide', () => hide('row')], ['Show hidden rows', () => unhide('row')], ['Set the height the text needs', () => { const b = X.box(), list = []; for (let r = b.r1; r <= Math.min(b.r2, b.r1 + 2000); r++) list.push(r); X.fitRows(list); }], null, ['Clear what is in them', () => X.clearSel('values')]]);
    if (area === 'corner') return menu(e, [['Select everything', () => X.selectBox({ r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, sel.r, sel.c), CMD + 'A'], ['Show everything hidden', unhideAll]]);
    menu(e, [...base, ['Insert a row above', () => insert('row', false)], ['Insert a column to the left', () => insert('col', false)], ['Delete the row', () => remove('row')], ['Delete the column', () => remove('col')], null,
      ['Clear what is typed', () => X.clearSel('values'), 'Del'], ['Clear the look', () => X.clearSel('formats')], [cell && cell.n ? 'Change the note…' : 'Add a note…', () => D().note()], cell && cell.n ? ['Delete the note', () => X.act('Note', (book) => B.setNote(book, sh, sel.r, sel.c, ''))] : undefined, null,
      ['Sort the table A → Z by this column', () => D().sortQuick(false)], ['Sort the table Z → A by this column', () => D().sortQuick(true)], cell && cell.f != null ? ['Explain this formula', () => D().explain()] : undefined, ['Chart of these cells', () => X.charts.add('column')]]);
  };

  // ---------- wiring ----------
  X.buildUi = () => {
    topSig = ''; tab = 'format';
    Object.assign(X.ui, { top: drawTop, ribbon: drawRibbon, tabs: drawTabs, status, marks, starters: (first) => D().starters(first),
      menu: (kind, arg, e) => (kind === 'filter' ? D().filterMenu(arg, e) : kind === 'valid' ? D().validMenu(arg, e) : gridMenu(kind, arg, e)) });
    buildStatus(); drawRibbon();
  };
  X.freeUi = () => { clearTimeout(statT); statT = 0; topSig = ''; if (X.dlg) X.dlg.free(); if (CC.UI && CC.UI.closePop) CC.UI.closePop(); };
})();
