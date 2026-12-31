'use strict';
// node tests/web/write_review.js   Write's comments, answers and @names, in a real (hidden) browser: alone, and with two others.
// Works like share.js beside it: Chrome with a throw-away profile, and the app's own sharing server built on its own.
let bad = 0, good = 0;
const ok = (name, cond, d) => { if (cond) { good++; console.log('ok   ' + name); } else { bad++; console.log('FAIL ' + name + (d !== undefined ? '  ' + JSON.stringify(d).slice(0, 600) : '')); } };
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
const lines = (stream, fn) => { let b = ''; stream.setEncoding('utf8'); stream.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { fn(b.slice(0, i)); b = b.slice(i + 1); } }); };
const windows = async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-review-')); let chrome, srv, web;
  good = bad = 0;
  // also when something here breaks outside the main line, or on Ctrl-C: nothing stays behind
  const clean = () => { if (chrome) chrome.kill('SIGKILL'); if (srv) srv.kill('SIGKILL'); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch (e) { /* the system's own temporary folder */ } };
  process.once('uncaughtException', (e) => { console.log('FAIL broke: ' + (e.stack || e).split('\n').slice(0, 4).join(' | ')); clean(); process.exit(1); });
  process.once('SIGINT', () => { clean(); process.exit(1); });
  try {
    fs.writeFileSync(path.join(tmp, 'main.swift'), STAND_IN);
    execFileSync('xcrun', ['swiftc', path.join(tmp, 'main.swift'), path.join(ROOT, 'mac/Sources/EpicPDF/Share.swift'), '-target', 'arm64-apple-macos13.0', '-o', path.join(tmp, 'srv')], { stdio: ['ignore', 'ignore', 'pipe'] });
    srv = spawn(path.join(tmp, 'srv'), [WEB], { stdio: ['pipe', 'pipe', 'inherit'] });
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

    // the stand-in for the app: what the page asks for goes to the server, what the server says goes to the page
    let host; const asks = new Map(); let n = 0;
    const tell = (f, ...a) => host.ev(f, ...a).catch((e) => host.errors.push('stand-in: ' + e.message));
    lines(srv.stdout, (l) => { const m = JSON.parse(l); if (m.ev) return tell((k, i, t) => { EpicShareEvent(k, i, t); }, m.ev, m.id, m.text); const id = asks.get(m.re); asks.delete(m.re); tell((i, r) => { __back(i, r); }, id, m.error ? { error: m.error } : { data: m.data === undefined ? null : m.data }); });
    host = await page(`http://127.0.0.1:${web.address().port}/index.html`,
      `(() => { const w = new Map(); let n = 0; window.__back = (i, r) => { const f = w.get(i); w.delete(i); if (f) f(r); }; window.webkit = { messageHandlers: { epic: { postMessage: (m) => new Promise((r) => { w.set(++n, r); __host(JSON.stringify({ i: n, cmd: m.cmd, args: m.args })); }) } } }; })()`,
      (m, p) => { host = p; asks.set(++n, m.i); srv.stdin.write(JSON.stringify({ n, cmd: m.cmd, args: m.args || {} }) + '\n'); });
    await host.terms();

    const same = async (what, ...ps) => { let a; for (let i = 0; i < 80; i++) { a = await Promise.all(ps.map((p) => p.ev(() => document.querySelector('.wbody').innerHTML.replace(/ (class|style)=""/g, '')))); if (a.every((x) => x === a[0])) return ok(what, true); await wait(100); } ok(what, false, a.map((x) => x.slice(0, 260))); };
    const join = async (link, name, answer) => {
      const p = await page(link); await p.terms();
      await p.ev((v) => { document.querySelector('.share-gate input').value = v; }, name); await p.click('.share-gate button', 'Ask to join');
      ok(`${name} knocks and the owner sees the name`, await host.until((v) => [...document.querySelectorAll('.share-card')].some((c) => c.textContent.includes(v)), name));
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

    const change = (p) => p.ev(() => document.querySelector('.wbody').dispatchEvent(new InputEvent('input', { bubbles: true })));
    const put = async (p, html) => { await p.ev((h) => { document.querySelector('.wbody').innerHTML = h; }, html); await change(p); await wait(200); };
    // selects from a place in one block to a place in another: (block, letter) to (block, letter)
    const pick = (p, i, a, j, b) => p.ev((i, a, j, b) => {
      const at = (k, n) => { const w = document.createTreeWalker(document.querySelectorAll('.wbody > *')[k], NodeFilter.SHOW_TEXT); let left = n, last; while (w.nextNode()) { last = w.currentNode; if (left <= last.length) return [last, left]; left -= last.length; } return [last, last.length]; };
      document.querySelector('.wbody').focus(); const r = document.createRange(); r.setStart(...at(i, a)); r.setEnd(...at(j, b)); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }, i, a, j, b);
    const list = (p) => p.ev(() => CC.W.x.doc.comments || []);
    const marks = (p, id) => p.ev((x) => [...document.querySelectorAll('.wbody mark.comment')].filter((m) => !x || m.dataset.cid === x).map((m) => m.textContent), id || null);
    const cmdEnter = (p) => p.key('Enter', 'Enter', 13, 4);
    const comment = async (p, words) => { await p.ev(() => CC.WReview.begin()); await p.until(() => document.activeElement.matches('.cm-row.new textarea')); await p.type(words); await cmdEnter(p); await wait(250); };
    const press = (p, words, label) => p.ev((w, l) => { const r = [...document.querySelectorAll('.cm-row')].find((x) => x.textContent.includes(w)); const b = r && [...r.querySelectorAll('button')].find((x) => x.textContent === l); if (!b) return false; b.click(); return true; }, words, label);
    const box = (p) => p.ev(() => { const t = document.activeElement; return t && t.tagName === 'TEXTAREA' ? t.value : null; });
    const yes = async (p, label) => { await p.click('.modal button', label); await wait(250); };

    console.log('\n== comments');
    await host.ev(() => { CC.Start.close(); CC.UI.setMode('write'); CC.W.newDoc(); CC.UI.prefs.author = 'Olive'; });
    await wait(400);
    await put(host, '<p>The first paragraph has some words.</p><ul><li>one item</li><li>two items</li></ul><p>The last paragraph ends here.</p>');
    await host.ev(() => { getSelection().removeAllRanges(); CC.WReview.begin(); });
    ok('without a selection nothing is made', !(await list(host)).length && !(await host.ev(() => !!document.querySelector('.cm-row.new'))));
    ok('the side list is closed until it is asked for', !(await host.ev(() => !!document.querySelector('.cm-panel'))));
    await pick(host, 0, 4, 0, 9);
    await comment(host, 'Is this the right word?');
    let c = await list(host);
    ok('a comment is kept with its words, name and time', c.length === 1 && c[0].text === 'Is this the right word?' && c[0].by === 'Olive' && Date.now() - c[0].at < 60000 && c[0].quote === 'first', c);
    ok('… and only those words are marked', JSON.stringify(await marks(host)) === '["first"]', await marks(host));
    ok('… and the text itself is unchanged', (await text(host))[0] === 'The first paragraph has some words.');
    await pick(host, 0, 20, 2, 8);
    await comment(host, 'All of this');
    c = await list(host); const wide = c[1] && c[1].id;
    ok('a comment over paragraphs and a list', c.length === 2 && (await marks(host, wide)).join('|') === 'has some words.|one item|two items|The last', await marks(host, wide));
    ok('… quoted with a space where a paragraph or list item ends', c[1].quote === 'has some words. one item two items The last', c[1].quote);
    ok('… breaks no list or paragraph', await host.ev(() => [...document.querySelectorAll('.wbody > *')].map((b) => b.tagName).join() === 'P,UL,P' && document.querySelectorAll('.wbody ul > li').length === 2 && !document.querySelector('.wbody ul > mark')));
    await press(host, 'right word', 'Reply'); ok('Reply opens a box to write in', (await box(host)) === '');
    await host.type('half an ans'); await host.ev(() => { document.querySelectorAll('.wbody > *')[2].append(' More.'); }); await change(host); await wait(350);
    ok('a half-typed answer survives a change of the document', (await box(host)) === 'half an ans', await box(host));
    await host.type('wer'); await cmdEnter(host); await wait(250);
    c = await list(host); ok('the answer is under the comment', c[0].replies.length === 1 && c[0].replies[0].text === 'half an answer' && c[0].replies[0].by === 'Olive', c[0]);
    await press(host, 'All of this', 'Edit'); await host.ev(() => document.activeElement.select()); await host.type('All of these'); await host.click('.cm-edit button.accent', 'Save'); await wait(250);
    ok('your own comment can be changed', (await list(host))[1].text === 'All of these', await list(host));
    await press(host, 'All of these', 'Edit'); await host.type(' xx'); await host.key('Escape', 'Escape', 27); await wait(200);
    ok('Esc leaves it as it was', (await list(host))[1].text === 'All of these');
    await host.shot('c1-list');
    const plain = () => host.ev((id) => { const m = [...document.querySelectorAll('.wbody mark.comment')].find((x) => x.dataset.cid === id); return getComputedStyle(m).backgroundColor; }, wide);
    const lit = await plain();
    await press(host, 'All of these', 'Resolve'); await wait(250);
    c = await list(host); ok('Resolve keeps the comment', c.length === 2 && c[1].done === true, c);
    ok('… and its words are no longer highlighted', lit !== 'rgba(0, 0, 0, 0)' && (await plain()) === 'rgba(0, 0, 0, 0)', [lit, await plain()]);
    ok('… and it moves to the Resolved list', await host.ev(() => document.querySelector('.cm-done').textContent === 'Resolved (1)' && !document.querySelector('.cm-panel').textContent.includes('All of these')));
    await host.click('.cm-done'); await wait(200); await host.shot('c2-resolved');
    ok('… which opens', await host.ev(() => document.querySelector('.cm-panel').textContent.includes('All of these')));
    const saved = await host.ev(() => { CC.W.flush(); return JSON.stringify(CC.W.x.doc); });
    await host.ev((d) => { CC.W.newDoc(); CC.W.load(JSON.parse(d), null, {}); }, saved); await wait(400);
    c = await list(host); ok('saved and opened again: all still there', c.length === 2 && c[0].replies.length === 1 && c[1].done && (await marks(host)).length === 5, [c, await marks(host)]);
    await host.ev((id) => CC.WReview.show(id), wide); await wait(200);
    await press(host, 'All of these', 'Reopen'); await wait(250);
    ok('Reopen brings it back', !(await list(host))[1].done && (await plain()) !== 'rgba(0, 0, 0, 0)');
    await press(host, 'All of these', 'Delete'); await wait(300); await yes(host, 'Cancel');
    ok('Delete asks first', (await list(host)).length === 2);
    await press(host, 'All of these', 'Delete'); await wait(300); await yes(host, 'Delete');
    ok('Delete takes out the comment, not the text', (await list(host)).length === 1 && !(await marks(host, wide)).length && (await text(host))[1] === 'one itemtwo items', [await list(host), await text(host)]);
    await host.ev(() => { document.querySelectorAll('.wbody > *')[0].remove(); }); await change(host); await wait(350);
    ok('when its words are deleted the comment stays and says so', await host.ev(() => document.querySelector('.cm-panel').textContent.includes('These words are no longer in the text.')));

    console.log('\n== comments of older documents');
    await host.ev(() => CC.W.load({ title: 'Old', html: '<p>Some <mark class="comment" data-comment="Check &lt;b&gt; this" title="Check">old words</mark> here</p>' }, null, {})); await wait(400);
    c = await list(host); ok('an old comment becomes one of the new kind', c.length === 1 && c[0].text === 'Check <b> this' && c[0].quote === 'old words', c);
    await host.ev(() => CC.WReview.show()); await wait(200);
    ok('… shown as “Earlier comment”, its words as plain text', await host.ev(() => { const p = document.querySelector('.cm-panel'); return p.textContent.includes('Earlier comment') && p.textContent.includes('Check <b> this') && !p.querySelector('.cm-text b:not(.cm-call)'); }));

    await put(host, '<p>Words of the old document</p>'); await pick(host, 0, 0, 0, 5);
    await host.ev(() => CC.WReview.begin()); await host.until(() => document.activeElement.matches('.cm-row.new textarea')); await host.type('not finished');
    const oldId = await host.ev(() => CC.W.x.doc.id);
    await host.ev(() => { CC.W.newDoc(); CC.WReview.show(); }); await wait(400);
    ok('a half-typed comment does not move into another document', await host.ev(() => !document.querySelector('.cm-row.new')), await host.ev(() => document.querySelector('.cm-panel').innerText));
    const homeId = await host.ev(() => CC.W.x.doc.id);
    await put(host, '<p>Words of the new document</p>'); await pick(host, 0, 0, 0, 5); await host.ev(() => CC.WReview.begin()); await wait(200);
    ok('… and a comment begun there starts empty', (await host.ev(() => document.querySelector('.cm-row.new textarea').value)) === '');
    await host.key('Escape', 'Escape', 27); await wait(200);
    await host.ev((id) => { const d = JSON.parse(JSON.stringify(CC.W.x.doc)); d.id = id; CC.W.load({ ...d, html: '<p>Words of the old document</p>' }, null, {}); }, oldId); await wait(400);
    ok('… the same document is open again', (await host.ev(() => CC.W.x.doc.id)) === oldId && homeId !== oldId, [homeId, oldId]);
    await pick(host, 0, 0, 0, 5); await host.ev(() => CC.WReview.begin()); await wait(200);
    ok('… where the unfinished words are waiting', (await host.ev(() => document.querySelector('.cm-row.new textarea').value)) === 'not finished', await host.ev(() => document.querySelector('.cm-row.new textarea').value));
    await host.key('Escape', 'Escape', 27); await wait(200);
    const hl = await host.ev(async () => {
      CC.W.load({ title: 'W', html: '<p><mark class="comment" data-cid="o1">open</mark> and <mark class="comment" data-cid="d1">settled</mark></p>', comments: [{ id: 'o1', by: 'A', at: 1, text: 'x', replies: [], done: false, quote: 'open' }, { id: 'd1', by: 'A', at: 1, text: 'y', replies: [], done: true, quote: 'settled' }] }, null, {});
      return [...document.querySelectorAll('.wbody mark.comment')].map((m) => m.textContent + ':' + m.classList.contains('done')).join();
    });
    ok('settled words are marked as settled when a document opens', hl === 'open:false,settled:true', hl);
    const word = await host.ev(async () => {
      const d = await CC.W.docx(), u8 = d instanceof Uint8Array ? d : new Uint8Array(await new Blob([d]).arrayBuffer());
      const xml = await (await CC.I.unzip(u8)).text('word/document.xml');
      return (xml.match(/<w:r>.*?<\/w:r>/gs) || []).filter((x) => /open|settled/.test(x)).map((x) => (x.includes('settled') ? 'settled' : 'open') + ':' + /<w:(shd|highlight)/.test(x)).join() || xml.slice(-600);
    });
    ok('a saved Word file has no yellow behind commented words', word === 'open:false,settled:false', word);

    console.log('\n== comments in Word files');
    const js = (v) => JSON.stringify(v);
    await put(host, '<p>First words here</p><h2>Head</h2><p>Second <b>bold</b> end</p><table><tbody><tr><td>cell one</td></tr></tbody></table><p>own <mark>yellow</mark> last</p>');
    await host.ev(() => {
      const b = CC.W.x.body, wrap = (n, id) => { const m = document.createElement('mark'); m.className = 'comment'; m.dataset.cid = id; n.replaceWith(m); m.append(n); return m; };
      const [p1, p2] = b.querySelectorAll('p'), w = p1.firstChild.splitText(6); w.splitText(5); wrap(w, 'one');
      wrap(p1.querySelector('mark').firstChild, 'two'); wrap(p1.lastChild, 'three'); wrap(p2.firstChild, 'three'); wrap(b.querySelector('td').firstChild, 'four');
      CC.W.x.doc.comments = [
        { id: 'one', by: 'Ana María', at: new Date(2026, 4, 6, 7, 8, 9).getTime(), text: 'Line <one> & "two"\nline 2', replies: [{ id: 'r1', by: 'Bo', at: new Date(2026, 4, 7).getTime(), text: 'yes' }, { id: 'r2', by: '', at: 0, text: 'no' }], done: false, quote: 'words' },
        { id: 'two', by: 'Bo', at: 0, text: 'same words', replies: [], done: true, quote: 'words' },
        { id: 'three', by: 'Bo', at: 0, text: 'across', replies: [], done: false, quote: '' },
        { id: 'four', by: 'Bo', at: 0, text: 'in a table', replies: [], done: false, quote: '' },
        { id: 'gone', by: 'Bo', at: 0, text: 'its words are gone', replies: [], done: false, quote: '' }];
    }); await change(host); await wait(300);
    const cw = await host.ev(async () => {
      const d = await CC.W.docx(), f = new File([d], 'talk.docx'), z = await CC.I.unzip(new Uint8Array(await f.arrayBuffer()));
      const xml = await z.text('word/document.xml'), parts = await Promise.all(['word/document.xml', 'word/comments.xml', 'word/commentsExtended.xml', 'word/_rels/document.xml.rels', '[Content_Types].xml'].map((n) => z.text(n)));
      const bad = parts.filter((x) => new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')).length;
      const n = (re) => (xml.match(re) || []).length, r = await CC.DocxIn.read(f), box = document.createElement('div'); box.innerHTML = r.html;
      const by = (t) => r.comments.find((c) => c.text.startsWith(t)), on = (t) => [...box.querySelectorAll('mark.comment')].filter((m) => m.dataset.cid === by(t).id).map((m) => m.textContent.trim()).join('|');
      return { bad, left: /<!--c/.test(xml), n: [n(/commentRangeStart/g), n(/commentRangeEnd/g), n(/commentReference/g)], list: r.comments.map((c) => [c.by, c.text, c.done, c.replies.map((q) => [q.by, q.text])]), at: r.comments[0].at === new Date(2026, 4, 6, 7, 8, 9).getTime(),
        on: ['Line', 'same', 'across', 'in a', 'its'].map(on), quote: r.comments[0].quote, own: /yellow/.test(r.html) && !/yellow<\/mark>/.test(r.html.replace(/<mark class="comment/g, '')) , text: box.textContent };
    });
    ok('the parts of the Word file are well formed', cw.bad === 0 && !cw.left && cw.n.join() === '6,6,7', js([cw.bad, cw.left, cw.n]));
    ok('comments, answers, names and settled ones come back from a Word file', js(cw.list) === js([['Ana María', 'Line <one> & "two"\nline 2', false, [['Bo', 'yes'], ['', 'no']]], ['Bo', 'same words', true, []], ['Bo', 'across', false, []], ['Bo', 'in a table', false, []], ['Bo', 'its words are gone', false, []]]) && cw.at, js([cw.list, cw.at]));
    ok('each one sits on its own words again', cw.on.join(' / ') === 'words / words / here|Head|Second / cell one / ' && cw.quote === 'words', js([cw.on, cw.quote]));
    const kept = await host.ev(async () => {
      const d = await CC.W.docx(), doc = await CC.W.readDocx(new File([d], 'talk.docx')); CC.W.load(doc, null, {});
      const first = await CC.W.docxOut(), x = CC.W.x; x.doc.comments[1].text = 'reworded'; const said = await CC.W.docxOut(); x.doc.comments[1].text = 'same words';
      const again = await CC.W.docxOut(); x.body.querySelector('p').append(' more'); const near = await CC.W.docxOut();
      x.body.querySelector('p').lastChild.remove(); x.body.lastElementChild.append(' more'); const far = await CC.W.docxOut();
      const back = await CC.DocxIn.read(new File([far.data], 'far.docx')), b2 = await CC.DocxIn.read(new File([said.data], 'said.docx'));
      return { k: [first, said, again, near, far].map((r) => r.kept), why: said.why, far: back.comments.length, said: b2.comments[1].text };
    });
    ok('a Word file nobody commented on again is kept, a changed comment makes it new', kept.k.join() === 'true,false,true,false,true' && /Comments/.test(kept.why) && kept.far === 5 && kept.said === 'reworded', js(kept));
    const plainDocx = await host.ev(async () => { CC.W.x.doc.comments = []; CC.W.x.body.innerHTML = '<p>no talk, <mark>own yellow</mark></p>'; const z = await CC.I.unzip(new Uint8Array(await new Blob([await CC.W.docx()]).arrayBuffer())); const xml = await z.text('word/document.xml'); let c = null; try { c = await z.text('word/comments.xml'); } catch (e) { c = null; } return [!!c, /FFF176/i.test(xml)]; });
    ok('without comments the Word file has none, and your own yellow stays', plainDocx.join() === 'false,true', js(plainDocx));

    console.log('\n== @names');
    await put(host, '<p>Call somebody here</p>');
    await host.ev(() => { CC.W.x.doc.comments = [{ id: 'k1', by: 'Ana Maria', at: Date.now(), text: 'hello', replies: [], done: false, quote: 'Call' }]; }); await change(host); await wait(300);
    ok('the longest name counts, an e-mail address does not', await host.ev(() => JSON.stringify(CC.WReview._.calls('@Ana Maria, x@Ana and @ana!', ['Ana', 'Ana Maria']).map((q) => q.name)) === '["Ana Maria","Ana"]'));
    ok('no bell while nobody calls', await host.ev(() => document.querySelector('#bellBtn').hidden));
    await press(host, 'hello', 'Reply'); await host.type('@an'); await wait(150);
    ok('@ offers the names it knows', await host.ev(() => [...document.querySelectorAll('.cm-names button')].map((b) => b.textContent).join() === '@Ana Maria'));
    await host.shot('c3-names'); await host.key('Enter', 'Enter', 13); await wait(100);
    ok('Enter takes the name', (await box(host)) === '@Ana Maria ', await box(host));
    await host.type('look'); await cmdEnter(host); await wait(250);
    ok('the name stands out in the answer', await host.ev(() => [...document.querySelectorAll('.cm-call')].map((b) => b.textContent).join() === '@Ana Maria'));
    await host.ev(() => { const d = CC.W.x.doc; d.comments[0].replies.push({ id: 'r9', by: 'Ana Maria', at: Date.now(), text: '@olive please see' }); }); await change(host); await wait(300);
    ok('the bell counts what waits for you', await host.ev(() => { const b = document.querySelector('#bellBtn'); return !b.hidden && b.textContent === '🔔 1'; }), await host.ev(() => document.querySelector('#bellBtn').outerHTML));
    await host.shot('c4-bell');
    await host.ev(() => CC.W.x.side('outline')); await host.click('#bellBtn'); await wait(300);
    ok('the bell opens that comment', await host.ev(() => !!document.querySelector('.cm-row.on')));
    await press(host, 'hello', 'Reply'); await host.type('done'); await cmdEnter(host); await wait(250);
    ok('answering ends it', await host.ev(() => document.querySelector('#bellBtn').hidden));

    console.log('\n== side margins');
    // drag with the mouse from the middle of an element, dx px to the side
    const drag = async (p, sel, dx, at = 0.5) => {
      const q = await p.ev((s, k) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width * k, r.top + r.height / 2]; }, sel, at);
      const m = (type, x) => p.cdp('Input.dispatchMouseEvent', { type, x, y: q[1], button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
      await m('mousePressed', q[0]); for (let i = 1; i <= 6; i++) await m('mouseMoved', q[0] + dx * i / 6); await m('mouseReleased', q[0] + dx); await wait(250);
    };
    const sides = (p) => p.ev(() => { const s = CC.W.x.sides(), g = CC.W.x.doc.page, c = getComputedStyle(CC.W.x.body.parentElement); return { l: s.l, r: s.r, kept: [g.left, g.right].map((v) => (v == null ? null : v)), css: [c.paddingLeft, c.paddingRight, c.paddingTop] }; });
    const typeSide = (p, which, v) => p.ev((w, n) => { const i = document.querySelector(`input[data-side="${w}"]`); i.value = n; i.dispatchEvent(new Event('change', { bubbles: true })); }, which, v);
    const seen = (v) => JSON.stringify(v);
    await host.ev(() => { CC.W.newDoc(); }); await wait(300);
    await put(host, '<p>Words between two margins</p>');
    const before = await sides(host);
    ok('a document without own sides keeps the size it had', before.l === 96 && before.r === 96 && before.kept.join() === ',' && before.css.join() === '96px,96px,96px', seen(before));
    await host.click('.w-tabs button', 'Page'); await wait(200);
    ok('the two boxes are there', await host.ev(() => document.querySelectorAll('input[data-side]').length === 2));
    await typeSide(host, 'left', '2'); await wait(200);
    const typed = await sides(host);
    ok('a typed left margin moves only the left side', typed.l === 192 && typed.r === 96 && typed.css.join() === '192px,96px,96px', seen(typed));
    ok('the list says "Own sides"', await host.ev(() => { const s = document.querySelector('select.w-margins'); return s.selectedOptions[0].textContent === 'Own sides'; }));
    await typeSide(host, 'right', '50'); await wait(200);
    ok('far too much still leaves room for text', await host.ev(() => { const s = CC.W.x.sides(); return CC.W.x.paperSize()[0] - s.l - s.r >= 144; }), seen(await sides(host)));
    await typeSide(host, 'right', '0.5'); await wait(200);
    const z = await host.ev(() => CC.WDesk._.geometry().z);
    await drag(host, '.w-mg.l', 48 * z);
    const dl = await sides(host);
    ok('dragging the left end of the ruler sets the left margin', dl.l === 240 && dl.r === 48, seen(dl));
    await drag(host, '.w-mg.r', -48 * z);
    const dr = await sides(host);
    ok('dragging the right end sets the right margin', dr.l === 240 && dr.r === 96, seen(dr));
    ok('the paragraph marks sit at the new edges', await host.ev(() => { const s = CC.W.x.sides(), g = CC.WDesk._.geometry(), a = document.querySelector('.w-mg.l').getBoundingClientRect(), k = [...document.querySelectorAll('.w-rm')].map((e) => parseFloat(e.style.left)); const base = parseFloat(document.querySelector('.w-mg.l').style.left); return Math.abs(k[1] - (base + s.l * g.z)) < 2 && Math.abs(a.width - s.l * g.z) < 2; }));
    await host.shot('m1-margins');
    ok('print and PDF get both sides', await host.ev(() => /margin:96px 96px 96px 240px/.test(CC.W.x.printableHTML())), await host.ev(() => (CC.W.x.printableHTML().match(/@page\{[^}]*\}/) || [])[0]));
    const back = await host.ev(async () => {
      const d = await CC.W.docx(), f = new File([d], 'sides.docx'), xml = await (await CC.I.unzip(new Uint8Array(await f.arrayBuffer()))).text('word/document.xml');
      const r = await CC.DocxIn.read(f); return { tag: (xml.match(/<w:pgMar[^>]*>/) || [])[0], page: [r.page.margin, r.page.left, r.page.right] };
    });
    ok('a Word file carries both sides, and reading it gives them back', /w:right="1440"/.test(back.tag) && /w:left="3600"/.test(back.tag) && back.page[1] === 240 && back.page[2] === 96, seen(back));
    await host.ev(() => { const s = document.querySelector('select.w-margins'); s.value = 'narrow'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(200);
    const preset = await sides(host);
    ok('picking a size sets all four sides again', preset.css.join() === '48px,48px,48px' && preset.kept.join() === ',', seen(preset));
    const even = await host.ev(async () => { const r = await CC.DocxIn.read(new File([await CC.W.docx()], 'even.docx')); return [r.page.margin, r.page.left === undefined, r.page.right === undefined]; });
    ok('a Word file with one of the four sizes stays that size', even.join() === 'narrow,true,true', seen(even));

    console.log('\n== starters and JSON');
    const starter = (name) => host.ev(async (n) => { CC.W.newDoc(); CC.W.startFrom(n); await new Promise((r) => setTimeout(r, 200)); const b = CC.W.x.body; return { listed: CC.W.starters.filter((s) => s.name === n).length, text: b.innerText, tables: b.querySelectorAll('table').length, heads: b.querySelectorAll('h1,h2,h3').length }; }, name);
    const bl = await starter('Business letter');
    ok('the business letter starter opens', bl.listed === 1 && /Yours sincerely/.test(bl.text) && /Subject:/.test(bl.text) && bl.text.includes(String(new Date().getFullYear())), seen(bl));
    const pp = await starter('Project proposal');
    ok('the project proposal starter opens, with its two tables', pp.listed === 1 && pp.tables === 2 && pp.heads >= 8 && /Go-ahead/.test(pp.text), seen(pp));
    // what a save would write, taken where the app hands it over
    const catchSave = (p) => p.ev(() => { window._saved = []; if (!window._saveOut) window._saveOut = CC.saveOut; CC.saveOut = async (name, data, mime) => { _saved.push({ name, data, mime }); return name; }; });
    const written = (p) => p.until(() => window._saved.length && window._saved[0], null, 5000).then(() => p.ev(() => window._saved[0]));
    await host.ev(() => { CC.W.newDoc(); }); await wait(200);
    await put(host, '<h1>Plan &amp; costs</h1><p>Some <b>bold</b> and <i>slanted</i> words, <a href="https://example.com/">a link</a>.</p><ul><li>One<ul><li>Inner</li></ul></li><li>Two</li></ul><table><tbody><tr><th>Item</th><th>Cost</th></tr><tr><td>Tea</td><td>4</td></tr></tbody></table><blockquote>Said once</blockquote><hr>');
    await pick(host, 1, 0, 1, 4); await comment(host, 'Check this one');
    await typeSide(host, 'left', '2'); await wait(200);
    await catchSave(host);
    await host.ev(() => { CC.W.exportDialog(); }); await wait(200); await host.click('button', 'JSON');
    const wj = await written(host), wd = JSON.parse(wj.data), rb = wd.readable.blocks;
    ok('Write saves a .json file', /\.json$/.test(wj.name) && wj.mime === 'application/json', wj.name);
    ok('its plain list has every block in order', rb.map((b) => b.type).join() === 'heading,paragraph,item,item,item,table,quote,line', seen(rb.map((b) => b.type)));
    ok('words, link, list depth and table cells are right', rb[0].text === 'Plan & costs' && rb[0].level === 1 && rb[1].runs.some((r) => r.bold && r.text === 'bold') && rb[1].runs.some((r) => r.link === 'https://example.com/' && r.text === 'a link') && rb.slice(2, 5).map((b) => b.text + b.depth).join() === 'One0,Inner1,Two0' && seen(rb[5].rows) === '[["Item","Cost"],["Tea","4"]]', seen(rb));
    ok('page set-up and comments are in it', wd.page.left === 192 && wd.comments.length === 1 && wd.comments[0].text === 'Check this one', seen([wd.page, wd.comments]));
    const again = await host.ev(async (t) => { CC.W.newDoc(); await CC.UI.openDesignFile(new File([t], 'plan.json')); const d = CC.W.x.doc; return { text: CC.W.x.body.innerText, left: d.page.left, n: (d.comments || []).length, extra: 'readable' in d }; }, wj.data);
    ok('the file opens again as the same document', /Plan & costs/.test(again.text) && /Inner/.test(again.text) && again.left === 192 && again.n === 1 && !again.extra, seen(again));
    await host.ev(() => { CC.UI.setMode('design'); CC.E.doc.title = 'Poster'; }); await wait(300); await catchSave(host);
    const had = await host.ev(() => ({ pages: CC.E.doc.pages.length, items: CC.E.doc.pages.map((q) => q.items.length).join() }));
    await host.ev(() => { CC.UI.exportDialog('json'); }); await wait(300); await host.click('.modal button.accent', 'Export');
    const dj = await written(host), dd = JSON.parse(dj.data);
    ok('Design saves a .json file with its pages', /\.json$/.test(dj.name) && dd.pages.length === had.pages && dd.pages.map((q) => q.items.length).join() === had.items, seen([dj.name, had]));
    const dagain = await host.ev(async (t) => { await CC.UI.openDesignFile(new File([t], 'poster.json')); return { title: CC.E.doc.title, pages: CC.E.doc.pages.length, items: CC.E.doc.pages.map((q) => q.items.length).join() }; }, dj.data);
    ok('and it opens again as the same design', dagain.title === 'Poster' && dagain.pages === had.pages && dagain.items === had.items, seen(dagain));
    await host.ev(() => { CC.saveOut = window._saveOut; CC.UI.setMode('write'); }); await wait(300);

    console.log('\n== two people');
    await host.ev(() => { CC.W.newDoc(); }); await wait(300);
    await put(host, '<p>Shared words to talk about</p><p>Second line</p>');
    await pick(host, 0, 0, 0, 6); await comment(host, 'What do you think?');
    const link = await share(); await host.click('button', 'Done');
    const ana = await join(link, 'Ana', 'Can edit');
    ok('a guest gets the comments too', await ana.until(() => (CC.W.x.doc.comments || []).length === 1 && document.querySelectorAll('.wbody mark.comment').length === 1));
    await ana.ev(() => CC.WReview.show()); await host.ev(() => CC.WReview.show()); await wait(200);
    await press(host, 'What do you', 'Reply'); await host.type('Mine'); await press(ana, 'What do you', 'Reply'); await ana.type('Hers @Olive');
    await Promise.all([cmdEnter(host), cmdEnter(ana)]);
    const both = (p) => p.until(() => { const t = (CC.W.x.doc.comments || [])[0]; return t && t.replies.length === 2 && t.replies.map((r) => r.by + ':' + r.text).sort().join('|') === 'Ana:Hers @Olive|Olive:Mine'; });
    ok('both answer at once: both answers stay, for both', (await both(host)) && (await both(ana)), [await list(host), await list(ana)]);
    ok('the owner is called by the guest', await host.until(() => !document.querySelector('#bellBtn').hidden || document.body.textContent.includes('Ana mentioned you in a comment')));
    await pick(ana, 1, 0, 1, 6); await comment(ana, 'From Ana');
    ok('a guest’s new comment reaches the owner', await host.until(() => (CC.W.x.doc.comments || []).some((t) => t.text === 'From Ana' && t.by === 'Ana') && document.querySelectorAll('.wbody mark.comment').length === 2), await list(host));
    await host.shot('c5-shared'); await ana.shot('c6-guest');
    const ben = await join(link, 'Ben', 'Only look');
    await ben.ev(() => CC.WReview.show()); await wait(300);
    ok('someone who may only look sees the comments and has no buttons', await ben.ev(() => { const p = document.querySelector('.cm-panel'); return p.textContent.includes('From Ana') && !p.querySelector('.btnrow button') && !p.querySelector('.cm-link'); }), await ben.ev(() => document.querySelector('.cm-panel').innerText));
    await host.ev(() => { if (CC.W.x.setSide('left', 144)) CC.W.x.changed(); });
    ok('a guest sees the owner’s new margin', await ana.until(() => CC.W.x.sides().l === 144 && CC.W.x.sides().r === 96));
    await ana.ev(() => { if (CC.W.x.setSide('right', 120)) CC.W.x.changed(); });
    ok('and the owner sees the guest’s', await host.until(() => CC.W.x.sides().l === 144 && CC.W.x.sides().r === 120));
    await ben.until(() => CC.W.x.sides().r === 120); await drag(ben, '.w-mg.l', 60);
    ok('someone who may only look cannot drag a margin', seen(await ben.ev(() => [CC.W.x.sides().l, CC.W.x.sides().r])) === '[144,120]', seen(await ben.ev(() => CC.W.x.sides())));
    await host.ev(() => CC.Share.stop());

    // ---------- files on Home, and the details of a document (the desktop side is played by the page here)
    await host.ev(async () => {
      const now = Date.now();
      window._files = new Map([['/F/Letter.epicdoc', 2048], ['/F/Poster.epic', 3 * 1048576], ['/F/Open.pdf', 900], ['/F/Taken.pdf', 10]]);
      window._calls = []; window._kind = CC.Host.kind; window._call = CC.Host.call;
      CC.Host.kind = 'mac';
      CC.Host.call = async (cmd, a) => {
        _calls.push([cmd, a && a.path, a && a.name].filter(Boolean).join(' '));
        if (cmd === 'listDesigns') return [..._files].map(([path, size]) => ({ name: path.slice(3), path, size, t: now }));
        if (cmd === 'fileInfo') return _files.has(a.path) ? { exists: true, size: _files.get(a.path), created: now - 864e5, changed: now } : { exists: false };
        if (cmd === 'renameFile') { const to = '/F/' + a.name + a.path.slice(a.path.lastIndexOf('.')); if (_files.has(to)) throw new Error('There is already a file with that name in this folder.'); _files.set(to, _files.get(a.path)); _files.delete(a.path); return { path: to, name: to.slice(3) }; }
        if (cmd === 'trashFile') { _files.delete(a.path); return true; }
        return null;
      };
      await CC.store.set('recent', [{ name: 'Letter.epicdoc', path: '/F/Letter.epicdoc', kind: 'doc', t: now }, { name: 'Poster.epic', path: '/F/Poster.epic', kind: 'design', t: now }]);
      CC.Start.show(true);
    });
    const names = () => host.ev(() => [...document.querySelectorAll('.home-file .home-row>span')].map((x) => x.textContent).sort());
    const pop = () => host.ev(() => [...document.querySelectorAll('.pop.menu button')].map((x) => x.textContent));
    const more = async (name) => { await host.ev((n) => { CC.UI.closePop(); [...document.querySelectorAll('.home-file')].find((x) => x.querySelector('.home-row>span').textContent === n).querySelector('.home-more').click(); }, name); };
    const choose = (t) => host.ev((x) => [...document.querySelectorAll('.pop.menu button')].find((b) => b.textContent === x).click(), t);
    const answerBox = (t) => host.ev((x) => [...document.querySelectorAll('.modal-actions button')].find((b) => b.textContent === x).click(), t);
    const boxUp = (on) => host.until((v) => !!document.querySelector('.modal-back') === v, on, 4000);
    const typeName = async (t) => { await boxUp(true); await host.ev((v) => { const i = document.querySelector('.modal input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, t); await answerBox('OK'); await boxUp(false); await wait(250); };
    await host.until(() => document.querySelectorAll('.home-file').length === 4, null, 5000);
    await more('Letter.epicdoc');
    ok('a file on Home has its own menu', seen(await pop()) === seen(['Open', 'Pin to the top', 'Rename…', 'Duplicate', 'Show in folder', 'Details…', 'Move to Trash…']), seen(await pop()));
    if (host.shot) await host.shot('home-file-menu');
    await choose('Rename…'); await typeName('Thank-you letter');
    ok('renaming keeps the ending and the list follows', (await names()).includes('Thank-you letter.epicdoc') && !(await names()).includes('Letter.epicdoc'), seen(await names()));
    ok('the list of recent files follows a rename', seen(await host.ev(async () => (await CC.store.get('recent')).map((r) => r.path))) === seen(['/F/Thank-you letter.epicdoc', '/F/Poster.epic']));
    await more('Open.pdf'); await choose('Rename…'); await typeName('Taken');
    ok('a name that is taken is refused and nothing changes', (await names()).includes('Open.pdf') && await host.ev(() => _files.size) === 4, seen(await names()));
    await more('Poster'); await choose('Move to Trash…'); await boxUp(true);
    ok('the Trash asks first', await host.ev(() => document.querySelector('.modal h2').textContent === 'Move to Trash?' && document.querySelector('.modal').textContent.includes('Poster.epic') && !_calls.some((c) => c.startsWith('trashFile'))));
    await answerBox('Cancel'); await boxUp(false); await wait(200);
    ok('Cancel leaves the file alone', await host.ev(() => _files.has('/F/Poster.epic') && !_calls.some((c) => c.startsWith('trashFile'))));
    await more('Poster'); await choose('Move to Trash…'); await boxUp(true); await answerBox('Move to Trash'); await boxUp(false); await wait(250);
    ok('a file moved to the Trash leaves both lists', !(await names()).includes('Poster') && seen(await host.ev(async () => (await CC.store.get('recent')).map((r) => r.path))) === seen(['/F/Thank-you letter.epicdoc']), seen(await names()));
    ok('refilling the list adds no second spreadsheet row', await host.ev(() => [...document.querySelectorAll('.home-row small')].filter((x) => x.textContent === 'Last spreadsheet').length < 2));
    await more('Open.pdf'); await choose('Details…'); await boxUp(true);
    const facts = () => host.ev(() => Object.fromEntries([...document.querySelectorAll('.file-facts dt')].map((d) => [d.textContent, d.nextElementSibling.textContent])));
    let fact = await facts();
    ok('details of a file on Home', fact.Name === 'Open.pdf' && fact.Location === '/F/Open.pdf' && fact.Size === '1 KB' && !!fact.Created && !!fact.Changed && !('Word count' in fact), seen(fact));
    await answerBox('Close'); await boxUp(false);
    await host.ev(() => { CC.Start.close(); CC.UI.setMode('write'); CC.W.load({ ...CC.W.x.doc, title: 'Five words' }, '/F/Open.pdf', {}); });
    await put(host, '<p>One two three four five.</p>');
    ok('a file is free before Write has been used', await host.ev(async () => { const was = CC.W.state; CC.W.state = () => null; try { return (await EpicFileInUse('/F/Taken.pdf')) === false; } finally { CC.W.state = was; } }));
    ok('an open file counts as in use', await host.ev(async () => (await EpicFileInUse('/F/Open.pdf')) === true && (await EpicFileInUse('/F/Taken.pdf')) === false));
    await host.ev(() => { _calls.length = 0; CC.Start.show(true); });
    await host.until(() => document.querySelectorAll('.home-file').length === 3, null, 5000);
    await more('Open.pdf'); await choose('Move to Trash…'); await wait(300);
    ok('an open file is not put in the Trash', await host.ev(() => !document.querySelector('.modal-back') && !_calls.some((c) => c.startsWith('trashFile'))));
    await more('Open.pdf'); await choose('Rename…'); await wait(300);
    ok('an open file is not renamed', await host.ev(() => !document.querySelector('.modal-back') && !_calls.some((c) => c.startsWith('renameFile'))));
    await host.ev(() => { CC.Start.close(); CC.UI.details(); }); await boxUp(true);
    fact = await facts();
    ok('details of the document in front, with its words', fact.Name === 'Open.pdf' && fact['Word count'] === '5' && fact.Pages === '1' && fact.Size === '1 KB', seen(fact));
    if (host.shot) await host.shot('document-details');
    await answerBox('Close'); await boxUp(false);
    await host.ev(() => { CC.W.load({ ...CC.W.x.doc, title: 'Never saved' }, null, {}); CC.UI.details(); }); await boxUp(true);
    fact = await facts();
    ok('details of a document never saved', fact.Name === 'Never saved' && fact.Location === 'Not saved yet' && !('Size' in fact), seen(fact));
    await answerBox('Close'); await boxUp(false);
    await host.ev(() => { CC.Host.kind = _kind; CC.Host.call = _call; });
    // a narrower window: the ends of the lines stay in view, and nothing on the top bar falls off the edge
    const room = (p, w, h) => p.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }).then(() => wait(500));
    const fits = (p) => p.ev(() => {
      const t = document.querySelector('.wbody').getBoundingClientRect(), v = document.querySelector('.w-wrap').getBoundingClientRect(), s = document.querySelector('.w-side').getBoundingClientRect();
      const off = [...document.querySelectorAll('#top button,#top input,.w-zoombox button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 1 && (r.left < -1 || r.right > innerWidth + 1); }).map((b) => b.id || b.textContent);
      return { text: t.left >= v.left && t.right <= v.right + 1, page: v.height, below: s.top >= v.bottom - 1, off, sideways: document.documentElement.scrollWidth > innerWidth, zoom: CC.W.x.zoom };
    });
    await host.ev(() => { CC.UI.setMode('write'); CC.W.load({ ...CC.W.x.doc, title: 'Narrow' }, null, {}); });
    await room(host, 1280, 800); let fit = await fits(host);
    ok('a wide window shows the page at 100% beside the list', fit.text && !fit.below && fit.zoom === 1, seen(fit));
    await room(host, 980, 620); fit = await fits(host);
    ok('the smallest app window shows whole lines beside the list', fit.text && !fit.below && fit.zoom <= 1 && fit.zoom > 0.8 && !fit.off.length && !fit.sideways, seen(fit));
    const paper = await host.ev(() => { const w = document.querySelector('.w-wrap'); return [w.scrollWidth, w.clientWidth]; });
    ok('and the whole paper, with nothing to scroll sideways', paper[0] <= paper[1], seen(paper));
    await room(ana, 980, 700); await room(ana, 760, 900); fit = await fits(ana);
    ok('at 760 a guest sees whole lines, with the list below', fit.text && fit.below && fit.zoom < 1 && !fit.off.length && !fit.sideways, seen(fit));
    await room(ana, 390, 780); fit = await fits(ana);
    ok('on a phone a guest sees whole lines and every top button', fit.text && fit.below && fit.page > 300 && !fit.off.length && !fit.sideways, seen(fit));
    await room(ana, 1280, 800); fit = await fits(ana);
    ok('a wide window gets its 100% back', fit.zoom === 1 && !fit.below, seen(fit));
    await ana.ev(() => CC.W.x.setZoom(1.3)); await room(ana, 600, 900); fit = await fits(ana);
    ok('a zoom picked by hand is kept', fit.zoom === 1.3, seen(fit));
    console.log('\n== paper and undo');
    await room(host, 1280, 800);
    const clean = await host.ev(() => {
      CC.W.load({ title: 'Paper', html: '<h1>Paper</h1><p>One <mark class="comment" data-cid="c1">word</mark> and <mark style="background:#ff0">mine</mark>.</p>', comments: [{ id: 'c1', by: 'Ana', at: 1, text: 'Hm', replies: [] }] }, null, {});
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:-3000px;width:800px;height:900px'; document.body.append(f);
      f.contentDocument.write(CC.W.x.printableHTML()); f.contentDocument.close();
      const g = (s) => f.contentWindow.getComputedStyle(f.contentDocument.querySelector(s)).backgroundColor;
      const o = [g('mark.comment'), g('mark:not(.comment)'), f.contentDocument.querySelector('p').offsetTop - f.contentDocument.querySelector('h1').offsetTop, document.querySelector('.wbody p').offsetTop - document.querySelector('.wbody h1').offsetTop];
      f.remove(); return o;
    });
    ok('on paper the commented word is plain and a highlight stays', clean[0] === 'rgba(0, 0, 0, 0)' && clean[1] === 'rgb(255, 255, 0)', seen(clean));
    ok('the text under a heading stays where it was', Math.abs(clean[2] - clean[3]) <= 1, seen(clean));
    const alone = await host.ev(() => {
      const bad = []; let near = 0;
      for (let n = 14; n < 40; n++) {
        CC.W.load({ title: 'H', html: '<h1>Top</h1>' + '<p>Line</p>'.repeat(n) + '<h2>Next part</h2><h3>Under it</h3><p>Words</p>' + '<p>Line</p>'.repeat(30) }, null, {});
        const b = CC.W.x.body, h = b.querySelector('h2'), t = h.nextElementSibling.nextElementSibling, s = CC.W.x.pageStarts();
        if (s.some((q, i) => i && q.y > h.offsetTop && q.y < t.offsetTop + 15)) bad.push(n);
        if (s.some((q, i) => i && q.y === h.offsetTop)) near++;
      }
      return { bad, near };
    });
    ok('a heading is never last on a page', !alone.bad.length && alone.near > 1, seen(alone));
    const turns = await host.ev(async () => {
      const W = CC.W, x = W.x, o = []; W.load({ title: 'U', html: '<p>Text</p>' }, null, {});
      const see = () => o.push([x.body.textContent, x.doc.page.landscape ? 'wide' : 'tall', x.doc.page.header].join('|'));
      const type = (t) => { x.body.focus(); const s = getSelection(); s.selectAllChildren(x.body.querySelector('p')); s.collapseToEnd(); document.execCommand('insertText', false, t); };
      type(' a'); see();
      x.doc.page.landscape = true; x.applyPage(); x.changed(); see();
      type(' b'); see();
      W.cmd('undo'); see(); W.cmd('undo'); see(); W.cmd('undo'); see();
      W.cmd('redo'); see(); W.cmd('redo'); see(); W.cmd('redo'); see();
      return o;
    });
    ok('undo and redo take words and page settings in turn', seen(turns) === seen(['Text a|tall|', 'Text a|wide|', 'Text a b|wide|', 'Text a|wide|', 'Text a|tall|', 'Text|tall|', 'Text a|tall|', 'Text a|wide|', 'Text a b|wide|']), seen(turns));
    console.log('\n== small helpers while writing');
    {
      const W = (fn, ...a) => host.ev(fn, ...a);
      const caret = (i, n) => host.ev((i, n) => { const b = document.querySelector('.wbody'); b.focus(); const w = document.createTreeWalker(b.children[i], NodeFilter.SHOW_TEXT); let t = null; while (w.nextNode()) t = w.currentNode; const r = document.createRange(); r.setStart(t, n < 0 ? t.length : n); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, i, n);
      await put(host, '<p>Apple pie and apple juice.</p><p>One pineapple, two apples.</p><p>$5 for an apple</p>');
      // find
      await W(() => CC.W.find('apple')); await wait(200);
      const num = () => W(() => document.querySelector('.w-find-n').textContent);
      const tick = (i) => W((i) => document.querySelectorAll('.w-find input[type=checkbox]')[i].click(), i);
      const f1 = await num(); await W(() => CC.W.findNext(1)); const f2 = await num(); await W(() => { CC.W.findNext(-1); CC.W.findNext(-1); }); const f3 = await num();
      ok('find counts the matches and goes forward and round backwards', f1 === '1 of 5' && f2 === '2 of 5' && f3 === '5 of 5', [f1, f2, f3]);
      await tick(1); const f4 = await num(); await tick(0); const f5 = await num();
      ok('whole words and capitals narrow it down', / of 3$/.test(f4) && / of 2$/.test(f5), [f4, f5]);
      await W(() => { const r = document.querySelector('.w-find-r'); r.value = '$& pear'; r.dispatchEvent(new Event('input')); [...document.querySelectorAll('.w-find button')].find((b) => b.textContent === 'Replace').click(); }); await wait(200);
      const r1 = await W(() => document.querySelector('.wbody').innerText);
      await W(() => [...document.querySelectorAll('.w-find button')].find((b) => b.textContent === 'Replace all').click()); await wait(400);
      const r2 = await W(() => document.querySelector('.wbody').innerText);
      ok('replace changes one, replace all the rest, signs stay as typed', (r1.match(/\$& pear/g) || []).length === 1 && (r2.match(/\$& pear/g) || []).length === 2 && /Apple pie/.test(r2) && /pineapple, two apples/.test(r2), [r1, r2]);
      await host.key('Escape', 'Escape', 27); await wait(150);
      ok('Escape closes the find bar', await W(() => !document.querySelector('.w-find') && !(CSS.highlights && CSS.highlights.has('kc-find'))));
      // links
      await put(host, '<p>See</p><p>after</p>'); await caret(0, -1);
      await host.type(' www.example.org.'); await host.type(' '); await host.type('x'); await wait(200);
      const l1 = await W(() => document.querySelector('.wbody').children[0].innerHTML.replace(/\u00a0|&nbsp;/g, ' '));
      ok('a typed web address becomes a link, without the full stop', /<a href="https:\/\/www\.example\.org">www\.example\.org<\/a>\. x/.test(l1), l1);
      await caret(1, -1); await host.type(' https://example.com/a?b=1'); await host.key('Enter', 'Enter', 13); await host.type('next'); await wait(200);
      const l2 = await W(() => [...document.querySelector('.wbody').children].slice(1).map((x) => x.innerHTML));
      ok('also with Enter, and typing goes on below', /<a href="https:\/\/example\.com\/a\?b=1">/.test(l2[0]) && l2[1] === 'next', l2);
      await W(() => { getSelection().removeAllRanges(); document.querySelector('.wbody a').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); }); await wait(150);
      const l3 = await W(() => document.querySelector('.pop').innerText);
      await W(() => [...document.querySelectorAll('.pop button')].find((b) => /Remove the link/.test(b.textContent)).click()); await wait(200);
      const l4 = await W(() => document.querySelectorAll('.wbody a').length);
      ok('clicking a link offers open, change and remove, and remove works', /Open the link/.test(l3) && /Change the address/.test(l3) && l4 === 1, [l3, l4]);
      // the list beside the page
      await W(() => CC.W.foldSide(true)); const s1 = await W(() => getComputedStyle(document.querySelector('.w-side')).display);
      await W(() => document.querySelector('.w-unfold').click()); const s2 = await W(() => getComputedStyle(document.querySelector('.w-side')).display);
      await W(() => { CC.W.foldSide(true); CC.W.x.side('stats'); }); const s3 = await W(() => getComputedStyle(document.querySelector('.w-side')).display);
      ok('the side list folds away and comes back, also when one of its tabs is asked for', s1 === 'none' && s2 !== 'none' && s3 !== 'none', [s1, s2, s3]);
      // words used most, and the count of the selected words
      await put(host, '<p>' + 'river '.repeat(5) + 'and mountain mountain mountain.</p>'); await W(() => CC.W.x.side('stats'));
      const w1 = await W(() => { const b = document.querySelector('.wordlist button'); const t = b.textContent; b.click(); return t; }); await wait(200); const w2 = await num(); await W(() => CC.W.findClose());
      ok('a word in the list of most-used words finds itself in the text', /^river ×5/.test(w1) && w2 === '1 of 5', [w1, w2]);
      await W(() => { const t = document.querySelector('.wbody p').firstChild, r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 11); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); await wait(500);
      const w3 = await W(() => document.querySelector('.w-sel') && document.querySelector('.w-sel').textContent);
      ok('only the selected words are counted', w3 === '2 of 9 words selected · 11 characters', w3);
      // the place in the text
      const long = await W(async () => {
        const html = Array.from({ length: 90 }, (_, i) => `<p>Paragraph ${i} ${'word '.repeat(30)}</p>`).join('');
        CC.W.load({ id: 'place-test', title: 'Long', html }, null, {}); await new Promise((r) => setTimeout(r, 500));
        document.querySelector('.wbody').children[60].scrollIntoView({ block: 'start' }); await new Promise((r) => setTimeout(r, 1100));
        const kept = ((await CC.store.get('write-places')) || {})['place-test'];
        CC.W.load({ id: 'other', title: 'Other', html: '<p>short</p>' }, null, {}); await new Promise((r) => setTimeout(r, 300));
        document.querySelector('.w-wrap').scrollTop = 0; document.querySelector('.w-main').scrollTop = 0;
        CC.W.load({ id: 'place-test', title: 'Long', html }, null, {}); await new Promise((r) => setTimeout(r, 900));
        const box = document.querySelector('.w-wrap').getBoundingClientRect();
        return [[...document.querySelector('.wbody').children].findIndex((k) => k.getBoundingClientRect().bottom > box.top + 4), kept ? kept.n : -1];
      });
      ok('the place in a document is remembered', Math.abs(long[1] - 60) <= 1, long);
      ok('a document opens again where it was left', Math.abs(long[0] - 60) <= 1, long);
      // pinch
      const z = await W(async () => { const w = document.querySelector('.w-wrap'), a = CC.W.x.zoom; for (let i = 0; i < 4; i++) { w.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -20, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 40)); } const b = CC.W.x.zoom; CC.WDesk.zoom(a); return [a, b]; });
      ok('two fingers apart make the page larger', z[1] > z[0] + 0.2, z);
    }
    console.log('\n== pictures: size, text beside, captions, figure links');
    {
      const W = (fn, ...a) => host.ev(fn, ...a);
      const PNG = await W(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200; const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 400, 200); return c.toDataURL(); });
      const words = 'Words that run beside the picture and go on for a good while. '.repeat(8);
      await put(host, `<p>${words}<img src="${PNG}" alt="Hill" style="width:300px;height:auto;max-width:100%"></p><p>${words}</p><p>Second.</p><p><img src="${PNG}" alt="Lake" style="width:200px;height:auto"></p><p>See here</p>`);
      const wide = (i) => W((i) => CC.W.x.body.querySelectorAll('img')[i].offsetWidth, i);
      await W(() => { const i = CC.W.x.body.querySelector('img'); i.scrollIntoView({ block: 'center' }); i.click(); }); await wait(200);
      const g = await W(() => { const r = document.querySelector('.wimg-frame .se').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, CC.W.x.sheet.getBoundingClientRect().width / CC.W.x.sheet.offsetWidth]; });
      const mouse = (type, x, y) => host.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
      await mouse('mousePressed', g[0], g[1]); for (let i = 1; i <= 5; i++) await mouse('mouseMoved', g[0] - 20 * i * g[2], g[1]); await mouse('mouseReleased', g[0] - 100 * g[2], g[1]); await wait(250);
      const w1 = await wide(0); await W(() => CC.W.cmd('undo')); await wait(200); const w2 = await wide(0); await W(() => CC.W.cmd('redo')); await wait(200); const w3 = await wide(0);
      ok('dragging a corner makes the picture smaller, Undo and Redo know it', Math.abs(w1 - 200) <= 3 && w2 === 300 && w3 === w1, [w1, w2, w3]);
      ok('the frame is never part of the text', await W(() => !/picbox|pictools|wimg/.test(CC.W.x.doc.html + CC.W.x.body.innerHTML)));
      await W(() => { const i = CC.W.x.body.querySelector('img'); CC.W._pic.flow(i, 'l'); }); await wait(200);
      const f = await W(() => { const p = CC.W.x.body.querySelector('p.pic-l'), t = p && p.nextElementSibling; if (!t) return null; const r = document.createRange(); r.selectNodeContents(t); const a = r.getClientRects()[0], b = p.querySelector('img').getBoundingClientRect(); return { beside: a.left >= b.right, level: a.top < b.bottom, n: CC.W.x.body.querySelectorAll('img').length, own: p.textContent.trim() }; });
      ok('text runs beside the picture', f && f.beside && f.level && f.n === 2 && !f.own, f);
      const cap = async (i, t) => { await W((i) => { CC.W._pic.caption(CC.W.x.body.querySelectorAll('img')[i]); }, i); await typeName(t); };
      await cap(0, 'The hill'); await cap(1, 'The lake');
      const caps = () => W(() => [...CC.W.x.body.querySelectorAll('.cap')].map((c) => c.textContent));
      ok('captions count by themselves', seen(await caps()) === seen(['Figure 1: The hill', 'Figure 2: The lake']), await caps());
      await W(() => { const b = CC.W.x.body, p = b.lastElementChild, s = getSelection(), r = document.createRange(); b.focus(); r.selectNodeContents(p); r.collapse(false); s.removeAllRanges(); s.addRange(r); });
      await W(() => { [...document.querySelectorAll('.w-ribbon button')].find((b) => b.textContent === 'Add').click(); }); await wait(150);
      await W(() => { [...document.querySelectorAll('.w-ribbon button')].find((b) => b.textContent === 'See figure…').click(); }); await wait(200);
      const menu = await W(() => [...document.querySelectorAll('.pop button')].map((b) => b.textContent));
      await W(() => { const b = [...document.querySelectorAll('.pop button')].find((b) => /lake/.test(b.textContent)); if (b) b.click(); }); await wait(250);
      const ref = () => W(() => { const a = CC.W.x.body.querySelector('a.fig-ref'); return a ? a.textContent + (a.classList.contains('lost') ? '!' : '') + '|' + a.closest('p').textContent.slice(0, 8) : 'none'; });
      ok('"See figure" writes the number in', (await ref()) === 'Figure 2|See here', [menu, await ref()]);
      await W(() => { const b = CC.W.x.body, p = b.querySelectorAll('p.pic')[1]; CC.W.x.step(() => b.prepend(p)); }); await wait(200);
      ok('moving a picture renumbers captions and links', seen(await caps()) === seen(['Figure 1: The lake', 'Figure 2: The hill']) && /^Figure 1\|/.test(await ref()), [await caps(), await ref()]);
      await W(() => { [...document.querySelectorAll('.w-ribbon button')].find((b) => b.textContent === 'Text').click(); CC.W.x.body.querySelectorAll('img')[1].scrollIntoView({ block: 'center' }); CC.W.x.body.querySelectorAll('img')[1].click(); }); await wait(200);
      await host.shot('pictures');
      // Word and back
      const doc = await W(async () => {
        const f = new File([await CC.W.docx()], 'figs.docx'), xml = await (await CC.I.unzip(new Uint8Array(await f.arrayBuffer()))).text('word/document.xml');
        const good = !new DOMParser().parseFromString(xml, 'text/xml').querySelector('parsererror'), d = await CC.W.readDocx(f);
        const b = new DOMParser().parseFromString(d.html, 'text/html'), n = b.querySelectorAll('.fig-n'), a = b.querySelector('a.fig-ref');
        return { good, seq: (xml.match(/SEQ Figure/g) || []).length, frame: /framePr/.test(xml), ref: /REF epicfig_/.test(xml), caps: [...b.querySelectorAll('.cap')].map((c) => c.textContent), left: b.querySelectorAll('p.pic-l img').length, plain: b.querySelectorAll('p.pic').length, same: !!a && n.length === 2 && a.dataset.to === n[0].dataset.fig, at: a && a.textContent };
      });
      ok('Word gets real captions, links and a picture with text beside it', doc.good && doc.seq === 2 && doc.frame && doc.ref, doc);
      ok('and they come back the same', seen(doc.caps) === seen(['Figure 1: The lake', 'Figure 2: The hill']) && doc.left === 1 && doc.plain === 2 && doc.same && doc.at === 'Figure 1', doc);
      await W(() => { const b = CC.W.x.body; CC.W.x.step(() => b.querySelector('p.pic').remove()); }); await wait(200);
      ok('a link to a picture that is gone shows a question mark', /^Figure \?!/.test(await ref()), await ref());
      await W(() => CC.W.cmd('undo')); await wait(200);
      ok('and is right again after Undo', /^Figure 1\|/.test(await ref()), await ref());
      // Enter in a caption
      await W(() => { const b = CC.W.x.body, c = b.querySelectorAll('.cap')[1], s = getSelection(), r = document.createRange(); b.focus(); r.selectNodeContents(c); r.collapse(false); s.removeAllRanges(); s.addRange(r); });
      await host.key('Enter', 'Enter', 13); await host.type('Q'); await wait(200);
      const ent = await W(() => { const c = CC.W.x.body.querySelectorAll('.cap')[1]; return [c.textContent, c.closest('p').nextElementSibling.textContent.slice(0, 6)]; });
      ok('Enter in a caption goes on below the picture', ent[0] === 'Figure 2: The hill' && ent[1][0] === 'Q', ent);
      await W(() => { CC.W._pic.hide(); });
      // the picture's own strip: Left takes the caption along, Delete takes it away, Undo brings both back
      await put(host, `<p>Before.</p><p><img src="${PNG}" alt="Hill" style="width:200px;height:auto"></p><p>${words}</p>`);
      const strip = (s, k) => W(({ s, k }) => { const kids = [...document.querySelector('.wimg-bar').children], at = kids.flatMap((e, i) => e.classList.contains('sep') ? [i] : []); kids[at[s] + k].click(); }, { s, k });
      const looks = () => W(() => { const b = CC.W.x.body, p = b.querySelector('img') && b.querySelector('img').closest('p'); return [p ? p.className : 'none', b.querySelectorAll('.cap').length, p ? p.style.textAlign : '', document.querySelectorAll('.wimg-bar .pic-own.on').length]; });
      await W(() => CC.WImg.pick(CC.W.x.body.querySelector('img')));
      await strip(2, 3); await typeName('A hill'); await strip(1, 2); await wait(150); const l1 = await looks();
      await strip(1, 3); await wait(150); const l2 = await looks(); await strip(1, 1); await wait(150); const l3 = await looks();
      ok('the picture strip places picture and caption together', l1[0] === 'pic pic-l' && l1[1] === 1 && l1[3] === 2 && l2[0] === 'pic' && l2[2] === 'center' && l3[0] === 'pic' && !l3[2], [l1, l2, l3]);
      await strip(0, 2); await wait(150); const half = await wide(0); await W(() => CC.W.cmd('undo')); await wait(150);
      ok('the size buttons can be undone too', half !== 200 && await wide(0) === 200, [half, await wide(0)]);
      await W(() => { const i = CC.W.x.body.querySelector('img'), s = getSelection(), r = document.createRange(); CC.W.x.body.focus(); r.selectNode(i); s.removeAllRanges(); s.addRange(r); CC.WImg.pick(i); });
      await host.key('Delete', 'Delete', 46); await wait(200); const gone = await looks(); await W(() => CC.W.cmd('undo')); await wait(200); const again = await looks();
      ok('deleting a picture takes its caption along, and Undo brings both back', gone[0] === 'none' && gone[1] === 0 && again[0] === 'pic' && again[1] === 1, [gone, again]);
    }
    console.log('\n== front page');
    {
      // a browser of its own; "the app is started again" is: its mark for this run is gone, and the page loads
      const url = `http://127.0.0.1:${web.address().port}/index.html`, h = await page(url); await h.terms();
      const again = async (fresh) => { await wait(1500); await h.ev(async (f) => { await CC.Tabs.leave?.(); if (f) sessionStorage.removeItem('epic-run'); }, fresh); await h.go(url); await h.until(() => CC.Tabs.ready); await wait(400); };
      const now = () => h.ev(async () => ({ home: CC.Start.open(), tabs: CC.Tabs.list.map((t) => t.title), back: !!document.querySelector('.home-x'), kept: (await CC.Tabs.kept()).map((k) => k.title).sort(), rows: [...document.querySelectorAll('.home-kept .home-row > span')].map((e) => e.textContent).sort(), heads: [...document.querySelectorAll('.home h2')].filter((e) => e.getClientRects().length).map((e) => e.textContent) }));
      const first = await now();
      ok('the very first start shows Home', first.home && !first.kept.length, first);
      await h.ev(async () => {
        CC.Start.close();
        const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); for (let i = 0; i < 900; i++) { g.fillStyle = `hsl(${i * 47 % 360} 80% 50%)`; g.fillRect(i % 30 * 10, (i / 30 | 0) * 10, 10, 10); }
        const src = c.toDataURL('image/png') + ' '.repeat(0);
        for (const n of ['Poster', 'Card']) { const d = CC.newDoc(800, 600); d.title = n; if (n === 'Poster') d.assets.big1 = { id: 'big1', src: src.length > 2e4 ? src : src + 'A'.repeat(2e4), name: 'big1', type: 'image/png', w: 300, h: 300 }; await CC.UI.openDoc(d, null); CC.E.add(CC.make.text({ x: 20, y: 20, w: 300, text: n + ' words' })); if (n === 'Poster') CC.E.add(CC.make.image ? CC.make.image({ x: 50, y: 90, w: 200, h: 200, asset: 'big1' }) : { id: 'pic1', type: 'image', asset: 'big1', x: 50, y: 90, w: 200, h: 200 }); CC.E.commit(); await new Promise((r) => setTimeout(r, 200)); }
        CC.UI.setMode('write'); CC.W.load({ title: 'Letter', html: '<p>Letter words</p>' }, null, {});
        document.querySelector('.wbody').dispatchEvent(new InputEvent('input', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 1600)); await CC.W.flush(); CC.UI.setMode('design'); await CC.UI.saveAuto(); CC.Tabs.sync();
      });
      await h.ev(async () => {   // what a second window that is gone has left, one saved project with nothing new, and a spreadsheet
        const raw = CC.store.raw, d = CC.newDoc(400, 300); d.title = 'Other window';
        await raw.set('w5/tabs', { v: 1, mode: 'design', live: { design: null, write: null }, list: [{ id: 'oth1', kind: 'design', title: 'Other window', path: null, src: null, mark: '', dirty: true, work: true, fresh: false }, { id: 'sav1', kind: 'design', title: 'Safe in its file', path: '/x/safe.epic', src: null, mark: '', dirty: false, work: false, fresh: false }] });
        for (const id of ['oth1', 'sav1']) await raw.set('w5/tab:' + id, { kind: 'design', doc: JSON.stringify(d), path: id === 'sav1' ? '/x/safe.epic' : null, dirty: id === 'oth1', page: null, t: Date.now() });
      });
      const open = (await now()).tabs;
      ok('three projects are open', ['Poster', 'Card', 'Letter'].every((x) => open.includes(x)), open);
      await again(false); const same2 = await now();
      ok('a page that only loads again keeps its tabs', ['Poster', 'Card', 'Letter'].every((x) => same2.tabs.includes(x)) && !same2.kept.length, same2);
      await again(true); const st = await now();
      ok('a new start opens on Home with no project open', st.home && !st.tabs.length && !st.back, st);
      ok('every unsaved project waits on Home, a saved one does not', JSON.stringify(st.rows) === JSON.stringify(['Card', 'Letter', 'Other window', 'Poster']) && JSON.stringify(st.kept) === JSON.stringify(st.rows), st);
      await h.shot('front-page');
      await h.key('Escape', 'Escape', 27); await wait(150);
      ok('Escape does not leave Home when nothing is open', (await now()).home);
      await again(true); const twice = await now();
      ok('starting twice loses nothing and doubles nothing', JSON.stringify(twice.kept) === JSON.stringify(st.kept) && !twice.tabs.length, twice);
      const press2 = (name) => h.ev((n) => { [...document.querySelectorAll('.home-kept .home-row')].find((b) => b.querySelector('span').textContent === n).click(); }, name);
      await press2('Poster'); await h.until(() => !CC.Start.open()); await wait(500);
      const po = await h.ev(() => { CC.Tabs.sync(); const t = CC.Tabs.live.design; return { tabs: CC.Tabs.list.map((x) => x.title), title: CC.E.doc.title, dirty: !!t.dirty, words: JSON.stringify(CC.E.doc.pages).includes('Poster words'), pic: ((CC.E.doc.assets.big1 || {}).src || '').length }; });
      ok('a click opens it again, alone, with its words and picture, still not saved', po.title === 'Poster' && po.words && po.pic > 2e4 && po.dirty && po.tabs.length === 1, po);
      ok('it has left the list, the others stay', JSON.stringify((await now()).kept) === JSON.stringify(['Card', 'Letter', 'Other window']), await now());
      await h.ev(() => CC.Start.show(true)); await wait(400);
      ok('with a project open, Home offers the way back', (await now()).back);
      await press2('Letter'); await h.until(() => !CC.Start.open()); await wait(500);
      const le = await h.ev(() => ({ mode: CC.UI.mode, t: document.querySelector('.wbody').textContent, tabs: CC.Tabs.list.map((x) => x.title) }));
      ok('a document opens beside it', le.mode === 'write' && le.t === 'Letter words' && le.tabs.length === 2, le);
      await h.ev(() => CC.Start.show(true)); await wait(400);
      await h.ev(() => [...document.querySelectorAll('.home-kept')].find((r) => r.textContent.includes('Card')).querySelector('.home-more').click());
      await h.click('.pop button', 'Throw away…'); await wait(200); const asked2 = (await now()).kept.includes('Card');
      await h.click('.modal button', 'Throw away'); await wait(500); const less = await now();
      ok('Throw away asks first, then takes only that one', asked2 && JSON.stringify(less.kept) === JSON.stringify(['Other window']) && JSON.stringify(less.rows) === JSON.stringify(less.kept), less);
      await h.ev(() => CC.Start.close()); await again(true); const last = await now();
      ok('opened work that is still not saved is back on the list at the next start', JSON.stringify(last.kept) === JSON.stringify(['Letter', 'Other window', 'Poster']) && !last.tabs.length, last);
      const stay = await h.ev(async () => { const r = CC.store.raw, all = []; for (const k of await r.keys('a', 'z')) all.push(k); const a = await r.get('autosave'), blank = !a || !JSON.parse(a.doc).pages.some((p) => JSON.stringify(p).includes('words')) && !Object.keys(JSON.parse(a.doc).assets || {}).length; return all.filter((k) => /^(w5\/|tab:|asset:|autosave-write)/.test(k)).concat(blank ? [] : ['autosave with old work']); });   // the empty page behind Home has a safety copy of its own
      ok('nothing is left behind in the storage of the closed tabs', !stay.length, stay);
      await h.ev(() => CC.Start.show(true)); await h.ev(async () => { const t = CC.TEMPLATES && CC.TEMPLATES[0]; CC.UI.setMode('design'); await CC.UI.openDoc(CC.newDoc(300, 200), null); CC.Start.close(); }); await wait(300);
      const nw = await now();
      ok('a new project from Home is the only tab', nw.tabs.length === 1, nw);
      // a project whose copy cannot be read at the start, and two spreadsheets, one of them with nothing new
      await h.ev(async () => {
        const raw = CC.store.raw, B = CC.SheetBook, mk = (id) => { const b = CC.SheetStart.make('budget'); b.name = id; return B.toJSON(b); };
        await raw.set('w6/tabs', { v: 1, mode: 'design', live: { design: null, write: null }, list: [{ id: 'lost1', kind: 'design', title: 'Hard to read', path: null, src: null, mark: '', dirty: true, work: true, fresh: false }] });
        await raw.set('w6/asset:keepme', 'data:image/png;base64,AAAA');
        await raw.set('w6/sheet-open', { ids: ['shA', 'shB'], front: 'shA', names: { shA: 'Changed sums', shB: 'Saved sums' } });
        await raw.set('w6/sheet:shA', { path: null, changed: true, zoom: 1, kind: null, json: mk('Changed sums') });
        await raw.set('w6/sheet:shB', { path: '/x/b.xlsx', changed: false, zoom: 1, kind: 'xlsx', json: mk('Saved sums') });
      });
      await again(true); const odd = await now();
      ok('a changed spreadsheet and work that could not be read wait on Home too', ['Changed sums', 'Hard to read'].every((x) => odd.rows.includes(x)) && !odd.rows.includes('Saved sums'), odd);
      const miss = await h.ev(async () => ({ opened: await CC.Tabs.openKept('lost1'), on: (await CC.Tabs.kept()).some((k) => k.id === 'lost1'), pic: !!(await CC.store.raw.get('w6/asset:keepme')) }));
      ok('work that still cannot be read stays on the list, its pictures are not cleared', !miss.opened && miss.on && miss.pic, miss);
      const found = await h.ev(async () => { const raw = CC.store.raw, d = CC.newDoc(400, 300); d.title = 'Hard to read'; d.assets.keepme = { id: 'keepme', stored: true, name: 'p', type: 'image/png', w: 1, h: 1 }; await raw.set('w6/tab:lost1', { kind: 'design', doc: JSON.stringify(d), path: null, dirty: true, page: null, t: Date.now() }); const opened = await CC.Tabs.openKept('lost1'); return { opened, title: CC.E.doc.title, pic: ((CC.E.doc.assets.keepme || {}).src || '').length, on: (await CC.Tabs.kept()).some((k) => k.id === 'lost1'), old: !!(await raw.get('w6/tab:lost1')) }; });
      ok('once it can be read it opens with its picture and leaves the list', found.opened && found.title === 'Hard to read' && found.pic > 0 && !found.on && !found.old, found);
      await h.ev(() => CC.Start.show(true)); await wait(400); await press2('Changed sums'); await h.until(() => CC.Sheet.isOpen()); await wait(600);
      const sums = await h.ev(async () => ({ books: CC.Sheet._.books.map((b) => [b.name, b.changed]), cell: (CC.Sheet._.book.sheets[0].name || '') !== '', on: (await CC.Tabs.kept()).some((k) => k.id === 'shA') }));
      ok('the spreadsheet opens alone, still not saved, and leaves the list', JSON.stringify(sums.books) === '[["Changed sums",true]]' && !sums.on, sums);
      await h.ev(() => CC.Sheet.close());
      // the very first document of a new start: nothing was loaded before it
      await again(true);
      const one = await h.ev(async () => {
        CC.Start.close(); CC.UI.setMode('write'); await new Promise((r) => setTimeout(r, 400));
        const pg = () => JSON.stringify(CC.W.x.doc.page), was = pg();
        CC.W.setTitle('First words'); const named = pg() === was;
        CC.W.x.doc.page.cols = 2; CC.W.x.applyPage(); CC.W.x.changed(); const two = pg() !== was;
        CC.W.cmd('undo'); return { named, two, back: pg() === was, title: CC.W.x.doc.title };
      });
      ok('a new document takes a title, and its first page setting can be undone', one.named && one.two && one.back && one.title === 'First words', one);
      ok('no errors on the front page', !h.errors.length, h.errors.slice(0, 4));
    }
    // ---------- numbered headings, line numbers, notes, sections and the index ----------
    console.log('\n== numbered headings, line numbers, sections, index');
    {
      const W = (f, a) => host.ev(f, a);
      const start = (html) => W((h) => { CC.W.newDoc(); const x = CC.W.x; x.body.innerHTML = h; x.changed(); x.applyPage(); x.side('outline'); }, html);
      const long = 'Plain words that run on for a while so the line has to wrap more than once on the sheet. '.repeat(4);
      const text = `<h1>Report</h1><h2>First</h2><p id="a">Alpha ${long}</p><h3>Detail</h3><p>Beta</p><h2>Second</h2><p>Gamma</p><h3>More</h3><p>Delta</p>`;
      await start(text); await W(() => { const b = document.querySelector('.home-x'); if (b) b.click(); }); await wait(400);
      const heads = await W(() => { const x = CC.W.x; x.doc.page.headNums = true; x.applyPage(); x.renderSide(); return { cls: x.body.classList.contains('num-heads'), nos: [...document.querySelectorAll('.outline .o-no')].map((e) => e.textContent.trim()).join(), print: /class="wbody num-heads"/.test(x.printableHTML()), text: x.body.querySelector('h2').textContent }; });
      ok('headings are numbered 1, 1.1, 2, 2.1 and the numbers are not part of the words', heads.cls && heads.nos === '1,1.1,2,2.1' && heads.print && heads.text === 'First', JSON.stringify(heads));
      const files = (name) => W(async (n) => { const b = await CC.W.docx(); const u = new Uint8Array(await new Blob([b]).arrayBuffer()); window._docx = u; const z = await CC.unzip?.(u); return z ? Object.keys(z).length : u.length; }, name).catch((e) => 'ERR ' + e.message);
      const size = await files(); ok('a Word file with numbered headings is written', !/ERR/.test(String(size)) && !!size, String(size));
      const lines = await W(async () => { const x = CC.W.x; x.doc.page.lineNums = true; x.applyPage(); await new Promise((r) => setTimeout(r, 500)); const l = CC.W._sec.lineList(x.pageStarts()), a = l.filter((o) => x.body.querySelector('#a').contains(o.node)); const p = document.createElement('div'); p.innerHTML = CC.W.printBody(); return { n: l.map((o) => o.n).join(), a: a.length, high: Math.round(x.body.querySelector('#a').offsetHeight / parseFloat(getComputedStyle(x.body.querySelector('#a')).lineHeight)), shown: document.querySelectorAll('.w-ln').length, total: l.length, paper: p.querySelectorAll('.ln').length, same: p.textContent === x.body.textContent, clean: !x.body.querySelector('.ln') }; });
      ok('every line has its number, on the sheet and on paper', lines.a > 2 && lines.a === lines.high && lines.shown === lines.total && lines.paper === lines.total && lines.same && lines.clean && lines.n === Array.from({ length: lines.total }, (_, i) => i + 1).join(), JSON.stringify(lines));
      const shut = await W(() => { const x = CC.W.x, S = CC.W._sec, h = x.body.querySelectorAll('h2')[0], html = x.doc.html; S.fold(h); const hid = x.body.querySelector('#a').offsetHeight === 0, next = x.body.querySelectorAll('h2')[1].offsetHeight > 0; const print = x.printableHTML().includes('Beta'), clean = x.doc.html === html; CC.W.reveal(x.body.querySelector('#a').firstChild); return { hid, next, print, clean, open: x.body.querySelector('#a').offsetHeight > 0 }; });
      ok('a section folds closed, stays whole on paper and in the file, and opens when needed', Object.values(shut).every(Boolean), JSON.stringify(shut));
      const spot = await W(() => { const r = [...document.querySelectorAll('.outline button')], b = (e) => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, t: q.top }; }; return { from: b(r[3]), to: b(r[1]) }; });
      const mouse = (type, x, y) => host.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
      await mouse('mousePressed', spot.from.x, spot.from.y); await mouse('mouseMoved', spot.from.x, spot.from.y - 15); await mouse('mouseMoved', spot.to.x, spot.to.t + 2); await mouse('mouseReleased', spot.to.x, spot.to.t + 2); await wait(300);
      const order = () => W(() => [...CC.W.x.body.children].map((e) => e.textContent.slice(0, 6).trim()).join());
      const moved = await order(); await W(() => CC.W.cmd('undo')); await wait(200); const back = await order();
      ok('dragging a heading in the outline moves its whole section, and undo puts it back', moved === 'Report,Second,Gamma,More,Delta,First,Alpha,Detail,Beta' && back === 'Report,First,Alpha,Detail,Beta,Second,Gamma,More,Delta', moved + ' | ' + back);
      const index = await W(async () => { const x = CC.W.x, S = CC.W._sec, pick = (t) => { const w = document.createTreeWalker(x.body, 4); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(t); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return; } } }; pick('Gamma'); S.markIndex(); pick('Alpha'); S.markIndex(); S.makeIndex(); const one = [...x.body.querySelectorAll('.idx-list p')].map((p) => p.textContent).join('|'); x.body.querySelectorAll('h2')[1].insertAdjacentHTML('beforebegin', '<div class="pagebreak"></div>'); getSelection().removeAllRanges(); x.changed(); x.applyPage(); await new Promise((r) => setTimeout(r, 600)); return { one, two: [...x.body.querySelectorAll('.idx-list p')].map((p) => p.textContent).join('|') }; });
      ok('the index lists marked words by page, and follows when the pages change', index.one === 'Index|Alpha, 1|Gamma, 1' && index.two === 'Index|Alpha, 1|Gamma, 2', JSON.stringify(index));
      await host.shot?.('sections');
// a page cannot read a drawn counter, so each number is drawn as that many wide letters and measured
      const seen = () => W(() => {
        const b = CC.W.x.body, st = document.createElement('style'), out = [];
        document.head.append(st);
        const base = '@counter-style tally{system:additive;additive-symbols:1 "W"}.wbody.num-heads :is(h2,h3){display:table!important;letter-spacing:0!important}';
        const wide = (h, c) => { st.textContent = base + '.wbody.num-heads ' + h.tagName + '::before{content:' + c + '!important}'; return h.getBoundingClientRect().width; };
        for (const h of b.querySelectorAll('h2,h3')) {
          const none = wide(h, '""'), one = wide(h, '"W"') - none, n = (c) => Math.round((wide(h, 'counter(' + c + ',tally)') - none) / one);
          out.push((h.tagName === 'H2' ? n('h2n') : n('h2n') + '.' + n('h3n')) + ' ' + h.textContent);
        }
        st.remove(); return out.join('|');
      });
      const drawn = await seen();
      ok('the numbers drawn on the page are the ones in the outline, also after moves and page breaks', drawn === '1 First|1.1 Detail|2 Second|2.1 More', drawn);
      const round = await W(async () => { const x = CC.W.x; x.doc.page.notesAt = 'page'; x.body.querySelector('#a').insertAdjacentHTML('beforeend', '<sup class="fn" data-fn="n1">1</sup>'); x.body.insertAdjacentHTML('beforeend', '<div class="footnotes"><hr><p data-fn="n1"><sup>1</sup> A small note</p></div>'); x.changed(); const b = await CC.W.docx(); const buf = await new Blob([b]).arrayBuffer(); const raw = new TextDecoder('latin1').decode(buf); const r = await CC.W.readDocx(new File([buf], 'r.docx')); const d = document.createElement('div'); d.innerHTML = r.html; return { part: raw.includes('word/footnotes.xml'), page: r.page, h2: [...d.querySelectorAll('h2')].map((e) => e.textContent).join(), note: (d.querySelector('.footnotes') || {}).textContent, list: d.querySelectorAll('ol').length }; }).catch((e) => ({ err: e.message }));
      ok('numbered headings, line numbers and page-foot notes come back from a Word file', round.part && round.page.headNums && round.page.lineNums && round.page.notesAt === 'page' && round.h2 === 'First,Second' && /A small note/.test(round.note) && !round.list, JSON.stringify(round));
    }

    console.log('\n== pins, copies and closed tabs');
    {
      const url = `http://127.0.0.1:${web.address().port}/index.html`, h = await page(url); await h.terms();
      await h.until(() => CC.Tabs.ready);
      const seen = (x) => JSON.stringify(x);
      // ---- files on Home, the desktop side played by the page
      await h.ev(async () => {
        const now = Date.now(); window._kind = CC.Host.kind; window._call = CC.Host.call; window._calls = [];
        window._files = new Map(); for (let i = 1; i <= 20; i++) _files.set(`/F/File ${i}.epic`, now - i * 1000);
        CC.Host.kind = 'mac';
        CC.Host.call = async (cmd, a) => {
          _calls.push(cmd);
          if (cmd === 'listDesigns') return [..._files].map(([path, t]) => ({ name: path.slice(3), path, size: 5, t }));
          if (cmd === 'fileInfo') return _files.has(a.path) ? { exists: true, size: 5 } : { exists: false };
          if (cmd === 'renameFile') { const to = '/F/' + a.name + '.epic'; _files.set(to, _files.get(a.path)); _files.delete(a.path); return { path: to, name: to.slice(3) }; }
          if (cmd === 'copyFile') { const to = a.path.replace('.epic', ' 2.epic'); _files.set(to, Date.now()); return { path: to, name: to.slice(3) }; }
          if (cmd === 'trashFile') { _files.delete(a.path); return true; }
          return null;
        };
        CC.Start.close(); CC.Start.show(true);
      });
      const names = () => h.ev(() => [...document.querySelectorAll('.home-file .home-row>span')].map((x) => x.textContent));
      const marked = () => h.ev(() => [...document.querySelectorAll('.home-file.pinned .home-row>span')].map((x) => x.textContent));
      const more = (name) => h.ev((n) => { CC.UI.closePop(); [...document.querySelectorAll('.home-file')].find((x) => x.querySelector('.home-row>span').textContent === n).querySelector('.home-more').click(); return [...document.querySelectorAll('.pop.menu button')].map((b) => b.textContent); }, name);
      const choose = async (t) => { await h.ev((x) => [...document.querySelectorAll('.pop.menu button')].find((b) => b.textContent === x).click(), t); await wait(350); };
      const answer = async (t) => { await h.until(() => !!document.querySelector('.modal-back')); await h.ev((x) => [...document.querySelectorAll('.modal-actions button')].find((b) => b.textContent === x).click(), t); await wait(350); };
      await h.until(() => document.querySelectorAll('.home-file').length > 5, null, 5000);
      await more('File 9'); await choose('Pin to the top'); let n = await names();
      ok('a pinned file is first and marked', n[0] === 'File 9' && n.filter((x) => x === 'File 9').length === 1 && seen(await marked()) === seen(['File 9']), n);
      if (h.shot) await h.shot('home-pinned');
      await h.ev(() => { for (const k of _files.keys()) if (k === '/F/File 9.epic') _files.set(k, 1000); CC.Start.close(); CC.Start.show(true); }); await wait(500);
      ok('it stays there however old it gets', (await names())[0] === 'File 9', await names());
      await more('File 9'); await choose('Rename…'); await h.until(() => !!document.querySelector('.modal input'));
      await h.ev(() => { const i = document.querySelector('.modal input'); i.value = 'Plan'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await answer('OK');
      ok('a renamed file stays pinned', (await names())[0] === 'Plan' && seen(await marked()) === seen(['Plan']), await names());
      const m = await more('Plan'); await choose('Unpin');
      ok('Unpin puts it back in its place', m.includes('Unpin') && !m.includes('Pin to the top') && !(await marked()).length && (await names())[0] !== 'Plan', await names());
      await more('File 3'); await choose('Pin to the top'); await more('File 3'); await choose('Move to Trash…'); await answer('Move to Trash');
      ok('a file in the Trash is no longer pinned', !(await names()).includes('File 3') && !(await h.ev(() => CC.Docs.pins())).length);
      await more('File 2'); await choose('Duplicate'); n = await names();
      ok('Duplicate makes a second file and leaves the first', n.includes('File 2') && n.includes('File 2 2') && await h.ev(() => _files.has('/F/File 2.epic')), n);
      const held = await h.ev(async () => { const was = window.EpicFileInUse, c = _calls.filter((x) => x === 'copyFile').length; window.EpicFileInUse = async () => true; window._was = was; return c; });
      await more('File 4'); await choose('Duplicate');
      ok('an open file is not duplicated', await h.ev((c) => { window.EpicFileInUse = _was; return _calls.filter((x) => x === 'copyFile').length === c; }, held));
      await h.ev(() => { CC.UI.closePop(); CC.Host.kind = _kind; CC.Host.call = _call; CC.Start.close(); });

      // ---- tabs
      const now = () => h.ev(() => ({ tabs: CC.Tabs.list.map((t) => t.title), on: CC.Tabs.active() && CC.Tabs.active().title, mode: CC.UI.mode }));
      const menu = (title) => h.ev((t) => CC.Tabs.menuFor(CC.Tabs.list.find((x) => x.title === t)).filter(Boolean).map((x) => x[0]), title);
      await h.ev(async () => {
        for (const n of ['Poster', 'Card']) { const d = CC.newDoc(800, 600); d.title = n; d.assets.p1 = { id: 'p1', src: 'data:image/png;base64,' + 'A'.repeat(3e4), name: 'p1', type: 'image/png', w: 3, h: 3 }; await CC.UI.openDoc(d, null); CC.UI.dirty = true; CC.Tabs.sync(); }
        CC.UI.setMode('write'); CC.W.load({ title: 'Letter', html: '<p>Letter words</p>' }, null, {});
        document.querySelector('.wbody').dispatchEvent(new InputEvent('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 600)); await CC.W.flush(); CC.Tabs.sync();
      });
      const start = await now(); ok('three projects are open', ['Poster', 'Card', 'Letter'].every((x) => start.tabs.includes(x)), start);
      ok('the menu offers a copy, and nothing to reopen yet', (await menu('Letter')).includes('Duplicate tab') && !(await menu('Letter')).includes('Reopen closed tab'), await menu('Letter'));
      const twin = await h.ev(async () => {
        const a = CC.W.x.doc.id; const did = await CC.Tabs.copy(CC.Tabs.active()); const b = CC.W.x.doc.id, text = CC.W.x.body.textContent;
        CC.W.x.body.innerHTML = '<p>Changed copy</p>'; CC.W.x.changed(); await CC.W.flush(); CC.Tabs.sync();
        await CC.Tabs.show(CC.Tabs.list.find((t) => t.title === 'Letter')); return { did, own: a !== b, text, first: CC.W.x.body.textContent };
      });
      let st = await now();
      ok('a copied document is a project of its own beside the first', twin.did && twin.own && twin.text === 'Letter words' && twin.first === 'Letter words' && st.tabs[st.tabs.indexOf('Letter') + 1] === 'Letter 2', [twin, st]);
      const art = await h.ev(async () => {
        const c = CC.Tabs.list.find((t) => t.title === 'Poster'); await CC.Tabs.copy(c); const id = CC.E.doc.id, pic = !!CC.E.doc.assets.p1 && CC.E.doc.assets.p1.src.length > 3e4;
        CC.E.doc.pages[0].name = 'other'; await CC.Tabs.show(c); return { own: CC.E.doc.id !== id, pic, apart: CC.E.doc.pages[0].name !== 'other', both: !!CC.E.doc.assets.p1 && CC.E.doc.assets.p1.src.length > 3e4 };
      });
      ok('a copied design has its picture, and changing one leaves the other', art.own && art.pic && art.apart && art.both, art);
      // close without saving, then bring it back
      const shut = async (t) => { await h.ev((x) => { CC.Tabs.close(CC.Tabs.list.find((y) => y.title === x)); }, t); await h.until(() => !!document.querySelector('.modal-back')); await answer('Close without saving'); };
      const before = (await now()).tabs; await shut('Letter'); await shut('Poster'); const gone = await now();
      ok('both are closed, and the menu now offers them', !gone.tabs.includes('Letter') && !gone.tabs.includes('Poster') && (await menu('Card')).includes('Reopen closed tab'), gone);
      await h.ev(() => CC.Tabs.reopen()); const one = await h.ev(() => ({ t: CC.E.doc.title, pic: !!CC.E.doc.assets.p1 && CC.E.doc.assets.p1.src.length > 3e4, dirty: CC.Tabs.active().dirty }));
      await h.key('T', 'KeyT', 84, 4 + 8); await wait(500); const two = await h.ev(() => ({ t: CC.W.x.doc.title, words: CC.W.x.body.textContent, dirty: CC.Tabs.active().dirty }));
      ok('the last one closed comes back first, with its picture and still not saved', one.t === 'Poster' && one.pic && one.dirty, one);
      ok('⇧⌘T brings back the one before, with its words', two.t === 'Letter' && two.words === 'Letter words' && two.dirty, two);
      ok('they are in their old places', seen((await now()).tabs) === seen(before), [before, (await now()).tabs]);
      // the others
      const others = async (t) => h.ev((x) => { window._co = CC.Tabs.closeOthers(CC.Tabs.list.find((y) => y.title === x)); window._co.then((v) => { window._coDone = v; }); window._coDone = null; }, t);
      await others('Card'); await answer('Close without saving'); await answer('Cancel'); await wait(300); st = await now();
      ok('Cancel stops closing the others', st.tabs.length === before.length - 1 && st.tabs.includes('Card') && await h.ev(() => _coDone) === false, st);
      await others('Card'); for (let i = 0; i < st.tabs.length - 1; i++) await answer('Close without saving'); await h.until(() => _coDone !== null); st = await now();
      ok('closing the others leaves only that tab, in front', seen(st.tabs) === seen(['Card']) && st.on === 'Card' && st.mode === 'design', st);
      let back = 0; while (back < 9 && await h.ev(() => CC.Tabs.reopen())) back++;
      ok('at most five closed tabs are kept', back === Math.min(5, before.length - 1 + 0) && !(await h.ev(() => CC.Tabs.canReopen())), back);
      ok('no errors on this page', !h.errors.length, h.errors.slice(0, 4));
    }

    console.log('\n== alike things, all the words, swapped pictures');
    {
      const url = `http://127.0.0.1:${web.address().port}/index.html`, h = await page(url); await h.terms();
      await h.until(() => CC.Tabs.ready); await h.ev(() => { if (CC.Start) CC.Start.close(); });
      const seen = (x) => JSON.stringify(x);
      await h.ev(async () => {
        const doc = CC.newDoc(800, 800); doc.title = 'Alike';
        const M = CC.make, one = doc.pages[0];
        one.items = [M.text({ id: 'a', text: 'Low', color: '#FF0000', x: 10, y: 300 }), M.text({ id: 'b', text: 'High', color: '#0000ff', x: 10, y: 20, size: 20 }), M.shape({ id: 'c', fill: '#ff0000', x: 400, y: 10 }),
          M.shape({ id: 'd', fill: '#00ff00', x: 400, y: 200 }), M.shape({ id: 'e', fill: '#ff0000', x: 400, y: 400, locked: true })];
        const two = CC.newPage(800, 800); two.items = [M.text({ id: 'f', text: 'Second page', x: 10, y: 10 })]; doc.pages.push(two);
        await CC.UI.openDoc(doc, null);
      });
      const picked = () => h.ev(() => [...CC.E.sel].sort().join(''));
      await h.ev(() => { CC.E.select(['c']); CC.E.selectSame('colour'); });
      const colour = await picked();
      await h.ev(() => { CC.E.select(['c']); CC.E.selectSame('kind'); });
      const kind = await picked();
      ok('the same colour finds words and shapes alike, never a locked one', colour === 'ac', colour);
      ok('the same kind finds every shape that is not locked', kind === 'cd', kind);
      // ---- all the words
      await h.ev(() => { CC.UI.allWords(); }); await h.until(() => document.querySelector('.words-list'));
      const list = await h.ev(() => [...document.querySelectorAll('.words-list textarea')].map((t) => t.value).join('|'));
      ok('all the words stand in one list, top to bottom, page by page', list === 'High|Low|Second page', list);
      await h.ev(() => { const t = document.querySelectorAll('.words-list textarea'); t[0].value = 'Higher'; t[2].value = 'Page two\nand more'; });
      await h.shot('all-words');
      await h.click('.modal-actions button', 'Change them'); await h.until(() => !document.querySelector('.words-list'));
      const texts = () => h.ev(() => ['b', 'a', 'f'].map((i) => CC.E.findNode(i).node.text).join('|'));
      const now = await texts(); await h.ev(() => CC.E.undo()); const back = await texts();
      ok('changed words go in on both pages', now === 'Higher|Low|Page two\nand more', seen(now));
      ok('one undo takes them all back', back === 'High|Low|Second page', seen(back));
      await h.ev(() => { CC.UI.allWords(); }); await h.until(() => document.querySelector('.words-list'));
      await h.ev(() => { document.querySelector('.words-list textarea').value = 'Never'; });
      await h.click('.modal-actions button', 'Cancel'); await h.until(() => !document.querySelector('.words-list'));
      ok('Cancel changes nothing', await texts() === 'High|Low|Second page');
      // ---- pictures
      await h.ev(async () => {
        const pic = (w, hh, c) => { const v = document.createElement('canvas'); v.width = w; v.height = hh; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, w, hh); return v.toDataURL('image/png'); };
        window._p1 = await CC.I.addAsset(pic(100, 50, 'red'), 'one.png'); window._p2 = await CC.I.addAsset(pic(40, 160, 'blue'), 'two.png'); window._new = pic(70, 70, 'green');
        const p = CC.E.doc.pages[0], F = { mask: 'ellipse', rot: 12, strokeW: 5, stroke: '#123456' };
        p.items.push(CC.make.image(Object.assign({ id: 'g', asset: _p1, x: 50, y: 500, w: 200, h: 120 }, F)), CC.make.image({ id: 'i', asset: _p2, x: 500, y: 500, w: 90, h: 90, radius: 9 }));
        CC.E.commit(); CC.E.select(['g']);
        window._frame = (id) => { const n = Object.assign({}, CC.E.findNode(id).node); delete n.asset; delete n.fit; return JSON.stringify(n); };
        window._was = [_frame('g'), _frame('i')];
        window._pick = CC.pickFiles; CC.pickFiles = async () => [new File([await (await fetch(_new)).blob()], 'new.png', { type: 'image/png' })];
      });
      const menu = (ids) => h.ev((ids) => {
        CC.E.select(ids); document.querySelector('#stage').dispatchEvent(new MouseEvent('contextmenu', { clientX: 300, clientY: 200, bubbles: true, cancelable: true }));
        return [...document.querySelectorAll('.pop.menu button')].map((b) => b.textContent);
      }, ids);
      const m1 = await menu(['g']); await h.click('.pop.menu button', 'Swap picture…');
      await h.until(() => CC.E.findNode('g').node.asset !== _p1);
      ok('a swapped picture keeps place, size, turn, shape and edge', await h.ev(() => _frame('g') === _was[0]) && !m1.includes('Swap these two pictures'));
      const g2 = await h.ev(() => CC.E.findNode('g').node.asset);
      const m2 = await menu(['g', 'i']); await h.click('.pop.menu button', 'Swap these two pictures');
      const tr = await h.ev(() => ({ g: CC.E.findNode('g').node.asset === _p2, i: CC.E.findNode('i').node.asset, same: _frame('g') === _was[0] && _frame('i') === _was[1] }));
      ok('two pictures trade places and both frames stay', tr.g && tr.i === g2 && tr.same && !m2.includes('Swap picture…'), seen(tr));
      await h.ev(() => CC.E.undo());
      ok('one undo trades them back', await h.ev((g2) => CC.E.findNode('g').node.asset === g2 && CC.E.findNode('i').node.asset === _p2, g2));
      ok('no errors on that page', !(h.errors || []).length, seen(h.errors));
    }
    console.log('\n== suggested changes');
    {
      const seen = (x) => JSON.stringify(x);
      const w = await page(`http://127.0.0.1:${web.address().port}/index.html`); await w.terms(); await w.until(() => CC.Tabs.ready); await w.ev(() => { if (CC.Start) CC.Start.close(); CC.W.newDoc(); }); await wait(300);
      const html = (h) => w.ev(`(() => { CC.WSuggest.toggle(false); const x = CC.W.x; x.body.innerHTML = ${JSON.stringify(h)}; x.changed(); })()`);
      const at = (sel, s, e) => w.ev(`(() => { const p = document.querySelector('.wbody ' + ${JSON.stringify(sel)}); const t = document.createTreeWalker(p, 4).nextNode() || p; const r = document.createRange(); r.setStart(t, ${s}); r.setEnd(t, ${e === undefined ? s : e}); CC.W.x.body.focus(); const g = getSelection(); g.removeAllRanges(); g.addRange(r); })()`);
      const now = () => w.ev(`(() => { const c = CC.W.x.body.cloneNode(true); const mk = (n) => { for (const k of [...n.children]) mk(k); if (n.matches('ins.sg')) n.replaceWith('+' + n.textContent + '+'); else if (n.matches('del.sg')) n.replaceWith('-' + n.textContent + '-'); }; mk(c); return [...c.children].map((p) => (p.dataset.sp ? 'SP ' : '') + (p.dataset.sj ? 'SJ ' : '') + p.textContent).join(' | ').replace(/\\u00a0/g, ' '); })()`);
      const key = async (k, n = 1) => { const c = { Backspace: 8, Delete: 46, Enter: 13 }[k]; for (let i = 0; i < n; i++) await w.key(k, k, c); };
      const is = async (name, want) => { const g = await now(); ok(name, g === want, seen(g)); };
      const on = () => w.ev(`CC.WSuggest.toggle(true)`), all = (y) => w.ev(`CC.WSuggest.settle(CC.WSuggest.all().map((g) => g.id), ${y})`);
      await html('<p>One two three</p><p>Four five</p>'); await on(); await at('p', 4);
      await w.type('new '); await is('typed words are only proposed', 'One +new +two three | Four five');
      await all(false); await is('refusing takes them out again', 'One two three | Four five');
      await at('p', 7); await key('Backspace', 3); await is('Backspace strikes words out', 'One -two- three | Four five');
      await w.type('2'); ok('a word swapped for another is one change', (await w.ev(`CC.WSuggest.all().length`)) === 1, await now());
      ok('words to go are not counted', (await w.ev(`CC.W.x.stats().words`)) === 5, String(await w.ev(`CC.W.x.stats().words`)));
      ok('nor in the text that is given out', !/two/.test(await w.ev(`CC.WSuggest.text()`)));
      await all(true); await is('accepting carries it out', 'One 2 three | Four five');
      await w.ev(`CC.W.cmd('undo')`); ok('and Undo brings the suggestion back', /-two-/.test(await now()), await now());
      await html('<p>One two three</p><p>Four five</p>'); await on(); await at('p', 4, 7); await w.type('X');
      ok('typing over a selection strikes it and proposes the new words', /-two-/.test(await now()) && /\+X\+/.test(await now()), await now());
      await html('<p>One two</p><p>Four five</p>'); await on(); await at('p', 3); await key('Enter');
      await is('Enter proposes a new paragraph', 'One | SP  two | Four five'); await all(false); await is('refused, it is one paragraph again', 'One two | Four five');
      await at('p:last-child', 0); await key('Backspace'); await is('Backspace at the start proposes joining', 'One two | SJ Four five'); await all(true); await is('accepted, they are joined', 'One twoFour five');
      await html('<p>One two</p>'); await on(); await at('p', 7); await w.type('abc'); await key('Backspace', 2); await is('my own proposed letters simply go', 'One two+a+');
      await html('<p>cat and cat</p>'); await on(); await w.ev(`CC.W.find && CC.W.find()`); await wait(150);
      await w.ev(`(() => { const set = (c, v) => { const i = document.querySelector(c); i.value = v; i.dispatchEvent(new Event('input')); }; set('.w-find-q', 'cat'); set('.w-find-r', 'dog'); [...document.querySelectorAll('.w-find button')].find((b) => /all/i.test(b.textContent)).click(); })()`); await wait(300);
      const g = await now(); ok('Replace all proposes too', g.split('-cat-').length === 3 && g.split('+dog+').length === 3, g); await w.ev(`CC.W.findClose()`);
      await html('<p>One two</p><p>Four</p>'); await on(); await at('p', 7); await w.type(' new'); await at('p:last-child', 0); await key('Backspace'); await at('p', 0, 3); await key('Delete');
      const a = await now(), x = await w.ev(`(async () => { const b = CC.W.docx(), z = new Blob([b]); const d = await CC.W.readDocx(new File([z], 'a.docx')); const t = document.createElement('div'); t.innerHTML = d.html; return { ins: [...t.querySelectorAll('ins.sg')].map((n) => n.textContent.replace(/\\u00a0/g, ' ') + '/' + n.dataset.by), del: [...t.querySelectorAll('del.sg')].map((n) => n.textContent), sj: t.querySelectorAll('[data-sj]').length, sign: d.origin.sugs.length > 0 }; })()`);
      ok('a Word file carries the changes there and back', x.ins.join() === ' new/Owner' && x.del.join() === 'One' && x.sj === 1 && x.sign, a + ' ' + seen(x));
      await w.ev(`CC.WSuggest.show()`); await wait(300);
      ok('the list shows each change with its two buttons', (await w.ev(`[...document.querySelectorAll('.sg-row')].every((r) => r.querySelectorAll('button').length === 2) && document.querySelectorAll('.sg-row').length`)) === 3, String(await w.ev(`document.querySelectorAll('.sg-row').length`)));
      await w.shot('suggest'); await w.ev(`document.querySelector('.sg-row button').click()`); await wait(200);
      ok('one is settled on its own', (await w.ev(`CC.WSuggest.all().length`)) === 2);
      await w.ev(`CC.WSuggest.toggle(false)`); await html('<p>One two</p>'); await at('p', 7); await w.type('!'); await is('with the mode off, typing is typing', 'One two!');
      await html('<p>One two</p>'); await on(); await at('p', 7);
      await w.ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', ' pasted'); d.setData('text/html', '<b style="color:red"> pasted</b>'); document.querySelector('.wbody').dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', dataTransfer: d, bubbles: true, cancelable: true })); })()`);
      await wait(100); await is('pasted words are proposed too', 'One two+ pasted+');
      await w.ev(`CC.W.cmd('undo')`); await is('Undo takes the proposal back', 'One two'); await w.ev(`CC.W.cmd('redo')`); await is('Redo proposes it again', 'One two+ pasted+');
      const problems = (n) => w.until((k) => { const b = [...document.querySelectorAll('.wside .seg button, .seg button')].find((x) => /^Check/.test(x.textContent)); return b && (+(b.textContent.match(/\((\d+)\)/) || [0, 0])[1]) === k; }, n, 8000);
      await html('<p>I saw teh cat.</p>'); ok('the checker finds a slip', await problems(1));
      await on(); await at('p', 6, 9); await key('Delete'); ok('… and leaves it alone once it is struck out', await problems(0), await now());
      const paste = async (sg) => { await html('<p>One two</p>'); if (sg) await on(); await at('p', 7); await w.ev(`(async () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => ' <b>plain</b>' } }); await CC.W.pastePlain(); })()`); await wait(100); };
      await paste(false); await is('paste without formatting puts in only the words', 'One two <b>plain</b>'); ok('… with no formatting', (await w.ev(`document.querySelectorAll('.wbody b, .wbody span[style]').length`)) === 0);
      await paste(true); await is('… and proposes them in Suggest mode', 'One two+ <b>plain</b>+'); await w.ev(`CC.WSuggest.toggle(false)`);
      ok('no errors on that page', !(w.errors || []).length, seen(w.errors));
    }
    for (const [w, p] of [['the owner', host], ['Ana', ana], ['Ben', ben]]) ok(`no errors on ${w}’s page`, !p.errors.length, p.errors.slice(0, 4));
  } finally {
    if (chrome) { const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await Promise.race([gone, wait(4000)]); }
    if (srv) srv.kill();
    if (web) { web.closeAllConnections(); web.close(); }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
};
windows().catch((e) => { bad++; console.log('FAIL threw: ' + (e.stack || e).split('\n').slice(0, 4).join(' | ')); }).then(() => { console.log(`\ncomments and margins: ${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0); });
