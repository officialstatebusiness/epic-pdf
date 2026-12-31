// built by tests/v211 (22 Dec): the spreadsheet's own screen test (tests/sheet/uitest.js) inside the real app engine
const slp0 = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 80 && !(CC.E && CC.E.doc); i++) await slp0(100);
const errs0 = []; window.addEventListener('error', (e) => { if (!/ResizeObserver loop/.test(e.message)) errs0.push(String(e.message).slice(0, 160)); }); window.addEventListener('unhandledrejection', (e) => errs0.push('rejection: ' + String((e.reason && e.reason.message) || e.reason).slice(0, 160)));
await CC.Sheet.open({ template: 'blank' }); await slp0(1200);
// Test page only (dev.html?test=1): drives the spreadsheet section the way a person would (its buttons, dialogs
// and menus) and checks what the workbook holds afterwards. Nothing is downloaded: saving is caught in memory.
// The result is on window.SHEET_TEST = { pass, fail, lines } and in the console.
window.runSheetTests = async () => {
  const S = CC.Sheet, X = S._, B = CC.SheetBook, O = CC.SheetOps, K = CC.SheetCalc, IO = CC.SheetIO;
  const lines = []; let pass = 0, fail = 0;
  const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; lines.push('FAIL ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } };
  const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
  const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const T = (r, c) => B.text(X.book, X.sh, r, c), F = (r, c) => B.input(X.sh, r, c), ST = (r, c) => { const x = B.get(X.sh, r, c); return (x && x.s) || {}; };
  const ribbon = (tab) => [...document.querySelectorAll('.sh-ribbon .w-tabs button')].find((b) => b.textContent === tab).click();
  const press = (title) => { const b = [...document.querySelectorAll('.sh-ribbon .wbtn, .sh-top button')].find((x) => x.title.startsWith(title)); if (!b) throw new Error('no button: ' + title); b.click(); };
  const modal = () => document.querySelector('.modal-back .modal');
  const mbtn = (label) => [...modal().querySelectorAll('.modal-actions button')].find((b) => b.textContent.trim() === label).click();
  const menuPick = (label) => { const b = [...document.querySelectorAll('.pop.menu button')].find((x) => x.textContent.startsWith(label)); if (!b) throw new Error('no menu item: ' + label); b.click(); };
  const key = (k, o = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)));
  const type = (text) => { const ed = X.parts.editor; ed.focus(); for (const ch of text) { key(ch); ed.value += ch; ed.dispatchEvent(new Event('input', { bubbles: true })); } };
  // a real pointer event on the grid, at the middle of a cell (or dx, dy from its right-bottom corner when corner is true)
  const at = (r, c, corner) => { const q = X.parts.stage.getBoundingClientRect(), G = X.G, z = G.z; return corner ? { clientX: q.left + G.xe(c) * z, clientY: q.top + G.ye(r) * z } : { clientX: q.left + (G.x(c) + G.xe(c)) / 2 * z, clientY: q.top + (G.y(r) + G.ye(r)) / 2 * z }; };
  const mouse = (kind, r, c, o = {}) => X.parts.cv.dispatchEvent(new PointerEvent(kind, Object.assign({ bubbles: true, cancelable: true, button: 0, buttons: kind === 'pointerup' ? 0 : 1, pointerId: 1, isPrimary: true }, at(r, c, o.corner), o)));
  const put = (rows, r0 = 0, c0 = 0) => X.act('test data', (book, sh) => rows.forEach((row, r) => row.forEach((v, c) => { if (v != null) B.setInput(book, sh, r0 + r, c0 + c, String(v)); })));
  const group = async (name, fn) => { const f0 = fail; try { await fn(); } catch (e) { fail++; lines.push('FAIL ' + name + ' threw ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); } lines.push((fail === f0 ? 'ok   ' : 'BAD  ') + name); const m = document.querySelector('.modal-back'); if (m) { fail++; lines.push('FAIL ' + name + ' left a dialog open'); key('Escape'); await tick(); } };

  // saving never reaches the disk here
  const saves = [];
  const realAsk = CC.Save.ask, realPut = CC.Save.put;
  let nextFmt = 'epicsheet';
  CC.Save.ask = async (o) => ({ name: o.name, fmt: nextFmt, place: null });
  CC.Save.put = async (o) => { saves.push(o); return o.name; };

  if (!S.isOpen()) await S.open({ ask: false });
  await S.newBook('blank');

  await group('typing, Enter, Tab, Escape, F2', async () => {
    X.select(0, 0); type('12'); key('Enter'); eq('typed number', B.value(X.book, X.sh, 0, 0), 12); eq('Enter moves down', [X.sel().r, X.sel().c], [1, 0]);
    type('hello'); key('Tab'); eq('typed text', T(1, 0), 'hello'); eq('Tab moves right', [X.sel().r, X.sel().c], [1, 1]);
    type('zzz'); key('Escape'); eq('Escape cancels', T(1, 1), '');
    X.select(0, 0); key('F2'); ok('F2 edits in place', !!X.edit && X.parts.editor.value === '12'); key('Escape');
    X.select(0, 1); type('=a1*2'); key('Enter'); eq('formula result', T(0, 1), '24'); eq('formula text is tidied', F(0, 1), '=A1*2');
    X.select(0, 2); type('=sum(a1,b1'); key('Enter'); eq('missing bracket is closed', F(0, 2), '=SUM(A1,B1)');
    X.select(0, 3); type('50%'); key('Enter'); eq('percent typed', [B.value(X.book, X.sh, 0, 3), T(0, 3)], [0.5, '50%']);
    X.select(0, 4); type('3/14/2026'); key('Enter'); eq('date typed', [B.value(X.book, X.sh, 0, 4), T(0, 4)], [46095, '3/14/2026']);
    X.select(0, 0); key('Delete'); eq('Delete clears', T(0, 0), ''); X.undo(); eq('undo brings it back', T(0, 0), '12'); X.redo(); eq('redo', T(0, 0), ''); X.undo();
  });

  await group('mouse: click, drag, Shift-click, headings, fill handle, pointing', async () => {
    put([[1], [2]], 30, 0); X.scrollTo(0, 0); X.select(0, 0); X.drawNow();
    mouse('pointerdown', 3, 1); mouse('pointerup', 3, 1); eq('click selects', [X.sel().r, X.sel().c], [3, 1]);
    mouse('pointerdown', 3, 1); mouse('pointermove', 5, 3); mouse('pointerup', 5, 3); eq('drag selects a range', X.box(), { r1: 3, c1: 1, r2: 5, c2: 3 });
    mouse('pointerdown', 7, 4, { shiftKey: true }); mouse('pointerup', 7, 4, { shiftKey: true }); eq('Shift-click extends', X.box(), { r1: 3, c1: 1, r2: 7, c2: 4 });
    const q = X.parts.stage.getBoundingClientRect(), hd = (kind, x, y) => X.parts.cv.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, clientX: x, clientY: y }));
    hd('pointerdown', at(0, 2).clientX, q.top + 10); hd('pointerup', at(0, 2).clientX, q.top + 10); eq('column letter takes the column', X.box(), { r1: 0, c1: 2, r2: K.MAXR - 1, c2: 2 });
    hd('pointerdown', q.left + 10, at(4, 0).clientY); hd('pointerup', q.left + 10, at(4, 0).clientY); eq('row number takes the row', X.box(), { r1: 4, c1: 0, r2: 4, c2: K.MAXC - 1 });
    X.scrollTo(0, 24 * 28); X.drawNow(); X.selectBox({ r1: 30, c1: 0, r2: 31, c2: 0 }, 30, 0); X.drawNow();
    mouse('pointerdown', 31, 0, { corner: true }); mouse('pointermove', 36, 0); mouse('pointerup', 36, 0); eq('fill handle continues 1, 2 …', [T(32, 0), T(36, 0)], ['3', '7']);
    X.select(30, 2); type('=sum('); mouse('pointerdown', 30, 0); mouse('pointermove', 36, 0); mouse('pointerup', 36, 0); eq('dragging while typing a formula writes the range', X.parts.editor.value, '=sum(A31:A37'); key('Enter'); eq('and it works', [F(30, 2), T(30, 2)], ['=SUM(A31:A37)', '28']);
    mouse('pointerdown', 31, 0); mouse('pointerup', 31, 0); X.parts.cv.dispatchEvent(new MouseEvent('dblclick', Object.assign({ bubbles: true, cancelable: true }, at(31, 0)))); ok('double-click edits in place', !!X.edit && X.parts.editor.value === '2'); key('Escape');
    const w0 = X.axis(X.sh, false).size(1), ex = q.left + X.G.xe(1) * X.G.z; hd('pointerdown', ex, q.top + 10); hd('pointermove', ex + 40, q.top + 10); hd('pointerup', ex + 40, q.top + 10); eq('dragging a heading edge widens the column', X.axis(X.sh, false).size(1), w0 + 40);
    X.clearSel('values'); X.scrollTo(0, 0);
  });

  await group('selection keys', async () => {
    put([[1, 2, 3], [4, 5, 6], [7, 8, 9]], 10, 0);
    X.select(10, 0); key('ArrowRight', { shiftKey: true }); key('ArrowDown', { shiftKey: true }); eq('Shift+arrows', X.box(), { r1: 10, c1: 0, r2: 11, c2: 1 });
    X.select(10, 0); key('ArrowDown', { metaKey: true }); eq('Cmd+Down to the edge', [X.sel().r, X.sel().c], [12, 0]);
    key('ArrowRight', { ctrlKey: true }); eq('Ctrl+Right to the edge', [X.sel().r, X.sel().c], [12, 2]);
    key('a', { metaKey: true }); eq('Cmd+A', X.box(), { r1: 0, c1: 0, r2: K.MAXR - 1, c2: K.MAXC - 1 });
    X.selectBox({ r1: 10, c1: 0, r2: 11, c2: 1 }, 10, 0); key('Tab'); key('Tab'); eq('Tab stays in the range', [X.sel().r, X.sel().c], [11, 0]); key('Enter'); eq('Enter wraps to the next column', [X.sel().r, X.sel().c], [10, 1]);
    X.select(10, 0); key(' ', { shiftKey: true }); eq('Shift+Space takes the row', X.box().c2, K.MAXC - 1);
    X.parts.addrIn.value = 'c12'; X.parts.addrIn._enter(); eq('address box jumps', [X.sel().r, X.sel().c], [11, 2]);
    X.parts.addrIn.value = 'A11:B12'; X.parts.addrIn._enter(); eq('address box selects a range', X.box(), { r1: 10, c1: 0, r2: 11, c2: 1 });
  });

  await group('formats from the ribbon', async () => {
    ribbon('Format'); X.selectBox({ r1: 10, c1: 0, r2: 12, c2: 2 }, 10, 0);
    press('Bold'); ok('bold', ST(11, 1).b === true); press('Italic'); ok('italic', ST(12, 2).i === true); press('Underline'); press('Strike'); ok('underline and strike', ST(10, 0).u && ST(10, 0).st);
    press('Bold'); ok('bold off again', !ST(11, 1).b);
    press('Currency'); eq('currency', T(10, 0), '$1.00'); press('Show one more'); eq('more decimals', T(10, 0), '$1.000'); press('Show one less'); press('Show one less'); eq('fewer decimals', T(10, 0), '$1.0');
    press('Percent'); eq('percent', T(10, 1), '200%'); press('Thousands'); X.act('big', (book, sh) => B.setValue(book, sh, 10, 0, 1234567)); eq('thousands', T(10, 0), '1,234,567');
    X.format({ nf: 'h:mm AM/PM' }); X.act('t', (book, sh) => B.setValue(book, sh, 10, 0, 0.75)); eq('time', T(10, 0), '6:00 PM'); X.format({ nf: '@' }); eq('plain text keeps what is there', T(10, 0), '0.75'); X.format({ nf: null });
    press('Centre'); eq('centre', ST(10, 0).al, 'c'); press('Top of the cell'); eq('top', ST(10, 0).va, 't'); press('Wrap'); ok('wrap', ST(10, 0).wr === true);
    X.format({ fs: 16, c: '#aa0000', bg: '#ffee88' }); eq('size and colours', [ST(11, 1).fs, ST(11, 1).c, ST(11, 1).bg], [16, '#aa0000', '#ffee88']);
    press('Lines around'); menuPick('All the lines'); ok('all borders', ST(11, 1).bt && ST(11, 1).bb && ST(11, 1).bl && ST(11, 1).br);
    press('Lines around'); menuPick('No borders'); ok('no borders', !ST(11, 1).bt && !ST(11, 1).br);
    press('Lines around'); menuPick('Around the outside'); ok('outside only', ST(10, 0).bt && ST(10, 0).bl && !ST(11, 1).bt && ST(12, 2).bb && ST(12, 2).br);
    press('Lines around'); menuPick('Along the bottom'); ok('bottom', !!ST(12, 1).bb);
    press('Join the selected'); ok('merged', !!O.mergeAt(X.sh, 11, 1)); eq('merge box', X.sh.merges.length, 1); press('Join the selected'); eq('unmerged', X.sh.merges.length, 0);
    X.select(11, 1); press('Copy the look'); ok('painter is on', !!X.painter); X.drawNow(); mouse('pointerdown', 14, 5); mouse('pointerup', 14, 5); eq('look copied by a click', [ST(14, 5).fs, !!X.painter], [16, false]);
    X.selectBox({ r1: 10, c1: 0, r2: 12, c2: 2 }, 10, 0); press('Take away colours'); eq('clear look', ST(10, 0), {}); eq('values stay', T(10, 0), '0.75');
    const cp = document.querySelector('[data-k="c-bg"]'); cp.click(); await tick(); ok('colour box opens', !!document.querySelector('.sh-pop .sh-swatches')); document.querySelectorAll('.sh-pop .sh-sw')[10].click(); ok('fill picked from the box', /^#/.test(ST(10, 0).bg || '')); X.undo();
  });

  await group('rows, columns, freeze, hide', async () => {
    await S.newBook('blank');
    put([['a', 1, '=B1*2'], ['b', 2, '=B2*2'], ['c', 3, '=B3*2'], ['sum', '=SUM(B1:B3)', '=SUM(C1:C3)']]);
    ribbon('Insert'); X.select(1, 0); press('Put new rows above'); eq('row inserted', [T(1, 0), T(2, 0), F(4, 1)], ['', 'b', '=SUM(B1:B4)']);
    X.select(0, 1); press('Put new columns to the left'); eq('column inserted', [F(0, 3), F(4, 2)], ['=C1*2', '=SUM(C1:C4)']);
    X.select(0, 2); press('Take the selected columns out'); eq('column deleted gives #REF!', [T(0, 2), F(0, 2)], ['#REF!', '=#REF!*2']); X.undo(); eq('undo delete', T(0, 3), '2');
    X.select(1, 0); press('Take the selected rows out'); eq('row deleted', [T(1, 0), F(3, 2)], ['b', '=SUM(C1:C3)']);
    ribbon('View'); X.select(1, 1); press('Keep headings'); menuPick('Keep the first row'); eq('freeze row', X.sh.freeze, { r: 1, c: 0 });
    press('Keep headings'); menuPick('Keep everything above'); eq('freeze at selection', X.sh.freeze, { r: 1, c: 1 }); press('Keep headings'); menuPick('Let everything'); eq('unfreeze', X.sh.freeze, { r: 0, c: 0 });
    X.selectBox({ r1: 1, c1: 0, r2: 2, c2: 0 }, 1, 0); press('Hide the selected rows'); eq('rows hidden', Object.keys(X.sh.hidR), ['1', '2']); X.drawNow(); ok('hidden rows are not drawn', !X.G.vr.some((v) => v.i === 1 || v.i === 2));
    X.selectBox({ r1: 0, c1: 0, r2: 3, c2: 0 }, 0, 0); press('Bring hidden'); menuPick('Show hidden rows'); eq('rows shown', Object.keys(X.sh.hidR), []);
    X.select(0, 2); press('Hide the selected columns'); eq('column hidden', Object.keys(X.sh.hidC), ['2']); press('Bring hidden'); menuPick('Show everything'); eq('columns shown', Object.keys(X.sh.hidC), []);
    X.act('long', (book, sh) => B.setValue(book, sh, 0, 0, 'A much longer piece of text than fits')); X.select(0, 0); press('Make the selected columns'); ok('fit column', X.axis(X.sh, false).size(0) > 180, X.axis(X.sh, false).size(0));
    press('Show or hide the faint'); eq('grid off', X.sh.grid, false); press('Show or hide the faint'); eq('grid on', X.sh.grid !== false, true);
    press('Larger'); eq('zoom in', X.book.zoom, 1.1); X.setZoom(3); eq('zoom is capped', X.book.zoom, 2); X.setZoom(0.1); eq('zoom floor', X.book.zoom, 0.5); X.setZoom(1);
  });

  await group('quick total, fill, explain, functions', async () => {
    await S.newBook('blank');
    put([['Item', 'Jan', 'Feb'], ['Pens', 10, 12], ['Paper', 20, 22], ['Ink', 30, 32]]);
    ribbon('Formulas'); X.select(4, 1); press('Add up the numbers'); eq('quick total', [F(4, 1), T(4, 1)], ['=SUM(B2:B4)', '60']);
    X.select(4, 2); press('The average of'); eq('quick average', [F(4, 2), T(4, 2)], ['=AVERAGE(C2:C4)', '22']);
    X.selectBox({ r1: 1, c1: 3, r2: 3, c2: 3 }, 1, 3); X.act('f', (book, sh) => B.setFormula(book, sh, 1, 3, 'B2+C2')); press('Copy the top cell'); eq('fill down', [F(2, 3), F(3, 3), T(3, 3)], ['=B3+C3', '=B4+C4', '62']);
    X.selectBox({ r1: 4, c1: 1, r2: 4, c2: 3 }, 4, 1); press('Copy the left cell'); eq('fill right', F(4, 3), '=SUM(D2:D4)');
    X.select(4, 1); press('Shows, piece by piece'); await tick(); ok('explain opens', !!modal() && /SUM\(B2:B4\)/.test(modal().textContent) && /60/.test(modal().textContent)); mbtn('Close'); await tick();
    X.select(6, 0); press('Every function'); await tick(); const inp = modal().querySelector('input'); inp.value = 'vlook'; inp.dispatchEvent(new Event('input', { bubbles: true })); await tick();
    eq('function search', modal().querySelector('.sh-fn b').textContent, 'VLOOKUP'); mbtn('Use it'); await tick(); ok('function goes into the cell', !!X.edit && X.parts.editor.value === '=VLOOKUP('); key('Escape');
    press('Show the formulas'); ok('show formulas on', X.showF === true); press('Show the formulas'); ok('show formulas off', !X.showF);
    X.select(8, 0); type('=1/0'); key('Enter'); X.select(8, 0); await tick(); ok('friendly words for an error', /#DIV\/0!/.test(X.parts.status.textContent) && /divid/i.test(X.parts.status.textContent), X.parts.status.textContent);
    X.select(9, 0); type('=A10'); key('Enter'); eq('a formula that uses itself', T(9, 0), '#LOOP!'); X.select(9, 0); await tick(); ok('circle is explained', /itself|circle|loop/i.test(X.parts.status.textContent), X.parts.status.textContent);
  });

  await group('sort, filter, find, repeats, split', async () => {
    await S.newBook('blank');
    put([['Name', 'Team', 'Score'], ['Cy', 'Red', 7], ['Ann', 'Blue', 12], ['Bo', 'Red', 9], ['Dee', 'Blue', 12], ['Ann', 'Blue', 12]]);
    ribbon('Data'); X.select(2, 0); press('Sort the table by this column: A'); eq('A to Z with heading kept', [T(0, 0), T(1, 0), T(2, 0), T(3, 0), T(5, 0)], ['Name', 'Ann', 'Ann', 'Bo', 'Dee']);
    X.select(2, 2); press('Sort the table by this column: Z'); eq('largest first', [T(1, 2), T(5, 2)], ['12', '7']);
    X.select(1, 0); press('Sort by one, two'); await tick(); ok('sort dialog', !!modal()); mbtn('Cancel'); await tick();
    X.select(1, 0); press('Put a small arrow'); ok('filter on', !!X.sh.filter); X.act('f', (book, sh) => O.filterCol(book, sh, 1, { vals: ['Red'] })); eq('filter hides rows', Object.keys(X.sh.filtR).length, 3);
    X.drawNow(); ok('filtered rows are not drawn', X.G.vr.filter((v) => v.i >= 1 && v.i <= 5).length === 2);
    X.ui.menu('filter', 2, { clientX: 300, clientY: 300 }); await tick(); ok('filter box opens', !!document.querySelector('.sh-pop.sh-filter')); X.pop.close();
    press('Show every row'); eq('show all', Object.keys(X.sh.filtR).length, 0); press('Put a small arrow'); ok('filter off', !X.sh.filter);
    X.select(1, 0); press('Take out rows'); await tick(); ok('repeats dialog', !!modal()); mbtn(modal().querySelector('.modal-actions .accent').textContent.trim()); await tick(); eq('repeat removed', [T(5, 0), O.used(X.sh).r2], ['', 4]);
    X.find(false); await tick(); const fp = document.querySelector('.sh-pop.sh-find'); ok('find box opens', !!fp);
    const fi = fp.querySelector('input'); fi.value = 'blue'; fi.dispatchEvent(new Event('input', { bubbles: true })); fi.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await tick(); eq('find lands on a match', T(X.sel().r, X.sel().c), 'Blue'); X.pop.close();
    eq('replace all', O.replaceIn(X.book, X.sh, { text: 'Blue' }, 'Green', O.findAll(X.book, X.sh, { text: 'blue' })) >= 0 && true, true);
    X.act('rep', (book, sh) => O.replaceIn(book, sh, { text: 'Blue' }, 'Green', O.findAll(book, sh, { text: 'blue' }))); eq('replaced', O.findAll(X.book, X.sh, { text: 'Green' }).length, 2);
    put([['a,b,c'], ['d,e']], 10, 0); X.selectBox({ r1: 10, c1: 0, r2: 11, c2: 0 }, 10, 0); press('Cut each selected'); await tick(); ok('split dialog', !!modal()); mbtn(modal().querySelector('.modal-actions .accent').textContent.trim()); await tick(); eq('text to columns', [T(10, 0), T(10, 2), T(11, 1)], ['a', 'c', 'e']);
  });

  await group('colour rules, lists, notes', async () => {
    X.selectBox({ r1: 1, c1: 2, r2: 4, c2: 2 }, 1, 2); ribbon('Data'); press('Colour cells'); await tick(); const m = modal(); m.querySelector('input').value = '10'; m.querySelector('input').dispatchEvent(new Event('input', { bubbles: true })); mbtn('Add this rule'); await tick();
    eq('rule added', X.sh.cf.length, 1); ok('rule colours the right cells', !!O.cfAt(X.book, X.sh, 1, 2, B.value(X.book, X.sh, 1, 2)) && !O.cfAt(X.book, X.sh, 4, 2, B.value(X.book, X.sh, 4, 2)));
    press('Take every colour rule'); eq('rules cleared', X.sh.cf.length, 0);
    X.selectBox({ r1: 1, c1: 3, r2: 4, c2: 3 }, 1, 3); press('Make these cells'); await tick(); const ta = modal().querySelector('textarea'); ta.value = 'Yes\nNo'; ta.dispatchEvent(new Event('input', { bubbles: true })); mbtn('Make the list'); await tick();
    eq('list rule', X.sh.valid.length, 1); eq('list items', O.validItems(X.book, X.sh, O.validAt(X.sh, 2, 3)), ['Yes', 'No']);
    X.select(1, 3); type('Maybe'); key('Enter'); ok('a value outside the list is refused', !!X.edit || T(1, 3) === ''); if (X.edit) key('Escape');
    X.select(1, 3); type('Yes'); key('Enter'); eq('a value from the list is taken', T(1, 3), 'Yes');
    X.select(2, 3); X.ui.menu('valid', O.validAt(X.sh, 2, 3), { clientX: 300, clientY: 300 }); await tick(); const vb = [...document.querySelectorAll('.sh-pop .sh-vlist button')].find((b) => b.textContent === 'No'); ok('list drops down', !!vb); vb.click(); eq('picked from the list', T(2, 3), 'No');
    X.select(1, 0); press('Add a note'); await tick(); const nt = modal().querySelector('textarea'); nt.value = 'Check this'; nt.dispatchEvent(new Event('input', { bubbles: true })); mbtn(modal().querySelector('.modal-actions .accent').textContent.trim()); await tick(); eq('note kept', B.get(X.sh, 1, 0).n, 'Check this');
  });

  await group('charts', async () => {
    X.selectBox({ r1: 0, c1: 0, r2: 4, c2: 2 }, 0, 0); ribbon('Insert'); press('A column chart'); await tick(); eq('chart added', X.sh.charts.length, 1);
    const box = document.querySelector('.sh-chart'); ok('chart is on the page', !!box && box.querySelector('canvas').width > 100);
    const d = CC.SheetChart.data(X.book, X.sh, X.sh.charts[0]); eq('chart reads the table', [d.cats.length, d.series.map((s) => s.name)], [4, ['Score']]);
    const px = (cv) => { const g = cv.getContext('2d'), w = cv.width, h = cv.height, im = g.getImageData(0, 0, w, h).data; let n = 0; const a = [im[0], im[1], im[2]]; for (let i = 0; i < im.length; i += 16) if (Math.abs(im[i] - a[0]) + Math.abs(im[i + 1] - a[1]) + Math.abs(im[i + 2] - a[2]) > 40) n++; return n; };
    for (const t of CC.SheetChart.TYPES) { const cv = X.charts.png(Object.assign({}, X.sh.charts[0], { type: t[0] }), 1); ok('chart draws: ' + t[0], px(cv) > 150, px(cv)); }
    const before = px(X.charts.png(X.sh.charts[0], 1)); X.act('v', (book, sh) => B.setValue(book, sh, 1, 2, 500)); await tick(40); ok('chart follows the numbers', px(X.charts.png(X.sh.charts[0], 1)) !== before);
    X.undo(); X.undo(); eq('undo removes the chart', X.sh.charts.length, 0); X.redo(); eq('redo brings it back', X.sh.charts.length, 1);
    X.act('del', (book, sh) => B.shift(book, sh, 'row', 0, -5)); ok('chart whose cells are gone says so', X.sh.charts[0].gone === true); X.undo();
  });

  await group('copy, cut, paste', async () => {
    await S.newBook('blank');
    put([[1, '=A1+1'], [2, '=A2+1']]); X.act('s', (book, sh) => B.setStyle(book, sh, 0, 0, { b: true }));
    X.selectBox({ r1: 0, c1: 0, r2: 1, c2: 1 }, 0, 0); X.copy(false); ok('copied', !!X.clip && X.clip.text === '1\t2\n2\t3'); ok('copy makes an HTML table too', /<table/.test(X.clip.html));
    X.select(5, 3); X.pasteClip('all'); eq('paste keeps formulas and looks', [F(5, 4), T(6, 4), ST(5, 3).b], ['=D6+1', '3', true]);
    X.select(9, 0); X.pasteClip('values'); eq('paste the answers only', [F(9, 1), ST(9, 0).b], ['2', undefined]);
    X.select(12, 0); X.pasteClip('formats'); eq('paste the look only', [T(12, 0), ST(12, 0).b], ['', true]);
    X.selectBox({ r1: 0, c1: 0, r2: 0, c2: 0 }, 0, 0); X.copy(true); X.select(15, 0); X.pasteClip('all'); eq('cut moves', [T(0, 0), T(15, 0)], ['', '1']);
    X.select(20, 0); X.pasteRows(IO.parseTSV('x\t"two\nlines"\n5\t6')); eq('paste text from outside', [T(20, 0), T(20, 1), T(21, 1)], ['x', 'two\nlines', '6']);
    X.select(24, 0); X.pasteRows(IO.parseHTMLTable('<table><tr><td>A &amp; B</td><td>7</td></tr></table>')); eq('paste an HTML table', [T(24, 0), B.value(X.book, X.sh, 24, 1)], ['A & B', 7]);
  });

  await group('sheets', async () => {
    document.querySelector('.sh-tab-add').click(); eq('sheet added', X.book.sheets.length, 2); const s1 = X.book.sheets[0], s2 = X.book.sheets[1];
    X.act('f', (book, sh) => B.setFormula(book, sh, 0, 0, 'Sheet1!B2*10')); eq('other sheet', T(0, 0), '30');
    X.act('r', (book) => B.renameSheet(book, s1, 'My data')); eq('rename follows', F(0, 0), "='My data'!B2*10");
    X.act('c', (book) => B.copySheet(book, s1)); eq('copy', X.book.sheets.length, 3); X.act('m', (book) => B.moveSheet(book, s2, 0)); eq('move', X.book.sheets[0], s2);
    X.act('col', (book) => B.setProp(book, s2, 'color', '#3366cc')); X.ui.tabs(); ok('tab colour shows', /inset/.test(document.querySelector('.sh-tab').style.boxShadow));
    X.goSheet(X.book.sheets.indexOf(s2)); X.act('d', (book) => B.removeSheet(book, s1)); eq('delete gives #REF!', T(0, 0), '#REF!'); X.undo(); eq('undo delete sheet', T(0, 0), '30');
    eq('tabs match the sheets', [...document.querySelectorAll('.sh-tab')].map((b) => b.textContent), X.book.sheets.map((s) => s.name));
  });

  await group('files', async () => {
    await S.newBook('budget'); const book = X.book, n0 = saves.length;
    nextFmt = 'epicsheet'; ok('save', await X.save(false)); const es = saves[saves.length - 1]; ok('epicsheet is JSON text', typeof es.data === 'string' && JSON.parse(es.data).format === 'epic-sheet' && JSON.parse(es.data).version === 1 && /\.epicsheet$/.test(es.name)); ok('saved clears the mark', !book.changed);
    nextFmt = 'xlsx'; X.act('x', (b, sh) => B.setValue(b, sh, 30, 0, 'more')); ok('save as xlsx', await X.save(true)); const xl = saves[saves.length - 1]; ok('xlsx bytes are a zip', xl.data[0] === 0x50 && xl.data[1] === 0x4b);
    nextFmt = 'csv'; ok('save as csv', await X.save(true)); const cs = saves[saves.length - 1]; ok('csv has the mark and the values', cs.data[0] === 0xef && /Monthly budget/.test(new TextDecoder().decode(cs.data)));
    nextFmt = 'tsv'; ok('save as tsv', await X.save(true)); ok('tsv uses tabs', /Pay\t/.test(new TextDecoder().decode(saves[saves.length - 1].data))); eq('four saves', saves.length - n0, 4);
    const count = X.books.length;
    await S.openData('Round trip.xlsx', xl.data, null); eq('xlsx opens as another workbook', X.books.length, count + 1); eq('values and formulas come back', [T(0, 0), F(6, 1), T(6, 1)], ['Monthly budget', '=SUM(B5:B6)', '$3,350.00']); ok('looks come back', ST(3, 0).b === true && !!ST(3, 0).bg);
    await S.openFiles([new File(['a,b\n1,"x, y"\n'], 'List.csv', { type: 'text/csv' })]); eq('csv file opens', [X.book.name, T(1, 1)], ['List', 'x, y']);
    await S.openData('Again.epicsheet', es.data, null); eq('epicsheet opens', [T(0, 0), X.sh.charts.length], ['Monthly budget', 1]);
    await S.fromTable([['Name', 'Qty'], ['Tape', 3]], 'From a PDF'); eq('table from elsewhere', [X.book.name, T(1, 0), B.value(X.book, X.sh, 1, 1), ST(0, 0).b], ['From a PDF', 'Tape', 3, true]);
    const pg = X.dlg.pageHTML({ what: 'sheet', paper: 'letter', land: false, edge: 'narrow', fit: true, repeat: true, grid: true, head: false, numbers: true }); ok('print page is built', pg.w === 816 && pg.h === 1056 && /<table/.test(pg.html) && /<thead/.test(pg.html) && /@page/.test(pg.html) && /Tape/.test(pg.html), String(pg.html).slice(0, 200));
  });

  await group('safety copies and closing', async () => {
    await S.beforeQuit(); const idx = await CC.store.get('sheet-open'); eq('index lists every workbook', idx.ids.length, X.books.length); ok('each workbook has its copy', !!(await CC.store.get('sheet:' + idx.ids[0])));
    eq('lastName', await S.lastName(), X.book.name);
    const names = X.books.map((b) => b.name), front = X.book.name; await S.close(); ok('closed', !S.isOpen() && !document.querySelector('.sh') && !document.documentElement.classList.contains('sh-on'));
    eq('lastName while closed', await S.lastName(), front);
    await S.open({ ask: false }); eq('everything comes back', X.books.map((b) => b.name), names); eq('the same one is in front', X.book.name, front);
    const victim = X.books[X.books.length - 1]; victim.changed = false; const n = X.books.length; await X.closeBook(victim); eq('chip closes a workbook', X.books.length, n - 1); ok('its copy is gone', !(await CC.store.get('sheet:' + victim.id)));
    ok('starters are listed for Home', S.starters.length >= 8 && S.starters.every((s) => s.name && s.sub && s.words));
    await S.startFrom('Grade book'); eq('startFrom', X.book.name.replace(/ \d+$/, ''), 'Grade book'); await S.startFrom('no such thing'); eq('unknown starter is a blank one', X.sh.cells.size, 0);
  });

  await group('looks', async () => {
    const cl = document.documentElement.classList, was = cl.contains('dark'); const a = X.col ? X.col.bg : null;
    cl.toggle('dark'); S.restyle(); await tick(); const cv = X.parts.cv, g = cv.getContext('2d'), p = g.getImageData(cv.width - 60, cv.height - 60, 1, 1).data; const lum = (p[0] + p[1] + p[2]) / 3;
    ok('grid follows dark and light', cl.contains('dark') ? lum < 110 : lum > 150, [...p]); cl.toggle('dark', was); S.restyle(); await tick(); const q = g.getImageData(cv.width - 60, cv.height - 60, 1, 1).data; ok('and back', (was ? (q[0] + q[1] + q[2]) / 3 < 110 : (q[0] + q[1] + q[2]) / 3 > 150), [...q]);
    ok('every ribbon button has a title', ['Format', 'Insert', 'Formulas', 'Data', 'View'].every((t) => { ribbon(t); return [...document.querySelectorAll('.sh-ribbon button, .sh-ribbon select, .sh-top button, .sh-foot button, .sh-fbar button')].every((b) => b.title); }));
  });

  CC.Save.ask = realAsk; CC.Save.put = realPut;
  lines.push(`TOTAL ${pass + fail} checks: ${pass} passed, ${fail} failed`);
  window.SHEET_TEST = { pass, fail, lines };
  console.log(lines.join('\n'));
  return window.SHEET_TEST;
};
const res0 = await window.runSheetTests();
const t0 = window.SHEET_TEST || res0 || {};
const bad0 = (t0.lines || []).filter((l) => /^(FAIL|BAD)/.test(l));
epic.log(`sheet screen test in the app engine: ${t0.pass} passed, ${t0.fail} failed, ${errs0.length} script errors`); for (const l of bad0) epic.log(' ' + l.slice(0, 300)); for (const e of errs0) epic.log(' ! ' + e);
await CC.Sheet.close(); await slp0(500);
epic.log('closed: ' + !CC.Sheet.isOpen());
return `${t0.pass} passed, ${t0.fail} failed`;
