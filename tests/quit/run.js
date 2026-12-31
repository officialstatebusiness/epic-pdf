// Quitting the Mac app never cuts off a save (PR #26): while the page works on "may I quit?" it says it is alive
// every 2 s (CC.Host.whileBusy), and stops saying so the moment it is done. Run: node EpicPDF/tests/quit/run.js
'use strict';
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../web/js/host.js'), 'utf8');

function load(kind) {
  const sent = [], timers = new Map(); let id = 0;
  const handler = { postMessage: (m) => { sent.push(m.cmd); return Promise.resolve({ data: null }); } };
  const window = kind === 'mac' ? { webkit: { messageHandlers: { epic: handler } } } : {};
  const box = { window, CC: {}, Promise, Error, Map,
    setInterval: (f, ms) => { timers.set(++id, { f, ms }); return id; }, clearInterval: (i) => timers.delete(i) };
  vm.runInNewContext(src, box);
  return { Host: box.CC.Host, sent, timers, tick: () => [...timers.values()].forEach((t) => t.f()) };
}
const later = () => new Promise((r) => setImmediate(r));

(async () => {
  // Mac: alive every 2 s while the save runs, nothing once it is done; the answer passes through
  let m = load('mac'), finish;
  const answer = m.Host.whileBusy(() => new Promise((r) => { finish = r; }));
  await later();
  assert.strictEqual(m.timers.size, 1); assert.strictEqual([...m.timers.values()][0].ms, 2000);
  m.tick(); m.tick(); m.tick();                       // a save that takes over 6 s
  assert.deepStrictEqual(m.sent, ['alive', 'alive', 'alive']);
  finish({ state: 'ok' });
  assert.deepStrictEqual(await answer, { state: 'ok' });
  assert.strictEqual(m.timers.size, 0, 'stops once the answer is given');

  // a failed save still stops the signs of life (so a stuck page is not kept alive by a dead timer)
  m = load('mac');
  await assert.rejects(m.Host.whileBusy(async () => { throw new Error('disk full'); }), /disk full/);
  assert.strictEqual(m.timers.size, 0);

  // a page that never gets to run (stuck in a loop) sends nothing: the timer only fires from the page's own turn
  // (here: no tick), so the Mac app hears silence and may give up on it
  m = load('mac'); m.Host.whileBusy(() => new Promise(() => {})); await later();
  assert.deepStrictEqual(m.sent, []);

  // Windows and the browser: no messages at all; the work still runs and answers
  for (const kind of ['win', null]) {
    const w = load(kind);
    assert.strictEqual(await w.Host.whileBusy(async () => 7), 7);
    assert.strictEqual(w.timers.size, 0); assert.deepStrictEqual(w.sent, []);
  }

  // ui.js answers "may I quit?" through it
  const ui = fs.readFileSync(path.join(__dirname, '../../web/js/ui.js'), 'utf8');
  assert.ok(/window\.EpicBeforeQuit = \(\) => CC\.Host\.whileBusy\(/.test(ui), 'EpicBeforeQuit says it is alive while it saves');
  console.log('quit checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
