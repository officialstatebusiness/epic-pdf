'use strict';
// The spreadsheet's own screen test (tests/sheet/uitest.js, through tests/sheet/dev.html?test=1) in a browser page:
// it presses the section's buttons, dialogs and menus and checks what the workbook holds afterwards.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\.\.+/g, ''));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { chromium } = require('playwright');
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  let code = 1;
  try {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.dismiss());
    console.log('== Spreadsheet screen test (tests/sheet/uitest.js)');
    await p.goto(`http://127.0.0.1:${server.address().port}/tests/sheet/dev.html?test=1`);
    await p.waitForFunction(() => window.SHEET_TEST && window.SHEET_TEST.pass + window.SHEET_TEST.fail > 0, null, { timeout: 200000 });
    // (window.SHEET_TEST is set once, when the whole test has run)
    const r = await p.evaluate(() => window.SHEET_TEST);
    (r.lines || []).filter((l) => /FAIL/.test(l)).forEach((l) => console.log(l));
    if (errors.length) console.log('page errors: ' + JSON.stringify(errors.slice(0, 5)));
    console.log(`\n${r.pass} passed, ${r.fail} failed`);
    code = r.fail === 0 && r.pass >= 150 && !errors.length ? 0 : 1;
  } catch (e) { console.log('FAIL ' + e.message); }
  await browser.close(); server.close();
  process.exit(code);
})();
