'use strict';
// Pages and the document as a whole: the always-visible page strip (add, duplicate, delete,
// rotate, reorder, multi-select), insert / merge / split / extract, visual crop, bookmarks,
// headers & footers, page numbers and Bates numbers, table of contents, page backgrounds,
// metadata, attachments, duplicate-page finder, version history and recent files.

CC.Docs = (() => {
  const D = { sel: new Set(), collapsed: false };
  const E = () => CC.E;
  const H = () => CC.UI.h;
  const el = CC.el;

  // ---------- selection of pages ----------
  D.selected = () => {
    const ed = E(), ids = [...D.sel].filter((id) => ed.pageById(id));
    return ids.length ? ed.doc.pages.filter((p) => ids.includes(p.id)) : [ed.activePage()];
  };
  const touch = () => { E().commit(); D.renderSoon(); };

  // ---------- page operations ----------
  D.add = (where = 'after') => {
    const ed = E(), cur = ed.activePage(), p = CC.newPage(cur.w, cur.h);
    const i = ed.doc.pages.indexOf(cur);
    ed.doc.pages.splice(where === 'before' ? i : i + 1, 0, p);
    D.sel.clear(); ed.commit(); ed.scrollToPage(p.id);
  };
  D.duplicate = () => {
    const ed = E(), list = D.selected();
    let last = null;
    for (const p of list.slice().reverse()) {
      p.items.forEach((n) => { n.twin = n.twin || n.id; });
      const c = CC.clone(p); c.id = CC.uid('p'); c.items.forEach((n) => (n.id = CC.uid(n.kind[0])));
      ed.doc.pages.splice(ed.doc.pages.indexOf(list[list.length - 1]) + 1, 0, c); last = last || c;
    }
    D.sel.clear(); ed.commit(); if (last) ed.scrollToPage(last.id);
    CC.toast(list.length > 1 ? `Duplicated ${list.length} pages.` : 'Page duplicated.');
  };
  D.remove = async () => {
    const ed = E(), list = D.selected();
    if (list.length > 1) {
      const ok = await H().modal(`Delete ${list.length} pages?`, el('p', { class: 'hint' }, '⌘Z / Ctrl+Z brings them back.'), [['Cancel', null], ['Delete', 'ok', 'accent']]);
      if (ok !== 'ok') return;
    }
    const first = ed.doc.pages.indexOf(list[0]);
    ed.doc.pages = ed.doc.pages.filter((p) => !list.includes(p));
    if (!ed.doc.pages.length) ed.doc.pages.push(CC.newPage(list[0].w, list[0].h));
    D.sel.clear(); ed.sel.clear();
    ed.page = ed.doc.pages[Math.min(first, ed.doc.pages.length - 1)].id;
    ed.commit(); ed.emit('select');
    CC.toast(`${list.length > 1 ? list.length + ' pages' : 'Page'} deleted. Undo brings ${list.length > 1 ? 'them' : 'it'} back.`);
  };
  // turn the whole page a quarter (content and all)
  D.rotatePage = (p, deg = 90) => {
    const W = p.w, Hh = p.h;
    for (const n of p.items) {
      const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      const [nx, ny] = deg === 90 ? [Hh - cy, cx] : [cy, W - cx];
      n.x = nx - n.w / 2; n.y = ny - n.h / 2; n.rot = (((n.rot || 0) + deg + 180) % 360 + 360) % 360 - 180;
    }
    p.w = Hh; p.h = W;
  };
  D.rotate = (deg = 90) => { D.selected().forEach((p) => D.rotatePage(p, deg)); touch(); };
  D.move = (from, to) => {
    const pages = E().doc.pages, list = D.sel.size > 1 && D.sel.has(pages[from].id) ? D.selected() : [pages[from]];
    const target = pages[to];
    const rest = pages.filter((p) => !list.includes(p));
    let at = target && !list.includes(target) ? rest.indexOf(target) + (to > from ? 1 : 0) : Math.min(to, rest.length);
    rest.splice(at, 0, ...list);
    E().doc.pages = rest; touch();
  };
  D.reverse = () => { const ed = E(); const list = D.selected(); if (list.length < 2) { ed.doc.pages.reverse(); } else { const idx = list.map((p) => ed.doc.pages.indexOf(p)); const rev = list.slice().reverse(); idx.forEach((i, k) => (ed.doc.pages[i] = rev[k])); } touch(); };
  D.selectAll = () => { E().doc.pages.forEach((p) => D.sel.add(p.id)); D.render(); };

  // ---------- insert & merge ----------
  D.pagesFromFile = async (f, doc) => {
    const n = f.name.toLowerCase();
    if (/\.pdf$/.test(n)) { if (!CC.Host.kind) throw new Error('Reading PDFs needs the desktop app.'); return CC.I.pdfPages(f, false, doc); }
    if (/\.(epic|kristal|json)$/.test(n)) {
      const d = CC.validateDoc(JSON.parse(await f.text()));
      Object.assign(doc.assets, d.assets); Object.assign(doc.fonts, d.fonts || {});
      return d.pages.map((p) => { const c = CC.clone(p); c.id = CC.uid('p'); c.items.forEach((x) => (x.id = CC.uid(x.kind[0]))); return c; });
    }
    if (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) {
      const src = await CC.blobToDataUrl(f);
      const id = await CC.I.addAsset(src, f.name, null, doc), a = doc.assets[id];
      const s = Math.min(1, 1600 / Math.max(a.w, a.h));
      const p = CC.newPage(Math.round(a.w * s), Math.round(a.h * s));
      p.name = f.name.replace(/\.[^.]+$/, '');
      p.items.push(CC.make.image({ name: p.name, asset: id, w: p.w, h: p.h }));
      return [p];
    }
    throw new Error(`Can't take pages from "${f.name}".`);
  };
  D.insertFiles = async (where = 'after') => {
    const files = await CC.pickFiles('.pdf,.epic,.kristal,image/*', true);
    if (!files.length) return;
    const ed = E();
    let at = where === 'end' ? ed.doc.pages.length : where === 'before' ? ed.doc.pages.indexOf(ed.activePage()) : ed.doc.pages.indexOf(ed.activePage()) + 1;
    CC.UI.busy('Adding pages…');
    let count = 0;
    try {
      for (const f of files) {
        const pages = await D.pagesFromFile(f, ed.doc);
        ed.doc.pages.splice(at, 0, ...pages); at += pages.length; count += pages.length;
        await CC.I.loadDocFonts(ed.doc);
      }
    } catch (e) { CC.toast(e.message, 6000); } finally { CC.UI.busy(null); }
    if (count) { ed.commit(); ed.scrollToPage(ed.doc.pages[at - 1].id); CC.toast(`Added ${count} page${count > 1 ? 's' : ''}.`); }
  };

  // ---------- extract & split ----------
  D.subDoc = (pages, title) => {
    const d = CC.newDoc(); d.title = title || E().doc.title; d.fonts = E().doc.fonts; d.meta = Object.assign({}, E().doc.meta);
    d.pages = CC.clone(pages); d.assets = E().doc.assets; d.assets = CC.pruneAssets(d);
    d.bookmarks = (E().doc.bookmarks || []).filter((b) => pages.some((p) => p.id === b.page));
    return d;
  };
  D.extract = async () => {
    const list = D.selected();
    const r = await H().modal(`Extract ${list.length} page${list.length > 1 ? 's' : ''}`, el('p', { class: 'hint' }, 'Make a new file from the selected pages (shift- or ⌘-click thumbnails in the page strip to pick several).'),
      [['Cancel', null], ['As a new design', 'doc'], ['Save as PDF', 'pdf', 'accent']]);
    if (r === 'doc') CC.UI.openDoc(D.subDoc(list, E().doc.title + ' (extract)'), null);
    if (r === 'pdf') { const bytes = await CC.X.pdfData(E().doc, list); await CC.saveOut(CC.safeName(E().doc.title) + ' (extract).pdf', bytes, 'application/pdf'); }
  };
  D.split = async () => {
    const pages = E().doc.pages;
    let mode = 'every', every = 1, ranges = '1-2, 3-' + pages.length;
    const body = el('div', {},
      H().row('Split', H().seg([['every', 'Every N pages'], ['ranges', 'By ranges'], ['bookmarks', 'At bookmarks']], mode, (v) => { mode = v; })),
      H().row('N pages', H().num(every, (v) => (every = Math.max(1, Math.round(v))), { min: 1 })),
      H().row('Ranges', el('input', { value: ranges, oninput: (e) => (ranges = e.target.value) })),
      el('p', { class: 'hint' }, 'Each part becomes its own PDF. With "At bookmarks" a new file starts at every bookmark.'));
    if (await H().modal('Split into several PDFs', body, [['Cancel', null], ['Split', 'ok', 'accent']]) !== 'ok') return;
    let parts = [];
    if (mode === 'every') for (let i = 0; i < pages.length; i += every) parts.push(pages.slice(i, i + every));
    else if (mode === 'bookmarks') {
      const starts = [...new Set((E().doc.bookmarks || []).map((b) => pages.findIndex((p) => p.id === b.page)).filter((i) => i >= 0).concat([0]))].sort((a, b) => a - b);
      starts.forEach((s, k) => parts.push(pages.slice(s, starts[k + 1] ?? pages.length)));
    } else parts = ranges.split(',').map((r) => { const m = r.trim().match(/^(\d+)\s*(?:-\s*(\d*))?$/); if (!m) return []; const a = +m[1], b = m[2] === undefined ? a : m[2] === '' ? pages.length : +m[2]; return pages.slice(a - 1, b); }).filter((x) => x.length);
    if (!parts.length) return CC.toast('Nothing to split.');
    CC.UI.busy(`Making ${parts.length} PDFs…`);
    try {
      const files = [];
      for (let i = 0; i < parts.length; i++) files.push({ name: `${CC.safeName(E().doc.title)} part ${i + 1}.pdf`, data: await CC.X.pdfData(E().doc, parts[i]), mime: 'application/pdf' });
      await CC.saveMany(CC.safeName(E().doc.title) + ' parts.zip', files);
    } finally { CC.UI.busy(null); }
  };

  // ---------- visual crop ----------
  D.crop = async () => {
    const list = D.selected(), p = list[0], doc = E().doc;
    const box = { x: 0, y: 0, w: p.w, h: p.h };
    const scale = Math.min(520 / p.w, 420 / p.h);
    const base = CC.R.pageCanvas(p, doc, scale * (window.devicePixelRatio || 1));
    const cv = el('canvas', { class: 'cropcv', width: base.width, height: base.height, style: { width: p.w * scale + 'px', height: p.h * scale + 'px' } });
    const k = base.width / p.w, cx = cv.getContext('2d');
    const info = el('div', { class: 'hint' });
    const draw = () => {
      cx.drawImage(base, 0, 0);
      cx.fillStyle = 'rgba(0,0,0,.5)';
      cx.beginPath(); cx.rect(0, 0, cv.width, cv.height); cx.rect(box.x * k, box.y * k, box.w * k, box.h * k); cx.fill('evenodd');
      cx.strokeStyle = '#f29d16'; cx.lineWidth = 2; cx.strokeRect(box.x * k, box.y * k, box.w * k, box.h * k);
      cx.fillStyle = '#f29d16';
      for (const [hx, hy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) cx.fillRect((box.x + box.w * hx) * k - 5, (box.y + box.h * hy) * k - 5, 10, 10);
      info.textContent = `Keep ${Math.round(box.w)} × ${Math.round(box.h)} (cut ${Math.round(box.x)} left, ${Math.round(box.y)} top, ${Math.round(p.w - box.x - box.w)} right, ${Math.round(p.h - box.y - box.h)} bottom)`;
    };
    let drag = null;
    const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
    cv.onpointerdown = (e) => {
      const [x, y] = pt(e), near = (a, b) => Math.abs(a - b) < 12 / scale;
      const hx = near(x, box.x) ? 0 : near(x, box.x + box.w) ? 1 : null, hy = near(y, box.y) ? 0 : near(y, box.y + box.h) ? 1 : null;
      drag = { x, y, b: Object.assign({}, box), hx, hy, move: hx == null && hy == null && x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h };
      if (!drag.move && hx == null && hy == null) drag.fresh = true;
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const [x, y] = pt(e), dx = x - drag.x, dy = y - drag.y, b = drag.b;
      if (drag.move) { box.x = CC.clamp(b.x + dx, 0, p.w - b.w); box.y = CC.clamp(b.y + dy, 0, p.h - b.h); }
      else if (drag.fresh) { box.x = CC.clamp(Math.min(drag.x, x), 0, p.w); box.y = CC.clamp(Math.min(drag.y, y), 0, p.h); box.w = Math.min(Math.abs(dx), p.w - box.x); box.h = Math.min(Math.abs(dy), p.h - box.y); }
      else {
        if (drag.hx === 0) { box.x = CC.clamp(b.x + dx, 0, b.x + b.w - 10); box.w = b.w - (box.x - b.x); } else if (drag.hx === 1) box.w = CC.clamp(b.w + dx, 10, p.w - b.x);
        if (drag.hy === 0) { box.y = CC.clamp(b.y + dy, 0, b.y + b.h - 10); box.h = b.h - (box.y - b.y); } else if (drag.hy === 1) box.h = CC.clamp(b.h + dy, 10, p.h - b.y);
      }
      draw();
    };
    cv.onpointerup = () => { drag = null; if (box.w < 10 || box.h < 10) Object.assign(box, { x: 0, y: 0, w: p.w, h: p.h }); draw(); };
    draw();
    const r = await H().modal(`Crop ${list.length > 1 ? list.length + ' pages' : 'page'}`, el('div', {}, el('p', { class: 'hint' }, 'Drag a box, or drag its corners. Everything outside is trimmed off.' + (list.length > 1 ? ' The same box is used on every selected page.' : '')), cv, info),
      [['Cancel', null], ['Reset', 'reset'], ['Crop', 'ok', 'accent']]);
    if (r === 'reset') return D.crop();
    if (r !== 'ok') return;
    for (const pg of list) {
      const fx = box.x / p.w, fy = box.y / p.h, fw = box.w / p.w, fh = box.h / p.h;
      const ox = fx * pg.w, oy = fy * pg.h;
      pg.items.forEach((n) => { n.x -= ox; n.y -= oy; });
      pg.w = Math.max(16, Math.round(fw * pg.w)); pg.h = Math.max(16, Math.round(fh * pg.h));
    }
    touch(); E().zoomFit(true);
  };

  // ---------- bookmarks ----------
  D.pageTitle = (p) => {
    if (p.name && !/ p\d+$/.test(p.name)) return p.name;
    const t = p.items.filter((n) => n.kind === 'text' && !n.hidden && n.text.trim() && n.stamp !== 'hf').sort((a, b) => b.size - a.size || a.y - b.y)[0];
    if (t) return t.text.split('\n')[0].slice(0, 70);
    const pdf = (p.pdfText || []).slice().sort((a, b) => b.size - a.size)[0];
    return pdf ? pdf.text.slice(0, 70) : `Page ${E().doc.pages.indexOf(p) + 1}`;
  };
  D.addBookmark = async (p = E().activePage()) => {
    const t = await H().prompt('Bookmark name', D.pageTitle(p));
    if (t == null) return;
    E().doc.bookmarks.push({ id: CC.uid('b'), title: t || D.pageTitle(p), page: p.id, level: 0 });
    E().commit(); CC.UI.renderPanel();
  };
  D.autoBookmarks = () => {
    const doc = E().doc;
    doc.bookmarks = doc.pages.map((p) => ({ id: CC.uid('b'), title: D.pageTitle(p), page: p.id, level: 0 }));
    E().commit(); CC.UI.renderPanel(); CC.toast(`Made ${doc.bookmarks.length} bookmarks from page titles.`);
  };
  D.bookmarksSection = () => {
    const doc = E().doc, bm = doc.bookmarks || [];
    const list = el('div', { class: 'bmlist' }, bm.map((b, i) => {
      const pg = doc.pages.findIndex((p) => p.id === b.page);
      return el('div', { class: 'bm', style: { paddingLeft: 6 + (b.level || 0) * 14 + 'px' } },
        el('button', { class: 'linky', title: 'Go to page', onclick: () => pg >= 0 && E().scrollToPage(b.page) }, b.title || '(untitled)'),
        el('small', {}, pg >= 0 ? `p${pg + 1}` : 'missing'),
        H().ibtn('text', async () => { const t = await H().prompt('Rename bookmark', b.title); if (t != null) { b.title = t; E().commit(); CC.UI.renderPanel(); } }, 'Rename'),
        H().ibtn('pages', () => { b.page = E().activePage().id; E().commit(); CC.UI.renderPanel(); }, 'Point at the current page'),
        H().ibtn('down', () => { b.level = ((b.level || 0) + 1) % 3; E().commit(); CC.UI.renderPanel(); }, 'Indent (0–2)'),
        H().ibtn('up', () => { if (i) { [bm[i - 1], bm[i]] = [bm[i], bm[i - 1]]; E().commit(); CC.UI.renderPanel(); } }, 'Move up'),
        H().ibtn('trash', () => { bm.splice(i, 1); E().commit(); CC.UI.renderPanel(); }, 'Delete'));
    }));
    return el('div', {}, bm.length ? list : el('p', { class: 'hint' }, 'No bookmarks yet. They become the clickable outline in exported PDFs.'),
      el('div', { class: 'btnrow wrap' }, H().btn('+ Bookmark this page', () => D.addBookmark(), 'small accent'), H().btn('One per page', () => D.autoBookmarks(), 'small'), H().btn('Table of contents page', () => D.toc(), 'small')));
  };

  // ---------- table of contents ----------
  D.toc = () => {
    const ed = E(), doc = ed.doc;
    const entries = (doc.bookmarks && doc.bookmarks.length ? doc.bookmarks : doc.pages.map((p) => ({ title: D.pageTitle(p), page: p.id, level: 0 })))
      .filter((b) => doc.pages.some((p) => p.id === b.page));
    const first = doc.pages[0], W = first.w, Hh = first.h, m = Math.round(W * 0.09);
    const old = doc.pages.findIndex((p) => p.toc);
    const page = CC.newPage(W, Hh); page.name = 'Contents'; page.toc = true;
    const size = Math.max(11, Math.round(W / 50));
    page.items.push(CC.make.text({ x: m, y: m, w: W - m * 2, text: 'Contents', size: size * 2.4, weight: 800, font: 'Avenir Next', name: 'Contents title' }));
    let y = m + size * 4.2;
    const pagesAfter = old >= 0 ? 0 : 1;
    for (const b of entries) {
      const num = doc.pages.findIndex((p) => p.id === b.page) + 1 + pagesAfter;
      const ind = (b.level || 0) * size * 1.6;
      const t = CC.make.text({ x: m + ind, y, w: W - m * 2 - ind - size * 4, text: b.title, size, color: '#17181d', link: '#page:' + b.page, name: 'TOC ' + b.title.slice(0, 20) });
      const n = CC.make.text({ x: W - m - size * 4, y, w: size * 4, text: String(num), size, align: 'right', color: '#6c685f', link: '#page:' + b.page, name: 'TOC page' });
      const dots = CC.make.line({ x: m + ind, y: y + size * 1.05, w: W - m * 2 - ind - size * 4.4, h: 4, strokeW: 1, stroke: '#cfc8b8', dash: true, round: true });
      page.items.push(dots, t, n);
      y += size * 1.9;
      if (y > Hh - m) break;
    }
    if (old >= 0) doc.pages.splice(old, 1, page); else doc.pages.unshift(page);
    ed.commit(); ed.scrollToPage(page.id);
    CC.toast('Contents page made — every line links to its page.');
  };

  // ---------- headers, footers, page numbers, Bates numbers ----------
  D.headerFooter = async (bates = false) => {
    const doc = E().doc, st = Object.assign({ hl: '', hc: '', hr: '', fl: '', fc: '', fr: bates ? '' : 'Page {page} of {pages}', size: 11, color: '#55514a', font: 'Helvetica Neue', margin: 28, skipFirst: false, which: 'all', range: '', prefix: 'EPIC', start: 1, digits: 6, batesPos: 'fr' }, doc.hf || {}, bates ? { bates: true } : {});
    const inp = (k, ph) => el('input', { value: st[k], placeholder: ph, oninput: (e) => (st[k] = e.target.value) });
    const body = el('div', {},
      el('p', { class: 'hint' }, 'Words in braces are filled in: {page} {pages} {date} {title} {author} {bates}. Leave a box empty for nothing there.'),
      el('h4', {}, 'Header'), el('div', { class: 'grid3' }, inp('hl', 'Left'), inp('hc', 'Centre'), inp('hr', 'Right')),
      el('h4', {}, 'Footer'), el('div', { class: 'grid3' }, inp('fl', 'Left'), inp('fc', 'Centre'), inp('fr', 'Right')),
      el('h4', {}, 'Bates numbering'),
      H().check('Add Bates numbers', st.bates, (v) => (st.bates = v)),
      el('div', { class: 'grid3' }, inp('prefix', 'Prefix'), el('input', { type: 'number', value: st.start, min: 0, oninput: (e) => (st.start = +e.target.value) }), el('input', { type: 'number', value: st.digits, min: 1, max: 12, oninput: (e) => (st.digits = +e.target.value) })),
      H().row('Bates at', H().sel([['fr', 'Bottom right'], ['fl', 'Bottom left'], ['fc', 'Bottom centre'], ['hr', 'Top right']], st.batesPos, (v) => (st.batesPos = v))),
      el('h4', {}, 'Look & pages'),
      H().row('Font', H().sel(CC.FONT_LIST.map((f) => [f, f]), st.font, (v) => (st.font = v))),
      H().row('Size', H().num(st.size, (v) => (st.size = v))), H().row('Colour', H().colorBtn(st.color, (c) => (st.color = c))),
      H().row('Margin', H().num(st.margin, (v) => (st.margin = v))),
      H().row('Pages', H().sel([['all', 'All pages'], ['sel', 'Selected pages'], ['range', 'Page range…']], st.which, (v) => (st.which = v))),
      H().row('Range', inp('range', 'e.g. 2-10')),
      H().check('Skip the first page (cover)', st.skipFirst, (v) => (st.skipFirst = v)));
    const r = await H().modal(bates ? 'Bates numbering' : 'Header, footer & page numbers', body, [['Cancel', null], ['Remove all', 'clear'], ['Apply', 'ok', 'accent']]);
    if (!r) return;
    let targets = doc.pages.slice();
    if (r === 'ok' && st.which === 'sel') targets = D.selected();
    // "5", "2-4, 7", "3-" all work now (before, anything but "a-b" quietly meant every page)
    if (r === 'ok' && st.which === 'range') {
      targets = CC.pageRange(st.range, doc.pages.length).map((i) => doc.pages[i]);
      if (!targets.length) { CC.toast(`No pages in "${st.range || ''}" — try e.g. 2-10 or 1, 3, 5.`); return; }
    }
    for (const p of doc.pages) p.items = p.items.filter((n) => n.stamp !== 'hf');
    if (r === 'clear') { delete doc.hf; touch(); return; }
    doc.hf = st;
    if (st.skipFirst) targets = targets.filter((p) => p !== doc.pages[0]);
    const date = new Date().toLocaleDateString();
    let bn = st.start;
    targets.forEach((p) => {
      const idx = doc.pages.indexOf(p) + 1;
      const bates = (st.prefix || '') + String(bn++).padStart(st.digits || 6, '0');
      // (each filled in by a function, so a title or prefix with "$&" or "$1" in it goes in as written)
      const words = { page: idx, pages: doc.pages.length, date, title: doc.meta.title || doc.title, author: doc.meta.author || '', bates };
      const fill = (t) => t.replace(/\{(page|pages|date|title|author|bates)\}/g, (_, w) => String(words[w]));
      const slots = { hl: st.hl, hc: st.hc, hr: st.hr, fl: st.fl, fc: st.fc, fr: st.fr };
      if (st.bates) slots[st.batesPos] = (slots[st.batesPos] ? slots[st.batesPos] + '   ' : '') + '{bates}';
      const k = Math.max(p.w, p.h) / 816, sz = st.size * k, mg = st.margin * k;
      for (const [slot, txt] of Object.entries(slots)) {
        if (!txt) continue;
        const top = slot[0] === 'h', al = { l: 'left', c: 'center', r: 'right' }[slot[1]];
        const w = p.w / 3 - mg;
        const x = al === 'left' ? mg : al === 'center' ? (p.w - w) / 2 : p.w - mg - w;
        const t = CC.make.text({ x, y: top ? mg * 0.6 : p.h - mg * 0.6 - sz * 1.3, w, text: fill(txt), size: sz, color: st.color, font: st.font, align: al, stamp: 'hf', name: slot.includes('b') ? 'Bates' : top ? 'Header' : 'Footer', locked: false });
        CC.R.fitText(t); p.items.push(t);
      }
    });
    touch(); CC.toast(`Added to ${targets.length} page${targets.length > 1 ? 's' : ''}.`);
  };

  // ---------- page background picture ----------
  D.background = async () => {
    const list = D.selected(), p = list[0];
    let fit = (p.bgImage && p.bgImage.fit) || 'cover', op = (p.bgImage && p.bgImage.opacity) ?? 1, which = 'sel';
    const body = el('div', {},
      H().row('Fit', H().seg([['cover', 'Fill page'], ['tile', 'Repeat']], fit, (v) => (fit = v))),
      H().row('Strength', H().slider(Math.round(op * 100), 5, 100, 1, (v) => (op = v / 100), (v) => v + '%')),
      H().row('Pages', H().seg([['sel', list.length > 1 ? `Selected (${list.length})` : 'This page'], ['all', 'Every page']], which, (v) => (which = v))));
    const r = await H().modal('Page background picture', body, [['Cancel', null], ['Remove picture', 'clear'], ['Choose picture…', 'ok', 'accent']]);
    if (!r) return;
    const targets = which === 'all' ? E().doc.pages : list;
    if (r === 'clear') { targets.forEach((x) => delete x.bgImage); touch(); return; }
    const f = await CC.pickFiles('image/*');
    if (!f[0]) return;
    const id = await CC.I.addAsset(await CC.blobToDataUrl(f[0]), f[0].name);
    targets.forEach((x) => (x.bgImage = { asset: id, fit, opacity: op }));
    touch();
  };

  // ---------- metadata ----------
  D.metaSection = () => {
    const doc = E().doc, m = doc.meta;
    const f = (k, label, ph) => H().row(label, el('input', { value: m[k] || '', placeholder: ph || '', onchange: (e) => { m[k] = e.target.value; E().commit(); } }));
    return el('div', {}, f('title', 'Title', doc.title), f('author', 'Author'), f('subject', 'Subject'), f('keywords', 'Keywords', 'comma, separated'), f('lang', 'Language', 'en'),
      el('p', { class: 'hint' }, 'Saved inside exported PDFs (Title, Author, Subject, Keywords, Language).'));
  };

  // ---------- attachments ----------
  D.attachSection = () => {
    const doc = E().doc;
    return el('div', {},
      doc.attachments.length ? el('div', {}, doc.attachments.map((a, i) => el('div', { class: 'snap' }, el('span', {}, '📎 ' + a.name, el('br'), el('small', {}, Math.max(1, Math.round(a.size / 1024)) + ' KB')),
        H().btn('Save…', () => CC.saveOut(a.name, CC.dataUrlToBytes(a.data), a.mime), 'small'),
        H().btn('×', () => { doc.attachments.splice(i, 1); E().commit(); E().emit('change'); CC.UI.renderPanel(); }, 'small')))) : el('p', { class: 'hint' }, 'Attach any files (spreadsheets, sources, contracts). They travel inside the design and inside PDFs made with "PDF (flattened)" or "PDF/A".'),
      H().btn('+ Attach files…', async () => {
        const fs = await CC.pickFiles('*/*', true);
        for (const f of fs) { if (f.size > 100e6) { CC.toast(`${f.name} is over 100 MB.`); continue; } doc.attachments.push({ id: CC.uid('f'), name: f.name, mime: f.type || 'application/octet-stream', size: f.size, data: await CC.blobToDataUrl(f) }); }
        E().commit(); E().emit('change'); CC.UI.renderPanel();
      }, 'small'));
  };

  // ---------- duplicate pages ----------
  D.findDuplicates = async () => {
    const doc = E().doc;
    await CC.R.preload(doc);
    CC.UI.busy('Comparing pages…');
    const prints = [];
    try {
      for (const p of doc.pages) {
        const c = CC.R.pageCanvas(p, doc, 24 / Math.max(p.w, p.h));
        const x = document.createElement('canvas'); x.width = 24; x.height = 24;
        const g = x.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data, v = new Float32Array(576);
        for (let i = 0; i < 576; i++) v[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
        prints.push({ p, v, ratio: p.w / p.h, text: p.items.filter((n) => n.kind === 'text').map((n) => n.text).join('|') });
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally { CC.UI.busy(null); }
    const groups = [], used = new Set();
    for (let i = 0; i < prints.length; i++) {
      if (used.has(i)) continue;
      const g = [i];
      for (let j = i + 1; j < prints.length; j++) {
        if (used.has(j) || Math.abs(prints[i].ratio - prints[j].ratio) > 0.02 || prints[i].text !== prints[j].text) continue;
        let diff = 0; for (let k = 0; k < 576; k++) diff += Math.abs(prints[i].v[k] - prints[j].v[k]);
        if (diff / 576 < 2.5) { g.push(j); used.add(j); }
      }
      if (g.length > 1) groups.push(g);
    }
    if (!groups.length) return CC.toast('No duplicate pages found ✓');
    const extra = groups.flatMap((g) => g.slice(1));
    const r = await H().modal('Duplicate pages', el('div', {}, groups.map((g) => el('p', {}, 'Pages ' + g.map((i) => i + 1).join(', ') + ' look the same.'))),
      [['Close', null], ['Select the copies', 'sel'], [`Delete ${extra.length} cop${extra.length > 1 ? 'ies' : 'y'}`, 'del', 'accent']]);
    if (r === 'sel') { D.sel = new Set(extra.map((i) => doc.pages[i].id)); D.render(); }
    if (r === 'del') { const kill = new Set(extra.map((i) => doc.pages[i])); doc.pages = doc.pages.filter((p) => !kill.has(p)); E().page = doc.pages[0].id; touch(); }
  };

  // ---------- version history (designs) & recovery ----------
  const vKey = () => 'dsnaps:' + E().doc.id;
  D.snapshot = async (label) => {
    const doc = E().doc, key = vKey(), list = (await CC.store.get(key)) || [];   // (the design in the editor can change while the list is read)
    if (!CC.UI.dirty) { clearTimeout(snapT); snapT = 0; }
    const json = JSON.stringify({ title: doc.title, pages: doc.pages, meta: doc.meta, bookmarks: doc.bookmarks, show: doc.show });
    if (list[0] && list[0].json === json) return;
    list.unshift({ t: Date.now(), label, json, pages: doc.pages.length });
    // keep 40, but never more than ~40 MB
    let size = 0; const keep = [];
    for (const s of list) { size += s.json.length; if (keep.length < 40 && size < 4e7) keep.push(s); }
    await CC.store.set(key, keep);
  };
  D.versions = async () => {
    const list = (await CC.store.get(vKey())) || [];
    const body = el('div', {}, el('p', { class: 'hint' }, 'A version is kept each time you save, every 10 minutes while you work, and whenever you press "Keep a version now". Restoring keeps the current state as a version first.'),
      H().btn('+ Keep a version now', async () => { const n = await H().prompt('Name this version', 'Version ' + new Date().toLocaleString()); if (n == null) return; await D.snapshot(n || 'Version'); CC.toast('Version kept ✓'); }, 'small accent'),
      list.length ? list.map((v, i) => el('div', { class: 'snap' }, el('span', {}, el('b', {}, v.label), el('br'), el('small', {}, `${new Date(v.t).toLocaleString()} · ${v.pages} page${v.pages > 1 ? 's' : ''}`)),
        H().btn('Restore', async () => {
          await D.snapshot('Before restoring');
          const o = JSON.parse(v.json), doc = E().doc;
          Object.assign(doc, { title: o.title, pages: o.pages, meta: o.meta || {}, bookmarks: o.bookmarks || [], show: o.show });
          E().sel.clear(); E().page = doc.pages[0].id; E().commit(); E().emit('select'); CC.shutModal();
          CC.toast('Restored ✓ — undo or "Before restoring" brings the newer state back.');
        }, 'small accent'),
        H().btn('×', async () => { list.splice(i, 1); await CC.store.set(vKey(), list); CC.shutModal(); D.versions(); }, 'small'))) : el('p', { class: 'hint' }, 'No versions yet.'));
    H().modal('Version history', body, [['Close', null]]);
  };
  // The ten-minute version: the clock starts with a change and runs once. With nothing changed there is no clock.
  let snapT = 0;
  const snapSoon = () => { if (!snapT && CC.UI.dirty) snapT = setTimeout(() => { snapT = 0; if (E() && E().doc && CC.UI.dirty) D.snapshot('Auto (every 10 minutes)').catch(() => {}); }, 600000); };

  // ---------- recent files ----------
  D.remember = async (name, path, kind = 'design') => {
    if (!path) return;
    const list = ((await CC.store.get('recent')) || []).filter((r) => r.path !== path);
    list.unshift({ name, path, kind, t: Date.now() });
    await CC.store.set('recent', list.slice(0, 15));
  };
  // a file on Home got another name, or went to the Trash
  D.moved = async (from, name, to) => {
    const list = (await CC.store.get('recent')) || [];
    if (list.some((r) => r.path === from)) await CC.store.set('recent', list.map((r) => (r.path === from ? { ...r, name, path: to } : r)));
    const pins = await D.pins();
    if (pins.some((r) => r.path === from)) await CC.store.set('pins', pins.map((r) => (r.path === from ? { ...r, name, path: to } : r)));
  };
  D.forget = async (path) => {
    const list = (await CC.store.get('recent')) || [];
    if (list.some((r) => r.path === path)) await CC.store.set('recent', list.filter((r) => r.path !== path));
    const pins = await D.pins();
    if (pins.some((r) => r.path === path)) await CC.store.set('pins', pins.filter((r) => r.path !== path));
  };
  // files kept at the top of Home: [{ name, path, t }]. The time is only for a file that is on no other list.
  D.pins = async () => { const l = await CC.store.get('pins'); return Array.isArray(l) ? l.filter((r) => r && r.path) : []; };
  D.pin = async (r, on) => { const l = (await D.pins()).filter((x) => x.path !== r.path); if (on) l.unshift({ name: r.name, path: r.path, t: r.t || Date.now() }); await CC.store.set('pins', l.slice(0, 50)); };
  D.recent = async () => {
    const list = (await CC.store.get('recent')) || [];
    if (!CC.Host.kind) return CC.toast('Recent files are kept in the desktop app. In a browser, your last design reopens by itself.');
    const body = el('div', {}, list.length ? list.map((r) => el('button', { class: 'palette-row', onclick: async () => {
      CC.shutModal();
      try { const b64 = await CC.Host.call('readFile', { path: r.path }); const f = new File([CC.b64ToBytes(b64)], r.name); f.path = r.path; await CC.I.files([f]); } catch (e) { CC.toast('Could not open it: ' + e.message, 5000); }
    } }, el('span', {}, r.name), el('small', {}, new Date(r.t).toLocaleDateString()))) : el('p', { class: 'hint' }, 'Files you open or save will show up here.'));
    H().modal('Recent files', body, [['Clear list', async () => { await CC.store.set('recent', []); return null; }], ['Close', null]]);
  };

  // ---------- the page strip ----------
  const thumbs = new Map(); // page id → { key, canvas }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i += Math.max(1, Math.floor(s.length / 4000))) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + s.length; };
  const thumbFor = (p) => {
    const key = hash(JSON.stringify(p)) + (p.bgImage ? 'b' : '');
    let t = thumbs.get(p.id);
    if (!t || t.key !== key) { t = { key, canvas: CC.R.thumb(p, E().doc, 132, 96) }; thumbs.set(p.id, t); }
    return t.canvas;
  };
  D.thumb = (p) => thumbFor(p);
  // page pictures of the strip are kept only for designs still in memory
  D.prune = (docs) => { const live = new Set(); for (const d of docs) for (const p of d.pages || []) live.add(p.id); for (const k of [...thumbs.keys()]) if (!live.has(k)) thumbs.delete(k); };
  D.held = () => thumbs.size;
  let lastClick = -1, dragFrom = -1;
  let stripGen = 0, stripRaf = 0;   // each drawing of the strip ends the slow thumbnail loop of the one before (it may belong to another design)
  D.render = () => {
    const gen = ++stripGen;
    cancelAnimationFrame(stripRaf);   // a loop still waiting for its frame would keep the pages of the design before
    const box = CC.$('#strip');
    if (!box || !E().doc) return;
    const ed = E(), pages = ed.doc.pages, act = ed.activePage();
    for (const id of [...D.sel]) if (!ed.pageById(id)) D.sel.delete(id);
    const n = D.sel.size;
    box.classList.toggle('collapsed', D.collapsed);
    box.innerHTML = '';
    const B = (label, fn, title, cls = '') => el('button', { class: 'sbtn ' + cls, title, onclick: fn }, label);
    const bar = el('div', { class: 'strip-bar' },
      B('＋ Page', () => D.add(), 'Add a blank page after this one (⌥N)', 'accent'),
      B(['⧉', el('span', { class: 'sl' }, ' Duplicate')], () => D.duplicate(), 'Duplicate the selected page(s)'),
      B(['🗑', el('span', { class: 'sl' }, ' Delete')], () => D.remove(), 'Delete the selected page(s)'),
      B(['↻', el('span', { class: 'sl' }, ' Rotate')], () => D.rotate(90), 'Turn the selected page(s) a quarter clockwise'),
      B('Insert ▾', (e) => CC.UI.popMenu(e.currentTarget, [['Blank page before', () => D.add('before')], ['Blank page after', () => D.add('after')], null, ['Pages from files (PDF, design, pictures)…', () => D.insertFiles('after')], ['Merge files at the end…', () => D.insertFiles('end')]]), 'Insert or merge pages'),
      B('Pages ▾', (e) => CC.UI.popMenu(e.currentTarget, [['Select all pages', D.selectAll], ['Clear selection', () => { D.sel.clear(); D.render(); }], null, ['Extract selected…', D.extract], ['Split into PDFs…', D.split], ['Crop…', D.crop], ['Rotate left', () => D.rotate(-90)], ['Reverse order', D.reverse], null,
        ['Header, footer & page numbers…', () => D.headerFooter()], ['Bates numbering…', () => D.headerFooter(true)], ['Table of contents', D.toc], ['Background picture…', D.background], ['Bookmark this page', () => D.addBookmark()], ['Find duplicate pages', D.findDuplicates], ['Export selected…', () => CC.UI.exportDialog('pdf', true, D.selected())]]), 'More page tools'),
      el('span', { class: 'strip-nav' },
        B('‹', () => { const p = pages[pages.indexOf(act) - 1]; if (p) ed.scrollToPage(p.id); }, 'Previous page (PgUp)', 'nav'),
        el('span', { class: 'strip-info' }, n > 1 ? `${n} pages selected` : `Page ${pages.indexOf(act) + 1} of ${pages.length}`),
        B('›', () => { const p = pages[pages.indexOf(act) + 1]; if (p) ed.scrollToPage(p.id); }, 'Next page (PgDn)', 'nav')),
      el('span', { class: 'spacer' }),
      B(D.collapsed ? '▴ Show pages' : '▾ Hide', () => { D.collapsed = !D.collapsed; D.render(); requestAnimationFrame(() => ed.req()); }, 'Show or hide page thumbnails'));
    box.appendChild(bar);
    if (D.collapsed) return;
    const list = el('div', { class: 'strip-list' });
    pages.forEach((p, i) => {
      const card = el('div', { class: 'sthumb' + (p.id === act.id ? ' on' : '') + (D.sel.has(p.id) ? ' picked' : '') + (p.skip ? ' skipped' : ''), draggable: true, title: (p.name || `Page ${i + 1}`) + ' — click to go, shift/⌘-click to pick several, drag to reorder' },
        el('div', { class: 'sth-img' }), el('span', {}, String(i + 1)));
      card.onclick = (e) => {
        if (e.shiftKey && lastClick >= 0) { const [a, b] = [Math.min(lastClick, i), Math.max(lastClick, i)]; for (let k = a; k <= b; k++) D.sel.add(pages[k].id); }
        else if (e.metaKey || e.ctrlKey) { D.sel.has(p.id) ? D.sel.delete(p.id) : D.sel.add(p.id); if (!D.sel.has(act.id) && D.sel.size === 1 && !D.sel.has(p.id)) D.sel.add(act.id); }
        else { D.sel.clear(); lastClick = i; ed.scrollToPage(p.id); }
        if (e.shiftKey || e.metaKey || e.ctrlKey) lastClick = i;
        D.render();
      };
      card.oncontextmenu = (e) => { e.preventDefault(); if (!D.sel.has(p.id)) { D.sel.clear(); ed.page = p.id; } CC.UI.popMenu(e, [['Duplicate', D.duplicate], ['Delete', D.remove], ['Rotate right', () => D.rotate(90)], ['Rotate left', () => D.rotate(-90)], ['Crop…', D.crop], ['Extract…', D.extract], ['Bookmark', () => D.addBookmark(p)], [p.skip ? 'Show in slideshow' : 'Skip in slideshow', () => { p.skip = !p.skip; touch(); }]]); };
      card.ondragstart = (e) => { dragFrom = i; e.dataTransfer.setData('text/epic-page', String(i)); e.dataTransfer.effectAllowed = 'move'; };
      card.ondragover = (e) => { e.preventDefault(); const r = card.getBoundingClientRect(); card.classList.toggle('drop-l', e.clientX < r.left + r.width / 2); card.classList.toggle('drop-r', e.clientX >= r.left + r.width / 2); };
      card.ondragleave = () => card.classList.remove('drop-l', 'drop-r');
      card.ondrop = (e) => {
        e.preventDefault(); card.classList.remove('drop-l', 'drop-r');
        if (e.dataTransfer.files.length) { ed.page = p.id; return D.dropFiles([...e.dataTransfer.files]); }
        const from = +e.dataTransfer.getData('text/epic-page');
        if (!isFinite(from)) return;
        const r = card.getBoundingClientRect(), right = e.clientX >= r.left + r.width / 2;
        let to = i + (right ? 1 : 0); if (from < to) to--;
        if (from !== to) D.move(from, to);
      };
      list.appendChild(card);
    });
    list.appendChild(el('button', { class: 'sthumb add', title: 'Add a page at the end', onclick: () => { ed.page = pages[pages.length - 1].id; D.add(); } }, '＋'));
    box.appendChild(list);
    // draw thumbnails a few at a time so long documents stay smooth
    const cards = [...list.querySelectorAll('.sthumb:not(.add)')];
    let k = 0;
    const step = () => {
      if (gen !== stripGen || !E().doc || !E().doc.pages.includes(pages[k])) return;   // a newer strip, or another design, has taken over
      const t0 = performance.now();
      while (k < cards.length && performance.now() - t0 < 12) { const p = pages[k]; if (p) cards[k].firstChild.appendChild(thumbFor(p)); k++; }
      if (k < cards.length) stripRaf = requestAnimationFrame(step);
    };
    stripRaf = requestAnimationFrame(step);
    const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  D.dropFiles = async (files) => { const ed = E(); let at = ed.doc.pages.indexOf(ed.activePage()) + 1; for (const f of files) { try { const pages = await D.pagesFromFile(f, ed.doc); ed.doc.pages.splice(at, 0, ...pages); at += pages.length; } catch (e) { CC.toast(e.message); } } ed.commit(); };
  const stripSoon = CC.debounce(() => D.render(), 200);
  D.renderSoon = () => { snapSoon(); stripSoon(); };   // asked for after every change to the design
  // after a click on the canvas: only the highlight and the counter can have changed
  let stripSig = '';
  D.renderLight = () => {
    const box = CC.$('#strip');
    if (!box || !E().doc) return;
    const ed = E(), pages = ed.doc.pages, act = ed.activePage();
    const cards = box.querySelectorAll('.sthumb:not(.add)');
    if (D.collapsed ? !box.querySelector('.strip-bar') : cards.length !== pages.length) return D.renderSoon();
    cards.forEach((c, i) => { c.classList.toggle('on', pages[i].id === act.id); c.classList.toggle('picked', D.sel.has(pages[i].id)); });
    const info = box.querySelector('.strip-info'), n = D.sel.size;
    if (info) info.textContent = n > 1 ? `${n} pages selected` : `Page ${pages.indexOf(act) + 1} of ${pages.length}`;
    const sig = act.id + '|' + n;
    if (sig !== stripSig) { stripSig = sig; const on = box.querySelector('.sthumb.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  };

  // ---------- document panel ----------
  D.panel = () => {
    const H2 = H();
    return el('div', {}, el('h3', {}, 'Document'),
      el('div', { class: 'btnrow wrap' }, H2.btn('🕘 Versions', D.versions, 'small'), H2.btn('Recent files', D.recent, 'small'), H2.btn('Find duplicates', D.findDuplicates, 'small')),
      el('h4', {}, 'Bookmarks'), D.bookmarksSection(),
      el('h4', {}, 'Info (metadata)'), D.metaSection(),
      el('h4', {}, 'Pages'),
      el('div', { class: 'btnrow wrap' }, H2.btn('Header & footer…', () => D.headerFooter(), 'small'), H2.btn('Bates…', () => D.headerFooter(true), 'small'), H2.btn('Contents page', D.toc, 'small'), H2.btn('Background…', D.background, 'small'),
        H2.btn('Insert / merge…', () => D.insertFiles('after'), 'small'), H2.btn('Split…', D.split, 'small'), H2.btn('Extract…', D.extract, 'small'), H2.btn('Crop…', D.crop, 'small')),
      el('h4', {}, 'Attachments'), D.attachSection(),
      el('h4', {}, 'Protection'),
      el('p', { class: 'hint' }, 'Passwords and permissions are set when you export a PDF (Export → PDF → Protect).'));
  };

  return D;
})();
