'use strict';
// The 2.11 hidden runs (tests/v211/check.js and more.js), which on the Mac run in the app engine with no window, run
// here in a browser page instead, so every pull request gets them. They only need epic.log; more.js also catches the
// desktop's print and save calls itself, so the page is told it is in the desktop app while it runs.
const fs = require('fs'), path = require('path');
const run = async (page, file, desk) => {
  const p = await page({ design: false });
  await p.evaluate(() => CC.Start.close());
  const src = fs.readFileSync(path.join(__dirname, '../v211', file), 'utf8');
  const lines = await p.evaluate(async ({ src, desk }) => {
    const out = [];
    if (desk) { CC.Host.kind = 'mac'; CC.Host.call = async () => null; }
    const epic = { log: (...a) => out.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')) };
    try { await new Function('epic', 'CC', 'args', 'return (async () => {\n' + src + '\n})()')(epic, CC, {}); } catch (e) { out.push('THREW ' + e.message); }
    return out;
  }, { src, desk });
  return { lines, errors: p.errors };
};
require('./lib.js')('2.11 hidden runs, in a browser page', async ({ page, check }) => {
  for (const [file, desk, want] of [['check.js', false, 51], ['more.js', true, 12]]) {
    const { lines, errors } = await run(page, file, desk);
    const sum = lines.find((l) => /\d+ passed, \d+ failed/.test(l)) || '';
    const m = /(\d+) passed, (\d+) failed/.exec(sum) || [0, 0, -1];
    const bad = lines.filter((l) => /^ - |THREW|script error/.test(l) && !/0 script errors/.test(l));
    check(`${file}: ${sum || 'no summary'}`, +m[2] === 0 && +m[1] >= want && !bad.length, bad.slice(0, 6));
    check(`${file}: no page errors`, errors.length === 0, errors.slice(0, 3));
  }
});
