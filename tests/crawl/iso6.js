// Usage: SCRIPT=iso6.js tests/crawl/run.sh 60 - footnote numbers; Escape in the crop & edit window (no timer replacements)
const E = CC.E, U = CC.UI, L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms)); await slp(2500);
const key = (k) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
CC.W.newDoc(); await slp(700); const b = CC.W.x.body; b.innerHTML = '<p>Alpha one</p><p>Beta two</p>'; [...document.querySelectorAll('.w-tabs button')].find((x) => x.textContent === 'Add').click();
for (const n of [1, 2]) { b.focus(); [...document.querySelectorAll('.w-bar .wbtn')].find((y) => /Footnote/.test(y.textContent)).click(); await slp(300); document.querySelector('.modal input').value = 'note ' + n; document.querySelector('.modal-actions .accent').click(); await slp(500); }
L('two footnotes:', b.innerHTML); L('sup.fn found', b.querySelectorAll('sup.fn').length);
document.execCommand('insertHTML', false, '<ul class="checks"><li>To do</li></ul><div class="callout tip"><p><b>Tip:</b> x</p></div><p>end</p>'); L('checklist and tip box keep their classes:', !!b.querySelector('ul.checks'), !!b.querySelector('.callout.tip'));
U.setMode('design'); const c = document.createElement('canvas'); c.width = 200; c.height = 150; const g = c.getContext('2d'); g.fillStyle = '#48c'; g.fillRect(0, 0, 200, 150);
const n = await epic.image(E.doc, E.doc.pages[0], c.toDataURL(), { x: 100, y: 100 }); E.commit(); E.select(n.id); await slp(300);
CC.Photo.editNode(n); await slp(800); const f = [...document.querySelectorAll('button')].find((x) => /⟲ Left/.test(x.textContent)); L('editor open', !!f); f.click(); await slp(500);
for (let i = 1; i <= 3; i++) { key('Escape'); await slp(400); L('Escape', i, 'questions open', document.querySelectorAll('.modal-back').length, 'focus', document.activeElement.tagName, document.activeElement.textContent.slice(0, 20)); }
for (let i = 0; i < 4 && document.querySelector('.modal-back'); i++) { const m = [...document.querySelectorAll('.modal-back')].pop(); L('buttons', [...m.querySelectorAll('.modal-actions button')].map((x) => x.textContent).join('/')); m.querySelector('.modal-actions button').click(); await slp(400); }
L('left', document.querySelectorAll('.modal-back').length);
