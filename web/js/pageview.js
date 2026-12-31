// EPIC PDF — Page view: the written document as real, separate pages, the way the PDF (or a DOCX) comes out.
// In the desktop app the pages ARE the PDF: it is made the same way Export makes it and shown page by page.
// In a plain browser, where no PDF can be made, the sheet is cut where the pages start instead (close, not exact).
'use strict';
CC.PageView = (() => {
  const { el } = CC;
  const V = { on: false };
  let box = null, zoom = 1, kind = 'pdf', token = 0;

  // The sheet is hidden behind this view and a hidden sheet has no sizes: it is laid out for the moment of measuring.
  const measured = (x, fn) => {
    const c = x.root.classList, on = c.contains('viewing');
    c.remove('viewing');
    try { return CC.W.unfolded ? CC.W.unfolded(fn) : fn(); } finally { if (on) c.add('viewing'); }
  };
  const pagesFromPdf = async (x) => {
    const [pw, ph] = x.paperSize();
    // long documents get slightly lighter page pictures, so the view opens quickly and stays light on memory
    const guess = measured(x, () => x.pageStarts()).length, scale = guess > 60 ? 1 : guess > 25 ? 1.25 : 1.5;
    const res = await CC.Host.call('docPreview', Object.assign({ html: x.printableHTML(), w: pw, h: ph, margin: x.margin(), left: x.printLeft(), edgeLeft: x.sides().l, right: x.sides().r, scale }, x.edges()));
    return (res.pages || []).map((p) => el('div', { class: 'pv-page', style: { width: pw + 'px', height: ph + 'px' } }, el('img', { src: p.image, alt: '', draggable: 'false' })));
  };
  // Without the desktop app: one copy of the text per page, each showing only its own stretch of the sheet.
  const pagesFromSheet = (x) => {
    const [pw, ph] = x.paperSize(), { m, l: padL, r: padR } = x.sides(), body = x.body;
    const [starts, top, end, sheetCopy] = measured(x, () => [x.pageStarts(), body.offsetTop, body.offsetTop + body.offsetHeight, CC.W.numberedCopy ? CC.W.numberedCopy() : body]);
    const doc = x.doc, side = ((doc.page.num || {}).pos || 'bc');
    return starts.map((s, i) => {
      const next = i + 1 < starts.length ? starts[i + 1].y : end;
      const copy = sheetCopy.cloneNode(true);
      copy.removeAttribute('contenteditable'); copy.removeAttribute('spellcheck');
      copy.style.marginTop = -(s.y - top) + 'px';
      const label = CC.W.numLabel(i, starts.length);
      const edge = (cls, text) => (text ? el('div', { class: 'pv-edge ' + cls, style: { left: (/ l$/.test(cls) ? padL : m) + 'px', right: (/ r$/.test(cls) ? padR : m) + 'px', [cls.includes('top') ? 'top' : 'bottom']: Math.max(8, m / 2 - 8) + 'px' } }, text) : null);
      const centredTop = side === 'tc' ? [doc.page.header, label].filter(Boolean).join('   ') : doc.page.header;
      const centredBot = side === 'bc' ? [doc.page.footer, label].filter(Boolean).join('   ') : doc.page.footer;
      return el('div', { class: 'pv-page', style: { width: pw + 'px', height: ph + 'px' } },
        el('div', { class: 'pv-clip', style: { left: padL + 'px', top: m + 'px', width: pw - padL - padR + 'px', height: Math.min(ph - m * 2, Math.max(0, next - s.y)) + 'px' } }, copy),
        edge('top c', centredTop), edge('bottom c', centredBot),
        side[1] !== 'c' ? edge((side[0] === 't' ? 'top ' : 'bottom ') + side[1], label) : null);
    });
  };

  const fit = () => { if (!box) return; const [pw] = CC.W.x.paperSize(); zoom = CC.clamp((box.querySelector('.pv-pages').clientWidth - 60) / pw, 0.3, 2); applyZoom(); };
  const applyZoom = () => { if (!box) return; box.querySelector('.pv-pages').style.setProperty('--pvz', zoom); box.querySelector('.pv-zoom').textContent = Math.round(zoom * 100) + '%'; };

  const render = async () => {
    const x = CC.W.x, mine = ++token, list = box.querySelector('.pv-pages'), info = box.querySelector('.pv-info');
    list.innerHTML = ''; info.textContent = 'Laying out the pages…';
    let pages = null, exact = false;
    if (CC.Host.kind) { try { pages = await pagesFromPdf(x); exact = true; } catch (e) { pages = null; } }
    if (!pages || !pages.length) pages = pagesFromSheet(x);
    if (mine !== token || !box) return;
    pages.forEach((p, i) => list.append(el('div', { class: 'pv-slot' }, p, el('div', { class: 'pv-n' }, `Page ${i + 1} of ${pages.length}`))));
    info.textContent = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}` + (exact ? '' : ' · close to the final pages (the desktop app shows them exactly)');
    box.querySelector('.pv-note').textContent = kind === 'docx'
      ? 'A DOCX has no fixed pages. These are the same pages as the PDF; another word processor may break a line or a page in a slightly different place.'
      : exact ? 'This is the PDF itself, page by page.' : '';
    applyZoom();
  };

  V.open = async () => {
    if (V.on || !CC.W || !CC.W.x || !CC.W.x.root) return;
    V.on = true;
    const seg = (k, label) => el('button', { class: 'pv-kind' + (kind === k ? ' on' : ''), onclick: () => { kind = k; box.querySelectorAll('.pv-kind').forEach((b) => b.classList.toggle('on', b.dataset.k === k)); box.querySelector('.pv-save').textContent = k === 'docx' ? 'Save as DOCX…' : 'Save as PDF…'; render(); }, 'data-k': k }, label);
    box = el('div', { class: 'pv', tabindex: '-1' },
      el('div', { class: 'pv-bar' },
        el('b', {}, 'Page view'), el('span', { class: 'pv-seg' }, seg('pdf', 'As PDF'), seg('docx', 'As DOCX')), el('span', { class: 'pv-info' }),
        el('span', { class: 'pv-sp' }),
        el('button', { title: 'Smaller', onclick: () => { zoom = Math.max(0.3, zoom - 0.1); applyZoom(); } }, '−'), el('span', { class: 'pv-zoom' }), el('button', { title: 'Bigger', onclick: () => { zoom = Math.min(2, zoom + 0.1); applyZoom(); } }, '+'),
        el('button', { onclick: fit }, 'Fit width'), el('button', { onclick: () => { zoom = 1; applyZoom(); } }, 'Real size'),
        el('button', { class: 'pv-save', onclick: () => CC.W.exportDialog(kind) }, kind === 'docx' ? 'Save as DOCX…' : 'Save as PDF…'),
        el('button', { onclick: () => CC.W.print() }, 'Print…'),
        el('button', { class: 'accent pv-back', onclick: () => V.close() }, '✎ Back to editing')),
      el('div', { class: 'pv-note' }),
      el('div', { class: 'pv-pages' }));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); V.close(); } });
    CC.W.x.root.classList.add('viewing');
    CC.W.x.root.insertBefore(box, CC.W.x.root.querySelector('.w-status'));
    CC.W.x.ribbon();
    box.focus();
    zoom = Math.min(1, CC.clamp((box.querySelector('.pv-pages').clientWidth - 60) / CC.W.x.paperSize()[0], 0.3, 2));
    await render();
  };
  // quiet: another document is on its way in and lays out the sheet itself
  V.close = (quiet) => {
    if (!V.on) return;
    V.on = false; token++;
    if (box) box.remove(); box = null;
    CC.W.x.root.classList.remove('viewing');
    if (quiet) return;
    CC.W.x.ribbon(); CC.W.x.applyPage(); CC.W.x.body.focus();
  };
  V.toggle = () => (V.on ? V.close() : V.open());
  V.refresh = () => (V.on ? render() : null);
  return V;
})();
