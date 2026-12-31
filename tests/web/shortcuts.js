'use strict';
// node tests/web/shortcuts.js   The keyboard shortcuts window lets go of the keyboard when it closes.
require('./lib.js')('keyboard shortcuts window', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => CC.Cmd.editShortcuts()); await p.waitForTimeout(300);
  await p.click('.keys .keybtn');                       // waiting for keys…
  await p.click('.modal-actions .accent');              // …then Done without pressing any
  await p.waitForTimeout(200);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  const before = await p.evaluate(() => JSON.stringify(CC.Cmd.custom));
  await p.keyboard.press('h'); await p.waitForTimeout(200);
  const after = await p.evaluate(() => JSON.stringify(CC.Cmd.custom));
  check('a key pressed after Done is not taken as a new shortcut', before === after, { before, after });
  check('the key does its usual job (h: the hand tool)', (await p.evaluate(() => CC.E.tool)) === 'hand', await p.evaluate(() => CC.E.tool));
  // clicking two shortcut buttons one after the other: only the second one listens
  await p.evaluate(() => CC.Cmd.editShortcuts()); await p.waitForTimeout(300);
  const btns = await p.$$('.keys .keybtn');
  await btns[0].click(); await btns[1].click();
  await p.keyboard.press('Control+Alt+Shift+F9'); await p.waitForTimeout(200);
  const set = await p.evaluate(() => Object.entries(CC.Cmd.custom).filter(([, v]) => v).length);
  check('two clicks, one key press: one shortcut set', set === 1, await p.evaluate(() => CC.Cmd.custom));
  await p.click('.modal-actions .accent');
  check('no page errors', !p.errors.length, p.errors);
  await p.close();
});
