'use strict';
// EPIC PDF: checks that need a real browser page (pointer, keys, focus). Each file in this folder is one group:
//   node tests/web/<file>.js
// Needs Playwright with Chromium (require('playwright')); set CHROME=/path/to/chromium to use another browser binary.
// Serves web/ itself on a free port on 127.0.0.1, opens a fresh page (fresh storage, nothing of the owner's), agrees to
// the start screen, runs the group, prints one line per check and ends with a non-zero code when one fails.
const http = require('http'), fs = require('fs'), path = require('path');
const WEB = process.env.WEB || path.join(__dirname, '../../web');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const serve = () => new Promise((res) => {
  const s = http.createServer((q, r) => {
    const f = path.join(WEB, decodeURIComponent(q.url.split('?')[0]).replace(/\.\.+/g, ''));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  });
  s.listen(0, '127.0.0.1', () => res(s));
});
module.exports = async (title, fn) => {
  const { chromium } = require('playwright');
  const server = await serve(), port = server.address().port;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  let good = 0, bad = 0;
  const check = (name, cond, detail) => { if (cond) { good++; console.log('ok   ' + name); } else { bad++; console.log('FAIL ' + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); } };
  // a fresh page with an empty design open
  const page = async (o = {}) => {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    p.errors = [];
    p.on('pageerror', (e) => p.errors.push(e.message));
    p.on('dialog', (d) => d.dismiss());
    await p.goto(`http://127.0.0.1:${port}/index.html`);
    await p.waitForTimeout(1200);
    await p.check('.terms-back input[type=checkbox]').catch(() => {});
    await p.click('.terms-back button.accent').catch(() => {});
    await p.waitForTimeout(500);
    if (o.design !== false) { await p.evaluate(() => { CC.Start.close(); CC.UI.openDoc(CC.newDoc(800, 600), null); }); await p.waitForTimeout(800); }
    return p;
  };
  console.log('== ' + title);
  try { await fn({ page, check }); } catch (e) { bad++; console.log('FAIL threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e)); }
  await browser.close(); server.close();
  console.log(`\n${good} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
};
