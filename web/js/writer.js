'use strict';
// Write mode: a word processor inside EPIC PDF. Styles, fonts, lists, tables,
// pictures, links, page setup, find & replace, word count, outline, writing checks,
// read aloud, focus & typewriter modes, goals and sprints, typing shortcuts, smart
// punctuation, snapshots, starter documents, callouts, citations, and .docx / PDF /
// HTML / Markdown / text in and out.

CC.W = (() => {
  const W = {};
  const el = CC.el, $ = CC.$;
  let root, sheet, body, doc = null, path = null, dirty = false, zoom = 1;

  const PAPER = { letter: [816, 1056, 'US Letter'], a4: [794, 1123, 'A4'], legal: [816, 1344, 'US Legal'], a5: [559, 794, 'A5'] };
  const MARGINS = { normal: [96, 'Normal (1 in)'], narrow: [48, 'Narrow (0.5 in)'], moderate: [72, 'Moderate (0.75 in)'], wide: [144, 'Wide (1.5 in)'] };
  const blank = () => ({ format: 'epic-pdf-writer', version: 1, id: CC.uid('d'), goal: 0, sources: [], title: 'Untitled document', html: '<h1>Untitled document</h1><p>Start writing here…</p>', page: { size: 'letter', margin: 'normal', landscape: false, columns: 1, header: '', footer: '', pageNumbers: true } });

  // ---------- commands ----------
  const ex = (c, v = null) => {
    if (CC.Share && ((c === 'undo' && CC.Share.undoIn('write')) || (c === 'redo' && CC.Share.redoIn('write')))) return;   // shared: only what was done here goes back
    if ((c === 'undo' || c === 'redo') && pageStep(c)) return;
    const was = c === 'undo' || c === 'redo' ? body.innerHTML : null;
    body.focus(); document.execCommand('styleWithCSS', false, true); document.execCommand(c, false, v);
    if (was !== null && was === body.innerHTML && pageStep(c, true)) return;   // no words left to take back: the page settings are next
    changed(); };

  // Undo for the page settings (paper, margins, columns, header, footer, numbers). The browser only remembers what
  // happens to the words, so every change of the settings is kept here with the words as they stood at that moment:
  // once undo has brought the words back to that point, the settings are the next thing to go back.
  let pageWas = '', pageUndo = [], pageRedo = [], pageBusy = false;
  const pageReset = () => { pageWas = JSON.stringify(doc.page); pageUndo = []; pageRedo = []; };
  const pageNote = () => {
    if (pageBusy) return;
    const now = JSON.stringify(doc.page);
    if (now === pageWas) return;
    if (!(CC.Share && CC.Share.on)) {
      const last = pageUndo[pageUndo.length - 1], a = JSON.parse(pageWas), b = JSON.parse(now);
      const what = Object.keys({ ...a, ...b }).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort().join();
      if (last && last.what === what && last.html === doc.html && Date.now() - last.at < 1000) { last.after = now; last.at = Date.now(); }   // a header being typed is one step
      else pageUndo.push({ what, before: pageWas, after: now, html: doc.html, at: Date.now() });
      if (pageUndo.length > 100) pageUndo.shift();
      pageRedo = [];
    }
    pageWas = now;
  };
  // A change made to the paragraphs themselves (a picture moved beside the text, a section carried elsewhere) is not
  // known to the browser's own undo, so the words before and after it are kept in the same row as the settings.
  // Only the paragraphs that differ are put back: the browser can still undo typing in all the others.
  const putWords = (html) => {
    const box = document.createElement('div'); box.innerHTML = html;
    const now = [...body.childNodes], to = [...box.childNodes], as = (n) => (n.nodeType === 1 ? n.outerHTML : n.data);
    let a = 0, z = 0;
    while (a < now.length && a < to.length && as(now[a]) === as(to[a])) a++;
    while (z < now.length - a && z < to.length - a && as(now[now.length - 1 - z]) === as(to[to.length - 1 - z])) z++;
    const after = now[now.length - z] || null, first = to[a];
    now.slice(a, now.length - z).forEach((n) => n.remove());
    to.slice(a, to.length - z).forEach((n) => body.insertBefore(n, after));
    if (first && first.isConnected && first.nodeType === 1) { const r = document.createRange(); r.selectNodeContents(first); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  };
  let held = null;   // the page as it was just before the picture frame changes it, so that Undo knows the way back
  const stepFrom = (before, key) => {
    if (CC.Share && CC.Share.on) return;   // while sharing, each person's own undo already keeps this
    const after = cleanHTML(); if (after === before) return;
    // the same kind of change going on at once (typing a word, holding Backspace) is one step back
    const l = pageUndo[pageUndo.length - 1];
    if (key && l && l.key === key && l.after === before && Date.now() - l.when < 1200) { l.after = after; l.when = Date.now(); pageRedo = []; return; }
    pageUndo.push({ words: true, before, after, at: 0, key, when: Date.now() }); pageRedo = [];
    if (pageUndo.length > 100) pageUndo.shift();
  };
  const step = (fn, key) => { held = null; const before = cleanHTML(); fn(); changed(); stepFrom(before, key); };
  // words put in by a command (a fix, Replace, capitals): proposed instead of done while Suggest mode is on
  const suggesting = () => !!(CC.WSuggest && CC.WSuggest.on);
  const typeIn = (t) => (suggesting() ? (CC.WSuggest.put(t), true) : t ? document.execCommand('insertText', false, t) : document.execCommand('delete'));
  const plainText = () => (CC.WSuggest ? CC.WSuggest.text() : body.innerText || '');
  const pageNext = (c, any) => { const l = c === 'undo' ? pageUndo : pageRedo, s = l[l.length - 1]; if (!doc || !s || (CC.Share && CC.Share.on)) return null;
    return s.words ? ((c === 'undo' ? s.after : s.before) === cleanHTML() ? s : null) : any || s.html === cleanHTML() ? s : null; };
  const pageStep = (c, any) => {
    const s = pageNext(c, any); if (!s) return false;
    (c === 'undo' ? pageUndo : pageRedo).pop(); (c === 'undo' ? pageRedo : pageUndo).push({ ...s, at: 0 });
    if (s.words) { putWords(c === 'undo' ? s.before : s.after); changed(); return true; }
    const to = JSON.parse(c === 'undo' ? s.before : s.after);
    Object.keys(doc.page).forEach((k) => delete doc.page[k]); Object.assign(doc.page, to);
    pageBusy = true;
    try { applyPage(); ribbon(); renderSide(); changed(); } finally { pageBusy = false; }
    pageWas = JSON.stringify(doc.page);
    return true;
  };
  W.cmd = (c) => ex(c);
  W.toggleChecks = () => { sideTab = 'check'; foldSide(false); runCheck(); renderSide(); };
  const wrapSelection = (style) => {
    body.focus();
    // nothing selected: the paragraph the cursor is in takes the change (typing then carries on in it)
    if (getSelection().isCollapsed) { const bs = blocksHere(); if (bs.length) { bs.forEach((b) => { Object.assign(b.style, style); b.querySelectorAll('span[style]').forEach((sp) => { for (const k of Object.keys(style)) sp.style[k] = ''; }); }); changed(); return; } }
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    body.querySelectorAll('font[size="7"]').forEach((f) => {
      const s = document.createElement('span');
      Object.assign(s.style, style);
      while (f.firstChild) s.appendChild(f.firstChild);
      f.replaceWith(s);
    });
    changed();
  };
  const block = (tag) => { ex('formatBlock', tag); };
  const insertHTML = (h) => ex('insertHTML', h);
  // Where the cursor or selection is now, and a way to put it back once a question has been answered (the question's
  // own box takes the cursor). Gives false when another document has come into the editor meanwhile.
  const keepPlace = () => {
    const s = getSelection(), r = s.rangeCount && body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, d = doc;
    return () => { if (doc !== d) return false; body.focus({ preventScroll: true }); if (r) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); } return true; };
  };
  const ask = async (title, value) => { const back = keepPlace(), v = await CC.UI.prompt(title, value); return back() ? v : null; };
  const addLink = async () => {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !body.contains(s.anchorNode)) { CC.toast('Select the words that should become the link first.'); return; }
    let u = ((await ask('Link address', 'https://')) || '').trim();
    if (!u || /^https?:\/\/$/i.test(u)) return;
    if (!/^(https?:|mailto:)/i.test(u)) u = (/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(u) ? 'mailto:' : 'https://') + u;
    ex('createLink', u);
  };
  const currentBlock = () => {
    const s = getSelection();
    if (!s.rangeCount) return null;
    let n = s.anchorNode;
    while (n && n !== body && !(n.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE|PRE|TD|TH|DIV)$/.test(n.tagName))) n = n.parentNode;
    return n && n !== body ? n : null;
  };
  const closest = (tag) => { const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null; while (n && n !== body) { if (n.nodeType === 1 && n.tagName === tag) return n; n = n.parentNode; } return null; };

  const cleanHTML = () => body.innerHTML.replace(/ data-wcur=""/g, '');
  const prefs = () => CC.UI.prefs;

  // ---------- tables ----------
  const tableHTML = (r, c) => `<table class="wt"><tbody>${Array.from({ length: r }, (_, i) => `<tr>${Array.from({ length: c }, () => (i === 0 ? '<th><br></th>' : '<td><br></td>')).join('')}</tr>`).join('')}</tbody></table><p><br></p>`;
  // Where every cell of a table sits once merged cells are counted: { cell, row, col, span }, a tall cell once.
  const cellMap = (table) => {
    const out = [], taken = [];
    [...table.rows].forEach((r, y) => {
      taken[y] = taken[y] || [];
      let x = 0;
      for (const c of r.cells) {
        while (taken[y][x]) x++;
        const span = c.colSpan || 1, tall = c.rowSpan || 1;
        for (let j = 0; j < tall; j++) for (let i = 0; i < span; i++) (taken[y + j] = taken[y + j] || [])[x + i] = true;
        out.push({ cell: c, row: y, col: x, span });
        x += span;
      }
    });
    return out;
  };
  const columnOp = (table, cell, add) => {
    const map = cellMap(table), here = map.find((m) => m.cell === cell), cols = Math.max(...map.map((m) => m.col + m.span));
    if (!add && cols < 2) return table.remove();
    const colEls = [...table.children].filter((k) => k.tagName === 'COLGROUP').flatMap((k) => [...k.children]), whole = colEls.length === cols;
    if (add) {
      const at = here.col + here.span;   // the new column starts here
      const wide = map.filter((m) => m.col < at && m.col + m.span > at), tall = new Set();
      for (const m of wide) { m.cell.colSpan = m.span + 1; for (let j = 0; j < (m.cell.rowSpan || 1); j++) tall.add(m.row + j); }
      [...table.rows].forEach((r, y) => {
        if (tall.has(y)) return;   // a merged cell already covers the new column in this row
        const mine = map.filter((m) => m.row === y), left = mine.filter((m) => m.col + m.span <= at).pop();
        const c = document.createElement((left || mine[0] || here).cell.tagName === 'TH' ? 'th' : 'td'); c.innerHTML = '<br>';
        if (left) left.cell.after(c); else r.insertBefore(c, r.firstChild);
      });
      if (whole) colEls[at - 1].after(colEls[at - 1].cloneNode(false));
    } else {
      const at = here.col;
      for (const m of map) if (m.col <= at && m.col + m.span > at) { if (m.span > 1) m.cell.colSpan = m.span - 1; else m.cell.remove(); }
      if (whole) colEls[at].remove();
    }
  };
  const tableOp = (op) => {
    const cell = closest('TD') || closest('TH');
    if (!cell) return CC.toast('Click inside a table first.');
    const tr = cell.parentNode, table = tr.closest('table');
    if (op === 'row+') { const n = tr.cloneNode(true); n.querySelectorAll('td,th').forEach((c) => { const d = document.createElement('td'); d.innerHTML = '<br>'; c.replaceWith(d); }); tr.after(n); }
    if (op === 'row-') { if (table.rows.length > 1) tr.remove(); else table.remove(); }
    if (op === 'col+' || op === 'col-') columnOp(table, cell, op === 'col+');
    if (op === 'del') table.remove();
    if (op === 'shade') cell.style.background = cell.style.background ? '' : '#f1eefb';
    changed();
  };

  // ---------- writing checks (own rules + system spelling on the page) ----------
  // A block's own words: in a list item that holds a smaller list (or a cell that holds paragraphs) the words of the
  // blocks inside it belong to those blocks, not to it.
  const BLK = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th,pre';
  const textNodesOf = (blockEl) => { const nested = !!blockEl.querySelector(BLK), w = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT); const out = []; let n; while ((n = w.nextNode())) if (!nested || n.parentElement.closest(BLK) === blockEl) out.push(n); return out; };
  const textOf = (blockEl) => (blockEl.querySelector(BLK) ? textNodesOf(blockEl).map((t) => t.data).join('') : blockEl.textContent);
  const rangeFor = (blockEl, start, end) => {
    const r = document.createRange();
    let pos = 0, setS = false;
    for (const t of textNodesOf(blockEl)) {
      const len = t.data.length;
      if (!setS && start <= pos + len) { r.setStart(t, start - pos); setS = true; }
      // a stretch that runs across a block inside this one (words before and after a smaller list) is left alone
      if (setS && end <= pos + len) { r.setEnd(t, end - pos); return r.startContainer !== t && blockEl.querySelector(BLK) && r.cloneContents().querySelector(BLK) ? null : r; }
      pos += len;
    }
    return null;
  };
  // (code: true also gives the Code paragraphs, which the writing check leaves alone)
  const blocks = (code) => [...body.querySelectorAll(BLK)].filter((b) => (code || b.tagName !== 'PRE') && (!b.querySelector(BLK) || textOf(b).trim()));
  let issues = [];
  // Words the owner told the checker to leave alone: for good ("my words", kept with the app's settings)
  // or only in this document (kept in the document).
  const myWords = () => (CC.UI.prefs.dict || (CC.UI.prefs.dict = []));
  const skipWord = (w) => { const k = w.toLowerCase(); return myWords().includes(k) || ((doc && doc.ignore) || []).includes(k); };
  const learnWord = (w, everywhere) => {
    const k = w.toLowerCase();
    if (everywhere) { if (!myWords().includes(k)) myWords().push(k); CC.store.set('prefs', CC.UI.prefs); } else { doc.ignore = doc.ignore || []; if (!doc.ignore.includes(k)) doc.ignore.push(k); changed(); }
    runCheck();
  };
  // The system's own spelling and grammar checker (the Mac app has one), asked once per paragraph and remembered.
  const sysSeen = new Map();
  let checkRun = 0;
  const sysIssues = (b, t, own) => {
    const out = [];
    for (const f of sysSeen.get(t) || []) {
      const start = f.start, end = f.start + f.len, word = t.slice(start, end);
      if (end <= start || own.some((o) => start < o.end && end > o.start) || out.some((o) => start < o.end && end > o.start)) continue;
      if (f.kind === 'spelling') {
        if (skipWord(word) || /\d/.test(word) || (word.length > 1 && word === word.toUpperCase()) || /[@/\\]|\.\w/.test(t.slice(Math.max(0, start - 1), end + 1))) continue;
        out.push({ block: b, text: t, start, end, msg: 'Possible spelling mistake.', fix: (f.guesses || []).slice(0, 4), kind: 'spelling', word });
      } else out.push({ block: b, text: t, start, end, msg: f.msg || 'Grammar', fix: (f.guesses || []).slice(0, 3), kind: 'grammar' });
    }
    return out;
  };
  // The built-in checker reads each paragraph once and remembers what it found, so a pause in typing only
  // re-reads the paragraph that changed, not the whole document.
  const ownSeen = new Map();
  const ownCheck = (t) => {
    const formal = !!CC.UI.prefs.formal, key = (formal ? 'F' : 'N') + t;
    let r = ownSeen.get(key);
    if (!r) { if (ownSeen.size > 5000) ownSeen.clear(); r = CC.Grammar.check(t, null, { formal }); ownSeen.set(key, r); }
    return r;
  };
  const gather = () => {
    issues = [];
    for (const b of blocks()) {
      const t = textOf(b);
      if (!t.trim()) continue;
      const own = ownCheck(t).filter((i) => !(i.kind === 'spelling' && skipWord(t.slice(i.start, i.end))));
      for (const i of own) issues.push(Object.assign({ block: b, text: t, word: i.kind === 'spelling' ? t.slice(i.start, i.end) : null }, i));
      for (const i of sysIssues(b, t, own)) issues.push(i);
    }
    // words that are to be taken out are not checked
    if (CC.WSuggest && body.querySelector('del.sg')) issues = issues.filter((i) => { const r = rangeFor(i.block, i.start, i.end); return !r || !CC.WSuggest.gone(r); });
    const order = new Map(blocks().map((b, i) => [b, i]));
    issues.sort((x, y) => (order.get(x.block) - order.get(y.block)) || (x.start - y.start));
  };
  const runCheck = CC.debounce(async () => {
    const mine = ++checkRun;
    if (CC.UI.prefs.check === false) { issues = []; paintHighlights(); renderSide(); return; }
    gather(); paintHighlights(); renderSide();
    if (!CC.Host.kind || !CC.Host.has('spell')) return;
    // The system's checker is asked a few paragraphs at a time, the ones on screen first, so a long document never
    // holds up typing, saving or exporting while it is read through.
    const wrap = $('.w-wrap', root), mid = wrap ? wrap.scrollTop + wrap.clientHeight / 2 : 0, zoomK = sheet && sheet.offsetHeight ? sheet.getBoundingClientRect().height / sheet.offsetHeight : 1;
    const seenNow = new Set(), ask = [];
    for (const b of blocks()) { const t = textOf(b); if (!t.trim() || sysSeen.has(t) || seenNow.has(t)) continue; seenNow.add(t); ask.push([Math.abs((b.offsetTop + sheet.offsetTop) * zoomK - mid), t]); }
    if (!ask.length) return;
    ask.sort((p, q) => p[0] - q[0]);
    if (sysSeen.size > 6000) sysSeen.clear();
    let many = true, n = 0;
    for (let i = 0; i < ask.length && i < 3000; ) {
      const part = []; let chars = 0;
      while (i < ask.length && part.length < 10 && chars < 6000) { part.push(ask[i][1]); chars += ask[i][1].length; i++; }
      let found = null;
      if (many) { try { found = await CC.Host.call('checkMany', { texts: part }); } catch (e) { found = null; } if (!Array.isArray(found)) many = false; }
      if (!many) { found = []; for (const t of part) found.push(await CC.Host.call('check', { text: t }).catch(() => [])); }
      part.forEach((t, k) => sysSeen.set(t, found[k] || []));
      if (mine !== checkRun) return;   // the text changed meanwhile: the newer pass carries on from what is known now
      if (n++ % 4 === 0 || i >= ask.length) { gather(); paintHighlights(); renderSide(); }
    }
  }, 500);
  const issueAt = (x, y) => {
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!r || !body.contains(r.startContainer)) return null;
    for (const i of issues) {
      if (!i.block.contains(r.startContainer) || textOf(i.block) !== i.text) continue;
      const ir = rangeFor(i.block, i.start, i.end);
      if (ir && ir.comparePoint(r.startContainer, r.startOffset) === 0) return i;
    }
    return null;
  };
  const issueMenu = (e) => {
    const i = issueAt(e.clientX, e.clientY);
    if (!i) return;
    e.preventDefault();
    const items = i.fix.map((f) => [f === '' ? 'Remove it' : f === ' ' ? 'One space' : `Change to “${f}”`, () => fixIssue(i, f)]);
    if (!items.length) items.push([i.msg, () => 0]);
    items.push(null);
    if (i.word) items.push(['Ignore in this document', () => learnWord(i.word, false)], ['Add to my words', () => learnWord(i.word, true)]);
    items.push(['Show in the Check list', () => { foldSide(false); sideTab = 'check'; renderSide(); }]);
    CC.UI.popMenu(e, items);
  };
  const fixAllClear = () => {
    let n = 0;
    for (const b of blocks()) {
      const list = issues.filter((i) => i.block === b && i.kind !== 'style' && i.fix.length === 1 && textOf(b) === i.text).sort((x, y) => y.start - x.start);
      for (const i of list) { const r = rangeFor(b, i.start, i.end); if (!r) continue; const s = getSelection(); s.removeAllRanges(); s.addRange(r); typeIn(i.fix[0]); n++; }
    }
    if (n) changed();
    CC.toast(n ? `Fixed ${n} ${n === 1 ? 'problem' : 'problems'}. Undo brings them back one at a time.` : 'Nothing with one clear answer to fix.');
    runCheck();
  };
  const paintHighlights = () => {
    if (!window.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
    const groups = { spelling: [], grammar: [], style: [] };
    for (const i of issues) { const r = rangeFor(i.block, i.start, i.end); if (r) groups[i.kind].push(r); }
    for (const k of Object.keys(groups)) CSS.highlights.set('kc-' + k, new Highlight(...groups[k]));
  };
  const fixIssue = (i, fix) => {
    if (textOf(i.block) !== i.text) return runCheck();
    const r = rangeFor(i.block, i.start, i.end);
    if (!r) return;
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    typeIn(fix);
    changed();
  };

  // ---------- side panel: outline / check / stats ----------
  let sideTab = 'outline', allWords = false;
  const stats = () => {
    const t = plainText();
    const words = (t.match(/[A-Za-zÀ-ÿ0-9'’-]+/g) || []).length;
    const sentences = (t.match(/[^.!?]+[.!?]+/g) || []).length || (words ? 1 : 0);
    const [, ph] = paperSize();
    const pages = pageStarts().length;
    return { words, chars: t.replace(/\n/g, '').length, charsNoSpace: t.replace(/\s/g, '').length, paras: blocks(true).filter((b) => textOf(b).trim()).length, sentences, pages, minutes: Math.max(1, Math.round(words / 230)), grade: words ? Math.max(1, Math.round(0.39 * (words / sentences) + 11.8 * (syll(t) / words) - 15.59)) : 0 };
  };
  const syll = (t) => (t.toLowerCase().match(/[aeiouy]+/g) || []).length;
  W.sides = [];   // more tabs for the side list, from other files: { key, label(), node, draw() }
  // the list beside the page can be folded away; asking for one of its tabs brings it back
  const foldSide = (on) => {
    const p = CC.UI.prefs;
    if (!!p.sideFold === !!on && root.classList.contains('side-off') === !!on) return;
    p.sideFold = !!on; CC.store.set('prefs', p);
    root.classList.toggle('side-off', !!on);
    const b = $('.w-unfold', root); if (b) b.classList.toggle('on', !on);
  };
  W.foldSide = foldSide;
  const sideSeg = () => el('div', { class: 'seg' }, [['outline', 'Outline'], ['check', `Check${issues.length ? ' (' + issues.length + ')' : ''}`], ['stats', 'Stats'], ...W.sides.map((x) => [x.key, x.label()])].map(([k, l]) => el('button', { class: sideTab === k ? 'on' : '', onclick: () => { sideTab = k; renderSide(); } }, l)).concat(el('button', { class: 'w-fold', title: 'Fold this list away', 'aria-label': 'Fold this list away', onclick: () => foldSide(true) }, '»')));
  const renderSide = () => {
    const side = $('.w-side', root);
    if (!side) return;
    const own = W.sides.find((x) => x.key === sideTab);
    // a tab of another file that is already showing keeps its boxes: somebody may be typing in one
    if (own && own.node.parentNode === side) { side.firstChild.replaceWith(sideSeg()); return own.draw(); }
    side.innerHTML = '';
    side.appendChild(sideSeg());
    if (own) { side.appendChild(own.node); return own.draw(); }
    if (sideTab === 'outline') {
      const hs = [...body.querySelectorAll('h1,h2,h3')];
      side.appendChild(hs.length ? el('div', { class: 'outline' }, hs.map((h) => el('button', { class: 'o-' + h.tagName.toLowerCase(), onclick: () => h.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, h.textContent || '(empty heading)'))) : el('p', { class: 'hint' }, 'Headings you add show up here so you can jump around.'));
      if (hs.length && W.outline) W.outline($('.outline', side), hs);
    } else if (sideTab === 'check') {
      const count = (k) => issues.filter((i) => i.kind === k).length, clear = issues.filter((i) => i.kind !== 'style' && i.fix.length === 1).length;
      side.appendChild(el('p', { class: 'hint' }, `Red: spelling (${count('spelling')}) · Blue: grammar (${count('grammar')}) · Purple: style (${count('style')}). Right-click an underlined word for its fixes.`));
      side.appendChild(el('div', { class: 'btnrow' },
        el('button', { class: 'btn small', disabled: !clear, onclick: fixAllClear, title: 'Fixes every spelling and grammar problem that has exactly one answer' }, `Fix the clear ones (${clear})`),
        el('button', { class: 'btn small', onclick: () => { sysSeen.clear(); ownSeen.clear(); runCheck(); CC.toast('Checking again…'); } }, 'Check again')));
      side.appendChild(el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!CC.UI.prefs.formal, onchange: (e) => { CC.UI.prefs.formal = e.target.checked; CC.store.set('prefs', CC.UI.prefs); runCheck(); } }), 'Formal writing tips (essays, papers)'));
      if (myWords().length || (doc.ignore || []).length) side.appendChild(el('button', { class: 'btn small', onclick: () => {
        const row = (w, drop) => el('div', { class: 'issue' }, w, ' ', el('button', { class: 'btn small', onclick: (e) => { drop(); e.target.closest('.issue').remove(); runCheck(); } }, 'Check it again'));
        CC.UI.modal('Words the checker leaves alone', el('div', { style: { maxHeight: '50vh', overflow: 'auto' } },
          el('h4', {}, 'My words (every document)'), myWords().length ? myWords().map((w) => row(w, () => { CC.UI.prefs.dict = myWords().filter((x) => x !== w); CC.store.set('prefs', CC.UI.prefs); })) : el('p', { class: 'hint' }, 'None yet.'),
          el('h4', {}, 'Ignored in this document'), (doc.ignore || []).length ? doc.ignore.map((w) => row(w, () => { doc.ignore = doc.ignore.filter((x) => x !== w); changed(); })) : el('p', { class: 'hint' }, 'None yet.')), [['Close', null]]);
      } }, 'Words I told it to ignore…'));
      if (!issues.length) side.appendChild(el('p', { class: 'hint ok' }, CC.UI.prefs.check === false ? 'Checking is off (tick "Underline problems" on the Polish tab).' : '✓ No problems found.'));
      issues.slice(0, 120).forEach((i) => side.appendChild(el('div', { class: 'issue ' + i.kind },
        el('div', { class: 'issue-msg', onclick: () => { const r = rangeFor(i.block, i.start, i.end); if (r) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); i.block.scrollIntoView({ block: 'center' }); } } }, el('b', {}, `"${i.text.slice(i.start, i.end)}"`), ' ', i.msg),
        el('div', { class: 'btnrow' }, i.fix.map((f) => el('button', { class: 'btn small accent', onclick: () => fixIssue(i, f) }, f === '' ? 'Remove' : f === ' ' ? 'One space' : f)),
          i.word ? [el('button', { class: 'btn small', title: 'Stop marking this word in this document', onclick: () => learnWord(i.word, false) }, 'Ignore'), el('button', { class: 'btn small', title: 'Never mark this word again, in any document', onclick: () => learnWord(i.word, true) }, '+ My words')] : null))));
      if (issues.length > 120) side.appendChild(el('p', { class: 'hint' }, `…and ${issues.length - 120} more. Fix some and the rest move up.`));
    } else {
      const s = stats();
      side.appendChild(el('table', { class: 'stats' }, [['Words', s.words], ['Characters', s.chars], ['Characters (no spaces)', s.charsNoSpace], ['Paragraphs', s.paras], ['Sentences', s.sentences], ['Pages (about)', s.pages], ['Reading time', s.minutes + ' min'], ['Reading level (grade)', s.grade]].map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, String(v))))));
      const t = plainText();
      const STOP = new Set('the a an and or but of to in on at for with by from as is are was were be been being it its this that these those i you he she we they me him her us them my your his our their not no so if then than too very can will just do does did have has had into out up down over under about more most some any all each other such only own same also there here what which who whom when where why how'.split(' '));
      const freq = new Map();
      for (const w of (t.toLowerCase().match(/[a-zà-ÿ'’]{3,}/g) || [])) if (!STOP.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
      const top = [...freq].filter(([, c]) => c > 2).sort((a, b) => b[1] - a[1]), shown = top.slice(0, allWords ? 200 : 12);
      const sentences = t.match(/[^.!?\n]+[.!?]+/g) || [];
      const long = sentences.filter((x) => countWords(x) > 30).length;
      const adverbs = (t.match(/\b\w+ly\b/gi) || []).filter((w) => !/^(only|family|early|likely|reply|apply|supply|holy|ugly|daily|july|italy|lovely|friendly)$/i.test(w)).length;
      const passive = (t.match(/\b(is|are|was|were|be|been|being)\s+\w+ed\b/gi) || []).length;
      side.append(el('h4', {}, 'Words you use a lot'), top.length ? el('div', { class: 'wordlist' }, shown.map(([w, c]) => el('button', { title: 'Find this word in the text', onclick: () => W.find(w, true) }, `${w} ×${c}`)), top.length > 12 ? el('button', { class: 'more', onclick: () => { allWords = !allWords; renderSide(); } }, allWords ? 'Show fewer' : 'Show all') : null) : el('p', { class: 'hint' }, 'Nothing repeats much yet.'),
        el('h4', {}, 'Style signals'), el('table', { class: 'stats' }, [['Long sentences (30+ words)', long], ['-ly words', adverbs], ['Possible passive voice', passive], ['Average sentence', (sentences.length ? Math.round(s.words / sentences.length) : 0) + ' words']].map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, String(v))))));
    }
  };

  // ---------- page setup ----------
  const paperSize = () => { const [w, h] = PAPER[doc.page.size] || PAPER.letter; return doc.page.landscape ? [h, w] : [w, h]; };
  // The page's side margins. A chosen size gives all four; `left` and `right` (in px, 96 to the inch) are kept only
  // when a side was set by itself. However they are set, at least an inch and a half of text is always left.
  const SIDE_MIN = 24, TEXT_MIN = 144;
  const pads = () => {
    const m = MARGINS[doc.page.margin][0], room = paperSize()[0] - TEXT_MIN, own = (v) => (Number.isFinite(v) && v >= 0 ? v : m);
    let l = own(doc.page.left), r = own(doc.page.right);
    if (l + r > room) { const k = room / (l + r); l = Math.floor(l * k); r = Math.floor(r * k); }
    return { m, l, r, own: l !== m || r !== m };
  };
  const setSide = (which, px) => {
    if (!Number.isFinite(px) || body.getAttribute('contenteditable') === 'false') return false;   // (someone who may only look)
    const p = pads(), other = which === 'left' ? p.r : p.l, was = which === 'left' ? p.l : p.r;
    const v = Math.max(SIDE_MIN, Math.min(paperSize()[0] - TEXT_MIN - other, Math.round(px)));
    if (v === was) return false;
    doc.page.left = which === 'left' ? v : p.l; doc.page.right = which === 'right' ? v : p.r;
    if (doc.page.left === p.m && doc.page.right === p.m) { delete doc.page.left; delete doc.page.right; }
    applyPage();
    return true;
  };

  // ---------- page numbers ----------
  // Each look: [what the list shows, the pattern ({n} = this page, {N} = the last page), how it counts].
  const NUMSTYLES = { n: ['1, 2, 3', '{n}', 'decimal'], page: ['Page 1', 'Page {n}', 'decimal'], of: ['1 of 7', '{n} of {N}', 'decimal'], pageof: ['Page 1 of 7', 'Page {n} of {N}', 'decimal'],
    dash: ['- 1 -', '- {n} -', 'decimal'], slash: ['1 / 7', '{n} / {N}', 'decimal'], roman: ['i, ii, iii', '{n}', 'roman'], ROMAN: ['I, II, III', '{n}', 'ROMAN'], alpha: ['a, b, c', '{n}', 'alpha'] };
  const NUMPOS = { tl: 'Top left', tc: 'Top centre', tr: 'Top right', bl: 'Bottom left', bc: 'Bottom centre', br: 'Bottom right' };
  const numSet = () => { const n = Object.assign({ style: 'n', pos: 'bc', start: 1, skipFirst: false }, (doc && doc.page.num) || {}); if (!NUMSTYLES[n.style]) n.style = 'n'; if (!NUMPOS[n.pos]) n.pos = 'bc'; n.start = Math.max(0, parseInt(n.start, 10) || 0); return n; };
  const numTpl = () => { const n = numSet(), pre = String(n.prefix || '').replace(/[{}]/g, '').trim().slice(0, 40); return (pre ? pre + ' ' : '') + NUMSTYLES[n.style][1]; };
  const counted = (n, kind) => {
    if (kind === 'alpha') { let t = '', v = Math.max(1, n); while (v > 0) { v--; t = String.fromCharCode(97 + (v % 26)) + t; v = Math.floor(v / 26); } return t; }
    if (kind === 'roman' || kind === 'ROMAN') {
      let v = Math.max(1, Math.min(3999, n)), t = '';
      for (const [k, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (v >= k) { t += r; v -= k; }
      return kind === 'ROMAN' ? t.toUpperCase() : t;
    }
    return String(n);
  };
  // what page i (counted from 0) of `count` shows; '' when it shows no number
  W.numLabel = (i, count) => {
    if (!doc || !doc.page.pageNumbers) return '';
    const n = numSet(), st = NUMSTYLES[n.style];
    if (n.skipFirst && i === 0) return '';
    return numTpl().replace('{n}', counted(n.start + i, st[2])).replace('{N}', counted(n.start + count - 1, st[2]));
  };
  const numDialog = async () => {
    const n = numSet();
    const on = el('input', { type: 'checkbox', checked: !!doc.page.pageNumbers });
    const style = el('select', {}, Object.entries(NUMSTYLES).map(([k, v]) => el('option', { value: k, selected: n.style === k }, v[0])));
    const pos = el('select', {}, Object.entries(NUMPOS).map(([k, v]) => el('option', { value: k, selected: n.pos === k }, v)));
    const start = el('input', { type: 'number', min: 0, max: 9999, value: n.start, class: 'wide-in', style: { width: '90px' } });
    const skip = el('input', { type: 'checkbox', checked: n.skipFirst });
    const pre = el('input', { class: 'wide-in', value: n.prefix || '', placeholder: 'Nothing (or your last name)', maxlength: 40 });
    const row = (label, field) => el('label', { class: 'numrow' }, el('span', {}, label), field);
    const ok = await CC.UI.modal('Page numbers', el('div', { class: 'numdlg' },
      el('label', { class: 'chk' }, on, 'Show page numbers'), row('Looks like', style), row('Where', pos), row('Start at', start), row('Words before', pre),
      el('label', { class: 'chk' }, skip, 'No number on the first page'),
      el('p', { class: 'hint' }, 'The numbers show on the sheet at each page, in Page view, and in the PDF, print and DOCX you make.')),
      [['Cancel', null], ['OK', true, 'accent']]);
    if (!ok) return;
    doc.page.pageNumbers = on.checked;
    doc.page.num = { style: style.value, pos: pos.value, start: Math.max(0, parseInt(start.value, 10) || 0), skipFirst: skip.checked, prefix: pre.value.trim() };
    applyPage(); ribbon(); changed();
  };
  W.pageNumbers = numDialog;

  // ---------- paragraph indent (Tab) ----------
  const IN = 48;   // half an inch on the sheet
  const BLOCK = /^(P|H[1-6]|BLOCKQUOTE|PRE)$/;
  const selBlocks = () => {
    const s = getSelection(); if (!s.rangeCount) return [];
    const r = s.getRangeAt(0);
    let out = [];
    if (r.collapsed && r.startContainer !== body && body.contains(r.startContainer)) {
      // just a cursor: only the blocks it sits in can meet it, so climb from it instead of testing every block of the
      // document (the ruler asks on every key, and a long document made each key slower)
      for (let n = r.startContainer; n && n !== body; n = n.parentNode) if (n.nodeType === 1 && BLOCK.test(n.tagName)) out.unshift(n);
      out = out.filter((b) => !b.closest('td,th,li,.toc,.footnotes'));
    } else for (const b of body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,blockquote,pre')) { if (b.closest('td,th,li,.toc,.footnotes')) continue; if (r.intersectsNode(b)) out.push(b); }
    const leaf = out.filter((b) => !(b.tagName === 'BLOCKQUOTE' && b.querySelector('p,h1,h2,h3,h4,h5,h6,pre,blockquote')));
    if (leaf.length > 1 && s.isCollapsed) { const cur = currentBlock(); return leaf.filter((b) => b === cur || b.contains(cur)); }
    return leaf;
  };
  // the selected paragraphs, or (in a list or a table, which selBlocks leaves out) the one the cursor is in
  const blocksHere = () => { const bs = selBlocks(); if (bs.length) return bs; const c = currentBlock(); return c && c !== body ? [c] : []; };
  const atBlockStart = () => {
    const s = getSelection(), b = currentBlock();
    if (!s.rangeCount || !s.isCollapsed || !b) return false;
    const r = document.createRange(); r.selectNodeContents(b);
    try { r.setEnd(s.anchorNode, s.anchorOffset); } catch (e) { return false; }
    return !r.toString().replace(/[\s ]/g, '');
  };
  // Tab: the first line moves in half an inch; again, the whole paragraph moves in. Shift+Tab steps back the same way,
  // and lifts a paragraph out of old stacked indents in one go. `firstOnly` just switches the first-line indent.
  const indentPara = (back, firstOnly) => {
    const bs = selBlocks(); if (!bs.length) return false;
    const allFirst = bs.every((b) => (parseFloat(getComputedStyle(b).textIndent) || 0) > 1);
    for (const b of bs) {
      const cs = getComputedStyle(b), ti = parseFloat(cs.textIndent) || 0, ml = parseFloat(cs.marginLeft) || 0;
      const first = (on) => {
        b.style.textIndent = on ? '0.5in' : '';
        if (on) { const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); const t = w.nextNode(); if (t && /^[   ]+/.test(t.data) && t.data.replace(/^[   ]+/, '')) t.data = t.data.replace(/^[   ]+/, ''); }
      };
      if (firstOnly) { first(!allFirst); continue; }
      if (!back) { if (ti >= 0 && ti < IN - 1) first(true); else b.style.marginLeft = (Math.round((ml + IN) / IN) * 0.5) + 'in'; continue; }
      let q = b.parentElement, lifted = false;
      while (q && q !== body && q.tagName === 'BLOCKQUOTE' && !q.className) { const up = q.parentElement; while (q.firstChild) up.insertBefore(q.firstChild, q); q.remove(); q = up; lifted = true; }
      if (lifted) continue;
      if (ml >= IN - 1) { const k = Math.round(ml / IN) - 1; b.style.marginLeft = k > 0 ? k * 0.5 + 'in' : ''; }
      else if (ti > 1) first(false);
    }
    changed(); return true;
  };
  const applyPage = () => {
    const [w, h] = paperSize(), { m, l, r } = pads();
    Object.assign(sheet.style, { width: w + 'px', minHeight: h + 'px', padding: `${m}px ${r}px ${m}px ${l}px`, '--page-h': h + 'px', '--m': m + 'px' });
    sheet.style.setProperty('--page-h', h + 'px');
    sheet.style.setProperty('--m', m + 'px');   // where the header and footer sit
    sheet.style.setProperty('--ml', l + 'px'); sheet.style.setProperty('--mr', r + 'px');   // and a page number at one side
    body.style.columnCount = doc.page.columns > 1 ? doc.page.columns : '';
    body.classList.toggle('num-heads', !!doc.page.headNums);
    if (W.refold) W.refold();
    body.style.fontFamily = doc.page.font ? CC.DocxIn.stack(doc.page.font) : '';
    body.style.fontSize = doc.page.fontSize ? doc.page.fontSize + 'pt' : '';
    $('.w-header', root).textContent = doc.page.header || '';
    $('.w-footer', root).textContent = doc.page.footer || '';
    $('.w-wrap', root).style.setProperty('--zoom', zoom);
    pageMarksSoon();
  };

  // Where each page starts in the long sheet. A page holds the paper height less its top and bottom margin,
  // and a page break starts the next page straight away. The same count is shown in the status bar.
  let lastStarts = null;   // kept for while the sheet is not laid out (Page view is in front): there is nothing to measure then
  // (sections folded closed are opened for the count: a page holds what will be printed)
  const pageStarts = () => (W.unfolded ? W.unfolded(countStarts) : countStarts());
  const countStarts = () => {
    if (!body.offsetHeight && lastStarts) return lastStarts;
    const [, ph] = paperSize(), per = Math.max(100, ph - MARGINS[doc.page.margin][0] * 2);
    const top = body.offsetTop, end = top + body.offsetHeight;
    const breaks = [...body.querySelectorAll('.pagebreak')].filter((b) => b.parentElement === body).map((b) => ({ at: b.offsetTop, end: b.offsetTop + b.offsetHeight }));
    const starts = [{ y: top, forced: false }];
    // A heading never ends a page: with fewer than two lines of what follows it below, it opens the next page instead.
    const heads = [];
    if (!(doc.page.columns > 1)) for (let e = body.firstElementChild; e; e = e.nextElementSibling) {
      if (!/^H[1-4]$/.test(e.tagName)) continue;
      const from = e.offsetTop; let n = e.nextElementSibling;
      while (n && /^H[1-4]$/.test(n.tagName)) { e = n; n = n.nextElementSibling; }
      if (n && !n.classList.contains('pagebreak')) heads.push({ from, to: n.offsetTop + Math.min(n.offsetHeight, 44) });
    }
    let y = top, bi = 0;
    while (starts.length < 3000) {
      while (bi < breaks.length && breaks[bi].at < y) bi++;
      const nb = breaks[bi];
      if (nb && nb.at - y <= per) { y = nb.end; bi++; if (y >= end - 4) break; starts.push({ y: nb.at, forced: true }); }
      else {
        const cut = y + per, h = cut < end - 4 && heads.find((k) => k.from < cut && k.to > cut && k.from > y + per / 2);
        y = h ? h.from : cut; if (y >= end - 4) break; starts.push({ y, forced: false });
      }
    }
    if (body.offsetHeight) lastStarts = starts;
    return starts;
  };
  const pageMarks = () => {
    const box = sheet && $('.w-marks', sheet);
    if (!box || !doc || CC.UI.mode !== 'write' || !body.offsetHeight) return;
    if (W.foldMarks) W.foldMarks();
    box.innerHTML = '';
    $('.w-header', root).textContent = doc.page.header || ''; $('.w-footer', root).textContent = doc.page.footer || '';
    if (W.folded && W.folded()) return;   // with a section closed the sheet is shorter than the pages: no page lines until it opens
    const starts = pageStarts();
    if (W.freshIndex) W.freshIndex(starts);
    starts.forEach((s, i) => { if (i) box.appendChild(el('div', { class: 'w-mark' + (s.forced ? ' forced' : ''), style: { top: Math.round(s.y) + 'px' } }, el('span', {}, `Page ${i + 1}`))); });
    // the page number of every page, where it will print: inside the top or bottom edge of that page's stretch of the sheet
    const n = numSet(), m = MARGINS[doc.page.margin][0], top = n.pos[0] === 't', side = n.pos[1], H = sheet.offsetHeight;
    const hd = $('.w-header', root), ft = $('.w-footer', root);
    hd.textContent = doc.page.header || ''; ft.textContent = doc.page.footer || '';
    starts.forEach((s, i) => {
      const label = W.numLabel(i, starts.length); if (!label) return;
      const first = i === 0, last = i === starts.length - 1;
      // on the outer edges of the sheet a centred number shares the line with the header or footer text
      if (top && first && side === 'c' && doc.page.header) { hd.textContent = doc.page.header + '   ' + label; return; }
      if (!top && last && side === 'c' && doc.page.footer) { ft.textContent = doc.page.footer + '   ' + label; return; }
      const y = top ? (first ? m / 2 - 8 : s.y + 5) : (last ? H - m / 2 - 8 : starts[i + 1].y - 19);
      box.appendChild(el('div', { class: 'w-pnum ' + side, style: { top: Math.round(y) + 'px' } }, label));
    });
    if (W.afterMarks) W.afterMarks(box, starts, sheet);   // watermark, page border (writer2.js)
  };
  const pageMarksSoon = CC.debounce(() => pageMarks(), 250);

  // ---------- change tracking / saving ----------
  const statusBarSoon = CC.debounce(() => statusBar(), 150);
  let batch = false;   // many changes in a row (Replace all): what follows a change happens once, at the end
  const changed = () => {
    if (batch) return;
    dirty = true; clearFound(); if (look.bar) recount(); snapSoon();
    if (W.beforeSave) W.beforeSave();
    if (W.renumber) W.renumber();
    if (W.refold) W.refold(true);
    doc.html = cleanHTML();
    pageNote(); if (held != null) { const b = held; held = null; stepFrom(b); }
    autosave(); runCheck();
    // steady typing with no pause long enough for the line above: the safety copy is written every five seconds anyway
    if (!saveT) saveT = setTimeout(() => { saveT = 0; if (doc) CC.store.set('autosave-write', { doc, path }); }, 5000);
    pageMarksSoon();
    // the counts below the page read the whole document: once typing pauses, not on every key
    statusBarSoon();
    document.title = `${doc.title} • — EPIC PDF`;
    if (CC.Tabs) CC.Tabs.soon();
    if (CC.Share) CC.Share.touched();
  };
  const autosave = CC.debounce(() => CC.store.set('autosave-write', { doc, path }), 800);
  let saveT = 0;
  let sprint = null, sessionStart = null;
  const countWords = (t) => (t.match(/[A-Za-zÀ-ÿ0-9'’-]+/g) || []).length;
  const statusBar = () => {
    const s = $('.w-status', root);
    if (!s || !doc) return;
    const st = stats();
    if (sessionStart == null) sessionStart = st.words;
    const sel = getSelection(), selText = sel.rangeCount && body.contains(sel.anchorNode) ? sel.toString() : '';
    const selW = selText.trim() ? countWords(selText) : 0;
    s.innerHTML = '';
    s.append(el('span', {}, `${st.words} words · ${st.chars} characters · about ${st.pages} page${st.pages > 1 ? 's' : ''} · ${st.minutes} min read`));
    if (selW) s.append(el('span', { class: 'w-sel' }, `${selW} of ${st.words} words selected · ${selText.replace(/\n/g, '').length} characters`));
    const today = st.words - sessionStart;
    if (today) s.append(el('span', {}, `${today > 0 ? '+' : ''}${today} this session`));
    if (doc.goal) { const pct = Math.min(100, Math.round((st.words / doc.goal) * 100)); s.append(el('span', { class: 'goal', title: 'Word goal (Flow → Goal)' }, el('i', {}, el('b', { style: { width: pct + '%' } })), `${st.words} / ${doc.goal}${pct >= 100 ? ' ✓' : ''}`)); }
    if (sprint) { const left = Math.max(0, sprint.end - Date.now()); s.append(el('span', { class: 'sprint' }, `Sprint ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')} · +${st.words - sprint.words}`)); }
  };
  const startSprint = async () => {
    if (sprint) { clearInterval(sprint.timer); const w = stats().words - sprint.words; sprint = null; statusBar(); return CC.toast(`Sprint stopped: ${w} words.`); }
    const m = parseFloat(await CC.UI.prompt('Sprint length in minutes', '15'));
    if (!(m > 0)) return;
    sprint = { end: Date.now() + m * 60000, words: stats().words };
    sprint.timer = setInterval(() => {
      if (!sprint) return;
      if (Date.now() >= sprint.end) { const w = stats().words - sprint.words; clearInterval(sprint.timer); sprint = null; CC.toast(`⏱ Time! You wrote ${w} words in ${m} minutes.`, 7000); }
      statusBar();
    }, 1000);
    statusBar(); body.focus();
  };

  // ---------- focus & typewriter ----------
  let focusOn = false, typewriter = false;
  const topBlock = () => { const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null; while (n && n.parentNode !== body) n = n.parentNode; return n && n.nodeType === 1 ? n : null; };
  const markCurrent = () => {
    if (!focusOn) return;
    const b = topBlock();
    body.querySelectorAll('[data-wcur]').forEach((x) => { if (x !== b) x.removeAttribute('data-wcur'); });
    if (b && !b.hasAttribute('data-wcur')) b.setAttribute('data-wcur', '');
  };
  const keepCaretCentered = () => {
    if (!typewriter) return;
    const s = getSelection();
    if (!s.rangeCount || !body.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0).getClientRects()[0] || (s.anchorNode.nodeType === 1 ? s.anchorNode.getBoundingClientRect() : s.anchorNode.parentElement.getBoundingClientRect());
    const wrap = $('.w-wrap', root), box = wrap.getBoundingClientRect();
    const want = box.top + box.height * 0.45;
    if (r && Math.abs(r.top - want) > 4) wrap.scrollBy({ top: r.top - want, behavior: 'smooth' });
  };
  const setFocus = (on) => {
    focusOn = on;
    root.classList.toggle('focus', on);
    body.classList.toggle('focusing', on);
    if (!on) body.querySelectorAll('[data-wcur]').forEach((x) => x.removeAttribute('data-wcur'));
    else markCurrent();
    ribbon();
  };

  // ---------- typing shortcuts & smart punctuation ----------
  const autoFormat = () => {
    if (prefs().autoFormat === false) return false;
    const b = currentBlock();
    if (!b || !(b.tagName === 'P' || (b.tagName === 'DIV' && b.parentNode === body))) return false;
    const t = b.textContent.replace(/\u00a0/g, ' ');
    const rules = [[/^#\s$/, () => block('h2')], [/^##\s$/, () => block('h3')], [/^###\s$/, () => block('h4')], [/^[-*]\s$/, () => ex('insertUnorderedList')], [/^1[.)]\s$/, () => ex('insertOrderedList')], [/^>\s$/, () => block('blockquote')], [/^\[\s?\]\s$/, () => insertHTML('<ul class="checks"><li><br></li></ul>')]];
    for (const [re, fn] of rules) if (re.test(t)) { b.innerHTML = '<br>'; const r = document.createRange(); r.setStart(b, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); fn(); return true; }
    return false;
  };
  const charBefore = (n = 1) => {
    const s = getSelection();
    if (!s.rangeCount) return '';
    const r = s.getRangeAt(0);
    if (r.startContainer.nodeType !== 3) return '';
    return r.startContainer.data.slice(Math.max(0, r.startOffset - n), r.startOffset);
  };
  // The two lines a new document starts with are only a prompt: the first thing typed or pasted into one
  // (with nothing selected) replaces it, the way a placeholder would. Called before the key or the input lands.
  const SAMPLE = { H1: 'Untitled document', P: 'Start writing here…' };
  const samplePrompt = () => {
    if (batch) return;
    const s = getSelection();
    if (!s.rangeCount || !s.isCollapsed) return;
    const b = currentBlock();
    if (!b || b.parentNode !== body || SAMPLE[b.tagName] !== b.textContent) return;
    const r = document.createRange(); r.selectNodeContents(b); s.removeAllRanges(); s.addRange(r);
  };
  const smartPunct = (e) => {
    if (batch || prefs().smartPunct === false || e.inputType !== 'insertText' || !e.data || e.data.length !== 1) return;
    const prev = charBefore(), prev2 = charBefore(2);
    const opening = !prev || /[\s(\[{“‘—–-]/.test(prev);
    let out = null, del = 0;
    if (e.data === '"') out = opening ? '“' : '”';
    else if (e.data === "'") out = opening ? '‘' : '’';
    else if (e.data === '-' && prev === '-') { out = '—'; del = 1; }
    else if (e.data === '.' && prev2 === '..') { out = '…'; del = 2; }
    else if (e.data === '>' && prev === '-') { out = '→'; del = 1; }
    else if (e.data === ')' && /\((c|C)$/.test(charBefore(2))) { out = '©'; del = 2; }
    if (!out) return;
    e.preventDefault();
    for (let i = 0; i < del; i++) document.execCommand('delete');
    document.execCommand('insertText', false, out);
  };

  // ---------- snapshots (version history kept on this computer) ----------
  const snapKey = () => 'snaps:' + (doc.id || (doc.id = CC.uid('d')));
  const snapshot = async (label) => {
    // all of it is read now: by the time the list is back another document may be in the editor
    const key = snapKey(), html = cleanHTML(), words = stats().words, title = doc.title;
    const list = (await CC.store.get(key)) || [];
    if (list[0] && list[0].html === html) return;
    list.unshift({ t: Date.now(), label, html, words, title });
    await CC.store.set(key, list.slice(0, 60));
  };
  const showSnapshots = async () => {
    const list = (await CC.store.get(snapKey())) || [];
    const box = el('div', {},
      el('p', { class: 'hint' }, 'Snapshots are saved on this computer every time you save, and whenever you take one. Restoring keeps a snapshot of what you have now first.'),
      el('div', { class: 'btnrow' }, el('button', { class: 'btn small accent', onclick: async () => { const n = await CC.UI.prompt('Name this snapshot', 'Draft ' + new Date().toLocaleString()); if (n == null) return; await snapshot(n || 'Snapshot'); CC.toast('Snapshot taken ✓'); CC.shutModal(); showSnapshots(); } }, '+ Take snapshot now')),
      list.length ? list.map((x, i) => el('div', { class: 'snap' },
        el('span', {}, el('b', {}, x.label || 'Snapshot'), el('br'), el('small', {}, `${new Date(x.t).toLocaleString()} · ${x.words} words`)),
        el('button', { class: 'btn small', onclick: () => { const w = el('div', { class: 'wbody', style: { maxHeight: '50vh', overflow: 'auto', border: '1px solid var(--line)', padding: '12px', background: '#fff' }, html: x.html }); CC.UI.modal(x.label || 'Snapshot', w, [['Close', null]]); } }, 'Look'),
        el('button', { class: 'btn small accent', onclick: async () => { await snapshot('Before restoring'); body.innerHTML = x.html; changed(); CC.shutModal(); CC.toast('Restored ✓ (your previous text is kept as a snapshot)'); } }, 'Restore'),
        el('button', { class: 'btn small', onclick: async () => { list.splice(i, 1); await CC.store.set(snapKey(), list); CC.shutModal(); showSnapshots(); } }, '×'))) : el('p', { class: 'hint' }, 'No snapshots yet.'));
    CC.UI.modal('Snapshots of “' + doc.title + '”', box, [['Close', null]]);
  };
  W.snapshots = showSnapshots;
  // The ten-minute snapshot: the clock starts with a change and runs once. With nothing changed there is no clock.
  let snapT = 0, loading = false;
  const snapSoon = () => { if (!snapT && !loading) snapT = setTimeout(() => { snapT = 0; if (doc && dirty) snapshot('Auto (every 10 minutes)').catch(() => {}); }, 600000); };
  const snapStop = () => { clearTimeout(snapT); snapT = 0; };

  // ---------- starter documents ----------
  const P = (t) => `<p>${t}</p>`;
  const longDate = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const STARTERS = [
    ['Blank page', 'Nothing but a title', () => '<h1>Untitled document</h1><p><br></p>'],
    ['Letter', 'Addresses, date, sign-off', () => `<p>Your Name<br>Street address<br>Town, Postcode</p><p>${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p><p>Recipient Name<br>Company<br>Address</p><p>Dear Recipient,</p>${P('I am writing to…')}${P('Second paragraph with the details.')}${P('Thank you for your time.')}<p>Kind regards,<br><br>Your Name</p>`],
    ['Business letter', 'Formal, with a subject line and enclosures', () => `<p><b>Your Company</b><br>Street address, Town, Postcode<br>Phone · email@example.com</p><p>${longDate()}</p><p>Our reference: </p><p>Recipient Name<br>Job title<br>Company<br>Street address<br>Town, Postcode</p><p>Dear Recipient Name,</p><p><b>Subject: what this letter is about, in one line</b></p>${P('Say in the first sentence why you are writing and what you would like to happen.')}${P('Give the facts the reader needs: dates, amounts, names and what has been agreed so far. One matter per paragraph.')}${P('Close with the next step, who takes it, and the date you need an answer by.')}${P('You can reach me at the number above if anything is unclear.')}<p>Yours sincerely,</p><p><br></p><p>Your Name<br>Job title</p><p><small>Enclosures: list what comes with this letter, or delete this line</small></p>`],
    ['Project proposal', 'Goal, plan, costs, go-ahead', () => `<h1>Project name</h1><p><i>Proposal for Client or Team · prepared by Your Name · ${longDate()}</i></p><div class="callout idea"><p><b>In short:</b> what you want to do, what it costs, and what the reader gets from it.</p></div><h2>The need</h2><p>What is not working today, and who feels it. Use a number if you have one.</p><h2>What we propose</h2><p>The idea in plain words, and why this way and not another.</p><h3>Included</h3><ul><li>First thing you will deliver</li><li>Second thing</li></ul><h3>Not included</h3><ul><li>What people might expect but is not part of this</li></ul><h2>Timetable</h2><table><tbody><tr><th>Step</th><th>What is ready at the end</th><th>Finished by</th></tr><tr><td>1. Prepare</td><td>Plan agreed</td><td>Date</td></tr><tr><td>2. Make</td><td>First version to try</td><td>Date</td></tr><tr><td>3. Hand over</td><td>Final version</td><td>Date</td></tr></tbody></table><h2>Costs</h2><table><tbody><tr><th>Item</th><th>Amount</th></tr><tr><td>Work</td><td>0.00</td></tr><tr><td>Materials</td><td>0.00</td></tr><tr><td><b>Total</b></td><td><b>0.00</b></td></tr></tbody></table><h2>Who does what</h2><p>Name: responsibility. Name: responsibility.</p><h2>What could go wrong</h2><ul><li>Risk, and what you will do about it</li></ul><h2>Go-ahead</h2><p>To start, please confirm by date.</p><p>Name: ____________________  Date: ______________</p>`],
    ['Résumé', 'Experience, skills, education', () => '<h1>Your Name</h1><p>City · email@example.com · 555 0100 · yoursite.example</p><h2>Profile</h2><p>Two lines about what you do best and what you are looking for.</p><h2>Experience</h2><h3>Job title — Company</h3><p><i>2022 – now</i></p><ul><li>What you achieved, with a number</li><li>Another result</li></ul><h3>Job title — Company</h3><p><i>2019 – 2022</i></p><ul><li>Achievement</li></ul><h2>Skills</h2><p>Skill · Skill · Skill · Skill</p><h2>Education</h2><p><b>Qualification</b> — School, year</p>'],
    ['School essay', 'Title, intro, body, conclusion', () => '<p>Your Name<br>Teacher<br>Class<br>' + new Date().toLocaleDateString() + '</p><h1 style="text-align:center">Essay Title</h1><h2>Introduction</h2><p>Hook, background and your main argument (thesis).</p><h2>First point</h2><p>Topic sentence, evidence, explanation.</p><h2>Second point</h2><p>Topic sentence, evidence, explanation.</p><h2>Conclusion</h2><p>Restate the argument and why it matters.</p><h2>References</h2><div class="refs"><p>Add sources with Add → Cite, then Add → Reference list.</p></div>'],
    ['Report', 'Summary, findings, next steps', () => '<h1>Report Title</h1><p><i>Prepared by Your Name · ' + new Date().toLocaleDateString() + '</i></p><div class="callout idea"><p><b>Summary:</b> the three things a busy reader must know.</p></div><h2>Background</h2><p>Why this report exists.</p><h2>Findings</h2><ol><li>Finding one</li><li>Finding two</li></ol><h2>Recommendations</h2><p>What should happen next, and who does it.</p>'],
    ['Meeting notes', 'Attendees, agenda, actions', () => `<h1>Meeting — ${new Date().toLocaleDateString()}</h1><p><b>Attendees:</b> </p><h2>Agenda</h2><ol><li>Item</li><li>Item</li></ol><h2>Notes</h2><p><br></p><h2>Actions</h2><ul class="checks"><li>Who does what by when</li></ul>`],
    ['Blog post', 'Headline, intro, sections', () => '<h1>A headline that makes a promise</h1><p><i>One-sentence teaser.</i></p><p>Open with a story or a surprising fact.</p><h2>The first big idea</h2><p>Explain it simply.</p><div class="callout tip"><p><b>Tip:</b> a practical takeaway.</p></div><h2>The second big idea</h2><p>Example and detail.</p><h2>Wrapping up</h2><p>What the reader should do now.</p>'],
    ['Story chapter', 'Chapter heading with drop cap', () => '<h1 style="text-align:center">Chapter One</h1><p style="text-align:center"><i>The title of the chapter</i></p><p><span class="dropcap">T</span>he first line of your story goes here, and the big first letter is already set.</p><p>Keep going…</p>'],
    ['Screenplay', 'Scene, action, character, dialogue', () => '<p class="scene">INT. KITCHEN — NIGHT</p><p class="action">Rain taps the window. SAM (30s) stares at a letter.</p><p class="character">SAM</p><p class="dialogue">I knew this day would come.</p><p class="scene">EXT. STREET — CONTINUOUS</p><p class="action">A car pulls away.</p>'],
  ];
  const showStarters = async () => {
    const pick = await new Promise((res) => {
      const grid = el('div', { class: 'wtpl-grid' }, STARTERS.map(([name, sub, fn]) => el('button', { class: 'wtpl', onclick: () => { res([name, fn]); CC.shutModal(); } }, el('b', {}, name), el('small', {}, sub))));
      CC.UI.modal('Start a document', grid, [['Cancel', null]]).then(() => res(null));
    });
    if (!pick) return;
    const d = blank();
    d.title = pick[0] === 'Blank page' ? 'Untitled document' : pick[0];
    d.html = pick[1]();
    W.load(d);
  };
  // The same starters for the Home screen: their names, and a way to open one by name.
  W.starters = STARTERS.map(([name, sub]) => ({ name, sub }));
  W.startFrom = (name) => {
    const st = STARTERS.find((x) => x[0] === name);
    if (!st) return false;
    const d = blank();
    d.title = name === 'Blank page' ? 'Untitled document' : name;
    d.html = st[2]();
    W.load(d);
    return true;
  };

  // ---------- citations ----------
  const fmtSource = (s) => `${CC.esc(s.author || 'Unknown')}${s.year ? ` (${CC.esc(s.year)})` : ''}. <i>${CC.esc(s.title || 'Untitled')}</i>.${s.publisher ? ' ' + CC.esc(s.publisher) + '.' : ''}${s.url ? ` <a href="${CC.esc(s.url)}">${CC.esc(s.url)}</a>` : ''}`;
  const cite = async () => {
    const s = getSelection(), saved = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    doc.sources = doc.sources || [];
    const f = { author: el('input', { class: 'wide-in', placeholder: 'Author(s), e.g. Rivera, A.' }), year: el('input', { class: 'wide-in', placeholder: 'Year' }), title: el('input', { class: 'wide-in', placeholder: 'Title' }), publisher: el('input', { class: 'wide-in', placeholder: 'Publisher / website / journal' }), url: el('input', { class: 'wide-in', placeholder: 'Link (optional)' }), page: el('input', { class: 'wide-in', placeholder: 'Page (optional), e.g. 42' }) };
    let chosen = null;
    const list = el('div', {}, doc.sources.map((x) => el('button', { class: 'palette-row', onclick: (e) => { chosen = x; CC.$$('.palette-row', list).forEach((b) => b.classList.remove('on')); e.currentTarget.style.borderColor = 'var(--accent)'; } }, el('span', { html: fmtSource(x) }))));
    const r = await CC.UI.modal('Cite a source', el('div', {}, doc.sources.length ? el('h4', {}, 'Your sources') : null, list, el('h4', {}, 'Or add a new one'), f.author, f.year, f.title, f.publisher, f.url, f.page), [['Cancel', null], ['Insert citation', 'ok', 'accent']]);
    if (r !== 'ok') return;
    if (!chosen) {
      if (!f.author.value && !f.title.value) return CC.toast('Add at least an author or a title.');
      chosen = { id: CC.uid('s'), author: f.author.value.trim(), year: f.year.value.trim(), title: f.title.value.trim(), publisher: f.publisher.value.trim(), url: /^https?:/i.test(f.url.value.trim()) ? f.url.value.trim() : '' };
      doc.sources.push(chosen);
    }
    if (saved) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(saved); }
    const who = (chosen.author || chosen.title || 'Source').split(/[,;&]| and /)[0].trim();
    insertHTML(`<span class="cite" data-src="${chosen.id}">(${CC.esc(who)}${chosen.year ? ', ' + CC.esc(chosen.year) : ''}${f.page.value.trim() ? ', p. ' + CC.esc(f.page.value.trim()) : ''})</span>&nbsp;`);
  };
  // ---------- footnotes ----------
  // Which note belongs to which mark: by the id they share, and for notes from before there were ids by the number
  // both show. marks and notes: [{ id, n }] in page order → the note's place for each mark (-1: it has none).
  const pairNotes = (marks, notes) => {
    const free = new Set(notes.keys()), got = marks.map(() => -1);
    const give = (test) => marks.forEach((m, i) => { if (got[i] >= 0) return; for (const k of free) if (test(m, notes[k])) { got[i] = k; free.delete(k); return; } });
    give((m, o) => !!m.id && m.id === o.id);
    give((m, o) => !m.id && !o.id && m.n === o.n);
    return got;
  };
  // Marks count 1, 2, 3 down the page and the notes stand in the same order. A note whose mark is gone is kept, last.
  // Notes that came in with an opened document keep their numbers (their marks are plain raised numbers, and the
  // paragraphs they stand in must stay as the file has them): the ones added here count on after them.
  const renumberNotes = () => {
    const box = body.querySelector('.footnotes'); if (!box) return;
    const marks = [...body.querySelectorAll('sup.fn')].filter((s) => !box.contains(s));
    const notes = [];   // a note is its first paragraph and any that follow it without a number
    for (const p of [...box.children]) { if (p.tagName === 'HR') continue; const s = p.querySelector('sup'); if (s && s === p.firstElementChild && /^\s*\d+\s*$/.test(s.textContent)) notes.push({ sup: s, id: p.dataset.fn || '', n: s.textContent.trim(), all: [p] }); else if (notes.length) notes[notes.length - 1].all.push(p); }
    const mine = marks.map((m) => ({ id: m.dataset.fn || '', n: m.textContent.trim() }));
    const plain = new Set([...body.querySelectorAll('sup')].filter((s) => !box.contains(s) && !s.closest('sup.fn')).map((s) => s.textContent.trim()));
    // more notes with a number than marks made here for it, and a plain raised number that shows it: the first ones came in
    const spare = {};
    for (const o of notes) if (!o.id) spare[o.n] = (spare[o.n] || 0) + 1;
    for (const m of mine) if (!m.id) spare[m.n] = (spare[m.n] || 0) - 1;
    const came = notes.filter((o) => !o.id && plain.has(o.n) && spare[o.n]-- > 0), base = Math.max(0, ...came.map((o) => +o.n));
    for (const o of came) { notes.splice(notes.indexOf(o), 1); for (const p of o.all) box.appendChild(p); }
    const got = pairNotes(mine, notes);
    marks.forEach((m, i) => { m.textContent = String(base + i + 1); });
    const order = got.map((k, i) => [k, base + i + 1]).filter((x) => x[0] >= 0);
    let n = base + marks.length;
    notes.forEach((o, k) => { if (!got.includes(k)) order.push([k, ++n]); });
    for (const [k, num] of order) { notes[k].sup.textContent = String(num); for (const p of notes[k].all) box.appendChild(p); }
  };
  const addNote = (t) => {
    const id = CC.uid('fn'), s = getSelection(), box0 = body.querySelector('.footnotes');
    if (!s.rangeCount || !body.contains(s.anchorNode) || (box0 && box0.contains(s.anchorNode))) return CC.toast('Click in the text where the footnote belongs first.');
    // The raised number goes in as a real element. (Handed to the editor as HTML, the desktop engine turned it into
    // plain raised text without its class, and every footnote then lost its number.)
    const r = s.getRangeAt(0).cloneRange(); r.collapse(false);
    const mark = el('sup', { class: 'fn', 'data-fn': id }, '0');
    r.insertNode(mark);
    // typing goes on after the number, at normal height: the cursor is put into the text that follows it
    let after = mark.nextSibling;
    if (!after || after.nodeType !== 3 || !after.nodeValue) { after = document.createTextNode('\u00a0'); mark.after(after); }
    r.setStart(after, /^[\s\u00a0]/.test(after.nodeValue) ? 1 : 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    let box = body.querySelector('.footnotes');
    if (!box) { body.insertAdjacentHTML('beforeend', '<div class="footnotes"><hr></div>'); box = body.querySelector('.footnotes'); }
    box.insertAdjacentHTML('beforeend', `<p data-fn="${id}"><sup>0</sup> ${CC.esc(t)}</p>`);
    renumberNotes(); changed();
  };
  const references = () => {
    const used = new Set([...body.querySelectorAll('.cite[data-src]')].map((c) => c.dataset.src));
    const src = (doc.sources || []).filter((x) => used.has(x.id) || !used.size).sort((a, b) => (a.author || a.title).localeCompare(b.author || b.title));
    if (!src.length) return CC.toast('Cite a source first (Add → Cite).');
    const html = `<div class="refs">${src.map((x) => `<p>${fmtSource(x)}</p>`).join('')}</div>`;
    const old = body.querySelector('.refs');
    if (old) { old.outerHTML = html; changed(); CC.toast('Reference list updated ✓'); }
    else insertHTML('<h2>References</h2>' + html + '<p><br></p>');
  };

  // ---------- change case ----------
  const changeCase = (mode) => {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed) return CC.toast('Select some text first.');
    const t = s.toString();
    const out = mode === 'upper' ? t.toUpperCase() : mode === 'lower' ? t.toLowerCase()
      : mode === 'title' ? t.toLowerCase().replace(/(^|[\s(“"‘'-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(A|An|The|And|But|Or|Of|In|On|At|To|For|By)\b(?!$)/g, (w, x, i) => (i ? w.toLowerCase() : w))
        : t.toLowerCase().replace(/(^\s*|[.!?]\s+)([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
    typeIn(out);
    const r = s.rangeCount ? s.getRangeAt(0) : null;
    if (r) { r.setStart(r.endContainer, Math.max(0, r.endOffset - out.length)); s.removeAllRanges(); s.addRange(r); }
    changed();
  };

  W.setTitle = (t) => { t = t || 'Untitled document'; if (!doc || t === doc.title) return; doc.title = t; changed(); };
  // a name still being typed in the title box counts when the document is saved or exported
  const titleNow = () => { const i = $('#title'); if (i && doc && CC.UI.mode === 'write' && i.value.trim() && i.value !== doc.title) W.setTitle(i.value); };

  // ---------- ribbon ----------
  const STYLES = [['p', 'Normal text'], ['h1', 'Title'], ['h2', 'Heading 1'], ['h3', 'Heading 2'], ['h4', 'Heading 3'], ['blockquote', 'Quote'], ['pre', 'Code']];
  const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
  // A button that stays on until it is pressed again (bold, underline, a list…). It glows while it is on,
  // and follows the text the cursor is in.
  const tg = (cmd, label, title) => { const b = tb(label, () => { ex(cmd); markToggles(); }, title); b.dataset.cmd = cmd; return b; };
  const markToggles = () => {
    if (!root || !body) return;
    const sel = getSelection(), inside = sel.rangeCount && body.contains(sel.anchorNode);
    for (const b of root.querySelectorAll('.wbtn[data-cmd]')) { let on = false; try { on = !!inside && document.queryCommandState(b.dataset.cmd); } catch (e) { on = false; } b.classList.toggle('on', on); }
    if (!inside) return;
    // the drop-downs show what the text under the cursor has
    const blk = currentBlock(), node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    const cs = node ? getComputedStyle(node) : null;
    const put = (key, want) => { const s = root.querySelector(`.w-bar select[data-sync="${key}"]`); if (!s || s === document.activeElement || want == null) return; const o = [...s.options].find((x) => x.value.toLowerCase() === String(want).toLowerCase()); if (o) s.value = o.value; };
    if (blk) {
      const tag = blk.closest('h1,h2,h3,h4,blockquote,pre,p');
      put('block', tag && body.contains(tag) ? tag.tagName.toLowerCase() : 'p');
      const bs = getComputedStyle(blk), fs = parseFloat(bs.fontSize) || 16, lh = parseFloat(bs.lineHeight);
      if (lh) put('lh', ['1', '1.15', '1.5', '2', '2.5', '3'].reduce((a, v) => (Math.abs(+v - lh / fs) < Math.abs(+a - lh / fs) ? v : a), '1.5'));
      put('after', String(Math.round((parseFloat(bs.marginBottom) || 0) * 0.75 / 6) * 6));
      const fl = root.querySelector('.wbtn.w-first'); if (fl) fl.classList.toggle('on', (parseFloat(blk.style.textIndent) || 0) > 0);
      const hg = root.querySelector('.wbtn.w-hang'); if (hg) hg.classList.toggle('on', (parseFloat(blk.style.textIndent) || 0) < 0);
    }
    if (cs) {
      put('size', String(Math.round(parseFloat(cs.fontSize) * 0.75)));
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      put('font', fam);
    }
  };
  const tb = (label, fn, title, cls = '') => el('button', { class: 'wbtn ' + cls, title: title || label, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  const colorIn = (title, onPick, initial) => {
    const i = el('input', { type: 'color', value: initial, title, class: 'wcolor' });
    let saved = null;
    i.addEventListener('mousedown', () => { const s = getSelection(); saved = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; });
    i.addEventListener('change', () => { if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); } onPick(i.value); });
    return i;
  };
  let tab = 'home';
  // one side margin, typed in inches (the whole sheet follows; the ruler shows it)
  const sideBox = (which, name) => el('label', { class: 'wlab' }, name,
    el('input', { type: 'number', class: 'w-side-in', 'data-side': which, min: 0.25, step: 0.05, value: String(Math.round(pads()[which === 'left' ? 'l' : 'r'] / 96 * 100) / 100),
      title: which === 'left' ? 'Left margin in inches' : 'Right margin in inches',
      onchange: (e) => { const n = parseFloat(e.target.value); if (e.target.value !== '' && setSide(which, n * 96)) changed(); ribbon(); } }));
  const ribbon = () => {
    const r = $('.w-ribbon', root);
    r.innerHTML = '';
    r.appendChild(el('div', { class: 'w-tabs' }, [['home', 'Text'], ['insert', 'Add'], ['layout', 'Page'], ['review', 'Polish'], ['flow', 'Flow'], ['file', 'Document']].map(([k, l]) => el('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; ribbon(); } }, l))));
    // the way to see the finished pages sits beside the tabs, always in view
    root.classList.toggle('side-off', !!CC.UI.prefs.sideFold);
    r.appendChild(el('button', { class: 'w-view w-unfold' + (CC.UI.prefs.sideFold ? '' : ' on'), title: 'Show or fold away the list beside the page', onclick: () => foldSide(!CC.UI.prefs.sideFold) }, '☰'));
    r.appendChild(el('button', { class: 'w-view' + (CC.PageView && CC.PageView.on ? ' on' : ''), title: 'See the pages exactly as the PDF or DOCX will come out', onclick: () => CC.PageView && CC.PageView.toggle() }, el('span', { class: 'no-t' }, '👁 '), 'Page view'));
    const g = (...kids) => el('div', { class: 'wgroup' }, ...kids);
    const bar = el('div', { class: 'w-bar' });
    if (tab === 'home') {
      const styleSel = el('select', { title: 'Paragraph style', 'data-sync': 'block', onchange: (e) => block(e.target.value) }, STYLES.map(([v, l]) => el('option', { value: v }, l)));
      // each font name is shown in its own typeface, but only from the first time this menu is pressed or reached
      // with the keyboard: styling every option up front made the engine load every font on the computer the first
      // time Write was shown (about 120 ms once per start, and 50 ms the time after; 2.5.1)
      const dressFonts = (e) => { const s = e.currentTarget; if (s.dataset.dressed) return; s.dataset.dressed = '1'; for (const o of s.options) o.style.fontFamily = CC.R.fontFamily(o.value); };
      const fontSel = el('select', { title: 'Font', class: 'wfont', 'data-sync': 'font', onchange: (e) => ex('fontName', e.target.value), onpointerdown: dressFonts, onfocus: dressFonts }, CC.UI.fontList().map((f) => el('option', { value: f }, f)));
      const sizeSel = el('select', { title: 'Size', 'data-sync': 'size', onchange: (e) => wrapSelection({ fontSize: e.target.value + 'pt' }) }, SIZES.map((s) => el('option', { value: s, selected: s === 12 }, s)));
      bar.append(
        (() => { const u = g(tb('↶', () => ex('undo'), 'Undo (⌘Z)'), tb('↷', () => ex('redo'), 'Redo (⇧⌘Z)')); u.classList.add('wg-undo'); return u; })(),   // shown only when the top bar has no room for its own pair
        g(styleSel, fontSel, sizeSel),
        g(tg('bold', el('b', {}, 'B'), 'Bold (⌘B)'), tg('italic', el('i', {}, 'I'), 'Italic (⌘I)'), tg('underline', el('u', {}, 'U'), 'Underline (⌘U)'), tg('strikeThrough', el('s', {}, 'S'), 'Strikethrough'),
          tg('superscript', 'x²', 'Superscript'), tg('subscript', 'x₂', 'Subscript')),
        g(el('label', { class: 'wlab', title: 'Text colour' }, 'A', colorIn('Text colour', (c) => ex('foreColor', c), '#17181d')), el('label', { class: 'wlab hl', title: 'Highlight' }, '▍', colorIn('Highlight', (c) => ex('hiliteColor', c), '#fff176')), tb('⌫ Clear', () => { ex('removeFormat'); block('p'); }, 'Clear formatting'),
          el('select', { title: 'Change case of the selection', onmousedown: () => { const s = getSelection(); W._caseRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; }, onchange: (e) => { const v = e.target.value; e.target.value = ''; if (W._caseRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(W._caseRange); } if (v) changeCase(v); } }, [['', 'Aa Case'], ['sentence', 'Sentence case'], ['lower', 'lowercase'], ['upper', 'UPPERCASE'], ['title', 'Title Case']].map(([v, l]) => el('option', { value: v }, l)))),
        g(tg('justifyLeft', '⇤', 'Align left'), tg('justifyCenter', '↔', 'Centre'), tg('justifyRight', '⇥', 'Align right'), tg('justifyFull', '☰', 'Justify')),
        g(tg('insertUnorderedList', '• List', 'Bullets'), tg('insertOrderedList', '1. List', 'Numbering'), tb('☐ Checklist', () => insertHTML('<ul class="checks"><li>To do</li></ul>'), 'Checklist'), tb('→|', () => { if (closest('LI')) ex('indent'); else { selBlocks().forEach((b) => (b.style.marginLeft = (Math.round(((parseFloat(getComputedStyle(b).marginLeft) || 0) + IN) / IN) * 0.5) + 'in')); changed(); } }, 'Move the paragraph in'),
          tb('|←', () => { if (closest('LI')) ex('outdent'); else indentPara(true); }, 'Move the paragraph back out (Shift+Tab)'),
          tb('¶ First line', () => { indentPara(false, true); markToggles(); }, 'Indent the first line of the paragraph (or press Tab at its start)', 'w-first'),
          tb('⇥¶ Hanging', () => { selBlocks().forEach((b) => { const on = (parseFloat(b.style.textIndent) || 0) < 0; b.style.textIndent = on ? '' : '-0.5in'; b.style.marginLeft = on ? '' : '0.5in'; }); changed(); markToggles(); }, 'Hanging indent: every line but the first moves in (reference lists)', 'w-hang')),
        g(el('select', { title: 'Line spacing', 'data-sync': 'lh', onchange: (e) => { const bs = blocksHere(); bs.forEach((b) => (b.style.lineHeight = e.target.value)); if (bs.length) changed(); } }, ['1', '1.15', '1.5', '2', '2.5', '3'].map((v) => el('option', { value: v, selected: v === '1.5' }, v + ' lines'))),
          el('select', { title: 'Space after paragraph', 'data-sync': 'after', onchange: (e) => { const bs = blocksHere(); bs.forEach((b) => (b.style.marginBottom = e.target.value + 'pt')); if (bs.length) changed(); } }, ['0', '6', '12', '18', '24'].map((v) => el('option', { value: v, selected: v === '12' }, v + ' pt after')))));
    } else if (tab === 'insert') {
      bar.append(
        g(tb('▦ Table', async () => { const r = await ask('Table size (rows × columns)', '3 x 3'); if (!r) return; const [a, b] = r.split(/[x×*, ]+/).map((n) => CC.clamp(parseInt(n, 10) || 2, 1, 40)); insertHTML(tableHTML(a, b || a)); }, 'Insert table'),
          tb('+ Row', () => tableOp('row+')), tb('− Row', () => tableOp('row-')), tb('+ Column', () => tableOp('col+')), tb('− Column', () => tableOp('col-')), tb('Shade cell', () => tableOp('shade')), tb('Delete table', () => tableOp('del'))),
        g(tb('🖼 Picture', async () => { const f = await CC.pickFiles('image/*', true); for (const x of f) insertHTML(`<img src="${await CC.blobToDataUrl(x)}" alt="${CC.esc(x.name)}" style="max-width:100%">`); }, 'Insert picture'),
          tb('🔗 Link', addLink, 'Insert link (⇧⌘K)'),
          tb('— Line', () => ex('insertHorizontalRule'), 'Horizontal line'), tb('⤓ Page break', () => insertHTML('<div class="pagebreak" contenteditable="false"></div><p><br></p>'), 'Page break')),
        g(tb('Table of contents', () => {
          const hs = [...body.querySelectorAll('h2,h3,h4')];
          hs.forEach((h, i) => (h.id = h.id || 'h' + i));
          insertHTML(`<div class="toc"><p><b>Contents</b></p>${hs.map((h) => `<p class="toc-${h.tagName.toLowerCase()}"><a href="#${h.id}">${CC.esc(h.textContent)}</a></p>`).join('')}</div><p><br></p>`);
        }, 'Builds a contents list from your headings'),
          tb('📅 Date', () => ex('insertText', new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }))),
          tb('Ω Symbol', async () => { const s = await ask('Symbol to insert (e.g. © ® ™ € £ ° ± × ÷ → ✓ ★ ♥ — …)', '©'); if (s) ex('insertText', s); }),
          tb('Footnote', async () => { const t = await ask('Footnote text', ''); if (t) addNote(t); }),
          tb('❝ Cite', () => cite(), 'Add a source and a (Author, Year) citation'), tb('Reference list', () => references(), 'Builds or refreshes the list of sources you cited')),
        g(el('span', { class: 'wlab' }, 'Box'), tb('Note', () => insertHTML('<div class="callout note"><p><b>Note:</b> </p></div><p><br></p>')), tb('Tip', () => insertHTML('<div class="callout tip"><p><b>Tip:</b> </p></div><p><br></p>')), tb('Warning', () => insertHTML('<div class="callout warn"><p><b>Careful:</b> </p></div><p><br></p>')), tb('Idea', () => insertHTML('<div class="callout idea"><p><b>Idea:</b> </p></div><p><br></p>')),
          tb('Drop cap', () => { const b = currentBlock(); if (!b) return CC.toast('Click in a paragraph first.'); const old = b.querySelector('.dropcap'); if (old) { old.replaceWith(old.textContent); changed(); return; } const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && !t.data.trim()); if (!t) return; const i = t.data.search(/\S/); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); const sp = document.createElement('span'); sp.className = 'dropcap'; r.surroundContents(sp); changed(); }, 'Big first letter for the paragraph (click again to remove)')),
        g(tb('💬 Comment', () => CC.WReview.begin(), 'Comment on the selected words')));
    } else if (tab === 'layout') {
      bar.append(
        g(el('span', { class: 'wlab' }, 'Paper'), el('select', { onchange: (e) => { doc.page.size = e.target.value; applyPage(); changed(); } }, Object.entries(PAPER).map(([k, v]) => el('option', { value: k, selected: doc.page.size === k }, v[2]))),
          tb(doc.page.landscape ? '▭ Landscape' : '▯ Portrait', () => { doc.page.landscape = !doc.page.landscape; applyPage(); ribbon(); changed(); }, 'Orientation')),
        g(el('span', { class: 'wlab' }, 'Margins'), el('select', { class: 'w-margins', onchange: (e) => { if (!MARGINS[e.target.value]) return; doc.page.margin = e.target.value; delete doc.page.left; delete doc.page.right; applyPage(); ribbon(); changed(); } },
          Object.entries(MARGINS).map(([k, v]) => el('option', { value: k, selected: !pads().own && doc.page.margin === k }, v[1])).concat(pads().own ? [el('option', { value: '', selected: true }, 'Own sides')] : [])),
          sideBox('left', 'Left'), sideBox('right', 'Right')),
        g(el('span', { class: 'wlab' }, 'Columns'), el('select', { onchange: (e) => { doc.page.columns = +e.target.value; applyPage(); changed(); } }, [1, 2, 3].map((n) => el('option', { value: n, selected: doc.page.columns === n }, String(n))))),
        g(tb('Header…', async () => { const t = await CC.UI.prompt('Header text (top of every page)', doc.page.header); if (t != null) { doc.page.header = t; applyPage(); changed(); } }),
          tb('Footer…', async () => { const t = await CC.UI.prompt('Footer text (bottom of every page)', doc.page.footer); if (t != null) { doc.page.footer = t; applyPage(); changed(); } }),
          tb('# Page numbers…', () => numDialog(), 'Choose how page numbers look and where they sit', doc.page.pageNumbers ? 'on' : '')),
        g(tb('−', () => { zoom = Math.max(0.5, zoom - 0.1); applyPage(); ribbon(); }, 'Zoom out'), el('span', { class: 'wlab wzoomlab' }, Math.round(zoom * 100) + '%'), tb('+', () => { zoom = Math.min(2, zoom + 0.1); applyPage(); ribbon(); }, 'Zoom in')));
    } else if (tab === 'review') {
      bar.append(
        g(tb('Find & replace', () => W.find(), '⌘F'), tb('Word count & style', () => { sideTab = 'stats'; foldSide(false); renderSide(); }), tb('🕘 Snapshots', () => showSnapshots(), 'Earlier versions of this document')),
        g(tb('Check writing', () => { sideTab = 'check'; foldSide(false); runCheck(); renderSide(); }), el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: CC.UI.prefs.check !== false, onchange: (e) => { CC.UI.prefs.check = e.target.checked; CC.store.set('prefs', CC.UI.prefs); runCheck(); } }), 'Underline problems')),
        g(tb('🔊 Read aloud', () => readAloud(), 'Reads the selection, or the whole document (press again to stop)', reading ? 'on' : ''), tb('■ Stop', () => stopReading())),
        g(tb('Comments: show all', () => CC.WReview.show(), 'Open the list of comments beside the page'), tb('Suggest changes', () => CC.WSuggest.toggle(), 'What you type or delete is only proposed, in colour, until someone accepts it', suggesting() ? 'on' : ''), tb('Suggestions: show all', () => CC.WSuggest.show(), 'Open the list of suggested changes beside the page')));
    } else if (tab === 'flow') {
      const on = (b, v) => { if (v) b.classList.add('on'); return b; };
      bar.append(
        g(on(tb('◎ Focus mode', () => setFocus(!focusOn), 'Dims everything but the paragraph you are in, and hides the side panel'), focusOn),
          on(tb('⌖ Typewriter scrolling', () => { typewriter = !typewriter; ribbon(); keepCaretCentered(); }, 'Keeps the line you are typing in the middle of the screen'), typewriter)),
        g(tb(doc.goal ? `🎯 Goal: ${doc.goal} words` : '🎯 Set a word goal', async () => { const v = await CC.UI.prompt('Word goal for this document (0 to turn off)', String(doc.goal || 1000)); if (v == null) return; doc.goal = Math.max(0, parseInt(v, 10) || 0); changed(); ribbon(); }),
          on(tb(sprint ? '⏱ Stop sprint' : '⏱ Writing sprint', () => { startSprint().then(ribbon); }, 'A timed burst of writing; shows how many words you add'), !!sprint)),
        g(el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: prefs().autoFormat !== false, onchange: (e) => { prefs().autoFormat = e.target.checked; CC.store.set('prefs', prefs()); } }), 'Typing shortcuts (# heading, - list, > quote, [] checklist)'),
          el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: prefs().smartPunct !== false, onchange: (e) => { prefs().smartPunct = e.target.checked; CC.store.set('prefs', prefs()); } }), 'Smart quotes & dashes (“ ” — … →)')),
        g(tb('🔊 Read aloud', () => readAloud(), 'Reads the selection, or the whole document (press again to stop)', reading ? 'on' : ''), tb('■ Stop', () => stopReading())));
    } else {
      bar.append(
        g(tb('✦ Start from a starter…', () => showStarters(), 'Letter, résumé, essay, report, notes, blog post, story, screenplay'), tb('🕘 Snapshots', () => showSnapshots())),
        g(tb('New', () => W.newDoc()), tb('Open / upload a file…', () => CC.UI.open()), tb('Save', () => W.save()), tb('Save as…', () => W.save(true))),
        g(tb('Export…', () => W.exportDialog()), tb('Print…', () => W.print())),
        g(tb('Turn into a design', () => toDesign(), 'Sends each heading and paragraph to Design mode as text boxes')));
    }
    for (const add of W.extra[tab] || []) { const x = add(g, tb); if (x) bar.append(...[].concat(x)); }   // groups added by other files
    r.appendChild(bar);
    markToggles();
  };

  let reading = false;
  const stopReading = () => { if (window.speechSynthesis) speechSynthesis.cancel(); if (reading) { reading = false; ribbon(); } };
  const readAloud = () => {
    if (!window.speechSynthesis) return CC.toast('Read aloud is not available here.');
    if (reading) return stopReading();
    speechSynthesis.cancel();
    const s = getSelection().toString().trim() || plainText();
    const u = new SpeechSynthesisUtterance(s.slice(0, 32000));
    u.rate = 1;
    u.onend = u.onerror = () => { reading = false; ribbon(); };
    speechSynthesis.speak(u);
    reading = true; ribbon();
  };

  // the yellow marks of the last search go with the next change, with Escape, or with the next search
  let found = false;
  const clearFound = () => { if (!found) return; found = false; if (window.CSS && CSS.highlights) { CSS.highlights.delete('kc-find'); CSS.highlights.delete('kc-find-now'); } };
  // Find & replace: a bar that stays open above the page, with "2 of 7", next, previous and replace
  const look = { bar: null, q: '', r: '', mc: false, whole: false, hits: [], at: -1, soon: 0 };
  const findRe = () => {
    const t = look.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f = look.mc ? 'g' : 'gi';
    if (!look.whole) return new RegExp(t, f);
    try { return new RegExp('(?<![\\p{L}\\p{N}_])' + t + '(?![\\p{L}\\p{N}_])', f + 'u'); } catch (e) { return new RegExp('\\b' + t + '\\b', f); }
  };
  const allHits = () => {
    const list = [];
    if (look.q) { const re = findRe(); for (const b of blocks(true)) for (const m of textOf(b).matchAll(re)) { const rg = rangeFor(b, m.index, m.index + m[0].length); if (rg && !(CC.WSuggest && CC.WSuggest.gone(rg))) list.push(rg); } }
    return list;
  };
  const paintHits = (go) => {
    clearFound();
    const now = look.hits[look.at];
    if (window.CSS && CSS.highlights && typeof Highlight !== 'undefined' && look.hits.length) {
      CSS.highlights.set('kc-find', new Highlight(...look.hits));
      if (now) { const h = new Highlight(now); h.priority = 1; CSS.highlights.set('kc-find-now', h); }
      found = true;
    }
    if (now && go) { if (W.reveal) W.reveal(now.startContainer); now.startContainer.parentElement.scrollIntoView({ block: 'center' }); }
    if (!look.bar) return;
    look.bar.querySelector('.w-find-n').textContent = !look.q ? '' : look.hits.length ? `${look.at + 1} of ${look.hits.length}` : 'Nothing found';
    look.bar.querySelectorAll('[data-hit]').forEach((b) => (b.disabled = !look.hits.length || (b.dataset.hit === 'edit' && !body.isContentEditable)));
  };
  // which one is "this one": the first at or after a place in the text (the cursor), else the first of all
  const hitFrom = (rg) => {
    if (!look.hits.length) return -1;
    if (!rg || !body.contains(rg.startContainer)) return 0;
    const i = look.hits.findIndex((h) => h.compareBoundaryPoints(Range.START_TO_START, rg) >= 0);
    return i < 0 ? 0 : i;
  };
  const caretNow = () => { const s = getSelection(); return s.rangeCount && body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; };
  const seek = (go) => { const from = look.hits[look.at] || caretNow(); look.hits = allHits(); look.at = hitFrom(from); paintHits(go); };
  const recount = () => { clearTimeout(look.soon); look.soon = setTimeout(() => { if (look.bar) { look.hits = allHits(); look.at = Math.min(Math.max(look.at, 0), look.hits.length - 1); paintHits(false); } }, 250); };
  W.findNext = (by = 1) => {
    if (!look.hits.length) return;
    look.at = (look.at + by + look.hits.length) % look.hits.length;
    paintHits(true);
  };
  W.findClose = () => {
    if (!look.bar) return;
    clearTimeout(look.soon);
    const rg = look.hits[look.at], had = look.bar.contains(document.activeElement);
    look.bar.remove(); look.bar = null; look.hits = []; look.at = -1; clearFound();
    if (had) { body.focus({ preventScroll: true }); if (rg && body.contains(rg.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(rg); } }
  };
  const putIn = (rg) => {
    const s = getSelection(); s.removeAllRanges(); s.addRange(rg);
    if (!typeIn(look.r)) { rg.deleteContents(); if (look.r) rg.insertNode(document.createTextNode(look.r)); }
  };
  const replaceOne = () => {
    const rg = look.hits[look.at]; if (!rg || !body.isContentEditable) return;
    const back = document.activeElement;
    body.focus({ preventScroll: true });
    batch = true; try { putIn(rg); } finally { batch = false; }
    const after = caretNow(); if (after) after.collapse(false);
    changed();
    look.hits = allHits(); look.at = hitFrom(after); paintHits(true);
    if (back && look.bar && look.bar.contains(back)) back.focus({ preventScroll: true });
  };
  const replaceAll = async () => {
    if (!body.isContentEditable) return;
    const list = allHits(), n = list.length;
    // the text as it was is kept as a snapshot, and every change goes through the editor, so Undo knows about it
    const kept = n ? snapshot('Before replacing').catch(() => {}) : null;
    body.focus({ preventScroll: true });
    batch = true;
    try { for (const rg of list.reverse()) putIn(rg); } finally { batch = false; }
    if (n) changed();
    look.at = -1; seek(false);
    await kept;
    CC.toast(n ? `Replaced ${n} time${n === 1 ? '' : 's'}. Undo steps back, and Snapshots has the text from before.` : 'Nothing to replace.', 5000);
  };
  W.find = (word, whole) => {
    const s = getSelection(), picked = typeof word === 'string' ? word : (s.rangeCount && body.contains(s.anchorNode) ? s.toString() : '');
    if (picked.trim() && picked.length < 80 && !/\n/.test(picked)) { look.q = picked; look.at = -1; look.hits = []; }
    if (typeof word === 'string') look.whole = !!whole;
    if (look.bar) look.bar.remove();
    const f = el('input', { class: 'w-find-q', placeholder: 'Find', value: look.q, oninput: () => { look.q = f.value; seek(true); } });
    const r = el('input', { class: 'w-find-r', placeholder: 'Replace with (optional)', value: look.r, oninput: () => (look.r = r.value) });
    const tick = (key, label) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: look[key] ? true : null, onchange: (e) => { look[key] = e.target.checked; seek(true); } }), label);
    const b = (label, fn, title, kind) => el('button', { onclick: fn, title, 'data-hit': kind || 'go' }, label);
    look.bar = el('div', { class: 'w-find', role: 'search', onkeydown: (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); W.findClose(); }
      else if (e.key === 'Enter' && e.target === f) { e.preventDefault(); W.findNext(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Enter' && e.target === r) { e.preventDefault(); replaceOne(); }
    } }, f, el('span', { class: 'w-find-n', 'aria-live': 'polite' }), b('▲', () => W.findNext(-1), 'Previous (⇧⌘G)'), b('▼', () => W.findNext(1), 'Next (⌘G)'),
      tick('mc', 'Match case'), tick('whole', 'Whole words'), r, b('Replace', replaceOne, 'Replace this one and go to the next', 'edit'), b('Replace all', replaceAll, 'Replace every one', 'edit'),
      el('button', { class: 'w-find-x', title: 'Close', onclick: () => W.findClose() }, '✕'));
    $('.w-main', root).before(look.bar);
    seek(true); f.focus(); f.select();
  };

  const toDesign = () => {
    const [pw, ph] = paperSize(), { m, l: padL, r: padR } = pads();
    const d = CC.newDoc(pw, ph);
    d.title = doc.title;
    let page = d.pages[0], y = m;
    const sizes = { H1: 40, H2: 30, H3: 24, H4: 20 };
    for (const b of blocks(true)) {
      const text = (b.tagName === 'LI' ? '• ' : '') + (b.querySelector(BLK) ? textOf(b) : b.innerText).trim();
      if (!text.trim()) continue;
      const t = CC.make.text({ x: padL, y, w: pw - padL - padR, text, size: sizes[b.tagName] || 16, weight: sizes[b.tagName] ? 700 : 400, font: 'Georgia', lh: 1.4 });
      CC.R.fitText(t);
      if (y + t.h > ph - m) { page = CC.newPage(pw, ph); d.pages.push(page); y = m; t.y = y; }
      page.items.push(t);
      y += t.h + 12;
    }
    CC.UI.openDoc(d, null);
  };

  // ---------- DOCX writer ----------
  const docxEsc = (s) => CC.esc(s).replace(/&apos;/g, "'");
  // a web or mail address as the file wants it, or '' for anything else (a jump inside the document stays plain text)
  const linkOf = (h) => { if (!/^\s*(https?:|mailto:)/i.test(h || '')) return ''; try { return new URL(h.trim()).href; } catch (e) { return ''; } };
  const pngOf = (img) => {
    if (!img.complete || !img.naturalWidth) return '';
    try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png'); } catch (e) { return ''; }
  };
  // How big a picture is on the page: the size it was given there (a share of its column, or a length), else its own;
  // never wider than its column or its table cell.
  const picSize = (img) => {
    const n = Math.max(1, doc.page.columns || 1), cell = img.closest && img.closest('td,th');
    let room = (paperSize()[0] - pads().l - pads().r - 40 * (n - 1)) / n;
    if (cell && cell.clientWidth) { const cs = getComputedStyle(cell); room = Math.max(16, Math.min(room, cell.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0))); }
    const w0 = img.naturalWidth || img.width || 300, h0 = img.naturalHeight || img.height || 200;
    const px = (v) => { const p = ptOf(v); return p > 0 ? p / 0.75 : 0; }, st = img.style;
    let w = /%$/.test(st.width) ? (room * parseFloat(st.width)) / 100 : px(st.width), h = px(st.height);
    if (!w && !h) { w = w0; h = h0; } else if (!h) h = (w * h0) / w0; else if (!w) w = (h * w0) / h0;
    const k = Math.min(1, room / w);
    return [w * k, h * k];
  };
  const runsOf = (node, st, out, media) => {
    if (node.nodeType === 3) {
      if (!node.data) return;
      const rp = [];
      if (st.font) rp.push(`<w:rFonts w:ascii="${docxEsc(st.font)}" w:hAnsi="${docxEsc(st.font)}"/>`);
      if (st.b) rp.push('<w:b/>'); if (st.i) rp.push('<w:i/>'); if (st.s) rp.push('<w:strike/>');
      if (st.color) rp.push(`<w:color w:val="${CC.toHex6(st.color).slice(1)}"/>`);
      if (st.size) rp.push(`<w:sz w:val="${Math.round(st.size * 2)}"/>`);
      if (st.u) rp.push('<w:u w:val="single"/>');
      if (st.hl) rp.push(`<w:shd w:val="clear" w:color="auto" w:fill="${CC.toHex6(st.hl).slice(1)}"/>`);
      if (st.sup) rp.push('<w:vertAlign w:val="superscript"/>'); if (st.sub) rp.push('<w:vertAlign w:val="subscript"/>');
      const run = (inner) => `<w:r>${rp.length ? `<w:rPr>${rp.join('')}</w:rPr>` : ''}${inner}</w:r>`, words = (t) => `<w:t xml:space="preserve">${docxEsc(t)}</w:t>`;
      // in a Code paragraph a new line is a new line; anywhere else it is only a space
      if (st.pre) { const ls = node.data.split('\n'); if (ls.length > 1 && !ls[ls.length - 1] && !node.nextSibling) ls.pop(); out.push(run(ls.map(words).join('<w:br/>'))); } else out.push(run(words(node.data.replace(/\n/g, ' '))));
      return;
    }
    if (node.nodeType !== 1) return;
    const t = node.tagName, s = Object.assign({}, st), cs = node.style;
    if (/^(INS|DEL)$/.test(t) && node.classList.contains('sg') && CC.WSuggest) {   // a suggested change goes out as one
      const k = []; for (const c of node.childNodes) runsOf(c, s, k, media);
      out.push(CC.WSuggest.docxWrap(node, k.join(''))); return;
    }
    if (t === 'BR') { out.push('<w:r><w:br/></w:r>'); return; }
    // figure numbers and the words that point at them go out as fields, so a word processor can renumber them too
    const field = (code) => { const k = []; for (const c of node.childNodes) runsOf(c, s, k, media); out.push(`<w:fldSimple w:instr=" ${code} ">${k.join('')}</w:fldSimple>`); };
    const figId = (v) => String(v || '').replace(/\W/g, '');
    // a footnote made here goes out as a real one (see realNotes)
    if (t === 'SUP' && media.notes && media.notes.ids[node.dataset.fn]) { out.push(`<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${media.notes.kind}Reference w:id="${media.notes.ids[node.dataset.fn]}"/></w:r>`); return; }
    if (node.classList.contains('idx')) {
      for (const c of node.childNodes) runsOf(c, s, out, media);
      out.push(`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> XE "${docxEsc(String(node.dataset.idx || node.textContent).replace(/["\\:]/g, ' '))}" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`);
      return;
    }
    if (node.classList.contains('cap')) {
      if (node.previousSibling) out.push('<w:r><w:br/></w:r>');
      const n = node.querySelector('.fig-n'); if (n) out.push(`<w:bookmarkStart w:id="${(media.fig = (media.fig || 7000) + 1)}" w:name="epicfig_${figId(n.dataset.fig)}"/>`);
      for (const c of node.childNodes) runsOf(c, s, out, media);
      return;
    }
    if (node.classList.contains('fig-n')) { field('SEQ Figure \\* ARABIC'); if (node.closest('.cap')) out.push(`<w:bookmarkEnd w:id="${media.fig}"/>`); return; }
    if (node.classList.contains('fig-ref')) { field(`REF epicfig_${figId(node.dataset.to)} \\h`); return; }
    if (t === 'IMG') {
      const own = /^data:image\/(png|jpe?g|gif);base64,(.+)$/, src = node.getAttribute('src') || '';
      const m = src.match(own) || pngOf(node).match(own);   // a kind of picture the file format does not take goes in as PNG
      if (!m) { media.lost = (media.lost || 0) + 1; return; }
      const idx = media.length + 1, ext = m[1].replace('jpeg', 'jpg');
      media.push({ name: `media/image${idx}.${ext}`, data: CC.b64ToBytes(m[2]), ext });
      const [w, h] = picSize(node), cx = Math.round(w * 9525), cy = Math.round(h * 9525);
      out.push(`<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${idx}" name="Picture ${idx}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${idx}" name="image${idx}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${idx}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`);
      return;
    }
    if (t === 'B' || t === 'STRONG' || +cs.fontWeight >= 600 || cs.fontWeight === 'bold') s.b = true;
    if (t === 'I' || t === 'EM' || cs.fontStyle === 'italic') s.i = true;
    if (t === 'U' || /underline/.test(cs.textDecoration || cs.textDecorationLine)) s.u = true;
    if (t === 'S' || t === 'STRIKE' || t === 'DEL' || /line-through/.test(cs.textDecoration || cs.textDecorationLine)) s.s = true;
    if (t === 'SUP') s.sup = true; if (t === 'SUB') s.sub = true;
    if (t === 'A') { s.u = true; s.color = '#2f5fd0'; }
    const talk = t === 'MARK' && node.classList.contains('comment') ? (doc.comments || []).findIndex((c) => c.id === node.dataset.cid) : -1;
    if (t === 'MARK' && !node.classList.contains('comment')) s.hl = '#fff176';
    if (cs.color) s.color = cs.color.startsWith('rgb') || cs.color.startsWith('#') ? CC.toHex6(cs.color) : s.color;
    if (cs.backgroundColor && cs.backgroundColor !== 'transparent') s.hl = CC.toHex6(cs.backgroundColor);
    if (cs.fontFamily) s.font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    if (cs.fontSize) { const v = parseFloat(cs.fontSize); s.size = /pt/.test(cs.fontSize) ? v : /px/.test(cs.fontSize) ? v * 0.75 : s.size; }
    if (t === 'FONT') { if (node.getAttribute('color')) s.color = node.getAttribute('color'); if (node.getAttribute('face')) s.font = node.getAttribute('face'); }
    if (t === 'PRE') s.pre = true;
    const href = t === 'A' ? linkOf(node.getAttribute('href')) : '';
    if (!href) {
      // words under a comment: a place holder on either side, which notesIn() below turns into the real thing
      if (talk >= 0) out.push(`<!--cs ${talk}-->`);
      for (const c of node.childNodes) runsOf(c, s, out, media);
      if (talk >= 0) out.push(`<!--ce ${talk}-->`);
      return;
    }
    const inner = [];
    for (const c of node.childNodes) runsOf(c, s, inner, media);
    const links = media.links || (media.links = []);
    if (!links.includes(href)) links.push(href);
    if (inner.length) out.push(`<w:hyperlink r:id="rLnk${links.indexOf(href) + 1}" w:history="1">${inner.join('')}</w:hyperlink>`);
  };
  // CSS length → points
  const ptOf = (v) => { if (!v) return null; const n = parseFloat(v); return isNaN(n) ? null : /px$/.test(v) ? n * 0.75 : /pt$/.test(v) ? n : /in$/.test(v) ? n * 72 : /cm$/.test(v) ? n * 28.3465 : /mm$/.test(v) ? n * 2.83465 : null; };
  const tw20 = (points) => Math.round(points * 20);
  // one side of a border, as written in the element's own style
  const bdrXml = (cs, S, tag) => {
    const st = cs['border' + S + 'Style'], w = ptOf(cs['border' + S + 'Width']);
    if (st === 'none') return `<w:${tag} w:val="nil"/>`;
    if (!st || !w) return '';
    const col = cs['border' + S + 'Color'], pad = ptOf(cs['padding' + S]) || 0;
    return `<w:${tag} w:val="${{ dashed: 'dashed', dotted: 'dotted', double: 'double' }[st] || 'single'}" w:sz="${Math.max(2, Math.round(w * 8))}" w:space="${tag === 'top' || tag === 'bottom' || tag === 'left' || tag === 'right' ? Math.round(Math.min(31, pad)) : 0}" w:color="${col ? CC.toHex6(col).slice(1) : 'auto'}"/>`;
  };
  // paragraph settings, in the order the file format wants them
  const pPr = (style, b, extra = '') => {
    const cs = (b && b.style) || {};
    const al = { center: 'center', right: 'right', justify: 'both' }[cs.textAlign];
    const bd = b ? ['Top', 'Left', 'Bottom', 'Right'].map((S) => bdrXml(cs, S, S.toLowerCase())).filter((x) => !/nil/.test(x)).join('') : '';
    const shd = cs.backgroundColor && cs.backgroundColor !== 'transparent' ? `<w:shd w:val="clear" w:color="auto" w:fill="${CC.toHex6(cs.backgroundColor).slice(1)}"/>` : '';
    const sp = [];
    const mt = ptOf(cs.marginTop), mb = ptOf(cs.marginBottom);
    if (mt != null) sp.push(`w:before="${tw20(mt)}"`); if (mb != null) sp.push(`w:after="${tw20(mb)}"`);
    if (cs.lineHeight) { const lp = ptOf(cs.lineHeight), n = parseFloat(cs.lineHeight); if (lp != null) sp.push(`w:line="${tw20(lp)}" w:lineRule="exact"`); else if (n > 0) sp.push(`w:line="${Math.round((n / 1.2) * 240)}" w:lineRule="auto"`); }
    const ind = [];
    const ml = ptOf(cs.marginLeft), mr = ptOf(cs.marginRight), ti = ptOf(cs.textIndent);
    if (ml) ind.push(`w:left="${tw20(ml)}"`); if (mr) ind.push(`w:right="${tw20(mr)}"`);
    if (ti > 0) ind.push(`w:firstLine="${tw20(ti)}"`); else if (ti < 0) ind.push(`w:hanging="${tw20(-ti)}"`);
    return `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}${bd ? `<w:pBdr>${bd}</w:pBdr>` : ''}${shd}${sp.length ? `<w:spacing ${sp.join(' ')}/>` : ''}${ind.length ? `<w:ind ${ind.join(' ')}/>` : ''}${al ? `<w:jc w:val="${al}"/>` : ''}${CC.WSuggest ? CC.WSuggest.docxPara(b) : ''}</w:pPr>`;
  };
  // the look a block gives all its text (font, size, colour, bold), so each run carries it
  const seed = (b) => {
    const s = {};
    if (b.tagName === 'PRE') s.pre = true;
    // nearest wins: the block's own look, then that of what it sits in (a table cell, a table, a list, a box)
    for (let e = b; e && e !== body && e.style; e = e.parentElement) {
      const cs = e.style;
      if (s.font === undefined && cs.fontFamily) s.font = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (s.size === undefined) { const fs = ptOf(cs.fontSize); if (fs) s.size = fs; }
      if (s.color === undefined && cs.color) s.color = CC.toHex6(cs.color);
      if (s.b === undefined && cs.fontWeight) s.b = +cs.fontWeight >= 600 || cs.fontWeight === 'bold';
      if (s.b === undefined && e.tagName === 'TH') s.b = true;
      if (s.i === undefined && cs.fontStyle) s.i = cs.fontStyle === 'italic';
    }
    if (!s.b) delete s.b;
    if (!s.i) delete s.i;
    return s;
  };
  let olNums = [];   // the numbered lists found while writing the body: [level, first number]
  const docxBody = (media) => {
    let out = [];
    const [pageW] = paperSize(), fullTw = Math.round((pageW - pads().l - pads().r) * 15);
    // a picture with text beside it: a frame in the file
    const beside = (b) => { const m = b.className.match(/\bpic-([lr])\b/), i = m && b.querySelector('img'); return i ? `<w:framePr w:w="${Math.round(picSize(i)[0] * 15)}" w:hSpace="180" w:wrap="around" w:vAnchor="text" w:hAnchor="margin" w:xAlign="${m[1] === 'l' ? 'left' : 'right'}" w:y="1"/>` : ''; };
    const para = (b, style, extra, kids) => { const runs = []; for (const c of kids || b.childNodes) runsOf(c, seed(b), runs, media); out.push(`<w:p>${pPr(style, b, extra)}${runs.join('')}</w:p>`); };
    // what is inside a table cell: one paragraph, or its own paragraphs, lists and tables
    const cellXml = (c) => {
      const blocky = [...c.children].some((k) => /^(P|DIV|UL|OL|H[1-6]|TABLE|BLOCKQUOTE|PRE)$/.test(k.tagName));
      if (!blocky) { const runs = []; for (const x of c.childNodes) runsOf(x, seed(c), runs, media); return `<w:p>${runs.join('')}</w:p>`; }
      const keep = out; out = [];
      walk(c);
      let inner = out.join(''); out = keep;
      if (!inner || /<\/w:tbl>$/.test(inner)) inner += '<w:p/>';
      return inner;
    };
    // every numbered list gets its own numbering in the file, so it starts where it does on the page (1, or the number it carries on from)
    olNums = [];
    const olNum = (ol, lvl) => { olNums.push([Math.max(0, Math.min(8, lvl)), Math.max(1, parseInt(ol.getAttribute('start'), 10) || 1)]); return 2 + olNums.length; };
    const walk = (node, listLevel = -1, listKind = null) => {
      for (const b of node.childNodes) {
        if (b.nodeType === 3) { if (b.data.trim()) out.push(`<w:p><w:r><w:t xml:space="preserve">${docxEsc(b.data)}</w:t></w:r></w:p>`); continue; }
        if (b.nodeType !== 1) continue;
        const t = b.tagName;
        if (media.notes && b.classList.contains('footnotes')) continue;   // they go into a part of their own
        if (b.classList.contains('idx-list')) {
          // the list goes out as an index field, so a word processor can fill in its own page numbers
          const ps = [...b.querySelectorAll('p')], rows = ps.slice(1);
          if (ps[0]) para(ps[0]);
          rows.forEach((p, i) => { const runs = []; for (const c of p.childNodes) runsOf(c, seed(p), runs, media); const fc = (k) => `<w:r><w:fldChar w:fldCharType="${k}"/></w:r>`;
            out.push(`<w:p>${pPr(null, p)}${i ? '' : fc('begin') + '<w:r><w:instrText xml:space="preserve"> INDEX \\c "1" </w:instrText></w:r>' + fc('separate')}${runs.join('')}${i === rows.length - 1 ? fc('end') : ''}</w:p>`); });
          continue;
        }
        // a heading stays with the paragraph after it, but is not tied to a table: some programs then move the heading
        // and the whole table to a new page and leave half a page empty
        if (/^H[1-6]$/.test(t)) para(b, { H1: 'Title', H2: 'Heading1', H3: 'Heading2', H4: 'Heading3', H5: 'Heading3', H6: 'Heading3' }[t], t !== 'H1' && b.nextElementSibling && b.nextElementSibling.tagName === 'TABLE' ? '<w:keepNext w:val="0"/>' : '');
        else if (t === 'P' || t === 'DIV' && !b.querySelector('p,table,ul,ol,h1,h2,h3')) { if (b.classList.contains('pagebreak')) out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); else para(b, null, beside(b)); }
        else if (t === 'BLOCKQUOTE') para(b, 'Quote');
        else if (t === 'PRE') para(b, 'Code');
        else if (t === 'UL' || t === 'OL') walk(b, listLevel + 1, t === 'OL' ? olNum(b, listLevel + 1) : 1);
        else if (t === 'LI') {
          const nested = [...b.children].filter((c) => c.tagName === 'UL' || c.tagName === 'OL');
          para(b, 'ListParagraph', `<w:numPr><w:ilvl w:val="${Math.min(8, Math.max(0, listLevel))}"/><w:numId w:val="${listKind || 1}"/></w:numPr>`, [...b.childNodes].filter((c) => !nested.includes(c)));
          nested.forEach((nl) => walk(nl, listLevel + 1, nl.tagName === 'OL' ? olNum(nl, listLevel + 1) : 1));
        } else if (t === 'TABLE') {
          const rows = [...b.rows];
          const cols = Math.max(1, ...rows.map((r) => [...r.cells].reduce((a, c) => a + (c.colSpan || 1), 0)));
          // width, column widths, row heights, cell colours, borders and merged cells all go into the file
          const wCss = b.style.width || '';
          let tblTw = fullTw, tblW = '<w:tblW w:w="5000" w:type="pct"/>';
          if (ptOf(wCss)) { tblTw = Math.min(fullTw, tw20(ptOf(wCss))); tblW = `<w:tblW w:w="${tblTw}" w:type="dxa"/>`; }
          else if (/%$/.test(wCss) && parseFloat(wCss) > 0) { const pc = Math.min(100, parseFloat(wCss)); tblTw = Math.round((fullTw * pc) / 100); tblW = `<w:tblW w:w="${Math.round(pc * 50)}" w:type="pct"/>`; }
          const colEls = [...b.children].filter((k) => k.tagName === 'COLGROUP').flatMap((k) => [...k.children]);
          const fixed = colEls.length === cols;
          let grid = fixed ? colEls.map((c) => parseFloat(c.style.width) || 100 / cols) : null;
          if (!grid) {
            // no set widths: the widths the table has on the page; when it is not laid out, by how much each column holds
            const plain = rows.find((r) => r.cells.length === cols && [...r.cells].every((c) => (c.colSpan || 1) === 1));
            if (plain && plain.cells[0].offsetWidth > 0) grid = [...plain.cells].map((c) => c.offsetWidth);
            else {
              grid = Array(cols).fill(6);
              for (const r of rows) { let k = 0; for (const c of r.cells) { const sp = c.colSpan || 1; if (sp === 1) grid[k] = Math.max(grid[k], Math.min(48, Math.max(...(c.innerText || c.textContent || '').split('\n').map((l) => l.trim().length)))); k += sp; } }
              const all = grid.reduce((a, g) => a + g, 0);
              grid = grid.map((g) => Math.max(g, all * 0.12));
            }
          }
          const gsum = grid.reduce((a, g) => a + g, 0) || 1;
          grid = grid.map((g) => Math.round((tblTw * g) / gsum));
          const jc = b.style.marginLeft === 'auto' ? (b.style.marginRight === 'auto' ? 'center' : 'right') : '';
          out.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/>${tblW}${jc ? `<w:jc w:val="${jc}"/>` : ''}${fixed ? '<w:tblLayout w:type="fixed"/>' : ''}</w:tblPr><w:tblGrid>${grid.map((g) => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>`);
          const carry = [];   // per column: a tall merged cell from a row above that still covers this row
          for (const r of rows) {
            const rh = ptOf(r.style.height);
            out.push(`<w:tr>${rh ? `<w:trPr><w:trHeight w:val="${tw20(rh)}"/></w:trPr>` : ''}`);
            let col = 0;
            const covered = () => { while (carry[col] && carry[col].left > 0) { const k = carry[col]; out.push(`<w:tc><w:tcPr><w:tcW w:w="${k.w}" w:type="dxa"/>${k.span > 1 ? `<w:gridSpan w:val="${k.span}"/>` : ''}<w:vMerge/>${k.shade}</w:tcPr><w:p/></w:tc>`); k.left--; col += k.span; } };
            for (const c of r.cells) {
              covered();
              const span = c.colSpan || 1, rs = c.rowSpan || 1, cs = c.style;
              const w = grid.slice(col, col + span).reduce((a, g) => a + g, 0) || Math.round(tblTw / cols);
              const shade = cs.backgroundColor && cs.backgroundColor !== 'transparent' ? `<w:shd w:val="clear" w:color="auto" w:fill="${CC.toHex6(cs.backgroundColor).slice(1)}"/>` : '';
              const bd = ['Top', 'Left', 'Bottom', 'Right'].map((S) => bdrXml(cs, S, S.toLowerCase()).replace(/ w:space="\d+"/, ' w:space="0"')).join('');
              const pads = ['Top', 'Left', 'Bottom', 'Right'].map((S) => [S.toLowerCase(), ptOf(cs['padding' + S])]).filter((x) => x[1] != null);
              const mar = pads.length ? `<w:tcMar>${pads.map(([k, v]) => `<w:${k} w:w="${tw20(v)}" w:type="dxa"/>`).join('')}</w:tcMar>` : '';
              const va = cs.verticalAlign === 'middle' ? '<w:vAlign w:val="center"/>' : cs.verticalAlign === 'bottom' ? '<w:vAlign w:val="bottom"/>' : '';
              out.push(`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${rs > 1 ? '<w:vMerge w:val="restart"/>' : ''}${bd ? `<w:tcBorders>${bd}</w:tcBorders>` : ''}${shade}${mar}${va}</w:tcPr>${cellXml(c)}</w:tc>`);
              if (rs > 1) carry[col] = { left: rs - 1, span, w, shade };
              col += span;
            }
            covered();
            out.push('</w:tr>');
          }
          out.push('</w:tbl>');
        } else if (t === 'HR') out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr></w:pPr></w:p>');
        else walk(b, listLevel, listKind);
      }
    };
    walk(body);
    return out.join('');
  };
  // Make a .docx from any HTML (used by "Convert to Word") without touching the open document.
  W.docxFromHtml = (html, title) => {
    const early = !body;   // asked before Write mode has started (a script can be that quick): a spare sheet does the job
    if (early) body = document.createElement('div');
    const keepHtml = body.innerHTML, keepDoc = doc;
    doc = Object.assign(blank(), { title: title || 'Document', html });
    body.innerHTML = sanitize(html);
    try { return W.docx(); } finally { body.innerHTML = keepHtml; doc = keepDoc; if (early) body = null; }
  };
  // ---------- comments in a DOCX ----------
  // Every message gets a number of its own; the answers in a thread cover the same words as its first message.
  const notesOut = () => {
    const list = [];
    (doc.comments || []).forEach((c, i) => {
      const first = list.length;
      [c, ...(c.replies || [])].forEach((m, j) => list.push({ n: list.length, thread: i, up: j ? first : -1, by: m.by || 'Unknown', at: +m.at || 0, text: String(m.text || ''), done: !!c.done }));
    });
    return list;
  };
  const notesIn = (xml, list) => {
    const of = (i) => list.filter((m) => m.thread === i);
    const from = (i) => of(i).map((m) => `<w:commentRangeStart w:id="${m.n}"/>`).join('');
    const seal = (i) => of(i).map((m) => `<w:r><w:commentReference w:id="${m.n}"/></w:r>`).join('');
    const to = (i) => of(i).map((m) => `<w:commentRangeEnd w:id="${m.n}"/>`).join('') + seal(i);
    const last = {}, begun = {}, used = new Set();
    for (const m of xml.matchAll(/<!--ce (\d+)-->/g)) last[m[1]] = m.index;
    let out = xml.replace(/<!--c([se]) (\d+)-->/g, (m, k, i, pos) => {
      if (k === 's') { if (begun[i]) return ''; begun[i] = 1; used.add(+i); return from(+i); }
      return last[i] === pos ? to(+i) : '';
    });
    // the words of a comment may be gone: it then hangs on the end of the text, so that it isn't lost
    const loose = [...new Set(list.map((m) => m.thread))].filter((i) => !used.has(i)).map(seal).join('');
    if (loose) { const p = out.lastIndexOf('</w:p>'); out = p < 0 ? out + `<w:p>${loose}</w:p>` : out.slice(0, p) + loose + out.slice(p); }
    return out;
  };
  const NOTE_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14"';
  const noteFiles = (list, head) => {
    const para = (n) => (0x10000000 + n * 7 + 1).toString(16).toUpperCase().padStart(8, '0');
    const two = (v) => String(v).padStart(2, '0');
    const when = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };
    const short = (by) => by.split(/\s+/).filter(Boolean).map((p) => [...p][0]).join('').slice(0, 3).toUpperCase();
    return [
      { name: 'word/comments.xml', data: head + `<w:comments ${NOTE_NS}>` + list.map((m) => `<w:comment w:id="${m.n}" w:author="${docxEsc(m.by)}"${m.at ? ` w:date="${when(m.at)}"` : ''} w:initials="${docxEsc(short(m.by))}"><w:p w14:paraId="${para(m.n)}"><w:r><w:annotationRef/></w:r><w:r>` +
        m.text.split('\n').map((l) => `<w:t xml:space="preserve">${docxEsc(l)}</w:t>`).join('<w:br/>') + '</w:r></w:p></w:comment>').join('') + '</w:comments>' },
      { name: 'word/commentsExtended.xml', data: head + '<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">' + list.map((m) => `<w15:commentEx w15:paraId="${para(m.n)}"${m.up >= 0 ? ` w15:paraIdParent="${para(m.up)}"` : ''} w15:done="${m.done ? 1 : 0}"/>`).join('') + '</w15:commentsEx>' },
    ];
  };
  // What the comments of a document say and which words they sit on. A DOCX that was opened here goes back into its
  // own file only while this is as it was: the kept file cannot take new comments.
  const figSign = (html) => {
    const s = String(html || ''); if (!/class="[^"]*\b(pic|cap|fig-n|fig-ref)\b/.test(s)) return '';
    const box = new DOMParser().parseFromString(s, 'text/html').body;
    return JSON.stringify([...box.querySelectorAll('p.pic,.cap,.fig-ref')].map((e) => [e.className, e.dataset.to || '', e.querySelector('img') ? e.querySelector('img').style.width : '', e.textContent.replace(/\s+/g, ' ').trim()]));
  };
  const notesSign = (comments, html) => {
    const list = comments || [];
    if (!list.length) return '';
    const box = new DOMParser().parseFromString(String(html || ''), 'text/html').body, plain = (e) => e.textContent.replace(/\s+/g, ' ').trim();
    const on = {};
    for (const m of box.querySelectorAll('mark.comment[data-cid]')) {
      const p = m.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,blockquote,pre') || m, o = (on[m.dataset.cid] = on[m.dataset.cid] || { words: '', near: [] });
      o.words += m.textContent; if (!o.near.includes(plain(p))) o.near.push(plain(p));
    }
    return JSON.stringify(list.map((c) => [c.by || '', c.text || '', (c.replies || []).map((r) => [r.by || '', r.text || '']), !!c.done, on[c.id] ? [on[c.id].words.replace(/\s+/g, ' '), on[c.id].near] : 0]));
  };
  // Footnotes made here become real notes in a Word file: at the end of the text, or at the foot of each page when
  // that is chosen on the Page tab. Notes that came in as plain numbers, or hold more than words, stay as text.
  const realNotes = () => {
    const box = body.querySelector('.footnotes'); if (!box || box.querySelector('img,table,mark.comment,ul,ol')) return null;
    const marks = [...body.querySelectorAll('sup.fn')].filter((s) => !box.contains(s)), ids = {}, list = [];
    for (const p of [...box.children]) {
      if (p.tagName === 'HR' || (!p.textContent.trim() && !p.dataset.fn)) continue;
      if (p.tagName !== 'P') return null;
      const id = p.dataset.fn;
      if (id) { if (ids[id] || !p.firstElementChild || p.firstElementChild.tagName !== 'SUP') return null; ids[id] = list.length + 1; list.push([p]); }
      else if (list.length && !/^\s*\d+\s*$/.test((p.querySelector('sup') || p).textContent)) list[list.length - 1].push(p);
      else return null;
    }
    if (!list.length || marks.length !== list.length || marks.some((m) => !ids[m.dataset.fn]) || new Set(marks.map((m) => m.dataset.fn)).size !== marks.length) return null;
    return { kind: doc.page.notesAt === 'page' ? 'footnote' : 'endnote', ids, list };
  };
  const noteParts = (notes, head) => {
    const k = notes.kind, media = [];
    const ref = `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${k}Ref/></w:r>`;
    const one = (ps) => ps.map((p, i) => { const runs = []; [...p.childNodes].forEach((c) => { if (!i && c === p.firstElementChild) return; runsOf(c, {}, runs, media); }); return `<w:p><w:pPr><w:spacing w:after="60"/></w:pPr>${i ? '' : ref}${runs.join('')}</w:p>`; }).join('');
    const line = (id, type, tag) => `<w:${k} w:type="${type}" w:id="${id}"><w:p><w:r><w:${tag}/></w:r></w:p></w:${k}>`;
    const data = head + `<w:${k}s xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${line(-1, 'separator', 'separator')}${line(0, 'continuationSeparator', 'continuationSeparator')}${notes.list.map((ps, i) => `<w:${k} w:id="${i + 1}">${one(ps)}</w:${k}>`).join('')}</w:${k}s>`;
    const files = [{ name: `word/${k}s.xml`, data }];
    if ((media.links || []).length) files.push({ name: `word/_rels/${k}s.xml.rels`, data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + media.links.map((h, i) => `<Relationship Id="rLnk${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${docxEsc(h)}" TargetMode="External"/>`).join('') + '</Relationships>' });
    return files;
  };
  W.docx = () => {
    const media = [];
    media.notes = realNotes();
    // column and picture sizes are read off the sheet, so it has to be laid out: Page view hides it
    const hid = !!(root && root.classList.contains('viewing'));
    let bodyXml;
    if (hid) root.classList.remove('viewing');
    try { bodyXml = W.unfolded ? W.unfolded(() => docxBody(media)) : docxBody(media); } finally { if (hid) root.classList.add('viewing'); }
    const said = notesOut();
    bodyXml = notesIn(bodyXml, said);
    W.docxLost = media.lost || 0;
    const [pw, ph] = paperSize(), m = MARGINS[doc.page.margin][0];
    const tw = (px) => Math.round(px * 15); // px → twentieths of a point
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const NSW = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    const pn = numSet(), pst = NUMSTYLES[pn.style], numTop = doc.page.pageNumbers && pn.pos[0] === 't', numBot = doc.page.pageNumbers && pn.pos[0] === 'b';
    const skip1 = doc.page.pageNumbers && pn.skipFirst;
    const hdr = doc.page.header || numTop ? `<w:headerReference w:type="default" r:id="rHdr"/>` + (skip1 && doc.page.header ? '<w:headerReference w:type="first" r:id="rHdrF"/>' : '') : '';
    const ftr = doc.page.footer || numBot ? `<w:footerReference w:type="default" r:id="rFtr"/>` + (skip1 && doc.page.footer ? '<w:footerReference w:type="first" r:id="rFtrF"/>' : '') : '';
    const pgNum = doc.page.pageNumbers ? `<w:pgNumType w:fmt="${{ roman: 'lowerRoman', ROMAN: 'upperRoman', alpha: 'lowerLetter' }[pst[2]] || 'decimal'}" w:start="${pn.start}"/>` : '';
    const headNum = (l) => (doc.page.headNums ? `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="${3 + olNums.length}"/></w:numPr>` : '');
    const sect = `<w:sectPr>${hdr}${ftr}<w:pgSz w:w="${tw(pw)}" w:h="${tw(ph)}"${doc.page.landscape ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(m)}" w:right="${tw(pads().r)}" w:bottom="${tw(m)}" w:left="${tw(pads().l)}" w:header="708" w:footer="708" w:gutter="0"/>${doc.page.lineNums ? '<w:lnNumType w:countBy="1" w:restart="newPage"/>' : ''}${pgNum}${doc.page.columns > 1 ? `<w:cols w:num="${doc.page.columns}" w:space="720"/>` : ''}${skip1 ? '<w:titlePg/>' : ''}</w:sectPr>`;
    const styleP = (id, name, rpr, ppr = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:rPr>${rpr}</w:rPr></w:style>`;
    const styles = head + `<w:styles ${NSW}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${docxEsc(doc.page.font || 'Georgia')}" w:hAnsi="${docxEsc(doc.page.font || 'Georgia')}"/><w:sz w:val="${Math.round((doc.page.fontSize || 12) * 2)}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="200" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      styleP('Title', 'Title', '<w:b/><w:sz w:val="56"/>', '<w:spacing w:after="240"/>') + styleP('Heading1', 'heading 1', '<w:b/><w:sz w:val="40"/>', `<w:keepNext/>${headNum(0)}<w:spacing w:before="360" w:after="120"/>` + '<w:outlineLvl w:val="0"/>') +
      styleP('Heading2', 'heading 2', '<w:b/><w:sz w:val="32"/>', `<w:keepNext/>${headNum(1)}<w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/>`) + styleP('Heading3', 'heading 3', '<w:b/><w:sz w:val="28"/>', `<w:keepNext/>${headNum(2)}<w:outlineLvl w:val="2"/>`) +
      styleP('Quote', 'Quote', '<w:i/><w:color w:val="555555"/>', '<w:ind w:left="720"/>') + styleP('Code', 'Code', '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/>') + styleP('ListParagraph', 'List Paragraph', '', '<w:spacing w:after="60"/>') +
      '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideV w:val="single" w:sz="4" w:color="BBBBBB"/></w:tblBorders></w:tblPr></w:style></w:styles>';
    const lvls = (kind) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${kind === 'bullet' ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3]}"/><w:lvlText w:val="${kind === 'bullet' ? ['•', '◦', '▪'][i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
    const numbering = head + `<w:numbering ${NSW}><w:abstractNum w:abstractNumId="0">${lvls('bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvls('number')}</w:abstractNum>${doc.page.headNums ? `<w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="multilevel"/>${[0, 1, 2].map((l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="Heading${l + 1}"/><w:suff w:val="space"/><w:lvlText w:val="${['%1', '%1.%2', '%1.%2.%3'][l]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="0" w:firstLine="0"/></w:pPr></w:lvl>`).join('')}</w:abstractNum>` : ''}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>${olNums.map(([l, st], i) => `<w:num w:numId="${3 + i}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="${st}"/></w:lvlOverride></w:num>`).join('')}${doc.page.headNums ? `<w:num w:numId="${3 + olNums.length}"><w:abstractNumId w:val="2"/></w:num>` : ''}</w:numbering>`;
    const docXml = head + `<w:document ${NSW}><w:body>${bodyXml}${sect}</w:body></w:document>`;
    const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
    const docRels = head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rel('rStyles', 'styles', 'styles.xml') + rel('rNum', 'numbering', 'numbering.xml') +
      (media.notes ? rel('rNotes', media.notes.kind + 's', media.notes.kind + 's.xml') : '') +
      (said.length ? rel('rCmt', 'comments', 'comments.xml') + '<Relationship Id="rCmtX" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>' : '') +
      (hdr ? rel('rHdr', 'header', 'header1.xml') : '') + (ftr ? rel('rFtr', 'footer', 'footer1.xml') : '') + (hdr.includes('rHdrF') ? rel('rHdrF', 'header', 'header2.xml') : '') + (ftr.includes('rFtrF') ? rel('rFtrF', 'footer', 'footer2.xml') : '') + media.map((m2, i) => rel('rImg' + (i + 1), 'image', m2.name)).join('') +
      (media.links || []).map((h, i) => `<Relationship Id="rLnk${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${docxEsc(h)}" TargetMode="External"/>`).join('') + '</Relationships>';
    const fld = (code) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const txt = (t) => `<w:r><w:t xml:space="preserve">${docxEsc(t)}</w:t></w:r>`;
    const numRuns = () => numTpl().split(/(\{n\}|\{N\})/).filter(Boolean).map((t) => (t === '{n}' ? fld('PAGE') : t === '{N}' ? fld('NUMPAGES') : txt(t))).join('');
    const hfP = (jc, runs) => `<w:p><w:pPr><w:jc w:val="${jc}"/></w:pPr>${runs}</w:p>`;
    // text sits in the middle; a centred number shares its line, a left or right number gets a line of its own
    const hf = (tag, text, withNum) => {
      const side = { l: 'left', c: 'center', r: 'right' }[pn.pos[1]];
      const ps = !withNum ? hfP('center', text ? txt(text) : '') : side === 'center' ? hfP('center', (text ? txt(text + '   ') : '') + numRuns()) : (text ? hfP('center', txt(text)) : '') + hfP(side, numRuns());
      return head + `<w:${tag} ${NSW}>${ps}</w:${tag}>`;
    };
    const exts = [...new Set(media.map((m2) => m2.ext))];
    const files = [
      { name: '[Content_Types].xml', data: head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        exts.map((e) => `<Default Extension="${e}" ContentType="image/${e === 'jpg' ? 'jpeg' : e}"/>`).join('') +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
        (media.notes ? `<Override PartName="/word/${media.notes.kind}s.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${media.notes.kind}s+xml"/>` : '') +
        (said.length ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/><Override PartName="/word/commentsExtended.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml"/>' : '') +
        (hdr ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') + (ftr ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') +
        (hdr.includes('rHdrF') ? '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') + (ftr.includes('rFtrF') ? '<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '') + '</Types>' },
      { name: '_rels/.rels', data: head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: docXml }, { name: 'word/styles.xml', data: styles }, { name: 'word/numbering.xml', data: numbering }, { name: 'word/_rels/document.xml.rels', data: docRels },
    ];
    if (said.length) files.push(...noteFiles(said, head));
    if (media.notes) files.push(...noteParts(media.notes, head));
    if (hdr) files.push({ name: 'word/header1.xml', data: hf('hdr', doc.page.header, numTop) });
    if (ftr) files.push({ name: 'word/footer1.xml', data: hf('ftr', doc.page.footer, numBot) });
    if (hdr.includes('rHdrF')) files.push({ name: 'word/header2.xml', data: hf('hdr', doc.page.header, false) });
    if (ftr.includes('rFtrF')) files.push({ name: 'word/footer2.xml', data: hf('ftr', doc.page.footer, false) });
    for (const m2 of media) files.push({ name: 'word/' + m2.name, data: m2.data });
    return CC.zip(files);
  };

  // ---------- DOCX reader ----------
  // The reading itself is in docxin.js (CC.DocxIn): it keeps cell colours, widths, row heights, page breaks,
  // the header and footer, and the document's own font, so nothing is dropped or left invisible.
  W.readDocx = async (file) => {
    const r = await CC.DocxIn.read(file);
    const d = blank();
    d.title = r.title;
    d.html = r.html;
    Object.assign(d.page, r.page);
    // where it came from, so "save as DOCX" can hand the same file back with only the changed paragraphs rewritten
    if (r.comments && r.comments.length) d.comments = r.comments;
    d.origin = { kind: 'docx', name: file.name, size: r.size, mark: r.mark, notes: notesSign(d.comments, d.html), figs: figSign(d.html), sugs: CC.WSuggest ? CC.WSuggest.sign(d.html) : '' };
    if (CC.DocxKeep) CC.DocxKeep.hold(r.mark, r.bytes, file.path || '');
    return d;
  };

  // ---------- other formats ----------
  const sanitize = (html) => {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,form,input,button').forEach((n) => n.remove());
    d.querySelectorAll('*').forEach((n) => { for (const a of [...n.attributes]) { if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name); } });
    return d.body.innerHTML;
  };
  const md = (t) => {
    const lines = t.replace(/\r/g, '').split('\n'), out = [];
    let list = null;
    const inline = (s) => CC.esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(.+?)\*/g, '$1<i>$2</i>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>');
    for (const l of lines) {
      const m = l.match(/^(#{1,4})\s+(.*)/), li = l.match(/^\s*([-*+]|\d+\.)\s+(.*)/);
      if (li) { const k = /\d/.test(li[1]) ? 'ol' : 'ul'; if (list !== k) { if (list) out.push(`</${list}>`); out.push(`<${k}>`); list = k; } out.push(`<li>${inline(li[2])}</li>`); continue; }
      if (list) { out.push(`</${list}>`); list = null; }
      if (m) out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
      else if (/^>\s?/.test(l)) out.push(`<blockquote>${inline(l.replace(/^>\s?/, ''))}</blockquote>`);
      else if (/^---+$/.test(l.trim())) out.push('<hr>');
      else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
    }
    if (list) out.push(`</${list}>`);
    return out.join('');
  };
  // The document as JSON: the whole document (EPIC PDF opens the file again), and under "readable" the same words as a
  // plain list of blocks for other programs. The original of an opened Word file stays out; it is only this app's.
  const jsonRuns = (node) => {
    const out = [];
    const walk = (n, st) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { if (c.data) { const last = out[out.length - 1], k = JSON.stringify(st); if (last && last.k === k) last.text += c.data; else out.push({ k, text: c.data, st }); } continue; }
        if (c.nodeType !== 1) continue;
        const t = c.tagName, s = Object.assign({}, st);
        if (t === 'BR') { out.push({ k: '', text: '\n', st: {} }); continue; }
        if (t === 'IMG') { out.push({ k: '', text: '', st: { picture: c.getAttribute('alt') || '' } }); continue; }
        if (/^(UL|OL)$/.test(t)) continue;   // a list inside a list item is given as its own block
        if (/^(B|STRONG)$/.test(t)) s.bold = true;
        if (/^(I|EM)$/.test(t)) s.italic = true;
        if (t === 'U') s.underline = true;
        if (/^(S|STRIKE|DEL)$/.test(t)) s.struck = true;
        if (t === 'A' && c.getAttribute('href')) s.link = c.getAttribute('href');
        walk(c, s);
      }
    };
    walk(node, {});
    return out.map((r) => Object.assign({ text: r.text }, r.st));
  };
  const plainRuns = (list) => list.map((r) => r.text).join('').trim();
  const blocksOf = (root) => {
    const out = [];
    const add = (o, n) => { const runs = jsonRuns(n); o.text = plainRuns(runs); if (runs.some((r) => Object.keys(r).length > 1)) o.runs = runs; out.push(o); };
    const list = (n, depth) => [...n.children].forEach((li) => { if (li.tagName !== 'LI') return; add({ type: 'item', numbered: n.tagName === 'OL', depth }, li); [...li.children].forEach((x) => { if (/^(UL|OL)$/.test(x.tagName)) list(x, depth + 1); }); });
    for (const b of root.children) {
      const t = b.tagName;
      if (/^H[1-6]$/.test(t)) add({ type: 'heading', level: +t[1] }, b);
      else if (t === 'UL' || t === 'OL') list(b, 0);
      else if (t === 'TABLE') out.push({ type: 'table', rows: [...b.rows].map((r) => [...r.cells].map((c) => plainRuns(jsonRuns(c)))) });
      else if (t === 'HR') out.push({ type: 'line' });
      else if (t === 'BLOCKQUOTE') add({ type: 'quote' }, b);
      else add({ type: b.classList.contains('callout') ? 'box' : 'paragraph' }, b);
    }
    return out;
  };
  const toJSON = () => {
    const d = Object.assign({}, doc, { html: cleanHTML() });
    delete d.origin; delete d.readable;
    const tmp = document.createElement('div'); tmp.innerHTML = sanitize(d.html); if (CC.WSuggest) CC.WSuggest.strip(tmp);
    d.readable = { exported: new Date().toISOString(), words: countWords(plainText()), blocks: blocksOf(tmp) };
    return JSON.stringify(d, null, 2);
  };
  W.json = () => (titleNow(), toJSON());
  const toMarkdown = () => {
    const out = [];
    const inline = (n) => [...n.childNodes].map((c) => c.nodeType === 3 ? c.data : c.tagName === 'DEL' && c.classList.contains('sg') ? '' : c.tagName === 'B' || c.tagName === 'STRONG' ? `**${inline(c)}**` : c.tagName === 'I' || c.tagName === 'EM' ? `*${inline(c)}*` : c.tagName === 'A' ? `[${inline(c)}](${c.getAttribute('href')})` : c.tagName === 'BR' ? '\n' : inline(c)).join('');
    for (const b of body.children) {
      const t = b.tagName;
      if (/^H[1-4]$/.test(t)) out.push('#'.repeat(+t[1]) + ' ' + inline(b));
      else if (t === 'UL' || t === 'OL') [...b.children].forEach((li, i) => out.push((t === 'OL' ? `${(+b.getAttribute('start') || 1) + i}. ` : '- ') + inline(li)));
      else if (t === 'BLOCKQUOTE') out.push('> ' + inline(b));
      else if (t === 'HR') out.push('---');
      else if (t === 'TABLE') [...b.rows].forEach((r, i) => { out.push('| ' + [...r.cells].map((c) => c.innerText.trim()).join(' | ') + ' |'); if (!i) out.push('|' + [...r.cells].map(() => ' --- ').join('|') + '|'); });
      else out.push(inline(b));
      out.push('');
    }
    return out.join('\n');
  };
  // what goes in the page margins of a printed or exported document
  const edges = () => { const n = numSet(), st = NUMSTYLES[n.style]; return { header: doc.page.header || '', footer: doc.page.footer || '', pageNumbers: !!doc.page.pageNumbers, numTpl: numTpl(), numFmt: st[2], numPos: n.pos, numStart: n.start, numSkipFirst: n.skipFirst, watermark: doc.page.watermark || '', pageBorder: !!doc.page.border, edgeFont: doc.page.font || '', edgeSize: doc.page.fontSize || 0 }; };
  // On paper: comments leave no mark behind the words, and a heading stays with the text under it. Not every print
  // engine knows break-after, so a heading also takes up two lines of empty room below itself while pages are cut.
  const CLEAN = '.wbody ins.sg{color:#1b6e3c;text-decoration:underline}.wbody del.sg{color:#b3261e;text-decoration:line-through}.wbody mark.comment,.wbody mark.comment.done{background:none;border-bottom:0;color:inherit}'
    + '.wbody h1,.wbody h2,.wbody h3,.wbody h4{break-after:avoid;page-break-after:avoid;break-inside:avoid;page-break-inside:avoid}'
    + '.wbody>h1:not(:last-child)::after,.wbody>h2:not(:last-child)::after,.wbody>h3:not(:last-child)::after,.wbody>h4:not(:last-child)::after{content:"";display:block;height:44pt;margin-bottom:-44pt}';
  // Line numbers stand left of the text. Print engines cut off what sticks out of the text area, so the text area
  // starts a little earlier and the text is moved back in by as much.
  const printLeft = () => { const l = pads().l; return doc.page.lineNums ? Math.max(0, l - 44) : l; };
  const printableHTML = () => {
    const [pw, ph] = paperSize(), { m, r: padR } = pads(), padL = printLeft(), gut = pads().l - padL;
    // The header, footer and page number sit in the page margins. Where the print engine can do that itself it is
    // asked to here (in a rule of its own, so an engine that cannot simply skips it); the Mac and Linux apps add them to the
    // finished pages instead (see edges()).
    const q = (t) => '"' + String(t).replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ') + '"';
    const edge = 'font:8.5pt Arial,sans-serif;color:#808080';
    const n = numSet(), st = NUMSTYLES[n.style], cnt = { roman: ', lower-roman', ROMAN: ', upper-roman', alpha: ', lower-alpha' }[st[2]] || '';
    const numCss = doc.page.pageNumbers ? numTpl().split(/(\{n\}|\{N\})/).filter(Boolean).map((t) => (t === '{n}' ? `counter(page${cnt})` : t === '{N}' ? `counter(pages${cnt})` : q(t))).join(' ') : '';
    const slot = { t: 'top', b: 'bottom' }[n.pos[0]] + '-' + { l: 'left', c: 'center', r: 'right' }[n.pos[1]];
    const marg = {}, firstMarg = {};
    if (doc.page.header) marg['top-center'] = firstMarg['top-center'] = q(doc.page.header);
    if (doc.page.footer) marg['bottom-center'] = firstMarg['bottom-center'] = q(doc.page.footer);
    if (numCss) { marg[slot] = marg[slot] ? marg[slot] + ' "   " ' + numCss : numCss; if (n.skipFirst && !firstMarg[slot]) firstMarg[slot] = 'none'; }
    const rule = (o) => Object.entries(o).map(([k, v]) => `@${k}{content:${v};${edge}}`).join('');
    const boxes = CC.Host.stamps ? '' : rule(marg);
    const firstBoxes = CC.Host.stamps || !(numCss && n.skipFirst) ? '' : `@page:first{${rule(firstMarg)}}`;
    const startCss = numCss && n.start !== 1 && !CC.Host.stamps ? `html{counter-reset:page ${n.start - 1}}` : '';
    // The Mac print engine lays a page of flowing text out a little narrow and then enlarges it (12-point text came
    // out at 12.8 points, and pages held fewer lines than the sheet shows). Giving the text its true column width
    // makes the engine keep everything at its real size, so the PDF matches the sheet and the sizes asked for.
    const trueSize = CC.Host.kind === 'mac' ? `html,body{width:${pw - padL - padR}px}` : '';
    const gutCss = gut ? `.wbody{padding-left:${gut}px}` : '';
    const out = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${CC.esc(doc.title)}</title><style>@page{size:${pw}px ${ph}px;margin:${m}px ${padR}px ${m}px ${padL}px}${boxes ? `@page{${boxes}}` : ''}${firstBoxes}${startCss}body{margin:0;font:12pt/1.5 Georgia,serif;color:#17181d}${trueSize}${CC.$('#writer-css').textContent}${CLEAN}.wbody .pagebreak{break-after:page;page-break-after:always;border:0;height:0;margin:0}.wbody .pagebreak::after{content:none}.wbody{min-height:0${doc.page.columns > 1 ? ';column-count:' + doc.page.columns : ''}${doc.page.font ? ';font-family:' + CC.DocxIn.stack(doc.page.font) : ''}${doc.page.fontSize ? ';font-size:' + doc.page.fontSize + 'pt' : ''}}${gutCss}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}tr{break-inside:avoid}</style></head><body><div class="wbody${doc.page.headNums ? ' num-heads' : ''}">${W.printBody ? W.printBody() : body.innerHTML}</div></body></html>`;
    return (W.printHooks || []).reduce((h, f) => f(h, doc), out);
  };

  W.exportDialog = async (pre) => {
    if (!doc) return;
    if (!/^(docx|pdf|html|md|txt|json)$/.test(pre || '')) pre = null;   // asked for by something that only knows the design's formats
    titleNow();
    const fmt = pre || await CC.UI.modal('Export document', CC.el('p', { class: 'hint' }, 'DOCX files open in nearly every word processor.'),
      [['Cancel', null], ['JSON', 'json'], ['Plain text', 'txt'], ['Markdown', 'md'], ['Web page', 'html'], ['PDF', 'pdf'], ['DOCX document', 'docx', 'accent']]);
    if (!fmt) return;
    const base = CC.safeName(doc.title);
    try {
      if (fmt === 'docx') {
        const o = await W.docxOut();
        if (!o.kept && o.why) {
          const go = await CC.UI.modal('Save as DOCX', CC.el('div', {}, CC.el('p', { class: 'hint' }, 'This document came from a DOCX file. EPIC PDF can hand that same file back with only your changed paragraphs rewritten, but not this time.'), CC.el('p', {}, o.why), CC.el('p', { class: 'hint' }, 'Saving it rebuilt keeps your words and tables, but page breaks, the header and the footer can come out a little differently from the original.')), [['Cancel', null], ['Save it rebuilt', 'go', 'accent']]);
          if (!go) return;
        }
        const ext = o.kept && /\.(docm|dotx|dotm)$/i.test(doc.origin.name) ? doc.origin.name.slice(-5).toLowerCase() : '.docx';
        const saved = await CC.saveOut(base + ext, o.data, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        if (saved === null) return;
        if (!o.kept && W.docxLost) return CC.toast(`Saved, but without ${W.docxLost} picture${W.docxLost > 1 ? 's' : ''} that could not be read.`, 7000);
        if (o.kept) return CC.toast(o.changed + o.added + o.removed ? `Saved in the original layout ✓  Paragraphs changed: ${o.changed + o.added + o.removed}. The rest is untouched.` : 'Saved ✓  Nothing was changed, so the file is the same as the original.', 6000);
      }
      if (fmt === 'pdf') {
        if (CC.Host.kind) { const [pw, ph] = paperSize(); await CC.Host.call('htmlToPdf', Object.assign({ html: printableHTML(), name: base + '.pdf', w: pw, h: ph, margin: MARGINS[doc.page.margin][0], left: printLeft(), edgeLeft: pads().l, right: pads().r }, edges())); }
        else W.print();
      }
      if (fmt === 'html') await CC.saveOut(base + '.html', printableHTML(), 'text/html');
      if (fmt === 'md') await CC.saveOut(base + '.md', toMarkdown(), 'text/markdown');
      if (fmt === 'json') { if ((await CC.saveOut(base + '.json', toJSON(), 'application/json')) === null) return; }
      if (fmt === 'txt') await CC.saveOut(base + '.txt', plainText(), 'text/plain');
      CC.toast('Exported ✓');
    } catch (e) { CC.toast('Export failed: ' + e.message, 5000); }
  };
  // The open document as a DOCX. One that came from a DOCX goes back into that same file when it can (docxkeep.js):
  // { data, kept: true, changed, added, removed }. Otherwise it is built afresh: { data, kept: false, why? }.
  W.docxOut = async () => {
    doc.html = cleanHTML();
    let why = '';
    if (doc.origin && doc.origin.kind === 'docx' && CC.DocxKeep) {
      const k = await CC.DocxKeep.save(doc.origin, doc.html);
      const same = (a, b) => { const ks = (o) => JSON.stringify(Object.keys(o).sort().map((x) => [x, o[x]])); return ks(a) === ks(b); };
      if (k.data && !same(Object.assign(blank().page, k.page), doc.page)) why = 'The page set-up, the header or the footer was changed here.';
      else if (k.data && notesSign(doc.comments, doc.html) !== (doc.origin.notes || '')) why = 'Comments, or words with a comment on them, were changed here.';
      else if (k.data && figSign(doc.html) !== (doc.origin.figs === undefined ? figSign('') : doc.origin.figs)) why = 'A picture, its caption or a figure link was changed here.';
      else if (k.data && CC.WSuggest && CC.WSuggest.sign(doc.html) !== (doc.origin.sugs || '')) why = 'Suggested changes were made, accepted or refused here.';
      else if (k.data) return Object.assign(k, { kept: true });
      else why = k.why;
    }
    await Promise.all([...body.querySelectorAll('img')].map((i) => (i.complete || !i.decode ? 0 : i.decode().catch(() => 0))));   // a picture still being read has no size yet
    return { data: W.docx(), kept: false, why };
  };
  W.print = () => {
    if (!doc) return;
    const [pw, ph] = paperSize();
    if (CC.Host.kind) return CC.Host.call('print', Object.assign({ html: printableHTML(), pages: [{ w: pw, h: ph }], paginate: true, margin: MARGINS[doc.page.margin][0], left: printLeft(), edgeLeft: pads().l, right: pads().r }, edges())).catch((e) => CC.toast(e.message));
    const w = window.open('', '_blank');
    if (!w) return CC.toast('Allow pop-ups to print.');
    w.document.write(printableHTML()); w.document.close(); setTimeout(() => w.print(), 300);
  };

  // ---------- pictures that are pasted in ----------
  // The system hands a pasted picture over under an address that only lasts until the app closes (blob:…). It is
  // turned into the picture itself, so it is in the document when that is saved.
  let picturesKept = Promise.resolve();
  const keepPictures = () => {
    const list = [...body.querySelectorAll('img[src^="blob:"]')];
    if (!list.length) return;
    const work = Promise.all(list.map(async (img) => {
      try {
        const src = await CC.blobToDataUrl(await (await fetch(img.getAttribute('src'))).blob());
        if (/^data:image\//.test(src) && body.contains(img)) { img.src = src; return true; }   // (gone to its tab meanwhile: done when it comes back)
      } catch (e) { /* the address no longer leads anywhere */ }
      return false;
    })).then((r) => { if (r.some(Boolean)) changed(); });
    picturesKept = Promise.race([work, new Promise((r) => setTimeout(r, 4000))]).catch(() => {});
  };
  const pastePictures = (e) => {
    const cd = e.clipboardData; if (!cd) return;
    const files = [...(cd.files || [])].filter((f) => f.type.startsWith('image/'));
    const words = (cd.getData('text/plain') || '').trim() || (cd.getData('text/html') || '').replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>|&nbsp;/gi, ' ').trim();
    // words that come with a picture of themselves are pasted as words; pictures inside them are kept a moment later
    // (a picture file copied from a folder brings its own name along as the words)
    if (!files.length || (words && !files.some((x) => x.name === words))) { setTimeout(keepPictures, 0); return; }
    e.preventDefault();
    const back = keepPlace();
    Promise.all(files.map(CC.blobToDataUrl)).then((srcs) => { if (back()) for (const s of srcs) insertHTML(`<img src="${s}" alt="" style="max-width:100%">`); else CC.toast('The picture was not pasted: another document came to the front.'); }).catch(() => CC.toast('Could not read that picture.'));
  };

  // ---------- open / save ----------
  W.load = (d, p = null, o) => {
    if (CC.PageView) CC.PageView.close(true);   // its pages are those of the document that is leaving
    if (CC.Tabs) CC.Tabs.beforeOpen('write', o);   // the document open now steps aside onto its own tab
    doc = Object.assign(blank(), d);
    delete doc.readable;   // the plain list in a JSON export is a copy of the words, made again at the next export
    doc.page = Object.assign(blank().page, d.page || {});
    doc.id = d.id || CC.uid('d'); doc.sources = d.sources || []; doc.goal = d.goal || 0;
    sessionStart = null;
    path = p; dirty = false; lastStarts = null;
    body.innerHTML = sanitize(doc.html);
    $('#title').value = doc.title;
    CC.UI.setMode('write');
    loading = true; pageReset();
    try { applyPage(); ribbon(); changed(); } finally { loading = false; }
    dirty = false; keepPictures();
    document.title = `${doc.title} — EPIC PDF`;   // just opened: nothing has changed yet, so no change mark
    if (!(o && (o.same || o.fresh))) backToPlace();
    if (CC.Tabs) { CC.Tabs.soon(); W.flush(); }   // the safety copy names this document at once, not a moment later
  };
  // write the safety copy now (opening, stepping aside, quitting) instead of a moment after the last change
  W.flush = () => { if (!doc) return Promise.resolve(); doc.html = cleanHTML(); return CC.store.set('autosave-write', { doc, path }); };
  // the app stopped before these changes were in the document's file (tabs.js, at start-up): the document says so again
  W.markDirty = () => { if (!doc) return; dirty = true; snapSoon(); };
  W.newDoc = () => W.load(blank(), null, { fresh: true });
  // For the project tabs (tabs.js): what this document is, and stepping aside and coming back whole.
  W.state = () => (doc ? { title: doc.title, path: path || null, dirty: !!dirty } : null);
  W.hasText = () => { const t = body ? body.textContent.replace(/\s+/g, '') : ''; return !!t && t !== blank().html.replace(/<[^>]+>/g, '').replace(/\s+/g, ''); };
  const scroller = () => [$('.w-main', root), $('.w-wrap', root)].find((x) => x && x.scrollHeight > x.clientHeight + 1) || null;
  // Where you were in each document (which paragraph was at the top of the window), so it opens there again.
  const placeKey = () => (doc ? path || doc.id : null);
  let placeSoon = 0;
  const notePlace = () => {
    clearTimeout(placeSoon);
    const key = placeKey();
    placeSoon = setTimeout(async () => {
      const sc = scroller(); if (!key || key !== placeKey() || !root.offsetParent) return;
      const y = sc ? sc.getBoundingClientRect().top : 0, kids = [...body.children];
      const n = sc && sc.scrollTop > 40 ? kids.findIndex((k) => k.getBoundingClientRect().bottom > y + 4) : 0;
      const all = (await CC.store.get('write-places')) || {};
      if (n > 0) all[key] = { n, t: Date.now() }; else if (all[key]) delete all[key]; else return;
      const keys = Object.keys(all); if (keys.length > 100) keys.sort((a, b) => all[a].t - all[b].t).slice(0, keys.length - 100).forEach((k) => delete all[k]);
      await CC.store.set('write-places', all);
    }, 600);
  };
  const backToPlace = async () => {
    const key = placeKey(); clearTimeout(placeSoon);
    const was = ((await CC.store.get('write-places')) || {})[key];
    if (!was || key !== placeKey()) return;
    let stop = false; const mine = () => { stop = true; };
    ['wheel', 'keydown', 'pointerdown'].forEach((k) => root.addEventListener(k, mine, { once: true, capture: true }));
    for (const ms of [30, 350]) {   // twice: pictures and the page marks may still move the text a little
      await new Promise((r) => setTimeout(r, ms));
      if (stop || key !== placeKey()) break;
      const k = body.children[was.n]; if (k) k.scrollIntoView({ block: 'start' });
    }
    ['wheel', 'keydown', 'pointerdown'].forEach((k) => root.removeEventListener(k, mine, { capture: true }));
  };
  W.park = () => { doc.html = cleanHTML(); const s = scroller(); return { doc, path: path || null, dirty: !!dirty, top: s ? s.scrollTop : 0 }; };
  W.unpark = (s) => {
    W.load(s.doc, s.path || null, { same: true });
    dirty = !!s.dirty;
    if (dirty) snapSoon();
    if (dirty) document.title = `${doc.title} • — EPIC PDF`;
    const sc = scroller(); if (sc && s.top) sc.scrollTop = s.top;
    if (CC.Tabs) CC.Tabs.soon();
  };
  W.openFile = async (f) => {
    const n = f.name.toLowerCase();
    try {
      let kind = /\.(docx|docm|dotx|dotm)$/.test(n) ? 'docx' : /\.(doc|rtf|odt)$/.test(n) ? n.split('.').pop() : '';
      if (kind) {
        // go by what is inside, not by the ending: documents are often saved or sent under the wrong one
        const h = new Uint8Array(await f.slice(0, 8).arrayBuffer());
        const zip = h[0] === 0x50 && h[1] === 0x4b, old = h[0] === 0xd0 && h[1] === 0xcf && h[2] === 0x11 && h[3] === 0xe0, rtf = h[0] === 0x7b && h[1] === 0x5c && h[2] === 0x72 && h[3] === 0x74;
        if (old) kind = 'doc'; else if (rtf) kind = 'rtf'; else if (zip && kind !== 'odt') kind = 'docx';
        else if (kind === 'docx') throw new Error('This file is not a document inside. It may be damaged, or only named like one.');
      }
      if (kind === 'docx') return W.load(await W.readDocx(f));
      if (kind) {
        if (CC.Host.kind !== 'mac' && CC.Host.kind !== 'linux') throw new Error(`Open "${f.name}" in the app that made it and save it as .docx, then upload that.`);
        CC.UI.busy('Converting document…');
        try {
          const html = await CC.Host.call('convertDoc', { name: 'document.' + kind, b64: CC.bytesToB64(new Uint8Array(await f.arrayBuffer())) });
          const d = blank();
          d.title = f.name.replace(/\.[^.]+$/, '');
          d.html = sanitize(html);
          return W.load(d);
        } finally { CC.UI.busy(null); }
      }
      const t = (await f.text()).replace(/\r\n?/g, '\n');
      const d = blank();
      d.title = f.name.replace(/\.[^.]+$/, '');
      d.html = /\.html?$/.test(n) ? sanitize(t) : /\.(md|markdown)$/.test(n) ? md(t) : t.split(/\n{2,}/).map((p) => `<p>${CC.esc(p).replace(/\n/g, '<br>')}</p>`).join('');
      W.load(d);
    } catch (e) { CC.toast('Could not open that document: ' + e.message, 5000); }
  };
  // PDF → an editable text document: lines become paragraphs, big text becomes headings
  W.fromPdf = async (file) => {
    if (!CC.Host.kind) throw new Error('Opening PDFs needs the desktop app (Mac, Windows or Linux).');
    CC.UI.busy('Reading PDF…');
    let res;
    try { res = await CC.Host.call('pdfImport', { b64: CC.bytesToB64(new Uint8Array(await file.arrayBuffer())), scale: 1 }); } finally { CC.UI.busy(null); }
    const all = res.pages.flatMap((p) => p.lines || []);
    if (!all.length) throw new Error(CC.Host.kind === 'win' ? 'Pulling text out of PDFs works on the Mac version. Use "Edit with exact layout" here.' : 'This PDF has no readable text (it may be scanned pictures). Use "Edit with exact layout" instead.');
    const sizes = all.map((l) => l.size).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] || 16;
    const out = [];
    res.pages.forEach((p, pi) => {
      const lines = (p.lines || []).slice().sort((a, b) => a.y - b.y || a.x - b.x);
      let para = null;
      const flush = () => { if (para) out.push(para); para = null; };
      for (const l of lines) {
        const big = l.size > body * 1.25, tag = l.size > body * 1.7 ? 'h2' : big ? 'h3' : 'p';
        const text = CC.esc(l.text.trim());
        const run = l.bold && tag === 'p' ? `<b>${text}</b>` : l.italic ? `<i>${text}</i>` : text;
        const joins = para && para.tag === tag && tag === 'p' && Math.abs(l.size - para.size) < 1.5 && l.y - para.bottom < l.h * 0.9;
        if (joins) { para.html += (para.html.endsWith('-') ? '' : ' ') + run; para.bottom = l.y + l.h; }
        else { flush(); para = { tag, size: l.size, html: run, bottom: l.y + l.h }; }
      }
      flush();
      if (pi < res.pages.length - 1) out.push({ tag: 'break' });
    });
    const d = blank();
    d.title = file.name.replace(/\.pdf$/i, '');
    d.html = out.map((b) => (b.tag === 'break' ? '<div class="pagebreak" contenteditable="false"></div>' : `<${b.tag}>${b.html}</${b.tag}>`)).join('');
    W.load(d);
    CC.toast(`PDF opened as a document: ${res.pages.length} page${res.pages.length > 1 ? 's' : ''}. Edit away!`);
  };
  // Saving takes a moment (longer when the system asks for permission first), and another document can come into the
  // editor meanwhile. What is learned at the end (the file, that it is up to date) belongs to the document that was
  // written, wherever it is by then, and only if nothing was typed in it since.
  const holder = () => {
    const d = doc, t = (CC.Tabs && CC.Tabs.live && CC.Tabs.live.write) || null;
    const here = () => doc === d || !!(t && doc && CC.Tabs.live.write === t && doc.id === d.id);
    return { t, here, now: () => { if (here()) { doc.html = cleanHTML(); return doc; } return d; } };
  };
  W.save = async (as) => {
    if (!doc) return null;
    titleNow();
    await picturesKept;
    const own = holder(), path0 = path;
    snapshot('Saved').catch(() => {});
    try {
      let p, data;
      if (!as && path0 && CC.Host.kind) { data = JSON.stringify(own.now()); await CC.Save.toPath(path0, data); p = path0; }
      else {
        const r = await CC.Save.ask({ heading: as ? 'Save as' : 'Save', name: doc.title, formats: [{ key: 'epic', label: 'EPIC document (.epic)', hint: 'Keeps everything editable.' }] });
        if (!r) return null;
        const d = own.now();
        if (r.name && r.name !== d.title) { d.title = r.name; if (own.here()) $('#title').value = r.name; }
        data = JSON.stringify(d);
        p = await CC.Save.put({ name: r.name + '.epic', data, place: r.place, mime: 'application/json' });
      }
      if (!p) return null;
      if (CC.Host.kind) CC.Docs.remember(CC.Save.fileName(p), p);
      if (own.here()) {
        if (CC.Host.kind) path = p;
        dirty = JSON.stringify(own.now()) !== data;   // something typed while the file was being written is still to be saved
        if (!dirty) snapStop();
        autosave(); if (CC.Tabs) CC.Tabs.soon();
        if (CC.UI.mode === 'write') document.title = `${doc.title}${dirty ? ' •' : ''} — EPIC PDF`;
      } else if (own.t && CC.Host.kind && CC.Tabs.savedAside) await CC.Tabs.savedAside(own.t, p, (d) => JSON.stringify(d) === data);
      CC.toast(CC.Host.kind ? `Saved ✓  ${CC.Save.fileName(p)} · ${CC.Save.whereIs(p)}` : 'Saved ✓', 4000);
      return p;
    } catch (e) { CC.toast('Could not save: ' + e.message, 6000); return null; }
  };
  // for the "save before closing?" question
  W.quitState = async () => {
    if (doc) { titleNow(); await picturesKept; }
    if (!doc || !dirty) return { state: 'ok' };
    if (path && CC.Host.kind) {
      try {
        const own = holder(), data = JSON.stringify(own.now());
        await CC.Save.toPath(path, data);
        if (own.here() && JSON.stringify(own.now()) === data) { dirty = false; snapStop(); if (CC.Tabs) CC.Tabs.soon(); return { state: 'ok' }; }
      } catch (e) { /* ask */ }
    }
    return { state: 'unsaved', title: doc.title };
  };
  W.show = () => { if (!doc) W.newDoc(); else { $('#title').value = doc.title; ribbon(); applyPage(); runCheck(); statusBar(); } };

  W.init = async () => {
    root = $('#writer');
    root.innerHTML = '';
    root.append(el('div', { class: 'w-ribbon' }),
      el('div', { class: 'w-main' },
        el('div', { class: 'w-wrap' }, el('div', { class: 'w-sheet' }, el('div', { class: 'w-marks' }), el('div', { class: 'w-header' }), el('div', { class: 'wbody', contenteditable: 'true', spellcheck: 'true' }), el('div', { class: 'w-footer' }))),
        el('aside', { class: 'w-side' })),
      el('div', { class: 'w-status' }));
    sheet = $('.w-sheet', root); body = $('.wbody', root);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* older engines */ }
    body.addEventListener('input', (e) => { if (batch) return; if (e.inputType === 'insertText' && e.data === ' ') setTimeout(autoFormat, 0); changed(); keepCaretCentered(); });
    body.addEventListener('beforeinput', (e) => { if (/^insert(Text|CompositionText|FromPaste|FromDrop|ReplacementText|FromYank)$/.test(e.inputType || '')) samplePrompt(); });
    body.addEventListener('keydown', (e) => { if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) samplePrompt(); });
    body.addEventListener('beforeinput', smartPunct);
    // undo from the app's own menu or the keys goes past the ribbon: the page settings get their turn there too
    body.addEventListener('beforeinput', (e) => { const c = { historyUndo: 'undo', historyRedo: 'redo' }[e.inputType]; if (c && pageNext(c)) { e.preventDefault(); pageStep(c); } });
    document.addEventListener('keydown', (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z' || CC.UI.mode !== 'write' || !doc || $('.modal-back')) return;
      if (/^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName || '') && !/^(checkbox|radio|range|color)$/.test(e.target.type)) return;
      const c = e.shiftKey ? 'redo' : 'undo';
      if (pageNext(c)) { e.preventDefault(); e.stopPropagation(); pageStep(c); }
    }, true);
    body.addEventListener('contextmenu', issueMenu);
    root.addEventListener('scroll', (e) => { if (doc && e.target === scroller()) notePlace(); }, { capture: true, passive: true });
    body.addEventListener('keyup', () => markToggles());
    body.spellcheck = !(CC.Host.kind && CC.Host.has('spell'));   // where the app asks the system checker itself, the engine's own dots would double up
    document.addEventListener('selectionchange', () => { if (!body || CC.UI.mode !== 'write') return; markCurrent(); statusBarSoon(); markToggles(); });
    body.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (e.key === 'Escape') { if (look.bar) W.findClose(); else clearFound(); }
      if (mod && k === 'f') { e.preventDefault(); W.find(); }
      if (mod && k === 'k' && e.shiftKey) { e.preventDefault(); addLink(); }
      if (mod && e.altKey && /^[1-3]$/.test(k)) { e.preventDefault(); block('h' + (+k + 1)); }
      if (mod && e.altKey && k === '0') { e.preventDefault(); block('p'); }
      if (e.key === 'Enter' && !mod && prefs().autoFormat !== false) { const b = currentBlock(); if (b && b.tagName === 'P' && /^(-{3,}|\*{3,})$/.test(b.textContent.trim())) { e.preventDefault(); b.textContent = ''; ex('insertHorizontalRule'); } }
      if (mod && e.shiftKey && k === 'f') { e.preventDefault(); setFocus(!focusOn); }
      if (e.key === 'Tab' && !mod) { const c = closest('TD') || closest('TH'); if (c) { e.preventDefault(); const cells = [...c.closest('table').querySelectorAll('td,th')]; const nx = cells[cells.indexOf(c) + (e.shiftKey ? -1 : 1)]; if (nx) { const r = document.createRange(); r.selectNodeContents(nx); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } else if (!e.shiftKey) { tableOp('row+'); } } else if (closest('LI')) { e.preventDefault(); ex(e.shiftKey ? 'outdent' : 'indent'); } else { e.preventDefault(); if (e.shiftKey || !getSelection().isCollapsed || atBlockStart()) indentPara(e.shiftKey); else ex('insertText', '  '); } }
    });
    body.addEventListener('click', (e) => {
      const li = e.target.closest('ul.checks li');
      if (li && e.offsetX < 0) { li.classList.toggle('done'); changed(); }
    });
    body.addEventListener('paste', pastePictures);
    body.addEventListener('drop', async (e) => {
      const docs = [...e.dataTransfer.files].filter((f) => !f.type.startsWith('image/'));
      if (docs.length) { e.preventDefault(); return CC.I.files(docs); }
      const fs = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
      if (!fs.length) return;
      e.preventDefault();
      for (const f of fs) insertHTML(`<img src="${await CC.blobToDataUrl(f)}" style="max-width:100%">`);
    });
    const a = await CC.store.get('autosave-write');
    W.kept = !!(a && a.doc);
    if (a && a.doc) { doc = Object.assign(blank(), a.doc); path = a.path; body.innerHTML = sanitize(doc.html); }
    else { doc = blank(); body.innerHTML = doc.html; }
    pageReset();
    applyPage(); ribbon(); renderSide();
  };

  W._t = { cellMap, columnOp, pairNotes, renumberNotes, blocks, textOf, rangeFor, linkOf, picSize };   // for tests

  // What the other Write files (page view, extra tools) build on.
  W.extra = { home: [], insert: [], layout: [], review: [], flow: [], file: [] };
  W.printHooks = [];   // each: (html, doc) => html, for what other files add to the printed page
  W.x = { step, hold: (on) => { held = on ? cleanHTML() : null; }, get held() { return held != null; },
    get doc() { return doc; }, get body() { return body; }, get root() { return root; }, get sheet() { return sheet; },
    get zoom() { return zoom; }, get focusOn() { return focusOn; },
    side: (key) => { if (focusOn) setFocus(false); foldSide(false); sideTab = key; renderSide(); },
    // the zoom slider in the status bar (wdesk.js) and the − / + on the Page tab move the same number
    setZoom: (z) => { zoom = Math.max(0.5, Math.min(2, +z || 1)); applyPage(); const l = root && $('.wzoomlab', root); if (l) l.textContent = Math.round(zoom * 100) + '%'; },
    paperSize, margin: () => MARGINS[doc.page.margin][0], sides: () => pads(), stats: () => stats(), setSide, printableHTML: () => printableHTML(), printLeft: () => printLeft(), numSet: () => numSet(), renderSide: () => renderSide(), edges: () => edges(), pageStarts,
    changed: () => changed(), ex, insertHTML, wrapSelection, blocksHere, currentBlock, closest, selBlocks, applyPage: () => applyPage(), ribbon: () => ribbon(), sanitize: (h) => sanitize(h),
  };

  return W;
})();
