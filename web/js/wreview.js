'use strict';
// Write's comments: who said what about which words, with answers, a kept list of the settled ones, and
// "@name" to call somebody's attention.
//   · A comment lives in the document itself (doc.comments), so it is saved with the file and travels with
//     sharing: [{ id, by, at, text, replies: [{ id, by, at, text }], done, quote }].
//   · In the text there is only <mark class="comment" data-cid="…"> round the words it is about; a settled
//     one also has the class "done" and is not highlighted, on screen, in print or in a Word file.
//   · Older documents kept the words of a comment on the mark itself (data-comment). Those are turned into
//     comments of this kind when the document is opened; nothing is lost.
// The name on a comment is the one set as author; a guest of a shared document has the name they joined with.
// Nothing here runs on a timer: the list is redrawn when the document changes.

CC.WReview = (() => {
  const R = {}, el = CC.el, KEY = 'comments';
  let node = null, head = null, draftAt = null, openAt = null, doneAt = null, doneBtn = null, bell = null, look = null, watch = null;
  let active = null, showDone = false, soon = 0, draft = null, nextCall = 0;
  const kept = new Map();   // document id -> the words of a comment that was not finished when another document was opened
  let seenDoc = null, seen = new Set();
  const rows = new Map();   // id → { box, top, foot, was, mode, words }

  const X = () => CC.W.x;
  const me = () => ((CC.UI.prefs && CC.UI.prefs.author) || '').trim() || 'Owner';
  const okList = (v) => (Array.isArray(v) ? v : []).filter((t) => t && typeof t === 'object' && typeof t.id === 'string');
  const threads = () => okList(X().doc && X().doc.comments);
  const find = (id) => threads().find((t) => t.id === id);
  const all = (t) => [t, ...okList(t.replies)];
  const marks = (id) => [...X().body.querySelectorAll('mark.comment[data-cid]')].filter((m) => !id || m.dataset.cid === id);
  const mayEdit = () => X().body.isContentEditable;
  const sharing = () => !!(CC.Share && (CC.Share.on || CC.Share.guest));
  const str = (v) => (typeof v === 'string' ? v : '');
  const short = (s, n = 140) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const when = (at) => (at > 0 ? new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

  // ---------- names and "@name" ----------
  const names = () => {
    const out = new Map(), add = (n) => { n = str(n).trim(); if (n && !out.has(n.toLowerCase())) out.set(n.toLowerCase(), n); };
    if (sharing()) (CC.Share.people || []).forEach((p) => add(p.name));
    threads().forEach((t) => all(t).forEach((m) => add(m.by)));
    add(me());
    return [...out.values()];
  };
  // where in a text somebody is called: the longest name that fits counts, so "@Ana Maria" does not call Ana
  const calls = (text, list) => {
    const out = [], low = text.toLowerCase(), by = [...list].sort((a, b) => b.length - a.length);
    for (let i = low.indexOf('@'); i >= 0; i = low.indexOf('@', i + 1)) {
      if (i && /[\p{L}\p{N}]/u.test(text[i - 1])) continue;   // an e-mail address
      const n = by.find((x) => low.startsWith(x.toLowerCase(), i + 1) && !/^[\p{L}\p{N}]/u.test(text.slice(i + 1 + x.length)));
      if (n) out.push({ at: i, end: i + 1 + n.length, name: n });
    }
    return out;
  };
  const isMe = (n) => n.toLowerCase() === me().toLowerCase();
  const callsMe = (m, list) => calls(str(m.text), list).some((c) => isMe(c.name));
  // open for me: somebody called me in it, it is not settled, and I have not answered since
  const waiting = () => {
    const list = names();
    return threads().filter((t) => {
      if (t.done) return false;
      const ms = all(t); let last = -1;
      ms.forEach((m, i) => { if (callsMe(m, list)) last = i; });
      return last >= 0 && !ms.slice(last + 1).some((m) => isMe(str(m.by)));
    });
  };

  // ---------- the words a comment is about ----------
  const HOLDS = /^(UL|OL|TABLE|TBODY|THEAD|TFOOT|TR|COLGROUP|DL)$/;
  const pieces = (r) => {
    const top = r.commonAncestorContainer, out = [], list = [];
    if (top.nodeType === 3) list.push(top);
    else { const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (r.intersectsNode(w.currentNode)) list.push(w.currentNode); }
    for (const n of list) {
      const s = n === r.startContainer ? r.startOffset : 0, e = n === r.endContainer ? r.endOffset : n.length;
      if (s >= e || HOLDS.test(n.parentNode.nodeName) || n.parentNode === X().body && !n.data.trim()) continue;
      const fixed = n.parentElement.closest('[contenteditable="false"]');
      if (fixed && X().body.contains(fixed) && fixed !== X().body) continue;   // a contents list, a page number: made by the program
      out.push({ n, s, e });
    }
    return out;
  };
  const wrap = (list, id) => list.forEach(({ n, s, e }) => {
    if (e < n.length) n.splitText(e);
    const t = s ? n.splitText(s) : n, m = document.createElement('mark');
    m.className = 'comment'; m.dataset.cid = id;
    t.replaceWith(m); m.appendChild(t);
  });
  const unwrap = (id) => marks(id).forEach((m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
  const inside = (r) => !!r && !r.collapsed && X().body.contains(r.commonAncestorContainer);
  // somebody else changed that paragraph meanwhile: the same words again, if they are there exactly once
  const again = (quote) => {
    const w = document.createTreeWalker(X().body, NodeFilter.SHOW_TEXT), ns = []; let text = '';
    while (w.nextNode()) { ns.push([text.length, w.currentNode]); text += w.currentNode.data; }
    const i = quote ? text.indexOf(quote) : -1; if (i < 0 || text.indexOf(quote, i + 1) >= 0) return null;
    const spot = (at, end) => { const k = ns.filter(([a]) => (end ? a < at : a <= at)).pop(); return [k[1], at - k[0]]; };
    const r = document.createRange(); r.setStart(...spot(i, false)); r.setEnd(...spot(i + quote.length, true));
    return r;
  };

  // ---------- keeping the text and the list in step ----------
  // Called by writer.js each time before the document's text is stored.
  const tidy = () => {
    const x = X(); if (!x.doc || !x.body) return;
    if (CC.WSuggest) { CC.WSuggest.tidy(); CC.WSuggest.later(); }
    for (const m of x.body.querySelectorAll('mark.comment[data-comment]')) {
      if (!m.dataset.cid) {
        const id = CC.uid('c'); m.dataset.cid = id;
        x.doc.comments = threads().concat({ id, by: '', at: 0, text: m.dataset.comment, replies: [], done: false, quote: short(m.textContent, 300) });
      }
      m.removeAttribute('data-comment'); m.removeAttribute('title');
    }
    const open = new Set(threads().filter((t) => !t.done).map((t) => t.id));
    for (const m of marks()) if (m.classList.contains('done') === open.has(m.dataset.cid)) m.classList.toggle('done', !open.has(m.dataset.cid));
    clearTimeout(soon); soon = setTimeout(R.refresh, 120);
  };
  const store = () => X().changed();

  R.refresh = () => {
    clearTimeout(soon); soon = 0;
    if (!node || !X().doc) return;
    const n = waiting().length;
    bell.hidden = !n; bell.textContent = `🔔 ${n}`; bell.title = n === 1 ? '1 comment is waiting for you' : `${n} comments are waiting for you`;
    // a new call from somebody else while working together
    const doc = X().doc, first = seenDoc !== doc.id, list = names();
    if (first) {
      if (draft) { if (draft.words.trim()) kept.set(draft.doc, draft.words); draft = null; draftAt.replaceChildren(); }
      seenDoc = doc.id; seen = new Set(); active = null; nextCall = 0;
    }
    for (const t of threads()) for (const m of all(t)) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      if (!first && sharing() && !isMe(str(m.by)) && callsMe(m, list)) CC.toast(`${str(m.by) || 'Unknown'} mentioned you in a comment`, 5000);
    }
    if (node.isConnected) draw();
    glow();
  };
  const glow = () => {
    const css = active && /^[\w-]+$/.test(active) ? `#writer .wbody mark.comment[data-cid="${active}"]:not(.done){background:#ffd24d;box-shadow:0 0 0 2px #ffd24d}` : '';
    if (look.textContent !== css) look.textContent = css;
    if (window.CSS && CSS.highlights && typeof Highlight !== 'undefined') {
      if (draft && inside(draft.range)) CSS.highlights.set('kc-draft', new Highlight(draft.range)); else CSS.highlights.delete('kc-draft');
    }
  };

  // ---------- the box to write in ----------
  // Enter makes a new line, Cmd/Ctrl+Enter saves, Esc leaves; "@" offers the names it knows.
  const editor = (value, hint, save, onSave, onLeave, onType) => {
    const t = el('textarea', { rows: 3, placeholder: hint, 'aria-label': hint }), offer = el('div', { class: 'cm-names no-t', role: 'listbox', hidden: true });
    let hits = [], at = 0;
    t.value = value;
    const go = el('button', { class: 'btn small accent', onclick: () => { const v = t.value.trim(); if (v) onSave(v); } }, save);
    const stem = () => { const m = /(?:^|[^\p{L}\p{N}])@([^@\n]{0,40})$/u.exec(t.value.slice(0, t.selectionStart)); return m ? m[1] : null; };
    const pick = (n) => { const s = stem() || '', a = t.selectionStart; t.setRangeText('@' + n + ' ', a - s.length - 1, a, 'end'); hits = []; paint(); typed(); t.focus(); };
    const paint = () => {
      offer.hidden = !hits.length;
      offer.replaceChildren(...hits.map((n, i) => el('button', { type: 'button', role: 'option', class: i === at ? 'on' : '', 'aria-selected': String(i === at), onmousedown: (e) => { e.preventDefault(); pick(n); } }, '@' + n)));
    };
    const typed = () => { go.disabled = !t.value.trim(); if (onType) onType(t.value); };
    t.addEventListener('input', () => {
      const s = stem(); at = 0;
      hits = s === null ? [] : names().filter((n) => n.toLowerCase().startsWith(s.toLowerCase()) && n.toLowerCase() !== s.toLowerCase()).slice(0, 6);
      paint(); typed();
    });
    t.addEventListener('blur', () => { hits = []; paint(); });
    t.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (hits.length && /^(ArrowDown|ArrowUp|Enter|Tab|Escape)$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (e.key === 'Escape') { hits = []; paint(); } else if (e.key.startsWith('Arrow')) { at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; paint(); } else pick(hits[at]);
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go.click(); } else if (e.key === 'Escape') { e.preventDefault(); onLeave(); }
    });
    go.disabled = !value.trim();
    const box = el('div', { class: 'cm-edit' }, t, offer, el('div', { class: 'btnrow' }, go, el('button', { class: 'btn small', onclick: onLeave }, 'Cancel')));
    box.area = t;
    return box;
  };

  // ---------- a new comment ----------
  // the chosen words as one line, with a space where a paragraph, list item or cell ends
  const quoteOf = (list) => {
    let out = '', last = null;
    for (const { n, s, e } of list) { const b = n.parentElement.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,blockquote,pre,div'); if (last && b !== last) out += ' '; out += n.data.slice(s, e); last = b; }
    return out.replace(/\s+/g, ' ').trim();
  };
  R.begin = () => {
    if (!mayEdit()) return CC.toast('You can only look at this document.');
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    if (!inside(r) || !pieces(r).length) return CC.toast('Select some text to comment on.');
    const doc = X().doc.id, words = draft && draft.doc === doc ? draft.words : kept.get(doc) || '';   // the text typed so far stays when other words are chosen
    kept.delete(doc);
    draft = { doc, range: r, quote: r.toString(), words };
    X().side(KEY);
    const q = el('blockquote', { class: 'no-t' }, short(quoteOf(pieces(r))));
    const box = editor(words, 'Your comment. Type @ to call someone.', 'Comment', save, () => { draft = null; draftAt.replaceChildren(); glow(); draw(); }, (v) => { draft.words = v; });
    draftAt.replaceChildren(el('div', { class: 'cm-row new' }, q, box));
    glow(); draw();
    draftAt.scrollIntoView({ block: 'nearest' }); box.area.focus();
  };
  const save = (text) => {
    if (!mayEdit()) return CC.toast('You can only look at this document.');
    const r = inside(draft.range) ? draft.range : again(draft.quote), list = r ? pieces(r) : [];
    if (!list.length) return CC.toast('The words you chose have changed. Select them again and press Comment: what you typed is kept.', 5000);
    const id = CC.uid('c'), quote = short(quoteOf(list), 300);
    wrap(list, id);
    X().doc.comments = threads().concat({ id, by: me(), at: Date.now(), text, replies: [], done: false, quote });
    draft = null; draftAt.replaceChildren(); active = id;
    store(); R.refresh();
    const row = rows.get(id); if (row) row.box.scrollIntoView({ block: 'nearest' });
  };

  // ---------- the list ----------
  const words = (text) => {
    const out = []; let i = 0;
    for (const c of calls(text, names())) { out.push(text.slice(i, c.at), el('b', { class: 'cm-call' + (isMe(c.name) ? ' me' : '') }, text.slice(c.at, c.end))); i = c.end; }
    return el('div', { class: 'cm-text no-t' }, ...out, text.slice(i));
  };
  const set = (id, f) => { if (!mayEdit()) return CC.toast('You can only look at this document.'); const t = find(id); if (!t) return CC.toast('This comment is gone.'); f(t); store(); R.refresh(); };
  const mode = (id, m) => { const r = rows.get(id); if (!r) return; r.mode = m; r.was = ''; draw(); if (r.edit) r.edit.area.focus(); };
  const remove = async (id) => {
    const yes = await CC.UI.modal('Delete this comment?', el('p', {}, 'The comment and its answers are taken out of the document. The text it is about stays.'), [['Cancel', null], ['Delete', true, 'accent']]);
    if (yes !== true) return;
    set(id, () => { unwrap(id); X().doc.comments = threads().filter((t) => t.id !== id); });
  };
  const message = (t, m) => {
    const by = str(m.by).trim(), mine = by && isMe(by) && mayEdit() && !t.done;
    return el('div', { class: 'cm-msg' },
      el('div', { class: 'cm-by' }, by ? el('b', { class: 'no-t' }, by) : el('b', {}, 'Earlier comment'), el('small', { class: 'no-t' }, when(m.at)),
        mine ? el('button', { class: 'cm-link', onclick: (e) => { e.stopPropagation(); mode(t.id, { edit: m.id }); } }, 'Edit') : null),
      words(str(m.text)));
  };
  const foot = (t, r) => {
    r.edit = null;
    if (r.mode && !mayEdit()) r.mode = null;
    if (r.mode) {
      const m = r.mode.edit ? all(t).find((y) => y.id === r.mode.edit) : null, leave = () => mode(t.id, null);
      if (r.mode.edit && !m) { r.mode = null; return foot(t, r); }
      r.edit = m
        ? editor(str(m.text), 'Your comment. Type @ to call someone.', 'Save', (v) => { r.mode = null; r.was = ''; set(t.id, (x) => { const y = all(x).find((z) => z.id === m.id); if (y) y.text = v; }); }, leave)
        : editor('', 'Your answer. Type @ to call someone.', 'Reply', (v) => { r.mode = null; r.was = ''; set(t.id, (x) => { x.replies = okList(x.replies).concat({ id: CC.uid('r'), by: me(), at: Date.now(), text: v }); }); }, leave);
      return [r.edit];
    }
    if (!mayEdit()) return [];
    const b = (label, fn) => el('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); fn(); } }, label);
    const flip = () => { set(t.id, (x) => { x.done = !x.done; }); };
    return [el('div', { class: 'btnrow' }, t.done ? null : b('Reply', () => mode(t.id, {})), t.done ? b('Reopen', flip) : b('Resolve', flip), b('Delete', () => remove(t.id)))];
  };
  const rowFor = (t, lost) => {
    let r = rows.get(t.id);
    if (!r) {
      r = { top: el('div'), foot: el('div'), mode: null, was: '', footWas: null };
      r.box = el('div', { class: 'cm-row', onclick: () => { if (!String(getSelection()).trim()) R.show(t.id, true); } }, r.top, r.foot);
      rows.set(t.id, r);
    }
    const key = JSON.stringify([t, lost, mayEdit(), me(), names().length]);
    if (r.was !== key) {
      const gone = r.mode && r.mode.edit && !all(t).some((m) => m.id === r.mode.edit);
      r.was = key;
      r.top.replaceChildren(el('blockquote', { class: 'no-t' }, short(str(t.quote))), ...(lost ? [el('small', { class: 'cm-lost' }, 'These words are no longer in the text.')] : []), ...all(t).map((m) => message(t, m)));
      if (gone) r.mode = null;
    }
    // the box being typed in is only made anew when it is another box, so nothing typed is lost
    const fk = JSON.stringify([r.mode, !!t.done, mayEdit()]);
    if (r.footWas !== fk) { r.footWas = fk; r.foot.replaceChildren(...foot(t, r)); r.footWas = JSON.stringify([r.mode, !!t.done, mayEdit()]); }
    r.box.classList.toggle('on', t.id === active); r.box.classList.toggle('done', !!t.done);
    return r.box;
  };
  const fill = (at, boxes) => {
    if (boxes.length === at.children.length && boxes.every((b, i) => at.children[i] === b)) return;
    const f = document.activeElement, sel = f && node.contains(f) && f.tagName === 'TEXTAREA' ? [f.selectionStart, f.selectionEnd] : null;
    at.replaceChildren(...boxes);
    if (sel && f.isConnected && document.activeElement !== f) { f.focus({ preventScroll: true }); f.setSelectionRange(...sel); }
  };
  const draw = () => {
    const place = new Map(); marks().forEach((m, i) => { if (!place.has(m.dataset.cid)) place.set(m.dataset.cid, i); });
    const list = threads().map((t) => ({ t, p: place.has(t.id) ? place.get(t.id) : Infinity }))
      .sort((a, b) => (a.p === b.p ? (a.t.at || 0) - (b.t.at || 0) : a.p - b.p));
    const ids = new Set(list.map((q) => q.t.id));
    for (const id of [...rows.keys()]) if (!ids.has(id)) { rows.get(id).box.remove(); rows.delete(id); if (active === id) active = null; }
    const open = list.filter((q) => !q.t.done), done = list.filter((q) => q.t.done);
    const box = (q) => rowFor(q.t, q.p === Infinity);
    head.replaceChildren(...(mayEdit() ? [el('div', { class: 'btnrow' }, el('button', { class: 'btn small', onmousedown: (e) => e.preventDefault(), onclick: () => R.begin() }, '💬 Comment on the selected words'))] : []),
      ...(!open.length && !draft ? [el('p', { class: 'hint' }, done.length ? 'No open comments.' : 'No comments yet. Select some words and press Comment.')] : []));
    fill(openAt, open.map(box));
    doneBtn.hidden = !done.length; doneBtn.textContent = `Resolved (${done.length})`; doneBtn.setAttribute('aria-expanded', String(showDone)); doneBtn.classList.toggle('on', showDone);
    fill(doneAt, showDone ? done.map(box) : []);
  };

  // Opens the list; with an id, at that comment. "words" also brings its words in the text into view.
  R.show = (id, toText) => {
    X().side(KEY);
    if (!id) return;
    active = id; const t = find(id); if (t && t.done) showDone = true;
    draw(); glow();
    const r = rows.get(id), m = marks(id)[0];
    if (toText) { if (m) m.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else if (r) r.box.scrollIntoView({ block: 'nearest' });
  };
  R.waiting = waiting;

  R.init = () => {
    if (node) return;
    look = el('style', { id: 'commentLook' }); document.head.appendChild(look);
    head = el('div'); draftAt = el('div'); openAt = el('div'); doneAt = el('div');
    doneBtn = el('button', { class: 'btn small cm-done', hidden: true, onclick: () => { showDone = !showDone; draw(); } });
    node = el('div', { class: 'cm-panel' }, head, draftAt, openAt, doneBtn, doneAt);
    bell = CC.$('#bellBtn');
    bell.onclick = () => { const l = waiting(); if (l.length) { const t = l[nextCall++ % l.length]; R.show(t.id, true); const r = rows.get(t.id); if (r) r.box.scrollIntoView({ block: 'nearest' }); } };
    CC.W.sides.push({ key: KEY, label: () => 'Comments', node, draw });
    CC.W.beforeSave = tidy;
    X().body.addEventListener('click', (e) => {
      const m = e.target.closest && e.target.closest('mark.comment[data-cid]:not(.done)');
      if (m && !X().focusOn && String(getSelection()) === '' && find(m.dataset.cid)) R.show(m.dataset.cid);
    });
    // a guest who may only look, and is then allowed to edit (or the other way round)
    watch = new MutationObserver(() => R.refresh());
    watch.observe(X().body, { attributes: true, attributeFilter: ['contenteditable'] });
    tidy(); R.refresh();
  };
  R.stop = () => { if (watch) watch.disconnect(); watch = null; clearTimeout(soon); if (CC.WSuggest) CC.WSuggest.stop(); };
  R._ = { calls, names, threads, marks };   // for tests
  return R;
})();

// Suggest mode: while it is on, what is typed, pasted or deleted is not carried out but proposed. New words stand in
// <ins class="sg">, words to go in <del class="sg">; both say who (data-by), when (data-at) and which change they
// belong to (data-sid). A paragraph that was split off carries data-sp, one that is to join the paragraph above it
// data-sj, both as "change|time|number|who". Anybody who may edit accepts or refuses each change.
// Whether the mode is on is a setting of this computer (prefs.suggestIn, a list of documents), never of the document:
// somebody else working in it at the same time is not switched along.
// Not proposed but done at once: formatting, tables, and pictures put in or taken out.
CC.WSuggest = (() => {
  const S = {}, el = CC.el, KEY = 'suggest', ZW = '\u200b', LEAF = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre';
  const X = () => CC.W.x, B = () => X().body;
  const me = () => ((CC.UI.prefs && CC.UI.prefs.author) || '').trim() || 'Owner';
  const mayEdit = () => !!(X().body && X().body.isContentEditable);
  const list = () => (Array.isArray(CC.UI.prefs.suggestIn) ? CC.UI.prefs.suggestIn : []);
  const note = () => !!(CC.Share && CC.Share.on && CC.Share.can === 'note');   // may only suggest: accepting is for others
  const own = (id) => S.all().some((g) => g.id === id && g.by === me());
  Object.defineProperty(S, 'on', { get: () => !!(X().doc && mayEdit() && (note() || list().includes(X().doc.id))) });
  let node = null, soon = 0, count = 0, was = '', at = null;

  // ---------- the marks ----------
  const tint = (name) => { let h = 0; for (const c of name) h = (h * 31 + c.codePointAt(0)) >>> 0; return 'c' + (h % 6); };
  S.tint = tint;
  const act = (sid) => ({ sid: sid || CC.uid('s'), at: Date.now() });
  const mark = (tag, a) => { const m = document.createElement(tag); m.className = 'sg ' + tint(me()); m.dataset.sid = a.sid; m.dataset.by = me(); m.dataset.at = a.at; return m; };
  const sign = (a) => [a.sid, a.at, ++count + CC.uid(''), me()].join('|');
  const parse = (v) => { const p = String(v).split('|'); return { sid: p[0], at: +p[1] || 0, by: p.slice(3).join('|') }; };
  const up = (n, sel) => { const e = n && (n.nodeType === 1 ? n : n.parentElement), f = e && e.closest(sel); return f && f !== B() && B().contains(f) ? f : null; };
  const mine = (m) => !!m && m.dataset.by === me();
  const isM = (n, tag) => !!n && n.nodeType === 1 && n.nodeName === tag && n.classList.contains('sg');
  const leafs = (root) => [...(root || B()).querySelectorAll(LEAF)].filter((b) => !b.querySelector(LEAF) && !b.closest('[contenteditable="false"]'));
  const leaf = (n) => { const b = up(n, LEAF); return b && !b.querySelector(LEAF) ? b : null; };
  const topOf = (b) => { while (b && b.parentNode !== B()) b = b.parentNode; return b; };
  // the paragraph above that this one can be joined to: nothing else (a table, a line, a picture frame) in between
  const above = (b) => {
    const l = leafs(), p = l[l.indexOf(b) - 1]; if (!p) return null;
    if (p.closest('td,th,.callout') !== b.closest('td,th,.callout')) return null;
    const a = topOf(p), z = topOf(b);
    return a === z || a.nextElementSibling === z ? p : null;
  };
  const caret = (n, o) => { const s = getSelection(), r = document.createRange(); r.setStart(n, o); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
  const before = (n) => caret(n.parentNode, [...n.parentNode.childNodes].indexOf(n));
  const after = (n) => caret(n.parentNode, [...n.parentNode.childNodes].indexOf(n) + 1);
  const hold = (b) => { if (b && b.isConnected && !b.textContent && !b.querySelector('br,img,table,svg')) b.appendChild(document.createElement('br')); };
  const bare = (b) => { b.querySelectorAll('ins.sg,del.sg,b,i,u,s,strong,em,span:not([class]),font,a:not([class])').forEach((m) => { if (!m.textContent && !m.querySelector('img,br')) m.remove(); }); hold(b); };
  const join = (p, b) => {
    if (p.lastChild && p.lastChild.nodeName === 'BR') p.lastChild.remove();
    if (!(b.childNodes.length === 1 && b.firstChild.nodeName === 'BR')) p.append(...b.childNodes);
    let box = b.parentNode; b.remove();
    while (box && box !== B() && /^(UL|OL|BLOCKQUOTE)$/.test(box.nodeName) && !box.children.length) { const o = box.parentNode; box.remove(); box = o; }
    hold(p);
  };

  // ---------- proposing ----------
  // the pieces of text (and line breaks) in a range that can still be taken out
  const parts = (r) => {
    const top = r.commonAncestorContainer, all = [], out = [];
    if (top.nodeType === 3) all.push(top);
    else { const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); while (w.nextNode()) if ((w.currentNode.nodeType === 3 || w.currentNode.nodeName === 'BR') && r.intersectsNode(w.currentNode)) all.push(w.currentNode); }
    for (const n of all) {
      if (up(n, 'del.sg') || up(n, '[contenteditable="false"]')) continue;
      if (n.nodeType === 1) { const i = [...n.parentNode.childNodes].indexOf(n), b = leaf(n); if (b && n !== b.lastChild && r.comparePoint(n.parentNode, i) === 0 && r.comparePoint(n.parentNode, i + 1) === 0) out.push({ n }); continue; }
      const s = n === r.startContainer ? r.startOffset : 0, e = n === r.endContainer ? r.endOffset : n.length;
      if (s >= e || (!n.data.trim() && !leaf(n) && !up(n, 'td,th'))) continue;
      out.push({ n, s, e });
    }
    return out;
  };
  const edgesIn = (r) => leafs().filter((b) => !b.contains(r.startContainer) && b !== r.startContainer && r.intersectsNode(b) && !b.dataset.sj && above(b) && r.comparePoint(b, 0) <= 0 && r.comparePoint(above(b), above(b).childNodes.length) >= 0);
  const strike = (r, a, edges) => {
    const ps = parts(r), es = edges || edgesIn(r); let first = null, last = null;
    for (const p of ps) {
      let n = p.n;
      if (n.nodeType === 3) { if (p.e < n.length) n.splitText(p.e); if (p.s) n = n.splitText(p.s); }
      const own = up(n, 'ins.sg');
      if (mine(own)) {   // my own proposed words simply go
        const spot = document.createTextNode(''); n.replaceWith(spot); first = first || spot; last = spot; continue;
      }
      const l = n.previousSibling, z = n.nextSibling;
      let d = null;
      if (isM(l, 'DEL') && mine(l)) { d = l; d.appendChild(n); } else if (isM(z, 'DEL') && mine(z)) { d = z; d.prepend(n); }
      else { d = mark('del', a); n.replaceWith(d); d.appendChild(n); }
      d.normalize(); first = first || d; last = d;
    }
    for (const b of es.reverse()) {
      const p = above(b); if (!p) continue;
      if (b.dataset.sp && parse(b.dataset.sp).by === me()) {   // a paragraph I split off myself: back together
        const spot = document.createTextNode(''); p.appendChild(spot); join(p, b); first = first || spot; last = last || spot;
      } else b.dataset.sj = sign(a);
    }
    return { first, last, any: !!(ps.length || es.length) };
  };
  // the caret after something was struck: before it, or after it
  const settleAt = (n, end) => { if (n && n.isConnected) (end ? after : before)(n); };

  // puts words at the caret as a proposal
  // a space at the end of a line, or beside another one, would not be drawn: it is kept as a hard one, as the browser itself does
  const firm = (t) => {
    if (!/^ | $/.test(t)) return t;
    const r = getSelection().getRangeAt(0), b = leaf(r.startContainer); if (!b) return t;
    const x = document.createRange(), y = document.createRange(); x.selectNodeContents(b); y.selectNodeContents(b);
    x.setEnd(r.startContainer, r.startOffset); y.setStart(r.startContainer, r.startOffset);
    if (/(^|\s)$/.test(String(x))) t = t.replace(/^ /, '\u00a0');
    return /^(\s|$)/.test(String(y)) ? t.replace(/ $/, '\u00a0') : t;
  };
  const place = (t, a) => {
    t = firm(t);
    const s = getSelection(); if (!s.rangeCount) return;
    let r = s.getRangeAt(0), n = r.startContainer, o = r.startOffset;
    const gone = up(n, 'del.sg');
    if (gone) { const probe = document.createRange(); probe.selectNodeContents(gone); probe.setEnd(n, o); if (String(probe)) after(gone); else before(gone); r = s.getRangeAt(0); n = r.startContainer; o = r.startOffset; }
    let own = up(n, 'ins.sg');
    if (mine(own)) { if (n.nodeType !== 3) { const k = document.createTextNode(''); n.insertBefore(k, n.childNodes[o] || null); n = k; o = 0; } n.insertData(o, t); return caret(n, o + t.length); }
    if (own) {   // somebody else's words: beside them, or between two halves of them
      const cut = document.createRange(); cut.setStart(n, o); cut.setEndAfter(own); const rest = cut.extractContents(); own.after(rest); after(own);
      const nx = own.nextSibling; if (nx && !nx.textContent) nx.remove(); if (!own.textContent) { before(own); own.remove(); }
      r = s.getRangeAt(0); n = r.startContainer; o = r.startOffset;
    }
    let l = null, z = null;
    if (n.nodeType === 3) { l = o === 0 ? n.previousSibling : o === n.length ? null : n; z = o === n.length ? n.nextSibling : o === 0 ? null : n; if (o === n.length) l = n; } else { l = n.childNodes[o - 1]; z = n.childNodes[o]; }
    while (l && l.nodeType === 3 && !l.length) l = l.previousSibling; while (z && z.nodeType === 3 && !z.length) z = z.nextSibling;
    if (isM(l, 'INS') && mine(l)) { l.append(t); l.normalize(); return caret(l.lastChild, l.lastChild.length); }
    if (isM(z, 'INS') && mine(z)) { z.prepend(t); z.normalize(); return caret(z.firstChild, t.length); }
    // beside words I just took out: together they are one change; in a paragraph I just made: part of that
    const beside = [l, z].find((m) => isM(m, 'DEL') && mine(m)), b = leaf(n);
    let sid = a.sid;
    if (beside && !B().querySelector(`ins.sg[data-sid="${CSS.escape(beside.dataset.sid)}"]`)) sid = beside.dataset.sid;
    else if (b && b.dataset.sp && !b.textContent && parse(b.dataset.sp).by === me()) sid = parse(b.dataset.sp).sid;
    const m = mark('ins', { sid, at: a.at }); m.textContent = t;
    const bl = leaf(r.startContainer); if (bl && !bl.textContent && bl.lastChild && bl.lastChild.nodeName === 'BR') { bl.lastChild.remove(); bl.appendChild(m); } else if (r.startContainer === B()) { const p = document.createElement('p'); p.appendChild(m); r.insertNode(p); } else r.insertNode(m);
    caret(m.firstChild, t.length);
  };
  const split = (a) => {
    const s = getSelection(), r = s.getRangeAt(0), b = leaf(r.startContainer); if (!b) return;
    const own = up(r.startContainer, 'ins.sg');
    let near = own; if (!near && r.startContainer.nodeType === 1) near = r.startContainer.childNodes[r.startOffset - 1];
    const sid = isM(near, 'INS') && mine(near) ? near.dataset.sid : b.dataset.sp && !b.textContent && parse(b.dataset.sp).by === me() ? parse(b.dataset.sp).sid : a.sid;
    const rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(b, b.childNodes.length);
    const tail = rest.extractContents(), end = !tail.textContent;
    const nb = end && /^H[1-6]$/.test(b.nodeName) ? document.createElement('p') : b.cloneNode(false);
    for (const x of [...nb.attributes]) if (x.name === 'id' || /^data-/.test(x.name)) nb.removeAttribute(x.name);
    nb.appendChild(tail); nb.dataset.sp = sign({ sid, at: a.at }); b.after(nb); bare(b); bare(nb);
    const w = document.createTreeWalker(nb, NodeFilter.SHOW_TEXT).nextNode(); if (w) caret(w, 0); else caret(nb, 0);
  };
  const inView = () => { const s = getSelection(); if (!s.rangeCount) return; const e = s.getRangeAt(0).startContainer, n = e.nodeType === 1 ? e : e.parentElement; if (n && n !== B() && n.scrollIntoView) { const q = n.getBoundingClientRect(); if (q.bottom > innerHeight - 20 || q.top < 90) n.scrollIntoView({ block: 'nearest' }); } };
  const clear = (a) => {   // what is selected goes first
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return;
    const r = s.getRangeAt(0).cloneRange(); let es = edgesIn(r);
    const last = es[es.length - 1];   // three clicks select up to the start of the next paragraph, which is not meant
    if (last && String(r)) { const k = document.createRange(); k.setStart(last, 0); if (last.contains(r.endContainer) || last === r.endContainer) { k.setEnd(r.endContainer, r.endOffset); if (!String(k) && es.length) es = es.slice(0, -1); } }
    const from = r.cloneRange(); from.collapse(true);
    const d = strike(r, a, es);
    if (d.last && d.last.isConnected) after(d.last); else { s.removeAllRanges(); s.addRange(from); }
  };
  S.put = (t) => {
    if (!getSelection().rangeCount) return;
    X().step(() => {
      const a = act(), pre = up(getSelection().getRangeAt(0).startContainer, 'pre');
      clear(a);
      const ls = pre ? [String(t)] : String(t || '').replace(/\r/g, '').split(/\n+/);
      ls.forEach((x, i) => { if (i) split(a); if (x) place(x, a); });
    }, 'put');
    inView();
  };
  const remove = (dir, gran) => {
    const s = getSelection(); if (!s.rangeCount) return;
    const picked = !s.isCollapsed; let r = null, es = null;
    if (!picked) {
      for (let i = 0; i < 400; i++) {
        s.modify('extend', dir, gran); if (s.isCollapsed) return;
        r = s.getRangeAt(0).cloneRange(); es = edgesIn(r);
        if (es.length > 1) es = dir === 'backward' ? es.slice(-1) : es.slice(0, 1);
        if (parts(r).length || es.length) break;
        const [n, o] = dir === 'backward' ? [r.startContainer, r.startOffset] : [r.endContainer, r.endOffset];
        r = null; caret(n, o);
      }
      if (!r) return;
    }
    X().step(() => {
      const a = act();
      if (picked) { const q = s.getRangeAt(0).cloneRange(); clear(a); if (dir === 'backward' && q.startContainer.isConnected) { q.collapse(true); s.removeAllRanges(); s.addRange(q); } return; }
      const d = strike(r, a, es);
      if (d.first) settleAt(dir === 'backward' ? d.first : d.last, dir !== 'backward');
      else { const [n, o] = dir === 'backward' ? [r.startContainer, r.startOffset] : [r.endContainer, r.endOffset]; caret(n, o); }
    }, 'del');
    inView();
  };

  // ---------- typing ----------
  const quote = (t) => {
    if (CC.UI.prefs.smartPunct === false || !/^["']$/.test(t)) return t;
    const r = getSelection().getRangeAt(0).cloneRange(), b = leaf(r.startContainer); let p = '';
    if (b) { r.setStart(b, 0); p = String(r).slice(-1); }
    const open = !p || /[\s([{“‘—–-]/.test(p);
    return t === '"' ? (open ? '“' : '”') : open ? '‘' : '’';
  };
  const words = (e) => { let t = e.data; if (t == null && e.dataTransfer) t = e.dataTransfer.getData('text/plain'); return t || ''; };
  const aim = (e) => { const t = e.getTargetRanges && e.getTargetRanges()[0]; if (!t) return; const r = document.createRange(); r.setStart(t.startContainer, t.startOffset); r.setEnd(t.endContainer, t.endOffset); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const typed = (e) => {
    const s = getSelection(), k = e.inputType || '';
    if (!mayEdit() || !s.rangeCount || !B().contains(s.anchorNode)) return;
    if (!S.on) {
      // The mode is off and the caret stands in a proposal: new words are ordinary words, so they go beside it.
      if (k !== 'insertText' || !s.isCollapsed) return;
      const m = up(s.anchorNode, 'del.sg') || up(s.anchorNode, 'ins.sg'); if (!m) return;
      const t = document.createRange(); t.selectNodeContents(m); t.setStart(s.anchorNode, s.anchorOffset);
      const h = document.createRange(); h.selectNodeContents(m); h.setEnd(s.anchorNode, s.anchorOffset);
      if (String(t) && String(h) && m.nodeName === 'INS') return;   // in the middle of proposed words: they are being reworded
      stop(e);
      X().step(() => { const n = document.createTextNode(quote(words(e))); if (String(h)) m.after(n); else m.before(n); caret(n, n.length); }, 'put');
      return;
    }
    if (/^(history|format)/.test(k) || /Composition/.test(k)) return;
    if (/^delete/.test(k)) {
      stop(e);
      if (k === 'deleteByDrag' && s.isCollapsed) aim(e);
      return remove(/Forward/.test(k) ? 'forward' : 'backward', /Word/.test(k) ? 'word' : /Line/.test(k) ? 'lineboundary' : 'character');
    }
    if (k === 'insertParagraph') {
      const b = leaf(s.anchorNode); if (!b) return;
      if (b.nodeName === 'PRE') { stop(e); return S.put('\n'); }
      if (b.nodeName === 'LI' && !b.textContent.trim()) return;   // an empty item ends the list
      stop(e); X().step(() => { const a = act(); clear(a); split(a); }); return inView();
    }
    if (k === 'insertLineBreak') {
      stop(e);
      return X().step(() => { const a = act(); clear(a); place(ZW, a); const n = getSelection().anchorNode, br = document.createElement('br'); const o = getSelection().anchorOffset; const tail = n.splitText(o); n.data = n.data.replace(ZW, ''); tail.before(br); const b = leaf(br); if (!tail.length && !(b && String((() => { const q = document.createRange(); q.setStartAfter(br); q.setEnd(b, b.childNodes.length); return q; })()))) br.after(document.createElement('br')); caret(br.parentNode, [...br.parentNode.childNodes].indexOf(br) + 1); });
    }
    if (k === 'insertText') {
      const own = up(s.anchorNode, 'ins.sg');
      if (s.isCollapsed && mine(own) && !up(s.anchorNode, 'del.sg')) return;   // going on in my own words: the browser types, and undoes, as always
      stop(e); return S.put(quote(words(e)));
    }
    if (/^insert(FromPaste|FromPasteAsQuotation|FromDrop|FromYank|ReplacementText|Transpose)$/.test(k)) {
      const t = words(e); if (k === 'insertTranspose') return stop(e);
      if (!t && e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) return;
      stop(e); if (k === 'insertFromDrop' || k === 'insertReplacementText') aim(e);
      if (t) S.put(t);
    }
  };
  // letters put together from several keys (accents, Chinese, Japanese, Korean) cannot be held back: they get a mark to be typed in
  const composing = () => {
    const s = getSelection(); if (!S.on || !s.rangeCount || !B().contains(s.anchorNode)) return;
    if (s.isCollapsed && mine(up(s.anchorNode, 'ins.sg')) && !up(s.anchorNode, 'del.sg')) return;
    X().step(() => { const a = act(); clear(a); place(ZW, a); }, 'put');
  };
  const composed = () => setTimeout(() => { if (S.tidy(true)) X().changed(); }, 0);

  // ---------- keeping the marks in order ----------
  S.tidy = (all) => {
    const b = B(); if (!b) return false; let hit = false;
    const s = getSelection(), here = s.rangeCount ? s.anchorNode : null;
    for (const m of b.querySelectorAll('ins.sg,del.sg')) {
      if (all && m.textContent.includes(ZW)) for (const n of [...m.childNodes]) if (n.nodeType === 3 && n.data.includes(ZW)) { const o = n === here ? s.anchorOffset : -1, k = n.data.slice(0, Math.max(0, o)).split(ZW).length - 1; n.data = n.data.split(ZW).join(''); if (o >= 0) caret(n, Math.max(0, o - k)); hit = true; }
      if (!m.textContent && !m.querySelector('br,img') && !m.contains(here)) { const p = m.closest(LEAF); m.remove(); hold(p); hit = true; }
    }
    const seen = new Set();   // Enter outside the mode copies a paragraph's marks to the new one
    for (const k of ['sp', 'sj']) for (const p of b.querySelectorAll(`[data-${k}]`)) { const v = k + p.dataset[k]; if (seen.has(v)) { delete p.dataset[k]; hit = true; } seen.add(v); }
    return hit;
  };

  // ---------- accepting and refusing ----------
  S.all = () => {
    const out = new Map(), b = B(); if (!b) return [];
    const get = (sid, by, t, n) => { if (!out.has(sid)) out.set(sid, { id: sid, by, at: t, ins: '', del: '', sp: 0, sj: 0, node: n }); return out.get(sid); };
    for (const n of b.querySelectorAll('ins.sg,del.sg,[data-sp],[data-sj]')) {
      if (n.classList.contains('sg')) { const g = get(n.dataset.sid || '', n.dataset.by || '', +n.dataset.at || 0, n), k = n.nodeName === 'INS' ? 'ins' : 'del'; g[k] += (g[k] ? ' ' : '') + n.textContent.split(ZW).join(''); continue; }
      for (const k of ['sp', 'sj']) if (n.dataset[k]) { const p = parse(n.dataset[k]); get(p.sid, p.by, p.at, n)[k]++; }
    }
    return [...out.values()];
  };
  const open = (m) => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); };
  const drop = (m) => { const p = m.closest(LEAF); m.remove(); if (p) { p.normalize(); hold(p); } };
  const decide = (ids, yes) => {
    const b = B(), has = (n) => ids.has(n.dataset.sid || '');
    for (const m of [...b.querySelectorAll('del.sg')].filter(has)) if (m.isConnected) (yes ? drop : open)(m);
    for (const m of [...b.querySelectorAll('ins.sg')].filter(has)) if (m.isConnected) (yes ? open : drop)(m);
    for (const p of [...b.querySelectorAll('[data-sp],[data-sj]')].reverse()) {
      let merge = false;
      if (p.dataset.sp && ids.has(parse(p.dataset.sp).sid)) { delete p.dataset.sp; merge = !yes; }
      if (p.dataset.sj && ids.has(parse(p.dataset.sj).sid)) { delete p.dataset.sj; merge = merge || yes; }
      const q = merge && above(p); if (q) join(q, p);
    }
  };
  S.settle = (ids, yes) => {
    if (!mayEdit()) return;
    if (note() && (yes || ![].concat(ids).every(own))) return CC.toast('You can take back only your own suggestions.');
    X().step(() => decide(new Set([].concat(ids)), yes)); S.refresh();
  };
  const every = (yes) => { const l = S.all(); if (l.length) { S.settle(l.map((g) => g.id), yes); CC.toast(yes ? 'All suggestions accepted. Undo brings them back.' : 'All suggestions refused. Undo brings them back.'); } };

  // ---------- what other parts of Write ask ----------
  S.any = () => !!(B() && B().querySelector('ins.sg,del.sg,[data-sp],[data-sj]'));
  S.gone = (r) => { const b = B(); if (!b || !b.querySelector('del.sg')) return false; if (up(r.startContainer, 'del.sg') || up(r.endContainer, 'del.sg')) return true; const c = r.commonAncestorContainer; return c.nodeType === 1 && [...c.querySelectorAll('del.sg')].some((d) => r.intersectsNode(d)); };
  // the text without the words that are to go
  S.text = () => { const b = B(); if (!b.querySelector('del.sg')) return (b.innerText || '').split(ZW).join(''); b.classList.add('sg-hide'); try { return (b.innerText || '').split(ZW).join(''); } finally { b.classList.remove('sg-hide'); } };
  S.strip = (box) => { box.querySelectorAll('del.sg').forEach((d) => d.remove()); return box; };
  S.sign = (html) => { if (!/class="sg |data-s[pj]="/.test(html || '')) return ''; const d = new DOMParser().parseFromString(html, 'text/html'); return JSON.stringify([...d.querySelectorAll('ins.sg,del.sg,[data-sp],[data-sj]')].map((n) => (n.classList.contains('sg') ? [n.nodeName, n.dataset.by, n.dataset.at, n.textContent, (n.closest(LEAF) || n).textContent] : [n.dataset.sp ? 1 : 0, n.dataset.sj ? 1 : 0, n.textContent]))); };
  // Word files
  let num = 0, seenAt = null;
  const info = (by, t) => `w:id="${90000 + (num = (num + 1) % 900000)}" w:author="${CC.esc(by || '?')}" w:date="${new Date(t || Date.now()).toISOString().slice(0, 19)}Z"`;
  S.docxWrap = (m, xml) => {
    const del = m.nodeName === 'DEL', tag = del ? 'w:del' : 'w:ins';
    const x = del ? xml.replace(/<w:t([ >])/g, '<w:delText$1').replace(/<\/w:t>/g, '</w:delText>') : xml;
    return x.replace(del ? /(?:<w:r>[\s\S]*?<\/w:r>)+/g : /(?:<w:del [^>]*>[\s\S]*?<\/w:del>|<w:r>[\s\S]*?<\/w:r>)+/g, (r) => `<${tag} ${info(m.dataset.by, +m.dataset.at)}>${r}</${tag}>`);
  };
  // Word keeps "this paragraph was split off / is to be joined" on the end of the paragraph before
  S.docxPara = (b) => {
    if (!b || !b.closest) return '';
    let top = b; while (top.parentElement && top !== B()) top = top.parentElement;
    if (!seenAt || seenAt.top !== top) { seenAt = { top, l: top.querySelector('[data-sp],[data-sj]') ? leafs(top) : null }; queueMicrotask(() => (seenAt = null)); }
    const l = seenAt.l; if (!l) return ''; const n = l[l.indexOf(b) + 1]; if (!n || l.indexOf(b) < 0) return '';
    const one = (k, tag) => { if (!n.dataset[k]) return ''; const p = parse(n.dataset[k]); return `<w:${tag} ${info(p.by, p.at)}/>`; };
    const x = one('sp', 'ins') + one('sj', 'del'); return x ? `<w:rPr>${x}</w:rPr>` : '';
  };
  S.fromWord = (tag, by, t, sid, inner) => `<${tag} class="sg ${tint(by)}" data-sid="${sid}" data-by="${CC.esc(by)}" data-at="${t}">${inner}</${tag}>`;
  S.signOf = (by, t, sid) => CC.esc([sid, t, ++count + CC.uid(''), by].join('|'));

  // ---------- the list beside the page, the switch, the little menu ----------
  const when = (t) => (t > 0 ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const short = (s) => (s.length > 160 ? s.slice(0, 159).trimEnd() + '…' : s);
  const go = (g) => { at = g.id; if (g.node && g.node.isConnected) g.node.scrollIntoView({ block: 'center', behavior: 'smooth' }); draw(true); };
  const draw = (force) => {
    if (!node) return;
    const l = S.all(), key = JSON.stringify([l.map((g) => [g.id, g.by, g.at, g.ins, g.del, g.sp, g.sj]), S.on, mayEdit(), note(), at]);
    if (!force && key === was) return; was = key;
    const b = (label, fn, cls) => el('button', { class: 'btn small' + (cls || ''), onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.stopPropagation(); fn(); } }, label);
    const line = (label, t) => el('p', { class: 'sg-line' }, el('small', {}, label), ' ', el('span', { class: 'no-t' }, short(t)));
    node.replaceChildren(
      mayEdit() && !note() ? el('div', { class: 'btnrow' }, b(S.on ? 'Stop suggesting' : 'Suggest changes', () => S.toggle(), S.on ? ' on' : ''), l.length ? b('Accept all', () => every(true)) : null, l.length ? b('Refuse all', () => every(false)) : null) : '',
      l.length ? '' : el('p', { class: 'hint' }, 'No suggestions. Turn on “Suggest changes” and what you type or delete is only proposed, in colour, until someone accepts it.'),
      ...l.map((g) => el('div', { class: 'cm-row sg-row ' + tint(g.by) + (g.id === at ? ' on' : ''), 'data-sid': g.id, onclick: () => go(g) },
        el('div', { class: 'cm-by' }, el('b', { class: 'no-t' }, g.by), el('small', { class: 'no-t' }, when(g.at))),
        g.del.trim() ? line('Remove', g.del) : null, g.ins.trim() ? line(g.del.trim() ? 'Write instead' : 'Add', g.ins) : null,
        g.sp ? el('p', { class: 'sg-line' }, el('small', {}, 'Start a new paragraph')) : null, g.sj ? el('p', { class: 'sg-line' }, el('small', {}, 'Join with the paragraph above')) : null,
        !g.del.trim() && !g.ins.trim() && !g.sp && !g.sj ? el('p', { class: 'sg-line' }, el('small', {}, 'Spaces or a line break')) : null,
        note() ? (g.by === me() ? el('div', { class: 'btnrow' }, b('Take back', () => S.settle(g.id, false))) : null) : mayEdit() ? el('div', { class: 'btnrow' }, b('Accept', () => S.settle(g.id, true)), b('Refuse', () => S.settle(g.id, false))) : null)));
  };
  S.refresh = () => { clearTimeout(soon); soon = 0; draw(); };
  S.later = () => { clearTimeout(soon); soon = setTimeout(S.refresh, 150); };
  S.show = () => X().side(KEY);
  S.toggle = (v) => {
    if (!X().doc) return; if (!mayEdit()) return CC.toast('You can only look at this document.');
    if (note()) return CC.toast('You can comment and suggest changes here. Other changes are put back.');
    const id = X().doc.id, to = v === undefined ? !S.on : !!v;
    CC.UI.prefs.suggestIn = list().filter((x) => x !== id).concat(to ? [id] : []).slice(-50); CC.store.set('prefs', CC.UI.prefs);
    CC.toast(to ? 'Suggesting: your changes are shown in colour until someone accepts them.' : 'Suggesting is off. Your changes are made at once.');
    X().ribbon(); draw(true); B().focus({ preventScroll: true });
  };
  S.init = () => {
    if (node) return;
    node = el('div', { class: 'cm-panel sg-panel' });
    CC.W.sides.push({ key: KEY, label: () => 'Suggestions', node, draw: () => draw(true) });
    B().addEventListener('beforeinput', typed, true);
    B().addEventListener('compositionstart', composing, true);
    B().addEventListener('compositionend', composed);
    B().addEventListener('click', (e) => {
      const m = e.target.closest && e.target.closest('ins.sg,del.sg');
      if (!m || S.on || !mayEdit() || String(getSelection()) || X().focusOn) return;
      const id = m.dataset.sid;
      CC.UI.popMenu(e, [['Accept', () => S.settle(id, true)], ['Refuse', () => S.settle(id, false)], ['Show in the list', () => { at = id; S.show(); draw(true); const r = node.querySelector('.sg-row.on'); if (r) r.scrollIntoView({ block: 'nearest' }); }]]);
    });
  };
  S.stop = () => { clearTimeout(soon); soon = 0; };
  return S;
})();
