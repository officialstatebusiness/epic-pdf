'use strict';
// Making a slideshow video: Cancel closes the box at once, also when the recorder never says it has stopped
// (a window out of sight draws nothing), and the box never stays behind when something fails on the way.
require('./lib.js')('Slideshow video: Cancel and failures close the box', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => { CC.Start.close(); CC.E.add(CC.make.shape({ x: 50, y: 50 })); });
  // starts a recording; resolves with what record() gave back, the time from Cancel to the box going, and whether
  // a failure message showed
  const run = (how) => p.evaluate(async (how) => {
    const slp = (ms) => new Promise((r) => setTimeout(r, ms));
    const real = { stop: MediaRecorder.prototype.stop, Show: CC.Show };
    if (how === 'silent') MediaRecorder.prototype.stop = function () { /* never says it stopped */ };
    if (how === 'fails') CC.Show = function () { throw new Error('test failure'); };
    let result = 'pending', err = null;
    const pr = CC.Present.record(CC.E.doc.pages).then((r) => { result = r; }, (e) => { err = e.message; });
    let t = performance.now();
    while (!document.querySelector('.rec') && result === 'pending' && !err && performance.now() - t < 5000) await slp(10);
    let closedIn = null;
    if (how !== 'fails') {
      await slp(600);
      const c = [...document.querySelectorAll('.rec button')].find((b) => b.textContent === 'Cancel');
      t = performance.now(); c.click();
      while (document.querySelector('.rec') && performance.now() - t < 8000) await slp(5);
      closedIn = Math.round(performance.now() - t);
    }
    const t2 = performance.now();
    while (result === 'pending' && !err && performance.now() - t2 < 8000) await slp(20);
    await pr;
    MediaRecorder.prototype.stop = real.stop; CC.Show = real.Show;
    return { closedIn, boxLeft: !!document.querySelector('.rec'), result, err, finishedIn: Math.round(performance.now() - t2) };
  }, how);
  const a = await run('plain');
  check('Cancel: the box closes at once', a.closedIn !== null && a.closedIn < 150, a);
  check('Cancel: nothing is saved', a.result === null, a);
  const b = await run('silent');
  check('recorder that never says it stopped: Cancel still closes the box at once', b.closedIn !== null && b.closedIn < 150 && !b.boxLeft, b);
  check('and the recording gives up within a second', b.result === null && b.finishedIn < 1000, b);
  const c = await run('fails');
  check('a failure on the way: the error reaches the caller', c.err === 'test failure', c);
  check('and the box does not stay on screen', !c.boxLeft, c);
  check('afterwards the app still answers a dialog', await p.evaluate(async () => {
    const asked = CC.UI.modal('Hello', CC.el('p', {}, 'A test dialog'), [['OK', 'ok']]);
    await new Promise((r) => setTimeout(r, 100));
    [...document.querySelectorAll('.modal-back button')].find((x) => x.textContent === 'OK').click();
    return (await asked) === 'ok';
  }));
  check('no page errors', p.errors.length === 0, p.errors);
});
