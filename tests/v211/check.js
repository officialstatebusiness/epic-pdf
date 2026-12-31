// EPIC PDF 2.11: a hidden run through the new pieces in the real app engine (no window).
// Usage: "build/EPIC PDF.app/Contents/MacOS/EpicPDF" --script tests/v211/check.js --out tests/v211/out
// Checks the Home screen and its ask box, Write's placeholders, ruler, zoom and page count, the design fixes
// (no stacking, sample text, name box, fold-away panel), the three looks, the Write-mode menus, the grammar
// rules and (when present) the spreadsheet section. Nothing here opens a file picker or writes a file.
const R = { pass: 0, fail: [], errors: [] };
const U = CC.UI, E = CC.E;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (name, cond, extra) => { if (cond) R.pass++; else { R.fail.push(name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); epic.log('FAIL', name, extra === undefined ? '' : extra); } };
window.addEventListener('error', (e) => { if (!/ResizeObserver loop/.test(e.message)) R.errors.push(String(e.message).slice(0, 200)); });
window.addEventListener('unhandledrejection', (e) => R.errors.push('rejection: ' + String((e.reason && e.reason.message) || e.reason).slice(0, 200)));
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
document.querySelectorAll('.terms-back').forEach((e) => e.remove());
// a script can start before the first design is on the table
for (let i = 0; i < 80 && !(CC.E && CC.E.doc); i++) await sleep(100);
if (!CC.E.doc) { CC.E.load(CC.newDoc ? CC.newDoc() : CC.M.newDoc()); await sleep(300); }
const step = async (name, fn) => { try { await fn(); } catch (e) { R.fail.push(name + ' threw: ' + (e.message || e)); epic.log('THREW', name, String(e.stack || e).slice(0, 300)); } };

await step('version', async () => { ok('version is 2.12', CC.VERSION === '2.12', CC.VERSION); ok('agreement text is the open one (version 5)', CC.LEGAL.version === 5, CC.LEGAL.version); });

await step('looks', async () => {
  const c = document.documentElement.classList;
  ok('space office look is the default', U.lookNow() === 'station' && c.contains('station'), document.documentElement.className);
  U.setLook('rock'); ok('pop-rock look', c.contains('rock') && !c.contains('station'));
  U.setLook('classic'); ok('classic look', !c.contains('rock') && !c.contains('station'));
  U.setLook('station'); ok('back to space office', c.contains('station'));
});

await step('home', async () => {
  CC.Start.show(true); await sleep(1200);
  ok('home opens', !!$('.home-back')); ok('eight tiles', $$('.home-tile').length === 8, $$('.home-tile').length);
  const a = $('.home-ask input');
  const q = (t) => { a.value = t; a.dispatchEvent(new Event('input')); return $$('.home-hit b').map((b) => b.textContent); };
  ok('ask: letter', q('letter')[0] === 'Letter', q('letter').slice(0, 3));
  ok('ask: resume finds the accented starter', q('resume')[0] === 'Résumé', q('resume').slice(0, 3));
  ok('ask: merge finds the pages tool', /merge/i.test(q('merge')[0] || ''), q('merge').slice(0, 3));
  ok('ask: nonsense gives the hint', q('zzzzqq').length === 0 && !!$('.home-none'));
  ok('ask: make a poster', /poster/i.test(q('make a poster').join(' ')), q('make a poster').slice(0, 3));
  q('letter'); $('.home-hit').click(); await sleep(1500);
  ok('letter starter opens in Write', U.mode === 'write' && /Dear|Sincerely|Yours/i.test(CC.W.x.body.textContent), CC.W.x.body.textContent.slice(0, 60));
  ok('home closed after picking', !CC.Start.open());
  CC.Start.show(true); await sleep(300); a.value = ''; 
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(100);
  ok('Escape closes home', !CC.Start.open());
  $('#top .brand').click(); await sleep(300); ok('the mark in the top bar opens home', CC.Start.open()); CC.Start.close();
});

await step('write placeholders', async () => {
  CC.W.newDoc(); await sleep(1200);
  const b = CC.W.x.body, p = b.querySelector('p'), h = b.querySelector('h1');
  const caret = (node) => { const r = document.createRange(); r.selectNodeContents(node); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.focus(); };
  caret(p); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', bubbles: true })); document.execCommand('insertText', false, 'Hello there');
  ok('typing replaces the sample paragraph', b.querySelector('p').textContent === 'Hello there', b.textContent);
  caret(h); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'M', bubbles: true })); document.execCommand('insertText', false, 'My title');
  ok('typing replaces the sample heading', b.querySelector('h1').textContent === 'My title', b.textContent);
  caret(b.querySelector('p')); b.dispatchEvent(new KeyboardEvent('keydown', { key: '!', bubbles: true })); document.execCommand('insertText', false, '!');
  ok('real text is added to, not replaced', b.querySelector('p').textContent === 'Hello there!', b.textContent);
});

await step('write desk', async () => {
  ok('ruler is there', !!$('.w-ruler') && $('.w-ruler').offsetHeight > 10);
  ok('page count reads Page n of m', /^Page \d+ of \d+$/.test(($('.w-pageof') || {}).textContent || ''), ($('.w-pageof') || {}).textContent);
  CC.WDesk.zoom(1.5); await sleep(200);
  ok('zoom slider sets the zoom', Math.abs(CC.W.x.zoom - 1.5) < 0.01 && $('.w-wrap').style.getPropertyValue('--zoom').trim() === '1.5', [CC.W.x.zoom, $('.w-wrap').style.getPropertyValue('--zoom')]);
  CC.WDesk.zoom(1); await sleep(1200);
  const b = CC.W.x.body, p = b.querySelector('p');
  const r = document.createRange(); r.selectNodeContents(p); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.focus();
  document.dispatchEvent(new Event('selectionchange')); await sleep(1200);
  const m = $('.w-rm.left'), box = m.getBoundingClientRect(), x0 = box.left + 6, y0 = box.top + 4;
  m.dispatchEvent(new PointerEvent('pointerdown', { clientX: x0, clientY: y0, pointerId: 1, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: x0 + 48, clientY: y0, pointerId: 1, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: x0 + 48, clientY: y0, pointerId: 1, bubbles: true }));
  ok('dragging the left marker indents the paragraph by half an inch', p.style.marginLeft === '0.5in', p.style.marginLeft);
  ok('ribbon undo pair hides while the top bar shows its own', !$('.wg-undo') || getComputedStyle($('.wg-undo')).display === 'none' || /\bt5\b/.test($('#top').className));
  ok('design-only menus step aside in Write', getComputedStyle($('#menus button[data-menu=Arrange]')).display === 'none');
  ok('the window is not pushed wider than itself', $('#app').offsetWidth <= window.innerWidth + 1, [$('#app').offsetWidth, window.innerWidth]);
  const menu = U.menus ? null : null;
  U.exportDialog(); await sleep(400);
  const h2 = ($('.modal h2') || {}).textContent || '';
  ok('Export in Write is the document export', !!$('.modal') && !$('.modal .fmt-grid'), h2);
  CC.shutModal(); await sleep(200);
});

await step('design', async () => {
  U.setMode('design'); await sleep(400);
  ok('name box shows the design name again', $('#title').value === (E.doc.title || ''), [$('#title').value, E.doc.title]);
  ok('no floating bar over the page', !$('#quick'));
  U.showPanel('text', true); await sleep(300);
  const n0 = E.activePage().items.length, btn = $$('.tstyle');
  btn[1].click(); btn[1].click(); btn[0].click(); await sleep(200);
  const it = E.activePage().items.slice(n0);
  ok('three new things are added', it.length === 3, it.length);
  const same = (a, b) => Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3;
  ok('new things do not land on top of each other', it.length === 3 && !same(it[0], it[1]) && Math.abs(it[2].y - it[0].y) > 3 && Math.abs(it[2].y - it[1].y) > 3, it.map((n) => [Math.round(n.x), Math.round(n.y)]));
  E.startEdit(it[0].id); await sleep(200);
  const ta = $('.text-editor');
  ok('sample words are selected whole when edited', !!ta && ta.selectionStart === 0 && ta.selectionEnd === ta.value.length, ta && [ta.selectionStart, ta.selectionEnd, ta.value.length]);
  E.stopEdit(); await sleep(300);
  for (let i = 0; i < 3; i++) E.undo();
  const w0 = $('#stage').offsetWidth; U.setInspector(false, true); await sleep(200);
  ok('folding the right panel gives the page its room', $('#stage').offsetWidth > w0 + 100 && getComputedStyle($('#inspector')).display === 'none', [w0, $('#stage').offsetWidth]);
  U.setInspector(true, true);
  ok('strip has page arrows', $$('.strip-bar .sbtn.nav').length === 2);
});

await step('grammar', async () => {
  const G = CC.Grammar, flags = (t) => G.check(t, 'en').filter((i) => i.kind === 'grammar').map((i) => (i.fix || [])[0]);
  ok('their going too', flags('Their going too the store.').length >= 2, flags('Their going too the store.'));
  ok('this are', /\bis\b/.test(flags('This are a test.')[0] || ''), flags('This are a test.'));
  ok('she dont', /doesn.t/.test(flags('She dont like it.').join(' ')), flags('She dont like it.'));
  ok('a clean sentence stays clean', flags('They are going to the store, and their dog is too.').length === 0, flags('They are going to the store, and their dog is too.'));
});

await step('photo editor first screen', async () => {
  await CC.Studio.open(); await sleep(1200);
  ok('first screen shows on an empty editor', !!$('.pe-first'));
  ok('every tool has a name', $$('.pe-tname').length >= 20, $$('.pe-tname').length);
  if (CC.Studio._ && CC.Studio._.firstHide) CC.Studio._.firstHide();
  await CC.Studio.close(); await sleep(400);
  ok('photo editor closes', !CC.Studio.isOpen());
});

await step('spreadsheet', async () => {
  if (!CC.Sheet) { epic.log('no spreadsheet section in this build'); R.fail.push('spreadsheet section missing'); return; }
  const B = CC.SheetBook;
  ok('ten starters are offered to Home', (CC.Sheet.starters || []).length === 10, (CC.Sheet.starters || []).map((x) => x.name));
  await CC.Sheet.startFrom('Budget'); await sleep(1500);
  ok('spreadsheet opens from a starter', CC.Sheet.isOpen() && document.documentElement.classList.contains('sh-on'));
  const X = CC.Sheet._, T = (r, c) => B.text(X.book, X.sh, r, c);
  ok('the starter is filled in and its sums are worked out', T(0, 0) === 'Monthly budget' && /3,350/.test(T(6, 1)), [T(0, 0), T(6, 1)]);
  X.act('test', (book, sh) => B.setInput(book, sh, 4, 1, '4000')); await sleep(200);
  ok('changing a number changes the total', /4,150/.test(T(6, 1)), T(6, 1));
  ok('the mode button in the top bar exists', !!$('#modeSwitch button[data-m=sheet]'));
  ok('Home knows the workbook to come back to', (await CC.Sheet.lastName()) === 'Budget', await CC.Sheet.lastName());
  await CC.Sheet.close(); await sleep(600);
  ok('spreadsheet closes and gives the menus back', !CC.Sheet.isOpen() && !document.documentElement.classList.contains('sh-on'));
  CC.Start.show(true); await sleep(1000);
  ok('Home offers the workbook under Continue', /Budget/.test(($('.home') || {}).textContent || ''));
  const a = $('.home-ask input'); a.value = 'grade book'; a.dispatchEvent(new Event('input')); await sleep(100);
  ok('ask: grade book finds the spreadsheet starter', /Grade book/.test(($('.home-hit') || {}).textContent || ''), ($('.home-hit') || {}).textContent);
  CC.Start.close();
});

const line = `2.11 check: ${R.pass} passed, ${R.fail.length} failed, ${R.errors.length} script errors`;
epic.log(line); for (const f of R.fail) epic.log(' - ' + f); for (const e of R.errors) epic.log(' ! ' + e);
return line + (R.fail.length ? '\n' + R.fail.join('\n') : '') + (R.errors.length ? '\n' + R.errors.join('\n') : '');
