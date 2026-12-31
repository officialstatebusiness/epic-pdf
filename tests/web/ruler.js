'use strict';
// node tests/web/ruler.js   The Write ruler's marker tips follow the chosen language.
require('./lib.js')('Write ruler tips', async ({ page, check }) => {
  const p = await page();
  const tips = async (lang) => {
    await p.evaluate((lang) => { CC.T.set(lang, false); if (CC.UI.mode !== 'write') CC.UI.setMode('write'); }, lang);
    await p.waitForTimeout(600);
    return p.evaluate(() => [...document.querySelectorAll('.w-ruler .w-rm')].map((m) => m.title));
  };
  const es = await tips('es');
  check('the ruler is there with its three markers', es.length === 3, es);
  check('in Spanish the tips are Spanish', es[0] && es[0].startsWith('Primera línea') && es[2].startsWith('Lado derecho'), es);
  const en = await tips('en');
  check('back in English they are English again', en[0] && en[0].startsWith('First line') && en[1].startsWith('Left side'), en);
  check('no page errors', !p.errors.length, p.errors);
});
