'use strict';
// node tests/web/home.js   Home's ask box answers in the language the app is set to, not only in English.
require('./lib.js')('Home: the ask box in every language', async ({ page, check }) => {
  const p = await page();
  const ask = (lang, q) => p.evaluate(async ([lang, q]) => {
    CC.T.set(lang, false); CC.Start.close(); CC.Start.show(true);
    await new Promise((r) => setTimeout(r, 300));
    const box = document.querySelector('.home-ask input');
    box.value = q; box.dispatchEvent(new Event('input'));
    const all = [...document.querySelectorAll('.home-hit b')].map((b) => b.textContent);
    return { first: all[0] || null, all, placeholder: box.placeholder, tries: [...document.querySelectorAll('.home-chip')].map((b) => b.textContent) };
  }, [lang, q]);
  const cases = [
    ['en', 'spreadsheet', 'Spreadsheet'], ['en', 'i want to make a poster', 'Design'],
    ['es', 'hoja de cálculo', 'Hoja de cálculo'], ['es', 'quiero hacer un póster', 'Diseño'], ['es', 'firmar un pdf', 'PDF'],
    ['fr', 'je veux faire une affiche', 'Design'], ['fr', 'tableur', 'Tableur'],
    ['de', 'ich möchte einen Brief schreiben', 'Dokument'], ['pt', 'planilha', 'Planilha'], ['it', 'foto', 'Foto'],
    ['zh', '表格', '电子表格'], ['ja', '写真', '写真'], ['ko', '슬라이드', '슬라이드'],
    ['es', 'spreadsheet', 'Hoja de cálculo'],   // English still works in every language
  ];
  for (const [lang, q, want] of cases) {
    const r = await ask(lang, q);
    // the tool itself first, or (for "poster") among the answers, after the poster starters
    check(`${lang}: "${q}" → ${want}`, /poster|póster/.test(q) ? r.all.includes(want) : r.first === want, r.all);
  }
  const es = await ask('es', '');
  check('the box\'s hint is in the chosen language', /Qué quieres hacer/.test(es.placeholder), es.placeholder);
  check('…and so are the "Try" words', es.tries.includes('carta') && es.tries.includes('presupuesto') && !es.tries.includes('letter'), es.tries);
  const zh = await ask('zh', '');
  check('Chinese "Try" words find something', zh.tries.length >= 5, zh.tries);
  await p.evaluate(() => CC.T.set('en', false));
  check('no page errors', !p.errors.length, p.errors);
});
