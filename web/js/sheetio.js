'use strict';
// EPIC PDF — spreadsheets in and out of files: CSV and TSV, XLSX (read and written from the public file format,
// ECMA-376), tables for the clipboard, and the pages that go to the printer or into a PDF.
// The zip container is read and packed with the app's own helpers (CC.I.unzip, CC.zip, CC.I.rezip); the XML inside
// is read by the small reader below, so this file also runs without a browser (tests/sheet/run.js).

CC.SheetIO = (() => {
  const IO = {};
  const K = CC.SheetCalc, B = CC.SheetBook, { KEY, MAXR, MAXC, ERR, isErr } = K;

  // ---------- text ----------
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
  const unesc = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : NAMED[e] != null ? NAMED[e] : m)));
  // what XML may hold: no control characters, and & < > " written out
  const LISTS = 'EPIC lists';   // the hidden sheet that holds drop-down choices too long or too odd for a list in the file
  const xe = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  IO.unesc = unesc;
  // bytes of a text file → text, whatever it was saved as (the mark at the start says; without one UTF-8 is tried first)
  IO.decodeText = (u8) => {
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder('utf-8').decode(u8.subarray(3));
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { return new TextDecoder('windows-1252').decode(u8); }
  };

  // ---------- CSV and TSV ----------
  // the separator a file uses: the one that turns up most evenly in its first lines
  IO.guessDelim = (text) => {
    const head = text.slice(0, 20000).split(/\r\n|\n|\r/).slice(0, 12).filter((l) => l !== '');
    let best = ',', top = 0;
    for (const d of [',', '\t', ';', '|']) { const n = head.map((l) => { let k = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) k++; } return k; }); const min = Math.min(...n); const score = min > 0 ? min * 1000 + n.reduce((a, b) => a + b, 0) : 0; if (score > top) { top = score; best = d; } }
    return best;
  };
  IO.parseCSV = (text, delim) => {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const d = delim || IO.guessDelim(text), rows = [], n = text.length;
    let row = [], cur = '', i = 0, q = false, was = false;
    while (i < n) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; } cur += ch; i++; continue; }
      if (ch === '"' && cur === '' && !was) { q = true; was = true; i++; continue; }
      if (ch === d) { row.push(cur); cur = ''; was = false; i++; continue; }
      if (ch === '\n' || ch === '\r') { row.push(cur); rows.push(row); row = []; cur = ''; was = false; i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1; continue; }
      cur += ch; i++;
    }
    if (cur !== '' || was || row.length) { row.push(cur); rows.push(row); }
    return rows;
  };
  IO.toCSV = (rows, delim = ',') => rows.map((r) => r.map((c) => { const s = c == null ? '' : String(c); return s.includes(delim) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(delim)).join('\r\n') + (rows.length ? '\r\n' : '');
  // with the mark at the start that tells other programs the file is UTF-8
  IO.csvBytes = (text) => { const b = new TextEncoder().encode(text), out = new Uint8Array(b.length + 3); out.set([0xef, 0xbb, 0xbf]); out.set(b, 3); return out; };
  // what a sheet shows, as rows of text (the used part, or a box)
  IO.rowsOf = (book, sh, box) => {
    const u = box || CC.SheetOps.used(sh), rows = [];
    for (let r = u.r1; r <= Math.min(u.r2, sh.maxR); r++) { const row = []; let last = -1; for (let c = u.c1; c <= Math.min(u.c2, sh.maxC); c++) { const t = B.text(book, sh, r, c); row.push(t); if (t !== '') last = row.length - 1; } rows.push(box ? row : row.slice(0, last + 1)); }
    return rows;
  };
  // rows of text → a workbook; numbers and dates become real ones, "=…" becomes a formula, 007 stays text
  IO.fillSheet = (sh, rows) => {
    for (let r = 0; r < rows.length && r < MAXR; r++) for (let c = 0; c < rows[r].length && c < MAXC; c++) {
      const t = rows[r][c];
      if (t == null || t === '') continue;
      let cell;
      if (typeof t !== 'string') cell = { v: t };
      else if (t.length > 1 && t[0] === '=') { try { const ast = K.parse(t.slice(1)); cell = { v: null, f: K.toText(ast), ast }; } catch (e) { cell = { v: t }; } }
      else if (/^0\d+$/.test(t) || t.length > 15 && /^\d+$/.test(t)) cell = { v: t };
      else { const p = K.parseInput(t); cell = { v: p.v }; if (p.nf) cell.s = B.style({ nf: p.nf }); }
      sh.cells.set(r * KEY + c, cell);
    }
  };
  IO.bookFromRows = (name, rows) => { const book = B.newBook(name); IO.fillSheet(book.sheets[0], rows); B.settle(book, true); return book; };

  // ---------- a small XML reader ----------
  const ATTR = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  // h.open(name, attrs, selfClosing), h.close(name), h.text(rawText): names come without their prefix, attributes keep theirs
  IO.sax = (s, h) => {
    const n = s.length;
    let i = 0;
    while (i < n) {
      const lt = s.indexOf('<', i);
      if (lt < 0) break;
      if (lt > i && h.text) h.text(s.slice(i, lt));
      const c1 = s.charCodeAt(lt + 1);
      if (c1 === 33) {
        if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); i = e < 0 ? n : e + 3; continue; }
        if (s.startsWith('<![CDATA[', lt)) { const e = s.indexOf(']]>', lt + 9); if (h.text) h.text(s.slice(lt + 9, e < 0 ? n : e).replace(/&/g, '&amp;')); i = e < 0 ? n : e + 3; continue; }
        const e = s.indexOf('>', lt); i = e < 0 ? n : e + 1; continue;
      }
      if (c1 === 63) { const e = s.indexOf('?>', lt); i = e < 0 ? n : e + 2; continue; }
      let gt = s.indexOf('>', lt);
      if (gt < 0) break;
      // a > inside an attribute's quotes does not end the tag: one pass over the tag, minding the quotes, without
      // making strings (a big sheet has hundreds of thousands of tags); a quote left open falls back to the first >
      if (c1 !== 47) {   // (a closing tag holds no quotes)
        let q = 0, j = lt + 1, end = -1;
        for (; j < n; j++) { const c = s.charCodeAt(j); if (q) { if (c === q) q = 0; } else if (c === 34 || c === 39) q = c; else if (c === 62) { end = j; break; } }
        if (end >= 0) gt = end;
      }
      if (c1 === 47) { const full = s.slice(lt + 2, gt).trim(), k = full.indexOf(':'); if (h.close) h.close(k < 0 ? full : full.slice(k + 1)); i = gt + 1; continue; }
      const self = s.charCodeAt(gt - 1) === 47, body = s.slice(lt + 1, self ? gt - 1 : gt);
      let sp = 0;
      while (sp < body.length && body.charCodeAt(sp) > 32) sp++;
      const full = body.slice(0, sp), k = full.indexOf(':'), name = k < 0 ? full : full.slice(k + 1), a = {};
      if (sp < body.length) { ATTR.lastIndex = sp; let m; while ((m = ATTR.exec(body))) a[m[1]] = unesc(m[2] !== undefined ? m[2] : m[3]); }
      if (h.open) h.open(name, a, self);
      if (self && h.close) h.close(name);
      i = gt + 1;
    }
  };
  // the whole thing as a tree: { n: name, a: attributes, k: children, t: its own text }
  IO.xml = (s) => {
    const root = { n: '#', a: {}, k: [], t: '' }, stack = [root];
    IO.sax(s, {
      open: (n, a) => { const e = { n, a, k: [], t: '' }; stack[stack.length - 1].k.push(e); stack.push(e); },
      close: () => { if (stack.length > 1) stack.pop(); },
      text: (t) => { stack[stack.length - 1].t += unesc(t); },
    });
    return root;
  };
  const kid = (e, n) => { if (e) for (const c of e.k) if (c.n === n) return c; return null; };
  const kids = (e, n) => (e ? e.k.filter((c) => c.n === n) : []);
  const find = (e, n) => { if (!e) return null; if (e.n === n) return e; for (const c of e.k) { const f = find(c, n); if (f) return f; } return null; };
  const anyAttr = (a, tail) => { for (const k of Object.keys(a)) if (k === tail || k.endsWith(':' + tail)) return a[k]; return null; };

  // ---------- XLSX: reading ----------
  const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@' };
  const INDEXED = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');
  const THEME0 = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];
  const tinted = (hex, tint) => { if (!tint) return hex; let out = ''; for (let i = 0; i < 3; i++) { const v = parseInt(hex.slice(i * 2, i * 2 + 2), 16), w = tint < 0 ? v * (1 + tint) : v + (255 - v) * tint; out += Math.max(0, Math.min(255, Math.round(w))).toString(16).padStart(2, '0'); } return out; };
  const joinPath = (dir, target) => { if (target[0] === '/') return target.slice(1); const out = dir ? dir.split('/') : []; for (const p of target.split('/')) { if (p === '..') out.pop(); else if (p !== '.' && p !== '') out.push(p); } return out.join('/'); };
  const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
  const relsOf = async (z, part) => { const p = joinPath(dirOf(part), '_rels/' + part.slice(part.lastIndexOf('/') + 1) + '.rels'), t = z.names.includes(p) ? await z.text(p) : null, out = { id: {}, type: {} }; if (t) for (const e of kids(kid(IO.xml(t), 'Relationships'), 'Relationship')) { const tg = e.a.TargetMode === 'External' ? null : joinPath(dirOf(part), e.a.Target || ''); out.id[e.a.Id] = tg; out.type[(e.a.Type || '').split('/').pop()] = tg; } return out; };

  IO.readXLSX = async (bytes, name) => {
    const z = await CC.I.unzip(bytes);
    const read = async (p) => { try { return p && z.names.includes(p) ? await z.text(p) : null; } catch (e) { return null; } };
    let main = (await relsOf(z, '')).type.officeDocument || 'xl/workbook.xml';
    if (!z.names.includes(main)) main = z.names.find((n) => /(^|\/)workbook\.xml$/i.test(n));
    const wbText = await read(main);
    if (!wbText) throw new Error('This file has no workbook inside it. It may be damaged, or not really an XLSX file.');
    const wb = IO.xml(wbText), rels = await relsOf(z, main);
    const date1904 = (() => { const p = find(wb, 'workbookPr'); return !!p && /^(1|true)$/.test(p.a.date1904 || ''); })();

    // colours of the file's theme
    const theme = THEME0.slice();
    try {
      const tx = await read(rels.type.theme), sc = tx && find(IO.xml(tx), 'clrScheme');
      if (sc) { const order = { lt1: 0, dk1: 1, lt2: 2, dk2: 3, accent1: 4, accent2: 5, accent3: 6, accent4: 7, accent5: 8, accent6: 9, hlink: 10, folHlink: 11 }; for (const e of sc.k) { const i = order[e.n], c = e.k[0]; if (i != null && c) { const hex = c.n === 'srgbClr' ? c.a.val : c.a.lastClr; if (/^[0-9a-fA-F]{6}$/.test(hex || '')) theme[i] = hex.toUpperCase(); } } }
    } catch (e) { /* the usual colours stay */ }
    const colorOf = (e) => {
      if (!e) return null;
      let hex = null;
      if (e.a.rgb && /^[0-9a-fA-F]{6,8}$/.test(e.a.rgb)) hex = e.a.rgb.slice(-6);
      else if (e.a.theme != null && theme[+e.a.theme]) hex = theme[+e.a.theme];
      else if (e.a.indexed != null && +e.a.indexed < 64) hex = INDEXED[+e.a.indexed];
      if (!hex) return null;
      return '#' + tinted(hex, parseFloat(e.a.tint) || 0).toLowerCase();
    };

    // looks; and the looks colour rules point at (dxfs)
    const looks = [undefined], dxfs = [];
    try {
      const st = await read(rels.type.styles), ss = st && kid(IO.xml(st), 'styleSheet');
      if (ss) {
        const fmts = Object.assign({}, BUILTIN);
        for (const e of kids(kid(ss, 'numFmts'), 'numFmt')) fmts[+e.a.numFmtId] = e.a.formatCode;
        const on = (e) => !!e && !/^(0|false|none)$/.test(e.a.val || '1');
        const fonts = kids(kid(ss, 'fonts'), 'font').map((f) => { const o = {}, sz = kid(f, 'sz'), col = colorOf(kid(f, 'color')); if (on(kid(f, 'b'))) o.b = true; if (on(kid(f, 'i'))) o.i = true; if (on(kid(f, 'u'))) o.u = true; if (on(kid(f, 'strike'))) o.st = true; if (sz && +sz.a.val && +sz.a.val !== 11) o.fs = +sz.a.val; if (col && col !== '#000000') o.c = col; return o; });
        const fills = kids(kid(ss, 'fills'), 'fill').map((f) => { const p = kid(f, 'patternFill'); if (!p || !p.a.patternType || p.a.patternType === 'none') return {}; const col = colorOf(kid(p, 'fgColor')) || (p.a.patternType === 'solid' ? null : colorOf(kid(p, 'bgColor'))); return col && p.a.patternType === 'solid' ? { bg: col } : {}; });
        const borders = kids(kid(ss, 'borders'), 'border').map((b) => { const o = {}; for (const [tag, key] of [['left', 'bl'], ['right', 'br'], ['top', 'bt'], ['bottom', 'bb'], ['start', 'bl'], ['end', 'br']]) { const e = kid(b, tag); if (e && e.a.style && e.a.style !== 'none') o[key] = colorOf(kid(e, 'color')) || '#000000'; } return o; });
        looks.length = 0;
        for (const x of kids(kid(ss, 'cellXfs'), 'xf')) {
          const o = Object.assign({}, fonts[+x.a.fontId || 0], fills[+x.a.fillId || 0], borders[+x.a.borderId || 0]);
          const nf = fmts[+x.a.numFmtId || 0];
          if (nf && !/^general$/i.test(nf)) o.nf = nf;
          const al = kid(x, 'alignment');
          if (al) { const h = { left: 'l', center: 'c', right: 'r', centerContinuous: 'c', justify: 'l', distributed: 'c' }[al.a.horizontal], v = { top: 't', center: 'm', distributed: 'm', justify: 'm' }[al.a.vertical]; if (h) o.al = h; if (v) o.va = v; if (/^(1|true)$/.test(al.a.wrapText || '')) o.wr = true; }
          looks.push(B.style(o));
        }
        for (const d of kids(kid(ss, 'dxfs'), 'dxf')) {
          const o = {}, f = kid(d, 'font'), p = kid(kid(d, 'fill'), 'patternFill');
          if (f) { const col = colorOf(kid(f, 'color')); if (col) o.c = col; if (on(kid(f, 'b'))) o.bold = true; }
          if (p && p.a.patternType !== 'none') { const col = colorOf(kid(p, 'bgColor')) || colorOf(kid(p, 'fgColor')); if (col) o.bg = col; }
          dxfs.push(o);
        }
      }
    } catch (e) { console.warn('xlsx styles', e); }

    // words that the cells share
    const shared = [];
    try {
      const sx = await read(rels.type.sharedStrings);
      if (sx) { let cur = null, inT = false, skip = 0; IO.sax(sx, { open: (n) => { if (n === 'si') cur = ''; else if (n === 'rPh') skip++; else if (n === 't') inT = true; }, close: (n) => { if (n === 'si') { shared.push(cur || ''); cur = null; } else if (n === 'rPh') skip--; else if (n === 't') inT = false; }, text: (t) => { if (inT && !skip && cur != null) cur += unesc(t); } }); }
    } catch (e) { console.warn('xlsx strings', e); }

    const book = B.newBook(String(name || 'Spreadsheet').replace(/\.[a-z0-9]+$/i, ''));
    book.sheets = [];
    const list = kids(kid(kid(wb, 'workbook'), 'sheets'), 'sheet');
    const helpers = [];
    for (const s of list) {
      const sh = B.newSheet(B.freeName(book, s.a.name || 'Sheet'));
      if (/hidden/i.test(s.a.state || '') && new RegExp('^' + LISTS + '( \\d+)?$').test(s.a.name || '')) helpers.push(sh);
      sh.defW = 64; sh.defH = 20;
      book.sheets.push(sh);
      let text = null;
      const part = rels.id[anyAttr(s.a, 'id')];
      try { text = await read(part); } catch (e) { text = null; }
      if (!text) continue;
      try { readSheet(sh, text, { looks, shared, date1904, dxfs }); } catch (e) { console.warn('xlsx sheet', sh.name, e); }
      try { await readCharts(z, sh, part, read); } catch (e) { console.warn('xlsx charts', sh.name, e); }
    }
    if (!book.sheets.length) book.sheets.push(B.newSheet('Sheet1'));
    // the hidden sheet of drop-down choices this writer makes (see writeXLSX): its lists go back into the rules, and it goes
    if (helpers.length) {
      const named = (src) => { const m = /^'((?:[^']|'')+)'!(.+)$/.exec(src || ''); return m && helpers.find((h) => h.name === m[1].replace(/''/g, "'")) ? { h: helpers.find((h) => h.name === m[1].replace(/''/g, "'")), box: K.parseBox(m[2]) } : null; };
      for (const sh of book.sheets) for (const v of sh.valid) {
        const at = named(v.src);
        if (!at || !at.box) continue;
        const items = [];
        for (let r = at.box.r1; r <= at.box.r2; r++) { const cell = B.get(at.h, r, at.box.c1); if (cell && cell.v != null && cell.v !== '') items.push(String(cell.v)); }
        delete v.src; v.list = items;
      }
      const keep = book.sheets.filter((s) => !helpers.includes(s));
      if (keep.length) book.sheets = keep;
    }
    const view = find(wb, 'workbookView');
    book.active = Math.max(0, Math.min(book.sheets.length - 1, view ? +view.a.activeTab || 0 : 0));
    B.settle(book, false);
    // rows a filter had hidden come back: the file does not say in a way worth trusting which rule hid them
    for (const sh of book.sheets) if (sh.filter) { sh.filtR = {}; for (const r of Object.keys(sh.hidR)) if (+r > sh.filter.r1 && +r <= sh.filter.r2) delete sh.hidR[r]; }
    return book;
  };
  const readSheet = (sh, text, env) => {
    const sharedF = {};
    let row = -1, col = -1, cur = null, grab = null, buf = '', fAttr = null, dv = null, inData = false, cfAt = '', cf = null;
    const cfRules = [];
    IO.sax(text, {
      open: (n, a) => {
        switch (n) {
          case 'c': {
            const p = a.r ? K.parseAddr(a.r) : null;
            if (p) { row = p.r; col = p.c; } else col++;
            cur = { s: +a.s || 0, t: a.t || 'n', v: null, f: null, is: null };
            break;
          }
          case 'v': grab = 'v'; buf = ''; break;
          case 'f': grab = 'f'; buf = ''; fAttr = a; break;
          case 't': if (cur) { grab = 't'; buf = ''; } break;
          case 'row': { if (a.r) row = +a.r - 1; else row++; col = -1; if (a.ht && (a.customHeight === '1' || Math.abs(+a.ht * 4 / 3 - sh.defH) > 1.5)) sh.rowH[row] = Math.max(2, Math.round(+a.ht * 4 / 3)); if (a.hidden === '1' || a.hidden === 'true') sh.hidR[row] = 1; break; }
          case 'sheetData': inData = true; break;
          case 'col': {
            const lo = Math.max(1, +a.min || 1), hi = Math.min(MAXC, +a.max || lo), w = a.width ? Math.max(4, Math.round(+a.width * 7 + 5)) : null, hid = a.hidden === '1' || a.hidden === 'true';
            if (hi - lo > 2000) { if (w && !hid) sh.defW = w; break; }
            for (let c = lo; c <= hi; c++) { if (w && w !== sh.defW) sh.colW[c - 1] = w; if (hid) sh.hidC[c - 1] = 1; }
            break;
          }
          case 'sheetFormatPr': if (+a.defaultRowHeight > 4) sh.defH = Math.round(+a.defaultRowHeight * 4 / 3); if (+a.defaultColWidth > 1) sh.defW = Math.round(+a.defaultColWidth * 7 + 5); break;
          case 'sheetView': if (a.showGridLines === '0' || a.showGridLines === 'false') sh.grid = false; break;
          case 'pane': if (/^frozen/.test(a.state || '')) sh.freeze = { r: Math.max(0, Math.round(+a.ySplit || 0)), c: Math.max(0, Math.round(+a.xSplit || 0)) }; break;
          case 'mergeCell': { const b = K.parseBox(a.ref || ''); if (b && (b.r1 !== b.r2 || b.c1 !== b.c2)) sh.merges.push(b); break; }
          case 'autoFilter': { const b = !dv && K.parseBox(a.ref || ''); if (b) sh.filter = { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2, cols: {} }; break; }
          case 'tabColor': if (a.rgb && /^[0-9a-fA-F]{6,8}$/.test(a.rgb)) sh.color = '#' + a.rgb.slice(-6).toLowerCase(); break;
          case 'dataValidation': dv = a.type === 'list' ? { sqref: a.sqref || '', f: '' } : null; break;
          // colour rules: the kinds this app has (other kinds are left out)
          case 'conditionalFormatting': cfAt = a.sqref || ''; break;
          case 'cfRule': cf = { sqref: cfAt, type: a.type, op: a.operator || '', dxf: a.dxfId, pri: +a.priority || 0, rank: a.rank, bottom: a.bottom === '1' || a.bottom === 'true', percent: a.percent === '1' || a.percent === 'true', text: a.text, f: [], cfvo: [], colors: [] }; break;
          case 'formula': if (cf) { grab = 'cf'; buf = ''; } break;
          case 'cfvo': if (cf) cf.cfvo.push(a); break;
          case 'color': if (cf && (cf.type === 'colorScale' || cf.type === 'dataBar')) cf.colors.push(a.rgb && /^[0-9a-fA-F]{6,8}$/.test(a.rgb) ? '#' + a.rgb.slice(-6).toLowerCase() : null); break;
          case 'formula1': if (dv) { grab = 'dv'; buf = ''; } break;
        }
      },
      text: (t) => { if (grab) buf += t; },
      close: (n) => {
        switch (n) {
          case 'v': if (cur) cur.v = unesc(buf); grab = null; break;
          case 't': if (cur && grab === 't') cur.is = (cur.is || '') + unesc(buf); grab = null; break;
          case 'f': {
            grab = null;
            if (!cur) break;
            let f = unesc(buf).replace(/_xl(?:fn|ws|l)\./g, '');
            if (fAttr && fAttr.t === 'shared' && fAttr.si != null) {
              if (f) { try { sharedF[fAttr.si] = { r: row, c: col, ast: K.parse(f) }; } catch (e) { /* kept as text below */ } }
              else { const m = sharedF[fAttr.si]; if (m) f = K.toText(K.moveAst(m.ast, row - m.r, col - m.c)); }
            }
            cur.f = f || null;
            break;
          }
          case 'c': {
            if (!cur || !inData || row < 0 || row >= MAXR || col < 0 || col >= MAXC) { cur = null; break; }
            const cell = { v: null }, look = env.looks[cur.s];
            const raw = cur.v;
            if (cur.t === 's') cell.v = raw != null ? env.shared[+raw] : null;
            else if (cur.t === 'inlineStr') cell.v = cur.is;
            else if (cur.t === 'str') cell.v = raw;
            else if (cur.t === 'b') cell.v = raw == null ? null : raw === '1' || raw === 'true';
            else if (cur.t === 'e') cell.v = raw == null ? null : K.errOf(raw) || ERR.VALUE;
            else if (cur.t === 'd') { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(raw || ''); cell.v = m ? K.serialOf(+m[1], +m[2], +m[3]) : raw; }
            else if (raw != null && raw !== '') { const x = parseFloat(raw); cell.v = isFinite(x) ? x : raw; }
            if (cell.v === '' || cell.v === undefined) cell.v = null;
            if (look) cell.s = look;
            if (env.date1904 && typeof cell.v === 'number' && look && look.nf && /^(date|time)$/.test(K.formatKind(look.nf)) && cell.v >= 0) cell.v += 1462;
            if (cur.f) cell.f = cur.f;
            if (cell.v != null || cell.f != null || cell.s) sh.cells.set(row * KEY + col, cell);
            cur = null;
            break;
          }
          case 'sheetData': inData = false; break;
          case 'formula1': if (grab === 'dv' && dv) dv.f = unesc(buf); grab = null; break;
          case 'formula': if (grab === 'cf' && cf) cf.f.push(unesc(buf)); grab = null; break;
          case 'cfRule': if (cf) cfRules.push(cf); cf = null; break;
          case 'dataValidation': {
            if (dv && dv.f) for (const ref of dv.sqref.split(/\s+/)) { const b = K.parseBox(ref); if (!b) continue; const m = /^"([\s\S]*)"$/.exec(dv.f.trim()); sh.valid.push(Object.assign(b, m ? { list: m[1].split(',').map((x) => x.trim()) } : { src: dv.f.trim().replace(/\$/g, '') })); }
            dv = null;
            break;
          }
        }
      },
    });
    // colour rules, in this app's order: a later rule wins, so the file's first (priority 1) comes last
    const lit = (f) => { const t = String(f == null ? '' : f).trim(); if (/^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(t)) return +t; const m = /^"((?:[^"]|"")*)"$/.exec(t); return m ? m[1].replace(/""/g, '"') : undefined; };
    const OPS = { greaterThan: 'gt', lessThan: 'lt', greaterThanOrEqual: 'ge', lessThanOrEqual: 'le', equal: 'eq', notEqual: 'ne', between: 'between' };
    cfRules.sort((x, y) => y.pri - x.pri);
    for (const r of cfRules) {
      const look = (env.dxfs && r.dxf != null && env.dxfs[+r.dxf]) || {};
      let rule = null;
      if (r.type === 'cellIs' && OPS[r.op]) { const a = lit(r.f[0]), b = lit(r.f[1]); if (a !== undefined && (r.op !== 'between' || b !== undefined)) rule = Object.assign({ type: OPS[r.op], a }, r.op === 'between' ? { b } : {}, look); }
      else if (r.type === 'containsText' && r.text != null) rule = Object.assign({ type: 'contains', a: r.text }, look);
      else if (r.type === 'top10' && !r.percent) rule = Object.assign({ type: r.bottom ? 'bottom' : 'top', a: Math.max(1, Math.floor(+r.rank) || 10) }, look);
      else if (r.type === 'duplicateValues') rule = Object.assign({ type: 'dup' }, look);
      else if (r.type === 'colorScale' && r.colors.length >= 2 && r.colors.every(Boolean)) rule = r.colors.length >= 3 ? { type: 'scale', lo: r.colors[0], mid: r.colors[1], hi: r.colors[2] } : { type: 'scale', lo: r.colors[0], hi: r.colors[1] };
      else if (r.type === 'dataBar') rule = { type: 'bar', color: r.colors[0] || '#5b9bd5' };
      if (!rule || (rule.type !== 'scale' && rule.type !== 'bar' && !rule.bg && !rule.c && !rule.bold)) continue;
      for (const ref of r.sqref.split(/\s+/)) { const b = K.parseBox(ref); if (b) sh.cf.push(Object.assign({}, rule, { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 })); }
    }
  };

  // ---------- XLSX: writing ----------
  const NEWER = new Set(['XLOOKUP', 'IFS', 'SWITCH', 'CONCAT', 'TEXTJOIN', 'MAXIFS', 'MINIFS', 'IFNA', 'XOR', 'DAYS']);
  const forFile = (n) => {
    switch (n.t) {
      case 'call': return Object.assign({}, n, { name: NEWER.has(n.name) ? '_xlfn.' + n.name : n.name, args: n.args.map(forFile) });
      case 'bin': return Object.assign({}, n, { a: forFile(n.a), b: forFile(n.b) });
      case 'un': case 'pct': case 'paren': return Object.assign({}, n, { x: forFile(n.x) });
    }
    return n;
  };
  const hex6 = (c) => { let m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (m) return m[1].toUpperCase(); m = /^#([0-9a-f]{3})$/i.exec(c || ''); return m ? [...m[1]].map((x) => x + x).join('').toUpperCase() : null; };
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', NSR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  // ---------- XLSX: charts ----------
  // Each chart becomes a standard chart part whose series point at the sheet's cells (with the numbers kept beside
  // them, so a program that does not recalculate still draws it), placed by a drawing over the cells it covers.
  const NSC = 'http://schemas.openxmlformats.org/drawingml/2006/chart', NSA = 'http://schemas.openxmlformats.org/drawingml/2006/main', NSX = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
  const EMU = 9525;   // in a pixel
  const sizeOf = (sh, row, i) => ((row ? sh.hidR[i] || sh.filtR[i] : sh.hidC[i]) ? 0 : (row ? sh.rowH[i] : sh.colW[i]) || (row ? sh.defH : sh.defW));
  // a place in pixels as a cell and how far into it
  const cellAt = (sh, row, px) => { let i = 0, at = 0; const max = row ? MAXR : MAXC; px = Math.max(0, px || 0); while (i < max - 1) { const s = sizeOf(sh, row, i); if (at + s > px) break; at += s; i++; } return { i, off: Math.round((px - at) * EMU) }; };
  const pxAt = (sh, row, i, off) => { let px = 0; for (let k = 0; k < i && k < (row ? MAXR : MAXC); k++) px += sizeOf(sh, row, k); return px + (+off || 0) / EMU; };
  const absRef = (sh, r1, c1, r2 = r1, c2 = c1) => `'${sh.name.replace(/'/g, "''")}'!` + [K.addr(r1, c1), K.addr(r2, c2)].map((a) => a.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2')).filter((a, i, l) => i === 0 || a !== l[0]).join(':');
  const COLORS = () => (CC.SheetChart && CC.SheetChart.COLORS) || ['#3b82c4', '#e2703a', '#3aa76d', '#9c5fd0', '#d4a017', '#2aa5b5', '#d1527a', '#7a8794'];
  const rich = (t) => `<c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>${xe(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`;
  // which cells hold the names, the labels and each series' numbers, the way the chart reads them
  const chartParts = (book, sh, ch) => {
    const b = ch.range, R2 = Math.min(b.r2, Math.max(sh.maxR, b.r1)), C2 = Math.min(b.c2, Math.max(sh.maxC, b.c1));
    const flip = !!ch.byRows, labels = !!(ch.labels || ch.type === 'scatter');
    // in the chart's own terms: "rows" run along the bottom, "cols" are the series
    const rows = [], cols = [];
    for (let r = b.r1; r <= R2; r++) if (!(sh.hidR[r] || sh.filtR[r])) rows.push(r);
    for (let c = b.c1; c <= C2; c++) if (!sh.hidC[c]) cols.push(c);
    const along = flip ? cols : rows, across = flip ? rows : cols;
    if (!along.length || !across.length) return null;
    const head = !!ch.head && along.length > 1, first = along[0], last = along[along.length - 1], lab = labels && across.length > 1 ? across[0] : null;
    const at = (a, x) => (flip ? [x, a] : [a, x]);   // [row, col] of a cell from (along, across)
    const val = (a, x) => { const [r, c] = at(a, x), cell = sh.cells.get(r * KEY + c); return cell ? B.value(book, sh, r, c) : null; };
    const txt = (a, x) => { const [r, c] = at(a, x), cell = sh.cells.get(r * KEY + c); return cell ? K.format(B.value(book, sh, r, c), cell.s && cell.s.nf) : ''; };
    const pts = along.filter((a) => !head || a !== first);
    const span = (x) => { const a1 = head ? along[1] : first, [r1, c1] = at(a1, x), [r2, c2] = at(last, x); return absRef(sh, r1, c1, r2, c2); };
    const series = [];
    for (const x of across) {
      if (x === lab) continue;
      const vals = pts.map((a) => val(a, x));
      if (!vals.some((v) => typeof v === 'number') && !(x === across[across.length - 1] && !series.length)) continue;
      series.push({ name: head ? txt(first, x) : 'Series ' + (series.length + 1), nameRef: head ? absRef(sh, ...at(first, x)) : null, ref: span(x), vals, nf: (() => { for (const a of pts) { const [r, c] = at(a, x), cell = sh.cells.get(r * KEY + c); if (cell && cell.s && cell.s.nf) return cell.s.nf; } return null; })() });
    }
    return { series, n: pts.length, cats: lab == null ? null : { ref: span(lab), texts: pts.map((a) => txt(a, lab)), vals: pts.map((a) => val(a, lab)) } };
  };
  const strCache = (list) => `<c:strCache><c:ptCount val="${list.length}"/>${list.map((t, i) => (t === '' || t == null ? '' : `<c:pt idx="${i}"><c:v>${xe(t)}</c:v></c:pt>`)).join('')}</c:strCache>`;
  const numCache = (list, nf) => `<c:numCache><c:formatCode>${xe(nf || 'General')}</c:formatCode><c:ptCount val="${list.length}"/>${list.map((v, i) => (typeof v === 'number' && isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : '')).join('')}</c:numCache>`;
  const fill = (col) => `<a:solidFill><a:srgbClr val="${hex6(col) || '3B82C4'}"/></a:solidFill>`;
  const chartXml = (book, sh, ch) => {
    const P = chartParts(book, sh, ch);
    if (!P || !P.series.length) return null;
    const t = ch.type, pal = COLORS(), round = t === 'pie' || t === 'doughnut', scatter = t === 'scatter';
    const ser = P.series.map((s, i) => {
      const col = pal[i % pal.length], tx = s.nameRef ? `<c:tx><c:strRef><c:f>${xe(s.nameRef)}</c:f>${strCache([s.name])}</c:strRef></c:tx>` : `<c:tx><c:v>${xe(s.name)}</c:v></c:tx>`;
      const sp = t === 'line' ? `<c:spPr><a:ln w="28575" cap="rnd">${fill(col)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>` : scatter ? `<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(col)}</c:spPr></c:marker>` : round ? '' : `<c:spPr>${fill(col)}</c:spPr>${t === 'area' ? '' : '<c:invertIfNegative val="0"/>'}`;
      const dpt = round ? s.vals.map((v, j) => `<c:dPt><c:idx val="${j}"/><c:bubble3D val="0"/><c:spPr>${fill(pal[j % pal.length])}<a:ln w="12700"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>`).join('') : '';
      const nums = `<c:numRef><c:f>${xe(s.ref)}</c:f>${numCache(s.vals, s.nf)}</c:numRef>`;
      if (scatter) {
        const xs = P.cats && P.cats.vals.some((v) => typeof v === 'number') ? `<c:xVal><c:numRef><c:f>${xe(P.cats.ref)}</c:f>${numCache(P.cats.vals)}</c:numRef></c:xVal>` : '';
        return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${sp}${xs}<c:yVal>${nums}</c:yVal><c:smooth val="0"/></c:ser>`;
      }
      const cat = P.cats ? `<c:cat><c:strRef><c:f>${xe(P.cats.ref)}</c:f>${strCache(P.cats.texts)}</c:strRef></c:cat>` : '';
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${tx}${sp}${dpt}${cat}<c:val>${nums}</c:val>${t === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`;
    }).join('');
    const ids = '<c:axId val="500100"/><c:axId val="500200"/>';
    let plot;
    if (t === 'column' || t === 'stacked' || t === 'bar') plot = `<c:barChart><c:barDir val="${t === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${t === 'stacked' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${t === 'stacked' ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`;
    else if (t === 'line') plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${ids}</c:lineChart>`;
    else if (t === 'area') plot = `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}${ids}</c:areaChart>`;
    else if (t === 'pie') plot = `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`;
    else if (t === 'doughnut') plot = `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
    else if (scatter) plot = `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${ids}</c:scatterChart>`;
    else return null;
    // the axis along the bottom carries the x title, the other the y title (a bar chart's numbers run along the bottom)
    const bottomTitle = ch.xTitle ? `<c:title>${rich(ch.xTitle)}</c:title>` : '', sideTitle = ch.yTitle ? `<c:title>${rich(ch.yTitle)}</c:title>` : '';
    const ax = (kind, id, cross, pos, title, grid, nf) => `<c:${kind}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${grid ? '<c:majorGridlines/>' : ''}${title}${kind === 'valAx' ? `<c:numFmt formatCode="${xe(nf || 'General')}" sourceLinked="1"/>` : ''}<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="autoZero"/>${kind === 'catAx' ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>' : `<c:crossBetween val="${scatter ? 'midCat' : 'between'}"/>`}</c:${kind}>`;
    const nf0 = P.series[0].nf;
    const axes = round ? '' : scatter ? ax('valAx', 500100, 500200, 'b', bottomTitle, false, null) + ax('valAx', 500200, 500100, 'l', sideTitle, true, nf0)
      : t === 'bar' ? ax('catAx', 500100, 500200, 'l', sideTitle, false) + ax('valAx', 500200, 500100, 'b', bottomTitle, true, nf0)
      : ax('catAx', 500100, 500200, 'b', bottomTitle, false) + ax('valAx', 500200, 500100, 'l', sideTitle, true, nf0);
    const legend = ch.legend !== false && (round || P.series.length > 1 || ch.head) ? `<c:legend><c:legendPos val="${round ? 'r' : 'b'}"/><c:overlay val="0"/></c:legend>` : '';
    return HEAD + `<c:chartSpace xmlns:c="${NSC}" xmlns:a="${NSA}" xmlns:r="${NSR}"><c:roundedCorners val="0"/><c:chart>${ch.title ? `<c:title>${rich(ch.title)}</c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'}<c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
  };
  // where a chart sits, as the cells its corners are in
  const anchorXml = (sh, ch, k, rid) => {
    const f = { c: cellAt(sh, false, ch.x), r: cellAt(sh, true, ch.y) }, t = { c: cellAt(sh, false, (ch.x || 0) + (ch.w || 480)), r: cellAt(sh, true, (ch.y || 0) + (ch.h || 300)) };
    const corner = (tag, p) => `<xdr:${tag}><xdr:col>${p.c.i}</xdr:col><xdr:colOff>${p.c.off}</xdr:colOff><xdr:row>${p.r.i}</xdr:row><xdr:rowOff>${p.r.off}</xdr:rowOff></xdr:${tag}>`;
    return `<xdr:twoCellAnchor editAs="oneCell">${corner('from', f)}${corner('to', t)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="${xe(ch.title || 'Chart ' + (k + 1))}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NSC}"><c:chart xmlns:c="${NSC}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  };

  // ---------- XLSX: reading charts ----------
  // A chart whose numbers all come from its own sheet comes back as one of this app's charts, over the same cells.
  // Kinds this app does not draw (radar, bubble, stock…) and charts fed from other sheets are left out.
  const local = (n) => n.slice(n.indexOf(':') + 1);
  const kidL = (e, n) => { if (e) for (const c of e.k) if (local(c.n) === n) return c; return null; };
  const kidsL = (e, n) => (e ? e.k.filter((c) => local(c.n) === n) : []);
  const findL = (e, n) => { if (!e) return null; if (local(e.n) === n) return e; for (const c of e.k) { const f = findL(c, n); if (f) return f; } return null; };
  const textOf = (e) => { let s = ''; const walk = (x) => { if (local(x.n) === 't') s += x.t; x.k.forEach(walk); }; if (e) walk(e); return s.trim(); };
  const refOf = (f) => { const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(String(f || '').trim()); if (!m) return null; const box = K.parseBox(m[3].replace(/\$/g, '')); return box ? { sheet: m[1] != null ? m[1].replace(/''/g, "'") : m[2], box } : null; };
  const kindOf = (e) => {
    const n = local(e.n), v = (k) => { const x = kidL(e, k); return x ? x.a.val : null; };
    if (n === 'barChart' || n === 'bar3DChart') return v('barDir') === 'bar' ? 'bar' : /stacked/i.test(v('grouping') || '') ? 'stacked' : 'column';
    return { lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', ofPieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter' }[n] || null;
  };
  const readCharts = async (z, sh, part, readText) => {
    const drawing = (await relsOf(z, part)).type.drawing, dtext = drawing && await readText(drawing);
    if (!dtext) return;
    const drels = await relsOf(z, drawing), root = findL(IO.xml(dtext), 'wsDr');
    const num = (e, k) => +((kidL(e, k) || {}).t || 0) || 0;
    for (const an of root ? root.k : []) {
      const holder = findL(an, 'graphicData'), ref = holder && findL(holder, 'chart'), cpart = ref && drels.id[anyAttr(ref.a, 'id')];
      const ctext = cpart && await readText(cpart);
      if (!ctext) continue;
      // where it sits
      const kind = local(an.n), from = kidL(an, 'from'), to = kidL(an, 'to'), ext = kidL(an, 'ext'), pos = kidL(an, 'pos');
      const fx = from ? pxAt(sh, false, num(from, 'col'), num(from, 'colOff')) : pos ? +pos.a.x / EMU : 0, fy = from ? pxAt(sh, true, num(from, 'row'), num(from, 'rowOff')) : pos ? +pos.a.y / EMU : 0;
      const tx = kind === 'twoCellAnchor' && to ? pxAt(sh, false, num(to, 'col'), num(to, 'colOff')) : fx + (ext ? +ext.a.cx / EMU : 480), ty = kind === 'twoCellAnchor' && to ? pxAt(sh, true, num(to, 'row'), num(to, 'rowOff')) : fy + (ext ? +ext.a.cy / EMU : 300);
      // what it draws
      const chart = findL(IO.xml(ctext), 'chart'), plot = kidL(chart, 'plotArea');
      const kinds = plot ? plot.k.filter((e) => /Chart$/.test(local(e.n))) : [], first = kinds[0], type = first && kindOf(first);
      if (!type) continue;
      const sers = kidsL(first, 'ser'), f = (e) => { const x = e && findL(e, 'f'); return x ? refOf(x.t) : null; };
      const names = sers.map((s) => f(kidL(s, 'tx'))), cats = sers.map((s) => f(kidL(s, 'cat') || kidL(s, 'xVal'))), vals = sers.map((s) => f(kidL(s, 'val') || kidL(s, 'yVal')));
      const all = [...names, ...cats, ...vals].filter(Boolean);
      if (!vals.length || vals.some((v) => !v) || all.some((r) => r.sheet !== sh.name)) continue;
      const box = all.reduce((u, { box: b }) => ({ r1: Math.min(u.r1, b.r1), c1: Math.min(u.c1, b.c1), r2: Math.max(u.r2, b.r2), c2: Math.max(u.c2, b.c2) }), { r1: Infinity, c1: Infinity, r2: -1, c2: -1 });
      // This app draws every column of numbers in one range. A chart that skips some, or whose series have different
      // lengths, would come back drawing numbers it never had (and save that way), so it is left out instead.
      const across = vals[0].box.r1 === vals[0].box.r2 && vals[0].box.c2 > vals[0].box.c1, line = across ? 'r' : 'c', step = across ? 'c' : 'r';
      const s0 = vals[0].box, used = new Set([...vals, ...cats].filter(Boolean).map((v) => v.box[line + '1']));
      let extra = vals.some((v) => v.box[step + '1'] !== s0[step + '1'] || v.box[step + '2'] !== s0[step + '2']);
      for (let i = box[line + '1']; !extra && i <= box[line + '2']; i++) {
        if (used.has(i)) continue;
        for (let j = s0[step + '1']; !extra && j <= s0[step + '2']; j++) { const cell = sh.cells.get((across ? i : j) * KEY + (across ? j : i)); extra = !!cell && (cell.f != null || typeof cell.v === 'number'); }
      }
      if (extra) continue;
      const v0 = vals[0].box, axTitle = (p) => { for (const a of plot.k) if (/Ax$/.test(local(a.n)) && (kidL(a, 'axPos') || {}).a && kidL(a, 'axPos').a.val === p) return textOf(kidL(a, 'title')); return ''; };
      sh.charts.push({ id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), type, range: box, x: Math.round(fx), y: Math.round(fy), w: Math.max(160, Math.round(tx - fx)), h: Math.max(110, Math.round(ty - fy)),
        title: textOf(kidL(chart, 'title')), legend: !!kidL(chart, 'legend'), xTitle: axTitle('b'), yTitle: axTitle('l'), head: names.some(Boolean), labels: cats.some(Boolean), byRows: v0.r1 === v0.r2 && v0.c2 > v0.c1 });
    }
  };

  IO.writeXLSX = async (book) => {
    // every look in use, as the file's four lists (fonts, fills, borders, formats) and the list that joins them
    const BYCODE = {}; for (const k of Object.keys(BUILTIN)) BYCODE[BUILTIN[k]] = +k;
    const fonts = ['<font><sz val="11"/><name val="Arial"/><family val="2"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], fmts = [], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    const idx = (list, x) => { let i = list.indexOf(x); if (i < 0) { list.push(x); i = list.length - 1; } return i; };
    const xfOf = new Map();
    const xf = (s) => {
      if (!s) return 0;
      let i = xfOf.get(s);
      if (i != null) return i;
      const col = hex6(s.c), bg = hex6(s.bg);
      const font = idx(fonts, `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.st ? '<strike/>' : ''}${s.u ? '<u/>' : ''}<sz val="${+s.fs || 11}"/>${col ? `<color rgb="FF${col}"/>` : ''}<name val="Arial"/><family val="2"/></font>`);
      const fill = bg ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
      const side = (tag, v) => { const h = hex6(v); return v ? `<${tag} style="thin"><color ${h ? `rgb="FF${h}"` : 'auto="1"'}/></${tag}>` : `<${tag}/>`; };
      const border = s.bl || s.br || s.bt || s.bb ? idx(borders, `<border>${side('left', s.bl)}${side('right', s.br)}${side('top', s.bt)}${side('bottom', s.bb)}<diagonal/></border>`) : 0;
      let nf = 0;
      if (s.nf && !/^general$/i.test(s.nf)) { nf = BYCODE[s.nf]; if (nf == null) nf = 164 + idx(fmts, s.nf); }
      const al = (s.al ? ` horizontal="${{ l: 'left', c: 'center', r: 'right' }[s.al] || 'general'}"` : '') + (s.va ? ` vertical="${{ t: 'top', m: 'center', b: 'bottom' }[s.va] || 'bottom'}"` : '') + (s.wr ? ' wrapText="1"' : '');
      i = idx(xfs, `<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${nf ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${al ? ` applyAlignment="1"><alignment${al}/></xf>` : '/>'}`);
      xfOf.set(s, i);
      return i;
    };
    // colour rules: each one's look goes in the file's list of rule looks (dxfs); the last rule here wins, so it is
    // written with priority 1
    const dxfs = [];
    const numOr = (x) => (typeof x === 'number' ? x : x != null && String(x).trim() !== '' && isFinite(+x) ? +x : null);
    const quoted = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
    const lit = (x) => { const n = numOr(x); return n != null ? String(n) : quoted(x); };
    const OPS = { gt: 'greaterThan', lt: 'lessThan', ge: 'greaterThanOrEqual', le: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual', between: 'between' };
    const cfXml = (sh) => sh.cf.map((r, i) => {
      const pri = sh.cf.length - i, dxf = () => { const c = hex6(r.c), bg = hex6(r.bg); return idx(dxfs, `<dxf>${c || r.bold ? `<font>${r.bold ? '<b/>' : ''}${c ? `<color rgb="FF${c}"/>` : ''}</font>` : ''}${bg ? `<fill><patternFill patternType="solid"><bgColor rgb="FF${bg}"/></patternFill></fill>` : ''}</dxf>`); };
      let rule = '';
      if (OPS[r.type]) rule = `<cfRule type="cellIs" dxfId="${dxf()}" priority="${pri}" operator="${OPS[r.type]}"><formula>${xe(lit(r.a))}</formula>${r.type === 'between' ? `<formula>${xe(lit(r.b))}</formula>` : ''}</cfRule>`;
      else if (r.type === 'contains') { const t = String(r.a == null ? '' : r.a); rule = `<cfRule type="containsText" dxfId="${dxf()}" priority="${pri}" operator="containsText" text="${xe(t)}"><formula>${xe(`NOT(ISERROR(SEARCH(${quoted(t)},${K.addr(r.r1, r.c1)})))`)}</formula></cfRule>`; }
      else if (r.type === 'top' || r.type === 'bottom') rule = `<cfRule type="top10" dxfId="${dxf()}" priority="${pri}" rank="${Math.max(1, Math.floor(numOr(r.a) || 10))}"${r.type === 'bottom' ? ' bottom="1"' : ''}/>`;
      else if (r.type === 'dup') rule = `<cfRule type="duplicateValues" dxfId="${dxf()}" priority="${pri}"/>`;
      else if (r.type === 'scale') { const lo = hex6(r.lo), mid = hex6(r.mid), hi = hex6(r.hi); if (lo && hi) rule = `<cfRule type="colorScale" priority="${pri}"><colorScale><cfvo type="min"/>${mid ? '<cfvo type="percent" val="50"/>' : ''}<cfvo type="max"/><color rgb="FF${lo}"/>${mid ? `<color rgb="FF${mid}"/>` : ''}<color rgb="FF${hi}"/></colorScale></cfRule>`; }
      else if (r.type === 'bar') rule = `<cfRule type="dataBar" priority="${pri}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FF${hex6(r.color) || '5B9BD5'}"/></dataBar></cfRule>`;
      return rule ? `<conditionalFormatting sqref="${K.boxText(r)}">${rule}</conditionalFormatting>` : '';
    }).join('');
    const strings = new Map(), strList = [];
    const sst = (t) => { let i = strings.get(t); if (i == null) { i = strList.length; strings.set(t, i); strList.push(t); } return i; };
    const files = [], sheetXml = [], chartParts2 = [], drawn = [];   // drawn[sheet] = its drawing's number
    // Drop-down choices go in the file as one "a,b,c" text, which other programs split at every comma and refuse past
    // 255 characters. A list with a comma or a quote in a choice, or a long one, is written instead as cells of a
    // hidden sheet the list points at; reading the file back turns those into the list again (see LISTS in readXLSX).
    let listsName = LISTS; for (let i = 2; book.sheets.some((s) => s.name.toLowerCase() === listsName.toLowerCase()); i++) listsName = LISTS + ' ' + i;
    const listCols = [], listRef = new Map();
    for (const sh of book.sheets) for (const v of sh.valid) {
      if (v.src || !v.list || !v.list.length) continue;
      const items = v.list.map(String);
      if (!items.some((t) => /[,"]/.test(t)) && items.join(',').length <= 250) continue;
      const col = K.addr(0, listCols.length).replace(/\d+$/, '');
      listRef.set(v, `'${listsName.replace(/'/g, "''")}'!$${col}$1:$${col}$${items.length}`);
      listCols.push(items);
    }
    book.sheets.forEach((sh, si) => {
      const out = [HEAD, `<worksheet xmlns="${NS}" xmlns:r="${NSR}">`];
      const keys = [...sh.cells.keys()].sort((a, b) => a - b);
      let maxR = 0, maxC = 0;
      for (const k of keys) { const r = Math.floor(k / KEY), c = k - r * KEY; if (r > maxR) maxR = r; if (c > maxC) maxC = c; }
      const tab = hex6(sh.color);
      if (tab) out.push(`<sheetPr><tabColor rgb="FF${tab}"/></sheetPr>`);
      out.push(`<dimension ref="${keys.length ? 'A1:' + K.addr(maxR, maxC) : 'A1'}"/>`);
      const fr = sh.freeze.r, fc = sh.freeze.c;
      out.push(`<sheetViews><sheetView workbookViewId="0"${sh.grid === false ? ' showGridLines="0"' : ''}${si === book.active ? ' tabSelected="1"' : ''}>${fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${K.addr(fr, fc)}" activePane="${fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : ''}</sheetView></sheetViews>`);
      out.push(`<sheetFormatPr defaultRowHeight="${+(sh.defH * 0.75).toFixed(2)}" defaultColWidth="${+((sh.defW - 5) / 7).toFixed(2)}" customHeight="1"/>`);
      const colIdx = [...new Set([...Object.keys(sh.colW), ...Object.keys(sh.hidC)].map(Number))].filter((c) => c >= 0 && c < MAXC).sort((a, b) => a - b);
      if (colIdx.length) out.push('<cols>' + colIdx.map((c) => `<col min="${c + 1}" max="${c + 1}" width="${+(((sh.colW[c] || sh.defW) - 5) / 7).toFixed(2)}"${sh.colW[c] ? ' customWidth="1"' : ''}${sh.hidC[c] ? ' hidden="1"' : ''}/>`).join('') + '</cols>');
      out.push('<sheetData>');
      const rowIdx = new Set([...Object.keys(sh.rowH), ...Object.keys(sh.hidR), ...Object.keys(sh.filtR)].map(Number));
      const rowOpen = (r) => `<row r="${r + 1}"${sh.rowH[r] ? ` ht="${+(sh.rowH[r] * 0.75).toFixed(2)}" customHeight="1"` : ''}${sh.hidR[r] || sh.filtR[r] ? ' hidden="1"' : ''}>`;
      const extra = [...rowIdx].filter((r) => r >= 0 && r < MAXR).sort((a, b) => a - b);
      let ei = 0, cur = -1;
      const flushTo = (r) => { while (ei < extra.length && extra[ei] < r) { if (extra[ei] > cur) out.push(rowOpen(extra[ei]) + '</row>'); ei++; } };
      for (const k of keys) {
        const r = Math.floor(k / KEY), c = k - r * KEY, cell = sh.cells.get(k);
        if (r !== cur) { if (cur >= 0) out.push('</row>'); flushTo(r); while (ei < extra.length && extra[ei] === r) ei++; out.push(rowOpen(r)); cur = r; }
        const s = xf(cell.s), at = ` r="${K.addr(r, c)}"${s ? ` s="${s}"` : ''}`;
        let v = cell.dirty ? B.value(book, sh, r, c) : cell.v, f = '';
        if (cell.f != null) { const ast = B.astOf(cell); f = `<f>${xe(ast ? K.toText(forFile(ast)) : cell.f)}</f>`; }
        if (isErr(v)) out.push(`<c${at} t="e">${f}<v>${v === ERR.LOOP ? '#NUM!' : xe(v.code)}</v></c>`);
        else if (typeof v === 'number') out.push(`<c${at}>${f}<v>${isFinite(v) ? v : 0}</v></c>`);
        else if (typeof v === 'boolean') out.push(`<c${at} t="b">${f}<v>${v ? 1 : 0}</v></c>`);
        else if (typeof v === 'string') out.push(f ? `<c${at} t="str">${f}<v>${xe(v)}</v></c>` : `<c${at} t="s"><v>${sst(v)}</v></c>`);
        else out.push(f ? `<c${at}>${f}</c>` : `<c${at}/>`);
      }
      if (cur >= 0) out.push('</row>');
      flushTo(MAXR);
      out.push('</sheetData>');
      if (sh.filter) out.push(`<autoFilter ref="${K.addr(sh.filter.r1, sh.filter.c1)}:${K.addr(Math.max(sh.filter.r1, sh.filter.r2), sh.filter.c2)}"/>`);
      if (sh.merges.length) out.push(`<mergeCells count="${sh.merges.length}">` + sh.merges.map((m) => `<mergeCell ref="${K.addr(m.r1, m.c1)}:${K.addr(m.r2, m.c2)}"/>`).join('') + '</mergeCells>');
      if (sh.cf.length) out.push(cfXml(sh));
      if (sh.valid.length) out.push(`<dataValidations count="${sh.valid.length}">` + sh.valid.map((v) => `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${K.boxText(v)}"><formula1>${xe(v.src ? v.src : listRef.get(v) || '"' + (v.list || []).join(',') + '"')}</formula1></dataValidation>`).join('') + '</dataValidations>');
      out.push('<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
      // the sheet's charts: one drawing holding them all
      const made = [];
      for (const ch of sh.charts || []) { if (ch.gone || !ch.range) continue; let x = null; try { x = chartXml(book, sh, ch); } catch (e) { console.warn('chart to xlsx', e); } if (x) made.push({ ch, x }); }
      if (made.length) {
        const d = drawn.filter(Boolean).length + 1, anchors = [], rels = [];
        made.forEach((m, k) => { const n = chartParts2.length + 1; chartParts2.push(m.x); anchors.push(anchorXml(sh, m.ch, k, 'rId' + (k + 1))); rels.push(`<Relationship Id="rId${k + 1}" Type="${NSR}/chart" Target="../charts/chart${n}.xml"/>`); });
        drawn[si] = d;
        files.push({ name: `xl/drawings/drawing${d}.xml`, data: HEAD + `<xdr:wsDr xmlns:xdr="${NSX}" xmlns:a="${NSA}" xmlns:r="${NSR}">${anchors.join('')}</xdr:wsDr>` });
        files.push({ name: `xl/drawings/_rels/drawing${d}.xml.rels`, data: HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` });
        files.push({ name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`, data: HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NSR}/drawing" Target="../drawings/drawing${d}.xml"/></Relationships>` });
        out.push('<drawing r:id="rId1"/>');
      }
      out.push('</worksheet>');
      sheetXml.push(out.join(''));
    });
    const all = book.sheets.map((s) => ({ name: s.name.slice(0, 31) }));
    if (listCols.length) {
      const rows = [];
      for (let r = 0; r < Math.max(...listCols.map((l) => l.length)); r++) rows.push(`<row r="${r + 1}">` + listCols.map((l, c) => (r < l.length ? `<c r="${K.addr(r, c)}" t="s"><v>${sst(l[r])}</v></c>` : '')).join('') + '</row>');
      sheetXml.push(HEAD + `<worksheet xmlns="${NS}" xmlns:r="${NSR}"><sheetData>${rows.join('')}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`);
      all.push({ name: listsName, hidden: true });
    }
    const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    files.push({ name: '[Content_Types].xml', data: HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + `<Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/>` + all.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ct}worksheet+xml"/>`).join('') + `<Override PartName="/xl/styles.xml" ContentType="${ct}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${ct}sharedStrings+xml"/>` + drawn.filter(Boolean).map((d) => `<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('') + chartParts2.map((x, i) => `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('') + '</Types>' });
    files.push({ name: '_rels/.rels', data: HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NSR}/officeDocument" Target="xl/workbook.xml"/></Relationships>` });
    files.push({ name: 'xl/workbook.xml', data: HEAD + `<workbook xmlns="${NS}" xmlns:r="${NSR}"><bookViews><workbookView activeTab="${book.active}"/></bookViews><sheets>` + all.map((s, i) => `<sheet name="${xe(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>' });
    const n = all.length;
    files.push({ name: 'xl/_rels/workbook.xml.rels', data: HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + all.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${NSR}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${n + 1}" Type="${NSR}/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="${NSR}/sharedStrings" Target="sharedStrings.xml"/></Relationships>` });
    sheetXml.forEach((x, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: x }));
    chartParts2.forEach((x, i) => files.push({ name: `xl/charts/chart${i + 1}.xml`, data: x }));
    files.push({ name: 'xl/styles.xml', data: HEAD + `<styleSheet xmlns="${NS}">` + (fmts.length ? `<numFmts count="${fmts.length}">` + fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xe(f)}"/>`).join('') + '</numFmts>' : '') + `<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? `<dxfs count="${dxfs.length}">${dxfs.join('')}</dxfs>` : ''}</styleSheet>` });
    files.push({ name: 'xl/sharedStrings.xml', data: HEAD + `<sst xmlns="${NS}" count="${strList.length}" uniqueCount="${strList.length}">` + strList.map((t) => `<si><t${/^\s|\s$|\n/.test(t) ? ' xml:space="preserve"' : ''}>${xe(t)}</t></si>`).join('') + '</sst>' });
    files.sort((a, b) => (b.name === '[Content_Types].xml') - (a.name === '[Content_Types].xml'));   // the list of parts first
    const stored = CC.zip(files);
    // packed smaller when the app's own packer is there; the plain container is a valid file too
    if (CC.I && CC.I.rezip && typeof CompressionStream === 'function') { try { const rep = {}; for (const f of files) rep[f.name] = new TextEncoder().encode(f.data); return await CC.I.rezip(stored, rep); } catch (e) { /* the plain one */ } }
    return stored;
  };

  // ---------- tables for the clipboard and for paper ----------
  const he = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cssOf = (s, v, extra) => {
    const o = [];
    if (s) {
      if (s.bg) o.push('background:' + s.bg);
      if (s.c) o.push('color:' + s.c);
      if (s.b) o.push('font-weight:bold');
      if (s.i) o.push('font-style:italic');
      if (s.u || s.st) o.push('text-decoration:' + [s.u ? 'underline' : '', s.st ? 'line-through' : ''].join(' ').trim());
      if (s.fs) o.push(`font-size:${+(s.fs * (extra && extra.k || 1)).toFixed(2)}pt`);
      if (s.va) o.push('vertical-align:' + { t: 'top', m: 'middle', b: 'bottom' }[s.va]);
      if (s.wr) o.push('white-space:normal');
      for (const [k, side] of [['bt', 'top'], ['bb', 'bottom'], ['bl', 'left'], ['br', 'right']]) if (s[k]) o.push(`border-${side}:1px solid ${s[k]}`);
    }
    const al = s && s.al ? s.al : typeof v === 'number' ? 'r' : typeof v === 'boolean' || isErr(v) ? 'c' : '';
    if (al) o.push('text-align:' + { l: 'left', c: 'center', r: 'right' }[al]);
    return o.join(';');
  };
  // one <tr> for a row of a box (merged cells become spans)
  const trOf = (book, sh, r, c1, c2, box, extra) => {
    const O = CC.SheetOps, k = extra && extra.k;
    const bare = (x) => { const o = B.get(sh, r, x); return !sh.hidC[x] && (!o || (o.v == null && o.f == null && !(o.s && o.s.bg))) && !O.mergeAt(sh, r, x); };
    let out = '', under = -1;                       // on paper, long text runs on across the empty cells beside it, as it does on the screen
    for (let c = c1; c <= c2; c++) {
      if (sh.hidC[c]) continue;
      const m = O.mergeAt(sh, r, c);
      if (m && (m.r1 !== r || m.c1 !== c) && m.r1 >= box.r1 && m.c1 >= c1) continue;
      const cell = B.get(sh, r, c), v = cell ? B.value(book, sh, r, c) : null, cf = sh.cf.length && v != null ? O.cfAt(book, sh, r, c, v) : null;
      let s = cell && cell.s;
      if (cf) s = Object.assign({}, s, cf.bg ? { bg: cf.bg } : {}, cf.c ? { c: cf.c } : {}, cf.b ? { b: true } : {});
      const fi = cell ? K.formatInfo(v, cell.s && cell.s.nf) : { text: '' };
      if (fi.color && !(s && s.c)) s = Object.assign({}, s, { c: fi.color });
      const css = cssOf(s, v, extra), span = m && m.r1 === r && m.c1 === c ? (m.c2 > m.c1 ? ` colspan="${Math.min(m.c2, c2) - m.c1 + 1}"` : '') + (m.r2 > m.r1 ? ` rowspan="${Math.min(m.r2, box.r2) - m.r1 + 1}"` : '') : '';
      if (k && typeof v === 'string' && !m && !(s && (s.wr || (s.al && s.al !== 'l'))) && !/\n/.test(fi.text)) {
        const w0 = (sh.colW[c] || sh.defW) * k, need = fi.text.length * ((s && s.fs) || 11) * 4 / 3 * k * (s && s.b ? 0.6 : 0.54) + 8;
        let e = c, room = w0;
        if (need > w0) while (e < c2 && room < need && bare(e + 1)) { e++; room += (sh.colW[e] || sh.defW) * k; }
        if (e > c) { under = e; out += `<td style="${css ? css + ';' : ''}overflow:visible"><div style="width:${+(room - 8).toFixed(1)}px;overflow:hidden">${he(fi.text)}</div></td>`; continue; }
      }
      out += `<td${span}${css || c <= under ? ` style="${css}${c <= under ? (css ? ';' : '') + 'border-left-style:hidden' : ''}"` : ''}>${he(fi.text).replace(/\n/g, '<br>')}</td>`;
    }
    return out;
  };
  IO.toHTML = (book, sh, box) => {
    const r2 = Math.min(box.r2, Math.max(sh.maxR, box.r1)), c2 = Math.min(box.c2, Math.max(sh.maxC, box.c1));
    let out = '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt">';
    for (let r = box.r1; r <= r2; r++) { if (sh.hidR[r] || sh.filtR[r]) continue; out += '<tr>' + trOf(book, sh, r, box.c1, c2, { r1: box.r1, r2 }, null) + '</tr>'; }
    return out + '</table>';
  };
  // a table copied from a web page or another program → rows of text (null when there is no table in it)
  IO.parseHTMLTable = (html) => {
    const t = /<table[\s\S]*?<\/table\s*>/i.exec(html);
    if (!t) return null;
    const rows = [], rx = /<tr[\s>][\s\S]*?(?=<tr[\s>]|<\/table)/gi;
    let m;
    while ((m = rx.exec(t[0]))) {
      const row = [], cx = /<(td|th)([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
      let c;
      while ((c = cx.exec(m[0]))) {
        const text = unesc(c[3].replace(/<br\s*\/?>/gi, '\n').replace(/<\/p\s*>\s*<p[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/[ \t\r\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
        row.push(text);
        const span = /colspan\s*=\s*["']?(\d+)/i.exec(c[2]);
        for (let k = 1; span && k < Math.min(+span[1], 200); k++) row.push('');
      }
      if (row.length) rows.push(row);
    }
    return rows.length ? rows : null;
  };
  // text copied from a program that puts tabs between cells
  IO.parseTSV = (text) => { const rows = /"/.test(text) ? IO.parseCSV(text, '\t') : text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t')); return rows; };

  // The pages that go to the printer or into a PDF. opts: { w, h (paper in px at 96 an inch), margin, fit (shrink to
  // the page's width), repeat (the frozen rows, or else the first row, on every page), grid (draw cell lines), head (letters and numbers), title, trueWidth }
  IO.printHTML = (book, sheets, opts) => {
    const O = CC.SheetOps, inner = opts.w - opts.margin * 2;
    let body = '';
    sheets.forEach((sh, n) => {
      const picked = !!(opts.box && sheets.length === 1), u = picked ? opts.box : O.used(sh);
      if (u.r2 < u.r1 || u.c2 < u.c1) return;
      const r2 = Math.min(u.r2, sh.maxR), c2 = Math.min(u.c2, sh.maxC), cols = [];
      for (let c = u.c1; c <= c2; c++) if (!sh.hidC[c]) cols.push(c);
      if (!cols.length) return;
      const wOf = (c) => sh.colW[c] || sh.defW, total = cols.reduce((s, c) => s + wOf(c), 0) + (opts.head ? 36 : 0);
      const k = opts.fit && total > inner ? inner / total : 1;
      // columns that do not fit across one page go on the next ones
      const chunks = [];
      let cur = [], used = opts.head ? 36 * k : 0;
      for (const c of cols) { const w = wOf(c) * k; if (cur.length && used + w > inner + 0.5) { chunks.push(cur); cur = []; used = opts.head ? 36 * k : 0; } cur.push(c); used += w; }
      chunks.push(cur);
      // the rows that come again on every page: the frozen ones when the sheet has some, otherwise the first row
      const fz = sh.freeze.r, top = !opts.repeat || r2 <= u.r1 ? u.r1 - 1 : !picked && fz > u.r1 && fz <= u.r1 + 12 && fz <= r2 ? fz - 1 : u.r1;
      chunks.forEach((cc, ci) => {
        const a = cc[0], z = cc[cc.length - 1], width = cc.reduce((s, c) => s + wOf(c) * k, 0) + (opts.head ? 36 * k : 0);
        const letters = opts.head ? '<tr class="hd"><th></th>' + cc.map((c) => `<th>${K.colName(c)}</th>`).join('') + '</tr>' : '';
        const rowOf = (r) => `<tr style="height:${+((sh.rowH[r] || sh.defH) * k).toFixed(2)}px">${opts.head ? `<th class="hd">${r + 1}</th>` : ''}${trOf(book, sh, r, a, z, { r1: u.r1, r2 }, { k })}</tr>`;
        let rows = '', again = '';
        for (let r = u.r1; r <= r2; r++) if (!sh.hidR[r] && !sh.filtR[r]) { if (r <= top) again += rowOf(r); else rows += rowOf(r); }
        body += `<section class="${n || ci ? 'pb' : ''}">${sheets.length > 1 && !ci ? `<h1>${he(sh.name)}</h1>` : ''}<table style="width:${+width.toFixed(2)}px;font-size:${+(11 * k).toFixed(2)}pt"><colgroup>${opts.head ? `<col style="width:${+(36 * k).toFixed(2)}px">` : ''}${cc.map((c) => `<col style="width:${+(wOf(c) * k).toFixed(2)}px">`).join('')}</colgroup>${letters || again ? `<thead>${letters}${again}</thead>` : ''}<tbody>${rows}</tbody></table></section>`;
      });
    });
    if (!body) body = '<p>This spreadsheet is empty.</p>';
    const css = `@page{size:${opts.w}px ${opts.h}px;margin:${opts.margin}px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#17181d;font-family:Arial,Helvetica,sans-serif}${opts.trueWidth ? `html,body{width:${inner}px}` : ''}h1{font-size:14pt;margin:0 0 8pt}table{border-collapse:collapse;table-layout:fixed}td,th{padding:1px 4px;overflow:hidden;white-space:nowrap;vertical-align:bottom;${opts.grid ? 'border:0.5pt solid #c9c9c9' : ''}}th{font-weight:normal;color:#666;background:#f1f1f1;text-align:center;font-size:8pt}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}.pb{break-before:page;page-break-before:always}`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${he(opts.title || book.name)}</title><style>${css}</style></head><body>${body}</body></html>`;
  };

  return IO;
})();
