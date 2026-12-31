'use strict';
// node tests/web/undo.js   Undo and redo in the design editor, and ⌥-click.
require('./lib.js')('undo, redo and ⌥-click in the design editor', async ({ page, check }) => {
  {
    // redo while typing in a text box keeps the typed words (they become a step of their own first)
    const p = await page();
    const id = await p.evaluate(() => {
      const E = CC.E, pg = E.activePage();
      const t = CC.make.text({ text: 'First', x: 100, y: 100, w: 300, size: 40 }); CC.R.fitText(t); pg.items.push(t); E.commit();
      const s = CC.make.shape({ shape: 'rect', x: 10, y: 10, w: 50, h: 50, fill: '#f00' }); pg.items.push(s); E.commit();
      E.undo(); E.startEdit(t.id); return t.id;
    });
    await p.keyboard.press('End'); await p.keyboard.type(' plus words');
    await p.click('#redo'); await p.waitForTimeout(300);
    const r = await p.evaluate((id) => { const f = CC.E.findNode(id); return { text: f && f.node.text, items: CC.E.activePage().items.length }; }, id);
    check('redo while typing keeps the typed words', r.text === 'First plus words', r);
    // the typing is a new step, so (as everywhere) there is nothing left to redo; undo takes the typing back off
    await p.evaluate(() => CC.E.undo());
    const u = await p.evaluate((id) => CC.E.findNode(id).node.text, id);
    check('undo after that takes the typing back off', u === 'First', { text: u });
    await p.close();
  }
  {
    // arrow keys then ⌘Z at once: undoes the nudge only
    const p = await page();
    const id = await p.evaluate(() => {
      const E = CC.E, s = CC.make.shape({ shape: 'rect', x: 100, y: 100, w: 50, h: 50, fill: '#f00' }); E.add(s);
      s.fill = '#00f'; E.commit(); E.select(s.id); document.activeElement.blur(); return s.id;
    });
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(600);
    const a = await p.evaluate((id) => { const n = CC.E.findNode(id).node; return { x: n.x, fill: n.fill }; }, id);
    check('undo right after a nudge undoes the nudge only', a.x === 100 && a.fill === '#00f', a);
    await p.evaluate(() => CC.E.redo());
    const b = await p.evaluate((id) => { const n = CC.E.findNode(id).node; return { x: n.x, fill: n.fill }; }, id);
    check('redo brings the nudge back', b.x === 102 && b.fill === '#00f', b);
    await p.close();
  }
  {
    // ⌥-click without a drag leaves no hidden copies
    const p = await page();
    const pt = await p.evaluate(() => {
      const E = CC.E, s = CC.make.shape({ shape: 'rect', x: 300, y: 200, w: 200, h: 150, fill: '#3366ff' }); E.add(s); E.clearSel();
      const pos = E.pos()[E.page], [sx, sy] = E.toScreen(pos.x + 400, pos.y + 275), r = document.getElementById('canvas').getBoundingClientRect();
      return [r.left + sx, r.top + sy];
    });
    for (let i = 0; i < 3; i++) { await p.keyboard.down('Alt'); await p.mouse.click(pt[0], pt[1]); await p.keyboard.up('Alt'); await p.waitForTimeout(100); }
    const n = await p.evaluate(() => CC.E.activePage().items.length);
    check('⌥-click three times leaves one shape', n === 1, { items: n });
    // ⌥-drag still copies
    await p.keyboard.down('Alt'); await p.mouse.move(pt[0], pt[1]); await p.mouse.down(); await p.mouse.move(pt[0] + 60, pt[1] + 40, { steps: 5 }); await p.mouse.up(); await p.keyboard.up('Alt');
    await p.waitForTimeout(200);
    const m = await p.evaluate(() => CC.E.activePage().items.length);
    check('⌥-drag still makes a copy', m === 2, { items: m });
    check('no page errors', !p.errors.length, p.errors);
    await p.close();
  }
});
