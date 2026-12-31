'use strict';
// Test page only: opens the spreadsheet section. Address options: ?look=station|rock  &dark=1  &starter=<id>  &fresh=1  &test=1
(async () => {
  const q = new URLSearchParams(location.search), root = document.documentElement;
  if (q.get('look')) root.classList.add(q.get('look'));
  if (q.get('dark')) root.classList.add('dark');
  window.addEventListener('error', (e) => console.error('PAGE ERROR', e.message, e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', (e) => console.error('PAGE REJECTION', e.reason && (e.reason.stack || e.reason.message || e.reason)));
  document.addEventListener('securitypolicyviolation', (e) => console.error('CONTENT RULE BROKEN', e.violatedDirective, e.blockedURI, e.sourceFile + ':' + e.lineNumber));
  if (q.get('fresh')) { const idx = await CC.store.get('sheet-open'); for (const id of (idx && idx.ids) || []) await CC.store.del('sheet:' + id); await CC.store.del('sheet-open'); }
  CC.Start = { show: () => CC.toast('Home would show here.') };
  if (q.get('starter')) await CC.Sheet.open({ template: q.get('starter') });
  else await CC.Sheet.open({ ask: q.get('ask') ? undefined : false });
  console.log('sheet section open:', CC.Sheet.isOpen());
  // ?test=1 runs the scripted check of the buttons, dialogs and menus (tests/sheet/uitest.js)
  if (q.get('test')) { const sc = document.createElement('script'); sc.src = 'uitest.js'; sc.onload = () => window.runSheetTests(); document.body.appendChild(sc); }
})();
