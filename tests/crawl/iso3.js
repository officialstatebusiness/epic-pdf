// Usage: SCRIPT=iso3.js tests/crawl/run.sh 60 - zoom through the menu; undo from the Mac menu bar while in Write
const E = CC.E, U = CC.UI, L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms)); await slp(2500);
window.addEventListener('error', (e) => L('ERROR', e.message.slice(0, 160)));
const menu = (m, label) => { document.querySelector(`#menus [data-menu="${m}"]`).click(); const b = [...document.querySelectorAll('.pop.menu button')].find((x) => x.textContent.startsWith(label)); if (!b) { L('no item', label); U.closePop(); return; } b.click(); };
for (const l of ['Zoom in', 'Zoom in', 'Zoom out', 'Actual size', 'Fit page']) { const z = E.view.z; menu('View', l); const z1 = E.view.z; await slp(1200); L(l, z, z1, E.view.z); }
const n = CC.make.shape({ x: 50, y: 50 }); E.add(n); const items = () => E.doc.pages[0].items.length; const i0 = items();
CC.W.newDoc(); await slp(700); const b = CC.W.x.body; b.focus(); document.execCommand('insertText', false, 'Hello '); await slp(100); const t0 = b.textContent;
window.EpicCommand('undo'); await slp(300); L('menu-bar Undo in Write: words changed', b.textContent !== t0, 'design items', i0, '->', items());
