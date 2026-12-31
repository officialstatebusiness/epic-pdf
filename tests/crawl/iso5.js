// Usage: SCRIPT=iso5.js tests/crawl/run.sh 60 - where Write's dialogs put their result, before and after keeping the cursor's place (no timer replacements)
const U = CC.UI, L = epic.log, slp = (ms) => new Promise((r) => setTimeout(r, ms)); await slp(2500);
const btn = (re) => [...document.querySelectorAll('.modal button')].find((b) => re.test(b.textContent));
CC.W.newDoc(); await slp(700); const b = CC.W.x.body;
const rib = async (tab, re) => { [...document.querySelectorAll('.w-tabs button')].find((x) => x.textContent === tab).click(); await slp(100); const x = [...document.querySelectorAll('.w-bar .wbtn')].find((y) => re.test(y.textContent)); x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); x.click(); await slp(1200); };
const put = async (from, to) => { b.innerHTML = '<p>Alpha</p><p>beta gamma delta</p>'; b.focus(); const t = b.children[1].firstChild, r = document.createRange(); r.setStart(t, from); r.setEnd(t, to); const s = getSelection(); s.removeAllRanges(); s.addRange(r); await slp(1100); };
const ok = async (v) => { const i = document.querySelector('.modal input'); if (v != null) i.value = v; const a = document.querySelector('.modal-actions .accent'); a.click(); await slp(1100); document.querySelectorAll('.toast').forEach((t) => L('  message:', t.textContent)); };
const round = async (tag) => {
  L('---', tag, 'document has focus', document.hasFocus());
  await put(5, 10); await rib('Add', /Link/); await ok('https://example.org'); L('link on "gamma":', b.innerHTML);
  await put(5, 10); await rib('Add', /Link/); await ok('www.example.org'); L('link www. on "gamma":', b.innerHTML);
  await put(10, 10); await rib('Add', /Symbol/); await ok('©'); L('symbol after "gamma":', b.innerHTML);
  await put(10, 10); await rib('Add', /Footnote/); await ok('note'); L('footnote after "gamma":', b.innerHTML);
  await put(5, 10); await rib('Add', /Comment/); await ok('note'); L('comment on "gamma":', b.innerHTML);
  await put(10, 10); await rib('Add', /Table/); await ok('1 x 1'); L('table after "gamma":', b.innerHTML);
  await put(10, 10); await rib('Add', /Cite/); const i = document.querySelectorAll('.modal input'); i[0].value = 'Rivera, A.'; i[1].value = '2020'; if (i[2]) i[2].value = 'T'; i.forEach((x) => { x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }); await ok(null); L('cite after "gamma" (this one remembers its place already):', b.innerHTML.slice(0, 200)); while (document.querySelector('.modal-back')) { [...document.querySelectorAll('.modal-actions button')][0].click(); await slp(50); }
};
await round('as built');
const p0 = U.prompt; U.prompt = async (...a) => { const s = getSelection(), k = s.rangeCount ? s.getRangeAt(0).cloneRange() : null, r = await p0(...a); if (k) { const g = getSelection(); g.removeAllRanges(); g.addRange(k); } return r; };
await round('with the place kept (trial fix)');
// the tab menu, trial fix
const tab = document.querySelector('#tabs .tab'); tab.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopImmediatePropagation(); U.popMenu(e, [['Close tab', () => {}]]); }, true); tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 60 })); L('tab menu when popMenu gets the event:', !!document.querySelector('.pop.menu'));
