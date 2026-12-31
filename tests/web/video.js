'use strict';
// node tests/web/video.js   Making a slideshow video: Cancel, and a recorder that stops by itself or never says it stopped.
require('./lib.js')('slideshow video: cancel and stop', async ({ page, check }) => {
  const p = await page({ design: false });
  await p.evaluate(() => {
    CC.Start.close(); const d = CC.newDoc(800, 600); d.pages.push(CC.newPage(800, 600)); CC.UI.openDoc(d, null);
    // keep a hand on each recorder the app makes
    const R = window.MediaRecorder; window.__recs = [];
    window.MediaRecorder = function (...a) { const r = new R(...a); __recs.push(r); return r; };
    window.MediaRecorder.isTypeSupported = R.isTypeSupported.bind(R); window.MediaRecorder.prototype = R.prototype;
  });
  await p.waitForTimeout(800);
  const run = () => p.evaluate(() => { window.__done = null; CC.Present.record(CC.E.doc.pages).then((x) => (window.__done = 'saved:' + x), (e) => (window.__done = 'error:' + e.message)); });
  const state = () => p.evaluate(() => ({ box: !!document.querySelector('.modal-back.rec'), done: window.__done }));
  const waitDone = async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await state(); if (s.done) return s; await p.waitForTimeout(100); } return state(); };

  await run(); await p.waitForTimeout(1200);
  await p.click('.modal-back.rec button:has-text("Cancel")');
  let s = await p.evaluate(() => !!document.querySelector('.modal-back.rec'));
  check('Cancel takes the box away at once', !s);
  s = await waitDone(2000);
  check('…and the recording ends with nothing saved', s.done === 'saved:null', s);

  // a recorder that never says it stopped (its stop does nothing)
  await p.evaluate(() => { window.__stop = MediaRecorder.prototype.stop; MediaRecorder.prototype.stop = function () {}; });
  await run(); await p.waitForTimeout(1000);
  await p.click('.modal-back.rec button:has-text("Cancel")');
  s = await waitDone(3000);
  check('a recorder that never says it stopped does not hold the box or the export', !s.box && s.done === 'saved:null', s);
  await p.evaluate(() => { MediaRecorder.prototype.stop = window.__stop; });

  // a recorder that stops by itself
  await run(); await p.waitForTimeout(1000);
  await p.evaluate(() => { const r = __recs[__recs.length - 1]; r.onerror(new Event('error')); });
  s = await waitDone(6000);
  check('a recorder that stops by itself ends with a message, and the box goes', !s.box && /^error:/.test(s.done || ''), s);
  check('no page errors', !p.errors.length, p.errors);
});
