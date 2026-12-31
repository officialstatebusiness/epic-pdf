'use strict';
// Project tabs (2.9). Several designs and written documents can be open at once, each on its own tab under the top
// bar. The editor still holds one design and one written document at a time (the "live" ones); a tab that is not
// showing is "parked": its project waits in memory (the last few used) and as a safety copy in the app's own
// storage (every one of them), so nothing is lost if the app closes. The app starts on Home with no tab open: work that
// was never saved is then on Home's list ("kept" work, below), and saved projects are there as files.
// Nothing here runs on a timer: tabs are redrawn only when a title, a change mark or the tab in front changes.
CC.Tabs = (() => {
  const T = {}, el = CC.el;
  const KEEP = 3;               // parked projects kept ready in memory; older ones are read back from storage when shown
  const KEEP_CLOSED = 5;        // closed tabs that can be opened again
  const UI = () => CC.UI, E = () => CC.E, W = () => CC.W;
  T.list = [];                  // every open tab, in the order shown
  T.live = { design: null, write: null };   // the tab whose project sits in the design editor / in Write mode right now
  T.ready = false;
  let bar = null, sig = '', busy = false, restoring = false, incoming = null, clock = 0, n = 0, pending = false;
  const uid = () => 't' + Date.now().toString(36) + (n++).toString(36) + CC.WIN;   // the window's name keeps two windows from ever making the same one
  const make = (kind, more) => Object.assign({ id: uid(), kind, title: kind === 'write' ? 'Untitled document' : 'Untitled design', path: null, src: null, mark: '',
    dirty: false, work: false, fresh: false, parked: null, stored: false, assets: [], used: 0, io: Promise.resolve() }, more || {});
  T.active = () => T.live[UI().mode] || null;
  T.busy = () => busy;

  // what the editors say about the project they hold
  const read = (kind) => (kind === 'design' ? (E().doc ? { title: E().doc.title, path: UI().path || null, dirty: !!UI().dirty } : null) : (W() && W().state ? W().state() : null));
  const written = new Map();   // file → what it looks like, noted between a first Save (or Save as) and its tab learning its path
  const take = (t) => {
    const s = t && T.live[t.kind] === t ? read(t.kind) : null;
    if (!s) return;
    if (s.path && s.path !== t.path && written.has(s.path)) { t.mark = written.get(s.path); written.delete(s.path); }
    t.title = s.title || t.title; t.path = s.path; t.dirty = s.dirty;
    if (s.dirty) { t.work = true; t.fresh = false; } else if (s.path) t.work = false;   // work: changed and never put in a file
  };
  T.sync = () => { if (!T.ready) return; take(T.live.design); take(T.live.write); draw(); };
  // many small changes in a row ask once (and only after the editor has finished what it was doing)
  T.soon = () => { if (pending || !T.ready) return; pending = true; Promise.resolve().then(() => { pending = false; T.sync(); }); };

  // ---------- the bar ----------
  const tabEl = (t, act) => el('div', { class: 'tab' + (t === act ? ' on' : '') + (t.dirty || (t.work && !t.path) ? ' edited' : ''), role: 'tab', tabindex: '0', 'data-id': t.id, 'aria-selected': t === act ? 'true' : 'false', title: t.path || t.src || t.title,
    onclick: (e) => { if (!e.target.closest('.tab-x')) T.show(t); },
    onauxclick: (e) => { if (e.button === 1) { e.preventDefault(); T.close(t); } },
    oncontextmenu: (e) => { e.preventDefault(); if (UI().popMenu) UI().popMenu(e, T.menuFor(t)); },
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); T.show(t); } } },
  el('i', { class: 'tab-k no-t ' + t.kind, 'aria-hidden': 'true' }),
  el('span', { class: 'tab-t no-t' }, t.title),
  el('b', { class: 'tab-d no-t', 'aria-hidden': 'true' }),   // the change mark, apart from the name so a long name cannot hide it
  el('button', { class: 'tab-x', title: 'Close tab', 'aria-label': 'Close tab', onclick: (e) => { e.stopPropagation(); T.close(t); } }, '×'));
  const draw = () => {
    if (!bar) return;
    const act = T.active();
    const s = T.list.map((t) => [t.id, t.title, t.dirty ? 1 : 0, t === act ? 1 : 0, t.path || t.src || ''].join('\u0001')).join('\u0002');
    if (s === sig) return;
    sig = s;
    bar.replaceChildren(...T.list.map((t) => tabEl(t, act)), el('button', { class: 'tab-new', title: 'New tab', 'aria-label': 'New tab', onclick: () => CC.Start.show(true) }, '+'));
    const on = bar.querySelector('.tab.on');
    if (on) { if (on.offsetLeft < bar.scrollLeft) bar.scrollLeft = on.offsetLeft; else if (on.offsetLeft + on.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = on.offsetLeft + on.offsetWidth - bar.clientWidth; }
    saveIndex();
  };

  // ---------- the list of tabs, kept in the app's storage ----------
  const saveIndexNow = () => CC.store.set('tabs', { v: 1, mode: UI().mode, live: { design: T.live.design ? T.live.design.id : null, write: T.live.write ? T.live.write.id : null },
    list: T.list.map((t) => ({ id: t.id, kind: t.kind, title: t.title, path: t.path, src: t.src, mark: t.mark, dirty: t.dirty, work: t.work, fresh: t.fresh, assets: T.live[t.kind] === t ? [] : t.assets })) });
  const saveIndex = CC.debounce(() => { if (T.ready) saveIndexNow(); }, 250);
  T.index = async () => { try { const x = await CC.store.get('tabs'); return x && Array.isArray(x.list) ? x : null; } catch (e) { return null; } };

  // ---------- parking ----------
  const bigOf = (doc) => Object.entries(doc.assets || {}).filter(([, a]) => a && a.src && a.src.length > 2e4).map(([id]) => id);
  // the safety copy of a parked project; one after another per tab, so a later copy never lands before an earlier one
  const keep = (t) => (t.io = t.io.then(async () => {
    const p = t.parked;
    if (!p || T.live[t.kind] === t) return;
    if (t.kind === 'design') {
      const { json, big } = await UI().safety.pack(p.doc);
      await CC.store.set('tab:' + t.id, { kind: 'design', doc: json, path: p.path, dirty: p.dirty, page: p.page, t: Date.now() });
      t.assets = big;
    } else await CC.store.set('tab:' + t.id, { kind: 'write', doc: p.doc, path: p.path, dirty: p.dirty, t: Date.now() });
    if (t.parked === p) { t.stored = true; trim(); }
    saveIndex();
  }).catch((e) => console.warn('tab copy', e)));
  const trim = () => { let gone = false; for (const t of T.list.filter((x) => x.parked && x.stored).sort((a, b) => b.used - a.used).slice(KEEP)) { t.parked = null; gone = true; } if (gone) E().prune(); };
  T.designsInMemory = () => T.list.filter((t) => t.kind === 'design' && t.parked && t.parked.doc).map((t) => t.parked.doc);
  const park = (t) => {
    if (!t || T.live[t.kind] !== t) return;
    if (t.kind === 'design' && E().editing) E().stopEdit();   // words being typed are finished before the design steps aside
    take(t);
    if (t.kind === 'design') {
      const e = E(), u = UI();
      const p = (t.parked = { doc: e.doc, hist: e.hist, page: e.page, view: Object.assign({}, e.view), path: u.path || null, dirty: !!u.dirty });
      t.assets = bigOf(p.doc);
      u.safety.use('tab:' + t.id, t.assets);   // said at once, so its stored pictures are never taken for unused
      // a design that has a file is brought up to date as it steps aside
      if (p.dirty && p.path && u.prefs.autoSave !== false && CC.Host.kind) {
        CC.Save.toPath(p.path, CC.X.designFile(p.doc)).then(() => { if (t.parked === p) { p.dirty = false; t.dirty = false; draw(); keep(t); } }).catch(() => {});
      }
    } else t.parked = W().park();
    t.used = ++clock; t.stored = false; T.live[t.kind] = null;
    keep(t);
  };
  const fetchBack = async (t) => {
    const r = await CC.store.get('tab:' + t.id);
    if (!r || !r.doc) return null;
    if (t.kind === 'design') return { doc: await UI().safety.unpack(r.doc), hist: null, page: r.page, view: null, path: r.path || null, dirty: !!r.dirty };
    return { doc: r.doc, path: r.path || null, dirty: !!r.dirty };
  };
  const forget = (t) => { t.parked = null; t.io = t.io.then(() => { UI().safety.use('tab:' + t.id, null); return CC.store.del('tab:' + t.id); }).catch(() => {}); };

  // Bring a tab to the front.
  // A click that lands while another project is still coming to the front (a fraction of a second) is not thrown
  // away: it waits its turn, for three seconds at most.
  const turn = async () => { for (let k = 0; busy && k < 100; k++) await new Promise((r) => setTimeout(r, 30)); };
  T.show = async (t) => {
    if (busy) await turn();
    if (!t || busy || !T.list.includes(t)) return false;
    if (T.live[t.kind] === t) { if (UI().mode !== t.kind) UI().setMode(t.kind); draw(); return true; }
    busy = true;
    try {
      if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body) document.activeElement.blur();
      let p = t.parked;
      if (!p) { await t.io; p = t.parked || (await fetchBack(t)); }
      if (!p) { T.list.splice(T.list.indexOf(t), 1); forget(t); sig = ''; draw(); CC.toast('That project could not be brought back.', 5000); return false; }
      park(T.live[t.kind]);
      t.parked = null; T.live[t.kind] = t; t.used = ++clock;
      restoring = true;
      try { if (t.kind === 'design') await UI().unpark(p); else W().unpark(p); } finally { restoring = false; }
      if (UI().mode !== t.kind) UI().setMode(t.kind);
      if (t.kind === 'design') await UI().saveAuto();   // the live safety copy is this project's from here on
      t.io = t.io.then(() => { if (T.live[t.kind] !== t) return null; t.stored = false; UI().safety.use('tab:' + t.id, null); return CC.store.del('tab:' + t.id); }).catch(() => {});
      T.sync();
      return true;
    } catch (e) { console.error(e); CC.toast('That project could not be brought back.', 5000); return false; } finally { busy = false; }
  };
  T.step = (d) => { if (T.list.length < 2) return; const i = T.list.indexOf(T.active()); T.show(T.list[(i + d + T.list.length) % T.list.length]); };

  // A project is about to be loaded into an editor (called by the design and Write loaders before they replace what
  // they hold). What is there now steps aside onto its own tab; only an untouched empty project is reused.
  T.beforeOpen = (kind, o) => {
    if (CC.Share) CC.Share.leaving(kind, o);
    if (!T.ready || restoring || (o && o.same)) return;
    const cur = T.live[kind], from = incoming, at = T.list.indexOf(T.active());
    incoming = null;
    take(cur);
    const reuse = cur && ((cur.fresh && !cur.dirty && !cur.work && !cur.path && !cur.src) || (from && from.into === cur));   // an untouched starter, or the tab this very file was opened on before
    let t = cur;
    if (!reuse) { park(cur); t = make(kind); T.list.splice(at < 0 ? T.list.length : at + 1, 0, t); }
    Object.assign(t, { fresh: !!(o && o.fresh), src: from ? from.src : null, mark: from ? from.mark : '', dirty: false, work: false, path: null, parked: null, stored: false, used: ++clock });
    T.live[kind] = t;
    // a window that was opened for a file holds nothing but the file: the empty starter of the other kind steps out
    if (CC.WIN && from) for (const x of T.list.filter((y) => y !== t && y.kind !== kind && y.fresh && !y.dirty && !y.work && !y.path && !y.src)) { take(x); if (x.dirty) continue; T.list.splice(T.list.indexOf(x), 1); if (T.live[x.kind] === x) T.live[x.kind] = null; forget(x); }
    stepOut(t);
    T.soon();
  };
  // Design or Write was chosen and that editor holds an empty project without a tab: it gets one.
  T.onMode = (m) => {
    if (!T.ready) return;
    if (!restoring && (m === 'design' || m === 'write') && !T.live[m] && read(m)) { const t = make(m, { fresh: true, used: ++clock }); T.list.push(t); T.live[m] = t; }
    T.soon();
  };

  // A file is about to be opened. True when that very file is already open on a tab (the tab is shown instead).
  const markOf = (b) => {
    let part = b;
    if (b.length > 524288) { part = new Uint8Array(524288); part.set(b.subarray(0, 262144)); part.set(b.subarray(b.length - 262144), 262144); }
    return (CC.crc32(part) >>> 0).toString(36) + b.length.toString(36);
  };
  // the app has just written this project's file: its tab remembers what the file looks like now
  // first: a Save that asked where. Another tab may have been that file until now; what it holds is not what was written.
  T.wrote = (path, bytes, first) => { if (!T.ready || !path || !bytes) return; T.sync(); const t = T.list.find((x) => x.path === path && (!first || T.live[x.kind] === x)), m = markOf(bytes); if (t) t.mark = m; else if (first) written.set(path, m); };
  // A save that began while the project was in the editor has ended after it stepped aside (a written document): its
  // tab learns the file, and is up to date if what was written is still what it holds.
  T.savedAside = async (t, path, isSame) => {
    if (!T.list.includes(t) || T.live[t.kind] === t) return;
    await t.io;
    const p = t.parked || (await fetchBack(t));
    if (!p || !T.list.includes(t) || T.live[t.kind] === t) return;
    p.path = path; p.dirty = !isSame(p.doc);
    t.path = path; t.dirty = p.dirty; t.work = p.dirty; t.fresh = false;
    if (written.has(path)) { t.mark = written.get(path); written.delete(path); }
    t.parked = p; t.stored = false; keep(t); draw();
  };
  T.incoming = async (f) => {
    incoming = null;
    if (!T.ready || !f) return false;
    const src = f.path || '';
    if (src) written.delete(src);   // the file speaks for itself from here on
    let mark = '';
    try { mark = markOf(new Uint8Array(await f.arrayBuffer())); } catch (e) { mark = ''; }
    const t = src ? T.list.find((x) => x.path === src || (x.src === src && x.mark === mark && mark)) : null;
    if (t) {
      // A project file that was built again outside the app (2.10.1): the newer file takes the place of its tab, as
      // long as the tab holds nothing that is in no file. (The tab's mark is kept up to date when the app itself saves.)
      T.sync();
      const rebuilt = t.path === src && !!mark && t.mark !== mark;
      await T.show(t); T.sync();
      if (!rebuilt) { CC.toast('Already open. Here is its tab.'); return true; }
      if (t.dirty || T.active() !== t) { CC.toast('Already open, with changes that are not saved. The newer file was not loaded.', 6000); return true; }
      incoming = { src, mark, into: t };
      return false;
    }
    // open in another window of the app: that window comes forward with it (2.10)
    if (src && T.windows()) { try { if (await CC.Host.call('showFile', { path: src })) { CC.toast('Already open in another window.'); return true; } } catch (e) { /* no answer: open it here */ } }
    // The same file, changed since it was opened (built again, say): the newer copy takes the place of the older one on
    // its tab, as long as nothing on that tab would be lost. A tab with unsaved changes is left alone (new tab instead).
    T.sync();
    let into = src && mark ? T.list.find((x) => x.src === src && x.mark && x.mark !== mark && !x.dirty && !x.work && !x.path) : null;   // (work: changed in an earlier session and never put in a file)
    if (into) { await T.show(into); T.sync(); if (into.dirty || into.work || T.active() !== into) into = null; }
    incoming = { src: src || null, mark, into: into || null };
    return false;
  };
  T.settled = () => { incoming = null; };

  // ---------- closing ----------
  const saveShown = async (t) => { if (!(await T.show(t))) return false; return !!(await (t.kind === 'design' ? UI().save() : W().save())); };
  const mayClose = async (t) => {
    take(t);
    if (!t.dirty && !(t.work && !t.path)) return true;
    if (t.dirty && t.path && CC.Host.kind && (t.kind === 'write' || UI().prefs.autoSave !== false)) return saveShown(t);   // it has a file: brought up to date
    const r = await UI().modal(`Close “${t.title}”?`, el('p', { class: 'hint' }, 'It has changes that are not saved.'), [['Cancel', null], ['Close without saving', 'drop'], ['Save', 'save', 'accent']]);
    if (r === 'drop') return true;
    return r === 'save' ? saveShown(t) : false;
  };
  // an editor whose last tab closed holds an empty project with no tab
  const blankOut = async (kind) => {
    restoring = true;
    try {
      if (kind === 'design') { await UI().unpark({ doc: CC.newDoc(1080, 1080), hist: null, page: null, view: null, path: null, dirty: false }); await UI().saveAuto(); }
      else { const m = UI().mode; W().unpark({ doc: {}, path: null, dirty: false }); if (m !== 'write') UI().setMode(m); }
    } finally { restoring = false; }
  };
  T.close = async (t) => {
    if (busy) await turn();
    if (!t || busy || !T.list.includes(t)) return false;
    if (CC.Share && !(await CC.Share.mayClose(t))) return false;
    if (!(await mayClose(t)) || busy || !T.list.includes(t)) return false;
    if (!untouched(t) && !visitor()) {
      try { const p = await holds(t); if (p && p.doc) { closed.push({ kind: t.kind, title: t.title, path: p.path, src: t.src, mark: t.mark, work: t.work, at: T.list.indexOf(t), p }); if (closed.length > KEEP_CLOSED) closed.shift(); } } catch (e) { console.warn('closed tab', e); }
      if (busy || !T.list.includes(t)) return false;
    }
    const i = T.list.indexOf(t), wasLive = T.live[t.kind] === t, wasActive = T.active() === t, mode = UI().mode;
    T.list.splice(i, 1);
    forget(t);
    if (wasLive) {
      T.live[t.kind] = null;
      let same = null;
      for (let d = 0; d < T.list.length && !same; d++) same = [T.list[i + d], T.list[i - 1 - d]].find((x) => x && x.kind === t.kind) || null;
      if (same) { await T.show(same); if (!wasActive && UI().mode !== mode) UI().setMode(mode); }
      else {
        await blankOut(t.kind);
        if (wasActive && T.list.length) await T.show(T.list[Math.min(i, T.list.length - 1)]);
      }
    }
    if (!T.list.length) {
      // nothing left open: with other windows open this window goes too (2.10.1); otherwise an empty design and the start screen
      let gone = false;
      if (T.windows()) { try { gone = !!(await CC.Host.call('closeSpare', {})); } catch (e) { gone = false; } }
      if (!gone) { UI().setMode('design'); CC.Start.show(true); }
    }
    E().prune();   // what the closed tab held in the picture caches is let go
    sig = ''; T.sync();
    return true;
  };

  // ---------- a second copy of a tab, the others closed, and the last closed one back ----------
  const visitor = () => !!(CC.Share && CC.Share.guest);   // someone else's document, open in a browser: no copies of it here
  // What the tab holds right now. The caller copies it when both are going to live on.
  const holds = async (t) => {
    if (T.live[t.kind] !== t) { if (!t.parked) await t.io; return t.parked || fetchBack(t); }
    if (t.kind === 'write') return W().park();
    if (E().editing) E().stopEdit();
    return { doc: E().doc, hist: E().hist, page: E().page, view: Object.assign({}, E().view), path: UI().path || null, dirty: !!UI().dirty };
  };
  const enter = async (t, p, at) => {
    t.parked = p; t.used = ++clock;
    T.list.splice(Math.max(0, Math.min(at, T.list.length)), 0, t);
    if (t.kind === 'design') { t.assets = bigOf(p.doc); UI().safety.use('tab:' + t.id, t.assets); }
    keep(t);
    return T.show(t);
  };
  T.copy = async (t) => {
    if (busy) await turn();
    t = t || T.active();
    if (!t || busy || !T.list.includes(t) || visitor()) return false;
    T.sync();
    let p = null;
    try { const h = await holds(t); p = h && { doc: CC.clone(h.doc), hist: null, page: h.page, view: null, path: null, dirty: !untouched(t) }; } catch (e) { console.error(e); }
    if (!p || busy || !T.list.includes(t)) { CC.toast('That project could not be copied.', 5000); return false; }
    // "Letter" gives "Letter 2", and "Letter 2" gives "Letter 3"
    const base = String(p.doc.title || t.title).replace(/ \d{1,3}$/, ''), used = new Set(T.list.map((x) => x.title));
    let k = 2; while (used.has(`${base} ${k}`)) k++;
    p.doc.title = `${base} ${k}`; p.doc.id = CC.uid('d');   // a project of its own: its versions are not the first one's
    return enter(make(t.kind, { title: p.doc.title, dirty: p.dirty, work: p.dirty, fresh: !p.dirty }), p, T.list.indexOf(t) + 1);
  };
  T.closeOthers = async (t) => {
    if (!t || !T.list.includes(t)) return false;
    for (const x of T.list.filter((y) => y !== t)) if (T.list.includes(x) && !(await T.close(x))) return false;   // Cancel stops here
    return T.show(t);
  };
  // The last few closed tabs, newest at the end. Only in memory: they are gone when the window closes.
  const closed = [];
  T.canReopen = () => closed.length > 0 && !visitor();
  T.reopen = async () => {
    if (busy) await turn();
    if (busy || !T.canReopen()) return false;
    const c = closed.pop();
    if (CC.Start) CC.Start.close();
    if (c.path && !c.p.dirty && CC.Host.kind) {
      // it was all in its file, and the file may have been changed since: the file is what opens
      let f = null;
      try { f = new File([CC.b64ToBytes(await CC.Host.call('readFile', { path: c.path }))], c.path.split(/[\\/]/).pop()); f.path = c.path; } catch (e) { f = null; }
      if (f) { await CC.I.files([f]); return true; }
      c.p.path = null; c.p.dirty = true;   // the file is gone: the work comes back as never saved
    }
    const there = c.p.path ? T.list.find((x) => x.path === c.p.path) : null;
    if (there) { closed.push(c); await T.show(there); CC.toast('This file is open. Close it first.'); return false; }
    return enter(make(c.kind, { title: c.title, path: c.p.path || null, src: c.src, mark: c.mark, dirty: !!c.p.dirty, work: c.work || !!c.p.dirty }), c.p, c.at);
  };
  T.menuFor = (t) => [
    ...(T.windows() ? [['Move to new window', () => T.toNewWindow(t)]] : []),
    ...(visitor() ? [] : [['Duplicate tab', () => T.copy(t)]]),
    ...(T.canReopen() ? [['Reopen closed tab', () => T.reopen()]] : []), null,
    ['Close tab', () => T.close(t)],
    ...(T.list.length > 1 ? [['Close the other tabs', () => T.closeOthers(t)]] : [])];

  // ---------- windows (2.10) ----------
  // Each window of the app is an editor of its own, with its own tabs and its own safety copies (kept under the
  // window's name in the app's storage, see CC.store). A project changes window like this: its safety copy is
  // written under the other window's name first, and only then is it taken off this window's list. If the app
  // stopped in between, the project would be in both windows, never in neither.
  T.windows = () => !!window.EPIC_WINDOWS && CC.Host.kind === 'mac';
  const untouched = (t) => t.fresh && !t.dirty && !t.work && !t.path && !t.src;
  const entryOf = (t) => ({ id: t.id, kind: t.kind, title: t.title, path: t.path, src: t.src, mark: t.mark, dirty: t.dirty, work: t.work, fresh: false, assets: t.kind === 'design' ? t.assets.slice() : [] });
  // the tab leaves the editor: a neighbour of its kind comes forward, or the editor is left holding an empty project
  const aside = async (t) => {
    if (T.live[t.kind] !== t) return true;
    const i = T.list.indexOf(t), wasActive = T.active() === t, mode = UI().mode;
    let same = null;
    for (let d = 0; d < T.list.length && !same; d++) same = [T.list[i + 1 + d], T.list[i - 1 - d]].find((x) => x && x.kind === t.kind) || null;
    if (same) { if (!(await T.show(same))) return false; if (!wasActive && UI().mode !== mode) UI().setMode(mode); }
    else { park(t); await blankOut(t.kind); }
    return T.live[t.kind] !== t;
  };
  // Puts the tab's project under the window named win and takes it off this window. Gives back what the other
  // window needs to list it, or null when it could not be done (the tab then stays here, untouched).
  T.send = async (t, win) => {
    if (busy) await turn();
    if (!t || busy || !T.list.includes(t) || typeof win !== 'string' || win === CC.WIN || CC.store.retired) return null;
    T.sync();
    if (!(await aside(t)) || busy) return null;
    busy = true;
    try {
      await t.io;
      if (!t.stored && t.parked) { keep(t); await t.io; }
      const S = CC.store, r = await S.get('tab:' + t.id);
      if (!r || !r.doc) return null;
      const e = entryOf(t);
      for (const id of e.assets) { const src = await S.get('asset:' + id); if (src) await S.raw.set(S.keyFor(win, 'asset:' + id), src); }
      await S.raw.set(S.keyFor(win, 'tab:' + t.id), r);
      T.list.splice(T.list.indexOf(t), 1);
      forget(t);
      E().prune();
      return e;
    } catch (err) { console.error(err); return null; } finally { busy = false; sig = ''; T.sync(); }
  };
  // Projects that another window put under this window's name join the tabs here; the last one comes to the front.
  T.adopt = async (entries, note) => {
    if (!T.ready || !Array.isArray(entries)) return 0;
    let last = null, count = 0;
    for (const r of entries) {
      if (!r || !r.id || !/^(design|write)$/.test(r.kind) || T.list.some((x) => x.id === String(r.id))) continue;
      const t = make(r.kind, { id: String(r.id), title: r.title || '', path: r.path || null, src: r.src || null, mark: r.mark || '', dirty: !!r.dirty, work: !!r.work, fresh: false, assets: Array.isArray(r.assets) ? r.assets : [], stored: true, used: ++clock });
      if (t.kind === 'design') UI().safety.use('tab:' + t.id, t.assets);
      T.list.push(t); last = t; count++;
    }
    if (!last) return 0;
    // an empty starter that was only there because the window had nothing else steps out
    for (const x of T.list.filter((y) => y !== last && untouched(y) && T.live[y.kind] !== y)) { T.list.splice(T.list.indexOf(x), 1); forget(x); }
    sig = ''; T.sync();
    try { await saveIndexNow(); } catch (e) { /* written again with the next change */ }
    await T.show(last);
    if (note) CC.toast(note, 6000);
    return count;
  };
  // One tab gets a window of its own.
  T.toNewWindow = async (t, front) => {
    t = t || T.active();
    if (!t || !T.windows()) return false;
    T.sync();
    if (T.list.length < 2) { CC.toast('This project already has a window to itself.'); return false; }
    let win = null;
    try { win = await CC.Host.call('newWindowId', {}); } catch (e) { win = null; }
    const e = win ? await T.send(t, win) : null;
    if (!e) { CC.toast('That project could not be moved.', 5000); return false; }
    try {
      await CC.store.raw.set(CC.store.keyFor(win, 'tabs'), { v: 1, mode: e.kind, live: { design: null, write: null }, list: [e] });
      await CC.Host.call('openWindow', { id: win, front: front !== false });
    } catch (err) {
      // the window did not open: the project comes straight back here
      console.error(err);
      for (const id of e.assets) { const src = await CC.store.raw.get(CC.store.keyFor(win, 'asset:' + id)); if (src) await CC.store.set('asset:' + id, src); }
      await CC.store.set('tab:' + e.id, await CC.store.raw.get(CC.store.keyFor(win, 'tab:' + e.id)));
      await CC.store.wipe(win);
      await T.adopt([e]);
      return false;
    }
    return true;
  };
  // Every tab gets a window of its own (the one in front keeps this window).
  // (only: just this window's tabs; without it every other window is asked to do the same - 2.10.1)
  T.spread = async (only) => {
    if (!T.windows()) return 0;
    T.sync();
    const act = T.active();
    let made = 0;
    for (const t of T.list.filter((x) => x !== act && !untouched(x))) if (await T.toNewWindow(t, false)) made++;
    if (only === true) return made;
    try { made += (await CC.Host.call('spreadOthers', {})) || 0; } catch (e) { /* the other windows stay as they are */ }
    if (!made) CC.toast('Every project already has a window to itself.');
    return made;
  };
  // Every other window closes and its projects become tabs here.
  T.gather = async () => {
    if (!T.windows()) return 0;
    let got = [];
    try { got = (await CC.Host.call('gatherWindows', {})) || []; } catch (e) { got = []; }
    return T.adopt(got);
  };
  T.newWindow = async () => { if (T.windows()) { try { await CC.Host.call('openWindow', { front: true }); } catch (e) { console.error(e); } } };
  // This window is closing while others stay open (all: or it is being merged into another). Projects with a file are
  // brought up to date; those whose changes are in no file (or every project, with all) move to the window named win.
  // When that went well, this window's part of the storage is emptied.
  T.leave = async (win, all) => {
    if (!T.ready) return { tabs: [], ok: false };
    try { if (window.EpicBeforeQuit) await window.EpicBeforeQuit(); } catch (e) { /* the safety copies made so far stay */ }
    if (E().editing) E().stopEdit();
    T.sync();
    const out = [];
    let ok = true;
    for (const t of T.list.slice()) {
      take(t);
      if (untouched(t) || !(all || t.dirty || (t.work && !t.path))) continue;
      const e = await T.send(t, win);
      if (e) out.push(e); else ok = false;
    }
    if (ok) { CC.store.retire(); await CC.store.wipe(CC.WIN); }
    return { tabs: out, ok };
  };
  // Is this file open here? (the desktop app asks every window before it decides where a file from the file manager goes)
  T.has = (path) => !!path && T.list.some((x) => x.path === path || x.src === path);
  T.empty = () => T.list.every(untouched);

  // Quitting: parked projects that have a file are saved; one that was changed and never saved comes to the front,
  // so the app's "save before closing?" question is about what is on screen. Every tab is in the storage either way.
  T.beforeQuit = async () => {
    if (!T.ready) return;
    if (CC.Share) await CC.Share.catchUp();
    T.sync();
    for (const t of T.list) {
      if (T.live[t.kind] === t || !t.dirty || !t.path || !CC.Host.kind || (t.kind === 'design' && UI().prefs.autoSave === false)) continue;
      try {
        const p = t.parked || (await fetchBack(t));
        if (!p) continue;
        await CC.Save.toPath(t.path, t.kind === 'design' ? CC.X.designFile(p.doc) : JSON.stringify(p.doc));
        p.dirty = false; t.dirty = false; if (!t.parked) t.parked = p;
        keep(t);
      } catch (e) { /* stays marked as changed; its safety copy is kept */ }
    }
    // both live projects as well, before the list of tabs is written: the list then says truly what is in its file
    for (const kind of ['design', 'write']) {
      const o = T.live[kind];
      if (!o || !o.dirty || !o.path || !CC.Host.kind) continue;
      try {
        if (kind === 'write') await W().quitState();
        else if (UI().prefs.autoSave !== false) { await CC.Save.toPath(o.path, CC.X.designFile(E().doc)); UI().dirty = false; }
      } catch (e) { /* as above */ }
    }
    T.sync();
    const act = T.active();
    if (!(act && act.dirty && !act.path)) { const u = T.list.find((t) => t.dirty && !t.path); if (u) await T.show(u); }
    try { await UI().saveAuto(); if (W() && W().flush) await W().flush(); await Promise.all(T.list.map((t) => t.io)); T.sync(); await saveIndexNow(); } catch (e) { /* the copies made so far stay */ }
  };

  // ---------- a fresh start (2.13) ----------
  // The app always starts on Home with nothing open. What was open the last time is put away first: a project that is
  // safe in its file is simply closed, and anything with work that is in no file is kept, one record each, until the
  // person opens it or throws it away. The kept records belong to no window, so no window that closes can take them.
  const RAW = () => CC.store.raw;
  let keptQ = Promise.resolve();
  T.fresh = false;              // this page is the first one since the app was started
  T.kept = async () => { const a = await RAW().get('kept-work'); return Array.isArray(a) ? a.filter((k) => k && k.id) : []; };
  const changeKept = (fn) => { const p = keptQ.then(async () => RAW().set('kept-work', fn(await T.kept()))); keptQ = p.catch(() => {}); return p; };
  const picsOf = (json) => { try { return Object.entries(JSON.parse(json).assets || {}).filter(([, a]) => a && a.stored).map(([id]) => id); } catch (e) { return []; } };
  const isWork = (r) => !!(r.dirty || (!r.path && (r.work || (!r.fresh && !r.src))));
  const putAway = async (win) => {
    const raw = RAW(), key = (k) => CC.store.keyFor(win, k), list = [], gone = [];
    const idx = await raw.get(key('tabs')), auto = await raw.get(key('autosave')), autoW = await raw.get(key('autosave-write')), sheets = await raw.get(key('sheet-open'));
    if (!idx && !auto && !autoW && !sheets) return null;
    let lost = 0;
    // work whose copy could not be read now: the list says where it is, its copy is not cleared, and opening it reads again
    const point = async (r, k) => { lost++; await raw.set('kept:' + r.id, { at: key(k), win }); list.push({ id: r.id, kind: r.kind, title: r.title || '', path: r.path || null, src: r.src || null, mark: r.mark || '', dirty: true, work: true, assets: [], t: Date.now() }); };
    const put = async (r, rec) => {
      const pics = {};
      if (r.kind === 'design') for (const id of picsOf(rec.doc)) { const src = await raw.get(key('asset:' + id)); if (src) pics[id] = src; }
      await raw.set('kept:' + r.id, { rec, pics });
      list.push({ id: r.id, kind: r.kind, title: r.title || '', path: r.path || null, src: r.src || null, mark: r.mark || '', dirty: !!r.dirty, work: !!r.work, assets: Object.keys(pics), t: rec.t || Date.now() });
    };
    if (idx && Array.isArray(idx.list)) {
      for (const r of idx.list) {
        if (!r || !r.id || !/^(design|write)$/.test(r.kind)) continue;
        if (!isWork(r)) { gone.push('tab:' + r.id); continue; }
        const live = idx.live && idx.live[r.kind] === r.id, a = r.kind === 'design' ? auto : autoW;
        const rec = live && a && a.doc ? { kind: r.kind, doc: a.doc, path: a.path || null, dirty: !!r.dirty, page: null, t: a.t } : await raw.get(key('tab:' + r.id));
        if (rec && rec.doc) { await put(r, rec); gone.push('tab:' + r.id); } else await point(r, 'tab:' + r.id);
      }
    } else {   // storage of a version without tabs
      if (auto && auto.doc) { let title = ''; try { title = JSON.parse(auto.doc).title || ''; } catch (e) { /* no title */ } await put({ id: uid(), kind: 'design', title, path: auto.path, work: true }, { kind: 'design', doc: auto.doc, path: auto.path || null, dirty: false, page: null, t: auto.t }); }
      const words = autoW && autoW.doc ? String(autoW.doc.html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, '') : '';
      if (words && words !== 'UntitleddocumentStartwritinghere…') await put({ id: uid(), kind: 'write', title: autoW.doc.title, path: autoW.path, work: true }, { kind: 'write', doc: autoW.doc, path: autoW.path || null, dirty: false });
    }
    for (const id of (sheets && sheets.ids) || []) {
      const rec = await raw.get(key('sheet:' + id));
      if (!rec || !rec.json) { await point({ id, kind: 'sheet', title: sheets.names && sheets.names[id] }, 'sheet:' + id); continue; }
      gone.push('sheet:' + id);
      if (rec.changed) await put({ id, kind: 'sheet', title: (sheets.names && sheets.names[id]) || rec.json.name, path: rec.path, dirty: true }, rec);
    }
    // everything is copied and on the list before anything is cleared
    if (list.length) await changeKept((a) => [...list, ...a.filter((k) => !list.some((x) => x.id === k.id))]);
    if (win) await raw.del(key('tabs')); else await raw.set('tabs', { v: 1, mode: 'design', live: { design: null, write: null }, list: [] });
    for (const k of ['autosave', 'autosave-assets', 'autosave-write', 'sheet-open', ...gone]) await raw.del(key(k));
    if (lost) return list.length;   // its pictures are not known, so none are cleared
    const used = new Set();
    for (const k of await raw.keys(key('tab:'), key('tab:\uffff'))) { const r = await raw.get(k); if (r && r.kind === 'design') for (const id of picsOf(r.doc)) used.add(key('asset:' + id)); }
    for (const k of await raw.keys(key('asset:'), key('asset:\uffff'))) if (!used.has(k)) await raw.del(k);
    return list.length;
  };
  // Asked once while the page loads, in the first window. True: this window starts on Home with nothing open.
  // (Every start of the Mac app has its own EPIC_RUN, so a page that only loads again goes on with its tabs.)
  T.launch = async () => {
    const run = window.EPIC_RUN || '';
    const seen = run ? (await RAW().get('epic-run')) === run : !!sessionStorage.getItem('epic-run');
    if (seen) { const x = await T.index(); return !!x && !x.list.length; }
    T.fresh = true;
    const wins = new Set(['']);
    for (const k of await RAW().keys('w', 'x')) { const m = /^(w[0-9a-z]{1,12})\//.exec(k); if (m) wins.add(m[1]); }
    let had = (await T.kept()).length > 0;
    for (const w of wins) if ((await putAway(w)) !== null) had = true;
    if (run) await RAW().set('epic-run', run); else sessionStorage.setItem('epic-run', '1');
    return had;
  };
  // One kept project is opened again, still marked as not saved. It leaves the list only when it is really back.
  T.openKept = async (id) => {
    const k = (await T.kept()).find((x) => x.id === id), box = k && (await RAW().get('kept:' + id));
    if (box && box.at) {
      box.rec = await RAW().get(box.at); box.pics = {};
      if (box.rec && k.kind === 'design') for (const pic of picsOf(box.rec.doc)) { const src = await RAW().get(CC.store.keyFor(box.win, 'asset:' + pic)); if (src) box.pics[pic] = src; }
      k.assets = Object.keys(box.pics);
    }
    if (!box || !box.rec) { CC.toast('That project could not be brought back.', 5000); return false; }
    const key = (s) => CC.store.keyFor(CC.WIN, s);
    try {
      if (k.kind === 'sheet') {
        if (!CC.Sheet) return false;
        await CC.Sheet.close();
        await RAW().set(key('sheet:' + id), box.rec);
        const o = (await RAW().get(key('sheet-open'))) || { ids: [], names: {} };
        await RAW().set(key('sheet-open'), { ids: [...(o.ids || []).filter((x) => x !== id), id], front: id, names: Object.assign({}, o.names, { [id]: k.title }) });
      } else {
        for (const [pic, src] of Object.entries(box.pics || {})) await RAW().set(key('asset:' + pic), src);
        await RAW().set(key('tab:' + id), box.rec);
        await T.adopt([k]);
        const t = T.list.find((x) => x.id === id);
        if (!t || T.live[t.kind] !== t) return false;
        stepOut(t);
        if (t.kind === 'write') await W().flush(); else await UI().saveAuto();
        T.sync(); await saveIndexNow();
      }
      await T.dropKept(id, true);
      return true;
    } catch (e) { console.error(e); CC.toast('That project could not be brought back.', 5000); return false; }
  };
  T.dropKept = async (id, opened) => {
    const box = await RAW().get('kept:' + id), mine = ['tab:', 'sheet:'].map((s) => CC.store.keyFor(CC.WIN, s + id));
    await changeKept((a) => a.filter((k) => k.id !== id));
    if (box && box.at && !(opened && mine.includes(box.at))) await RAW().del(box.at);
    await RAW().del('kept:' + id);
  };
  // Home was closed with nothing open: the editor behind it gets an empty tab, which steps out for the first real project.
  T.ensure = () => {
    if (!T.ready || T.list.length) return;
    const kind = UI().mode === 'write' && read('write') ? 'write' : 'design', t = make(kind, { fresh: true, starter: true, used: ++clock });
    T.list.push(t); T.live[kind] = t; T.sync();
  };
  const stepOut = (t) => {
    for (const x of T.list.filter((y) => y !== t && y.starter)) {
      take(x);
      if (!untouched(x)) continue;
      T.list.splice(T.list.indexOf(x), 1);
      if (T.live[x.kind] === x) T.live[x.kind] = null;
      forget(x);
    }
  };

  // Start-up: the tabs of last time. o says what the editors loaded: { design, sample, write, writeText },
  // or { home } when nothing is to be open.
  T.start = async (idx, o) => {
    bar = document.getElementById('tabs');
    const use = UI().safety.use;
    if (idx && idx.list && idx.list.length) {
      for (const r of idx.list) {
        if (!r || !r.id || !/^(design|write)$/.test(r.kind)) continue;
        const t = make(r.kind, { id: String(r.id), title: r.title || '', path: r.path || null, src: r.src || null, mark: r.mark || '', dirty: !!r.dirty, work: !!r.work, fresh: !!r.fresh, assets: Array.isArray(r.assets) ? r.assets : [] });
        if (idx.live && idx.live[r.kind] === r.id) {
          if (!o[r.kind]) continue;               // its safety copy is gone
          T.live[r.kind] = t; t.assets = [];
          // The app stopped before these changes were in the project's file (a crash, a forced restart): they came back
          // from the safety copy, and the project says that it has changes, so closing or quitting saves them.
          if (r.dirty && r.path) { if (r.kind === 'design') UI().dirty = true; else W().markDirty(); }
        } else { t.stored = true; if (r.kind === 'design') use('tab:' + t.id, t.assets); }
        T.list.push(t);
      }
    } else {
      if (o.design) { const t = make('design', { fresh: !!o.sample, work: !o.sample }); T.list.push(t); T.live.design = t; }
      if (o.write && o.writeText) { const t = make('write', { work: true }); T.list.push(t); T.live.write = t; }
    }
    if (o.home) sig = null;   // no tab at all, but the + is drawn
    else if (!T.list.length) { const t = make('design', { fresh: true }); T.list.push(t); T.live.design = t; }
    T.ready = true;
    if (T.windows()) {
      (UI().menuMore.View = UI().menuMore.View || []).push(() => [['New window', () => T.newWindow()], ['Move this tab to a new window', () => T.toNewWindow()],
        ['Every tab in its own window', () => T.spread()], ['Bring all windows together', () => T.gather()]]);
    }
    if (idx && idx.mode === 'write' && T.live.write) UI().setMode('write');
    else if (!T.live.design && T.live.write) UI().setMode('write');
    else if (!T.live.design) await T.show(T.list[0]);
    T.sync();
  };

  // for tests
  T._ = { get restoring() { return restoring; }, get incoming() { return incoming; }, make, park, keep, trim, KEEP, untouched };
  return T;
})();
