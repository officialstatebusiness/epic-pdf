'use strict';
// Tools: document-wide search (with OCR text), local OCR through the system, compare, night &
// sepia viewing, read aloud, a local summary and "ask this PDF", batch processing, word-processor /
// spreadsheet conversion, table and image extraction, print layouts (n-up, booklet), the
// accessibility checker, picture compression, alignment extras and the visual undo history.

CC.Tools = (() => {
  const T = {};
  const el = CC.el, R = CC.R;
  const H = () => CC.UI.h;
  const E = () => CC.E;

  // ---------- page text (editable text, PDF text and OCR text) ----------
  T.pageLines = (p) => {
    const out = [];
    for (const n of p.items) {
      if (n.kind !== 'text' || n.hidden || n.stamp === 'hf' || n.stamp === 'wm') continue;
      const L = R.layout(n);
      for (const ln of L.lines) if (ln.s.trim()) out.push({ text: ln.s.trimEnd(), x: n.x + ln.x, y: n.y + ln.y - n.size * 0.85, w: ln.w, h: n.size * 1.15, size: n.size, node: n, ln, L, src: 'text' });
    }
    const covered = (l) => out.some((o) => Math.abs(o.x - l.x) < 4 && Math.abs(o.y - l.y) < l.h);
    for (const l of p.pdfText || []) if (!covered(l)) out.push(Object.assign({ src: 'pdf' }, l));
    for (const l of p.ocr || []) if (!covered(l)) out.push(Object.assign({ src: 'ocr' }, l));
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
  };
  T.pageText = (p) => {
    const lines = T.pageLines(p);
    let out = '', lastY = null, lastH = 0;
    for (const l of lines) { if (lastY != null) out += l.y - lastY > lastH * 1.6 ? '\n\n' : Math.abs(l.y - lastY) < lastH * 0.5 ? '  ' : '\n'; out += l.text; lastY = l.y; lastH = l.h; }
    return out;
  };
  T.docText = (pages = E().doc.pages) => pages.map((p) => T.pageText(p)).join('\n\n');

  // ---------- search ----------
  let hits = [], cur = -1, query = '', opts = { mc: false, whole: false };
  const searchRe = (q) => new RegExp((opts.whole ? '\\b' : '') + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (opts.whole ? '\\b' : ''), opts.mc ? 'g' : 'gi');
  // plain text → safe HTML with each match of re wrapped in <mark>. (Marking the already-escaped text broke on & < > "
  // and ': a search for "amp" marked the inside of "&amp;", and a search for "<" found nothing to mark.)
  T.markUp = (text, re) => {
    let html = '', last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      if (!m[0].length) { re.lastIndex++; continue; }
      html += CC.esc(text.slice(last, m.index)) + '<mark>' + CC.esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
      if (!re.global) break;
    }
    return html + CC.esc(text.slice(last));
  };
  T.search = (q, quiet = false) => {
    query = q; hits = [];
    if (!q) { E().hits = null; E().req(); return; }
    const re = searchRe(q);
    lines: for (const p of E().doc.pages) for (const l of T.pageLines(p)) {
      let m; re.lastIndex = 0;
      while ((m = re.exec(l.text))) {
        let x, w;
        if (l.src === 'text') { const x0 = R.caretX(l.node, l.L, l.ln, l.ln.start + m.index), x1 = R.caretX(l.node, l.L, l.ln, l.ln.start + m.index + m[0].length); x = l.node.x + x0; w = x1 - x0; }
        else { const k = l.w / Math.max(1, l.text.length); x = l.x + m.index * k; w = m[0].length * k; }
        hits.push({ page: p.id, x: x - 1, y: l.y, w: w + 2, h: l.h, text: l.text, at: m.index, src: l.src, node: l.node });
        if (hits.length > 2000) break lines;   // (was a plain break: it only left this line and kept adding one per line)
      }
    }
    cur = hits.length ? Math.min(Math.max(0, quiet ? cur : 0), hits.length - 1) : -1;
    show(quiet);
  };
  const show = (quiet) => {
    hits.forEach((h, i) => (h.on = i === cur));
    E().hits = hits;
    if (cur >= 0 && !quiet) {
      const h = hits[cur], ed = E();
      if (ed.page !== h.page) ed.scrollToPage(h.page); else ed.req();
    } else E().req();
    if (CC.UI.curPanel() === 'search') renderResults();
  };
  T.next = (d = 1) => { if (!hits.length) return; cur = (cur + d + hits.length) % hits.length; show(); };
  let resultsBox = null;
  const renderResults = () => {
    if (!resultsBox) return;
    resultsBox.innerHTML = '';
    const pages = E().doc.pages;
    resultsBox.append(el('p', { class: 'hint' }, query ? `${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length ? ` · ${cur + 1} of ${hits.length}` : ''}` : 'Searches every page: text boxes, PDF text and recognised (OCR) text.'));
    hits.slice(0, 300).forEach((h, i) => {
      const pi = pages.findIndex((p) => p.id === h.page) + 1;
      const s = Math.max(0, h.at - 30), snip = h.text.slice(s, h.at + query.length + 40);
      resultsBox.append(el('button', { class: 'hit' + (i === cur ? ' on' : ''), onclick: () => { cur = i; show(); } },
        el('small', {}, `Page ${pi}${h.src === 'ocr' ? ' · OCR' : h.src === 'pdf' ? ' · PDF text' : ''}`),
        el('span', { html: T.markUp(snip, searchRe(query)) })));
    });
  };
  T.searchPanel = () => {
    const input = el('input', { class: 'wide-in', placeholder: 'Search the whole document…', value: query });
    input.oninput = CC.debounce(() => T.search(input.value), 200);
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); T.next(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { input.value = ''; T.search(''); } };
    resultsBox = el('div', { class: 'hits' });
    const box = el('div', {}, el('h3', {}, 'Search'), input,
      el('div', { class: 'btnrow' }, H().btn('↑ Prev', () => T.next(-1), 'small'), H().btn('↓ Next', () => T.next(1), 'small'),
        H().check('Match case', opts.mc, (v) => { opts.mc = v; T.search(input.value); }), H().check('Whole words', opts.whole, (v) => { opts.whole = v; T.search(input.value); })),
      el('div', { class: 'btnrow wrap' }, H().btn('Replace in text boxes…', () => CC.UI.findReplace(), 'small'), H().btn('🔤 Recognise text (OCR)…', () => T.ocrDialog(), 'small')),
      resultsBox);
    renderResults();
    setTimeout(() => input.focus(), 50);
    return box;
  };

  // ---------- OCR (the computer's own text recognition) ----------
  T.ocrPage = async (p, doc = E().doc) => {
    const s = Math.min(3, 2600 / Math.max(p.w, p.h));
    const cv = R.pageCanvas(p, doc, s);
    const b64 = cv.toDataURL('image/jpeg', 0.92).split(',')[1];
    const res = await CC.Host.call('ocr', { b64 });
    return (res || []).map((l) => ({ text: l.text, x: l.x * p.w, y: l.y * p.h, w: l.w * p.w, h: l.h * p.h, size: l.h * p.h * 0.8, conf: l.conf }));
  };
  T.ocrDialog = async () => {
    if (!CC.Host.kind) return CC.toast('Text recognition uses the computer\'s own OCR, so it works in the desktop app (Mac, Windows or Linux).');
    let which = 'all', mode = 'search';
    const body = el('div', {}, H().row('Pages', H().seg([['all', 'All pages'], ['sel', 'Selected'], ['cur', 'This page']], which, (v) => (which = v))),
      H().row('Make it', H().seg([['search', 'Searchable'], ['edit', 'Editable text']], mode, (v) => (mode = v))),
      el('p', { class: 'hint' }, 'Searchable keeps the page as it looks and lets Search, "Ask", tables and summaries read it. Editable lays real text boxes over the words. Everything runs on this computer.'));
    if (await H().modal('Recognise text (OCR)', body, [['Cancel', null], ['Start', 'ok', 'accent']]) !== 'ok') return;
    const doc = E().doc, pages = which === 'all' ? doc.pages : which === 'sel' ? CC.Docs.selected() : [E().activePage()];
    await R.preload(doc);
    let words = 0;
    try {
      for (let i = 0; i < pages.length; i++) {
        CC.UI.busy(`Reading page ${i + 1} of ${pages.length}…`);
        const p = pages[i], lines = await T.ocrPage(p, doc);
        p.ocr = lines; words += lines.reduce((s, l) => s + l.text.split(/\s+/).length, 0);
        if (mode === 'edit') for (const l of lines) {
          const t = CC.make.text({ x: l.x, y: l.y, w: l.w + 6, text: l.text, size: Math.max(6, l.h * 0.78), wrap: false, color: '#17181d', name: 'OCR ' + l.text.slice(0, 16), ocr: true, opacity: 1 });
          p.items.push(CC.make.shape({ name: 'OCR cover', shape: 'rect', x: l.x - 1, y: l.y - 1, w: l.w + 2, h: l.h + 2, fill: '#ffffff', group: t.group = CC.uid('g') }), t);
        }
      }
    } catch (e) { CC.toast('OCR stopped: ' + e.message, 6000); } finally { CC.UI.busy(null); }
    E().commit();
    CC.toast(`Recognised about ${words} words on ${pages.length} page${pages.length > 1 ? 's' : ''} ✓`);
  };

  // ---------- compare ----------
  const wordsOf = (t) => t.split(/\s+/).filter(Boolean);
  const diffWords = (a, b) => {
    const A = wordsOf(a).slice(0, 3000), B = wordsOf(b).slice(0, 3000), n = A.length, m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { out.push(['=', A[i]]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', A[i++]]); else out.push(['+', B[j++]]); }
    while (i < n) out.push(['-', A[i++]]); while (j < m) out.push(['+', B[j++]]);
    return out;
  };
  T.compare = async () => {
    const f = await CC.pickFiles('.pdf,.epic,.kristal,image/*');
    if (!f[0]) return;
    const other = CC.newDoc(); other.fonts = {};
    CC.UI.busy('Opening the other file…');
    try { other.pages = await CC.Docs.pagesFromFile(f[0], other); await R.preload(other); } catch (e) { CC.UI.busy(null); return CC.toast(e.message, 5000); }
    CC.UI.busy(null);
    const mine = E().doc;
    await R.preload(mine);
    let i = 0, mode = 'side';
    const total = Math.max(mine.pages.length, other.pages.length);
    const view = el('div', { class: 'cmp-view' }), textBox = el('div', { class: 'cmp-text' }), label = el('span', { class: 'cmp-label' });
    const render = () => {
      view.innerHTML = '';
      const a = mine.pages[i], b = other.pages[i];
      label.textContent = `Page ${i + 1} of ${total}`;
      const W = mode === 'side' ? 380 : 620;
      const draw = (doc, p) => { if (!p) { const c = el('canvas', { width: W, height: W * 1.3 }); const x = c.getContext('2d'); x.fillStyle = '#eee'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#888'; x.font = '16px sans-serif'; x.fillText('No page here', 20, 40); return c; } return R.pageCanvas(p, doc, W / p.w); };
      const ca = draw(mine, a), cb = draw(other, b);
      // pixel differences, marked in red
      const diff = document.createElement('canvas'); diff.width = ca.width; diff.height = ca.height;
      let changed = 0;
      if (a && b) {
        const dx = diff.getContext('2d', { willReadFrequently: true });
        dx.drawImage(cb, 0, 0, ca.width, ca.height); const db = dx.getImageData(0, 0, ca.width, ca.height).data;
        dx.clearRect(0, 0, ca.width, ca.height); dx.drawImage(ca, 0, 0); const da = dx.getImageData(0, 0, ca.width, ca.height);
        const out = dx.createImageData(ca.width, ca.height);
        for (let k = 0; k < da.data.length; k += 4) {
          const d = Math.abs(da.data[k] - db[k]) + Math.abs(da.data[k + 1] - db[k + 1]) + Math.abs(da.data[k + 2] - db[k + 2]);
          if (d > 60) { out.data[k] = 255; out.data[k + 1] = 30; out.data[k + 2] = 60; out.data[k + 3] = 150; changed++; }
        }
        dx.putImageData(out, 0, 0);
        // thicken the marks so small changes are easy to spot
        const thick = document.createElement('canvas'); thick.width = diff.width; thick.height = diff.height; const tx = thick.getContext('2d');
        for (const [ox, oy] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) tx.drawImage(diff, ox, oy);
        diff.getContext('2d').drawImage(thick, 0, 0);
      }
      const wrap = (c, title) => el('figure', {}, el('figcaption', {}, title), c);
      if (mode === 'side') { const ov = el('canvas', { width: ca.width, height: ca.height }); const ox = ov.getContext('2d'); ox.drawImage(ca, 0, 0); ox.drawImage(diff, 0, 0); view.append(wrap(ov, 'This document (changes in red)'), wrap(cb, f[0].name)); }
      else { const ov = el('canvas', { width: ca.width, height: ca.height }); const ox = ov.getContext('2d'); ox.globalAlpha = 1; ox.drawImage(ca, 0, 0); ox.globalAlpha = 0.5; ox.drawImage(cb, 0, 0, ca.width, ca.height); ox.globalAlpha = 1; ox.drawImage(diff, 0, 0); view.append(wrap(ov, 'Both pages on top of each other')); }
      const ta = a ? T.pageText(a) : '', tb = b ? T.pageText(b) : '';
      const d = diffWords(ta, tb), adds = d.filter((x) => x[0] === '+').length, dels = d.filter((x) => x[0] === '-').length;
      textBox.innerHTML = '';
      textBox.append(el('p', { class: 'hint' }, `${changed ? Math.round((changed / (ca.width * ca.height)) * 1000) / 10 + '% of the page looks different' : a && b ? 'Pages look the same' : 'Only one file has this page'} · ${adds} word${adds === 1 ? '' : 's'} added, ${dels} removed`),
        el('div', { class: 'cmp-words', html: d.map(([k, w]) => (k === '=' ? CC.esc(w) : k === '+' ? `<ins>${CC.esc(w)}</ins>` : `<del>${CC.esc(w)}</del>`)).join(' ') }));
    };
    const bar = el('div', { class: 'btnrow' }, H().btn('‹', () => { i = Math.max(0, i - 1); render(); }, 'small'), label, H().btn('›', () => { i = Math.min(total - 1, i + 1); render(); }, 'small'),
      H().seg([['side', 'Side by side'], ['overlay', 'Overlay']], mode, (v) => { mode = v; render(); }));
    render();
    H().modal('Compare with ' + f[0].name, el('div', { class: 'cmp' }, bar, view, textBox), [['Close', null]]);
  };

  // ---------- view modes ----------
  T.setView = (v) => {
    CC.UI.prefs.view = v; CC.store.set('prefs', CC.UI.prefs);
    document.documentElement.classList.toggle('view-night', v === 'night');
    document.documentElement.classList.toggle('view-sepia', v === 'sepia');
  };

  // ---------- read aloud (design pages) ----------
  T.readAloud = () => {
    if (!window.speechSynthesis) return CC.toast('Read aloud is not available here.');
    speechSynthesis.cancel();
    const sel = E().selNodes().filter((n) => n.kind === 'text');
    const text = sel.length ? sel.map((n) => n.text).join('. ') : T.pageText(E().activePage());
    if (!text.trim()) return CC.toast('No words on this page yet (try OCR for scanned pages).');
    const u = new SpeechSynthesisUtterance(text.slice(0, 32000));
    speechSynthesis.speak(u);
    CC.toast('Reading aloud… (Stop in the command palette or press Esc)', 3000);
  };
  T.stopReading = () => window.speechSynthesis && speechSynthesis.cancel();

  // ---------- local summary & "ask this PDF" ----------
  const STOP = new Set('the a an and or but of to in on at for with by from as is are was were be been being it its this that these those i you he she we they me him her us them my your his our their not no so if then than too very can will just do does did have has had into out up down over under about more most some any all each other such only own same also there here what which who whom when where why how would could should may might must shall our'.split(' '));
  const sentencesOf = (pages) => {
    const out = [];
    pages.forEach((p, pi) => {
      const t = T.pageText(p).replace(/\s+/g, ' ');
      (t.match(/[^.!?]+[.!?]+["”’)]?|[^.!?]+$/g) || []).forEach((s) => { s = s.trim(); if (s.split(' ').length >= 4) out.push({ s, page: pi }); });
    });
    return out;
  };
  const tokens = (s) => (s.toLowerCase().match(/[a-zà-ÿ0-9'’-]{2,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, ''));
  T.summary = async () => {
    const pages = E().doc.pages, sents = sentencesOf(pages);
    if (sents.length < 3) return CC.toast('Not enough text to summarise. For scanned pages, run OCR first.');
    const freq = new Map();
    sents.forEach((x) => tokens(x.s).forEach((w) => freq.set(w, (freq.get(w) || 0) + 1)));
    const max = Math.max(...freq.values());
    sents.forEach((x, i) => { const tk = tokens(x.s); x.score = tk.reduce((a, w) => a + freq.get(w) / max, 0) / Math.sqrt(tk.length + 1) + (i < 3 ? 0.4 : 0) + (/\d/.test(x.s) ? 0.1 : 0); x.i = i; });
    let count = CC.clamp(Math.round(sents.length * 0.12), 3, 12);
    const top = () => sents.slice().sort((a, b) => b.score - a.score).slice(0, count).sort((a, b) => a.i - b.i);
    const keywords = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w);
    const out = el('div', { class: 'summary' });
    const draw = () => { out.innerHTML = ''; out.append(el('p', { class: 'hint' }, 'Key words: ' + keywords.join(', ')), el('ul', {}, top().map((x) => el('li', {}, x.s, ' ', el('button', { class: 'linky', onclick: () => E().scrollToPage(pages[x.page].id) }, `p${x.page + 1}`))))); };
    draw();
    const r = await H().modal('Summary', el('div', {}, el('p', { class: 'hint' }, 'Made on this computer by picking the sentences that carry the most of the document\'s key words. Nothing is sent anywhere.'),
      H().row('Length', H().slider(count, 2, 25, 1, (v) => { count = v; draw(); }, (v) => v + ' lines')), out), [['Close', null], ['Copy', 'copy'], ['Open in Write', 'write', 'accent']]);
    const text = top().map((x) => '• ' + x.s).join('\n');
    if (r === 'copy') { try { await navigator.clipboard.writeText(text); CC.toast('Copied ✓'); } catch (e) { CC.toast('Copy is blocked here — select the text instead.'); } }
    if (r === 'write') CC.W.load({ title: 'Summary of ' + E().doc.title, html: `<h1>Summary of ${CC.esc(E().doc.title)}</h1><ul>${top().map((x) => `<li>${CC.esc(x.s)} <i>(p${x.page + 1})</i></li>`).join('')}</ul>` });
  };
  T.ask = async () => {
    const pages = E().doc.pages, sents = sentencesOf(pages);
    if (!sents.length) return CC.toast('No text to search. For scanned pages, run OCR first.');
    // passages: a sentence with its neighbours
    const passages = sents.map((x, i) => ({ text: [sents[i - 1], x, sents[i + 1]].filter((y) => y && y.page === x.page).map((y) => y.s).join(' '), core: x.s, page: x.page }));
    const docs = passages.map((p) => tokens(p.text)), N = docs.length, avg = docs.reduce((s, d) => s + d.length, 0) / N;
    const df = new Map(); docs.forEach((d) => new Set(d).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
    const input = el('input', { class: 'wide-in', placeholder: 'Ask a question about this document…' });
    const out = el('div', { class: 'answers' });
    const run = () => {
      const q = tokens(input.value);
      out.innerHTML = '';
      if (!q.length) return;
      const scored = passages.map((p, i) => {
        const d = docs[i], tf = new Map(); d.forEach((w) => tf.set(w, (tf.get(w) || 0) + 1));
        let s = 0; for (const w of q) { const f = tf.get(w) || 0; if (!f) continue; const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5)); s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg)); }
        if (/\b(when|date|year)\b/i.test(input.value) && /\b(1[89]\d\d|20\d\d)\b/.test(p.core)) s += 1;
        if (/\b(how (much|many)|cost|price|total)\b/i.test(input.value) && /\d/.test(p.core)) s += 0.8;
        return { p, s };
      }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 5);
      if (!scored.length) { out.append(el('p', { class: 'hint' }, 'Nothing in the document seems to answer that. Try other words.')); return; }
      const qre = new RegExp('(' + input.value.split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase())).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
      scored.forEach(({ p }, k) => out.append(el('div', { class: 'answer' + (k === 0 ? ' best' : '') },
        el('div', { html: T.markUp(p.core, qre) }),
        el('small', {}, el('button', { class: 'linky', onclick: () => { E().scrollToPage(pages[p.page].id); T.search(p.core.split(' ').slice(0, 4).join(' ')); } }, `Page ${p.page + 1} →`)))));
    };
    input.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') run(); };
    H().modal('Ask this document', el('div', {}, el('p', { class: 'hint' }, 'Finds the passages that best answer your question and shows where they are. Works on this computer — your document never leaves it.'), input, H().btn('Ask', run, 'small accent'), out), [['Close', null]]);
    setTimeout(() => input.focus(), 50);
  };

  // ---------- tables ----------
  T.tablesOn = (p) => {
    const lines = T.pageLines(p);
    // cells: split wide lines on big gaps
    const cells = [];
    for (const l of lines) {
      const parts = l.text.split(/\t|\s{3,}/);
      if (parts.length > 1) { const k = l.w / Math.max(1, l.text.length); let pos = 0; for (const part of parts) { const at = l.text.indexOf(part, pos); if (part.trim()) cells.push({ text: part.trim(), x: l.x + at * k, y: l.y, h: l.h }); pos = at + part.length; } }
      else cells.push({ text: l.text.trim(), x: l.x, y: l.y, h: l.h });
    }
    // rows by height
    const rows = [];
    for (const c of cells.sort((a, b) => a.y - b.y || a.x - b.x)) { const r = rows.find((q) => Math.abs(q.y - c.y) < c.h * 0.55); if (r) r.cells.push(c); else rows.push({ y: c.y, cells: [c] }); }
    rows.forEach((r) => r.cells.sort((a, b) => a.x - b.x));
    // tables: runs of rows with 2+ cells
    const tables = [];
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const xs = [];
        for (const r of run) for (const c of r.cells) { const col = xs.find((x) => Math.abs(x.x - c.x) < 18); if (col) { col.n++; col.x = (col.x * (col.n - 1) + c.x) / col.n; } else xs.push({ x: c.x, n: 1 }); }
        const cols = xs.filter((x) => x.n >= Math.max(2, run.length * 0.3)).sort((a, b) => a.x - b.x);
        if (cols.length >= 2) {
          const grid = run.map((r) => { const row = new Array(cols.length).fill(''); for (const c of r.cells) { let best = 0, bd = Infinity; cols.forEach((col, i) => { const d = Math.abs(col.x - c.x) + (c.x < col.x - 18 ? 1e4 : 0); if (d < bd) { bd = d; best = i; } }); row[best] = row[best] ? row[best] + ' ' + c.text : c.text; } return row; });
          tables.push(grid);
        }
      }
      run = [];
    };
    for (const r of rows) { if (r.cells.length >= 2) run.push(r); else flush(); }
    flush();
    return tables;
  };
  const csvOf = (t) => t.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  T.xlsx = (sheets) => {
    const xe = (s) => CC.esc(s).replace(/&apos;/g, "'");
    const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${xe(s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>' },
    ];
    sheets.forEach((s, i) => {
      const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => { const ref = col(ci) + (ri + 1), v = String(c ?? '').trim(), numv = v.replace(/[$€£,\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(numv) && numv.length < 16 ? `<c r="${ref}"><v>${numv}</v></c>` : v ? `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>` : ''; }).join('')}</row>`).join('');
      files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>` });
    });
    return CC.zip(files);
  };
  T.tables = async () => {
    const doc = E().doc, found = [];
    doc.pages.forEach((p, i) => T.tablesOn(p).forEach((t, k) => found.push({ t, page: i, name: `Page ${i + 1} table ${k + 1}` })));
    if (!found.length) return CC.toast('No tables found. Scanned pages need OCR first; tables need at least two columns and two rows.', 6000);
    const body = el('div', {}, el('p', { class: 'hint' }, `Found ${found.length} table${found.length > 1 ? 's' : ''}. Check them below — columns are guessed from where the words line up.`),
      found.map((f) => el('div', { class: 'tblprev' }, el('b', {}, f.name), el('table', {}, f.t.slice(0, 12).map((r) => el('tr', {}, r.map((c) => el('td', {}, c))))),
        el('div', { class: 'btnrow' }, CC.Sheet && CC.Sheet.fromTable ? H().btn('Open as a spreadsheet', () => { CC.shutModal(); CC.Sheet.fromTable(f.t, f.name); }, 'small', 'Opens this table in the spreadsheet section, ready for sums and charts') : null, H().btn('CSV', () => CC.saveOut(`${CC.safeName(doc.title)} ${f.name}.csv`, csvOf(f.t), 'text/csv'), 'small'), H().btn('Copy', () => navigator.clipboard.writeText(f.t.map((r) => r.join('\t')).join('\n')).then(() => CC.toast('Copied — paste into any spreadsheet.')).catch(() => CC.toast('Copy is blocked here.')), 'small')))));
    const r = await H().modal('Tables', body, [['Close', null], ['Open in Write', 'write'], ['Save all as XLSX', 'xlsx', 'accent']]);
    if (r === 'xlsx') await CC.saveOut(CC.safeName(doc.title) + ' tables.xlsx', T.xlsx(found.map((f) => ({ name: f.name, rows: f.t }))), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (r === 'write') CC.W.load({ title: doc.title + ' tables', html: found.map((f) => `<h2>${CC.esc(f.name)}</h2><table class="wt"><tbody>${f.t.map((row, i) => `<tr>${row.map((c) => (i ? `<td>${CC.esc(c)}</td>` : `<th>${CC.esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`).join('') });
  };

  // ---------- convert to word-processor / spreadsheet files ----------
  T.toHtml = (pages) => {
    const doc = E().doc;
    const sizes = pages.flatMap((p) => T.pageLines(p).map((l) => l.size || 12)).sort((a, b) => a - b);
    const body = sizes[Math.floor(sizes.length / 2)] || 12;
    let html = '';
    pages.forEach((p, pi) => {
      const tables = T.tablesOn(p), tableTexts = new Set(tables.flat(2));
      for (const n of p.items) if (n.kind === 'image' && !n.hidden && !n.paint && n.asset && !(n.w >= p.w * 0.95 && n.h >= p.h * 0.95)) { const a = doc.assets[n.asset]; if (a && /^data:image\/(png|jpe?g|gif)/.test(a.src)) html += `<p><img src="${a.src}"${a.w > 0 && a.h > 0 ? ` width="${Math.round(a.w)}" height="${Math.round(a.h)}"` : ''} style="max-width:100%;height:auto"></p>`; }   // its own size: the picture is not unpacked yet when the Word file is written
      let para = null;
      const flush = () => { if (para) html += `<${para.tag}>${CC.esc(para.text)}</${para.tag}>`; para = null; };
      let lastY = null;
      for (const l of T.pageLines(p)) {
        if (tableTexts.has(l.text.trim())) continue;
        const tag = l.size > body * 1.7 ? 'h1' : l.size > body * 1.3 ? 'h2' : 'p';
        const joins = para && para.tag === tag && tag === 'p' && lastY != null && l.y - lastY < l.h * 1.6;
        if (joins) para.text += (para.text.endsWith('-') ? '' : ' ') + l.text; else { flush(); para = { tag, text: l.text }; }
        lastY = l.y;
      }
      flush();
      for (const t of tables) html += `<table class="wt"><tbody>${t.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${CC.esc(c)}</td>` : `<th>${CC.esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table>`;
      if (pi < pages.length - 1) html += '<div class="pagebreak" contenteditable="false"></div>';
    });
    return html;
  };
  T.toDocx = async (pages = E().doc.pages) => {
    const html = T.toHtml(pages);
    if (!html.replace(/<[^>]+>/g, '').trim()) { CC.toast('No text found to convert. For scanned pages, run OCR first.', 5000); return null; }
    return CC.saveOut(CC.safeName(E().doc.title) + '.docx', CC.W.docxFromHtml(html, E().doc.title), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  };
  T.toXlsx = async (pages = E().doc.pages) => {
    const sheets = [];
    pages.forEach((p) => T.tablesOn(p).forEach((t, k) => sheets.push({ name: `Page ${E().doc.pages.indexOf(p) + 1}${k ? ' (' + (k + 1) + ')' : ''}`, rows: t })));
    if (!sheets.length) pages.forEach((p) => { const rows = T.pageLines(p).map((l) => l.text.split(/\t|\s{3,}/)); if (rows.length) sheets.push({ name: `Page ${E().doc.pages.indexOf(p) + 1}`, rows }); });
    if (!sheets.length) { CC.toast('No text found. For scanned pages, run OCR first.'); return null; }
    return CC.saveOut(CC.safeName(E().doc.title) + '.xlsx', T.xlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };

  // ---------- images: extract & replace ----------
  T.images = async () => {
    const doc = E().doc, uses = new Map();
    doc.pages.forEach((p, i) => p.items.forEach((n) => { if (n.kind === 'image' && n.asset && doc.assets[n.asset] && !n.paint) { if (!uses.has(n.asset)) uses.set(n.asset, []); uses.get(n.asset).push({ n, page: i }); } }));
    if (!uses.size) return CC.toast('No pictures in this design.');
    const extOf = (src) => (/^data:image\/(\w+)/.exec(src) || [, 'png'])[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    const body = el('div', { class: 'imggrid' }, [...uses].map(([id, list]) => {
      const a = doc.assets[id];
      return el('div', { class: 'imgcard' }, el('img', { src: a.src }), el('small', {}, `${a.name} · ${a.w}×${a.h} · page ${[...new Set(list.map((x) => x.page + 1))].join(', ')}`),
        el('div', { class: 'btnrow' }, H().btn('Save', () => CC.saveOut(CC.safeName(a.name.replace(/\.[^.]+$/, '')) + '.' + extOf(a.src), CC.dataUrlToBytes(a.src), 'image/' + extOf(a.src)), 'small'),
          H().btn('Replace…', async () => { const f = await CC.pickFiles('image/*'); if (!f[0]) return; const nid = await CC.I.addAsset(await CC.blobToDataUrl(f[0]), f[0].name); list.forEach(({ n }) => (n.asset = nid)); E().commit(); CC.toast(`Replaced in ${list.length} place${list.length > 1 ? 's' : ''} ✓`); CC.shutModal(); T.images(); }, 'small'),
          H().btn('Go', () => { CC.shutModal(); E().scrollToPage(doc.pages[list[0].page].id); E().select(list[0].n.id); }, 'small')));
    }));
    const r = await H().modal(`Pictures (${uses.size})`, body, [['Close', null], ['Save all', 'all', 'accent']]);
    if (r === 'all') await CC.saveMany(CC.safeName(doc.title) + ' pictures.zip', [...uses.keys()].map((id, i) => { const a = doc.assets[id]; return { name: `${String(i + 1).padStart(2, '0')} ${CC.safeName(a.name.replace(/\.[^.]+$/, ''))}.${extOf(a.src)}`, data: CC.dataUrlToBytes(a.src), mime: 'image/' + extOf(a.src) }; }));
  };

  // ---------- compress pictures ----------
  T.compress = async () => {
    const doc = E().doc;
    let max = 2000, q = 0.82;
    const body = el('div', {}, H().row('Longest side', H().seg([[1200, '1200 px'], [2000, '2000 px'], [3000, '3000 px']], max, (v) => (max = +v))),
      H().row('Quality', H().slider(Math.round(q * 100), 40, 95, 1, (v) => (q = v / 100), (v) => v + '%')), el('p', { class: 'hint' }, 'Shrinks big photos inside this design so files save and export faster. Pictures with see-through parts stay PNG.'));
    if (await H().modal('Compress pictures', body, [['Cancel', null], ['Compress', 'ok', 'accent']]) !== 'ok') return;
    let before = 0, after = 0, count = 0;
    CC.UI.busy('Compressing pictures…');
    try {
      for (const [id, a] of Object.entries(doc.assets)) {
        if (CC.Media.isMedia(a) || !a.src || a.animated || !/^data:image\/(png|jpe?g|webp|bmp)/.test(a.src)) continue;
        const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = a.src; });
        if (!img) continue;
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
        let alpha = false; const d = x.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) { alpha = true; break; }
        const out = alpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', q);
        before += a.src.length;
        if (out.length < a.src.length * 0.95) { doc.assets[id] = Object.assign({}, a, { src: out, w: c.width, h: c.height }); count++; after += out.length; } else after += a.src.length;
      }
    } finally { CC.UI.busy(null); }
    E().emit('change'); E().req();
    CC.toast(count ? `Compressed ${count} picture${count > 1 ? 's' : ''}: ${Math.round((before * 0.75) / 1048576 * 10) / 10} MB → ${Math.round((after * 0.75) / 1048576 * 10) / 10} MB` : 'Pictures were already small ✓', 6000);
  };

  // ---------- print layouts: n-up and booklet ----------
  T.printLayout = async () => {
    const doc = E().doc;
    let preset = 'booklet', paper = 'letter';
    const body = el('div', {}, H().row('Layout', H().seg([['normal', 'Normal'], ['2up', '2 per sheet'], ['4up', '4 per sheet'], ['booklet', 'Booklet']], preset, (v) => (preset = v))),
      H().row('Paper', H().seg([['letter', 'US Letter'], ['a4', 'A4']], paper, (v) => (paper = v))),
      el('p', { class: 'hint' }, 'Booklet: print double-sided, flipping on the short edge, then fold the stack in half — pages come out in reading order. Missing pages at the end are left blank.'));
    const r = await H().modal('Print layout', body, [['Cancel', null], ['Save as PDF', 'pdf'], ['Print…', 'print', 'accent']]);
    if (!r) return;
    if (preset === 'normal') return r === 'print' ? CC.UI.print() : CC.UI.exportDialog('pdf');
    await R.preload(doc);
    const [PW, PH] = paper === 'a4' ? [794, 1123] : [816, 1056];
    const land = preset !== '4up';
    const sheetW = land ? PH : PW, sheetH = land ? PW : PH;
    const tmp = CC.newDoc(); tmp.title = doc.title + ' (' + preset + ')'; tmp.fonts = doc.fonts;
    const src = doc.pages.filter((p) => !p.skip);
    let order;
    if (preset === 'booklet') {
      const n = Math.ceil(src.length / 4) * 4, seq = [];
      for (let s = 0; s < n / 4; s++) seq.push(n - 1 - 2 * s, 2 * s, 2 * s + 1, n - 2 - 2 * s);
      order = seq.map((i) => src[i] || null);
    } else order = src;
    const per = preset === '4up' ? 4 : 2, cols = 2, rows = per / 2;
    const cellW = sheetW / cols, cellH = sheetH / rows, pad = 18;
    CC.UI.busy('Laying out sheets…');
    try {
      tmp.pages = [];
      for (let i = 0; i < order.length; i += per) {
        const sheet = CC.newPage(sheetW, sheetH);
        for (let k = 0; k < per; k++) {
          const p = order[i + k]; if (!p) continue;
          const s = Math.min((cellW - pad * 2) / p.w, (cellH - pad * 2) / p.h);
          const cv = R.pageCanvas(p, doc, Math.min(3, s * 2));
          const id = CC.uid('a'); tmp.assets[id] = { name: 'page', src: cv.toDataURL('image/jpeg', 0.92), w: cv.width, h: cv.height };
          const cx = (k % cols) * cellW, cy = Math.floor(k / cols) * cellH;
          sheet.items.push(CC.make.image({ asset: id, w: p.w * s, h: p.h * s, x: cx + (cellW - p.w * s) / 2, y: cy + (cellH - p.h * s) / 2 }));
          if (preset !== 'booklet') sheet.items.push(CC.make.shape({ shape: 'rect', x: cx + (cellW - p.w * s) / 2, y: cy + (cellH - p.h * s) / 2, w: p.w * s, h: p.h * s, fill: null, stroke: '#cccccc', strokeW: 0.6 }));
        }
        tmp.pages.push(sheet);
      }
      await R.preload(tmp);
    } finally { CC.UI.busy(null); }
    if (r === 'pdf') return CC.saveOut(CC.safeName(tmp.title) + '.pdf', await CC.X.pdfData(tmp, tmp.pages), 'application/pdf');
    const html = await CC.X.vectorHtml(tmp, tmp.pages);
    if (CC.Host.kind) return CC.Host.call('print', { html, pages: tmp.pages.map((p) => ({ w: p.w, h: p.h })) }).catch((e) => CC.toast(e.message));
    const w = window.open('', '_blank'); if (!w) return CC.toast('Allow pop-ups to print.');
    w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400);
  };

  // ---------- accessibility check ----------
  const lum = (c) => { const p = CC.parseColor(c); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(p.r) + 0.7152 * f(p.g) + 0.0722 * f(p.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  T.access = async () => {
    const doc = E().doc, issues = [];
    if (!doc.meta.title) issues.push({ msg: 'The document has no title in its info.', fix: ['Add title', () => { doc.meta.title = doc.title; E().commit(); }] });
    if (!doc.meta.lang) issues.push({ msg: 'The document language is not set (screen readers use it).', fix: ['Set to English', () => { doc.meta.lang = navigator.language || 'en'; E().commit(); }] });
    if (doc.pages.length > 8 && !doc.bookmarks.length) issues.push({ msg: `${doc.pages.length} pages but no bookmarks to move around with.`, fix: ['Add one per page', () => CC.Docs.autoBookmarks()] });
    doc.pages.forEach((p, pi) => {
      const bgc = typeof p.bg === 'string' ? p.bg : (p.bg && p.bg.stops ? p.bg.stops[0][1] : '#ffffff');
      p.items.forEach((n, idx) => {
        if (n.hidden) return;
        const go = ['Show', () => { E().scrollToPage(p.id); E().select(n.id); }];
        if ((n.kind === 'image' && !n.paint && !n.locked) || n.kind === 'chart' || n.kind === 'video' || n.kind === 'qr') if (!n.alt) issues.push({ page: pi, msg: `${n.kind === 'image' ? 'Picture' : n.kind[0].toUpperCase() + n.kind.slice(1)} "${n.name || ''}" has no alt text.`, fix: ['Write alt text', async () => { const t = await H().prompt('Describe it for people who can\'t see it', n.name || ''); if (t != null) { n.alt = t; E().commit(); } }], go });
        if (n.kind === 'text' && n.text.trim() && typeof n.color === 'string') {
          const pt = n.size * 0.75 * (816 / Math.max(p.w, 816));
          if (pt < 8 && n.stamp !== 'hf') issues.push({ page: pi, msg: `Very small text (${CC.round(pt, 1)} pt): "${n.text.slice(0, 30)}"`, go });
          const under = p.items.slice(0, idx).reverse().find((o) => !o.hidden && (o.kind === 'shape' || o.kind === 'image') && o.x <= n.x && o.y <= n.y && o.x + o.w >= n.x + n.w && o.y + o.h >= n.y + n.h);
          const back = n.bg || (under && under.kind === 'shape' && typeof under.fill === 'string' ? under.fill : under ? null : bgc);
          if (back && CC.alphaOf(n.color) > 0.2) {
            const r2 = ratio(n.color, back), large = pt >= 18 || (pt >= 14 && n.weight >= 700);
            if (r2 < (large ? 3 : 4.5)) issues.push({ page: pi, msg: `Low contrast (${CC.round(r2, 1)}:1) for "${n.text.slice(0, 30)}". Aim for ${large ? '3' : '4.5'}:1.`, fix: ['Darken / lighten', () => { n.color = lum(back) > 0.4 ? '#17181d' : '#ffffff'; E().commit(); }], go });
          }
        }
        if (n.kind === 'video' && doc.assets[n.asset] && doc.assets[n.asset].kind === 'video') issues.push({ page: pi, msg: 'A video: make sure speech in it is also given as captions or text.', go });
      });
      const texts = p.items.filter((n) => n.kind === 'text' && !n.hidden && n.stamp !== 'hf');
      const visual = texts.slice().sort((a, b) => (Math.abs(a.y - b.y) < 12 ? a.x - b.x : a.y - b.y));
      if (texts.some((n, i) => n !== visual[i])) issues.push({ page: pi, msg: 'Reading order differs from the order on the page (top to bottom, left to right).', fix: ['Fix order', () => { const slots = p.items.map((n, i) => (texts.includes(n) ? i : -1)).filter((i) => i >= 0); slots.forEach((s, k) => (p.items[s] = visual[k])); E().commit(); }] });
    });
    const box = el('div', {}, issues.length ? issues.slice(0, 200).map((i) => el('div', { class: 'issue style' }, el('div', { class: 'issue-msg' }, i.page != null ? el('b', {}, `Page ${i.page + 1}: `) : null, i.msg),
      el('div', { class: 'btnrow' }, i.fix ? H().btn(i.fix[0], async (e) => { await i.fix[1](); e.target.closest('.issue').style.opacity = 0.4; }, 'small accent') : null, i.go ? H().btn(i.go[0], () => { CC.shutModal(); i.go[1](); }, 'small') : null))) : el('p', { class: 'hint ok' }, '✓ No accessibility problems found by the basic checks.'));
    H().modal(`Accessibility check (${issues.length})`, el('div', {}, el('p', { class: 'hint' }, 'Basic checks: document title & language, bookmarks, alt text, text size, colour contrast and reading order.'), box), [['Close', null]]);
  };
  T.altInspector = (nodes) => {
    if (nodes.length !== 1 || !['image', 'chart', 'video', 'qr'].includes(nodes[0].kind)) return null;
    const n = nodes[0];
    return H().section('Accessibility', H().row('Alt text', el('input', { value: n.alt || '', placeholder: 'Describe it for screen readers', onchange: (e) => { n.alt = e.target.value; E().commit(); } })));
  };

  // ---------- batch processing ----------
  T.batch = async () => {
    const files = await CC.pickFiles('.pdf,.epic,.kristal,image/*', true);
    if (!files.length) return;
    let action = 'pdf', wm = 'CONFIDENTIAL', comp = 'std';
    const body = el('div', {}, el('p', {}, `${files.length} file${files.length > 1 ? 's' : ''}: ${files.slice(0, 5).map((f) => f.name).join(', ')}${files.length > 5 ? '…' : ''}`),
      H().row('Do', H().sel([['pdf', 'Make a PDF of each'], ['merge', 'Merge all into one PDF'], ['compress', 'Shrink (smaller PDFs)'], ['numbers', 'Add page numbers'], ['watermark', 'Add a watermark'], ['png', 'Save every page as PNG'], ['text', 'Pull out the text (.txt)'], ['ocr', 'Recognise text (OCR) → .txt'], ['word', 'Convert to DOCX']], action, (v) => (action = v))),
      H().row('Watermark', el('input', { value: wm, oninput: (e) => (wm = e.target.value) })),
      H().row('Quality', H().seg([['best', 'Best'], ['std', 'Standard'], ['small', 'Small']], comp, (v) => (comp = v))));
    if (await H().modal('Batch: process many files at once', body, [['Cancel', null], ['Start', 'ok', 'accent']]) !== 'ok') return;
    const outFiles = [];
    const merged = CC.newDoc(); merged.title = 'Merged'; merged.pages = [];
    const C = { best: [2.5, 0.92], std: [2, 0.85], small: [1.2, 0.65] }[comp];
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i], base = f.name.replace(/\.[^.]+$/, '');
        CC.UI.busy(`File ${i + 1} of ${files.length}: ${f.name}`);
        const d = action === 'merge' ? merged : CC.newDoc();
        d.title = base;
        let pages;
        try { pages = await CC.Docs.pagesFromFile(f, d); } catch (e) { CC.toast(e.message, 4000); continue; }
        if (action === 'merge') { merged.pages.push(...pages); continue; }
        d.pages = pages;
        await R.preload(d);
        if (action === 'numbers') pages.forEach((p, k) => { const s = Math.max(p.w, p.h) / 70; const t = CC.make.text({ text: `${k + 1} / ${pages.length}`, size: s, color: '#55514a', align: 'center', w: p.w * 0.3, x: p.w * 0.35, y: p.h - s * 2.2 }); R.fitText(t); p.items.push(t); });
        if (action === 'watermark') pages.forEach((p) => { const t = CC.make.text({ text: wm, size: Math.max(p.w, p.h) / 11, weight: 800, color: '#d62828', wrap: false, opacity: 0.16, rot: -35 }); R.fitText(t); t.x = (p.w - t.w) / 2; t.y = (p.h - t.h) / 2; p.items.push(t); });
        if (['pdf', 'numbers', 'watermark'].includes(action)) outFiles.push({ name: base + '.pdf', data: await CC.X.pdfData(d, pages, { flat: !CC.Host.kind, scale: C[0], quality: C[1] }), mime: 'application/pdf' });
        if (action === 'compress') outFiles.push({ name: base + ' (small).pdf', data: await CC.PDFW.write(d, pages, { scale: C[0] * 0.7, quality: C[1] * 0.8 }), mime: 'application/pdf' });
        if (action === 'png') for (let k = 0; k < pages.length; k++) outFiles.push({ name: `${base} p${k + 1}.png`, data: await CC.X.pageImage(d, pages[k], 'png', 2), mime: 'image/png' });
        if (action === 'text' || action === 'ocr' || action === 'word') {
          if (action === 'ocr') { if (!CC.Host.kind) throw new Error('OCR needs the desktop app.'); for (const p of pages) p.ocr = await T.ocrPage(p, d); }
          if (action === 'word') { const keep = E().doc; E().doc = d; try { outFiles.push({ name: base + '.docx', data: CC.W.docxFromHtml(T.toHtml(pages), base), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }); } finally { E().doc = keep; } }
          else outFiles.push({ name: base + '.txt', data: CC.utf8(pages.map((p) => T.pageText(p)).join('\n\n\f\n\n')), mime: 'text/plain' });
        }
      }
      if (action === 'merge') { CC.UI.busy('Merging…'); await R.preload(merged); outFiles.push({ name: 'Merged.pdf', data: await CC.X.pdfData(merged, merged.pages, { flat: !CC.Host.kind, scale: C[0], quality: C[1] }), mime: 'application/pdf' }); }
    } catch (e) { CC.toast('Batch stopped: ' + e.message, 6000); } finally { CC.UI.busy(null); }
    if (outFiles.length) { await CC.saveMany('EPIC batch.zip', outFiles); CC.toast(`Done: ${outFiles.length} file${outFiles.length > 1 ? 's' : ''} ✓`); }
  };

  // ---------- alignment extras ----------
  T.alignPage = (dir) => {
    const s = E().selNodes().filter((n) => !n.locked), p = E().activePage();
    if (!s.length) return CC.toast('Select something first.');
    const bb = CC.aabb(s);
    const dx = dir === 'left' ? -bb.x : dir === 'right' ? p.w - bb.x - bb.w : dir === 'center' ? (p.w - bb.w) / 2 - bb.x : 0;
    const dy = dir === 'top' ? -bb.y : dir === 'bottom' ? p.h - bb.y - bb.h : dir === 'middle' ? (p.h - bb.h) / 2 - bb.y : 0;
    s.forEach((n) => { n.x += dx; n.y += dy; }); E().commit();
  };
  T.matchSize = (k) => { const s = E().selNodes().filter((n) => !n.locked); if (s.length < 2) return CC.toast('Select two or more things.'); const v = s[0][k]; s.forEach((n) => { if (n.kind === 'text' && k === 'h') return; n[k] = v; if (n.kind === 'text') R.fitText(n); }); E().commit(); };
  T.tidy = () => {
    const s = E().selNodes().filter((n) => !n.locked);
    if (s.length < 3) return CC.toast('Select three or more things to tidy into a grid.');
    const cols = Math.ceil(Math.sqrt(s.length)), bb = CC.aabb(s), gap = 20;
    const cw = Math.max(...s.map((n) => n.w)), ch = Math.max(...s.map((n) => n.h));
    s.sort((a, b) => a.y - b.y || a.x - b.x).forEach((n, i) => { n.x = bb.x + (i % cols) * (cw + gap) + (cw - n.w) / 2; n.y = bb.y + Math.floor(i / cols) * (ch + gap) + (ch - n.h) / 2; });
    E().commit();
  };
  T.arrangeInspector = (nodes) => H().section('Line up',
    el('div', { class: 'btnrow' }, el('small', { class: 'hint' }, 'To the page:'), ...[['left', 'alignL'], ['center', 'alignC'], ['right', 'alignR'], ['top', 'alignT'], ['middle', 'alignM'], ['bottom', 'alignB']].map(([d, ic]) => H().ibtn(ic, () => T.alignPage(d), 'Align to page ' + d))),
    nodes.length > 1 ? el('div', { class: 'btnrow wrap' }, H().btn('Same width', () => T.matchSize('w'), 'small'), H().btn('Same height', () => T.matchSize('h'), 'small'), nodes.length > 2 ? H().btn('Tidy grid', T.tidy, 'small') : null) : null);

  // ---------- visual undo history ----------
  const labels = new Map();
  const describe = (a, b) => {
    const key = a.length + ':' + b.length + ':' + a.slice(-40) + b.slice(-40);
    if (labels.has(key)) return labels.get(key);
    let out = 'Change';
    try {
      const A = JSON.parse(a), B = JSON.parse(b);
      if (A.t !== B.t) out = `Renamed to "${B.t}"`;
      else if (A.p.length !== B.p.length) out = B.p.length > A.p.length ? `Added ${B.p.length - A.p.length} page${B.p.length - A.p.length > 1 ? 's' : ''}` : `Deleted ${A.p.length - B.p.length} page${A.p.length - B.p.length > 1 ? 's' : ''}`;
      else if (A.p.map((p) => p.id).join() !== B.p.map((p) => p.id).join()) out = 'Reordered pages';
      else {
        const i = A.p.findIndex((p, k) => JSON.stringify(p) !== JSON.stringify(B.p[k]));
        if (i < 0) out = JSON.stringify(A.b) !== JSON.stringify(B.b) ? 'Bookmarks' : JSON.stringify(A.m) !== JSON.stringify(B.m) ? 'Document info' : 'Settings';
        else {
          const pa = A.p[i], pb = B.p[i], name = (n) => n.name || (n.kind === 'text' ? '"' + n.text.slice(0, 18) + '"' : n.kind);
          if (pb.items.length > pa.items.length) { const ids = new Set(pa.items.map((n) => n.id)); const nw = pb.items.filter((n) => !ids.has(n.id)); out = `Added ${nw.length > 1 ? nw.length + ' items' : name(nw[0])}`; }
          else if (pb.items.length < pa.items.length) { const ids = new Set(pb.items.map((n) => n.id)); const gone = pa.items.filter((n) => !ids.has(n.id)); out = `Deleted ${gone.length > 1 ? gone.length + ' items' : name(gone[0])}`; }
          else {
            const k = pa.items.findIndex((n, j) => JSON.stringify(n) !== JSON.stringify(pb.items[j]));
            if (k < 0) out = `Page ${i + 1} settings`;
            else {
              const x = pa.items[k], y = pb.items[k];
              const what = x.id !== y.id ? 'Reordered layers' : x.text !== y.text ? 'Edited text' : x.x !== y.x || x.y !== y.y ? 'Moved' : x.w !== y.w || x.h !== y.h ? 'Resized' : x.rot !== y.rot ? 'Rotated' : JSON.stringify(x.anims) !== JSON.stringify(y.anims) ? 'Animation' : 'Restyled';
              out = `${what} ${what === 'Reordered layers' ? '' : name(y)}`.trim();
            }
          }
          out += ` · p${i + 1}`;
        }
      }
    } catch (e) { /* keep "Change" */ }
    labels.set(key, out);
    return out;
  };
  T.historyPanel = () => {
    const h = E().hist, list = el('div', { class: 'histlist' });
    const states = [...h.undoStack, h.last, ...h.redoStack.slice().reverse()];
    const now = h.undoStack.length;
    const times = h.times || [];
    for (let i = states.length - 1; i >= Math.max(0, states.length - 120); i--) {
      const label = i === 0 ? 'Opened' : describe(states[i - 1], states[i]);
      const item = el('button', { class: 'histitem' + (i === now ? ' on' : i > now ? ' future' : ''), onclick: () => {
        const d = i - h.undoStack.length;
        for (let k = 0; k < Math.abs(d); k++) d < 0 ? E().undo() : E().redo();
        CC.UI.renderPanel();
      } }, el('span', { class: 'hthumb' }), el('span', {}, el('b', {}, label), el('small', {}, i === now ? 'Now' : i > now ? 'Undone — click to redo' : times[i - 1] ? new Date(times[i - 1]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '')));
      list.appendChild(item);
      // a small picture of the page that changed
      requestAnimationFrame(() => {
        try {
          const o = JSON.parse(states[i]);
          const pid = E().page, p = o.p.find((x) => x.id === pid) || o.p[0];
          if (p) item.firstChild.appendChild(R.thumb(p, E().doc, 54, 40));
        } catch (e) { /* skip */ }
      });
    }
    return el('div', {}, el('h3', {}, 'History'), el('p', { class: 'hint' }, 'Every change since you opened this design. Click any step to go back to it (or forward again).'),
      el('div', { class: 'btnrow' }, H().btn('↶ Undo', () => { E().undo(); CC.UI.renderPanel(); }, 'small'), H().btn('↷ Redo', () => { E().redo(); CC.UI.renderPanel(); }, 'small'), H().btn('Versions…', () => CC.Docs.versions(), 'small')), list);
  };

  // ---------- tools panel ----------
  T.panel = () => {
    const b = (label, fn, cls = 'small') => H().btn(label, fn, cls);
    return el('div', {}, el('h3', {}, 'Tools'),
      el('h4', {}, 'Understand'), el('div', { class: 'btnrow wrap' }, b('🔍 Search', () => CC.UI.showPanel('search')), b('🔤 OCR (recognise text)…', T.ocrDialog), b('✦ Summary', T.summary), b('❓ Ask this document', T.ask), b('🔊 Read aloud', T.readAloud), b('■ Stop', T.stopReading)),
      el('h4', {}, 'Convert'), el('div', { class: 'btnrow wrap' }, b('→ DOCX (word processor)', () => T.toDocx()), b('→ XLSX (spreadsheet)', () => T.toXlsx()), b('Tables…', T.tables), b('Pictures…', T.images)),
      el('h4', {}, 'Check & compare'), el('div', { class: 'btnrow wrap' }, b('⇆ Compare with a file…', T.compare), b('♿ Accessibility check', T.access), b('Duplicate pages', () => CC.Docs.findDuplicates())),
      el('h4', {}, 'Files'), el('div', { class: 'btnrow wrap' }, b('⚙ Batch process files…', T.batch, 'small accent'), b('Compress pictures…', T.compress), b('Print layout / booklet…', T.printLayout), b('Recent files', () => CC.Docs.recent()), b('Versions', () => CC.Docs.versions())),
      ...CC.Extras.panelRows(),
      el('h4', {}, 'Add'), el('div', { class: 'btnrow wrap' }, b('▦ QR code…', () => CC.QR.dialog()), b('✍ Signature…', () => CC.Markup.signature()), b('Text art', () => CC.UI.showPanel('text'))),
      el('h4', {}, 'View'), el('div', { class: 'btnrow wrap' }, b('Day', () => T.setView('day')), b('🌙 Night', () => T.setView('night')), b('Sepia', () => T.setView('sepia')), b('⛶ Full screen', () => CC.Cmd.toggleFullscreen()), b('⌨ Shortcuts…', () => CC.Cmd.editShortcuts())));
  };

  return T;
})();
