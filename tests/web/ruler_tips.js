'use strict';
// The Write ruler's three tips follow the language, also when it is changed with Write open.
require('./lib.js')('Write ruler: its tips follow the language', async ({ page, check }) => {
  const p = await page();
  const tips = (lang) => p.evaluate(async (lang) => {
    if (lang) { CC.T.set(lang, false); await new Promise((r) => setTimeout(r, 100)); }
    return [...document.querySelectorAll('.w-ruler .w-rm')].map((e) => e.title);
  }, lang);
  await p.evaluate(async () => { CC.Start.close(); CC.UI.setMode('write'); await new Promise((r) => setTimeout(r, 400)); });
  const en = await tips();
  check('the ruler is there with three handles', en.length === 3, en);
  check('English tips', /^First line: drag/.test(en[0]) && /^Left side/.test(en[1]) && /^Right side/.test(en[2]), en);
  const es = await tips('es');
  check('Spanish, switched with Write open', /^Primera línea/.test(es[0]) && /^Lado izquierdo/.test(es[1]) && /^Lado derecho/.test(es[2]), es);
  const ja = await tips('ja');
  check('then Japanese', /^1 ?行目/.test(ja[0]) && /^左側/.test(ja[1]) && /^右側/.test(ja[2]), ja);
  const back = await tips('en');
  check('back to English: the English tips return', back.join('|') === en.join('|'), back);
  check('no page errors', p.errors.length === 0, p.errors);
});
