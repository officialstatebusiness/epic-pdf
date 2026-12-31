'use strict';
// node tests/web/drop.js   A file dropped on a page lands on that page, where it was dropped.
require('./lib.js')('dropping a picture on a page', async ({ page, check }) => {
  const p = await page({ design: false });
  await p.evaluate(() => { CC.Start.close(); const d = CC.newDoc(800, 600); d.pages.push(CC.newPage(800, 600)); CC.UI.openDoc(d, null); });
  await p.waitForTimeout(1000);
  const where = await p.evaluate(async () => {
    const E = CC.E, [p1, p2] = E.doc.pages;
    E.page = p1.id; E.view.fit = false; E.view.z = 0.4; E.view.ox = 300; E.view.oy = 20; E.req();
    const pos = E.pos(), [sx, sy] = E.toScreen(pos[p2.id].x + 400, pos[p2.id].y + 300);   // the middle of page 2
    const c = document.createElement('canvas'); c.width = c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'dot.png', { type: 'image/png' }));
    const cr = document.getElementById('canvas').getBoundingClientRect();
    document.getElementById('stage').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: cr.left + sx, clientY: cr.top + sy, dataTransfer: dt }));
    await new Promise((r) => setTimeout(r, 800));
    return E.doc.pages.map((pg, i) => pg.items.map((n) => ({ page: i + 1, cx: n.x + n.w / 2, cy: n.y + n.h / 2 }))).flat();
  });
  const it = where[0] || {};
  check('the picture lands on page 2, where it was dropped', where.length === 1 && it.page === 2, where);
  check('…near the middle of that page', Math.abs(it.cx - 400) < 40 && Math.abs(it.cy - 300) < 40, it);
  check('page 2 becomes the active page', await p.evaluate(() => CC.E.page === CC.E.doc.pages[1].id));
  check('no page errors', !p.errors.length, p.errors);
  await p.close();
});
