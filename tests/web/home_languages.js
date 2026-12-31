'use strict';
// Home's ask box in every language: its words show translated, the example words it gives find something, the
// names of things are found in that language (and the English ones still are), and files keep their own names.
require('./lib.js')('Home: the ask box answers in every language', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => {
    CC.Start.close();
    CC.Host.kind = 'mac';
    CC.Host.call = async (c) => (c === 'systemDark' ? false : c === 'listDesigns' ? [{ name: 'Invoice', path: '/Users/test/Documents/EPIC PDF/Invoice', t: 0, size: 10 }] : null);
  });
  // opens Home in a language; answers what the box shows for each query
  const ask = (lang, queries) => p.evaluate(async ({ lang, queries }) => {
    const slp = (ms) => new Promise((r) => setTimeout(r, ms));
    CC.Start.close(); CC.T.set(lang, false); CC.Start.show(true); await slp(250);
    const box = document.querySelector('.home-ask input');
    const res = { placeholder: box.placeholder, label: box.getAttribute('aria-label'), chips: [...document.querySelectorAll('.home-chip')].map((b) => b.textContent), q: {} };
    for (const q of [...queries, ...res.chips]) {
      box.value = q; box.dispatchEvent(new Event('input'));
      res.q[q] = [...document.querySelectorAll('.home-hit')].map((h) => h.querySelector('b').textContent + ' / ' + h.querySelector('small').textContent);
    }
    CC.Start.close();
    return res;
  }, { lang, queries });
  const quoted = (s) => [...s.matchAll(/["“„«「]\s*([^"“”„«»「」]+?)\s*["”“»」]/g)].map((m) => m[1]);
  for (const lang of ['es', 'fr', 'de', 'pt', 'it', 'zh', 'ja', 'ko']) {
    const first = await ask(lang, []);
    const words = quoted(first.placeholder);
    const r = await ask(lang, [...words, 'budget', 'letter']);
    check(lang + ': the box\'s words are in the language', r.placeholder !== 'What do you want to do?  Try "letter", "budget", "poster" or a file name' && r.label !== 'What do you want to do?', r.placeholder);
    check(lang + ': the box gives three example words', words.length === 3, words);
    check(lang + ': each example word finds something', words.every((w) => r.q[w] && r.q[w].length), words.map((w) => w + ': ' + (r.q[w] || []).length));
    check(lang + ': each word to try finds something', r.chips.length >= 3 && r.chips.every((w) => r.q[w].length), r.chips);
    check(lang + ': English words still work', r.q.budget.length && r.q.letter.length);
  }
  const es = await ask('es', ['factura', 'presupuesto', 'horario']);
  check('es: "factura" finds the invoice starter, in Spanish', es.q.factura.includes('Factura / Plantilla de hoja de cálculo'), es.q.factura);
  check('es: the file called "Invoice" keeps its name', es.q.factura.length === 1 && (await ask('es', ['invoice'])).q.invoice.some((h) => h.startsWith('Invoice / Tu archivo')), (await ask('es', ['invoice'])).q.invoice);
  check('es: "horario" finds the timetable', es.q.horario.some((h) => h.startsWith('Horario /')), es.q.horario);
  const ja = await ask('ja', ['予算', '請求書', 'ブログ']);
  check('ja: Japanese words find the starters', ja.q['予算'].some((h) => h.startsWith('予算 /')) && ja.q['請求書'].some((h) => h.startsWith('請求書 /')) && ja.q['ブログ'].some((h) => h.startsWith('ブログ記事 /')), ja.q);
  const zh = await ask('zh', ['预算', '简历']);
  check('zh: Chinese words find the starters', zh.q['预算'].length && zh.q['简历'].some((h) => h.startsWith('简历 /')), zh.q);
  const ko = await ask('ko', ['이력서']);
  check('ko: Korean words find the starters', ko.q['이력서'].some((h) => h.startsWith('이력서 /')), ko.q);
  const en = await ask('en', ['letter', 'budget', 'invoice']);
  check('en: unchanged: English placeholder and labels', en.placeholder.startsWith('What do you want to do?  Try "letter"') && en.q.letter[0] === 'Letter / Document starter', en);
  check('en: the starter and the file both found by "invoice"', en.q.invoice.includes('Invoice / Spreadsheet starter') && en.q.invoice.some((h) => h.startsWith('Invoice / Your file')), en.q.invoice);
  check('no page errors', p.errors.length === 0, p.errors);
});
