'use strict';
// node tests/web/share.js   Editing together: the merge on its own, then two browser windows on one document.
const M = require('../../web/js/share.js');
const only = process.argv.includes('--merge');
// --app: the built Mac app shares (hidden, as a test run), Chrome is the guest. APP=<path to an EpicPDF program> picks another copy.
const inApp = process.argv.includes('--app');
let bad = 0, good = 0;
const ok = (name, cond, d) => { if (cond) { good++; console.log('ok   ' + name); } else { bad++; console.log('FAIL ' + name + (d !== undefined ? '  ' + JSON.stringify(d).slice(0, 600) : '')); } };
const T = (s) => `<p>${s}</p>`;
{
  const B = [T('one two three'), T('second'), T('third')];
  const m = (a, b, base = B) => M.blocks(base, a, b);
  ok('two people in different paragraphs', m([T('one two three!'), B[1], B[2]], [B[0], B[1], T('third?')]).join('') === T('one two three!') + B[1] + T('third?'));
  ok('two people in the same sentence', m([T('zero one two three'), B[1], B[2]], [T('one two three four'), B[1], B[2]])[0] === T('zero one two three four'));
  ok('one makes a word bold while the other types', m([T('one <b>two</b> three'), B[1], B[2]], [T('one two three four'), B[1], B[2]])[0] === T('one <b>two</b> three four'));
  ok('one splits a paragraph while the other types in it', JSON.stringify(m([T('one '), T('two three'), B[1], B[2]], [T('one two three four'), B[1], B[2]]).slice(0, 2)) === JSON.stringify([T('one '), T('two three four')]));
  ok('both add a paragraph in the same place: both stay', m([B[0], T('A'), B[1], B[2]], [B[0], T('B'), B[1], B[2]]).join('') === B[0] + T('A') + T('B') + B[1] + B[2]);
  ok('one deletes a paragraph, the other adds one below', m([B[0], B[2]], [B[0], B[1], T('new'), B[2]]).join('') === B[0] + T('new') + B[2]);
  ok('emoji are not cut in half', M.text('a😀b', 'a😀😀b', 'xa😀b') === 'xa😀😀b');
  const I = (id, o) => id + '\n' + JSON.stringify({ id, ...o });
  const D = [I('p1', { w: 800 }), I('a', { x: 1, y: 1, text: 'Hello' }), I('b', { x: 5 })];
  const k = M.keyed(D, [D[0], I('a', { x: 9, y: 1, text: 'Hello' }), D[2]], [D[0], I('a', { x: 1, y: 1, text: 'Hello you' }), D[2]]);
  ok('design: one moves a text box, the other types in it', k[1] === I('a', { x: 9, y: 1, text: 'Hello you' }), k);
  ok('design: deleted by one, moved by the other: it stays', M.keyed(D, [D[0], D[2]], [D[0], I('a', { x: 7, y: 1, text: 'Hello' }), D[2]]).length === 3);
  ok('design: deleted by one, untouched by the other: gone', M.keyed(D, [D[0], D[2]], D).length === 2);
  ok('design: sent to the back by one, recoloured by the other', M.keyed(D, [D[0], D[2], D[1]], [D[0], D[1], I('b', { x: 5, fill: 'red' })]).join('|') === [D[0], I('b', { x: 5, fill: 'red' }), D[1]].join('|'));
  let threw = 0; for (const p of [null, {}, { l: [[0, 99, []]] }, { l: [[-1, 0, []]] }, { l: [[0, 0, [5]]] }, { l: [[1, 1, []], [0, 2, []]] }, { l: [], m: [] }]) { try { M.apply({ meta: {}, list: B }, p); } catch (e) { threw++; } }
  ok('a malformed change is refused', threw === 7, threw);
}
{
  // many random sessions: one host, three guests, messages arriving late. In the end everybody has the same document,
  // every tag is closed, and every word anybody typed (and nobody deleted) is in it exactly once.
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const copy = (s) => ({ meta: s.meta, list: s.list.slice() });
  let differ = 0, lost = 0, broken = 0, stray = 0, sample = null; const ROUNDS = 400;
  for (let r = 0; r < ROUNDS; r++) {
    const design = r % 2 === 1, kind = design ? 'design' : 'write'; let n = 0;
    const item = (id, o) => id + '\n' + JSON.stringify({ id, ...o });
    const start = { meta: { title: 'T' }, list: design ? [item('pg', { w: 1 }), item('i0', { x: 0, text: 'start' })] : [T('alpha beta gamma'), T('delta'), T('eps')] };
    const hub = new M.Hub(kind, start), typed = [];
    const g = [0, 1, 2].map(() => ({ c: new M.Client(kind, 1, start), local: copy(start), up: [], down: [] }));
    const edit = (s) => {
      const l = s.list, w = `[${n++}]`; typed.push(w);
      if (design) {
        const i = 1 + rnd(l.length - 1), c = rnd(3), o = JSON.parse(l[i].slice(l[i].indexOf('\n') + 1));
        if (c === 0) l.splice(1 + rnd(l.length), 0, item('n' + w, { x: rnd(9), text: w }));
        else { if (c === 1) o.x = rnd(100); const at = rnd(o.text.length + 1); o.text = o.text.slice(0, at).replace(/\[\d*$/, (q) => q) + o.text.slice(at); o.text = rnd(2) ? w + o.text : o.text + w; l[i] = item(o.id, { x: o.x, text: o.text }); }
        return;
      }
      const i = rnd(l.length), c = rnd(4);
      if (c === 0) l.splice(i, 0, T(w));
      else if (c === 1) { const q = l[i].replace(/<\/p>$/, ''); const cut = q.lastIndexOf(' '); if (cut > 3 && !/<b>[^/]*$/.test(q.slice(0, cut))) l.splice(i, 1, q.slice(0, cut) + '</p>', T(w + q.slice(cut))); else l[i] = q + w + '</p>'; }
      else if (c === 2) l[i] = l[i].replace(/<p>/, '<p>' + w);
      else l[i] = l[i].replace(/<\/p>$/, `<b>${w}</b></p>`);
    };
    const send = (q) => { const o = q.c.out(copy(q.local)); if (o) q.up.push(JSON.parse(JSON.stringify(o))); };
    const host = (q) => { const m = q.up.shift(); if (!m) return; const base = hub.at(m.rev), res = hub.take(m.rev, M.apply(base, m.p)); for (const z of g) if (res) z.down.push({ ...res, mine: z === q }); if (!res) q.down.push({ rev: 0, mine: true }); };
    const recv = (q) => { const m = q.down.shift(); if (!m) return; if (!m.rev) { q.local = q.c.step(q.c.rev, q.c.server, true, q.local); return; } q.local = copy(q.c.in(m.rev, m.p, m.mine, q.local)); };
    for (let i = 0; i < 40; i++) { const q = g[rnd(3)]; [() => edit(q.local), () => send(q), () => host(q), () => recv(q), () => recv(q)][rnd(5)](); }
    for (let i = 0; i < 40; i++) for (const q of g) { while (q.down.length) recv(q); send(q); while (q.up.length) host(q); }
    const text = hub.state.list.join('');
    if (g.some((q) => q.local.list.join('') !== text)) differ++;
    if (!design && !M.balanced(text.match(/<[^>]*>|[^<]/g))) broken++;
    const miss = typed.filter((w) => text.split(design ? w : w).length !== (design && text.includes('"id":"n' + w) ? 4 : 2) && !(design && text.includes(w)));
    if (miss.length) { lost++; sample = sample || { r, miss, text }; }
    if (hub.old.size > 400) stray++;
  }
  ok(`${ROUNDS} random sessions: everybody ends with the same document`, !differ, differ);
  ok(`${ROUNDS} random sessions: every tag is closed`, !broken, broken);
  ok(`${ROUNDS} random sessions: every typed word is there`, !lost, { lost, sample });
  const big = Array.from({ length: 4000 }, (_, i) => T('Paragraph number ' + i + ' with some words in it')), a = big.slice(), b = big.slice(); a[10] = T('x'); b[3900] = T('y'); b.splice(2000, 0, T('z'));
  const t = Date.now(); for (let i = 0; i < 20; i++) M.blocks(big, a, b); const ms = (Date.now() - t) / 20;
  ok('a merge in a 4,000-paragraph document takes under 20 ms', ms < 20, ms); console.log('     ' + ms.toFixed(1) + ' ms');
}
console.log(`\nmerge: ${good} passed, ${bad} failed`);
if (only || bad) process.exit(bad ? 1 : 0);

// ---------- two (three) browser windows, the real server from Share.swift, a stand-in for the rest of the Mac app ----------
// Needs a Mac with the Swift compiler, and Chrome (CHROME=/path/to/chrome to use another one). Nothing is installed, the
// browser runs hidden with its own empty profile, and everything made here is removed at the end.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'), WEB = path.join(ROOT, 'web'), PICS = process.env.SHOTS || '';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const STAND_IN = `import Foundation
setvbuf(stdout, nil, _IOLBF, 0)
func say(_ o: [String: Any]) { FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: o) + Data([10])) }
var srv: ShareServer?
Task {
  while let l = readLine() {
    guard let o = try? JSONSerialization.jsonObject(with: Data(l.utf8)) as? [String: Any], let c = o["cmd"] as? String else { continue }
    let n = o["n"] ?? 0, a = o["args"] as? [String: Any] ?? [:]
    switch c {
    case "shareStart":
      let s = ShareServer(root: URL(fileURLWithPath: CommandLine.arguments[1])) { k, id, t in say(["ev": k, "id": id, "text": t]) }
      srv = s
      do { let port = try await s.start(); say(["re": n, "data": ["port": Int(port), "key": s.key, "places": ShareServer.addresses()]]) } catch { say(["re": n, "error": error.localizedDescription]) }
    case "shareSend": srv?.send(a["text"] as! String, to: a["to"] as? [String]); say(["re": n])
    case "shareAdmit": srv?.admit(a["id"] as! String); say(["re": n])
    case "shareKick": srv?.kick(a["id"] as! String, last: a["text"] as? String ?? "{}"); say(["re": n])
    case "shareStop": srv?.stop(); srv = nil; say(["re": n])
    default: say(["re": n, "error": "not in this test"])
    }
  }
  exit(0)
}
RunLoop.main.run()
`;
// what the app does by itself in --app
const OWNER = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 25000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(60)) { const v = await f(); if (v) return v; } throw new Error('waited too long: ' + f); };
const body = () => document.querySelector('.wbody'), all = () => [...body().children].map((b) => b.textContent).join('|');
document.querySelectorAll('.terms-back').forEach((e) => e.remove());
await until(() => CC.E && CC.E.doc);
CC.Start.close(); CC.UI.setMode('write'); CC.W.newDoc(); await sleep(500);
body().innerHTML = '<p>First</p><p>Second</p>'; body().dispatchEvent(new InputEvent('input', { bubbles: true }));
await CC.Share.start(); await epic.write('link.txt', CC.Share.links()[0]);
const card = await until(() => document.querySelector('.share-card')); await epic.write('knock.txt', card.textContent);
[...card.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Can edit').click();
await until(() => all().includes('from Chrome')); await epic.write('got.txt', all());
const r = document.createRange(); body().focus(); r.selectNodeContents(body().children[0]); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r);
document.execCommand('insertText', false, ' from the app');
await until(() => all().includes('thanks')); await sleep(300);
CC.W.cmd('undo'); await sleep(500); await epic.write('undone.txt', all());
await until(() => epic.read(epic.args.go).then(() => true, () => false));
await CC.Share.stop(); await sleep(300); await epic.write('kept.txt', all());
return 'done';
`;
const lines = (stream, fn) => { let b = ''; stream.setEncoding('utf8'); stream.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { fn(b.slice(0, i)); b = b.slice(i + 1); } }); };
const windows = async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-share-')); let chrome, srv, web;
  good = bad = 0;
  // also when something here breaks outside the main line, or on Ctrl-C: nothing stays behind
  const clean = () => { if (chrome) chrome.kill('SIGKILL'); if (srv) srv.kill('SIGKILL'); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch (e) { /* the system's own temporary folder */ } };
  process.once('uncaughtException', (e) => { console.log('FAIL broke: ' + (e.stack || e).split('\n').slice(0, 4).join(' | ')); clean(); process.exit(1); });
  process.once('SIGINT', () => { clean(); process.exit(1); });
  try {
    if (!inApp) fs.writeFileSync(path.join(tmp, 'main.swift'), STAND_IN);
    if (!inApp) execFileSync('xcrun', ['swiftc', path.join(tmp, 'main.swift'), path.join(ROOT, 'mac/Sources/EpicPDF/Share.swift'), '-target', 'arm64-apple-macos13.0', '-o', path.join(tmp, 'srv')], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (!inApp) srv = spawn(path.join(tmp, 'srv'), [WEB], { stdio: ['pipe', 'pipe', 'inherit'] });
    // the host's page comes from here, like it comes from the app's own folder
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
    web = http.createServer((q, r) => { const f = path.join(WEB, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
    await new Promise((r) => web.listen(0, '127.0.0.1', r));
    chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + path.join(tmp, 'profile'), '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--disable-extensions', '--disable-background-networking', '--disable-sync', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const at = await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('Chrome did not start')), 20000); lines(chrome.stderr, (l) => { const m = /listening on (ws:\S+)/.exec(l); if (m) { clearTimeout(t); res(m[1]); } }); });
    const ws = new WebSocket(at); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let seq = 0; const open = new Map(), pages = new Map();
    const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; open.set(id, { res, rej, method }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const o = open.get(m.id); open.delete(m.id); return m.error ? o.rej(new Error(o.method + ': ' + m.error.message)) : o.res(m.result); }
      const p = pages.get(m.sessionId); if (!p) return;
      if (m.method === 'Runtime.exceptionThrown') p.errors.push(((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text).slice(0, 300));
      if (m.method === 'Runtime.bindingCalled') p.asked(JSON.parse(m.params.payload), p);
      if (m.method === 'Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog', { accept: false }, m.sessionId).catch(() => {});
    };
    const page = async (url, before, asked) => {
      const { browserContextId } = await cdp('Target.createBrowserContext');
      const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId, width: 1400, height: 900 });
      const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
      const p = { errors: [], asked: asked || (() => {}) }; pages.set(sessionId, p);
      const c = p.cdp = (m, a) => cdp(m, a, sessionId);
      await c('Runtime.enable'); await c('Page.enable'); await c('Emulation.setFocusEmulationEnabled', { enabled: true });
      if (before) { await c('Runtime.addBinding', { name: '__host' }); await c('Page.addScriptToEvaluateOnNewDocument', { source: before }); }
      p.ev = async (f, ...a) => {
        const r = await c('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
        return r.result.value;
      };
      p.until = async (f, arg, ms = 8000) => { const t = Date.now(); for (;;) { let v = false; try { v = await p.ev(f, arg); } catch (e) { if (Date.now() - t > ms) throw e; } if (v) return v; if (Date.now() - t > ms) return false; await wait(60); } };
      p.click = async (s, text) => {
        const q = await p.until((x) => { const e = [...document.querySelectorAll(x.s)].filter((b) => b.getClientRects().length && (!x.text || b.textContent.trim() === x.text)).pop(); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, { s, text });
        if (!q) throw new Error(`nothing to click: ${s} ${text || ''}`);
        for (const type of ['mousePressed', 'mouseReleased']) await c('Input.dispatchMouseEvent', { type, x: q[0], y: q[1], button: 'left', clickCount: 1 });
      };
      p.type = async (t, gap = 0) => { for (const ch of t) { await c('Input.insertText', { text: ch }); if (gap) await wait(gap); } };
      p.key = async (key, code, n, mods = 0) => { const t = key === 'Enter' ? { text: '\r' } : {}; for (const type of [t.text ? 'keyDown' : 'rawKeyDown', 'keyUp']) await c('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: n, modifiers: mods, ...(type === 'keyUp' ? {} : t) }); };
      const snap = async (name) => fs.writeFileSync(path.join(PICS, name + '.png'), Buffer.from((await c('Page.captureScreenshot')).data, 'base64'));
      const dark = (on) => p.ev((d) => { document.documentElement.classList.toggle('dark', d); }, on);
      p.shot = async (name) => { if (!PICS) return; await snap(name); await dark(true); await wait(350); await snap(name + '-dark'); await dark(false); };
      p.go = async (u) => { await c('Page.navigate', { url: u }); await p.until(() => document.readyState === 'complete' && !!window.CC && !!CC.Share); await wait(900); };
      p.terms = async () => { if (await p.ev(() => !!document.querySelector('.terms-back'))) { await p.click('.terms-back input[type=checkbox]'); await p.click('.terms-back button.accent'); await wait(300); } };
      await p.go(url); return p;
    };

    // helpers that run in the pages
    const text = (p) => p.ev(() => [...document.querySelectorAll('.wbody > *')].map((b) => b.textContent));
    const caret = (p, i, end = true) => p.ev((x, e) => { const b = document.querySelectorAll('.wbody > *')[x], r = document.createRange(); document.querySelector('.wbody').focus(); r.selectNodeContents(b); r.collapse(!e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, i, end);
    if (inApp) {
      const APP = process.env.APP || path.join(ROOT, 'build/EPIC PDF.app/Contents/MacOS/EpicPDF');
      if (APP.startsWith('/Applications/')) throw new Error('never the installed app');
      const out = path.join(tmp, 'out'); fs.mkdirSync(out); fs.writeFileSync(path.join(tmp, 'owner.js'), OWNER);
      const said = async (name, ms = 20000) => { const f = path.join(out, name + '.txt'); for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (fs.existsSync(f)) { await wait(60); return fs.readFileSync(f, 'utf8'); } return ''; };
      srv = spawn(APP, ['--script', path.join(tmp, 'owner.js'), '--out', out, 'go=' + path.join(out, 'go.txt')], { stdio: ['ignore', 'pipe', 'pipe'] });
      let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
      const ended = new Promise((q) => srv.once('exit', q));
      console.log('\n== the Mac app shares, Chrome joins');
      const link = await said('link', 40000);
      ok('the app gives a link', /^http:\/\/[\w.-]+:\d+\/#join-\w+/.test(link), link || log.slice(-600));
      if (link) {
        const g = await page(link); await g.terms();
        await g.ev(() => { document.querySelector('.share-gate input').value = 'Gus'; }); await g.click('.share-gate button', 'Ask to join');
        ok('the app shows who knocks', (await said('knock')).includes('Gus'));
        ok('the guest gets the document', await g.until(() => { const b = document.querySelector('.wbody'); return b && b.textContent === 'FirstSecond'; }), await g.ev(() => document.body.innerText.slice(0, 200)));
        await caret(g, 1); await g.type(' from Chrome');
        ok('what the guest types reaches the app', (await said('got')) === 'First|Second from Chrome', await said('got', 100));
        ok('what the app types reaches the guest', await g.until(() => document.querySelector('.wbody').textContent.includes('First from the app')), await text(g));
        await caret(g, 1); await g.type(' thanks');
        ok('undo in the app takes back the app’s words only', (await said('undone')) === 'First|Second from Chrome thanks', await said('undone', 100));
        ok('… on the guest’s page too', await g.until(() => document.querySelector('.wbody').textContent === 'FirstSecond from Chrome thanks'), await text(g));
        await g.ev(() => { document.title = 'seen'; }); fs.writeFileSync(path.join(out, 'go.txt'), 'x');
        ok('stopping in the app ends it for the guest', await g.until(() => document.body.innerText.includes('Sharing has ended'), 0, 20000));
        ok('the owner keeps the whole document', (await said('kept')) === 'First|Second from Chrome thanks', await said('kept', 100));
        ok('nobody answers at the link any more', await fetch(link.split('#')[0]).then(() => false, () => true));
        ok('no errors on the guest’s page', !g.errors.length, g.errors.slice(0, 4));
        const code = await Promise.race([ended, wait(15000).then(() => 'still running')]);
        ok('the app ended by itself without an error', code === 0, [code, log.slice(-600)]);
      }
      return;
    }

    // the stand-in for the app: what the page asks for goes to the server, what the server says goes to the page
    let host; const asks = new Map(); let n = 0;
    const tell = (f, ...a) => host.ev(f, ...a).catch((e) => host.errors.push('stand-in: ' + e.message));
    lines(srv.stdout, (l) => { const m = JSON.parse(l); if (m.ev) return tell((k, i, t) => { EpicShareEvent(k, i, t); }, m.ev, m.id, m.text); const id = asks.get(m.re); asks.delete(m.re); tell((i, r) => { __back(i, r); }, id, m.error ? { error: m.error } : { data: m.data === undefined ? null : m.data }); });
    host = await page(`http://127.0.0.1:${web.address().port}/index.html`,
      `(() => { const w = new Map(); let n = 0; window.__back = (i, r) => { const f = w.get(i); w.delete(i); if (f) f(r); }; window.webkit = { messageHandlers: { epic: { postMessage: (m) => new Promise((r) => { w.set(++n, r); __host(JSON.stringify({ i: n, cmd: m.cmd, args: m.args })); }) } } }; })()`,
      (m, p) => { host = p; asks.set(++n, m.i); srv.stdin.write(JSON.stringify({ n, cmd: m.cmd, args: m.args || {} }) + '\n'); });
    await host.terms();
    const again = await host.ev(async () => { const now = await CC.store.get('terms'), out = [await CC.Terms.accepted()]; await CC.store.set('terms', { v: 3 }); out.push(await CC.Terms.accepted()); await CC.store.set('terms', now); return out; });
    ok('who agreed to the old terms is asked again, who agreed to these is not', again[0] === true && again[1] === false, again);

    const same = async (what, ...ps) => { let a; for (let i = 0; i < 80; i++) { a = await Promise.all(ps.map((p) => p.ev(() => document.querySelector('.wbody').innerHTML.replace(/ (class|style)=""/g, '')))); if (a.every((x) => x === a[0])) return ok(what, true); await wait(100); } ok(what, false, a.map((x) => x.slice(0, 260))); };
    const join = async (link, name, answer) => {
      const p = await page(link);
      ok(`${name} is shown the terms before joining, with the part about editing together`, await p.ev(() => { const b = document.querySelector('.terms-back'); if (!b || !b.querySelector('button.accent').disabled) return false; [...b.querySelectorAll('.terms-tabs button')][1].click(); return b.textContent.includes('Editing together') && b.textContent.includes('not encrypted'); }));
      await p.terms();
      if (name === 'Ana') { await p.until(() => !!document.querySelector('.share-gate input')); await p.shot('0-name'); }
      await p.ev((v) => { document.querySelector('.share-gate input').value = v; }, name); await p.click('.share-gate button', 'Ask to join');
      ok(`${name} knocks and the owner sees the name`, await host.until((v) => [...document.querySelectorAll('.share-card')].some((c) => c.textContent.includes(v)), name));
      if (name === 'Ana') { await p.shot('1-waiting'); await host.shot('2-knock'); ok('nothing of the document is there before the owner says yes', await p.ev(() => !document.body.textContent.includes('First paragraph'))); }
      await host.click('.share-card button', answer);
      ok(`${name} is let in`, await p.until(() => !document.querySelector('.share-gate') && !!document.querySelector('#shareBtn.on')));
      return p;
    };
    const share = async () => {
      await host.click('#shareBtn'); await host.click('button', 'Start sharing');
      const link = await host.until(() => { const i = document.querySelector('.share-link input'); return i && i.value; });
      if (!link) throw new Error('no link: ' + await host.ev(() => document.body.innerText.slice(-300)));
      return link;
    };

    console.log('\n== a document');
    await host.ev(() => { CC.Start.close(); CC.UI.setMode && CC.UI.setMode('write'); CC.W.newDoc(); });
    await wait(500);
    await host.ev(() => { document.querySelector('.wbody').innerHTML = '<p>First paragraph</p><p>Second paragraph</p><p>Third paragraph</p>'; document.querySelector('.wbody').dispatchEvent(new InputEvent('input', { bubbles: true })); });
    const link = await share(); await host.shot('3-link');
    ok('the link has the Mac’s own address', /^http:\/\/[\w.-]+:\d+\/#join-\w+/.test(link), link);
    await host.click('button', 'Done');
    const ana = await join(link, 'Ana', 'Can edit');
    await same('Ana has the same document', host, ana);
    ok('Ana’s page is not a secure one, like on a real network', await ana.ev(() => location.hostname === 'localhost' || !isSecureContext));
    await caret(ana, 2); await ana.type(' typed by Ana');
    ok('what Ana types reaches the owner', await host.until(() => document.querySelector('.wbody').textContent.includes('Third paragraph typed by Ana')), await text(host));
    await caret(host, 0); await host.type(' typed by the owner');
    ok('what the owner types reaches Ana', await ana.until(() => document.querySelector('.wbody').textContent.includes('First paragraph typed by the owner')), await text(ana));
    ok('the owner sees Ana’s name at her cursor', await host.until(() => [...document.querySelectorAll('.share-flag')].some((f) => f.textContent === 'Ana')));
    await host.shot('4-cursor'); await ana.shot('5-guest');
    await caret(ana, 1); await caret(host, 1, false);
    await Promise.all([ana.type(' and the end of the line', 25), host.type('The start, ', 45)]);
    await same('both type in the same sentence at once: same result', host, ana);
    ok('… and no letter is lost or moved', (await text(host))[1] === 'The start, Second paragraph and the end of the line', (await text(host))[1]);
    await wait(1400);   // so that what follows is a step of its own
    const lines0 = (await text(host)).length;
    await caret(ana, 2); await caret(host, 0, false);
    await Promise.all([ana.type(' while more is coming in', 20), (async () => { for (let i = 0; i < 6; i++) { await host.key('Enter', 'Enter', 13); await host.ev(() => document.execCommand('insertText', false, 'line')); await wait(70); } })()]);
    await same('the owner adds lines above while Ana types: same result', host, ana);
    ok('… six new lines were really made', (await text(host)).length === lines0 + 6, await text(host));
    ok('… and Ana’s cursor stayed in her line', (await text(ana)).some((t) => t.endsWith('typed by Ana while more is coming in')), await text(ana));
    const full = JSON.stringify(await text(host));
    await host.ev(() => CC.W.cmd('undo')); await wait(300);
    await same('the owner undoes a step: same result', host, ana);
    ok('… the owner’s six lines are gone', (await text(host)).length === lines0 && !(await text(host)).some((t) => t.includes('line') && !t.includes('end of the line')), await text(host));
    ok('… and Ana’s words are still there', (await text(host)).some((t) => t.includes('while more is coming in')), await text(host));
    await host.ev(() => CC.W.cmd('redo')); await wait(300);
    await same('the owner brings the step back: same result', host, ana);
    await wait(1400);
    ok('typing right after undo and redo is a step of its own', await host.ev(async () => {
      const say = (t) => { document.execCommand('insertText', false, t); CC.Share.sync(); }, all = () => document.querySelector('.wbody').textContent;
      say('one'); CC.W.cmd('undo'); CC.W.cmd('redo');
      const b = document.querySelector('.wbody'), r = document.createRange(); b.focus(); r.selectNodeContents(b.lastElementChild); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r);
      say('two'); CC.W.cmd('undo'); const kept = all().includes('one') && !all().includes('two'); CC.W.cmd('undo'); return kept && !all().includes('one');
    }), await text(host));
    await same('… and both sides still agree', host, ana);
    ok('… and everything is as it was', JSON.stringify(await text(host)) === full, await text(host));

    const ben = await join(link, 'Ben', 'Only look');
    await same('Ben has the document as it is now', host, ben);
    const was = JSON.stringify(await text(host));
    await caret(ben, 0); await ben.type('BEN'); await wait(700);
    ok('Ben can only look: his typing changes nothing', JSON.stringify(await text(host)) === was && !JSON.stringify(await text(ben)).includes('BEN'), await text(ben));
    ok('everyone sees who is there', await ana.until(() => document.querySelector('#shareBtn').textContent.trim() === 'Share · 2'), await ana.ev(() => document.querySelector('#shareBtn').textContent));
    await host.click('#shareBtn'); await wait(300); await host.shot('6-people'); await host.click('button', 'Done');

    const pic = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await caret(ana, 0); await ana.ev((s) => { document.execCommand('insertHTML', false, `<img src="${s}">`); }, pic);
    ok('a picture Ana puts in reaches the owner', await host.until((s) => [...document.querySelectorAll('.wbody img')].some((i) => i.src === s), pic));
    ok('… and Ben', await ben.until((s) => [...document.querySelectorAll('.wbody img')].some((i) => i.src === s), pic));
    await ana.go('about:blank').catch(() => {}); await ana.go(link);
    ok('Ana loads the page again and is back without asking', await ana.until(() => !document.querySelector('.share-gate') && !!document.querySelector('#shareBtn.on'), null, 12000), await ana.ev(() => (document.querySelector('.share-gate') || document.body).innerText.slice(0, 200)));
    await same('… with the same document', host, ana);
    await host.ev(() => CC.Share.stop());
    ok('the owner stops: Ana is told', await ana.until(() => !document.querySelector('#shareBtn.on')));
    await wait(300); await ana.shot('7-stopped');
    ok('the owner’s document is still open', JSON.stringify(await text(host)).includes('typed by Ana'));

    console.log('\n== a design');
    await host.ev(() => { CC.UI.openDoc(CC.newDoc(800, 600), null); }); await wait(700);
    const link2 = await share(); await host.click('button', 'Done');
    ok('a new sharing has a new link', link2 !== link);
    const cy = await join(link2, 'Cy', 'Can edit');
    const things = (p) => p.ev(() => CC.E.doc.pages.map((g) => g.items.map((i) => [i.id, i.kind, Math.round(i.x), Math.round(i.y), i.text || ''])));
    const alike = async (what, ...ps) => { let a; for (let i = 0; i < 80; i++) { a = (await Promise.all(ps.map(things))).map((x) => JSON.stringify(x)); if (a.every((x) => x === a[0])) return ok(what, true); await wait(100); } ok(what, false, a); };
    const put = (p, t, x) => p.ev((s, l) => { const o = CC.make.text({ x: l, y: 80, w: 220, text: s, size: 24 }); CC.E.add(o); CC.E.commit(); return o.id; }, t, x);
    const a1 = await put(host, 'From the owner', 40);
    ok('what the owner adds reaches Cy', await cy.until((i) => CC.E.doc.pages[0].items.some((o) => o.id === i), a1));
    const b1 = await put(cy, 'From Cy', 300);
    ok('what Cy adds reaches the owner', await host.until((i) => CC.E.doc.pages[0].items.some((o) => o.id === i), b1));
    await Promise.all([host.ev((i) => { CC.E.doc.pages[0].items.find((o) => o.id === i).x = 111; CC.E.commit(); }, a1), cy.ev((i) => { CC.E.doc.pages[0].items.find((o) => o.id === i).y = 222; CC.E.commit(); }, a1)]);
    await alike('both move the same thing at once: same result', host, cy);
    const o1 = (await things(host))[0].find((o) => o[0] === a1); ok('… and both moves count', o1[2] === 111 && o1[3] === 222, o1);
    await cy.ev(() => CC.E.undo()); await wait(500);
    await alike('Cy undoes: same result', host, cy);
    const o2 = (await things(host))[0].find((o) => o[0] === a1); ok('… only Cy’s own move is taken back', o2[2] === 111 && o2[3] === 80, o2);
    ok('… and the text Cy added before is still there', (await things(host))[0].some((o) => o[0] === b1) && (await things(cy))[0].some((o) => o[0] === b1), await things(cy));
    const spotOf = async () => (await things(cy))[0].find((o) => o[0] === b1).slice(2, 4).join();
    const was2 = await spotOf();
    await cy.ev((i) => { CC.E.findNode(i).node.x = 310; CC.E.commit(); }, b1); await wait(300);
    await cy.ev((i) => { CC.E.findNode(i).node.x = 320; CC.E.commit(); }, b1); await wait(300);
    await cy.ev(() => CC.E.undo()); const u1 = await spotOf(); await cy.ev(() => CC.E.undo()); const u2 = await spotOf();
    ok('two quick moves are two steps', u1.startsWith('310,') && u2 === was2, [was2, u1, u2]);
    for (const x of [330, 340, 350]) { await cy.ev((i, l) => { CC.E.findNode(i).node.x = l; CC.E.emit('change-live'); }, b1, x); await wait(1300); }
    await cy.ev(() => CC.E.commit()); await wait(300);
    ok('a slow drag was followed by the owner', await host.until((i) => CC.E.findNode(i).node.x === 350, b1));
    await cy.ev(() => CC.E.undo());
    ok('… and is one step', (await spotOf()) === was2, [was2, await spotOf()]);
    await alike('… same result', host, cy);
    await host.shot('8-design'); await cy.shot('9-design-guest');
    await host.ev(() => CC.Share.stop());

    console.log('\n== more ways to work together (Write)');
    await host.ev(() => { CC.Start.close(); CC.UI.setMode && CC.UI.setMode('write'); CC.W.newDoc(); }); await wait(500);
    const LINES = ['Alpha one.', 'Bravo two.', 'Charlie three.', 'Delta four.', ...Array.from({ length: 60 }, (_, i) => `Filler line ${i + 1}.`)];
    await host.ev((l) => { const b = document.querySelector('.wbody'); b.innerHTML = l.map((x) => `<p>${x}</p>`).join(''); b.dispatchEvent(new InputEvent('input', { bubbles: true })); }, LINES); await wait(400);
    const link3 = await share();
    ok('the square code is drawn and holds the link', await host.ev((l) => { const c = document.querySelector('canvas.share-qr'); if (!c) return /\/\/localhost/.test(l) ? 'only localhost' : false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80) dark++; const p = dark / (d.length / 4); return c.dataset.link === l && p > 0.2 && p < 0.7; }, link3) === true, link3);
    ok('saving a copy is off at first', await host.ev(() => { const c = document.querySelector('[data-save]'); return !!c && !c.checked; }));
    await host.shot('10-dialog');
    await host.click('button', 'Done');
    const dee = await join(link3, 'Dee', 'Can comment'), eli = await join(link3, 'Eli', 'Can edit'), fay = await join(link3, 'Fay', 'Only look');
    const four = [host, dee, eli, fay], quiet = async () => { await wait(900); };
    const said = (p, s) => p.until((x) => [...document.querySelectorAll('.toast, #toast, [class*="toast"]')].some((t) => t.textContent.includes(x)), s, 6000);

    // 26
    ok('the owner’s list says who may comment', await dee.ev(() => CC.Share.can) === 'note' && await eli.ev(() => CC.Share.can) === 'edit' && await fay.ev(() => CC.Share.can) === 'look');
    await caret(dee, 0); await dee.type(' Really'); 
    ok('typing by someone who may comment is a suggestion', await host.until(() => { const i = document.querySelector('.wbody > * ins.sg'); return !!i && i.textContent.replace(/\u00a0/g, ' ').includes('Really'); }));
    ok('… in their name', await host.ev(() => CC.WSuggest.all().some((g) => g.by === 'Dee')), await host.ev(() => CC.WSuggest.all()));
    ok('… and the other guests see it', await eli.until(() => !!document.querySelector('.wbody ins.sg')) && await fay.until(() => !!document.querySelector('.wbody ins.sg')));
    await quiet(); await dee.ev(() => { document.querySelectorAll('.wbody > *')[1].textContent = 'Sneaky'; document.querySelector('.wbody').dispatchEvent(new InputEvent('input', { bubbles: true })); });
    await quiet(); await quiet();
    ok('a plain change by them is put back everywhere', (await Promise.all(four.map(text))).every((t) => t[1] === 'Bravo two.'), (await Promise.all(four.map(text))).map((t) => t[1]));
    const sid = await host.ev(() => CC.WSuggest.all()[0].id);
    for (const [n, p] of [['who may comment', dee], ['who may only look', fay]]) { await p.ev((i) => { try { CC.WSuggest.settle(i, true); } catch (e) { /* refused */ } }, sid); await quiet(); ok(`someone ${n} cannot accept a suggestion`, await host.ev(() => !!document.querySelector('.wbody ins.sg')) && await p.ev(() => !!document.querySelector('.wbody ins.sg'))); }
    await dee.ev((i) => CC.WSuggest.settle(i, false), sid);
    ok('they can take back their own', await host.until(() => !document.querySelector('.wbody ins.sg')) && (await text(host))[0] === 'Alpha one.', (await text(host))[0]);
    await dee.ev(() => { const t = document.querySelectorAll('.wbody > *')[2].firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 7); document.querySelector('.wbody').focus(); getSelection().removeAllRanges(); getSelection().addRange(r); CC.WReview.begin(); });
    await dee.until(() => document.activeElement.matches('.cm-row.new textarea')); await dee.type('Why Charlie?'); await dee.key('Enter', 'Enter', 13, 4);
    ok('their comment reaches the owner', await host.until(() => (CC.W.x.doc.comments || []).some((c) => c.text === 'Why Charlie?' && c.by === 'Dee')), await host.ev(() => CC.W.x.doc.comments));
    ok('… and the words stay the same', (await text(host))[2] === 'Charlie three.');
    await host.shot('11-comment'); await same('all four pages agree', ...four);

    // 28
    await fay.click('#shareBar [data-b="chat"]'); await fay.until(() => document.activeElement.matches('[aria-label="Write a message"]')); await fay.type('Hello from Fay'); await fay.key('Enter', 'Enter', 13);
    ok('a message shows as a number first', await host.until(() => { const c = document.querySelector('#shareBar .share-count'); return c && c.textContent === '1'; }));
    await host.click('#shareBar [data-b="chat"]');
    ok('… and can be read, with the name', await host.until(() => [...document.querySelectorAll('.share-say')].some((s) => s.textContent.includes('Hello from Fay') && s.textContent.includes('Fay'))) && await host.ev(() => !document.querySelector('#shareBar .share-count')));
    await host.type('Hi all'); await host.click('.share-chat button', 'Send');
    ok('the answer reaches them', await fay.until(() => [...document.querySelectorAll('.share-say')].some((s) => s.textContent.includes('Hi all'))));
    ok('the chat is not in the document', (await Promise.all(four.map(text))).every((t) => !t.join(' ').includes('Hello from Fay') && !t.join(' ').includes('Hi all')));
    await host.shot('12-chat'); await host.ev(() => CC.Share.chat()); await fay.ev(() => CC.Share.chat());

    // 31
    await caret(host, 1); await host.click('#shareBar [data-b="hold"]');
    ok('a held paragraph has a box with the name on the other pages', await eli.until(() => !!document.querySelector('.share-hold')));
    await eli.shot('13-hold');
    await caret(eli, 1); await eli.type(' No');
    ok('someone else’s typing there is put back', await eli.until(() => document.querySelectorAll('.wbody > *')[1].textContent === 'Bravo two.', null, 8000) && (await text(host))[1] === 'Bravo two.', [(await text(eli))[1], (await text(host))[1]]);
    ok('… and they are told', await said(eli, 'is holding this part'));
    await caret(eli, 3); await eli.type(' More');
    ok('elsewhere they can type', await host.until(() => document.querySelectorAll('.wbody > *')[3].textContent.replace(/\u00a0/g, ' ') === 'Delta four. More'), (await text(host))[3]);
    await caret(host, 1); await host.type(' Mine');
    ok('the one who holds it can type', await eli.until(() => document.querySelectorAll('.wbody > *')[1].textContent.replace(/\u00a0/g, ' ') === 'Bravo two. Mine'), (await text(eli))[1]);
    await host.click('#shareBar [data-b="hold"]', 'Let go'); ok('letting go takes the box away', await eli.until(() => !document.querySelector('.share-hold')));
    await caret(eli, 1); await eli.type(' Yours');
    ok('… and others can type again', await host.until(() => document.querySelectorAll('.wbody > *')[1].textContent.includes('Yours')), (await text(host))[1]);
    await caret(eli, 0); await eli.click('#shareBar [data-b="hold"]'); await host.until(() => !!document.querySelector('.share-hold'));
    await host.click('#shareBtn'); await host.click('button', 'End their hold');
    ok('the owner can end someone’s hold', await eli.until(() => { const b = document.querySelector('#shareBar [data-b="hold"]'); return b && b.textContent === 'Hold this part'; }));
    await host.click('button', 'Done');

    // 33
    const saves = (p) => p.ev(() => { let n = 0; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) n++; else c.call(this); }; try { CC.download('x.txt', new Blob(['x'])); } finally { HTMLAnchorElement.prototype.click = c; } return n; });
    const seen = (p) => p.ev(() => { const b = document.querySelector('#exportBtn'); return !!b && getComputedStyle(b).display !== 'none'; });
    ok('a guest cannot save a copy unless allowed', await saves(eli) === 0 && !(await seen(eli)));
    await host.click('#shareBtn'); await host.click('[data-save]'); await host.click('button', 'Done');
    ok('… and can once the owner allows it', await eli.until(() => !document.documentElement.classList.contains('share-nosave')) && await saves(eli) === 1 && await seen(eli));

    // 30
    await wait(3000); await fay.ev(() => { document.hasFocus = () => false; }); await wait(1500);
    await caret(host, 2); await host.type(' Changed'); await wait(1500); await fay.ev(() => { delete document.hasFocus; });
    ok('someone who comes back is told who changed things', await fay.until(() => { const p = document.querySelector('[data-pill="news"]'); return !!p && p.textContent.includes('changed this document while you were away.'); }, null, 6000));
    const owner = 'Owner';
    ok('… by name', !!owner && await fay.ev((n) => document.querySelector('[data-pill="news"]').textContent.includes(n), owner), owner);
    await fay.click('[data-pill="news"] button', 'Show');
    ok('… and sees the change marked as new', await fay.until(() => { const l = [...document.querySelectorAll('.share-log-row.new')]; return l.length === 1 && l[0].textContent.includes('Charlie three. Changed'); }), await fay.ev(() => [...document.querySelectorAll('.share-log-row')].map((r) => r.className + ':' + r.textContent.slice(0, 80))));
    await fay.shot('14-changes'); await fay.ev(() => CC.shutModal());

    // 27
    const high = (p) => p.ev(() => { const r = document.querySelectorAll('.wbody > *')[50].getBoundingClientRect(); return r.top; });
    const h0 = await high(fay), hid = await fay.ev(() => 'host');
    await fay.ev((i) => CC.Share.follow(i), hid); ok('following shows whom', await fay.until(() => !!document.querySelector('[data-pill="follow"]')));
    await host.ev(() => document.querySelectorAll('.wbody > *')[55].scrollIntoView({ block: 'center' }));
    ok('the view follows the other person', await fay.until((o) => { const r = document.querySelectorAll('.wbody > *')[50].getBoundingClientRect(); return r.top < o - 300 && r.top > -200 && r.top < innerHeight; }, h0, 6000), [h0, await high(fay)]);
    await fay.shot('15-follow');
    await fay.ev(() => document.querySelector('.wbody').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -10 })));
    ok('scrolling yourself stops it', await fay.until(() => !document.querySelector('[data-pill="follow"]')));

    await same('all four pages still agree', ...four);
    await host.ev(() => CC.Share.stop()); await quiet();

    console.log('\n== more ways to work together (Design, and the end time)');
    await host.ev(() => CC.UI.openDoc(CC.newDoc(800, 600), null)); await wait(700);
    const t1 = await put(host, 'Held', 60), t2 = await put(host, 'Free', 360); await wait(300);
    const link4 = await share(); await host.click('button', 'Done');
    const gus = await page(link4); await gus.terms(); await gus.ev(() => { document.querySelector('.share-gate input').value = 'Gus'; }); await gus.click('.share-gate button', 'Ask to join');
    await host.until(() => !!document.querySelector('.share-card'));
    ok('a design offers no “Can comment”', await host.ev(() => ![...document.querySelectorAll('.share-card button')].some((b) => b.textContent === 'Can comment')));
    await host.click('.share-card button', 'Can edit'); await gus.until(() => !document.querySelector('.share-gate') && CC.E.doc && CC.E.doc.pages[0].items.length === 2);
    await host.ev((i) => { CC.E.select([i]); }, t1); await wait(200); await host.click('#shareBar [data-b="hold"]'); await quiet();
    const xs = (p, i) => p.ev((k) => Math.round(CC.E.findNode(k).node.x), i);
    await gus.ev((i) => { CC.E.findNode(i).node.x = 500; CC.E.commit(); }, t1); await quiet();
    ok('a held item stays where it is', await xs(host, t1) === 60 && await gus.until((i) => Math.round(CC.E.findNode(i).node.x) === 60, t1), [await xs(host, t1), await xs(gus, t1)]);
    await gus.ev((i) => { CC.E.findNode(i).node.x = 420; CC.E.commit(); }, t2);
    ok('… another one can be moved', await host.until((i) => Math.round(CC.E.findNode(i).node.x) === 420, t2), await xs(host, t2));
    await alike('both pages agree', host, gus);
    await host.shot('16-design-hold'); await host.ev(() => CC.Share.stop()); await quiet();

    await host.ev(() => CC.Share.start(0.12)); const t0 = Date.now();
    ok('sharing ends by itself at the picked time', await host.until(() => !document.querySelector('#shareBtn.on') && !document.querySelector('#shareBar'), null, 15000) && Date.now() - t0 > 5000, Date.now() - t0);
    for (const [w, p] of [['Dee', dee], ['Eli', eli], ['Fay', fay], ['Gus', gus]]) ok(`no errors on ${w}’s page`, !p.errors.length, p.errors.slice(0, 4));

    const bad1 = await page(link2.replace(/join-\w+/, 'join-wrong')).catch(() => null);
    if (bad1) ok('a link of a sharing that ended lets nobody in', await bad1.ev(() => !document.querySelector('#shareBtn.on')));
    for (const [w, p] of [['the owner', host], ['Ana', ana], ['Ben', ben], ['Cy', cy]]) ok(`no errors on ${w}’s page`, !p.errors.length, p.errors.slice(0, 4));
  } finally {
    if (chrome) { const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await Promise.race([gone, wait(4000)]); }
    if (srv) srv.kill();
    if (inApp) try { execFileSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-u', (process.env.APP || path.join(ROOT, 'build/EPIC PDF.app/x/x/x')).split('/').slice(0, -3).join('/')], { stdio: 'ignore' }); } catch (e) { /* was not on the list */ }
    if (web) { web.closeAllConnections(); web.close(); }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
};
windows().catch((e) => { bad++; console.log('FAIL threw: ' + (e.stack || e).split('\n').slice(0, 4).join(' | ')); }).then(() => { console.log(`\nwindows: ${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0); });
