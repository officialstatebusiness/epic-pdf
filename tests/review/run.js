'use strict';
// node tests/review/run.js   Logic tests for the review fixes of 22 Dec 2026 (Write mode, tabs, saving). No app, no page.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const D = require('./dom.js'), JS = path.join(process.env.WEB || path.join(__dirname, '../../web'), 'js');
let good = 0, bad = 0;
const test = async (name, fn) => { try { await fn(); good++; console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 12).join('\n     ')); } };
const tick = (n = 5) => new Promise((r) => { const go = () => (n-- ? setImmediate(go) : r()); go(); });

const start = async (o = {}) => {
  D.document.documentElement.replaceChildren();
  for (const id of ['writer', 'title', 'modal-root', 'tabs', 'toasts']) { const e = D.document.createElement(id === 'title' ? 'input' : 'div'); e.id = id; D.document.documentElement.appendChild(e); }
  const timers = new Map(); let tn = 0;
  const store = new Map(), saves = [], toasts = [];
  const w = { document: D.document, DOMParser: D.DOMParser, Node: D.Node, NodeFilter: { SHOW_TEXT: 4 }, console, URL, TextEncoder, Blob, File, atob, btoa, setImmediate, EPIC_WIN: '',
    getSelection: () => ({ rangeCount: 0, isCollapsed: true, toString: () => '' }), getComputedStyle: (e) => Object.assign({ fontFamily: '', fontSize: '16px' }, e.style),
    setTimeout: (f, ms) => { if (!ms || ms < 100) { setImmediate(f); return 0; } timers.set(++tn, { f, ms }); return tn; }, clearTimeout: (i) => timers.delete(i), setInterval: (f, ms) => { timers.set(++tn, { f, ms, every: true }); return tn; }, clearInterval: (i) => timers.delete(i),
    indexedDB: {}, BroadcastChannel: undefined };
  w.window = w; w.document.createRange = () => { throw new Error('no ranges in this test'); };
  const ctx = vm.createContext(w), load = (f) => vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), ctx, { filename: f });
  load('util.js');
  const CC = w.CC;
  Object.assign(CC.store, { get: async (k) => { await tick(1); return store.has(k) ? structuredClone(store.get(k)) : undefined; }, set: async (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))); }, del: async (k) => { store.delete(k); } });
  CC.toast = (t) => toasts.push(t);
  CC.UI = { prefs: { check: false }, mode: 'write', fontList: () => ['Georgia'], setMode: (m) => { CC.UI.mode = m; if (m === 'write') CC.W.show(); if (CC.Tabs) CC.Tabs.onMode(m); }, safety: { use() {}, pack: async (d) => ({ json: JSON.stringify(d), big: [] }), unpack: async (j) => JSON.parse(j) }, menuMore: {}, saveAuto: async () => {}, dirty: false, path: null, unpark: async (p) => { CC.E.doc = p.doc; CC.UI.path = p.path; CC.UI.dirty = p.dirty; } };
  CC.Host = { kind: 'mac', has: () => false, call: o.host || (async () => null) };
  CC.R = { fontFamily: (f) => f }; CC.Docs = { remember() {} }; CC.Start = { show() {} };
  CC.X = { designFile: (d) => JSON.stringify(d) }; CC.newDoc = (a, b) => ({ title: 'Untitled design', pages: [], assets: {}, a, b });
  CC.E = { doc: CC.newDoc(1, 1), prune() {}, hist: {}, page: null, view: {} };
  CC.DocxIn = { stack: (f) => f };
  load('save.js'); load('writer.js'); load('pageview.js');
  if (o.tabs) load('tabs.js');
  if (o.before) o.before(CC, store);
  await CC.W.init();
  return { w, CC, W: CC.W, store, timers, toasts, saves, body: CC.W.x.body, load };
};
const docxText = (u8) => Buffer.from(u8).toString('utf8');   // (the file is stored, not squeezed, so its parts can be read as they are)

(async () => {
  await test('6  blocks: a list item with a smaller list keeps its own words, code only when asked for', async () => {
    const { W, body } = await start();
    body.innerHTML = '<p>One</p><ul><li>Parent<ul><li>Child</li></ul></li></ul><pre>code here</pre><table><tbody><tr><td>\n<p>In cell</p>\n</td><td>Bare</td></tr></tbody></table><blockquote><h4>Q</h4></blockquote>';
    const t = (c) => [...W._t.blocks(c)].map((b) => b.tagName + ':' + W._t.textOf(b));
    assert.deepEqual(t(false), ['P:One', 'LI:Parent', 'LI:Child', 'P:In cell', 'TD:Bare', 'H4:Q']);
    assert.ok(t(true).includes('PRE:code here'));
  });

  await test('7  footnotes: a note added above another, one added after a deletion, old notes without ids', async () => {
    const { W, body } = await start();
    const show = () => [body.querySelectorAll('sup.fn').map((s) => s.textContent).join(), body.querySelector('.footnotes').querySelectorAll('p').map((p) => p.textContent).join('|')];
    body.innerHTML = '<p>a<sup class="fn" data-fn="x">0</sup> b<sup class="fn">1</sup> c<sup class="fn">2</sup></p><div class="footnotes"><hr><p><sup>1</sup> first</p><p><sup>2</sup> second</p><p>more of second</p><p data-fn="x"><sup>0</sup> new</p></div>';
    W._t.renumberNotes();
    assert.deepEqual(show(), ['1,2,3', '1 new|2 first|3 second|more of second']);
    body.innerHTML = '<p>b<sup class="fn">2</sup> c<sup class="fn" data-fn="y">0</sup></p><div class="footnotes"><hr><p><sup>1</sup> orphan</p><p><sup>2</sup> kept</p><p data-fn="y"><sup>0</sup> late</p></div>';
    W._t.renumberNotes();
    assert.deepEqual(show(), ['1,2', '1 kept|2 late|3 orphan']);   // the note whose mark was deleted is not thrown away
    assert.equal(body.querySelector('.footnotes').children[0].tagName, 'HR');
  });
  await test('7  footnotes that came in with an opened document keep their numbers; added ones count on', async () => {
    const { W, body } = await start();
    body.innerHTML = '<p data-src="q:0">a<sup class="fn" data-fn="x">0</sup> b<sup>1</sup> c<sup><sup>2</sup></sup></p><div class="footnotes"><p><sup>1</sup> one</p><p><sup>2</sup> two</p><p data-fn="x"><sup>0</sup> new</p></div>';
    W._t.renumberNotes(); W._t.renumberNotes();
    assert.equal(body.querySelector('p').textContent, 'a3 b1 c2');
    assert.equal(body.querySelector('.footnotes').querySelectorAll('p').map((p) => p.textContent).join('|'), '1 one|2 two|3 new');
  });

  const grid = (W, table) => { const m = W._t.cellMap(table), n = table.rows.length; return [...Array(n).keys()].map((y) => { const row = []; for (const c of m) if (c.row <= y && y < c.row + c.cell.rowSpan) for (let i = 0; i < c.span; i++) row[c.col + i] = c.cell.textContent || '.'; return row.join(''); }); };
  const T = '<table><colgroup><col><col><col></colgroup><tbody><tr><td>a</td><td>b</td><td>c</td></tr><tr><td colspan="2">D</td><td>e</td></tr><tr><td rowspan="2">F</td><td>g</td><td>h</td></tr><tr><td>i</td><td>j</td></tr></tbody></table>';
  const col = async (pick, add, html = T) => { const { W, body } = await start(); body.innerHTML = html; const t = body.querySelector('table'); W._t.columnOp(t, t.querySelectorAll('td').find((c) => c.textContent === pick), add); return { g: body.querySelector('table') ? grid(W, t) : null, cols: t.querySelectorAll('col').length }; };
  await test('12 table: a column added or taken out where cells are merged', async () => {
    assert.deepEqual(await col('c', true), { g: ['abc.', 'DDe.', 'Fgh.', 'Fij.'], cols: 4 });
    assert.deepEqual(await col('a', true), { g: ['a.bc', 'DDDe', 'F.gh', 'F.ij'], cols: 4 });
    assert.deepEqual(await col('D', true), { g: ['ab.c', 'DD.e', 'Fg.h', 'Fi.j'], cols: 4 });
    assert.deepEqual(await col('c', false), { g: ['ab', 'DD', 'Fg', 'Fi'], cols: 2 });
    assert.deepEqual(await col('a', false), { g: ['bc', 'De', 'gh', 'ij'], cols: 2 });
    assert.equal((await col('x', false, '<table><tbody><tr><td>x</td></tr></tbody></table>')).g, null);
  });

  await test('9  DOCX: links, code lines, picture sizes, a picture that cannot be read is counted', async () => {
    const { W, body } = await start();
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    body.innerHTML = `<p>See <a href="https://example.com/a?b=1&amp;c=2">this <b>page</b></a> and <a href="#h1">that</a></p><ul><li>top <a href="mailto:a@example.com">mail</a><ul><li>under</li></ul></li></ul><pre>one\ntwo\n</pre><p>x\ny</p><p><img src="${png}" style="width:50%"></p><p><img src="data:image/webp;base64,AAAA"></p>`;
    const im = body.querySelectorAll('img')[0]; im.naturalWidth = 1000; im.naturalHeight = 500;
    const x = docxText(W.docx());
    assert.match(x, /<w:hyperlink r:id="rLnk1" w:history="1"><w:r>.*?this .*?page<\/w:t><\/w:r><\/w:hyperlink>/);
    assert.match(x, /Id="rLnk1" Type="[^"]+\/hyperlink" Target="https:\/\/example\.com\/a\?b=1&amp;c=2" TargetMode="External"/);
    assert.match(x, /Id="rLnk2"[^>]+Target="mailto:a@example\.com"/);
    assert.equal((x.match(/<w:hyperlink /g) || []).length, 2);
    assert.match(x, /one<\/w:t><w:br\/><w:t xml:space="preserve">two<\/w:t><\/w:r><\/w:p>/);
    assert.match(x, />x y</);
    assert.match(x, /<wp:extent cx="2971800" cy="1485900"\/>/);   // half of the 624-pixel column
    assert.equal(W.docxLost, 1);
    assert.equal((x.match(/>under</g) || []).length, 1);
    const xml = x.slice(x.indexOf('<w:document'), x.indexOf('</w:document>')), open = [];
    for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) { if (m[1]) assert.equal(open.pop(), m[2]); else if (!m[3]) open.push(m[2]); }
    assert.deepEqual(open, ['w:document']);
  });

  await test('   text files: Windows line endings; .markdown is Markdown', async () => {
    const { W, body } = await start();
    await W.openFile({ name: 'a.txt', text: async () => 'One\r\ntwo\r\n\r\nThree' });
    assert.equal(body.innerHTML, '<p>One<br>two</p><p>Three</p>');
    await W.openFile({ name: 'a.markdown', text: async () => '# Head\r\n\r\ntext' });
    assert.equal(body.innerHTML, '<h1>Head</h1><p>text</p>');
  });

  await test('   timers: none for a document that was only opened, one after a change, none after saving', async () => {
    const { W, body, timers } = await start({ host: async () => null });
    const ten = () => [...timers.values()].filter((t) => t.ms === 600000).length;
    assert.equal(ten(), 0);
    W.load({ title: 'A', html: '<p>a</p>' }, '/x/a.epic'); assert.equal(ten(), 0);
    body.innerHTML = '<p>ab</p>'; W.x.changed(); W.x.changed(); assert.equal(ten(), 1);
    assert.equal(await W.save(), '/x/a.epic'); assert.equal(ten(), 0); assert.equal(W.state().dirty, false);
  });

  await test('13 a title still being typed is the one that is saved', async () => {
    let asked = null;
    const { CC, W } = await start();
    CC.Save.ask = async (o) => { asked = o.name; return null; };
    CC.$('#title').value = 'My essay'; await W.save();
    assert.equal(asked, 'My essay');
  });

  // two documents on tabs, and a file that takes its time
  const two = async () => {
    const files = {}, gate = {};
    const s = await start({ tabs: true, host: async (cmd, a) => { if (cmd !== 'saveFile') return null; if (gate.wait) await gate.wait; files[a.path] = a.text || Buffer.from(a.b64, 'base64').toString(); return a.path; } });
    await s.CC.Tabs.start(null, { design: false, write: false }); s.CC.UI.mode = 'write';
    s.W.load({ id: 'A', title: 'A', html: '<p>text A</p>' }, '/x/a.epic'); await tick();
    const a = s.CC.Tabs.live.write;
    s.W.load({ id: 'B', title: 'B', html: '<p>text B</p>' }, null); await tick();
    const b = s.CC.Tabs.live.write;
    await s.CC.Tabs.show(a); await tick();
    return Object.assign(s, { files, gate, a, b });
  };
  await test('2  switching tabs while a file is written: the file stays with its own document', async () => {
    const { CC, W, body, files, gate, a, b } = await two();
    body.innerHTML = '<p>text A2</p>'; W.x.changed();
    let open; gate.wait = new Promise((r) => { open = r; });
    const saving = W.save(); await tick();
    await CC.Tabs.show(b); await tick(); open(); await saving; await tick();
    assert.equal(W.state().title, 'B'); assert.equal(W.state().path, null);
    assert.match(files['/x/a.epic'], /text A2/);
    assert.equal(a.path, '/x/a.epic'); assert.equal(a.dirty, false);
    await CC.Tabs.show(a); await tick(); assert.equal(W.state().path, '/x/a.epic'); assert.match(body.innerHTML, /text A2/);
  });
  await test('2  words typed while the file is written are still to be saved', async () => {
    const { W, body, gate } = await two();
    body.innerHTML = '<p>one</p>'; W.x.changed();
    let open; gate.wait = new Promise((r) => { open = r; });
    const saving = W.save(); await tick();
    body.innerHTML = '<p>one two</p>'; W.x.changed(); open(); await saving;
    assert.equal(W.state().dirty, true);
  });

  await test('3  after a crash the recovered text says it has changes, and its file does not replace it', async () => {
    const idx = { v: 1, mode: 'write', live: { design: null, write: 't1' }, list: [{ id: 't1', kind: 'write', title: 'Essay', path: '/x/e.epic', mark: '', dirty: true, work: true }] };
    const { CC, W } = await start({ tabs: true, before: (C, st) => st.set('autosave-write', { doc: { id: 'E', title: 'Essay', html: '<p>newer words</p>' }, path: '/x/e.epic' }) });
    await CC.Tabs.start(idx, { write: true, design: false }); await tick();
    assert.equal(W.state().dirty, true); assert.equal(CC.Tabs.live.write.dirty, true);
    const f = new File(['older'], 'e.epic'); f.path = '/x/e.epic';
    assert.equal(await CC.Tabs.incoming(f), true); assert.match(W.x.body.innerHTML, /newer words/);
  });
  await test('3  a first Save gives the tab the look of its file', async () => {
    const { CC, W, b } = await two();
    await CC.Tabs.show(b); await tick();
    CC.Save.ask = async () => ({ name: 'B', place: 'choose' });
    const host = CC.Host.call; let bytes; CC.Host.call = async (c, a) => { if (c === 'saveFile') { bytes = CC.b64ToBytes(a.b64); return '/x/b.epic'; } return host(c, a); };
    assert.equal(await W.save(), '/x/b.epic'); await tick();
    const f = new File([bytes], 'b.epic'); f.path = '/x/b.epic';
    assert.ok(b.mark); assert.equal(await CC.Tabs.incoming(f), true);
  });
  await test('3  Save as over the file of another tab does not call that tab up to date', async () => {
    const { CC, W, a, b } = await two();
    a.mark = 'as it was'; await CC.Tabs.show(b); await tick();
    CC.Save.ask = async () => ({ name: 'a', place: 'choose' }); CC.Host.call = async (c) => (c === 'saveFile' ? '/x/a.epic' : null);
    await W.save(true); await tick();
    assert.equal(a.mark, 'as it was'); assert.ok(b.mark && b.mark !== a.mark);
  });
  await test('3  quitting writes the list of tabs after the files, so nothing is called unsaved next time', async () => {
    const { CC, W, body, store } = await two();
    body.innerHTML = '<p>last</p>'; W.x.changed(); await CC.Tabs.beforeQuit();
    assert.equal(store.get('tabs').list.find((t) => t.path === '/x/a.epic').dirty, false);
  });
  await test('4  a rebuilt DOCX does not take the place of a tab with work in it', async () => {
    const { CC, a } = await two();
    const f = new File(['new build'], 'w.docx'); f.path = '/x/w.docx';
    Object.assign(a, { src: '/x/w.docx', mark: 'old', path: null, work: true }); await CC.Tabs.show(CC.Tabs.list.find((t) => t !== a && t.kind === 'write')); a.path = null; a.dirty = false; a.work = true;
    assert.equal(await CC.Tabs.incoming(f), false); assert.equal(CC.Tabs._.incoming.into, null);
    a.work = false; assert.ok(CC.Tabs.list.includes(a));
  });

  await test('5  Page view closes when another document comes in', async () => {
    const { CC, W } = await start();
    await CC.PageView.open(); assert.equal(CC.PageView.on, true); assert.ok(W.x.root.classList.contains('viewing'));
    W.load({ title: 'Other', html: '<p>o</p>' }); assert.equal(CC.PageView.on, false); assert.ok(!W.x.root.classList.contains('viewing')); assert.equal(D.document.querySelector('.pv'), null);
  });
  await test('5  the hidden sheet is laid out for measuring, and hidden again', async () => {
    const { CC, W, body } = await start();
    for (const [k, v] of [['offsetTop', 96], ['offsetHeight', 2000]]) Object.defineProperty(body, k, { get: () => (W.x.root.classList.contains('viewing') ? 0 : v) });
    await CC.PageView.open(); assert.equal(D.document.querySelectorAll('.pv-page').length, 3); assert.ok(W.x.root.classList.contains('viewing'));
  });

  await test('10 closing a question from one of its buttons cancels it properly, with or without the ui.js half', async () => {
    const { CC } = await start(); const root = CC.$('#modal-root'); let ended = 0;
    const m = CC.el('div', { class: 'modal-back', onclick: (e) => { if (e.target === m) { ended++; m.remove(); } } }); root.appendChild(m); CC.shutModal(); assert.equal(ended, 1);
    const k = CC.el('div', { class: 'modal-back' }); k.closeModal = () => { ended++; k.remove(); }; root.appendChild(k); CC.shutModal(); assert.equal(ended, 2); assert.equal(root.children.length, 0); CC.shutModal();
  });

  console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
