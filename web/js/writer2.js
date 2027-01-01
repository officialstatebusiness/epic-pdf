// EPIC PDF — more tools for Write mode (added in 2.4). Each one hangs its buttons on the ribbon through W.extra
// and works on the document through W.x, so writer.js stays the one place that owns the document.
'use strict';
(() => {
  const { el } = CC;
  const W = CC.W;
  if (!W || !W.extra) return;
  const x = () => W.x;
  const blocksOf = () => { const X = x(), bs = X.selBlocks(); if (bs.length) return bs; const c = X.currentBlock(); return c && c !== X.body ? [c] : []; };

  // ---------- 1. format painter: pick up how some text looks, brush it onto other text ----------
  let paint = null, paintKeep = false;
  const pickStyle = () => {
    const s = getSelection(); if (!s.rangeCount || !x().body.contains(s.anchorNode)) return null;
    const n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement, c = getComputedStyle(n);
    let bg = ''; for (let p = n; p && p !== x().body; p = p.parentElement) { if (p.style && p.style.backgroundColor) { bg = p.style.backgroundColor; break; } }
    return { fontFamily: c.fontFamily, fontSize: c.fontSize, fontWeight: c.fontWeight, fontStyle: c.fontStyle, textDecoration: c.textDecorationLine === 'none' ? 'none' : c.textDecorationLine, color: c.color, backgroundColor: bg, letterSpacing: c.letterSpacing === 'normal' ? '' : c.letterSpacing, fontVariant: c.fontVariantCaps === 'small-caps' ? 'small-caps' : '' };
  };
  const brushOn = () => {
    if (!paint) return;
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed || !x().body.contains(s.anchorNode)) return;
    x().wrapSelection(paint);
    if (!paintKeep) { paint = null; x().body.classList.remove('painting'); x().ribbon(); }
  };
  const armPainter = (e) => {
    if (paint) { paint = null; x().body.classList.remove('painting'); x().ribbon(); return; }
    const st = pickStyle(); if (!st) return CC.toast('Click in the text whose look you want to copy first.');
    paint = st; paintKeep = !!(e && e.shiftKey); x().body.classList.add('painting'); x().ribbon();
    CC.toast(paintKeep ? 'Look copied. Select text to paint it; press the button again to stop.' : 'Look copied. Now select the text to paint it onto.');
  };

  // ---------- 2. sort the selected paragraphs or list items A→Z ----------
  const sortAZ = (down) => {
    const X = x(), s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0);
    let items = [...X.body.querySelectorAll('li')].filter((li) => r.intersectsNode(li));
    if (items.length < 2) { const li = X.closest('LI'); if (li && s.isCollapsed) items = [...li.parentNode.children].filter((c) => c.tagName === 'LI'); }
    if (items.length < 2) items = X.selBlocks().filter((b) => b.textContent.trim());
    if (items.length < 2) return CC.toast('Select the paragraphs or the list you want sorted.');
    const parent = items[0].parentNode; if (items.some((i) => i.parentNode !== parent)) return CC.toast('Select paragraphs that sit together (not across a table or a list).');
    const key = (n) => n.textContent.trim().replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase();
    const sorted = [...items].sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true }) * (down ? -1 : 1));
    const mark = document.createComment('sort'); parent.insertBefore(mark, items[0]);
    items.forEach((i) => i.remove()); sorted.forEach((i) => parent.insertBefore(i, mark)); mark.remove();
    X.changed(); CC.toast(`Sorted ${sorted.length} ${down ? 'Z → A' : 'A → Z'}.`);
  };

  // ---------- 3 + 4. watermark and page border: on the sheet, in Page view, in the PDF and in print ----------
  W.afterMarks = (box, starts, sheet) => {
    const d = x().doc.page; if (d.lineNums) drawLineNums(box, starts);
    if (!d.watermark && !d.border) return;
    const [, ph] = x().paperSize(), m = x().margin(), end = sheet.offsetHeight, inset = Math.max(18, m * 0.45) + 'px';
    // the sheet is one long strip here, so the frame goes round all of it; Page view and the PDF frame every page
    if (d.border) box.appendChild(el('div', { class: 'w-pborder', style: { top: inset, bottom: inset, left: inset, right: inset } }));
    starts.forEach((s, i) => {
      const top = i ? s.y : 0, bottom = i + 1 < starts.length ? starts[i + 1].y : end, h = Math.max(120, Math.min(ph, bottom - top));
      if (d.watermark) box.appendChild(el('div', { class: 'w-water', style: { top: top + 'px', height: h + 'px' } }, el('span', { style: { fontSize: Math.max(28, Math.min(150, 1100 / Math.max(4, d.watermark.length))) + 'px' } }, d.watermark)));
    });
  };
  // the Mac and Linux apps draw both onto the finished PDF pages itself; other engines repeat a fixed box on every printed page
  W.printHooks.push((html, doc) => {
    if (CC.Host.stamps || (!doc.page.watermark && !doc.page.border)) return html;
    const { m, l, r } = x().sides(), gap = Math.max(18, m * 0.45), inset = gap - m;   // the frame keeps its place on the paper
    const add = (doc.page.watermark ? `<div style="position:fixed;left:0;top:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:-1"><span style="transform:rotate(-35deg);font:700 ${Math.max(28, Math.min(150, 1100 / Math.max(4, doc.page.watermark.length)))}px Arial,sans-serif;color:rgba(0,0,0,.09);white-space:nowrap">${CC.esc(doc.page.watermark)}</span></div>` : '')
      + (doc.page.border ? `<div style="position:fixed;left:${gap - l}px;top:${inset}px;right:${gap - r}px;bottom:${inset}px;border:1px solid #333;pointer-events:none"></div>` : '');
    return html.replace(/<body([^>]*)>/, (m0) => m0 + add);
  });
  const watermark = async () => {
    const d = x().doc.page;
    const t = await CC.UI.prompt('Watermark: a faint word across every page (DRAFT, CONFIDENTIAL, SAMPLE…). Leave empty for none.', d.watermark || 'DRAFT');
    if (t == null) return;
    d.watermark = t.trim().slice(0, 40); x().applyPage(); x().ribbon(); x().changed();
  };

  // ---------- 5. text ⇄ table ----------
  const textToTable = () => {
    const X = x(), bs = X.selBlocks().filter((b) => b.textContent.trim());
    if (!bs.length) return CC.toast('Select the lines to turn into a table. Each line becomes a row; tabs, commas or | split the cells.');
    const lines = bs.map((b) => b.innerText.replace(/\n+$/, ''));
    const sep = lines.every((l) => l.includes('\t')) ? /\t/ : lines.every((l) => l.includes('|')) ? /\s*\|\s*/ : lines.every((l) => l.includes(';')) ? /\s*;\s*/ : /\s*,\s*/;
    const rows = lines.map((l) => l.split(sep).map((c) => c.trim())), cols = Math.max(...rows.map((r) => r.length));
    const t = document.createElement('table'), tb = document.createElement('tbody'); t.appendChild(tb);
    rows.forEach((r) => { const tr = document.createElement('tr'); for (let i = 0; i < cols; i++) { const td = document.createElement('td'); td.textContent = r[i] || ''; tr.appendChild(td); } tb.appendChild(tr); });
    bs[0].before(t); bs.forEach((b) => b.remove()); X.changed(); CC.toast(`Made a table: ${rows.length} rows × ${cols} columns.`);
  };
  const tableToText = () => {
    const X = x(), td = X.closest('TD') || X.closest('TH'), t = td && td.closest('table');
    if (!t) return CC.toast('Click inside the table first.');
    const frag = document.createDocumentFragment();
    [...t.rows].forEach((r) => { const p = document.createElement('p'); p.textContent = [...r.cells].map((c) => c.innerText.trim().replace(/\s*\n\s*/g, ' ')).join('\t'); frag.appendChild(p); });
    t.replaceWith(frag); X.changed();
  };
  // ---------- 6. sort a table by the column the cursor is in ----------
  const sortTable = (down) => {
    const X = x(), td = X.closest('TD') || X.closest('TH'), t = td && td.closest('table');
    if (!t) return CC.toast('Click in the column you want to sort by first.');
    const col = td.cellIndex, rows = [...t.rows];
    const val = (r, c = col) => (r.cells[c] ? r.cells[c].innerText.trim() : '');
    const num = (v) => { const n = parseFloat(v.replace(/[^0-9.+-]/g, '')); return /^[\s$€£¥+-]*[\d.,]+\s*%?$/.test(v) && !isNaN(n) ? n : null; };
    // the top row is a heading row when it is marked or bold, or when it holds words above a column of numbers
    const looksHead = () => rows.length > 2 && ([...rows[0].cells].every((c) => c.tagName === 'TH' || c.querySelector('b,strong') || /bold|[6-9]00/.test(c.style.fontWeight))
      || [...rows[0].cells].some((c, i) => val(rows[0], i) && num(val(rows[0], i)) == null && rows.slice(1).every((r) => num(val(r, i)) != null)));
    const head = looksHead() ? rows.shift() : null;
    rows.sort((a, b) => { const A = val(a), B = val(b), na = num(A), nb = num(B); return (na != null && nb != null ? na - nb : A.localeCompare(B, undefined, { numeric: true, sensitivity: 'base' })) * (down ? -1 : 1); });
    const body = rows[0] ? rows[0].parentNode : null; rows.forEach((r) => body.appendChild(r));
    X.changed(); CC.toast(`Sorted ${rows.length} rows${head ? ' (the heading row stayed on top)' : ''}.`);
  };

  // ---------- 7. saved pieces of text ----------
  const snips = () => (CC.UI.prefs.snips || (CC.UI.prefs.snips = []));
  const savePiece = async () => {
    const s = getSelection(); if (!s.rangeCount || s.isCollapsed || !x().body.contains(s.anchorNode)) return CC.toast('Select the text you want to keep for later.');
    const box = document.createElement('div'); box.appendChild(s.getRangeAt(0).cloneContents());
    const name = await CC.UI.prompt('Name for this saved piece', s.toString().trim().slice(0, 30)); if (!name) return;
    snips().push({ name: name.slice(0, 60), html: x().sanitize(box.innerHTML) }); CC.store.set('prefs', CC.UI.prefs); CC.toast('Saved. Find it under “Saved pieces”.');
  };
  const pieces = async () => {
    const list = el('div', { class: 'piece-list' });
    const draw = () => { list.innerHTML = ''; if (!snips().length) list.append(el('p', { class: 'hint' }, 'Nothing saved yet. Select some text (an address, a signature, a paragraph you reuse) and press “Save selection”.')); snips().forEach((p, i) => list.append(el('div', { class: 'issue' }, el('b', {}, p.name), el('div', { class: 'hint', html: '' }, p.html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').slice(0, 110)), el('div', { class: 'btnrow' }, el('button', { class: 'btn small accent', onclick: () => { CC.shutModal(); x().body.focus(); if (keep) { const s = getSelection(); s.removeAllRanges(); s.addRange(keep); } x().insertHTML(p.html); } }, 'Insert'), el('button', { class: 'btn small', onclick: () => { snips().splice(i, 1); CC.store.set('prefs', CC.UI.prefs); draw(); } }, 'Delete'))))); };
    const s = getSelection(), keep = s.rangeCount && x().body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
    draw();
    await CC.UI.modal('Saved pieces', el('div', { style: { maxHeight: '56vh', overflow: 'auto' } }, list), [['Close', null], ['Save selection as a new piece', 'save']]).then((v) => { if (v === 'save') { if (keep) { const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(keep); } savePiece(); } });
  };

  // ---------- 8. more looks for text ----------
  const LOOKS = [['', 'Aa+ More'], ['smallcaps', 'Small caps'], ['wide', 'Wide spacing'], ['tight', 'Tight spacing'], ['normalsp', 'Normal spacing'], ['outline', 'Outlined'], ['shadow', 'Soft shadow'], ['plain', 'Take these off']];
  const look = (k) => {
    const st = { smallcaps: { fontVariant: 'small-caps' }, wide: { letterSpacing: '0.12em' }, tight: { letterSpacing: '-0.03em' }, normalsp: { letterSpacing: 'normal' }, outline: { webkitTextStroke: '0.6px currentColor', color: 'transparent' }, shadow: { textShadow: '0 1px 3px rgba(0,0,0,.35)' }, plain: { fontVariant: 'normal', letterSpacing: 'normal', webkitTextStroke: '0', textShadow: 'none' } }[k];
    if (!st) return;
    if (getSelection().isCollapsed) return CC.toast('Select the text first.');
    x().wrapSelection(st);
  };
  // a box round the selected paragraphs
  const boxPara = () => { const bs = blocksOf(); if (!bs.length) return; const on = bs.every((b) => b.dataset.box); bs.forEach((b) => { if (on) { delete b.dataset.box; Object.assign(b.style, { border: '', padding: '', background: '', borderRadius: '' }); } else { b.dataset.box = '1'; Object.assign(b.style, { border: '1px solid #9aa0a6', padding: '8px 12px', background: '#f6f7f9', borderRadius: '4px' }); } }); x().changed(); };

  // ---------- 9. set up a paper (student paper layouts) ----------
  const TIMES = 'Times New Roman';
  const paper = async () => {
    const X = x(), d = X.doc;
    const kind = el('select', {}, [['apa', 'Student paper, author–date style (APA 7 layout)'], ['mla', 'Student paper, name-and-page header (MLA 9 layout)'], ['plain', 'Plain double-spaced manuscript']].map(([v, l]) => el('option', { value: v }, l)));
    const name = el('input', { class: 'wide-in', placeholder: 'Your name', value: CC.UI.prefs.author || '' });
    const title = el('input', { type: 'checkbox', checked: false });
    const ok = await CC.UI.modal('Set up a paper', el('div', { class: 'numdlg' },
      el('label', { class: 'numrow' }, el('span', {}, 'Layout'), kind), el('label', { class: 'numrow' }, el('span', {}, 'Your name'), name),
      el('label', { class: 'chk' }, title, 'Add a title page (or heading block) at the top'),
      el('p', { class: 'hint' }, 'Sets US Letter paper, 1-inch margins, 12-point Times New Roman, double line spacing, half-inch first-line indents and the page-number style of the layout. Your words are not changed. Check your teacher’s own rules: they come first.')),
    [['Cancel', null], ['Set up', true, 'accent']]);
    if (!ok) return;
    CC.UI.prefs.author = name.value.trim(); CC.store.set('prefs', CC.UI.prefs);
    const k = kind.value, last = name.value.trim().split(/\s+/).pop() || '';
    Object.assign(d.page, { size: 'letter', margin: 'normal', landscape: false, columns: 1, font: TIMES, fontSize: 12, pageNumbers: true, footer: '' });
    d.page.header = '';
    // the number sits top right; in the name-and-page layout the last name rides in front of it
    d.page.num = { style: 'n', pos: 'tr', start: 1, skipFirst: false, prefix: k === 'mla' ? last : '' };
    for (const b of X.body.querySelectorAll('p,li,blockquote,h1,h2,h3,h4')) {
      if (b.closest('table,.toc,.footnotes,.callout')) continue;
      b.style.lineHeight = '2'; b.style.marginTop = '0'; b.style.marginBottom = '0';
      if (b.tagName === 'P') { const centred = b.style.textAlign === 'center', hang = (parseFloat(b.style.textIndent) || 0) < 0; if (!centred && !hang && !b.closest('li,blockquote') && b.textContent.trim().length > 80) b.style.textIndent = '0.5in'; b.querySelectorAll('span').forEach((s) => { s.style.fontFamily = ''; s.style.fontSize = ''; }); }
      if (/^H[1-4]$/.test(b.tagName)) { b.style.fontSize = '12pt'; b.style.fontFamily = ''; b.style.fontWeight = '700'; if (b.tagName === 'H1' || b.tagName === 'H2') b.style.textAlign = 'center'; }
    }
    if (title.checked) {
      const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), t = CC.esc(d.title && d.title !== 'Untitled document' ? d.title : 'Title of the Paper'), nm = CC.esc(name.value.trim() || 'Your Name');
      const c = (h) => `<p style="text-align:center;line-height:2;margin:0">${h}</p>`, l = (h) => `<p style="line-height:2;margin:0">${h}</p>`;
      const top = k === 'apa' ? `${c('<br>').repeat(3)}${c(`<b>${t}</b>`)}${c('<br>')}${c(nm)}${c('Department, University')}${c('Course Number: Course Name')}${c('Instructor Name')}${c(date)}<div class="pagebreak" contenteditable="false"></div>${c(`<b>${t}</b>`)}`
        : k === 'mla' ? `${l(nm)}${l('Instructor Name')}${l('Course Name')}${l(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}${c(t)}` : `${c(t)}${c(nm)}`;
      X.body.insertAdjacentHTML('afterbegin', top);
    }
    X.applyPage(); X.ribbon(); X.changed();
    CC.toast('Paper set up. Open Page view to see the finished pages.');
  };

  // ---------- 10. get around and rearrange ----------
  const goToPage = async () => {
    const X = x(), starts = X.pageStarts();
    const v = await CC.UI.prompt(`Go to page (1 to ${starts.length})`, '1'); if (v == null) return;
    const n = CC.clamp(parseInt(v, 10) || 1, 1, starts.length), wrap = X.root.querySelector('.w-wrap');
    const sr = X.sheet.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    wrap.scrollTo({ top: wrap.scrollTop + (sr.top - wr.top) + (n === 1 ? 0 : starts[n - 1].y * (sr.height / X.sheet.offsetHeight)) - 12, behavior: 'smooth' });
  };
  const movePara = (dir) => {
    const X = x(), bs = blocksOf(); if (!bs.length) return;
    const li = X.closest('LI'), items = li ? [li] : bs, first = items[0], last = items[items.length - 1];
    const sib = dir < 0 ? first.previousElementSibling : last.nextElementSibling;
    if (!sib || sib.classList.contains('footnotes')) return;
    X.step(() => {
    // moving a paragraph drops the cursor out of it, so note where it was and put it back
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null, at = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    if (dir < 0) sib.before(...items); else sib.after(...items);
    if (at) { try { const n = document.createRange(); n.setStart(at[0], at[1]); n.setEnd(at[2], at[3]); s.removeAllRanges(); s.addRange(n); } catch (e) { /* the place is gone: leave the cursor where it is */ } }
    });
    first.scrollIntoView({ block: 'nearest' });
  };

  // ---------- buttons ----------
  W.extra.home.push((g, tb) => {
    const lookSel = el('select', { title: 'More looks for the selected text', onmousedown: () => { const s = getSelection(); W._lookRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; }, onchange: (e) => { const v = e.target.value; e.target.value = ''; if (W._lookRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(W._lookRange); } look(v); } }, LOOKS.map(([v, l]) => el('option', { value: v }, l)));
    const p = tb('🖌 Copy look', (e) => armPainter(e), 'Format painter: click in text that looks right, press this, then select the text to change. Shift-click to keep painting.', paint ? 'on' : '');
    return [g(p, lookSel, tb('▢ Box', () => boxPara(), 'Puts a shaded box round the paragraph (press again to remove)')),
      g(tb('A→Z', () => sortAZ(false), 'Sort the selected paragraphs or list A to Z'), tb('Z→A', () => sortAZ(true), 'Sort the selected paragraphs or list Z to A'), tb('▲', () => movePara(-1), 'Move this paragraph up (Option+↑)'), tb('▼', () => movePara(1), 'Move this paragraph down (Option+↓)'))];
  });
  W.extra.insert.push((g, tb) => [
    g(tb('Text → table', () => textToTable(), 'Turns the selected lines into a table (tabs, commas, ; or | split the cells)'), tb('Table → text', () => tableToText(), 'Turns the table the cursor is in back into lines of text'), tb('Sort ▲', () => sortTable(false), 'Sort the table by the column the cursor is in, smallest first'), tb('Sort ▼', () => sortTable(true), 'Sort the table by the column the cursor is in, biggest first')),
    g(tb('📎 Saved pieces', () => pieces(), 'Text you reuse (an address, a signature, a standard paragraph): save it once, insert it anywhere'))]);
  W.extra.layout.push((g, tb) => {
    const d = x().doc.page;
    return g(tb(d.watermark ? `💧 Watermark: ${d.watermark}` : '💧 Watermark…', () => watermark(), 'A faint word across every page', d.watermark ? 'on' : ''),
      tb('▭ Page border', () => { d.border = !d.border; x().applyPage(); x().ribbon(); x().changed(); }, 'A thin frame round every page', d.border ? 'on' : ''),
      tb('⇣ Go to page…', () => goToPage(), 'Jump to a page'));
  });
  W.extra.file.push((g, tb) => g(tb('🎓 Set up a paper…', () => paper(), 'Margins, font, double spacing, indents and page numbers for a student paper, in one step')));

  // ---------- pictures: size, text beside, captions, links to figures ----------
  // The frame and its strip of buttons are the app's own (CC.WImg); this adds Undo, text beside a picture together
  // with its caption, and captions that count.
  let chosen = null, chosenP = null, dressing = 0;
  const inner = (e) => { const c = getComputedStyle(e); return e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); };
  const picRoom = (img) => inner(img.closest('td,th,li,.callout') || x().body);
  const picWide = (img) => { const X = x(), k = X.sheet.getBoundingClientRect().width / X.sheet.offsetWidth || 1; return img.getBoundingClientRect().width / k; };
  const sized = (img, w) => {
    w = Math.round(CC.clamp(w, 24, Math.max(24, picRoom(img))));
    img.style.width = w + 'px'; img.style.height = 'auto'; img.style.maxWidth = '100%';
    const p = img.closest('p.pic-l,p.pic-r'); if (p) p.style.width = w + 'px';
  };
  const picSize = (img, w) => x().step(() => sized(img, w));
  // Text can only flow beside a picture that has a paragraph to itself: take it out of its line first.
  const picOwn = (img, front) => {
    const X = x(); if (img.closest('td,th,li,.callout,.footnotes')) return null;
    let top = img; while (top.parentNode && top.parentNode !== X.body) top = top.parentNode;
    const cap = top.nodeType === 1 && top.querySelector('.cap');
    const words = (n) => n.textContent.replace(/[\s\u200b]/g, '');
    if (top.tagName === 'P' && top.querySelectorAll('img').length === 1 && words(top) === (cap ? words(cap) : '')) return top;
    if (top !== img && !/^(P|H[1-6]|DIV|BLOCKQUOTE|A|SPAN|FONT)$/.test(top.tagName) || top.tagName === 'DIV' && top.querySelector('p,table,ul,ol')) return null;
    const p = el('p'), a = img.parentNode.tagName === 'A' && img.parentNode !== top && !words(img.parentNode) ? img.parentNode : img;
    const lead = document.createRange(); lead.setStart(X.body, [...X.body.childNodes].indexOf(top)); lead.setEndBefore(a);
    const before = lead.toString().trim();
    if (before && !front) top.after(p); else top.before(p);
    p.append(a);
    if (top !== img && !words(top) && !top.querySelector('img')) top.remove();
    return p;
  };
  const bare = (n) => { for (const a of ['style', 'class']) if (n.getAttribute(a) === '') n.removeAttribute(a); };
  // 'l' and 'r': text runs beside it; 'c': in the middle; '': a line of its own; 'line': back into the text
  const picFlow = (img, side) => x().step(() => {
    Object.assign(img.style, { float: '', display: '', margin: '' }); bare(img);
    const beside = side === 'l' || side === 'r', now = img.closest('p.pic');
    const p = side === 'line' ? now : picOwn(img, beside);
    if (!p) {   // in a table, a list or a box the picture itself carries the look
      if (side === 'l') Object.assign(img.style, { float: 'left', margin: '4px 16px 8px 0' });
      if (side === 'r') Object.assign(img.style, { float: 'right', margin: '4px 0 8px 16px' });
      if (side === 'c') Object.assign(img.style, { display: 'block', margin: '8px auto' });
      return;
    }
    const room = picRoom(img), w = picWide(img);
    p.classList.remove('pic-l', 'pic-r'); p.style.width = ''; p.style.textAlign = side === 'c' ? 'center' : '';
    p.classList.toggle('pic', side !== 'line' || !!p.querySelector('.cap'));
    if (beside) { p.classList.add('pic-' + side); sized(img, w > room * 0.62 ? room * 0.45 : w); }
    bare(p);
  });
  const figId = () => CC.uid('f');
  const picCaption = async (img) => {
    const p0 = img.closest('p.pic'), old = p0 && p0.querySelector('.cap');
    if (old) { x().step(() => old.remove()); return; }
    const words = await CC.UI.prompt('Words under the picture', img.getAttribute('alt') && !/\.\w{2,4}$/.test(img.getAttribute('alt')) ? img.getAttribute('alt') : '');
    if (words == null || !img.isConnected) return;
    let ok = true;
    x().step(() => {
      const p = picOwn(img); if (!p) { ok = false; return; }
      p.classList.add('pic');
      p.append(el('span', { class: 'cap' }, CC.T.t('Figure') + ' ', el('span', { class: 'fig-n', 'data-fig': figId(), contenteditable: 'false' }, '1'), words.trim() ? ': ' + words.trim() : ''));
    });
    if (!ok) CC.toast('Inside a table, a list or a box a picture stays in its line.');
  };
  const frame = () => document.querySelector('.wimg-frame');
  // The strip's own place and caption buttons are swapped for ones that know paragraphs, captions and Undo.
  const dress = () => {
    const bar = document.querySelector('.wimg-bar'), img = chosen; if (!bar || !img || bar.querySelector('.pic-own')) return;
    const kids = [...bar.children], seps = kids.flatMap((k, i) => k.classList.contains('sep') ? [i] : []); if (seps.length < 3) return;
    const p = img.closest('p.pic'), has = (c) => !!p && p.classList.contains(c), css = img.style;
    const at = has('pic-l') || css.float === 'left' ? 'l' : has('pic-r') || css.float === 'right' ? 'r' : p && p.style.textAlign === 'center' || css.display === 'block' ? 'c' : 'line';
    const swap = (old, on, fn, title) => {
      if (!old) return;
      const b = old.cloneNode(true); b.classList.add('pic-own'); b.classList.toggle('on', on); if (title) b.title = CC.T.t(title);
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = async () => { await fn(img); if (img.isConnected) CC.WImg.pick(img); else CC.WImg.drop(); };
      old.replaceWith(b);
    };
    ['line', 'l', 'c', 'r'].forEach((s, i) => swap(kids[seps[1] + 1 + i], at === s, (g) => picFlow(g, s)));
    swap(kids[seps[2] + 3], !!(p && p.querySelector('.cap')), picCaption, 'A numbered caption under the picture (press again to remove it)');
  };
  const widthFollows = () => { const p = chosen && chosen.closest('p.pic-l,p.pic-r'), w = chosen && chosen.style.width; if (p && /px$/.test(w) && p.style.width !== w) p.style.width = w; };
  const framePlace = () => { if (!frame()) return; const w = x().root.querySelector('.w-wrap'); if (w) w.dispatchEvent(new Event('scroll')); dress(); };
  const frameSoon = () => { cancelAnimationFrame(dressing); dressing = requestAnimationFrame(framePlace); };
  const hold = (on) => { const X = x(); if (on) { X.hold(true); chosenP = chosen && chosen.closest('p.pic'); } else if (X.held) X.hold(false); };
  const picHook = (X) => {
    if (!CC.WImg || CC.WImg._own) return; CC.WImg._own = true;
    const old = CC.WImg.pick;
    CC.WImg.pick = (img) => { if (!X.body.isContentEditable) return; old(img); chosen = img; dress(); };
    const drag = () => { widthFollows(); frameSoon(); };
    document.addEventListener('mousedown', (e) => {
      const on = (s) => e.target.closest && e.target.closest(s);
      if (on('.wimg-frame')) {
        hold(true); document.addEventListener('mousemove', drag);
        document.addEventListener('mouseup', () => document.removeEventListener('mousemove', drag), { once: true, capture: true });
      } else if (!on('.wimg-bar,.modal-back,.pop,.photo')) hold(false);
    }, true);
    document.addEventListener('click', (e) => { if (frame() && e.target.closest && e.target.closest('.wimg-bar,.pop')) hold(true); }, true);
    X.root.addEventListener('keydown', (e) => { if (X.body.contains(e.target)) hold(!!frame() && (e.key === 'Backspace' || e.key === 'Delete')); }, true);
    X.root.addEventListener('beforeinput', () => hold(false), true);
    X.root.addEventListener('contextmenu', (e) => { if (e.target.tagName === 'IMG' && !X.body.isContentEditable) e.stopPropagation(); }, true);
  };
  const picClick = (e) => {
    const X = x(), ref = e.target.closest && e.target.closest('a.fig-ref');
    if (ref) {
      const n = X.body.querySelector(`.fig-n[data-fig="${CSS.escape(ref.dataset.to || '')}"]`);
      if (n) (n.closest('p') || n).scrollIntoView({ behavior: 'smooth', block: 'center' }); else CC.toast('The picture this points to is no longer here.');
    }
  };
  // Enter in a caption goes on below the picture instead of cutting the caption in two
  const capEnter = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.isComposing) return;
    const X = x(), s = getSelection(), n = s.anchorNode, cap = n && (n.nodeType === 1 ? n : n.parentNode).closest('.wbody .cap'); if (!cap) return;
    e.preventDefault(); e.stopPropagation();
    const p = cap.closest('p') || cap; let to = p.nextElementSibling;
    if (!to || !/^(P|H[1-6]|DIV)$/.test(to.tagName) || to.matches('.footnotes,.pagebreak,.pic,.toc')) X.step(() => { to = el('p', {}, el('br')); p.after(to); });
    const r = document.createRange(); r.selectNodeContents(to); r.collapse(true); s.removeAllRanges(); s.addRange(r);
  };
  const figs = () => [...x().body.querySelectorAll('.fig-n')];
  const figLabel = (n) => { const c = n.closest('.cap'); if (!c) return n.textContent; const r = document.createRange(); r.setStart(c, 0); r.setEndAfter(n); return r.toString().trim(); };
  // Called with every change: figures count from the top, and whatever points at one says its number.
  W.renumber = () => {
    const X = x(); if (!X || !X.body) return;
    if (X.held && chosenP && X.body.contains(chosenP) && !chosenP.querySelector('img')) {   // a caption goes with its picture
      chosenP.remove(); chosenP = null; if (!X.body.firstElementChild) X.body.append(el('p', {}, el('br')));
    }
    if (frame()) { widthFollows(); frameSoon(); }
    if (!X.body.querySelector('.fig-n,.fig-ref')) return;
    const by = {};
    figs().forEach((n, i) => { if (!n.dataset.fig || by[n.dataset.fig]) n.dataset.fig = figId(); by[n.dataset.fig] = n; if (n.textContent !== String(i + 1)) n.textContent = i + 1; });
    for (const a of X.body.querySelectorAll('.fig-ref')) {
      const n = by[a.dataset.to], want = n ? figLabel(n) : a.textContent.replace(/\d+$/, '?');
      if (a.textContent !== want) a.textContent = want;
      if (a.classList.contains('lost') !== !n) a.classList.toggle('lost', !n);
    }
  };
  const seeFigure = (e) => {
    const X = x(), list = figs(), s = getSelection(), at = s.rangeCount && X.body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
    if (!list.length) return CC.toast('No picture has a caption yet. Click a picture, then Caption.');
    if (!at) return CC.toast('Click in the text first, where the words should go.');
    CC.UI.popMenu(e.currentTarget || e.target, list.map((n) => [n.closest('.cap') ? n.closest('.cap').textContent.slice(0, 60) : n.textContent, () => {
      X.body.focus(); if (!X.body.contains(at.startContainer)) return;
      X.step(() => {
        if (at.startContainer === X.body) {
          const c = X.body.childNodes[Math.min(at.startOffset, X.body.childNodes.length - 1)];
          if (c && c.nodeType === 1) { at.selectNodeContents(c); at.collapse(false); }
        }
        at.deleteContents();
        const c = at.startContainer, box = (c.nodeType === 1 ? c : c.parentNode).closest('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,div'), r = document.createRange();
        const side = (to) => { r.selectNodeContents(box); if (to) r.setEnd(at.startContainer, at.startOffset); else r.setStart(at.startContainer, at.startOffset); return r.toString(); };
        const before = side(true), after = side(false), a = el('a', { class: 'fig-ref', 'data-to': n.dataset.fig, contenteditable: 'false' }, figLabel(n));
        const tail = document.createTextNode(!after ? '\u00a0' : /^[\p{L}\p{N}]/u.test(after) ? ' ' : '');
        if (!before && !after) box.querySelectorAll('br').forEach((b) => b.remove());
        at.insertNode(tail); at.insertNode(a); if (before && !/\s$/.test(before)) at.insertNode(document.createTextNode(' '));
        r.setStartAfter(tail); r.collapse(true); s.removeAllRanges(); s.addRange(r);
      });
    }]));
  };
  W.extra.insert.push((g, tb) => [g(tb('See figure…', seeFigure, 'Points to a picture by its number, and keeps the number right'))]);

  // ---------- links: click one to open, change or remove it; a typed web address becomes one ----------
  const openLink = (u) => {
    if (!/^(https?:|mailto:)/i.test(u)) return;
    if (CC.Host.kind) CC.Host.call('openLink', { url: u }).catch((e) => CC.toast(e.message || String(e)));
    else window.open(u, '_blank', 'noopener');
  };
  const overLink = (a) => { const s = getSelection(), r = document.createRange(); r.selectNodeContents(a); s.removeAllRanges(); s.addRange(r); };
  const linkMenu = (e) => {
    const a = e.target.closest && e.target.closest('a[href]'), s = getSelection();
    if (!a || !x().body.contains(a) || (s && !s.isCollapsed)) return;
    const u = a.getAttribute('href') || '';
    if (!/^(https?:|mailto:)/i.test(u)) return;
    e.preventDefault();
    const may = x().body.isContentEditable;
    CC.UI.popMenu({ clientX: e.clientX, clientY: e.clientY + 10 }, [
      ['Open the link', () => openLink(u)],
      ['Copy the address', async () => CC.toast((await CC.Lucky.copyText(u)) ? 'Address copied.' : u)],
      ...(may ? [null, ['Change the address…', async () => {
        let to = await CC.UI.prompt('Link address', u);
        if (!to || !to.trim() || !a.isConnected) return;
        to = to.trim(); if (!/^[a-z]+:/i.test(to)) to = (to.includes('@') && !to.includes('/') ? 'mailto:' : 'https://') + to;
        if (!/^(https?:|mailto:)/i.test(to)) return CC.toast('Only web and mail addresses can be links.');
        overLink(a); x().ex('createLink', to);
      }], ['Remove the link', () => { overLink(a); x().ex('unlink'); }]] : []),
    ]);
  };
  const ADDRESS = /(?:^|[\s(\u00a0])((?:https?:\/\/|www\.)[^\s\u00a0]+)$/i;
  const autoLink = (e) => {
    if (CC.UI.prefs.autoFormat === false || e.isComposing) return;
    const br = e.inputType === 'insertParagraph';
    if (!br && !(e.inputType === 'insertText' && e.data === ' ')) return;
    const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
    let node = s.anchorNode, end = s.anchorOffset;
    const back = br ? s.getRangeAt(0).cloneRange() : null;
    if (br) {
      const b = x().currentBlock(), p = b && b.previousElementSibling; if (!p) return;
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); node = null; while (w.nextNode()) if (w.currentNode.data) node = w.currentNode;
      if (!node) return; end = node.length;
    } else { if (node.nodeType !== 3) return; end -= 1; }
    if (node.parentElement.closest('a,pre,code')) return;
    const m = node.data.slice(0, end).match(ADDRESS); if (!m) return;
    const word = m[1].replace(/[.,;:!?)\]'"’”»]+$/, '');
    if (!/^(https?:\/\/)?[^\/\s]+\.[^\/\s.]{2,}/i.test(word)) return;
    const from = end - m[1].length, tail = end - from - word.length;
    const r = document.createRange(); r.setStart(node, from); r.setEnd(node, from + word.length);
    s.removeAllRanges(); s.addRange(r);
    x().ex('createLink', /^www\./i.test(word) ? 'https://' + word : word);
    if (back) { s.removeAllRanges(); s.addRange(back); return; }
    let a = s.anchorNode; a = a && (a.nodeType === 1 ? a : a.parentElement); a = a && (a.closest('a') || a.querySelector('a'));
    const after = a && a.nextSibling;
    if (after && after.nodeType === 3) { const q = document.createRange(); q.setStart(after, Math.min(after.length, tail + 1)); q.collapse(true); s.removeAllRanges(); s.addRange(q); }
  };
  // ---------- paste only the words ----------
  W.pastePlain = async () => {
    let t = '';
    try { t = CC.Host.kind ? (await CC.Host.call('clipText', {})).text : await navigator.clipboard.readText(); }
    catch (e) { return CC.toast('Press ⇧⌘V to paste without formatting.'); }
    if (!t) return CC.toast('There are no words to paste.');
    x().body.focus(); if (CC.WSuggest && CC.WSuggest.on) CC.WSuggest.put(t); else document.execCommand('insertText', false, t);
  };

  // ---------- sections: outline, folding, moving ----------
  const HEAD = /^H[1-4]$/;
  const topOf = (n) => { const b = x().body; let e = n && n.nodeType === 1 ? n : n && n.parentElement; while (e && e.parentNode !== b) e = e.parentElement; return e; };
  // a heading and everything under it, up to the next heading of the same or a higher level (never the notes)
  const sectionOf = (h) => {
    const out = [h];
    for (let e = h.nextElementSibling; e; e = e.nextElementSibling) {
      if (e.classList.contains('footnotes') || (HEAD.test(e.tagName) && e.tagName <= h.tagName)) break;
      out.push(e);
    }
    return out;
  };
  // Which sections are closed is kept beside the document, never in it: nothing of it is saved, printed or shared.
  const shut = new Set();
  let foldCss = null;
  const drawFolds = () => {
    const X = x(); if (!X || !X.body) return;
    for (const h of [...shut]) if (h.parentNode !== X.body || !HEAD.test(h.tagName) || sectionOf(h).length < 2) shut.delete(h);
    if (!foldCss) { if (!shut.size) return; foldCss = document.head.appendChild(document.createElement('style')); }
    const kids = [...X.body.children], at = (e) => `.w-sheet .wbody>:nth-child(${kids.indexOf(e) + 1})`;
    const hide = new Set(); shut.forEach((h) => sectionOf(h).slice(1).forEach((e) => hide.add(e)));
    const css = (hide.size ? [...hide].map(at).join(',') + '{display:none!important}' : '') + (shut.size ? [...shut].map((h) => at(h) + '::after').join(',') + '{content:" ⋯";color:#8a8f98}' : '');
    if (foldCss.textContent !== css) foldCss.textContent = css;
  };
  const openAt = (node) => { const t = topOf(node); let hit = false; if (t) for (const h of [...shut]) if (h !== t && sectionOf(h).includes(t)) { shut.delete(h); hit = true; } if (hit) drawFolds(); return hit; };
  const afterFold = () => { drawFolds(); x().applyPage(); x().renderSide(); };
  W.folded = () => shut.size > 0;
  W.foldMarks = drawFolds;
  W.refold = (typed) => {
    if (!shut.size && !(foldCss && foldCss.textContent)) return;
    drawFolds();
    // words typed into a closed section open it, so nobody writes where they cannot see
    const s = getSelection(); if (typed && s.rangeCount && x().body.contains(s.anchorNode)) openAt(s.anchorNode);
  };
  W.unfolded = (fn) => { if (!foldCss || !shut.size) return fn(); foldCss.disabled = true; try { return fn(); } finally { foldCss.disabled = false; } };
  W.reveal = (node) => { if (openAt(node)) afterFold(); };
  const fold = (h) => {
    if (shut.has(h)) shut.delete(h);
    else {
      shut.add(h);
      const s = getSelection(), t = s.rangeCount && topOf(s.anchorNode);
      if (t && t !== h && sectionOf(h).includes(t)) { const r = document.createRange(); r.selectNodeContents(h); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
    }
    afterFold();
  };
  const moveSection = (h, before) => {
    const X = x(), part = sectionOf(h);
    if (part.includes(before) || part[part.length - 1].nextElementSibling === before) return false;
    X.step(() => part.forEach((e) => X.body.insertBefore(e, before)));
    afterFold();
    return true;
  };
  const headNos = () => {
    const n = [0, 0, 0], out = new Map();
    if (x().doc.page.headNums) x().body.querySelectorAll('h2,h3,h4').forEach((h) => { const l = +h.tagName[1] - 2; n[l]++; n.fill(0, l + 1); out.set(h, n.slice(0, l + 1).join('.')); });
    return out;
  };
  W.outline = (box, hs) => {
    const X = x(), rows = [...box.children], nos = headNos(), fixed = document.documentElement.classList.contains('share-look');
    const endOf = () => X.body.querySelector(':scope>.footnotes');
    rows.forEach((row, i) => {
      const h = hs[i], top = h.parentNode === X.body;
      row.onclick = () => { if (row._dragged) { row._dragged = false; return; } W.reveal(h); h.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      if (nos.has(h)) row.prepend(el('span', { class: 'o-no no-t' }, nos.get(h) + ' '));
      if (!top) return;
      if (sectionOf(h).length > 1) row.prepend(el('span', { class: 'o-fold', role: 'button', title: shut.has(h) ? 'Open this section' : 'Close this section', onclick: (e) => { e.stopPropagation(); fold(h); } }, shut.has(h) ? '▸' : '▾'));
      if (fixed) return;
      row.addEventListener('pointerdown', (e) => {
        if (e.button || e.target.closest('.o-fold')) return;
        const y0 = e.clientY; let on = false, to = -1;
        const move = (m) => {
          if (!on && Math.abs(m.clientY - y0) < 6) return;
          if (!on) { on = true; row._dragged = true; row.classList.add('o-drag'); }
          to = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return m.clientY < b.top + b.height / 2; });
          rows.forEach((r, k) => { r.classList.toggle('o-before', k === to); r.classList.toggle('o-after', to < 0 && k === rows.length - 1); });
        };
        const stop = (u) => {
          document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', stop); document.removeEventListener('pointercancel', stop);
          rows.forEach((r) => r.classList.remove('o-before', 'o-after', 'o-drag'));
          if (on) setTimeout(() => { row._dragged = false; }, 0);
          if (on && u.type === 'pointerup' && h.isConnected) moveSection(h, to < 0 ? endOf() : topOf(hs[to]));
        };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop);
      });
    });
  };

  // ---------- line numbers ----------
  // Every line of text on the sheet: where it starts and its number on its page. Tables, notes and lists the app builds are left out.
  const lineList = (starts) => {
    const X = x(), sheet = X.sheet, sr = sheet.getBoundingClientRect(), k = sr.width / sheet.offsetWidth || 1;
    const cs = getComputedStyle(X.body), br = X.body.getBoundingClientRect(), cols = X.doc.page.columns > 1 ? X.doc.page.columns : 1;
    const left0 = (br.left - sr.left) / k + parseFloat(cs.paddingLeft || 0), wide = br.width / k - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const gap = cols > 1 ? parseFloat(cs.columnGap) || 16 : 0, step = (wide + gap) / cols;
    const out = [], count = {};
    const add = (node, offset, r) => {
      const y = (r.top - sr.top) / k, h = r.height / k, lx = (r.left - sr.left) / k, mid = y + h / 2;
      let page = 0; while (page + 1 < starts.length && starts[page + 1].y <= mid) page++;
      count[page] = (count[page] || 0) + 1;
      out.push({ node, offset, x: lx, y, h, left: left0 + step * Math.max(0, Math.min(cols - 1, Math.floor((lx - left0 + 1) / step))), n: count[page] });
    };
    const rg = document.createRange();
    const block = (b) => {
      const inner = [...b.children].filter((c) => /^(P|DIV|UL|OL|LI|BLOCKQUOTE|PRE|H[1-6])$/.test(c.tagName));
      if (b.matches('table,.footnotes,.toc,.idx-list,.pagebreak,hr,figure')) return;
      const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let last = null, any = false;
      for (let t = tw.nextNode(); t; t = tw.nextNode()) {
        const own = t.parentElement.closest('p,div,li,blockquote,pre,h1,h2,h3,h4,h5,h6');
        if (inner.length && own !== b) continue;
        if (!t.data.trim() || t.parentElement.closest('table')) continue;
        rg.selectNodeContents(t);
        for (const r of rg.getClientRects()) {
          if (!r.width || !r.height) continue;
          const mid = r.top + r.height / 2;
          if (last && mid > last.top && mid < last.bottom) continue;           // more words on the same line
          if (last && r.bottom > last.top && r.bottom <= last.bottom + 1 && r.left > last.left) continue;   // raised words
          let lo = 0, hi = t.length - 1;
          while (lo < hi) { const m = (lo + hi) >> 1; rg.setStart(t, m); rg.setEnd(t, m + 1); const c = rg.getBoundingClientRect(); if (c.height && (c.bottom <= r.top + 1 || (c.top + c.height / 2 < r.top && c.right > r.right))) lo = m + 1; else hi = m; }
          while (lo < t.length - 1 && /\s/.test(t.data[lo])) lo++;
          add(t, lo, r); last = r; any = true;
        }
      }
      if (inner.length) inner.forEach(block);
      else if (!any && !b.textContent.trim() && !b.querySelector('img') && b.offsetHeight) { const r = b.getBoundingClientRect(); add(b, 0, { top: r.top, left: r.left, height: Math.min(r.height, 24 * k) }); }
    };
    [...X.body.children].forEach(block);
    return out;
  };
  const drawLineNums = (box, starts) => { for (const l of lineList(starts)) box.append(el('span', { class: 'w-ln no-t', style: { left: l.left - 36 + 'px', top: l.y + 'px', height: l.h + 'px', lineHeight: l.h + 'px' } }, String(l.n))); };
  // For paper: a copy of the text in which the first letter of every line carries its number.
  W.numberedCopy = () => {
    const X = x(), body = X.body; if (!X.doc.page.lineNums) return body;
    const c = X.root.classList, hid = c.contains('viewing'); if (hid) c.remove('viewing');
    try {
      return W.unfolded(() => {
        const list = lineList(X.pageStarts()), copy = body.cloneNode(true), twin = new Map();
        const pair = (a, b) => { twin.set(a, b); for (let i = 0; i < a.childNodes.length; i++) pair(a.childNodes[i], b.childNodes[i]); };
        pair(body, copy);
        for (const l of list.reverse()) {
          const n = twin.get(l.node), s = document.createElement('span'); s.className = 'ln'; s.dataset.n = l.n; s.style.setProperty('--ln', Math.round(l.left - l.x - 36) + 'px');
          if (n.nodeType !== 3) { n.prepend(s); continue; }
          const ch = n.splitText(l.offset); ch.splitText(Math.min(ch.length, ch.data.codePointAt(0) > 0xffff ? 2 : 1)); ch.replaceWith(s); s.append(ch);
        }
        return copy;
      });
    } finally { if (hid) c.add('viewing'); }
  };
  W.printBody = () => W.numberedCopy().innerHTML;

  // ---------- index ----------
  const markIndex = () => {
    const X = x(), s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
    if (!r || !X.body.contains(r.commonAncestorContainer)) return CC.toast('Select a word or a name in the text first.');
    const n = r.commonAncestorContainer, old = (n.nodeType === 1 ? n : n.parentElement).closest('.idx');
    if (old) return X.step(() => old.replaceWith(...old.childNodes));
    const word = r.toString().replace(/\s+/g, ' ').trim();
    if (!word) return CC.toast('Select a word or a name in the text first.');
    if (word.length > 80 || /^(DIV|UL|OL|TABLE|TBODY|TR)$/.test((n.nodeType === 1 ? n : n.parentElement).tagName) || (n.nodeType === 1 ? n : n.parentElement).closest('.idx-list,.toc')) return CC.toast('Pick a few words inside one paragraph.');
    X.step(() => { const e = el('span', { class: 'idx', 'data-idx': word }); e.append(r.extractContents()); r.insertNode(e); s.removeAllRanges(); const k = document.createRange(); k.selectNodeContents(e); s.addRange(k); });
    CC.toast('Marked for the index.');
  };
  const indexRows = (starts) => {
    const X = x(), sr = X.sheet.getBoundingClientRect(), k = sr.width / X.sheet.offsetWidth || 1, first = X.numSet().start, by = new Map();
    for (const e of X.body.querySelectorAll('.idx[data-idx]')) {
      const r = e.getClientRects()[0], word = e.dataset.idx.trim(); if (!r || !word) continue;
      const y = (r.top + r.height / 2 - sr.top) / k; let p = 0; while (p + 1 < starts.length && starts[p + 1].y <= y) p++;
      const key = word.toLocaleLowerCase(); if (!by.has(key)) by.set(key, { word, on: new Set() }); by.get(key).on.add(first + p);
    }
    return [...by.values()].sort((a, b) => a.word.localeCompare(b.word)).map((o) => `<p>${CC.esc(o.word)}, ${[...o.on].sort((a, b) => a - b).join(', ')}</p>`).join('');
  };
  const fillIndex = (list, starts) => {
    const rows = indexRows(starts), head = list.firstElementChild, now = [...list.children].slice(1).map((p) => p.outerHTML).join('');
    if (now === rows) return;
    while (list.lastElementChild && list.lastElementChild !== head) list.lastElementChild.remove();
    head.insertAdjacentHTML('afterend', rows);
  };
  // page numbers in the index follow the text (not while someone is writing in the list itself)
  W.freshIndex = (starts) => {
    const X = x(), s = getSelection(); if (document.documentElement.classList.contains('share-look')) return;
    for (const l of X.body.querySelectorAll('.idx-list')) if (l.firstElementChild && !(s.rangeCount && l.contains(s.anchorNode))) fillIndex(l, starts);
  };
  const makeIndex = () => {
    const X = x();
    if (!X.body.querySelector('.idx[data-idx]')) return CC.toast('Mark some words for the index first.');
    W.unfolded(() => X.step(() => {
      let l = X.body.querySelector('.idx-list');
      if (!l) { l = el('div', { class: 'idx-list' }); l.innerHTML = `<p><b>${CC.esc(CC.T.t('Index'))}</b></p>`; X.body.insertBefore(l, X.body.querySelector(':scope>.footnotes')); }
      fillIndex(l, X.pageStarts());
    }));
    X.applyPage(); const l = X.body.querySelector('.idx-list'); if (l) { W.reveal(l); l.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };
  const flip = (key, on) => { const X = x(), d = X.doc.page; if (d[key]) delete d[key]; else d[key] = on; X.applyPage(); X.ribbon(); X.renderSide(); X.changed(); };
  W.extra.insert.push((g, tb) => g(el('span', { class: 'wlab' }, 'Index'), tb('Mark word', markIndex, 'Puts the chosen words in the index; press again to take them out'), tb('Make index', makeIndex, 'Lists the marked words with their page numbers, at the end')));
  W.extra.layout.push((g, tb) => { const d = x().doc.page; return g(
    tb('1.1 Numbered headings', () => flip('headNums', true), 'Numbers headings 1, 1.1, 1.2 by themselves', d.headNums ? 'on' : ''),
    tb('Line numbers', () => flip('lineNums', true), 'A number beside every line, starting again on each page', d.lineNums ? 'on' : ''),
    tb('Word notes at page foot', () => flip('notesAt', 'page'), 'In a Word file, footnotes stand at the foot of each page instead of together at the end. A PDF keeps them at the end.', d.notesAt === 'page' ? 'on' : '')); });
  W._sec = { sectionOf, fold, moveSection, lineList, markIndex, makeIndex };

  // hooks that need the sheet: wait until Write mode has built it
  const hook = () => {
    const X = x();
    if (!X || !X.body) return setTimeout(hook, 300);
    if (X.body._w2) return; X.body._w2 = true;
    X.body.addEventListener('mouseup', () => setTimeout(brushOn, 0));
    X.body.addEventListener('click', linkMenu);
    X.body.addEventListener('click', picClick); picHook(X);
    X.body.addEventListener('keydown', capEnter);
    X.body.addEventListener('input', autoLink);
    X.root.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'g' && X.root.querySelector('.w-find')) { e.preventDefault(); e.stopPropagation(); W.findNext(e.shiftKey ? -1 : 1); } });
    X.body.addEventListener('keydown', (e) => { if (e.altKey && !e.metaKey && !e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); movePara(e.key === 'ArrowUp' ? -1 : 1); } if (e.key === 'Escape' && paint) { paint = null; X.body.classList.remove('painting'); X.ribbon(); } });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(hook, 0)); else setTimeout(hook, 0);
  W._pic = { hide: () => CC.WImg && CC.WImg.drop(), flow: picFlow, size: picSize, caption: picCaption, chosen: () => frame() ? chosen : null };
  W._t2 = { sortAZ, textToTable, tableToText, sortTable, movePara, boxPara, look, armPainter, brushOn };
})();
