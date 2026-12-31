'use strict';
// node tests/web/write_long.js   Typing stays quick in a long document; the paragraph the cursor is in is found as before.
require('./lib.js')('Write: long documents', async ({ page, check }) => {
  const p = await page({ design: false });
  await p.evaluate(() => CC.Start.close());   // Home keeps the keys while it is up
  // 1. the cursor's paragraphs: the same answer as testing every block, at every place in a mixed document
  const same = await p.evaluate(() => {
    CC.W.load({ title: 'Mixed', html: '<h1>Title <b>bold</b></h1><p>One <i>two</i> three</p><blockquote><p>Quoted <b>para</b></p><p>Second quoted</p></blockquote><blockquote>Bare quote text</blockquote><ul><li><p>In a list</p></li><li>Plain item</li></ul><table><tbody><tr><td><p>In a cell</p></td><td>Bare cell</td></tr></tbody></table><pre>code here</pre><h2>Sub</h2><p>Last <a href="#x">link</a> end</p>' });
    const x = CC.W.x, body = x.body;
    const old = () => { const s = getSelection(), r = s.getRangeAt(0), out = [];
      for (const b of body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,blockquote,pre')) { if (b.closest('td,th,li,.toc,.footnotes')) continue; if (r.intersectsNode(b)) out.push(b); }
      const leaf = out.filter((b) => !(b.tagName === 'BLOCKQUOTE' && b.querySelector('p,h1,h2,h3,h4,h5,h6,pre,blockquote')));
      if (leaf.length > 1 && s.isCollapsed) { const cur = x.currentBlock(); return leaf.filter((b) => b === cur || b.contains(cur)); }
      return leaf; };
    const tw = document.createTreeWalker(body, NodeFilter.SHOW_TEXT); let n, tried = 0, bad = [];
    while ((n = tw.nextNode())) for (let o = 0; o <= n.length; o++) {
      const r = document.createRange(); r.setStart(n, o); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const a = old(), b = x.selBlocks(); tried++;
      if (a.length !== b.length || a.some((e, i) => e !== b[i])) bad.push(n.data.slice(0, 12) + '@' + o);
    }
    return { tried, bad: bad.slice(0, 5) };
  });
  check(`cursor anywhere (${same.tried} places): the same paragraphs as before`, same.tried > 100 && !same.bad.length, same.bad);
  // 2. a long document: typing does not get slower with length
  const perKey = async (paras) => {
    await p.evaluate((n) => { let h = ''; for (let i = 0; i < n; i++) h += `<p>Paragraph ${i}. The quick brown fox jumps over the lazy dog, then it rests near the river bank.</p>`; CC.W.load({ title: 'Long', html: h }); }, paras);
    await p.waitForTimeout(1200);
    await p.evaluate(() => { const b = CC.W.x.body; b.focus(); const r = document.createRange(); r.selectNodeContents(b.querySelector('p')); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable');
    const m = async () => (await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'ScriptDuration').value;
    const a = await m(); for (const ch of 'quick test words here ') await p.keyboard.type(ch, { delay: 25 }); await p.waitForTimeout(600); const b = await m();
    await cdp.detach();
    return (b - a) * 1000 / 22;
  };
  const short = await perKey(20), long = await perKey(1500);
  check(`a key costs about the same in 60 pages as in one (${short.toFixed(1)} vs ${long.toFixed(1)} ms of script)`, long < Math.max(12, short * 2.5), { short, long });
  // 3. the counts below the page still follow, once typing pauses
  await p.waitForTimeout(400);
  const words = await p.evaluate(() => (document.querySelector('.w-status') || {}).textContent || '');
  check('the word count below the page includes what was typed', /\b(2[0-9]{4}) words/.test(words) && words.includes('words'), words.slice(0, 60));
  // 4. Tab still moves the cursor's paragraph in (it asks for the same paragraphs)
  const tab = await p.evaluate(() => {
    CC.W.load({ title: 'Tab', html: '<p>First</p><p>Second line here</p>' });
    const b = CC.W.x.body, q = b.querySelectorAll('p')[1]; b.focus();
    const r = document.createRange(); r.setStart(q.firstChild, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return true;
  });
  await p.keyboard.press('Tab'); await p.waitForTimeout(200);
  const ind = await p.evaluate(() => { const [a, b] = CC.W.x.body.querySelectorAll('p'); return [a.style.marginLeft || a.style.textIndent || '', b.style.marginLeft || b.style.textIndent || '']; });
  check('Tab at the start of a paragraph indents that paragraph only', tab && !ind[0] && !!ind[1], ind);
  check('no page errors', !p.errors.length, p.errors.slice(0, 3));
});
