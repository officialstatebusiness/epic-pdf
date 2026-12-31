'use strict';
// While a slideshow's pictures and videos load, Escape (or leaving full screen) gives up at once.
require('./lib.js')('Slideshow: Escape while it is still loading', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => { CC.Start.close(); CC.E.add(CC.make.shape({ x: 50, y: 50 })); });
  // loading that takes as long as the test says
  const slow = () => p.evaluate(() => { const real = CC.Media.preload; window.__done = null; CC.Media.preload = (d) => new Promise((r) => { window.__done = () => { CC.Media.preload = real; r(); }; }); });
  const st = () => p.evaluate(() => ({ shell: !!document.querySelector('.present-shell'), show: !!document.querySelector('.present'), full: !!document.fullscreenElement, active: CC.Present.active() }));
  await slow();
  await p.evaluate(() => { CC.Present.start(); });
  await p.waitForTimeout(300);
  let s = await st();
  check('while loading: an empty full-screen box', s.shell && !s.show && s.full, s);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  s = await st();
  check('Escape takes the box away and ends full screen at once', !s.shell && !s.full, s);
  await p.evaluate(() => window.__done()); await p.waitForTimeout(400);
  s = await st();
  check('and the show does not start once loading ends', !s.shell && !s.show && !s.active, s);
  // leaving full screen while loading (the system's own Escape, or the green button) gives up too
  await slow();
  await p.evaluate(() => { CC.Present.start(); });
  await p.waitForTimeout(600);
  await p.evaluate(() => document.exitFullscreen());
  await p.waitForTimeout(400);
  s = await st();
  check('leaving full screen while loading takes the box away', !s.shell && !s.full, s);
  await p.evaluate(() => window.__done()); await p.waitForTimeout(400);
  s = await st();
  check('and nothing starts afterwards', !s.show && !s.active, s);
  // a normal start still works, and so does Escape during the show
  await p.evaluate(() => { CC.Present.start(); });
  await p.waitForTimeout(800);
  s = await st();
  check('a normal start shows the slides full screen', s.show && s.full && s.active, s);
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  s = await st();
  check('Escape during the show ends it', !s.shell && !s.show && !s.full, s);
  await p.evaluate(() => { CC.Present.start({ windowed: true }); });
  await p.waitForTimeout(900);
  s = await st();
  check('a windowed show is not given up for not being full screen', s.show && !s.full, s);
  await p.evaluate(() => CC.Present.stop()); await p.waitForTimeout(300);
  check('no page errors', p.errors.length === 0, p.errors);
});
