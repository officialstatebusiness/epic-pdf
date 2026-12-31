// Usage: SCRIPT=iso4.js tests/crawl/run.sh 90 - leaked dialog keys, dialogs over pop-ups, palette, Write inserts, recording Cancel, photo words (no timer replacements)
const E = CC.E, U = CC.UI, L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms)); await slp(2500);
let errs = 0, last = ''; window.addEventListener('error', (e) => { errs++; last = e.message; }); window.addEventListener('unhandledrejection', (e) => L('REJ', String(e.reason)));
const hc = CC.Host.call; CC.Host.call = async (c, a) => (/^(print|saveTo|saveFile|saveFiles)$/.test(c) ? { path: '/fake/x' } : c === 'openFiles' ? [] : hc(c, a));
const key = (k, t) => (t || document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const btn = (re) => [...document.querySelectorAll('.modal button')].find((b) => re.test(b.textContent)); const modal = () => !!document.querySelector('.modal-back'); const toast = () => document.querySelector('#toasts').textContent;
const type = async (v) => { const i = document.querySelector('.modal input'); i.value = v; btn(/^OK$/).click(); await slp(150); };
// Write inserts
CC.W.newDoc(); await slp(700); const b = CC.W.x.body;
const rib = async (tab, re) => { [...document.querySelectorAll('.w-tabs button')].find((x) => x.textContent === tab).click(); [...document.querySelectorAll('.w-bar .wbtn')].find((x) => re.test(x.textContent)).click(); await slp(200); };
const put = (from, to) => { b.innerHTML = '<p>Alpha</p><p>beta gamma delta</p>'; b.focus(); const t = b.children[1].firstChild, r = document.createRange(); r.setStart(t, from); r.setEnd(t, to); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
put(5, 10); await rib('Add', /Link/); await type('https://example.org'); L('link https:', b.children[1].innerHTML);
put(5, 10); document.querySelector('#toasts').textContent = ''; await rib('Add', /Link/); await type('www.example.org'); L('link www.:', b.children[1].innerHTML, 'message:', toast());
put(5, 5); document.querySelector('#toasts').textContent = ''; await rib('Add', /Link/); const linkAsked = modal(); if (linkAsked) await type('https://example.org'); L('link with nothing selected:', b.children[1].innerHTML, 'asked for an address:', linkAsked, 'message:', toast());
put(5, 10); await rib('Add', /Comment/); await type('note'); L('comment:', b.innerHTML);
put(5, 5); await rib('Add', /Symbol/); await type('©'); L('symbol:', b.innerHTML);
put(5, 5); await rib('Add', /Table/); L('table default', document.querySelector('.modal input').value); await type('2 x 2'); L('table:', b.innerHTML.slice(0, 120));
// dialogs removed by hand leave their key handler behind
errs = 0; key('x', b); L('errors per key before', errs);
for (let i = 1; i <= 2; i++) { await rib('Document', /starter/); document.querySelectorAll('.wtpl')[1].click(); await slp(600); errs = 0; key('x', CC.W.x.body); L('after', i, 'starter(s): errors per key press', errs, last); }
await rib('Document', /Snapshots/); btn(/Take snapshot/).click(); await slp(200); const m2 = [...document.querySelectorAll('.modal-back')].pop(); L('dialogs open', document.querySelectorAll('.modal-back').length); [...m2.querySelectorAll('button')].pop().click(); await slp(500); L('after a snapshot: dialogs', document.querySelectorAll('.modal-back').length, (document.querySelector('.modal h2') || {}).textContent); while (modal()) { [...document.querySelectorAll('.modal-actions button')].pop().click(); await slp(50); } errs = 0; key('x', CC.W.x.body); L('errors per key press', errs);
U.setMode('design'); await slp(200);
// colour pop-up inside a dialog
CC.Docs.headerFooter(); await slp(200); document.querySelector('.modal .colorbtn').click(); await slp(100); const pp = document.querySelector('.color-pop'); L('z: pop', getComputedStyle(pp).zIndex, 'dialog', getComputedStyle(document.querySelector('.modal-back')).zIndex); key('Escape'); await slp(150); L('Escape with a colour pop-up over a dialog: dialog', modal(), 'pop-up', !!document.querySelector('.color-pop')); U.closePop(); while (modal()) { btn(/^Cancel$/).click(); await slp(50); }
// palette without the cursor in its box
CC.Cmd.palette(); await slp(100); document.activeElement.blur(); key('Escape'); await slp(100); L('palette after Escape when its box lost the cursor:', !!document.querySelector('.pal-back')); CC.Cmd.palette(); await slp(50); L('palette toggled off', !document.querySelector('.pal-back'));
// photo words
await CC.Studio.open(); await slp(300); const S = CC.Studio._; S.addText([200, 200]); await slp(200); errs = 0; document.activeElement.blur(); S.docMatrix('Rotate right', [0, 1, -1, 0, S.D.h, 0], true); await slp(300); L('photo rotate with words: errors', errs, 'layers', S.D.layers.map((l) => l.kind).join()); S.xfStart(); await slp(100); key('Escape'); await slp(100); L('transform ended by Escape', !S.xf); await CC.Studio.close(true);
// recording: Escape, then Cancel
E.add(CC.make.shape({ x: 5, y: 5 })); U.exportDialog('video'); await slp(400); btn(/^Export$/).click(); await slp(1500); L('recording box', !!document.querySelector('.rec')); if (document.querySelector('.rec')) { key('Escape'); await slp(1000); L('after Escape', !!document.querySelector('.rec')); const c = [...document.querySelectorAll('.rec button')].pop(); if (c) c.click(); for (let i = 0; i < 6 && document.querySelector('.rec'); i++) await slp(1000); L('after Cancel', !!document.querySelector('.rec'), toast()); }
