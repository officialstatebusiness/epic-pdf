'use strict';
// node tests/web/ranges.js   Page ranges (header & footer, export) and the words filled into headers.
require('./lib.js')('page ranges and header words', async ({ page, check }) => {
  const p = await page({ design: false });
  await p.evaluate(() => { CC.Start.close(); const d = CC.newDoc(800, 600); for (let i = 0; i < 5; i++) d.pages.push(CC.newPage(800, 600)); CC.UI.openDoc(d, null); });
  await p.waitForTimeout(800);
  const r = await p.evaluate(() => {
    const R = (s) => (CC.pageRange ? CC.pageRange(s, 6).join(' ') : 'none');
    const t0 = performance.now(), big = CC.pageRange ? CC.pageRange('1-999999999', 6).length : -1;
    return { one: R('3'), mix: R('2-4, 6'), open: R('4-'), head: R('-2'), back: R('5-3'), junk: R('x, 0, 9'), big, ms: performance.now() - t0 };
  });
  check('"3" is page 3', r.one === '2', r);
  check('"2-4, 6" is pages 2, 3, 4 and 6', r.mix === '1 2 3 5', r);
  check('"4-" runs to the last page', r.open === '3 4 5', r);
  check('"-2" starts at page 1', r.head === '0 1', r);
  check('"5-3" is read as 3-5', r.back === '2 3 4', r);
  check('words and pages that are not there give nothing', r.junk === '', r);
  check('"1-999999999" is cut to the last page, quickly', r.big === 6 && r.ms < 200, r);

  const stamped = async (hf) => {
    await p.evaluate((hf) => { const d = CC.E.doc; d.hf = hf; d.meta.title = 'Q$1 $& report'; CC.Docs.headerFooter(); }, hf);
    await p.waitForTimeout(300);
    await p.click('.modal button:has-text("Apply")'); await p.waitForTimeout(300);
    return p.evaluate(() => CC.E.doc.pages.map((pg) => pg.items.filter((n) => n.stamp === 'hf').map((n) => n.text).join('|')));
  };
  let s = await stamped({ which: 'range', range: '3', fc: '{title}', fr: '' });
  check('a header on "3" goes on page 3 only', s.map((x) => !!x).join() === 'false,false,true,false,false,false', s);
  check('a title with $1 and $& in it goes in as written', s[2] === 'Q$1 $& report', s[2]);
  s = await stamped({ which: 'range', range: '5-', fc: '', fr: '{page}/{pages}' });
  check('"5-" puts page numbers on pages 5 and 6', s.join() === ',,,,5/6,6/6', s);
  s = await stamped({ which: 'range', range: 'nonsense', fc: '', fr: '{page}' });
  check('a range with no pages in it changes nothing', s.join() === ',,,,5/6,6/6', s);
  check('no page errors', !p.errors.length, p.errors);
  await p.close();
});
