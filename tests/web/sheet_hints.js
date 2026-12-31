'use strict';
// The spreadsheet offers function names while a formula is typed, and shows how the function the cursor is in is written.
require('./lib.js')('Spreadsheet: function hints while typing a formula', async ({ page, check }) => {
  const p = await page({ design: false });
  await p.evaluate(() => { CC.Start.close(); setTimeout(() => CC.Sheet.open({ template: 'blank' }), 0); });
  await p.waitForFunction(() => CC.Sheet.isOpen() && CC.Sheet._.book, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  const X = 'CC.Sheet._';
  const state = () => p.evaluate((X) => {
    const x = eval(X), h = document.querySelector('.sh-fnhint'), shown = !!h && h.style.display === 'block';
    return { shown, names: shown ? [...h.querySelectorAll('.sh-fnh b')].map((b) => b.textContent) : [], on: shown ? (h.querySelector('.sh-fnh.on b') || {}).textContent || '' : '',
      sig: shown ? (h.querySelector('.sh-fnsig') || {}).textContent || '' : '', bold: shown ? (h.querySelector('.sh-fnsig b') || {}).textContent || '' : '',
      text: x.edit ? x.edit.el.value : null };
  }, X);
  await p.evaluate((X) => eval(X).select(0, 0), X);
  await p.keyboard.type('=su');
  let s = await state();
  check('typing =su lists functions that start with SU', s.shown && s.names.length > 1 && s.names.every((n) => n.startsWith('SU')) && s.names.includes('SUM'), s);
  check('the first one is chosen and its shape shown', s.on === s.names[0] && s.sig.startsWith('=' + s.names[0] + '('), s);
  await p.keyboard.press('ArrowDown');
  s = await state();
  check('↓ chooses the next one (the cell cursor stays put)', s.on === s.names[1] && s.text === '=su', s);
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Tab');
  s = await state();
  check('Tab puts the name and its bracket in', s.text === '=' + s.text.slice(1).replace(/\(.*/, '') + '(' && /^=SU[A-Z0-9.]*\($/.test(s.text), s);
  await p.evaluate((X) => { const x = eval(X), v = '=SUM('; x.parts.editor.value = v; x.parts.editor.setSelectionRange(5, 5); x.parts.editor.dispatchEvent(new Event('input', { bubbles: true })); }, X);
  s = await state();
  check('inside SUM( its shape shows with the first part in bold', s.shown && s.names.length === 0 && s.sig === '=SUM(number1, number2, …)' && s.bold === 'number1', s);
  await p.keyboard.type('1,');
  s = await state();
  check('after a comma the second part is bold', s.bold === 'number2', s);
  await p.keyboard.type('3,4,5');
  s = await state();
  check('past the listed parts the last real one stays bold', s.bold === 'number2', s);
  await p.keyboard.press('Enter');
  const done = await p.evaluate((X) => { const x = eval(X); return { v: CC.SheetBook.value(x.book, x.sh, 0, 0), f: CC.SheetBook.input(x.sh, 0, 0), hint: document.querySelector('.sh-fnhint').style.display }; }, X);
  check('Enter still finishes the formula (bracket closed for you) and the hint goes', done.v === 13 && done.f === '=SUM(1,3,4,5)' && done.hint === 'none', done);
  // nothing offered where a name is not being started
  await p.evaluate((X) => eval(X).select(1, 0), X);
  await p.keyboard.type('=A1:B');
  s = await state();
  check('not after the colon of a range', !s.names.length, s);
  await p.keyboard.press('Escape');
  await p.keyboard.type('="su');
  s = await state();
  check('not inside quotes', !s.shown, s);
  await p.keyboard.press('Escape');
  await p.keyboard.type('sum');
  s = await state();
  check('not in plain text (no =)', !s.shown, s);
  await p.keyboard.press('Escape');
  // Escape puts the list away first; the typing stays
  await p.keyboard.type('=av');
  await p.keyboard.press('Escape');
  s = await state();
  check('Escape puts the list away and keeps the typing', !s.names.length && s.text === '=av', s);
  await p.keyboard.type('e');
  s = await state();
  check('typing on brings it back', s.names.includes('AVERAGE'), s);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  s = await state();
  check('a second Escape leaves the cell as it was', s.text === null && !s.shown, s);
  // a click on a name puts it in
  await p.evaluate((X) => eval(X).select(2, 0), X);
  await p.keyboard.type('=round');
  const box = await p.evaluate(() => { const b = [...document.querySelectorAll('.sh-fnh')].find((d) => d.dataset.n === 'ROUNDUP').getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; });
  await p.mouse.click(box.x, box.y);
  s = await state();
  check('a click on ROUNDUP puts it in, the typing goes on', s.text === '=ROUNDUP(', s);
  await p.keyboard.type('2.1,0)');
  await p.keyboard.press('Tab');
  const r = await p.evaluate((X) => { const x = eval(X); return { v: CC.SheetBook.value(x.book, x.sh, 2, 0), sel: [x.sel().r, x.sel().c] }; }, X);
  check('with no list showing, Tab still finishes and moves right', r.v === 3 && r.sel[0] === 2 && r.sel[1] === 1, r);
  // the formula bar gets the same help
  await p.evaluate((X) => eval(X).select(3, 0), X);
  await p.click('.sh-bar');
  await p.keyboard.type('=coun');
  s = await state();
  const where = await p.evaluate(() => { const h = document.querySelector('.sh-fnhint').getBoundingClientRect(), b = document.querySelector('.sh-bar').getBoundingClientRect(); return { below: h.top >= b.bottom - 1, near: Math.abs(h.left - b.left) < 40 }; });
  check('typing in the formula bar lists names too, just under it', s.names.includes('COUNT') && where.below && where.near, { s, where });
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  check('no page errors', p.errors.length === 0, p.errors);
});
