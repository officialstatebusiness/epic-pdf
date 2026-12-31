// EPIC PDF 2.11: second hidden run. Menus in Write, printing the right thing, zoom from the View menu.
const L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms)), R = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) R.pass++; else { R.fail.push(n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
for (let i = 0; i < 80 && !(CC.E && CC.E.doc); i++) await slp(100);
const E = CC.E, U = CC.UI;
const calls = []; const hc = CC.Host.call;
CC.Host.call = async (c, a) => { if (/^(print|saveTo|saveFile|openFiles)$/.test(c)) { calls.push(c + ':' + ((a && a.html) || '').includes('Zebra crossing')); return true; } return hc(c, a); };
const openMenu = (name) => { const b = document.querySelector(`#menus button[data-menu="${name}"]`); b.click(); return document.querySelector('.pop.menu'); };
const item = (m, label) => [...m.querySelectorAll('button')].find((b) => b.textContent.startsWith(label));
// zoom from the View menu in Design
{ const z0 = E.view.z, m = openMenu('View'), it = item(m, 'Zoom in'); ok('View has Zoom in', !!it); if (it) it.click(); await slp(900); ok('Zoom in changes the design zoom', E.view.z > z0, [z0, E.view.z]); U.closePop(); }
// Write
U.setMode('write'); await slp(600); CC.W.newDoc(); await slp(900);
const b = CC.W.x.body; b.innerHTML = '<p>Zebra crossing ahead</p>'; b.focus();
ok('design-only menus are off the bar in Write', ['Slides', 'Arrange', 'Make'].every((n) => document.querySelector(`#menus button[data-menu="${n}"]`).offsetParent === null));
{ const m = openMenu('View'); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); await slp(200); const now = document.querySelector('.pop.menu'); ok('arrow keys along the menu bar skip hidden menus', !now || !/^(Slides|Arrange|Make)$/.test(now.dataset.menu), now && now.dataset.menu); U.closePop(); }
{ const z0 = CC.W.x.zoom, m = openMenu('View'), it = item(m, 'Zoom in'); if (it) it.click(); await slp(400); ok('View > Zoom in zooms the document in Write', CC.W.x.zoom > z0, [z0, CC.W.x.zoom]); U.closePop(); CC.WDesk.zoom(1); }
calls.length = 0; { const m = openMenu('File'), it = item(m, 'Print'); ok('File has Print', !!it); if (it) it.click(); await slp(2500); ok('File > Print in Write prints the document', calls.length === 1 && calls[0] === 'print:true', calls); }
calls.length = 0; CC.Cmd.run('fl.print'); await slp(2500); ok('the Print command in Write prints the document', calls.length === 1 && calls[0] === 'print:true', calls);
calls.length = 0; window.EpicCommand('print'); await slp(2500); ok('the menu-bar Print in Write prints the document', calls.length === 1 && calls[0] === 'print:true', calls);
// tab right-click
{ const t = document.querySelector('.tab[role=tab]'); t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 60 })); await slp(150); const m = document.querySelector('.pop.menu'); ok('right-click on a tab opens its menu', !!m && /Close tab/.test(m.textContent), m && m.textContent); U.closePop(); }
// a footnote, then typing goes on at normal height
{ b.innerHTML = '<p>Alpha beta</p>'; const tn = b.querySelector('p').firstChild, r = document.createRange(); r.setStart(tn, 5); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.focus();
  [...document.querySelectorAll('.w-tabs button')].find((x) => x.textContent === 'Add').click(); await slp(200);
  [...document.querySelectorAll('.w-bar .wbtn')].find((y) => /Footnote/.test(y.textContent)).click(); await slp(400); document.querySelector('.modal input').value = 'first note'; document.querySelector('.modal-actions .accent').click(); await slp(600);
  document.execCommand('insertText', false, 'X');
  const p = b.querySelector('p'); ok('footnote lands where the cursor was, numbered 1', /^Alpha<sup class="fn"[^>]*>1<\/sup>/.test(p.innerHTML), p.innerHTML); ok('typing after a footnote is not raised', !/<sup[^>]*>[^<]*X/.test(p.innerHTML) && /X/.test(p.textContent), p.innerHTML); }
CC.Host.call = hc;
const line = `2.11 second run: ${R.pass} passed, ${R.fail.length} failed`; L(line); for (const f of R.fail) L(' - ' + f); return line;
