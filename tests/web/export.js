'use strict';
// node tests/web/export.js   Pictures on the way out: a picture that cannot be read, and Convert to Word sizes.
require('./lib.js')('pictures in exports', async ({ page, check }) => {
  const p = await page();
  // every export waits for R.preload: a picture that failed once must not make the next one wait for ever
  const r = await p.evaluate(async () => {
    const doc = CC.newDoc(400, 400); doc.assets.bad = { name: 'x', src: 'data:image/png;base64,AAAA', w: 10, h: 10 };
    const race = (pr) => Promise.race([pr.then(() => 'done'), new Promise((res) => setTimeout(() => res('waiting'), 3000))]);
    return [await race(CC.R.preload(doc)), await race(CC.R.preload(doc))];
  });
  check('a broken picture: the first export goes on', r[0] === 'done', r);
  check('a broken picture: the second export goes on too', r[1] === 'done', r);
  // Convert to Word keeps each picture's own shape (it was squashed to 300 × 200)
  const sizes = await p.evaluate(() => {
    const doc = CC.E.doc, pg = CC.E.activePage(), out = [];
    for (const [w, h] of [[100, 400], [3000, 1000]]) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').fillRect(0, 0, w, h);
      const id = 'pic' + w; doc.assets[id] = { name: 'p', src: c.toDataURL('image/png'), w, h };
      pg.items.push(CC.make.image({ asset: id, x: 10, y: 10, w: 50, h: 50 }));
    }
    const html = CC.Tools.toHtml([pg]);
    const s = new TextDecoder('latin1').decode(CC.W.docxFromHtml(html, 'x'));
    for (const m of s.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g)) out.push([Math.round(m[1] / 9525), Math.round(m[2] / 9525)]);
    return out;
  });
  check('Convert to Word: a tall picture stays tall', sizes.some(([w, h]) => w === 100 && h === 400), sizes);
  check('Convert to Word: a wide picture keeps its shape when it is made to fit', sizes.some(([w, h]) => Math.abs(w / h - 3) < 0.05), sizes);
  check('no page errors', !p.errors.length, p.errors);
  await p.close();
});
