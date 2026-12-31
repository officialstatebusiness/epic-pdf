'use strict';
// EPIC PDF — the spreadsheet's pop-ups and dialogs: the function picker, "Explain this formula", sorting,
// filtering, find and replace, tidying data, colour rules, pick-from-a-list cells, notes, the starters, and the
// pages for the printer or a PDF. Dialogs go through the app's own dialog (CC.UI.modal), which owns Escape,
// Return and Tab. Small drop-downs that hang off the grid are the .sh-pop boxes made here.

(() => {
  if (!CC.Sheet) return;
  const S = CC.Sheet, X = S._, el = CC.el, K = CC.SheetCalc, B = CC.SheetBook, O = CC.SheetOps, IO = CC.SheetIO, { MAXR, MAXC, isErr } = K;
  const h = () => CC.UI.h, modal = (...a) => CC.UI.modal(...a);
  const D = (X.dlg = {});
  let pop = null, popOff = null;

  // ---------- drop-down boxes ----------
  const closePop = () => { if (popOff) { popOff(); popOff = null; } if (pop) { pop.remove(); pop = null; if (X.focusGrid) X.focusGrid(); } };
  // anchor: an element, or a mouse event (the box opens at the pointer)
  const openPop = (anchor, content, cls) => {
    closePop();
    if (CC.UI && CC.UI.closePop) CC.UI.closePop();
    const mine = (pop = el('div', { class: 'sh-pop pop ' + (cls || '') }, content));
    document.body.appendChild(mine);
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.clientX, right: anchor.clientX, top: anchor.clientY, bottom: anchor.clientY };
    const w = mine.offsetWidth, hh = mine.offsetHeight;
    mine.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 6)) + 'px';
    mine.style.top = (r.bottom + 4 + hh > innerHeight ? Math.max(6, r.top - hh - 4) : r.bottom + 4) + 'px';
    const down = (e) => { if (pop === mine && !mine.contains(e.target)) closePop(); };
    const key = (e) => { if (e.key === 'Escape' && pop === mine) { e.preventDefault(); e.stopPropagation(); closePop(); } };
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
    popOff = () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
    return mine;
  };
  X.pop = { open: openPop, close: closePop };
  // colours to pick from: greys, then eight hues in five strengths (made here, not copied from anywhere)
  const hsl = (hh, s, l) => { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + hh / 30) % 12, c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  const SWATCHES = (() => { const out = ['#ffffff', '#e6e8eb', '#c2c7cd', '#8a929b', '#5c6570', '#353c45', '#1d2228', '#000000']; for (const l of [0.9, 0.78, 0.6, 0.45, 0.3]) for (const hue of [4, 28, 48, 130, 176, 212, 262, 322]) out.push(hsl(hue, l > 0.7 ? 0.8 : 0.68, l)); return out; })();
  X.pop.color = (anchor, current, onPick, noneLabel) => {
    const custom = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#3b82c4', title: 'Any colour', onchange: (e) => { closePop(); onPick(e.target.value); } });
    openPop(anchor, [
      el('div', { class: 'sh-swatches' }, SWATCHES.map((c) => el('button', { class: 'sh-sw' + (c === current ? ' on' : ''), title: c, style: { background: c }, onclick: () => { closePop(); onPick(c); } }))),
      el('div', { class: 'sh-poprow' }, noneLabel ? el('button', { class: 'btn', title: 'Take the colour away', onclick: () => { closePop(); onPick(null); } }, noneLabel) : null, el('label', { class: 'sh-any' }, 'Any colour', custom)),
    ], 'sh-colors');
  };
  // press the dialog's main button from inside its body (a click on a card is the choice)
  const press = (node) => { const m = node.closest('.modal'), b = m && m.querySelector('.modal-actions .btn.accent'); if (b) b.click(); };
  const text = (value, ph, extra) => el('input', Object.assign({ type: 'text', value: value == null ? '' : value, placeholder: ph || '', spellcheck: 'false' }, extra || {}));
  // the cells a tool should work on: the selection when it is more than one cell, else the table around the cursor
  const target = () => { const sh = X.sh, b = X.box(), sel = X.sel(); if (b.r1 !== b.r2 || b.c1 !== b.c2) { const u = X.bounded(b); return { r1: u.r1, c1: u.c1, r2: u.r2, c2: u.c2 }; } return O.region(sh, sel.r, sel.c); };
  D.target = target;
  const colLabel = (box, c, header) => { const t = header ? B.text(X.book, X.sh, box.r1, c) : ''; return t ? `${t} (column ${K.colName(c)})` : 'Column ' + K.colName(c); };
  const fmtN = (v) => (Math.round(v * 1e6) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 });

  // ---------- functions ----------
  D.functions = async () => {
    const names = Object.keys(K.DOCS).sort();
    let cur = null, group = '';
    const list = el('div', { class: 'sh-fnlist' }), info = el('div', { class: 'sh-fninfo' });
    const show = (n) => {
      cur = n;
      for (const b of list.children) b.classList.toggle('on', b.dataset.n === n);
      const d = K.DOCS[n];
      info.textContent = '';
      if (d) info.append(el('div', { class: 'sh-fnsig no-t' }, '=' + d.s), el('p', {}, d.d), el('p', { class: 'hint' }, 'Example: ', el('code', { class: 'no-t' }, d.e)));
      else info.append(el('p', { class: 'hint' }, 'Nothing matches. Try another word, such as “average” or “date”.'));
    };
    const fill = (q) => {
      q = q.trim().toLowerCase();
      const hit = names.filter((n) => { const d = K.DOCS[n]; return (!group || d.g === group) && (!q || n.toLowerCase().includes(q) || d.d.toLowerCase().includes(q)); });
      hit.sort((a, b) => (q ? (b.toLowerCase().startsWith(q) ? 1 : 0) - (a.toLowerCase().startsWith(q) ? 1 : 0) : 0) || (a < b ? -1 : 1));
      list.textContent = '';
      for (const n of hit) list.appendChild(el('button', { class: 'sh-fn', 'data-n': n, title: 'Click to read about it; double-click to put it in the cell', onclick: () => show(n), ondblclick: (e) => press(e.target) }, el('b', { class: 'no-t' }, n), el('span', {}, K.DOCS[n].d)));
      show(hit[0] || null);
    };
    const search = text('', 'What do you want to work out? Try: add, average, look up, date', { oninput: (e) => fill(e.target.value) });
    const body = el('div', { class: 'sh-fnpick' }, el('div', { class: 'sh-fnhead' }, search, h().sel([['', 'All kinds'], ...K.GROUPS.map((g) => [g, g])], '', (g) => { group = g; fill(search.value); })), el('div', { class: 'sh-fnbody' }, list, info));
    fill('');
    setTimeout(() => search.focus(), 30);
    const ok = await modal('Pick a function', body, [['Cancel', null], ['Use it', 'ok', 'accent']]);
    if (!ok || !cur || !X.book) return;
    if (X.edit) { const inp = X.edit.el, t = inp.value, a = inp.selectionStart == null ? t.length : inp.selectionStart, add = (t ? '' : '=') + cur + '(', v = t.slice(0, a) + add + t.slice(inp.selectionEnd == null ? a : inp.selectionEnd); X.parts.editor.value = v; X.parts.bar.value = v; inp.focus(); inp.setSelectionRange(a + add.length, a + add.length); inp.dispatchEvent(new Event('input')); }
    else X.startEdit('=' + cur + '(', 'enter');
  };
  X.pickFunction = D.functions;

  // ---------- explain this formula ----------
  D.explain = async () => {
    if (X.edit && !X.commitEdit()) return;
    const sh = X.sh, sel = X.sel(), cell = B.get(sh, sel.r, sel.c), at = K.addr(sel.r, sel.c), v = cell ? B.value(X.book, sh, sel.r, sel.c) : null;
    const body = el('div', { class: 'sh-explain' });
    const says = isErr(v) ? K.ERRTEXT[v.code] : '';
    if (!cell || (cell.v == null && cell.f == null)) body.append(el('p', {}, `Cell ${at} is empty.`), el('p', { class: 'hint' }, 'Type a number or some words, or start with = to write a formula, for example =SUM(A1:A5).'));
    else if (cell.f == null) body.append(el('p', {}, `Cell ${at} holds ${typeof v === 'number' ? 'the number' : typeof v === 'boolean' ? 'the answer' : 'the text'} `, el('b', { class: 'no-t' }, B.text(X.book, sh, sel.r, sel.c)), '. It was typed in; nothing is worked out here.'), typeof v === 'number' && cell.s && cell.s.nf ? el('p', { class: 'hint' }, `Underneath, the value is ${K.general(v)}. The cell's format decides how it is shown.`) : null);
    else {
      body.append(el('div', { class: 'sh-fnsig no-t' }, '=' + cell.f), el('p', {}, 'The answer is ', el('b', { class: 'no-t' }, isErr(v) ? v.code : B.text(X.book, sh, sel.r, sel.c)), '.'));
      if (says) body.append(el('p', { class: 'hint warn' }, says));
      let rows = [];
      try { rows = K.explain(B.astOf(cell) || K.parse(cell.f), B.ctx(X.book, sh, sel.r, sel.c), K.describe); } catch (e) { rows = []; }
      if (rows.length) body.append(el('p', { class: 'hint' }, 'How it is worked out, piece by piece:'), el('div', { class: 'sh-steps' }, rows.slice(0, 60).map((r) => el('div', { class: 'sh-step', style: { marginLeft: Math.min(r.depth, 6) * 18 + 'px' } }, el('code', { class: 'no-t' }, r.text), r.value != null ? el('b', { class: 'no-t' }, ' = ' + r.value) : null, r.what ? el('span', {}, r.what) : null))));
    }
    await modal('Explain this formula', body, [['Close', null, 'accent']]);
  };

  // ---------- sort ----------
  D.sortQuick = (desc) => {
    const sh = X.sh, sel = X.sel(), box = target();
    if (box.r2 <= box.r1) return CC.toast('Click a cell in the column to sort by, inside your table, then try again.', 4000);
    const c = Math.max(box.c1, Math.min(box.c2, sel.c));
    let why = null;
    X.act('Sort', (book) => { why = O.sort(book, sh, box, [{ c, desc }], O.hasHeader(book, sh, box)); });
    if (why) CC.toast(why, 5000);
  };
  D.sort = async () => {
    const sh = X.sh, box = target();
    if (box.r2 <= box.r1) return CC.toast('Click a cell inside your table first, then sort.', 4000);
    let header = O.hasHeader(X.book, sh, box);
    const keys = [{ c: Math.max(box.c1, Math.min(box.c2, X.sel().c)), desc: false }], rowsEl = el('div');
    const draw = () => {
      rowsEl.textContent = '';
      keys.forEach((k, i) => {
        const cols = []; for (let c = box.c1; c <= box.c2; c++) cols.push([c, colLabel(box, c, header)]);
        rowsEl.appendChild(h().row(i ? 'Then by' : 'Sort by', h().sel(cols, k.c, (v) => { k.c = +v; }), h().sel([['0', 'A → Z, small → large'], ['1', 'Z → A, large → small']], k.desc ? '1' : '0', (v) => { k.desc = v === '1'; }), keys.length > 1 ? el('button', { class: 'btn', title: 'Take this one away', onclick: () => { keys.splice(i, 1); draw(); } }, '×') : null));
      });
    };
    draw();
    const body = el('div', { class: 'sh-form' }, el('p', { class: 'hint' }, `Sorting ${K.boxText(box)}. Whole rows move together.`), h().check('The first row is headings (leave it at the top)', header, (on) => { header = on; draw(); }), rowsEl,
      el('button', { class: 'btn', title: 'Rows that tie on the first column are then put in order by this one', onclick: () => { if (keys.length < 3) { keys.push({ c: box.c1, desc: false }); draw(); } } }, '+ Then by another column'));
    if (!(await modal('Sort', body, [['Cancel', null], ['Sort', 'ok', 'accent']])) || !X.book) return;
    let why = null;
    X.act('Sort', (book) => { why = O.sort(book, sh, box, keys, header); });
    if (why) CC.toast(why, 5000);
  };

  // ---------- filter ----------
  D.filterToggle = () => {
    const sh = X.sh;
    if (sh.filter) return X.act('Filter off', (book) => O.setFilter(book, sh, null));
    const box = target();
    if (box.r2 <= box.r1) return CC.toast('Click a cell inside your table first. Its first row becomes the headings to filter by.', 4500);
    X.act('Filter', (book) => O.setFilter(book, sh, box));
    CC.toast('Click the small arrow on a heading to choose what to show.', 3500);
  };
  const OPS = [['', 'No condition'], ['contains', 'Text contains'], ['notcontains', 'Text does not contain'], ['begins', 'Text begins with'], ['ends', 'Text ends with'], ['eq', 'Is equal to'], ['ne', 'Is not equal to'], ['gt', 'Greater than'], ['ge', 'Greater than or equal to'], ['lt', 'Less than'], ['le', 'Less than or equal to'], ['between', 'Between'], ['top', 'Top (largest)'], ['bottom', 'Bottom (smallest)'], ['blank', 'Is empty'], ['nonblank', 'Is not empty']];
  D.filterMenu = (c, e) => {
    const sh = X.sh, f = sh.filter;
    if (!f) return;
    const was = f.cols[c] || {}, vals = O.filterValues(X.book, sh, c), on = new Set(was.vals ? was.vals : vals.map((v) => v.text));
    let op = was.op || '';
    const a = text(was.a, 'value', { class: 'sh-fa' }), b = text(was.b, 'and', { class: 'sh-fa' });
    const listEl = el('div', { class: 'sh-flist' });
    const all = el('input', { type: 'checkbox', checked: on.size >= vals.length, onchange: (ev) => { for (const v of shownVals()) { if (ev.target.checked) on.add(v.text); else on.delete(v.text); } drawList(); } });
    let q = '';
    const shownVals = () => vals.filter((v) => !q || v.text.toLowerCase().includes(q));
    const drawList = () => { listEl.textContent = ''; for (const v of shownVals().slice(0, 500)) listEl.appendChild(el('label', { class: 'chk no-t' }, el('input', { type: 'checkbox', checked: on.has(v.text), onchange: (ev) => { if (ev.target.checked) on.add(v.text); else on.delete(v.text); all.checked = on.size >= vals.length; } }), v.text === '' ? '(empty)' : v.text, el('i', {}, ' ' + v.n))); if (shownVals().length > 500) listEl.appendChild(el('p', { class: 'hint' }, 'Only the first 500 are listed. Type in the box above to find others.')); };
    const sync = () => { const two = op === 'between', none = !op || op === 'blank' || op === 'nonblank'; a.style.display = none ? 'none' : ''; b.style.display = two ? '' : 'none'; a.placeholder = op === 'top' || op === 'bottom' ? 'how many (10)' : 'value'; };
    const apply = () => {
      const crit = {};
      if (on.size < vals.length) crit.vals = vals.filter((v) => on.has(v.text)).map((v) => v.text);
      if (op) { crit.op = op; crit.a = a.value.trim(); crit.b = b.value.trim(); if ((op === 'top' || op === 'bottom') && !crit.a) crit.a = '10'; }
      closePop();
      X.act('Filter', (book) => O.filterCol(book, sh, c, crit.vals || crit.op ? crit : null));
    };
    const sortBy = (desc) => { closePop(); const box = { r1: f.r1, c1: f.c1, r2: f.r2, c2: f.c2 }; let why = null; X.act('Sort', (book) => { why = O.sort(book, sh, box, [{ c, desc }], true); O.applyFilter(book, sh); }); if (why) CC.toast(why, 5000); };
    const search = text('', 'Find in the list', { oninput: (ev) => { q = ev.target.value.trim().toLowerCase(); drawList(); }, onkeydown: (ev) => { if (ev.key === 'Enter') apply(); } });
    for (const i of [a, b]) i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') apply(); });
    drawList(); sync();
    openPop(e, [
      el('div', { class: 'sh-poprow' }, el('button', { class: 'btn', title: 'Smallest first, A before Z', onclick: () => sortBy(false) }, 'Sort A → Z'), el('button', { class: 'btn', title: 'Largest first, Z before A', onclick: () => sortBy(true) }, 'Sort Z → A')),
      el('div', { class: 'sh-fcond' }, h().sel(OPS, op, (v) => { op = v; sync(); }), a, b),
      search, el('label', { class: 'chk' }, all, 'Select all'), listEl,
      el('div', { class: 'sh-poprow end' }, el('button', { class: 'btn', title: 'Show every row again for this column', onclick: () => { closePop(); X.act('Filter', (book) => O.filterCol(book, sh, c, null)); } }, 'Clear'), el('button', { class: 'btn accent', title: 'Hide the rows that do not match', onclick: apply }, 'Show these')),
    ], 'sh-filter');
  };
  // the list in a pick-from-a-list cell
  D.validMenu = (rule, e) => {
    const sh = X.sh, sel = X.sel(), items = O.validItems(X.book, sh, rule), cur = B.text(X.book, sh, sel.r, sel.c);
    if (!items.length) return CC.toast('The list for this cell is empty.', 3000);
    const put = (t) => { closePop(); X.act('Pick from list', (book) => { if (t === '') B.setCell(book, sh, sel.r, sel.c, B.mk(B.get(sh, sel.r, sel.c), { v: null, f: null })); else B.setInput(book, sh, sel.r, sel.c, t); }); };
    openPop(e, el('div', { class: 'sh-vlist no-t' }, items.slice(0, 300).map((t) => el('button', { class: t === cur ? 'on' : '', title: 'Put this in the cell', onclick: () => put(t) }, t)), el('button', { class: 'sh-vnone', title: 'Empty the cell', onclick: () => put('') }, '(empty)')), 'sh-valid');
  };

  // ---------- find and replace ----------
  D.find = (withReplace) => {
    if (X.edit && !X.commitEdit()) return;
    const o = { text: '', matchCase: false, whole: false, formulas: false };
    let hits = [], at = -1;
    const said = el('span', { class: 'hint' }, '');
    const findIn = text(D.lastFind || '', 'Find', {}), repIn = text('', 'Replace with', {});
    const scan = () => { o.text = findIn.value; D.lastFind = o.text; hits = O.findAll(X.book, X.sh, o); at = -1; said.textContent = !o.text ? '' : hits.length ? hits.length + ' found' : 'Not found on this sheet'; };
    const go = (step) => { if (!hits.length || o.text !== findIn.value) scan(); if (!hits.length) return; const sel = X.sel(); if (at < 0) { at = hits.findIndex((p) => p.r > sel.r || (p.r === sel.r && p.c >= sel.c)); if (at < 0) at = 0; } else at = (at + step + hits.length) % hits.length; const p = hits[at]; X.select(p.r, p.c); X.drawNow(); said.textContent = `${at + 1} of ${hits.length}`; };
    const swap = (allOf) => {
      if (o.text !== findIn.value || !hits.length) scan();
      if (!hits.length) return;
      const places = allOf ? hits : [hits[Math.max(0, at)]];
      let n = 0;
      X.act('Replace', (book, sh) => { n = O.replaceIn(book, sh, o, repIn.value, places); });
      const keep = at; scan(); at = allOf ? -1 : Math.min(keep, hits.length) - 1;
      said.textContent = n ? `${n} cell${n === 1 ? '' : 's'} changed` : 'Nothing changed (cells with formulas are left alone unless “Look inside formulas” is ticked)';
      if (!allOf && hits.length) go(1);
    };
    findIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } });
    findIn.addEventListener('input', () => { hits = []; at = -1; said.textContent = ''; });
    repIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); swap(false); } });
    const opt = (label, key) => h().check(label, o[key], (v) => { o[key] = v; hits = []; at = -1; });
    openPop(X.parts.addrIn, [
      el('div', { class: 'sh-poprow' }, findIn, el('button', { class: 'btn', title: 'The one before', onclick: () => go(-1) }, '‹'), el('button', { class: 'btn accent', title: 'The next one (Return)', onclick: () => go(1) }, 'Next')),
      withReplace ? el('div', { class: 'sh-poprow' }, repIn, el('button', { class: 'btn', title: 'Change this one and go to the next', onclick: () => swap(false) }, 'Replace'), el('button', { class: 'btn', title: 'Change every one on this sheet', onclick: () => swap(true) }, 'All')) : null,
      el('div', { class: 'sh-poprow wrap' }, opt('Match capitals', 'matchCase'), opt('Whole cell only', 'whole'), opt('Look inside formulas', 'formulas')),
      el('div', { class: 'sh-poprow end' }, said, el('button', { class: 'btn', title: 'Close this box (Esc)', onclick: closePop }, 'Close')),
    ], 'sh-find');
    setTimeout(() => { findIn.focus(); findIn.select(); }, 20);
  };
  X.find = D.find;

  // ---------- tidying ----------
  D.dedupe = async () => {
    const sh = X.sh, box = target();
    if (box.r2 <= box.r1) return CC.toast('Click a cell inside your table first.', 3500);
    let header = O.hasHeader(X.book, sh, box);
    const on = new Set(); for (let c = box.c1; c <= box.c2; c++) on.add(c);
    const listEl = el('div', { class: 'sh-ticks' });
    const draw = () => { listEl.textContent = ''; for (let c = box.c1; c <= Math.min(box.c2, box.c1 + 60); c++) listEl.appendChild(h().check(colLabel(box, c, header), on.has(c), (v) => { if (v) on.add(c); else on.delete(c); })); };
    draw();
    const body = el('div', { class: 'sh-form' }, el('p', { class: 'hint' }, `Looking at ${K.boxText(box)}. A row is a repeat when every ticked column matches an earlier row; the first one stays.`), h().check('The first row is headings', header, (v) => { header = v; draw(); }), listEl);
    if (!(await modal('Remove repeated rows', body, [['Cancel', null], ['Remove repeats', 'ok', 'accent']])) || !X.book) return;
    if (!on.size) return CC.toast('Tick at least one column to compare.', 3500);
    let n = 0;
    X.act('Remove repeats', (book) => { n = O.dedupe(book, sh, box, [...on], header); });
    CC.toast(n ? `${n} repeated row${n === 1 ? '' : 's'} removed.` : 'No repeated rows found.', 3500);
  };
  D.split = async () => {
    const sh = X.sh, b = X.bounded(X.box()), box = { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c1 };
    let d = ',';
    const other = text('', 'your own', { maxlength: 5, style: { width: '90px' } });
    const body = el('div', { class: 'sh-form' }, el('p', { class: 'hint' }, `Each cell in ${K.boxText(box)} is cut into pieces wherever the mark below appears. The pieces go into the cells to its right, over whatever is there.`), h().row('Cut at each', h().sel([[',', 'Comma  ,'], ['\t', 'Tab'], [';', 'Semicolon  ;'], [' ', 'Space'], ['|', 'Bar  |'], ['other', 'Something else:']], d, (v) => { d = v; }), other));
    if (!(await modal('Text to columns', body, [['Cancel', null], ['Split', 'ok', 'accent']])) || !X.book) return;
    const mark = d === 'other' ? other.value : d;
    if (!mark) return CC.toast('Type the mark to cut at.', 3000);
    let n = 0;
    X.act('Text to columns', (book) => { n = O.split(book, sh, box, mark); });
    CC.toast(n ? `${n} cell${n === 1 ? '' : 's'} split.` : 'None of the selected cells has that mark in it.', 3500);
  };

  // ---------- colour rules ----------
  const RULES = [['gt', 'Greater than'], ['lt', 'Less than'], ['between', 'Between'], ['eq', 'Equal to'], ['contains', 'Text contains'], ['top', 'The top (largest)'], ['bottom', 'The bottom (smallest)'], ['dup', 'Values that repeat'], ['scale', 'Colour scale (low to high)'], ['bar', 'Bars inside the cells']];
  const PAINTS = [['Red', { bg: '#f6c9c4', c: '#8f1d12' }], ['Yellow', { bg: '#fbe3a6', c: '#6d4c00' }], ['Green', { bg: '#cfead6', c: '#17603a' }], ['Blue', { bg: '#cfe1f7', c: '#1d4f91' }], ['Bold red text', { c: '#c0392b', bold: true }]];
  const SCALES = [['Red → yellow → green', { lo: '#f08a80', mid: '#fbe3a6', hi: '#7fcf9a' }], ['Green → yellow → red', { lo: '#7fcf9a', mid: '#fbe3a6', hi: '#f08a80' }], ['White → blue', { lo: '#ffffff', hi: '#5b9bd5' }], ['White → green', { lo: '#ffffff', hi: '#5fbf82' }]];
  const ruleText = (r) => { const name = (RULES.find((x) => x[0] === r.type) || [0, r.type])[1]; return `${K.boxText(r)}: ${name}${r.type === 'between' ? ` ${r.a} and ${r.b}` : r.a != null && r.a !== '' && !/^(dup|scale|bar)$/.test(r.type) ? ' ' + r.a : ''}`; };
  D.rules = async () => {
    const sh = X.sh, b = X.bounded(X.box()), box = { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 };
    let type = 'gt', paint = 0, scale = 0, barColor = '#5b9bd5';
    const drop = new Set();
    const a = text('', 'value'), b2 = text('', 'and'), paintSel = h().sel(PAINTS.map((p, i) => [i, p[0]]), 0, (v) => { paint = +v; }), scaleSel = h().sel(SCALES.map((p, i) => [i, p[0]]), 0, (v) => { scale = +v; });
    const barBtn = el('button', { class: 'sh-sw big', title: 'Colour of the bars', style: { background: barColor }, onclick: (e) => { const node = e.currentTarget; X.pop.color(node, barColor, (c) => { if (c) { barColor = c; node.style.background = c; } }); } });
    const sync = () => { a.parentNode.style.display = /^(dup|scale|bar)$/.test(type) ? 'none' : ''; b2.style.display = type === 'between' ? '' : 'none'; a.placeholder = type === 'top' || type === 'bottom' ? 'how many (10)' : type === 'contains' ? 'some text' : 'value'; paintSel.parentNode.parentNode.style.display = type === 'scale' || type === 'bar' ? 'none' : ''; scaleSel.parentNode.parentNode.style.display = type === 'scale' ? '' : 'none'; barBtn.parentNode.parentNode.style.display = type === 'bar' ? '' : 'none'; };
    const have = sh.cf.map((r, i) => ({ r, i })).filter((x) => !(x.r.r2 < box.r1 || x.r.r1 > box.r2 || x.r.c2 < box.c1 || x.r.c1 > box.c2));
    const haveEl = el('div', { class: 'sh-rulelist' }, have.length ? have.map((x) => { const line = el('div', { class: 'sh-rule' }, el('span', { class: 'no-t' }, ruleText(x.r)), el('button', { class: 'btn', title: 'Take this rule away', onclick: () => { drop.add(x.i); line.classList.add('gone'); } }, 'Remove')); return line; }) : el('p', { class: 'hint' }, 'No rules on these cells yet.'));
    const body = el('div', { class: 'sh-form' }, el('p', { class: 'hint' }, `A rule colours the cells in ${K.boxText(box)} by what is in them, and keeps doing so as the numbers change.`),
      h().row('Colour cells that are', h().sel(RULES, type, (v) => { type = v; sync(); })), h().row('', a, b2), h().row('Make them', paintSel), h().row('Colours', scaleSel), h().row('Bar colour', barBtn),
      el('h4', {}, 'Rules already here'), haveEl);
    sync();
    const ans = await modal('Colour rules', body, [['Cancel', null], ['Only remove the ticked ones', 'drop'], ['Add this rule', 'ok', 'accent']]);
    if (!ans || !X.book) return;
    let list = sh.cf.filter((r, i) => !drop.has(i));
    if (ans === 'ok') {
      const rule = Object.assign({}, box, { type });
      if (type === 'scale') Object.assign(rule, SCALES[scale][1]);
      else if (type === 'bar') rule.color = barColor;
      else { Object.assign(rule, PAINTS[paint][1]); if (type !== 'dup') { rule.a = a.value.trim(); if (type === 'between') rule.b = b2.value.trim(); if ((type === 'top' || type === 'bottom') && !rule.a) rule.a = '10'; if (rule.a === '' || (type === 'between' && rule.b === '')) return CC.toast('Type the value to compare with, then add the rule again.', 4000); } }
      list = list.concat([rule]);
    } else if (!drop.size) return;
    X.act('Colour rules', (book) => B.setProp(book, sh, 'cf', list));
  };
  D.rulesClear = () => { const sh = X.sh; if (!sh.cf.length) return CC.toast('There are no colour rules on this sheet.', 3000); X.act('Clear colour rules', (book) => B.setProp(book, sh, 'cf', [])); };

  // ---------- pick-from-a-list cells ----------
  D.valid = async () => {
    const sh = X.sh, b = X.bounded(X.box()), box = { r1: b.r1, c1: b.c1, r2: X.box().r2 >= MAXR - 1 ? Math.max(b.r2, 999) : b.r2, c2: b.c2 }, sel = X.sel(), old = O.validAt(sh, sel.r, sel.c);
    const area = el('textarea', { rows: 6, placeholder: 'One choice on each line, for example:\nYes\nNo\nMaybe', spellcheck: 'false' }, old && old.list ? old.list.join('\n') : '');
    const from = text(old && old.src ? old.src : '', 'or take the choices from cells, for example F1:F8', { class: 'no-t' });
    const body = el('div', { class: 'sh-form' }, el('p', { class: 'hint' }, `The cells in ${K.boxText(box)} get a small arrow. Clicking it shows these choices, and nothing else can be typed there.`), area, from);
    const ans = await modal('Drop-down list in a cell', body, [['Cancel', null], old ? ['Take the list away', 'off'] : null, ['Make the list', 'ok', 'accent']].filter(Boolean));
    if (!ans || !X.book) return;
    const rest = sh.valid.filter((v) => v.r2 < box.r1 || v.r1 > box.r2 || v.c2 < box.c1 || v.c1 > box.c2);
    if (ans === 'off') return X.act('Remove list', (book) => B.setProp(book, sh, 'valid', rest));
    const src = from.value.trim().replace(/^=/, '').replace(/\$/g, ''), items = area.value.split(/\n/).map((t) => t.trim()).filter(Boolean);
    if (src && !K.parseBox(src.replace(/^.*!/, ''))) return CC.toast('“' + src + '” is not a range of cells. Try F1:F8.', 4500);
    if (!src && !items.length) return CC.toast('Type at least one choice.', 3000);
    X.act('Drop-down list', (book) => B.setProp(book, sh, 'valid', rest.concat([Object.assign({}, box, src ? { src } : { list: items })])));
  };

  // ---------- notes ----------
  D.note = async () => {
    const sh = X.sh, sel = X.sel(), cell = B.get(sh, sel.r, sel.c), area = el('textarea', { rows: 5, placeholder: 'A note for this cell. It shows when the pointer rests on the cell.' }, (cell && cell.n) || '');
    setTimeout(() => area.focus(), 30);
    const ans = await modal('Note for ' + K.addr(sel.r, sel.c), el('div', { class: 'sh-form' }, area), [['Cancel', null], cell && cell.n ? ['Delete the note', 'off'] : null, ['Keep', 'ok', 'accent']].filter(Boolean));
    if (!ans || !X.book) return;
    X.act('Note', (book) => B.setNote(book, sh, sel.r, sel.c, ans === 'off' ? '' : area.value.trim()));
  };

  // ---------- a new workbook ----------
  D.starters = async (first) => {
    let pick = null;
    const cards = el('div', { class: 'sh-starters' }, CC.SheetStart.list.map((t) => el('button', { class: 'sh-starter', title: t.sub, onclick: (e) => { pick = t.id; press(e.currentTarget); } }, el('b', {}, t.name), el('span', {}, t.sub))));
    const ans = await modal(first ? 'Start a spreadsheet' : 'New spreadsheet', el('div', {}, el('p', { class: 'hint' }, 'Pick one to start from. Each ready-made one has working formulas: type over the examples.'), cards), [['Cancel', null], ['Blank', () => pick || 'blank', 'accent']]);
    return ans || null;
  };

  // ---------- paper: print and PDF ----------
  const PAPER = { letter: [816, 1056, 'US Letter'], a4: [794, 1123, 'A4'], legal: [816, 1344, 'US Legal'] }, EDGE = { normal: [72, 'Normal'], narrow: [36, 'Narrow'], wide: [96, 'Wide'] };
  const P = { what: 'sheet', paper: 'letter', land: false, fit: true, repeat: true, grid: true, head: false, edge: 'narrow', numbers: true };
  D.pageHTML = (o) => {
    const book = X.book, sh = X.sh, size = PAPER[o.paper] || PAPER.letter, w = o.land ? size[1] : size[0], hh = o.land ? size[0] : size[1], margin = (EDGE[o.edge] || EDGE.narrow)[0];
    const b = X.bounded(X.box());
    let html = IO.printHTML(book, o.what === 'all' ? book.sheets : [sh], { w, h: hh, margin, fit: o.fit, repeat: o.repeat, grid: o.grid, head: o.head, title: book.name, trueWidth: CC.Host.kind === 'mac', box: o.what === 'selection' ? { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 } : null });
    if (o.numbers && CC.Host.kind !== 'mac') html = html.replace('</style>', '@page{@bottom-center{content:counter(page) " of " counter(pages);font:9pt Arial,sans-serif;color:#666}}</style>');
    return { html, w, h: hh, margin };
  };
  D.print = async () => {
    if (X.edit && !X.commitEdit()) return;
    const o = P, multi = X.box().r1 !== X.box().r2 || X.box().c1 !== X.box().c2;
    const body = el('div', { class: 'sh-form' },
      h().row('What', h().sel([['sheet', 'This sheet'], ['all', 'Every sheet in the workbook'], ...(multi ? [['selection', 'Only the selected cells']] : [])], o.what === 'selection' && !multi ? 'sheet' : o.what, (v) => { o.what = v; })),
      h().row('Paper', h().sel(Object.keys(PAPER).map((k) => [k, PAPER[k][2]]), o.paper, (v) => { o.paper = v; }), h().sel([['0', 'Upright'], ['1', 'Sideways']], o.land ? '1' : '0', (v) => { o.land = v === '1'; })),
      h().row('Margins', h().sel(Object.keys(EDGE).map((k) => [k, EDGE[k][1]]), o.edge, (v) => { o.edge = v; })),
      h().check('Shrink so every column fits across one page', o.fit, (v) => { o.fit = v; }),
      h().check('Repeat the top row (or the frozen rows) on every page', o.repeat, (v) => { o.repeat = v; }),
      h().check('Draw the lines between cells', o.grid, (v) => { o.grid = v; }),
      h().check('Show the column letters and row numbers', o.head, (v) => { o.head = v; }),
      h().check('Number the pages at the bottom', o.numbers, (v) => { o.numbers = v; }));
    const ans = await modal('Print or make a PDF', body, [['Cancel', null], ['Save as PDF', 'pdf'], ['Print', 'print', 'accent']]);
    if (!ans || !X.book) return;
    if (o.what === 'selection' && !multi) o.what = 'sheet';
    const pg = D.pageHTML(o), edges = o.numbers ? { pageNumbers: true, numTpl: '{n} of {N}', numFmt: 'decimal', numPos: 'bc' } : {};
    try {
      if (CC.Host.kind) {
        if (ans === 'pdf') { const p = await CC.Host.call('htmlToPdf', Object.assign({ html: pg.html, name: CC.safeName(X.book.name) + '.pdf', w: pg.w, h: pg.h, margin: pg.margin }, edges)); if (p) CC.toast('PDF saved.', 2500); }
        else await CC.Host.call('print', Object.assign({ html: pg.html, pages: [{ w: pg.w, h: pg.h }], paginate: true, margin: pg.margin }, edges));
        return;
      }
      const w = window.open('', '_blank');
      if (!w) return CC.toast('Allow pop-ups to print.');
      w.document.write(pg.html); w.document.close();
      if (ans === 'pdf') CC.toast('In the print window, choose “Save as PDF”.', 5000);
      setTimeout(() => { try { w.print(); } catch (e) { /* the window was closed */ } }, 300);
    } catch (e) { if (!/cancel/i.test(String(e && e.message))) CC.toast('Could not print: ' + (e.message || e), 5000); }
  };
  X.print = D.print;
  X.exportDialog = () => X.save(true);
  D.free = () => closePop();
  void fmtN; void MAXC;
})();
