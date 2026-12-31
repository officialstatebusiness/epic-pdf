'use strict';
// node tests/web/search.js   Search marks, Ask marks and Find & replace with & < > and $ in the text.
require('./lib.js')('search, ask and replace with special characters', async ({ page, check }) => {
  const p = await page();
  await p.evaluate(() => {
    const t = CC.make.text({ text: 'Tom & Jerry <b> pay $5 for apples', x: 50, y: 50, w: 600, size: 24 });
    CC.R.fitText(t); CC.E.activePage().items.push(t); CC.E.commit();
    CC.UI.showPanel('search');
  });
  const marks = async (q) => {
    await p.evaluate((q) => CC.Tools.search(q), q); await p.waitForTimeout(200);
    return p.evaluate(() => [...document.querySelectorAll('.hits .hit span')].map((s) => ({ text: s.textContent, marked: [...s.querySelectorAll('mark')].map((m) => m.textContent) })));
  };
  let r = await marks('amp');
  check('searching "amp" finds nothing and shows no broken "&amp;"', r.length === 0, r);
  r = await marks('&');
  check('searching "&" marks the & and the line reads as typed', r.length === 1 && r[0].marked.join() === '&' && r[0].text.includes('Tom & Jerry <b>'), r);
  r = await marks('<b>');
  check('searching "<b>" marks it', r.length === 1 && r[0].marked.join() === '<b>', r);
  r = await marks('jerry');
  check('an ordinary word is still marked', r.length === 1 && r[0].marked.join() === 'Jerry', r);

  const html = await p.evaluate(() => CC.Tools.markUp ? CC.Tools.markUp('a < b & "c"', /b|c/g) : 'no markUp');
  check('markUp escapes everything around the marks', html === 'a &lt; <mark>b</mark> &amp; &quot;<mark>c</mark>&quot;', html);

  // Find & replace: what is typed in "Replace with" goes in as typed
  const res = p.evaluate(() => CC.UI.findReplace());
  await p.waitForTimeout(300);
  await p.fill('input[placeholder="Find"]', 'apples'); await p.fill('input[placeholder="Replace with"]', '$& and $$ pears');
  await p.click('button:has-text("Replace all")'); await res; await p.waitForTimeout(200);
  const text = await p.evaluate(() => CC.E.activePage().items[0].text);
  check('replace with "$& and $$ pears" puts in exactly that', text === 'Tom & Jerry <b> pay $5 for $& and $$ pears', text);
  check('no page errors', !p.errors.length, p.errors);
  await p.close();
});
