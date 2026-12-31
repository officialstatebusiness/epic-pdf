// Usage: SCRIPT=iso1.js tests/crawl/run.sh 40 - isolated repeats with NO timer or host replacements
const E = CC.E, U = CC.UI, L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms));
window.addEventListener('error', (e) => L('ERROR', e.message.slice(0, 120), ((e.error || {}).stack || '').split('\n').slice(0, 3).join(' < ')));
window.addEventListener('unhandledrejection', (e) => L('REJ', String(e.reason && e.reason.stack || e.reason)));
const key = (k) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const st = document.getElementById('stage').getBoundingClientRect(); L('hidden', document.hidden, 'stage', st.width, st.height);
await slp(1200);
for (const [n, f] of [['zoomBy', () => E.zoomBy(1.25)], ['zoomTo1', () => E.zoomTo(1)], ['fit', () => E.zoomFitSmooth()]]) { const a = JSON.stringify(E.view); f(); const b = JSON.stringify(E.view); await slp(1500); L(n, a, b, JSON.stringify(E.view)); }
// 1 tab right-click
document.querySelector('#tabs .tab').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 60 })); await slp(300); L('tab menu shown', !!document.querySelector('.pop.menu'));
// 2 colour and font pop, Escape; the selection
const n = CC.make.text({ x: 50, y: 50, text: 'hi' }); E.add(n); await slp(300);
document.querySelector('#inspector .fontbtn').click(); await slp(200); L('font pop', !!document.querySelector('.font-pop'), 'focus', document.activeElement.className); key('Escape'); await slp(200); L('after Escape: font pop', !!document.querySelector('.font-pop'), 'selected', E.sel.size); U.closePop(); document.activeElement.blur();
E.select(n.id); await slp(200); document.querySelector('#inspector .colorbtn').click(); await slp(100); key('Escape'); await slp(200); L('after Escape: colour pop', !!document.querySelector('.color-pop'), 'selected', E.sel.size); U.closePop();
// 3 agreement
CC.Terms.show(false); await slp(100); key('Escape'); await slp(100); L('agreement open after Escape', !!document.querySelector('.terms-back')); const tClose = document.querySelector('.terms-back .btn.accent'); if (tClose) tClose.click();   // Escape already closes it when it is opened again to read
// 4 ask
CC.Tools.ask(); await slp(300); L('ask focus', document.activeElement.tagName); key('Escape'); await slp(200); L('ask open after Escape', !!document.querySelector('.modal-back')); const c = [...document.querySelectorAll('.modal-actions button')].pop(); if (c) c.click();
// 5 last tab closed
for (const t of CC.Tabs.list) { t.dirty = false; t.work = false; } U.dirty = false; const p = CC.Tabs.close(CC.Tabs.active()); await slp(1500); L('tabs', CC.Tabs.list.length, 'start', CC.Start.open(), 'modal', !!document.querySelector('.modal-back')); key('Escape'); await slp(300);
L('after Escape: tabs', CC.Tabs.list.length, 'mode', U.mode); E.add(CC.make.shape({ x: 5, y: 5 })); await slp(1200); L('after drawing: tabs', CC.Tabs.list.length);
