'use strict';
// After a full-screen slideshow, dialogs, messages and the busy sign still show (they were lost with the slideshow's box).
require('./lib.js')('Slideshow: dialogs and messages still work after it', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => { CC.Start.close(); CC.E.add(CC.make.shape({ x: 50, y: 50 })); });
  const holders = () => p.evaluate(() => ['toasts', 'modal-root', 'busy'].map((id) => { const e = document.getElementById(id); return !!e && e.isConnected; }));
  const works = async () => p.evaluate(async () => {
    const asked = CC.UI.modal('Hello', CC.el('p', {}, 'A test dialog'), [['OK', 'ok']]);
    await new Promise((r) => setTimeout(r, 100));
    const dlg = document.querySelector('.modal-back');
    const shown = !!dlg && dlg.isConnected && dlg.getBoundingClientRect().width > 0;
    if (dlg) [...dlg.querySelectorAll('button')].find((b) => b.textContent === 'OK').click();
    const said = await asked;
    CC.toast('A message'); await new Promise((r) => setTimeout(r, 50));
    const t = document.getElementById('toasts');
    return { shown, said, toast: !!t && t.isConnected && /A message/.test(t.textContent) };
  });
  const run = async (how, end) => {
    await p.evaluate(() => CC.Present.start());
    await p.waitForTimeout(700);
    const full = await p.evaluate(() => !!document.fullscreenElement && document.fullscreenElement.contains(document.getElementById('modal-root')));
    check(how + ': full screen, with dialogs and messages inside it', full);
    await end();
    await p.waitForTimeout(700);
    check(how + ': the slideshow is gone and full screen ended', await p.evaluate(() => !document.querySelector('.present-shell') && !document.fullscreenElement));
    check(how + ': the dialog, message and busy holders are back in the page', (await holders()).every(Boolean), await holders());
    const w = await works();
    check(how + ': a dialog opens and answers, a message shows', w.shown && w.said === 'ok' && w.toast, w);
  };
  await run('Escape', () => p.keyboard.press('Escape'));
  await run('stopped', () => p.evaluate(() => CC.Present.stop()));
  // every page hidden: the slideshow says so and leaves at once
  await p.evaluate(() => { CC.E.doc.pages.forEach((pg) => { pg.skip = true; }); CC.Present.start(); });
  await p.waitForTimeout(800);
  check('with nothing to show: holders still in the page', (await holders()).every(Boolean), await holders());
  check('and its message shows', await p.evaluate(() => /Every page is hidden/.test(document.getElementById('toasts').textContent)));
  check('no page errors', p.errors.length === 0, p.errors);
});
