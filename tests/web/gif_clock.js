'use strict';
// node tests/web/gif_clock.js   A design with an animated picture stops redrawing while another screen covers it.
require('./lib.js')('Animated pictures: no redrawing behind other screens', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => {
    window.__draws = 0; const f = CC.Perf.frame; CC.Perf.frame = (ms) => { window.__draws++; return f(ms); };
    CC.E.doc.assets.moving = { animated: true }; CC.E.req();   // what an animated GIF's asset says about itself
  });
  const draws = async (ms = 2000) => { await p.waitForTimeout(400); await p.evaluate(() => { window.__draws = 0; }); await p.waitForTimeout(ms); return p.evaluate(() => window.__draws); };
  check('the design keeps redrawing for its animated picture', (await draws()) >= 15);
  for (const [name, open, close] of [['Spreadsheet', 'CC.Sheet.open()', 'CC.Sheet.close()'], ['Photo', 'CC.Studio.open()', 'CC.Studio.close(true)'], ['Video', 'CC.Cut.open()', 'CC.Cut.close()']]) {
    await p.evaluate(`setTimeout(() => ${open}, 0); 1`); await p.waitForTimeout(1500);
    const under = await draws();
    check(`${name} open: the hidden design is not redrawn`, under <= 1, under);
    await p.evaluate(`setTimeout(() => ${close}, 0); 1`); await p.waitForTimeout(800);
    const back = await draws();
    check(`${name} closed: the animation plays again`, back >= 15, back);
  }
  check('no page errors', !p.errors.length, p.errors.slice(0, 3));
});
