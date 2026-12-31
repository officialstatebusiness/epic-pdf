// Usage: "build/EPIC PDF.app/Contents/MacOS/EpicPDF" --script tests/crawl/crawl.js --out tests/crawl/out area=panels|menus|menuswrite|keys|writeselects|commands|inspector|bars|write|studio|cut|start|tabs [deep=1] [files=1] [only=text] [from=N] (hidden window; always use run.sh, which adds a kill timer)
const area = args.area || 'menus', deep = args.deep === '1', giveFiles = args.files === '1', only = args.only || '', from = +(args.from || 0);
const R = { area, deep, giveFiles, pressed: 0, skipped: [], errors: [], stuck: [], broken: [], nothing: [], toasts: {}, log: [] };
const U = CC.UI, E = CC.E, T = CC.Tabs;
const realCall = CC.Host.call;
let cur = '(setup)', hostN = 0, pendingHost = 0, picks = 0, speeches = 0, toastN = 0, clips = 0;
// ---------- timers: a hidden window runs them once a second, so the test keeps them itself, on the real clock ----------
const rTO = window.setTimeout.bind(window), rCT = window.clearTimeout.bind(window);
let tid = 1e6; const due = new Map();
window.setTimeout = (fn, ms = 0, ...a) => { const id = ++tid; due.set(id, { at: performance.now() + (+ms || 0), fn, a }); return id; };
window.clearTimeout = (id) => { if (!due.delete(id)) rCT(id); };
window.requestAnimationFrame = (fn) => window.setTimeout(() => fn(performance.now()), 16);
window.cancelAnimationFrame = window.clearTimeout;
const pump = async () => { await realCall('systemDark', {}); const now = performance.now(); for (const [id, t] of [...due]) if (t.at <= now && due.has(id)) { due.delete(id); try { t.fn(...t.a); } catch (e) { fail('timer', e); } } };
const settle = async (ms = 60, max = 8000) => { const t0 = performance.now(); let quiet = t0; for (;;) { await pump(); const n = performance.now(); if (pendingHost || document.querySelector('#busy.on')) quiet = n; if (n - quiet >= ms || n - t0 > max) return n - t0; } };
// ---------- faults ----------
const fail = (kind, e) => { const m = (e && e.message) || String(e); R.errors.push({ at: cur, kind, msg: m.slice(0, 300), stack: String((e && e.stack) || '').split('\n').slice(0, 6).join(' < ').replace(/epic:\/\/app\/js\//g, '').slice(0, 500) }); };
window.addEventListener('error', (e) => { if (/ResizeObserver loop/.test(e.message)) return; fail('error', e.error || (e.message + ' ' + e.filename + ':' + e.lineno)); });
window.addEventListener('unhandledrejection', (e) => fail('rejection', e.reason));
const cerr = console.error; console.error = (...a) => { fail('console.error', a.find((x) => x instanceof Error) || a.map(String).join(' ')); cerr.apply(console, a); };
const cwarn = console.warn; console.warn = (...a) => { R.log.push(cur + ' WARN ' + a.map(String).join(' ').slice(0, 200)); cwarn.apply(console, a); };
const toast0 = CC.toast; CC.toast = (m, ms) => { toastN++; const s = typeof m === 'string' ? m : (m && m.textContent) || String(m); (R.toasts[s.slice(0, 160)] = R.toasts[s.slice(0, 160)] || []).push(cur); return toast0(m, 200); };
// ---------- things that would leave the app ----------
const png = (() => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#7fb3ff'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#c22'; g.beginPath(); g.arc(160, 130, 70, 0, 7); g.fill(); g.fillStyle = '#2a2'; g.fillRect(0, 190, 320, 50); return c.toDataURL('image/png'); })();
const pngBytes = CC.b64ToBytes(png.split(',')[1]);
const fake = '/fake/EPIC PDF/';
CC.Host.call = async (cmd, a = {}) => {
  hostN++;
  switch (cmd) {
    case 'openFiles': picks++; if (giveFiles) return [{ name: 'test.png', path: fake + 'test.png', b64: png.split(',')[1] }]; throw new Error('cancelled');
    case 'saveFile': return a.path || fake + a.name; case 'saveTo': return { path: fake + a.name }; case 'saveFiles': return fake; case 'pdfFromHtml': return fake + 'x.pdf';
    case 'readFile': throw new Error('Test: no such file'); case 'listDesigns': return [];
    case 'newWindowId': return null; case 'gatherWindows': return []; case 'spreadOthers': return 0; case 'closeSpare': return false;
    case 'reveal': case 'quit': case 'openWindow': case 'fullscreen': case 'print': case 'copyImage': return true; case 'runScript': return null; case 'webSearch': return { skipped: true }; case 'showFile': return false;
    default: pendingHost++; try { return await realCall(cmd, a); } finally { pendingHost--; }
  }
};
CC.pickFiles = async (accept) => { picks++; return giveFiles && /image|png|\*/.test(accept || '') ? [new File([pngBytes], 'test.png', { type: 'image/png' })] : []; };
CC.download = () => { hostN++; };
window.open = () => { hostN++; return null; };
try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { clips++; }, write: async () => { clips++; }, readText: async () => '', read: async () => [] } }); } catch (e) { R.log.push('clipboard not stubbed'); }
const ex0 = document.execCommand.bind(document); document.execCommand = (c, ...a) => (/^(copy|cut|paste)$/i.test(c) ? (clips++, true) : ex0(c, ...a));
if (window.speechSynthesis) { const s = window.speechSynthesis; s.speak = () => { speeches++; }; if (!Object.prototype.hasOwnProperty.call(s, 'speak')) R.log.push('speech not stubbed'); }
Element.prototype.requestFullscreen = async () => { hostN++; };
HTMLMediaElement.prototype.play = async function () { this.muted = true; };
// ---------- the test design ----------
const d0 = epic.newDoc(1080, 1080, 'Crawl');
const p1 = d0.pages[0], p2 = epic.addPage(d0, 1080, 1080, '#fff7e0');
const n1 = epic.text(p1, { x: 80, y: 80, w: 700, h: 120, text: 'This are a tset sentence. It have a mistake in it.', size: 40 });
const n2 = epic.shape(p1, { x: 100, y: 400, w: 300, h: 200 });
const n3 = await epic.image(d0, p1, png, { x: 500, y: 420, w: 320, h: 240 });
epic.text(p2, { x: 80, y: 80, w: 700, h: 120, text: 'Name: ________  Second page', size: 40 });
const n5 = epic.shape(p2, { x: 200, y: 400, w: 300, h: 200, shape: 'ellipse' });
const fix = JSON.stringify(d0);
const SELS = { none: [], text: [n1.id], shape: [n2.id], picture: [n3.id], all: [n1.id, n2.id, n3.id] };
const prefs0 = JSON.stringify(U.prefs);
const base = new Set(document.body.children);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) | 0; return h; };
const docText = () => JSON.stringify(E.doc, (k, v) => (k === 'src' && typeof v === 'string' ? v.length : v));
const wb = () => (CC.W && CC.W.x && CC.W.x.body) || null;
const S = CC.Studio, C = CC.Cut;
const sig = () => ({ doc: hash(docText()), sel: [...E.sel].join(), tool: E.tool, mode: U.mode, panel: String(U.curPanel()), view: JSON.stringify(E.view), page: E.page, prefs: hash(JSON.stringify(U.prefs)), app: hash(document.getElementById('app').innerHTML), cls: document.documentElement.className + document.body.className + document.documentElement.getAttribute('style'),
  body: [...document.body.children].filter((x) => !base.has(x)).map((x) => x.className + hash(x.innerHTML)).join(), modal: hash(document.getElementById('modal-root').innerHTML), toastN, hostN, picks, speeches, clips, flags: [E.snapOn, E.rulers, !!E.clip, CC.Present.active(), S.isOpen(), C.isOpen(), !!E.pen, T.list.length].join(),
  studio: S.isOpen() && S._.D ? hash(JSON.stringify([S._.D.layers.map((l) => [l.id, l.x, l.y, l.visible, l.opacity, l.blend, l.name, l.kind, !!l.mask]), S._.D.w, S._.D.h, !!S._.D.sel, S._.H.pos, S._.H.list.length, S._.view, !!S._.pend, !!S._.xf, S._.O])) : 0, cut: C.isOpen() ? hash(JSON.stringify([C._.P, C._.time])) : 0 });
const same = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);
// ---------- what is lying on top of the editor ----------
const mine = () => [S.isOpen() && S._.root, C.isOpen() && document.querySelector('.cut')].filter(Boolean);
const over = () => [...document.getElementById('modal-root').children, ...[...document.body.children].filter((x) => !base.has(x) && !mine().includes(x) && !/^(toast|feel|tip)/.test(x.className) && !(x.tagName === 'INPUT' && x.type === 'file') && x.tagName !== 'A' && getComputedStyle(x).display !== 'none')];
const name = (x) => `${x.tagName.toLowerCase()}.${String(x.className).replace(/ /g, '.')}#${x.id} "${(x.textContent || '').trim().slice(0, 50)}"`;
const key = (k, more) => { const t = document.activeElement && document.activeElement !== document.body && document.contains(document.activeElement) ? document.activeElement : document.body; t.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, code: k, bubbles: true, cancelable: true }, more))); t.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true })); };
const closeAll = async (label) => {
  let n = 0; const seen = over().map(name);
  while ((over().length || CC.Present.active()) && n < 6) { key('Escape'); await settle(30); n++; }
  if (over().length || CC.Present.active()) {
    R.stuck.push({ at: label, what: over().map(name).slice(0, 3), present: !!CC.Present.active(), focus: document.activeElement && document.activeElement.tagName });
    U.closePop(); await settle(20);
    for (let k = 0; k < 5 && over().length; k++) { const o = over().pop(); const b = [...o.querySelectorAll('button')].filter((x) => /^(cancel|close|done|stop|exit|×|✕|x|not now|ok)/i.test(x.textContent.trim() || x.title)).pop(); if (b) b.click(); else if (/start-back/.test(o.className)) CC.Start.close(); else break; await settle(30); }
    if (over().length) { R.broken.push({ at: label, why: 'overlay could not be closed by its own buttons either: ' + over().map(name).join(' | ').slice(0, 200) }); over().forEach((o) => o.remove()); }
  }
  return { opened: seen, escapes: n };
};
// ---------- back to a known state ----------
let selNow = 'text';
const reset = async (o = {}) => {
  if (!o.keepStudio && S.isOpen()) await S.close(true);
  if (!o.keepCut && C.isOpen()) C.close();
  if (E.editing) E.stopEdit();
  if (E.pen) E.penFinish(false);
  for (const k of Object.keys(U.prefs)) if (!(k in JSON.parse(prefs0))) delete U.prefs[k];
  Object.assign(U.prefs, JSON.parse(prefs0));
  if (!o.write && U.mode !== 'design') U.setMode('design');
  E.setTool('select');
  if (docText() !== hash0text || o.force) { E.setDoc(JSON.parse(fix)); if (CC.Docs.sel) CC.Docs.sel.clear(); hash0text = docText(); }
  U.path = null; U.dirty = false;
  if (E.page !== p1.id) E.page = p1.id;
  E.clearSel(); if (SELS[selNow].length) E.select(SELS[selNow]);
  if (T.list.length > 4) for (const t of T.list.slice()) if (T.active() !== t && T.list.length > 2) { t.dirty = false; t.work = false; t.path = null; const p = T.close(t); await settle(30); await closeAll('(closing test tabs)'); await Promise.race([p, settle(3000)]); }
  await settle(20);
};
let hash0text = '';
const health = async (label) => {
  try {
    if (!E.doc || !E.doc.pages.length) throw new Error('no design in the editor');
    if (T.busy()) { await settle(400); if (T.busy()) throw new Error('tabs stay busy'); }
    if (U.mode !== 'design') U.setMode('design');
    const n = CC.make.shape({ x: 1, y: 1 }), c = E.doc.pages[0].items.length; E.page = E.doc.pages[0].id; E.add(n, E.doc.pages[0]);
    if (E.doc.pages[0].items.length !== c + 1 || !E.sel.has(n.id)) throw new Error('adding a shape no longer selects it');
    E.undo(); if (E.doc.pages[0].items.length !== c) throw new Error('undo does not answer');
    if (document.querySelector('#busy.on')) throw new Error('busy sign stays: ' + document.querySelector('#busy').textContent);
  } catch (e) { R.broken.push({ at: label, why: e.message }); }
};
const save = () => epic.write(`${area}${deep ? '-deep' : ''}${giveFiles ? '-files' : ''}${args.tag || ''}.json`, JSON.stringify(R, null, 1));
let lastSave = performance.now();
const beat = async () => { if (performance.now() - lastSave > 5000) { lastSave = performance.now(); R.now = cur; await save(); } };
// ---------- one press ----------
const setCtl = (x) => {
  if (x.tagName === 'BUTTON' || x.tagName === 'A' || x.tagName === 'DIV' || x.tagName === 'SUMMARY') return x.click();
  const ev = (t) => x.dispatchEvent(new Event(t, { bubbles: true }));
  if (x.tagName === 'SELECT') { x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); x.selectedIndex = (x.selectedIndex + 1) % Math.max(1, x.options.length); ev('input'); return ev('change'); }
  if (x.type === 'checkbox' || x.type === 'radio') return x.click();
  if (x.type === 'range' || x.type === 'number') { const lo = parseFloat(x.min) || 0, hi = parseFloat(x.max) || lo + 100, st = parseFloat(x.step) || 1, v = lo + Math.round((hi - lo) * 0.37 / st) * st; x.value = String(v === +x.value ? v + st : v); ev('input'); return ev('change'); }
  if (x.type === 'color') { x.value = '#3366cc'; ev('input'); return ev('change'); }
  x.focus(); x.value = x.type === 'date' ? '2026-01-02' : 'test'; ev('input'); ev('change'); x.blur();
};
const ctlName = (x) => `<${x.tagName.toLowerCase()}${x.type && x.tagName === 'INPUT' ? ':' + x.type : ''}> ${((x.tagName === 'SELECT' ? '' : x.textContent.trim()) || x.title || x.placeholder || (x.closest('.row,label') || { textContent: '' }).textContent.trim() || x.className).slice(0, 60)}`;
const CTL = 'button:not(:disabled),input:not(:disabled):not([type=file]),select:not(:disabled),textarea:not(:disabled)';
const press = async (label, fn, o = {}) => {
  if (only && !label.includes(only)) return null;
  if (R.pressed < from) { R.pressed++; return null; }
  cur = label; R.pressed++;
  const a = sig(), before = toastN;
  let ret;
  try { ret = fn(); if (ret && ret.then) ret.then(null, (e) => fail('rejection from command', e)); } catch (e) { fail('thrown', e); }
  const ms = await settle(o.ms || 70);
  if (ms > 4000) R.log.push(`${label}: slow ${Math.round(ms)} ms`);
  const diff = same(a, sig());
  if (!diff.length && !o.quiet) R.nothing.push(label);
  const top = over();
  if (deep && !o.inner && top.length && !CC.Present.active()) await deepInto(label, fn, o);
  const c = await closeAll(label);
  if (o.after) await o.after(); else { await reset(o); }
  await beat();
  return { diff, opened: c.opened };
};
// press every control inside the dialog that a control opens (opening it afresh each time)
const deepInto = async (label, fn, o) => {
  const root = () => { const l = over(); return l[l.length - 1]; };
  const n = Math.min(root().querySelectorAll(CTL).length, 60);
  for (let i = 0; i < n; i++) {
    await closeAll(label + ' (reopen)'); await reset(o); if (o.open) await o.open();
    cur = label; try { const r = fn(); if (r && r.then) r.then(null, (e) => fail('rejection from command', e)); } catch (e) { fail('thrown', e); }
    await settle(50);
    const r = root(); if (!r) { R.log.push(`${label}: did not open again at ${i}`); break; }
    const x = r.querySelectorAll(CTL)[i]; if (!x) continue;
    if (/^cancel$/i.test(x.textContent.trim())) continue;
    await press(`${label} > ${ctlName(x)}`, () => setCtl(x), Object.assign({}, o, { inner: true, after: async () => {} }));
  }
  await closeAll(label);
};
const crawlBox = async (tag, open, root, o = {}) => {
  await open(); let n = root() ? root().querySelectorAll(o.ctl || CTL).length : 0;
  for (let i = 0; i < n; i++) {
    await open(); const list = root().querySelectorAll(o.ctl || CTL), x = list[i];
    if (!x) { R.log.push(`${tag}: control ${i} gone (${list.length})`); continue; }
    if (o.skip && o.skip(x)) { R.skipped.push(tag + ' ' + ctlName(x)); continue; }
    await press(`${tag} [${i}] ${ctlName(x)}`, () => { const y = document.contains(x) ? x : root().querySelectorAll(o.ctl || CTL)[i]; setCtl(y); }, Object.assign({ open }, o));
  }
};
await settle(300);
base.clear(); for (const x of document.body.children) base.add(x);
await U.openDoc(JSON.parse(fix), null); hash0text = docText(); await reset(); await settle(300);
const areas = {
  menuswrite: async () => {
    selNow = 'all'; R.designChanged = [];
    for (const m of [...document.querySelectorAll('#menus button')]) {
      m.click(); const names = [...document.querySelectorAll('.pop.menu button')].map((x) => x.textContent); U.closePop();
      for (let i = 0; i < names.length; i++) {
        await reset({ force: true }); E.commit(); U.setMode('write'); await settle(60); const l = `menu ${m.dataset.menu} > ${names[i]} (in Write)`; const d = docText(), w = wb().innerHTML;
        await press(l, () => { m.click(); document.querySelectorAll('.pop.menu button')[i].click(); }, { write: true, after: async () => { if (U.mode === 'write' && docText() !== d) R.designChanged.push(l); } });
      }
    }
    U.setMode('design');
  },
  writeselects: async () => {
    U.setMode('write'); await settle(200);
    for (const at of ['p', 'cell', 'li', 'caret']) for (let t = 0; t < 6; t++) {
      const load = async () => { if (U.mode !== 'write') U.setMode('write'); const b = wb(); b.innerHTML = '<h2>First</h2><p>this Are a tset paragraph.</p><ul><li>One item</li></ul><table class="wt"><tbody><tr><td><p>cell a</p></td><td><p>b</p></td></tr></tbody></table><p>End</p>'; const n = b.querySelector(at === 'cell' ? 'td p' : at === 'li' ? 'li' : 'p').firstChild; b.focus(); const g = getSelection(), r = document.createRange(); r.setStart(n, 0); r.setEnd(n, at === 'caret' ? 0 : n.length); g.removeAllRanges(); g.addRange(r); document.querySelectorAll('#writer .w-tabs button')[t].click(); };
      await load(); const n = document.querySelectorAll('#writer .w-bar select').length;
      for (let i = 0; i < n; i++) { const q = () => document.querySelectorAll('#writer .w-bar select')[i]; const vals = [...q().options].map((x) => x.value).slice(0, 14);
        for (const v of vals) { await load(); const x = q(); if (x.value === v) continue; await press(`Write select ${x.title || x.previousSibling && x.previousSibling.textContent || i} = ${v} (at ${at})`, () => { x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); x.value = v; x.dispatchEvent(new Event('change', { bubbles: true })); }, { write: true, after: async () => {} }); } }
    }
    U.setMode('design');
  },
  keys: async () => {
    const map = { mod: 'metaKey', alt: 'altKey', shift: 'shiftKey' };
    const combos = [...new Set(CC.Cmd.list.map((c) => CC.Cmd.keyOf(c)).filter(Boolean).concat(['mod+k', 'mod+s', 'mod+shift+s', 'mod+o', 'mod+n', 'mod+p', 'mod+e', 'mod+enter', 'mod+z', 'mod+y', 'mod+d', 'mod+a', 'mod+g', 'mod+shift+g', 'mod+f', 'mod+shift+f', 'mod+b', 'mod+i', 'mod+u', 'mod+]', 'mod+[', 'delete', 'escape', 'enter', 'arrowleft', 'v', 'h', 't', 'r', 'o', 'l', 'a', 'p', 'd', 'b', 'e', 'g', 'i', '[', ']', 'f11']))];
    for (const mode of ['design', 'write']) for (const c of combos) {
      const o = {}; let k = c; for (const m of ['mod', 'alt', 'shift']) if (k.startsWith(m + '+')) { o[map[m]] = true; k = k.slice(m.length + 1); }
      const kk = { delete: 'Delete', escape: 'Escape', enter: 'Enter', arrowleft: 'ArrowLeft', pagedown: 'PageDown', pageup: 'PageUp', backspace: 'Backspace' }[k] || k;
      selNow = 'text'; await reset(); if (mode === 'write') { U.setMode('write'); wb().focus(); await settle(20); }
      await press(`key ${c} (${mode})`, () => { const t = mode === 'write' ? wb() : document.body; t.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: kk, code: /^[a-z]$/.test(k) ? 'Key' + k.toUpperCase() : kk, bubbles: true, cancelable: true }, o))); t.dispatchEvent(new KeyboardEvent('keyup', { key: kk, bubbles: true })); }, { write: mode === 'write' });
    }
  },
  panels: async () => {
    for (const b of [...document.querySelectorAll('#rail button')]) { const k = b.dataset.p; await press(`rail ${k}`, () => { U._forcePanel = k; b.click(); }); await press(`rail ${k} again (closes)`, () => b.click()); }
    for (const s of (args.sels || 'text').split(',')) for (const b of [...document.querySelectorAll('#rail button')]) {
      const k = b.dataset.p; if (args.panel && !args.panel.split(',').includes(k)) continue;
      selNow = s; await reset();
      await crawlBox(`panel ${k} (sel ${s})`, async () => { U.showPanel(k, true); await settle(20); if (args.home) { const h = [...document.querySelectorAll('#panel button')].find((b) => /^(All|Entrance)$/.test(b.textContent.trim())); if (h) { h.click(); await settle(20); } } }, () => document.getElementById('panel'), args.noinput ? { skip: (x) => x.tagName === 'INPUT' } : {});
      await health('panel ' + k); await reset({ force: true });
    }
  },
  menus: async () => {
    for (const s of (args.sels || 'text,all,none').split(',')) for (const m of [...document.querySelectorAll('#menus button')]) {
      selNow = s; await reset(); U.closePop(); m.click(); const n = document.querySelectorAll('.pop.menu button').length; const names = [...document.querySelectorAll('.pop.menu button')].map((x) => x.textContent); U.closePop();
      for (let i = 0; i < n; i++) await press(`menu ${m.dataset.menu} > ${names[i]} (sel ${s})`, () => { m.click(); const b = document.querySelectorAll('.pop.menu button')[i]; b.click(); });
      await health('menu ' + m.dataset.menu); await reset({ force: true });
    }
  },
  commands: async () => {
    for (const s of (args.sels || 'text,none').split(',')) for (const c of CC.Cmd.list.slice()) { selNow = s; await reset(); if (c.when && !c.when()) { R.skipped.push(c.id); continue; } await press(`command ${c.id} (sel ${s})`, () => c.run()); if (R.pressed % 20 === 0) await health('commands up to ' + c.id); }
    selNow = 'text'; U.setMode('write'); await settle(200);
    for (const c of CC.Cmd.list.slice()) { if (U.mode !== 'write') U.setMode('write'); await settle(20); if (c.when && !c.when()) continue; await press(`command ${c.id} (in Write)`, () => c.run(), { write: true }); }
  },
  inspector: async () => {
    for (const s of (args.sels || 'none,text,shape,picture,all').split(',')) { selNow = s; await reset(); await crawlBox(`inspector (sel ${s})`, async () => { E.clearSel(); if (SELS[s].length) E.select(SELS[s]); U.renderInspector(); await settle(10); }, () => document.getElementById('inspector')); await health('inspector ' + s); await reset({ force: true }); }
    const extra = { line: ['line', { x: 100, y: 700, w: 300 }], path: ['path', { x: 100, y: 700, w: 200, h: 100, pts: [[0, 0], [0.5, 1], [1, 0]] }], chart: ['chart', { x: 100, y: 700 }], field: ['field', { x: 100, y: 700 }], qr: ['qr', { x: 100, y: 700, text: 'hello' }], video: ['video', { x: 100, y: 700 }] };
    if (!args.sels || args.kinds) for (const [k, [mk, p]] of Object.entries(extra)) {
      if (!CC.make[mk]) { R.log.push('no maker for ' + k); continue; }
      const add = async () => { selNow = 'none'; await reset({ force: true }); const n = CC.make[mk](JSON.parse(JSON.stringify(p))); E.doc.pages[0].items.push(n); E.commit(); E.select([n.id]); U.renderInspector(); await settle(10); };
      try { await crawlBox(`inspector (${k})`, add, () => document.getElementById('inspector')); } catch (e) { cur = 'inspector ' + k; fail('crawler', e); }
    }
  },
  bars: async () => {
    for (const s of ['text', 'none']) { selNow = s; await reset();
      for (const q of ['#toolbar', '#quick', '#top', '#strip', '#tabs']) { await crawlBox(`${q} (sel ${s})`, async () => {}, () => document.querySelector(q), { skip: (x) => x.closest('#menus') }); await health(q); }
      await crawlBox(`right-click menu (sel ${s})`, async () => { U.closePop(); document.getElementById('stage').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 400 })); }, () => document.querySelector('.pop.menu')); }
  },
  write: async () => {
    const html = '<h1>Test title</h1><h2>First part</h2><p>This are a tset paragraph with some words in it (Smith, 2020).</p><p>Second paragraph here, and it is longer than the first one.</p><ul><li>One</li><li>Two</li></ul><table class="wt"><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table><h2>Second part</h2><p>The end.</p>';
    U.setMode('write'); await settle(200);
    const blankDoc = JSON.parse(JSON.stringify(CC.W.x.doc));
    const where = args.at || 'p';
    const load = async () => {
      if (CC.PageView && CC.PageView.on) CC.PageView.toggle();
      if (U.mode !== 'write') U.setMode('write');
      const b = wb(); if (b.innerHTML !== html) b.innerHTML = html;
      Object.assign(CC.W.x.doc.page, JSON.parse(JSON.stringify(blankDoc.page)));
      const t = b.querySelector(where === 'cell' ? 'td p' : where === 'li' ? 'li' : 'p').firstChild; b.focus(); const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, where === 'caret' ? 0 : Math.min(8, t.length)); const g = getSelection(); g.removeAllRanges(); g.addRange(r); await settle(10);
    };
    const wr = () => document.getElementById('writer');
    const o = { write: true, after: async () => { for (let k = 0; k < 2 && (S.isOpen() || C.isOpen()); k++) { if (S.isOpen()) await S.close(true); if (C.isOpen()) C.close(); } if (T.list.length > 5) { const o2 = U.mode; await reset({ write: true }); U.setMode(o2); } } };
    const nTabs = 6;
    for (let t = 0; t < nTabs; t++) {
      if (args.rib && +args.rib !== t) continue;
      await load(); const tb = () => wr().querySelectorAll('.w-tabs button')[t]; const nm = tb().textContent;
      await press(`Write tab ${nm}`, () => tb().click(), Object.assign({ quiet: true }, o));
      await crawlBox(`Write ${nm} (at ${where})`, async () => { await load(); const b = tb(); if (!b.classList.contains('on')) b.click(); }, () => wr().querySelector('.w-bar'), o);
    }
    if (!args.rib) await crawlBox('Write rest of the screen', load, () => wr(), Object.assign({ skip: (x) => x.closest('.w-bar') || x.closest('.wbody') }, o));
    U.setMode('design'); await health('write');
  },
  studio: async () => {
    const st = args.state || 'plain';
    const open = async () => {
      if (!S.isOpen()) { S.open({ src: png, name: 'Test' }); await settle(200); }
      const s = S._; if (s.pend) s.endOp(false); if (s.xf) s.xfEnd(false); s.crop = null;
      if (s.H.list.length > 0 || s.D.layers.length < 1 || fresh) { fresh = false; await S.close(true); S.open({ src: png, name: 'Test' }); await settle(120); if (st !== 'plain') { S._.addLayer(S._.newLayer('Two')); if (st === 'sel') S._.selAll(); if (st === 'text') { S._.addText && S._.addText([40, 80]); } } if (args.tool) S._.setTool(args.tool); await settle(20); }
    };
    let fresh = true;
    const o = { keepStudio: true, after: async () => { if (S.isOpen()) { if (S._.pend) S._.endOp(false); if (S._.xf) S._.xfEnd(false); } else fresh = true; } };
    await open(); const menus = [...S._.root.querySelectorAll('.pe-menu')].map((m) => m.textContent);
    for (let m = 0; m < menus.length; m++) {
      if (args.menu && !args.menu.split(',').includes(menus[m])) continue;
      await open(); S._.root.querySelectorAll('.pe-menu')[m].click(); const names = [...document.querySelectorAll('.pop.menu button')].map((x) => x.textContent); U.closePop();
      for (let i = 0; i < names.length; i++) { fresh = true; await open(); await press(`Photo ${menus[m]} > ${names[i]} (${st})`, () => { S._.root.querySelectorAll('.pe-menu')[m].click(); document.querySelectorAll('.pop.menu button')[i].click(); }, Object.assign({ ms: 120 }, o, { after: async () => { if (S.isOpen() && S._.pend) { cur = `Photo ${menus[m]} > ${names[i]} (${st}) + Apply`; try { S._.endOp(true); } catch (e) { fail('thrown', e); } await settle(80); if (S._.pend) R.broken.push({ at: cur, why: 'Apply does not finish' }); } if (S.isOpen() && S._.xf) { cur += ' + Escape'; key('Escape'); await settle(30); if (S._.xf) R.broken.push({ at: cur, why: 'Transform not ended by Escape' }); } } })); }
    }
    if (!args.menu) {
      const tools = [...S._.root.querySelectorAll('.pe-tools button')].map((b) => b.dataset.t);
      for (const t of tools) { await open(); await press(`Photo tool ${t}`, () => S._.root.querySelector(`.pe-tools [data-t="${t}"]`).click(), Object.assign({ quiet: t === 'move' }, o));
        await crawlBox(`Photo options of ${t}`, async () => { await open(); if (S._.O && !S._.root.querySelector(`.pe-tools [data-t="${t}"]`).classList.contains('on')) S._.setTool(t); }, () => S._.root.querySelector('.pe-optbar'), o);
        // one stroke with each tool
        await open(); S._.setTool(t); cur = `Photo stroke with ${t}`; R.pressed++; const oc = S._.over, r = oc.getBoundingClientRect(); oc.setPointerCapture = () => {}; oc.releasePointerCapture = () => {};
        const ev = (k, x, y, b) => oc.dispatchEvent(new PointerEvent(k, { bubbles: true, cancelable: true, clientX: r.left + x, clientY: r.top + y, pointerId: 1, isPrimary: true, button: 0, buttons: b, pressure: b ? 0.5 : 0 }));
        const mx = r.width / 2, my = r.height / 2; ev('pointermove', mx - 40, my - 30, 0); ev('pointerdown', mx - 40, my - 30, 1); for (let q = 0; q <= 8; q++) { ev('pointermove', mx - 40 + q * 10, my - 30 + q * 8, 1); } ev('pointerup', mx + 40, my + 34, 0); await settle(150); await closeAll(cur); if (S.isOpen() && S._.pend) S._.endOp(false); fresh = true; }
      await crawlBox('Photo sides', open, () => S._.root, Object.assign({ skip: (x) => x.closest('.pe-menus,.pe-tools,.pe-optbar') }, o));
    }
    await S.close(true); await health('studio');
  },
  cut: async () => {
    const open = async () => { if (!C.isOpen()) { C.open(); await settle(150); }
      if (!C._.P.clips.length) { await C._.addFiles([new File([pngBytes], 'a.png', { type: 'image/png' }), new File([pngBytes], 'b.png', { type: 'image/png' })]); await settle(150); }
      if (C._.P.clips.length > 3) { C.close(); E.doc.cut = null; await reset({ force: true }); C.open(); await settle(80); await C._.addFiles([new File([pngBytes], 'a.png', { type: 'image/png' }), new File([pngBytes], 'b.png', { type: 'image/png' })]); await settle(150); }
      if (args.pick === 'title') { if (!C._.P.titles.length) { C._.addTitle(); await settle(40); } C._.select({ type: 'title', id: C._.P.titles[0].id }); } else if (args.pick !== 'none') C._.select({ type: 'clip', id: C._.P.clips[0].id });
      C._.stop(); C._.seek(1); await settle(10); };
    await crawlBox('Video', open, () => document.querySelector('.cut'), { keepCut: true, after: async () => { if (C.isOpen()) C._.stop(); }, skip: (x) => /Save video|Put on the page/.test(x.textContent) });
    C.close(); await health('cut');
  },
  start: async () => {
    const open = async () => { if (!CC.Start.open()) CC.Start.show(true); await settle(60); };
    await crawlBox('Start', open, () => document.querySelector('.start-back')); await health('start');
    CC.Start.show(true); await settle(50); key('Escape'); await settle(50); if (CC.Start.open()) R.stuck.push({ at: 'start screen' });
  },
  tabs: async () => {
    const step = async (l, fn, ok) => { cur = 'tabs: ' + l; R.pressed++; try { const p = fn(); let done = false; if (p && p.then) p.then(() => { done = true; }, (e) => { done = true; fail('rejection', e); }); else done = true; for (let k = 0; k < 40 && !done; k++) await settle(60); const o = over(); if (!done && !o.length) R.broken.push({ at: cur, why: 'never finished' }); const v = ok ? ok() : true; if (!v) R.broken.push({ at: cur, why: 'check failed' }); } catch (e) { fail('thrown', e); } };
    const bar = () => document.getElementById('tabs');
    await step('+ opens the start screen', () => bar().querySelector('.tab-new').click(), () => CC.Start.open()); await closeAll(cur);
    await step('new design', () => U.openDoc(CC.newDoc(500, 500), null), () => T.list.length >= 2);
    await step('new document', () => CC.W.newDoc(), () => U.mode === 'write');
    await step('second document', () => CC.W.newDoc(), () => T.list.filter((t) => t.kind === 'write').length >= 1);
    for (let i = 0; i < bar().querySelectorAll('.tab').length; i++) await step('click tab ' + i, () => { bar().querySelectorAll('.tab')[i].click(); return settle(200); }, () => T.active() === T.list[i]);
    await step('quick clicks', () => { bar().querySelectorAll('.tab').forEach((t) => t.click()); return settle(600); }, () => !T.busy());
    await step('step back and on', async () => { await T.step(1); await T.step(-1); });
    await step('right-click menu', () => bar().querySelector('.tab').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 60 })), () => !!document.querySelector('.pop.menu')); await closeAll(cur);
    await step('close a changed tab asks', () => { const t = T.active(); if (t.kind !== 'design') return T.show(T.list.find((x) => x.kind === 'design')); }); E.add(CC.make.shape({ x: 5, y: 5 }), E.doc.pages[0]); await settle(100);
    const n = T.list.length; bar().querySelector('.tab.on .tab-x').click(); await settle(150); if (!over().length) R.log.push('no question on closing a changed tab'); await closeAll('close question'); if (T.list.length !== n) R.broken.push({ at: 'close question', why: 'Escape closed the tab' });
    await step('close with Close without saving', async () => { bar().querySelector('.tab.on .tab-x').click(); await settle(150); const b = [...document.querySelectorAll('.modal button')].find((x) => /without/.test(x.textContent)); if (b) b.click(); await settle(400); }, () => T.list.length === n - 1);
    for (let k = 0; k < 10 && T.list.length; k++) await step('close the rest ' + k, async () => { const t = T.list[0]; t.dirty = false; t.work = false; U.dirty = false; T.close(t); await settle(300); const b = [...document.querySelectorAll('.modal button')].find((x) => /without/.test(x.textContent)); if (b) b.click(); await settle(300); });
    R.log.push('start screen after the last tab: ' + CC.Start.open() + ', tabs ' + T.list.length); await closeAll('after the last tab'); await health('tabs'); await settle(100); R.log.push('tabs after adding: ' + T.list.length);
  },
};
const t0 = performance.now();
try { await areas[area](); } catch (e) { fail('crawler', e); }
R.now = 'finished'; R.seconds = Math.round((performance.now() - t0) / 1000);
await save();
return `pressed ${R.pressed}, errors ${R.errors.length}, stuck ${R.stuck.length}, broken ${R.broken.length}, nothing ${R.nothing.length}, ${R.seconds}s`;
