'use strict';
// EPIC PDF — a DOCX opened from a file goes back into that same file.
// "Save as DOCX" used to build a whole new file from what is on the page, so a form or worksheet came back with its
// footer, page breaks and row rules a little different. Here the original package is kept as it is and only the
// paragraphs that were changed, added or taken out are rewritten in its document part. Styles, the header and footer,
// numbering, pictures and every untouched paragraph and table stay exactly as the file had them.
// Each paragraph the reader (docxin.js) makes carries data-src="mark:number": which paragraph of which file it was.
// Written for this app from the public file format (ECMA-376); no other code is used.

CC.DocxKeep = (() => {
  const K = {};
  let held = null;   // { mark, bytes } of the DOCX read last: one file at most, replaced by the next one
  // Where each DOCX was opened from is noted in the app's own storage (like the list of recent files), not inside the
  // document, so a saved or shared EPIC document never carries a folder path. The last 20 are remembered.
  let places = null;
  CC.store.onChange['docx-origins'] = () => { places = null; };   // another window noted a place: read the list again next time
  const placeOf = async (mark) => { if (!places) places = (await CC.store.get('docx-origins').catch(() => null)) || []; const p = places.find((x) => x[0] === mark); return p ? p[1] : ''; };
  K.hold = (mark, bytes, path) => {
    held = { mark, bytes };
    if (path) placeOf(mark).then(() => { places = [[mark, path], ...(places || []).filter((x) => x[0] !== mark)].slice(0, 20); return CC.store.set('docx-origins', places); }).catch(() => 0);
  };
  K.drop = () => { held = null; };

  // the original file: the one read this session, or read again from where it was (and checked to be the same file)
  const original = async (origin) => {
    if (held && held.mark === origin.mark) return held.bytes;
    const path = await placeOf(origin.mark);
    if (path && CC.Host.kind) {
      try {
        const bytes = CC.b64ToBytes(await CC.Host.call('readFile', { path }));
        if ((CC.crc32(bytes) >>> 0).toString(36) + bytes.length.toString(36) === origin.mark) { K.hold(origin.mark, bytes); return bytes; }
      } catch (e) { /* moved or gone */ }
    }
    return null;
  };

  // ---------- what a block on the page says (to tell a changed paragraph from an untouched one) ----------
  const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre';
  const isBlock = (n) => n.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE|PRE|UL|OL|TABLE|DIV|HR)$/.test(n.tagName);
  const hexOf = (c) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('').toUpperCase() : /^#[0-9a-f]{6}$/i.test(c || '') ? c.slice(1).toUpperCase() : ''; };
  // the look of one piece of text, read from what it sits inside (nearest wins)
  const lookOf = (node, block) => {
    const o = {};
    const set = (k, v) => { if (o[k] === undefined && v !== undefined && v !== '') o[k] = v; };
    for (let e = node.parentNode; e && e !== block; e = e.parentNode) {
      const t = e.tagName, st = e.style || {};
      if (t === 'B' || t === 'STRONG') set('b', true);
      if (t === 'I' || t === 'EM') set('i', true);
      if (t === 'U') set('u', true);
      if (t === 'S' || t === 'STRIKE' || t === 'DEL') set('s', true);
      if (t === 'SUP') set('va', 'superscript');
      if (t === 'SUB') set('va', 'subscript');
      if (st.fontWeight) set('b', st.fontWeight === 'bold' || +st.fontWeight >= 600);
      if (st.fontStyle) set('i', st.fontStyle === 'italic');
      if (st.color) set('color', hexOf(st.color));
      if (st.backgroundColor) set('bg', hexOf(st.backgroundColor));
      if (st.fontSize && /pt$/.test(st.fontSize)) set('size', parseFloat(st.fontSize));
      else if (st.fontSize && /px$/.test(st.fontSize)) set('size', Math.round(parseFloat(st.fontSize) * 0.75 * 2) / 2);
      if (st.fontFamily) set('font', st.fontFamily.split(',')[0].replace(/["']/g, '').trim());
      if (st.textTransform === 'uppercase') set('caps', true);
      if (st.fontVariant === 'small-caps' || st.fontVariantCaps === 'small-caps') set('small', true);
    }
    return o;
  };
  // the pieces of a block, in order: { text, look } | { br } | { img }; a block inside the block (a list in a list item) is not part of it
  const pieces = (block) => {
    const out = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) {
          if (!c.data) continue;
          // one stretch of text with one look is one piece, however the page has it cut up
          const look = lookOf(c, block), key = JSON.stringify(Object.keys(look).sort().map((k) => [k, look[k]])), prev = out[out.length - 1];
          if (prev && prev.key === key) prev.text += c.data; else out.push({ text: c.data, look, key });
        }
        else if (c.nodeType !== 1 || isBlock(c)) continue;
        else if (c.tagName === 'BR') out.push({ br: true });
        else if (c.tagName === 'IMG') out.push({ img: true });
        else walk(c);
      }
    };
    walk(block);
    while (out.length && out[out.length - 1].br) out.pop();   // the line break that only keeps an empty paragraph open
    return out;
  };
  const says = (block) => (block.style.textAlign || '') + '|' + pieces(block).map((p) => (p.br ? '\n' : p.img ? '\u0001' : p.key + p.text)).join('\u0002');
  // how a block is set out, apart from its text and its alignment (which this file can carry back)
  const frame = (e) => { const c = e.cloneNode(false); c.style.textAlign = ''; return c.tagName + '|' + c.style.cssText; };
  const tableShape = (t) => [...t.querySelectorAll('tr,td,th,col')].filter((e) => e.closest('table') === t).map((e) => e.tagName + (e.getAttribute('colspan') || '') + '/' + (e.getAttribute('rowspan') || '') + '|' + e.style.cssText).join(';');

  // ---------- writing into the file's own XML ----------
  const R_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
  const P_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
  const XMLNS = 'http://www.w3.org/XML/1998/namespace';

  K.patch = async (bytes, name, html) => {
    const was = await CC.DocxIn.read(new File([bytes], name || 'document.docx'));
    const { xml: x, ps, ns, prefix } = was.src, pre = prefix ? prefix + ':' : '';
    const kid = (e, n) => { if (!e) return null; for (const c of e.children) if (c.localName === n && c.namespaceURI === ns) return c; return null; };
    const mk = (n, attrs) => { const e = x.createElementNS(ns, pre + n); if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(ns, pre + k, v); return e; };
    // put a child where the format wants it (the order of these parts is fixed)
    const place = (parent, child, order) => {
      const at = order.indexOf(child.localName);
      for (const c of parent.children) if (order.indexOf(c.localName) > at) return parent.insertBefore(child, c);
      return parent.appendChild(child);
    };
    const setKid = (parent, n, attrs, order) => { const old = kid(parent, n); if (old) old.remove(); return attrs === null ? null : place(parent, mk(n, attrs), order); };

    const parse = (h) => new DOMParser().parseFromString('<body>' + h + '</body>', 'text/html').body;
    const then = parse(was.html), now = parse(html);
    now.querySelectorAll('.footnotes').forEach((n) => n.remove()); then.querySelectorAll('.footnotes').forEach((n) => n.remove());
    const idOf = (e) => { const v = e.getAttribute && e.getAttribute('data-src'); return v && v.startsWith(was.mark + ':') && ps[+v.slice(was.mark.length + 1)] ? +v.slice(was.mark.length + 1) : -1; };

    // words typed straight into a table cell or onto the page, outside any paragraph, become a paragraph of their own
    for (const box of [now, ...now.querySelectorAll('td,th,div.callout')]) {
      let run = null;
      for (const c of [...box.childNodes]) {
        const loose = c.nodeType === 3 ? !!c.data.trim() : c.nodeType === 1 && !isBlock(c) && c.tagName !== 'COLGROUP' && c.tagName !== 'BR';
        if (loose) { if (!run) { run = now.ownerDocument.createElement('p'); box.insertBefore(run, c); } run.appendChild(c); } else if (c.nodeType !== 3) run = null;
      }
    }

    const thenBlocks = [...then.querySelectorAll('[data-src]')].filter((e) => idOf(e) >= 0), thenById = new Map(thenBlocks.map((e) => [idOf(e), e]));
    const nowBlocks = [...now.querySelectorAll(BLOCKS)].filter((e) => !e.querySelector(BLOCKS) || e.tagName === 'LI');
    const seen = new Map();   // paragraph number → the block that still is that paragraph (a copy of it made by Enter is a new one)
    const plan = nowBlocks.map((e) => { const id = idOf(e); if (id >= 0 && !seen.has(id)) { seen.set(id, e); return { e, id }; } return { e, id: -1 }; });

    // ---------- changes this cannot carry: say which, and let the caller build the file afresh ----------
    const count = (root, sel) => root.querySelectorAll(sel).length;
    const tablesThen = [...then.querySelectorAll('table')], tablesNow = [...now.querySelectorAll('table')];
    let why = '';
    if (tablesThen.length !== tablesNow.length) why = 'A table was added or removed.';
    else if (tablesThen.some((t, i) => tableShape(t) !== tableShape(tablesNow[i]))) why = 'A table was changed (rows, columns, sizes or colours).';
    else if (count(then, 'img') !== count(now, 'img')) why = 'A picture was added or removed.';
    else if (count(then, '.pagebreak') !== count(now, '.pagebreak')) why = 'A page break was added or removed.';
    else if (count(then, 'div.callout') !== count(now, 'div.callout') || count(then, 'hr') !== count(now, 'hr')) why = 'A box or a line was added or removed.';
    else if (!seen.size && thenBlocks.length) why = 'Everything in it was replaced.';
    else {
      let at = -1;
      const orderThen = new Map(thenBlocks.map((e, i) => [idOf(e), i]));
      for (const b of plan) {
        if (b.id >= 0) {
          const o = orderThen.get(b.id), t = thenById.get(b.id);
          if (o < at) { why = 'Paragraphs were moved to another place.'; break; }
          at = o;
          if (frame(t) !== frame(b.e)) { why = t.tagName !== b.e.tagName ? 'A paragraph was turned into another kind (heading, list item or plain text).' : 'The spacing, indent or look of a paragraph was changed.'; break; }
        } else if (/^H[1-6]$/.test(b.e.tagName) || b.e.tagName === 'BLOCKQUOTE' || b.e.tagName === 'PRE') { if (pieces(b.e).length) { why = 'A heading or a quote was added.'; break; } }
        else if (b.e.tagName === 'LI' && ![...b.e.parentNode.children].some((li) => seen.get(idOf(li)) === li)) { why = 'A list was added.'; break; }
      }
    }
    if (why) return { why, page: was.page };

    // ---------- the look of new text ----------
    const textRun = (p) => { for (const r of p.getElementsByTagNameNS(ns, 'r')) if (kid(r, 't')) return r; return null; };
    const baseOf = (p) => {
      const r = textRun(p);
      if (r) return { rPr: kid(r, 'rPr'), fromMark: false };
      const m = kid(kid(p, 'pPr'), 'rPr');
      return { rPr: m, fromMark: true };
    };
    // A look the whole paragraph had (one size, one colour, one font) stays when new words arrive without it: retyping
    // or filling in a line must not drop it to the document's default. Bold, italic and underline are different:
    // taking those off is something people do on purpose, so their absence is written.
    const STAY = ['color', 'size', 'font', 'bg', 'caps', 'small'];
    const stayOf = (block) => {
      const ps2 = block ? pieces(block).filter((x) => x.text) : [];
      return new Set(STAY.filter((k) => ps2.length && ps2.every((x) => x.look[k] !== undefined && x.look[k] === ps2[0].look[k])));
    };
    const stays = new Map();   // file paragraph → the looks that stay
    const rPrFor = (base, look, stay) => {
      const gone = (k) => !base.fromMark && !(stay && stay.has(k));
      const rp = base.rPr ? base.rPr.cloneNode(true) : mk('rPr');
      if (rp.localName !== 'rPr') return mk('rPr');
      for (const n of ['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange']) { const c = kid(rp, n); if (c) c.remove(); }
      const on = (n) => { const c = kid(rp, n); return !!c && !['0', 'false', 'none', 'off'].includes(c.getAttributeNS(ns, 'val') || c.getAttribute(pre + 'val') || ''); };
      const toggle = (n, want, extra, attrs) => {
        if (want && !on(n)) setKid(rp, n, attrs || {}, R_ORDER);
        else if (!want && on(n) && !base.fromMark) { setKid(rp, n, null); for (const x2 of extra || []) setKid(rp, x2, null); }
      };
      toggle('b', look.b, ['bCs']); toggle('i', look.i, ['iCs']); toggle('strike', look.s, ['dstrike']); toggle('u', look.u, [], { val: 'single' });
      if (look.caps || gone('caps')) toggle('caps', look.caps); if (look.small || gone('small')) toggle('smallCaps', look.small);
      if (look.va) setKid(rp, 'vertAlign', { val: look.va }, R_ORDER); else if (!base.fromMark) setKid(rp, 'vertAlign', null);
      if (look.color) setKid(rp, 'color', { val: look.color }, R_ORDER); else if (gone('color')) setKid(rp, 'color', null);
      if (look.size) { setKid(rp, 'sz', { val: String(Math.round(look.size * 2)) }, R_ORDER); setKid(rp, 'szCs', { val: String(Math.round(look.size * 2)) }, R_ORDER); } else if (gone('size')) { setKid(rp, 'sz', null); setKid(rp, 'szCs', null); }
      if (look.bg) { setKid(rp, 'highlight', null); setKid(rp, 'shd', { val: 'clear', color: 'auto', fill: look.bg }, R_ORDER); } else if (gone('bg')) { setKid(rp, 'highlight', null); setKid(rp, 'shd', null); }
      const f = kid(rp, 'rFonts');
      if (look.font) {
        const nf = f || place(rp, mk('rFonts'), R_ORDER);
        for (const a of ['asciiTheme', 'hAnsiTheme', 'cstheme']) nf.removeAttributeNS(ns, a);
        nf.setAttributeNS(ns, pre + 'ascii', look.font); nf.setAttributeNS(ns, pre + 'hAnsi', look.font);
      } else if (f && gone('font')) { for (const a of ['ascii', 'hAnsi', 'cs', 'asciiTheme', 'hAnsiTheme', 'cstheme']) f.removeAttributeNS(ns, a); if (!f.attributes.length) f.remove(); }
      return rp;
    };
    const runsFor = (block, base, stay) => {
      const out = [];
      for (const pc of pieces(block)) {
        if (pc.img) continue;
        if (pc.br) { const r = mk('r'); r.appendChild(mk('br')); out.push(r); continue; }
        const r = mk('r'), rp = rPrFor(base, pc.look, stay);
        if (rp.children.length) r.appendChild(rp);
        // the reader shows a tab as a wide space and a run of spaces as space + hard spaces: put both back
        const text = pc.text.replace(/\n/g, ' ').replace(/ ( +)/g, (m) => ' '.repeat(m.length));
        text.split(' ').forEach((part, i) => {
          if (i) r.appendChild(mk('tab'));
          if (!part) return;
          const t = mk('t'); t.setAttributeNS(XMLNS, 'xml:space', 'preserve'); t.textContent = part; r.appendChild(t);
        });
        out.push(r);
      }
      return out;
    };
    // what stays in a rewritten paragraph besides its settings: pictures and shapes, and the marks other parts point at
    const keepable = (c) => {
      const n = c.localName;
      if (n === 'pPr' || /^(bookmarkStart|bookmarkEnd|commentRangeStart|commentRangeEnd|permStart|permEnd)$/.test(n)) return true;
      if (n !== 'r') return false;
      const art = ['drawing', 'pict', 'object', 'AlternateContent'].some((a) => c.getElementsByTagNameNS('*', a).length);
      if (!art) return false;
      for (const t of [...c.children]) if (t.namespaceURI === ns && /^(t|tab|br|cr|sym|noBreakHyphen|fldChar|instrText|delText)$/.test(t.localName)) t.remove();
      return true;
    };
    const rewrite = (p, block, base, stay) => {
      for (const c of [...p.children]) if (!keepable(c)) c.remove();
      const runs = runsFor(block, base, stay);
      for (const r of runs) p.appendChild(r);
      const al = { center: 'center', right: 'right', justify: 'both', left: 'left', start: 'left', end: 'right' }[block.style.textAlign];
      const t = block.getAttribute('data-src') && thenById.get(idOf(block));
      if (al && (!t || t.style.textAlign !== block.style.textAlign)) { const pPr = kid(p, 'pPr') || p.insertBefore(mk('pPr'), p.firstChild); setKid(pPr, 'jc', { val: al }, P_ORDER); }
    };
    // the same paragraph in the older copy some files keep of a text box, so both say the same
    const twin = (p) => {
      let alt = p.parentNode;
      while (alt && alt.localName !== 'AlternateContent') alt = alt.parentNode;
      if (!alt) return null;
      const choice = [...alt.children].find((c) => c.localName === 'Choice'), fall = [...alt.children].find((c) => c.localName === 'Fallback');
      if (!choice || !fall || !choice.contains(p)) return null;
      const a = [...choice.getElementsByTagNameNS(ns, 'p')], b = [...fall.getElementsByTagNameNS(ns, 'p')];
      return a.length === b.length ? b[a.indexOf(p)] : null;
    };

    // ---------- go through the page in order ----------
    const boxOf = (e) => e.closest('td,th,div.callout') || now;
    const last = new Map();   // table cell / box / page → the file paragraph placed there last
    let changed = 0, added = 0, removed = 0;
    for (let i = 0; i < plan.length; i++) {
      const { e, id } = plan[i], box = boxOf(e);
      if (id >= 0) {
        const p = ps[id];
        stays.set(p, stayOf(thenById.get(id)));
        if (says(thenById.get(id)) !== says(e)) {
          const base = baseOf(p), tw = twin(p), tb = tw && baseOf(tw);
          rewrite(p, e, base, stays.get(p)); if (tw) rewrite(tw, e, tb, stays.get(p));
          changed++;
        }
        last.set(box, p);
        continue;
      }
      if (!pieces(e).length && e.tagName !== 'LI' && !last.get(box) && !plan.slice(i + 1).some((b) => b.id >= 0 && boxOf(b.e) === box)) continue;
      // a new paragraph: set out like the one before it in the same cell or on the page (else like the next one)
      let anchor = last.get(box), before = false;
      if (!anchor) { const nx = plan.slice(i + 1).find((b) => b.id >= 0 && boxOf(b.e) === box); if (nx) { anchor = ps[nx.id]; before = true; } }
      if (!anchor && box !== now && box.tagName !== 'DIV') {
        // a cell whose own paragraphs are all gone: the new one takes the place of the cell's first paragraph in the file
        const t = box.closest('table'), ti = tablesNow.indexOf(t), cells = [...t.querySelectorAll('td,th')].filter((c) => c.closest('table') === t);
        const cellThen = ti >= 0 && [...tablesThen[ti].querySelectorAll('td,th')].filter((c) => c.closest('table') === tablesThen[ti])[cells.indexOf(box)];
        const first = cellThen && [...cellThen.querySelectorAll('[data-src]')].find((c) => c.closest('td,th') === cellThen);
        if (first) { anchor = ps[idOf(first)]; before = true; }
      }
      if (!anchor) return { why: 'Text was added where the original file has no paragraph to hold it.', page: was.page };
      const p = mk('p'), aPr = kid(anchor, 'pPr');
      if (aPr) {
        const pPr = aPr.cloneNode(true);
        for (const n of ['sectPr', 'pPrChange', 'pageBreakBefore', 'framePr']) { const c = kid(pPr, n); if (c) c.remove(); }
        if (e.tagName !== 'LI' && kid(pPr, 'numPr')) kid(pPr, 'numPr').remove();
        if (e.tagName === 'P' && seen.get(idOf(e)) && /^H[1-6]$/.test(seen.get(idOf(e)).tagName)) { const st = kid(pPr, 'pStyle'); if (st) st.remove(); }
        p.appendChild(pPr);
      }
      if (!stays.has(anchor)) { const ai = ps.indexOf(anchor); stays.set(anchor, stayOf(ai >= 0 ? thenById.get(ai) : null)); }
      stays.set(p, stays.get(anchor));
      rewrite(p, e, baseOf(anchor), stays.get(p));
      anchor.parentNode.insertBefore(p, before ? anchor : anchor.nextSibling);
      last.set(box, p);
      added++;
    }
    // paragraphs that are no longer on the page
    for (const [id] of thenById) {
      if (seen.has(id)) continue;
      const p = ps[id], par = p.parentNode;
      if (!par) continue;
      const others = [...par.children].filter((c) => c !== p && c.localName === 'p' && c.namespaceURI === ns).length;
      // a table cell has to end in a paragraph: its last one may go only when another paragraph comes right before it
      const lastInCell = par.localName === 'tc' && par.lastElementChild === p && !(p.previousElementSibling && p.previousElementSibling.localName === 'p');
      if (kid(kid(p, 'pPr'), 'sectPr') || !others || lastInCell) { for (const c of [...p.children]) if (!keepable(c)) c.remove(); } else p.remove();
      removed++;
    }
    if (!changed && !added && !removed) return { data: bytes, changed, added, removed, page: was.page };
    let text = new XMLSerializer().serializeToString(x).replace(/^<\?xml[^>]*\?>\s*/, '');
    text = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + text;
    return { data: await CC.I.rezip(bytes, { [was.src.main]: CC.utf8(text) }), changed, added, removed, page: was.page };
  };

  // origin: what writer.js noted when the DOCX was opened. → { data, changed, added, removed, page } or { why }
  K.save = async (origin, html) => {
    const bytes = await original(origin);
    if (!bytes) return { why: (await placeOf(origin.mark)) ? 'The original file is no longer where it was, or it has been changed since.' : 'The original file is not at hand any more. Open it again from where it is kept.' };
    try { return await K.patch(bytes, origin.name, html); } catch (e) { console.error(e); return { why: 'The original file could not be read again.' }; }
  };
  return K;
})();
