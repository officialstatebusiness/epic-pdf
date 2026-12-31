'use strict';
// Opens a .docx for Write mode and keeps what the page looked like, not only its words:
// table cell colours, column widths, row heights and borders, merged cells, tables inside tables,
// paragraph spacing, indents, rules and shading, lists with levels, page breaks, pictures, text boxes,
// footnotes, the header and footer, paper size and margins, and the document's own font and size.
// Written for this app from the public file format (ECMA-376); no other code is used.

CC.DocxIn = (() => {
  const D = {};
  const esc = (s) => CC.esc(s);
  const kid = (e, name) => { if (!e) return null; for (const c of e.children) if (c.localName === name) return c; return null; };
  const kids = (e, name) => (e ? [...e.children].filter((c) => c.localName === name) : []);
  // An attribute of the document's own kind. Nearly every file writes it as w:name, but the letter is the file's own
  // choice, so the element's prefix is used, then its namespace, then the bare name.
  const at = (e, name) => {
    if (!e) return null;
    const v = e.getAttribute((e.prefix ? e.prefix + ':' : '') + name);
    return v != null ? v : e.namespaceURI && e.getAttributeNS(e.namespaceURI, name) != null ? e.getAttributeNS(e.namespaceURI, name) : e.getAttribute(name);
  };
  const isOn = (e) => !!e && !['0', 'false', 'none', 'off'].includes(at(e, 'val'));
  const pt = (tw) => Math.round((+tw / 20) * 100) / 100;
  const hex = (v) => (v && /^[0-9a-fA-F]{6}$/.test(v) ? '#' + v.toLowerCase() : null);
  const HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#00008b', darkCyan: '#008b8b', darkGreen: '#006400', darkMagenta: '#8b008b', darkRed: '#8b0000', darkYellow: '#808000', darkGray: '#a9a9a9', lightGray: '#d3d3d3', black: '#000000', white: '#ffffff' };
  const SERIF = /cambria|times|georgia|garamond|palatino|antiqua|constantia|baskerville|didot|century|minion|caslon|bodoni|serif/i;
  const MONO = /courier|consolas|menlo|monaco|mono/i;
  // a font name with a sensible stand-in for computers that do not have that font
  const stack = (f) => {
    const n = String(f).replace(/["';<>]/g, '');
    return `"${n}",` + (MONO.test(n) ? 'Menlo,Consolas,monospace' : SERIF.test(n) && !/sans/i.test(n) ? 'Georgia,"Times New Roman",serif' : '"Helvetica Neue",Arial,sans-serif');
  };
  D.stack = stack;
  // marks from symbol fonts that have an ordinary character
  const SYM = { 0xa8: '☐', 0x6f: '☐', 0x71: '☐', 0xfe: '☑', 0xfd: '☒', 0xfc: '✓', 0xfb: '✗', 0x6c: '●', 0x6e: '■', 0xa7: '▪', 0xb7: '•', 0xd8: '➢', 0xe0: '→', 0xdf: '←', 0x76: '❖', 0xa1: '○', 0x9f: '•' };
  const BREAK = '<div class="pagebreak" contenteditable="false"></div>';
  const PAPER = { letter: [816, 1056], a4: [794, 1123], legal: [816, 1344], a5: [559, 794] };
  const MARGINS = { narrow: 48, moderate: 72, normal: 96, wide: 144 };
  const nearest = (table, score) => Object.keys(table).sort((a, b) => score(table[a]) - score(table[b]))[0];
  const spaces = (s) => s.replace(/ {2,}/g, (m) => ' ' + ' '.repeat(m.length - 1));

  D.read = async (file) => {
    const u8 = new Uint8Array(await file.arrayBuffer());
    const z = await CC.I.unzip(u8);
    // the file's own mark: every paragraph read from it carries "mark:number" (data-src), so a later "save as DOCX"
    // can put changed paragraphs back into this very file and leave the rest of it alone (docxkeep.js)
    const mark = (CC.crc32(u8) >>> 0).toString(36) + u8.length.toString(36);
    const xml = async (path) => { let t = null; try { t = await z.text(path); } catch (e) { t = null; } return t ? new DOMParser().parseFromString(t, 'application/xml') : null; };
    // where the document is inside the package: the package says so itself (it is not always word/document.xml)
    const relsOf = async (path) => { const r = {}; const rx = await xml(path); if (rx) for (const e of rx.getElementsByTagNameNS('*', 'Relationship')) { r[e.getAttribute('Id')] = e.getAttribute('Target'); r['type:' + (e.getAttribute('Type') || '').split('/').pop()] = e.getAttribute('Target'); } return r; };
    let main = ((await relsOf('_rels/.rels'))['type:officeDocument'] || 'word/document.xml').replace(/^\//, '');
    if (!z.names.includes(main)) main = z.names.find((n) => /^word\/document\d*\.xml$/i.test(n)) || main;
    const dir = main.slice(0, main.lastIndexOf('/') + 1), mainFile = main.slice(dir.length);
    const x = await xml(main);
    const bodyEl = x && x.getElementsByTagNameNS('*', 'body')[0];
    if (!bodyEl) throw new Error('This file has no document inside it. It may be damaged, or not really a .docx file.');
    const srcPs = [...x.getElementsByTagNameNS(bodyEl.namespaceURI, 'p')], srcNo = new Map(srcPs.map((p, i) => [p, i]));
    const src = (p) => ` data-src="${mark}:${srcNo.get(p)}"`;
    const rels = await relsOf(`${dir}_rels/${mainFile}.rels`);
    const rid = (e, name = 'id') => e.getAttribute('r:' + name) || e.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', name) || e.getAttributeNS('http://purl.oclc.org/ooxml/officeDocument/relationships', name);
    const part = (target) => (target.startsWith('/') ? target.slice(1) : dir + target.replace(/^\.\//, ''));
    const partOf = (type, name) => (rels['type:' + type] ? part(rels['type:' + type]) : dir + name);

    // ---------- theme fonts ----------
    const theme = {};
    const tx = await xml(partOf('theme', 'theme/theme1.xml'));
    if (tx) for (const [k, tag] of [['major', 'majorFont'], ['minor', 'minorFont']]) { const f = tx.getElementsByTagNameNS('*', tag)[0], l = f && kid(f, 'latin'); if (l && l.getAttribute('typeface')) theme[k] = l.getAttribute('typeface'); }
    const themeFont = (v) => (v ? (/^major/.test(v) ? theme.major : theme.minor) : null);

    // ---------- reading formatting ----------
    const rp = (e) => {
      const o = {};
      if (!e) return o;
      const f = kid(e, 'rFonts');
      if (f) { const n = at(f, 'ascii') || at(f, 'hAnsi') || themeFont(at(f, 'asciiTheme') || at(f, 'hAnsiTheme')); if (n) o.font = n; }
      const sz = kid(e, 'sz'); if (sz && +at(sz, 'val')) o.size = +at(sz, 'val') / 2;
      const c = kid(e, 'color'); if (c) { const h = hex(at(c, 'val')); if (h) o.color = h; else if (at(c, 'val') === 'auto') o.color = ''; }
      for (const [tag, key] of [['b', 'b'], ['i', 'i'], ['strike', 's'], ['dstrike', 's'], ['caps', 'caps'], ['smallCaps', 'small'], ['vanish', 'hidden']]) { const t = kid(e, tag); if (t) o[key] = isOn(t); }
      const u = kid(e, 'u'); if (u) o.u = at(u, 'val') !== 'none';
      const hl = kid(e, 'highlight'), shd = kid(e, 'shd');
      if (hl && HL[at(hl, 'val')]) o.bg = HL[at(hl, 'val')]; else if (hl && at(hl, 'val') === 'none') o.bg = '';
      else if (shd && hex(at(shd, 'fill'))) o.bg = hex(at(shd, 'fill'));
      const va = kid(e, 'vertAlign'); if (va) o.va = at(va, 'val');
      const rs = kid(e, 'rStyle'); if (rs) o.rStyle = at(rs, 'val');
      return o;
    };
    const line = (e) => {
      if (!e) return null;
      const v = at(e, 'val');
      if (!v || v === 'nil' || v === 'none') return { css: 'none', space: 0 };
      const w = Math.max(1, Math.round(((+at(e, 'sz') || 4) / 8) * 1.333));
      const st = v === 'double' ? 'double' : /dash/i.test(v) ? 'dashed' : /dot/i.test(v) ? 'dotted' : 'solid';
      return { css: `${st === 'double' ? Math.max(3, w) : w}px ${st} ${hex(at(e, 'color')) || '#000000'}`, space: +at(e, 'space') || 0 };
    };
    const pp = (e) => {
      const o = {};
      if (!e) return o;
      const sp = kid(e, 'spacing');
      if (sp) {
        if (at(sp, 'before') != null) o.before = pt(at(sp, 'before'));
        if (at(sp, 'after') != null) o.after = pt(at(sp, 'after'));
        if (+at(sp, 'line')) { o.line = +at(sp, 'line'); o.lineRule = at(sp, 'lineRule') || 'auto'; }
      }
      const jc = kid(e, 'jc'); if (jc) o.jc = at(jc, 'val');
      const ind = kid(e, 'ind');
      if (ind) {
        const l = at(ind, 'left') ?? at(ind, 'start'), r = at(ind, 'right') ?? at(ind, 'end');
        if (l != null) o.left = pt(l); if (r != null) o.right = pt(r);
        if (at(ind, 'firstLine') != null) { o.first = pt(at(ind, 'firstLine')); o.hang = 0; }
        if (at(ind, 'hanging') != null) { o.hang = pt(at(ind, 'hanging')); o.first = 0; }
      }
      const bd = kid(e, 'pBdr');
      if (bd) { o.bdr = {}; for (const s of ['top', 'left', 'bottom', 'right']) { const l = line(kid(bd, s)); if (l) o.bdr[s] = l; } }
      const shd = kid(e, 'shd'); if (shd) o.bg = hex(at(shd, 'fill')) || '';
      const pb = kid(e, 'pageBreakBefore'); if (pb) o.pbb = isOn(pb);
      const st = kid(e, 'pStyle'); if (st) o.style = at(st, 'val');
      const num = kid(e, 'numPr'); if (num) { o.numId = at(kid(num, 'numId'), 'val'); o.ilvl = +(at(kid(num, 'ilvl'), 'val') || 0); }
      return o;
    };

    // ---------- styles ----------
    const styles = {};
    const docDef = { p: {}, r: {} };
    let defPara = null;
    const sx = await xml(partOf('styles', 'styles.xml'));
    if (sx) {
      const dd = sx.getElementsByTagNameNS('*', 'docDefaults')[0];
      if (dd) { docDef.r = rp(kid(kid(dd, 'rPrDefault'), 'rPr')); docDef.p = pp(kid(kid(dd, 'pPrDefault'), 'pPr')); }
      for (const s of sx.getElementsByTagNameNS('*', 'style')) {
        const id = at(s, 'styleId');
        styles[id] = { name: at(kid(s, 'name'), 'val') || id, based: at(kid(s, 'basedOn'), 'val'), p: pp(kid(s, 'pPr')), r: rp(kid(s, 'rPr')) };
        if (at(s, 'type') === 'paragraph' && at(s, 'default') === '1') defPara = id;
      }
    }
    const chain = (id) => { const out = [], seen = new Set(); while (id && styles[id] && !seen.has(id)) { seen.add(id); out.unshift(styles[id]); id = styles[id].based; } return out; };
    const styleP = (id) => Object.assign({}, docDef.p, ...chain(id || defPara).map((s) => s.p));
    const styleR = (id) => Object.assign({}, docDef.r, ...chain(id || defPara).map((s) => s.r));
    const base = styleR(defPara);
    if (!base.size) base.size = 10;

    // ---------- lists ----------
    const nums = {};   // numId → [level → { tag, type, start }]
    const numAbs = {}, numOver = {};   // numId → which numbering it belongs to; numId → [level, first number] set by the file
    const counts = {}, usedNum = {};   // how far each numbering has counted, so a list that carries on after other text keeps its number
    const nx = await xml(partOf('numbering', 'numbering.xml'));
    if (nx) {
      const abs = {};
      for (const a of nx.getElementsByTagNameNS('*', 'abstractNum')) {
        const lv = [];
        for (const l of kids(a, 'lvl')) {
          const f = at(kid(l, 'numFmt'), 'val') || 'bullet';
          lv[+at(l, 'ilvl') || 0] = f === 'bullet' || f === 'none' ? { tag: 'ul' } : { tag: 'ol', type: { lowerLetter: 'a', upperLetter: 'A', lowerRoman: 'i', upperRoman: 'I' }[f] || '', start: +(at(kid(l, 'start'), 'val') || 1) };
        }
        abs[at(a, 'abstractNumId')] = lv;
      }
      for (const n of kids(nx.documentElement, 'num')) {
        const a = kid(n, 'abstractNumId'), id = at(n, 'numId'); if (!a) continue;
        nums[id] = abs[at(a, 'val')] || []; numAbs[id] = at(a, 'val');
        numOver[id] = kids(n, 'lvlOverride').map((o) => [+at(o, 'ilvl') || 0, at(kid(o, 'startOverride'), 'val')]).filter((o) => o[1] != null && o[1] !== '');
      }
    }

    // ---------- footnotes ----------
    const notes = [];
    const noteDocs = { footnote: await xml(partOf('footnotes', 'footnotes.xml')), endnote: await xml(partOf('endnotes', 'endnotes.xml')) };
    const noteEl = (kind, id) => { const d = noteDocs[kind]; if (!d) return null; for (const n of d.getElementsByTagNameNS('*', kind)) if (at(n, 'id') === id && !at(n, 'type')) return n; return null; };

    // ---------- comments ----------
    // A thread is a comment with its answers. The answers are named in a second part, by the last paragraph of each
    // comment; without that part every comment stands on its own.
    const talk = [], rootOf = {}, over = new Map();
    const talkDoc = await xml(partOf('comments', 'comments.xml')), talkMore = await xml(partOf('commentsExtended', 'commentsExtended.xml'));
    if (talkDoc) {
      const words = (e) => [...e.getElementsByTagNameNS('*', 'p')].map((p) => [...p.getElementsByTagNameNS('*', '*')].map((c) => (c.localName === 't' ? c.textContent : c.localName === 'br' || c.localName === 'cr' ? '\n' : c.localName === 'tab' && c.parentNode.localName === 'r' ? '\t' : '')).join('')).join('\n').trim();
      const all = [], byPara = {}, more = {};
      const paraId = (p) => { for (const a of p.attributes) if (a.localName === 'paraId') return a.value; return ''; };   // of a newer kind than the paragraph itself, so it has letters of its own in front
      for (const c of talkDoc.getElementsByTagNameNS('*', 'comment')) {
        const ps = c.getElementsByTagNameNS('*', 'p'), when = Date.parse(String(at(c, 'date') || '').replace(/(Z|[+-]\d\d:?\d\d)$/, '')), by = at(c, 'author') || '';
        const m = { id: at(c, 'id'), by: by === 'Unknown' ? '' : by, at: when || 0, text: words(c), para: ps.length ? paraId(ps[ps.length - 1]) : '' };
        all.push(m); if (m.para) byPara[m.para] = m;
      }
      if (talkMore) for (const e of talkMore.getElementsByTagNameNS('*', 'commentEx')) more[at(e, 'paraId')] = { up: at(e, 'paraIdParent'), done: /^(1|true|on)$/.test(at(e, 'done') || '') };
      const top = (m) => { const seen = new Set(); while (m.para && more[m.para] && byPara[more[m.para].up] && !seen.has(m)) { seen.add(m); m = byPara[more[m.para].up]; } return m; };
      const made = {}, idOf = (m) => 'c' + mark + '-' + m.id;
      for (const m of all) if (top(m) === m) { made[m.id] = { id: idOf(m), by: m.by, at: m.at, text: m.text, replies: [], done: !!(m.para && more[m.para] && more[m.para].done), quote: '' }; talk.push(made[m.id]); }
      for (const m of all) { const r = top(m), t = made[r.id]; if (!t) continue; rootOf[m.id] = t; if (r !== m) t.replies.push({ id: idOf(m), by: m.by, at: m.at, text: m.text }); }
      // which words each one covers: the two ends may stand anywhere, also between paragraphs
      const open = new Set();
      for (const e of bodyEl.getElementsByTagNameNS('*', '*')) {
        const n = e.localName;
        if (n === 'commentRangeStart') { if (rootOf[at(e, 'id')]) open.add(at(e, 'id')); } else if (n === 'commentRangeEnd') open.delete(at(e, 'id'));
        else if (n === 'r' && open.size) over.set(e, [...new Set([...open].map((i) => rootOf[i]))]);
      }
    }

    // ---------- pictures ----------
    const picture = async (id, cx, cy) => {
      if (!id || !rels[id]) return '';
      const p2 = part(rels[id]);
      let bytes = null;
      try { bytes = await z.read(p2); } catch (e) { bytes = null; }
      const ext = p2.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
      if (!bytes || !/^(png|jpeg|gif|bmp|webp)$/.test(ext)) return '';
      const size = cx && cy ? `width:${Math.round(cx / 9525)}px;height:auto;` : '';
      return `<img src="data:image/${ext};base64,${CC.bytesToB64(bytes)}" style="${size}max-width:100%">`;
    };

    // ---------- text ----------
    const runHTML = async (r, ctx) => {
      let o = rp(kid(r, 'rPr'));
      if (o.rStyle && styles[o.rStyle]) o = Object.assign({}, ...chain(o.rStyle).map((s) => s.r), o);
      if (o.hidden) return '';
      let html = '';
      const each = async (parent) => {
        for (const c of parent.children) {
          const n = c.localName;
          if (n === 't' || (n === 'delText' && ctx.gone)) { html += spaces(esc(c.textContent)); ctx.any = true; }
          else if (n === 'tab' || n === 'ptab') html += '&emsp;';
          else if (n === 'br') { if (at(c, 'type') === 'page') { if (ctx.any || html) ctx.breakAfter = true; else ctx.breakBefore = true; } else html += '<br>'; }
          else if (n === 'cr') html += '<br>';
          else if (n === 'noBreakHyphen') html += '‑';
          else if (n === 'sym') {
            const code = parseInt(at(c, 'char') || '', 16), low = code >= 0xf000 ? code - 0xf000 : code;
            if (code) { html += /wingdings|symbol|webdings/i.test(at(c, 'font') || '') ? (SYM[low] || '•') : esc(String.fromCodePoint(code)); ctx.any = true; }
          } else if (n === 'drawing' || n === 'pict' || n === 'object') {
            const blip = c.getElementsByTagNameNS('*', 'blip')[0], ext = c.getElementsByTagNameNS('*', 'extent')[0];
            if (blip) html += await picture(rid(blip, 'embed'), ext && +ext.getAttribute('cx'), ext && +ext.getAttribute('cy'));
            else { const im = c.getElementsByTagNameNS('*', 'imagedata')[0]; if (im) html += await picture(rid(im)); }
            for (const box of c.getElementsByTagNameNS('*', 'txbxContent')) if (!ctx.boxes.some((b) => b.textContent === box.textContent)) ctx.boxes.push(box);
          } else if (n === 'AlternateContent') {
            const pick = kid(c, 'Choice') || kid(c, 'Fallback');
            if (pick) await each(pick);
          } else if (n === 'footnoteReference' || n === 'endnoteReference') {
            const el2 = noteEl(n === 'footnoteReference' ? 'footnote' : 'endnote', at(c, 'id'));
            if (el2) { notes.push(el2); html += `<sup>${notes.length}</sup>`; }
          }
        }
      };
      await each(r);
      if (!html) return '';
      const st = [], R = ctx.R || {};
      if (o.color) st.push(`color:${o.color}`);
      if (o.size) st.push(`font-size:${o.size}pt`);
      if (o.font) st.push(`font-family:${stack(o.font)}`);
      if (o.bg) st.push(`background:${o.bg}`);
      if (o.caps) st.push('text-transform:uppercase');
      if (o.small) st.push('font-variant:small-caps');
      if (o.b === false && R.b) st.push('font-weight:400');
      if (o.i === false && R.i) st.push('font-style:normal');
      if (o.b) html = `<b>${html}</b>`;
      if (o.i) html = `<i>${html}</i>`;
      if (o.u) html = `<u>${html}</u>`;
      if (o.s) html = `<s>${html}</s>`;
      if (o.va === 'superscript') html = `<sup>${html}</sup>`;
      if (o.va === 'subscript') html = `<sub>${html}</sub>`;
      return st.length ? `<span style='${st.join(';')}'>${html}</span>` : html;
    };
    const inlineHTML = async (node, ctx) => {
      let s = '', held = '', under = null;
      const same = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);
      const lay = () => {   // the words gathered under the same comments, inside their marks
        if (under && held) { for (const t of under) held = `<mark class="comment${t.done ? ' done' : ''}" data-cid="${esc(t.id)}">${held}</mark>`; s += held; }
        held = ''; under = null;
      };
      for (const c of node.children) {
        const n = c.localName;
        if (n === 'bookmarkStart' && /^epicfig_\w+$/.test(at(c, 'name') || '')) ctx.fig = at(c, 'name').slice(8);
        if (n === 'r') {
          const t = await runHTML(c, ctx), u = over.get(c);
          if (!t) continue;
          ctx.sug = null;
          if (!u) { lay(); s += t; continue; }
          if (under && !same(under, u)) lay();
          under = u; held += t;
          const said = t.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
          for (const k of u) k.quote = (k.quote + said).slice(0, 300);
          continue;
        }
        if (!/^(bookmark|comment|proofErr|perm)/.test(n)) lay();
        if (n === 'hyperlink') {
          const t = await inlineHTML(c, ctx), href = rels[rid(c)];
          s += href && /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}">${t}</a>` : t;
        } else if (n === 'fldSimple' && /^\s*REF epicfig_\w+/.test(at(c, 'instr') || '')) {
          s += `<a class="fig-ref" data-to="${esc(at(c, 'instr').match(/epicfig_(\w+)/)[1])}" contenteditable="false">${await inlineHTML(c, ctx)}</a>`;
        } else if (n === 'fldSimple' && ctx.fig && /^\s*SEQ Figure/.test(at(c, 'instr') || '')) {
          s += `<span class="fig-n" data-fig="${esc(ctx.fig)}" contenteditable="false">${await inlineHTML(c, ctx)}</span>`;
        } else if (CC.WSuggest && /^(ins|del|moveTo|moveFrom)$/.test(n)) {   // tracked changes come in as suggestions
          const go = n === 'del' || n === 'moveFrom', by = at(c, 'author') || '?', t = Date.parse(at(c, 'date') || '') || 0, had = ctx.gone, who = by + '|' + t;
          if (go) ctx.gone = true;
          const k = ctx.sug, w = await inlineHTML(c, ctx); ctx.gone = had;
          if (w) {   // words taken out and words put in right beside them, by the same person, are one change
            const sid = k && k.who === who && k.go !== go && !k.two ? k.sid : CC.uid('s');
            s += CC.WSuggest.fromWord(go ? 'del' : 'ins', by, t, sid, w); ctx.sug = { who, go, sid, two: k && k.sid === sid };
          } else ctx.sug = k;
        } else if (n === 'ins' || n === 'smartTag' || n === 'moveTo' || n === 'customXml' || n === 'fldSimple' || n === 'dir' || n === 'bdo') s += await inlineHTML(c, ctx);
        else if (n === 'sdt') { const sc = kid(c, 'sdtContent'); if (sc) s += await inlineHTML(sc, ctx); }
        else if (n === 'oMath' || n === 'oMathPara') { s += esc(c.textContent); ctx.any = true; }
        // deleted text, bookmarks and spelling marks show nothing
      }
      lay();
      return s;
    };

    // how a paragraph is set out, as CSS. kind: 'p', 'h' (heading) or 'li'
    const cssOf = (P, R, kind) => {
      const c = [];
      c.push(`margin:${P.before || 0}pt ${P.right || 0}pt ${P.after || 0}pt ${kind === 'li' ? 0 : P.left || 0}pt`);
      if (P.line && P.lineRule !== 'auto') c.push(`line-height:${pt(P.line)}pt`);
      else c.push(`line-height:${Math.round(((P.line || 240) / 240) * 1.2 * 100) / 100}`);
      const al = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[P.jc];
      if (al) c.push(`text-align:${al}`);
      if (kind !== 'li') { if (P.first) c.push(`text-indent:${P.first}pt`); else if (P.hang) c.push(`text-indent:-${P.hang}pt`); }
      if (P.bdr) for (const s of ['top', 'left', 'bottom', 'right']) { const b = P.bdr[s]; if (b && b.css !== 'none') c.push(`border-${s}:${b.css}`, `padding-${s}:${b.space}pt`); }
      if (P.bg) c.push(`background:${P.bg}`);
      const head = kind === 'h';
      if (R.font && (head || R.font !== base.font)) c.push(`font-family:${stack(R.font)}`);
      if (head || (R.size && R.size !== base.size)) c.push(`font-size:${R.size || base.size}pt`);
      if (head || R.b) c.push(`font-weight:${R.b ? 700 : 400}`);
      if (R.i) c.push('font-style:italic');
      if (R.color && R.color !== base.color) c.push(`color:${R.color}`);
      return ` style='${c.join(';')}'`;
    };

    // ---------- tables ----------
    const tableHTML = async (t) => {
      const pr = kid(t, 'tblPr'), tb = kid(pr, 'tblBorders'), cm = kid(pr, 'tblCellMar');
      const grid = kids(kid(t, 'tblGrid'), 'gridCol').map((g) => +at(g, 'w') || 0), total = grid.reduce((a, b) => a + b, 0);
      const tw = kid(pr, 'tblW');
      let width = total ? pt(total) + 'pt' : '100%';
      if (tw) { const ty = at(tw, 'type'), w = parseFloat(at(tw, 'w')); if (ty === 'dxa' && w) width = pt(w) + 'pt'; else if (ty === 'pct' && w) width = (/%/.test(at(tw, 'w')) ? w : w / 50) + '%'; }
      const st = [`width:${width}`, 'max-width:100%'];
      if (total) st.push('table-layout:fixed');
      const jc = at(kid(pr, 'jc'), 'val'), ind = kid(pr, 'tblInd');
      if (jc === 'center') st.push('margin-left:auto', 'margin-right:auto'); else if (jc === 'right' || jc === 'end') st.push('margin-left:auto');
      else if (ind && +at(ind, 'w') > 0) st.push(`margin-left:${pt(at(ind, 'w'))}pt`);
      // rows and cells, with the column each cell starts at (for merged cells)
      const rows = kids(t, 'tr').map((tr) => {
        let col = 0;
        const cells = [];
        for (const c of tr.children) {
          const tcs = c.localName === 'tc' ? [c] : c.localName === 'sdt' ? kids(kid(c, 'sdtContent'), 'tc') : [];
          for (const tc of tcs) {
            const p = kid(tc, 'tcPr'), span = Math.max(1, +at(kid(p, 'gridSpan'), 'val') || 1), vm = kid(p, 'vMerge');
            cells.push({ tc, p, col, span, vm: vm ? (at(vm, 'val') === 'restart' ? 'start' : 'more') : null });
            col += span;
          }
        }
        return { tr, cells };
      });
      const nCols = Math.max(grid.length, ...rows.map((r) => r.cells.reduce((a, c) => a + c.span, 0)));
      const side = (p, s, alt) => line(kid(kid(p, 'tcBorders'), s) || kid(kid(p, 'tcBorders'), alt));
      const pad = (p, s, alt, dflt) => { const m = kid(kid(p, 'tcMar'), s) || kid(kid(p, 'tcMar'), alt) || kid(cm, s) || kid(cm, alt); return m && at(m, 'w') != null ? pt(at(m, 'w')) : dflt; };
      const out = [`<table class="wt" style='${st.join(';')}'>`];
      if (total) out.push('<colgroup>' + grid.map((g) => `<col style='width:${Math.round((g / total) * 10000) / 100}%'>`).join('') + '</colgroup>');
      out.push('<tbody>');
      for (let ri = 0; ri < rows.length; ri++) {
        const { tr, cells } = rows[ri];
        const h = kid(kid(tr, 'trPr'), 'trHeight');
        out.push(h && +at(h, 'val') ? `<tr style='height:${pt(at(h, 'val'))}pt'>` : '<tr>');
        for (const c of cells) {
          if (c.vm === 'more') continue;   // covered by the cell above
          let rowspan = 1;
          if (c.vm === 'start') for (let k = ri + 1; k < rows.length; k++) { const below = rows[k].cells.find((x) => x.col === c.col); if (below && below.vm === 'more') rowspan++; else break; }
          const cs = [], p = c.p, shd = kid(p, 'shd');
          if (shd && hex(at(shd, 'fill'))) cs.push(`background:${hex(at(shd, 'fill'))}`);
          const edge = { top: ri === 0, bottom: ri + rowspan >= rows.length, left: c.col === 0, right: c.col + c.span >= nCols };
          for (const [s, alt, inside] of [['top', 'top', 'insideH'], ['left', 'start', 'insideV'], ['bottom', 'bottom', 'insideH'], ['right', 'end', 'insideV']]) {
            const b = side(p, s, alt) || (tb ? line(kid(tb, edge[s] ? s : inside) || (edge[s] ? kid(tb, alt) : null)) : null);
            if (b) cs.push(`border-${s}:${b.css}`);
          }
          cs.push(`padding:${pad(p, 'top', 'top', 0)}pt ${pad(p, 'right', 'end', 5.4)}pt ${pad(p, 'bottom', 'bottom', 0)}pt ${pad(p, 'left', 'start', 5.4)}pt`);
          const va = at(kid(p, 'vAlign'), 'val');
          if (va === 'center') cs.push('vertical-align:middle'); else if (va === 'bottom') cs.push('vertical-align:bottom');
          const inner = await blocksHTML(c.tc, false);
          out.push(`<td${c.span > 1 ? ` colspan="${c.span}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''} style='${cs.join(';')}'>${inner || '<br>'}</td>`);
        }
        out.push('</tr>');
      }
      out.push('</tbody></table>');
      return out.join('');
    };

    // ---------- paragraphs, lists, tables, in order ----------
    const blocksHTML = async (container, top) => {
      const out = [], lists = [];
      const closeTo = (n) => { while (lists.length > n) out.push(`</li></${lists.pop().tag}>`); };
      const pageBreak = () => { closeTo(0); if (top && out.length) out.push(BREAK); };
      let brk = '';   // whether the end of the paragraph before was put in, or taken out, as a tracked change
      const para = async (b) => {
        const e = kid(b, 'pPr'), direct = pp(e), lead = brk, mk = kid(e, 'rPr');
        const sg = (tag, key) => { const m = CC.WSuggest && kid(mk, tag); return m ? ` data-${key}="${CC.WSuggest.signOf(at(m, 'author') || '?', Date.parse(at(m, 'date') || '') || 0, CC.uid('s'))}"` : ''; };
        brk = sg('ins', 'sp') + sg('del', 'sj');
        const P = Object.assign(styleP(direct.style), direct), R = styleR(direct.style);
        const ctx = { R, boxes: [], any: false, breakBefore: false, breakAfter: false };
        let inner = await inlineHTML(b, ctx);
        // a picture with its caption, and a picture with text beside it, as this app writes them
        if (ctx.fig) inner = inner.replace(/^((?:(?!<br>)[\s\S])*<img(?:(?!<br>)[\s\S])*)<br>([\s\S]*)$/, '$1<span class="cap">$2</span>');
        const fr = kid(e, 'framePr'), side = fr && !at(fr, 'dropCap') && /^(left|right)$/.test(at(fr, 'xAlign') || '') && /<img/.test(inner) ? at(fr, 'xAlign')[0] : '';
        const picLook = (css) => {
          if (!side && !(ctx.fig && /<img/.test(inner))) return css;
          const st = ((css.match(/style=(["'])([\s\S]*?)\1/) || [])[2] || '').replace(/(^|;)\s*(margin|text-indent)[^;]*/g, '$1');
          const w = side && +at(fr, 'w') ? `width:${Math.round(+at(fr, 'w') / 15)}px;` : '';
          return ` class="pic${side ? ' pic-' + side : ''}"${w || st ? ` style='${w}${st}'` : ''}`;
        };
        const sect = kid(e, 'sectPr'), sectBreak = sect && (at(kid(sect, 'type'), 'val') || 'nextPage') !== 'continuous';
        if (P.pbb || ctx.breakBefore) pageBreak();
        if (inner || !(ctx.breakBefore || ctx.breakAfter)) {
          const name = (styles[direct.style] && styles[direct.style].name) || direct.style || '';
          // a heading with a number is a heading, not a list: "1, 1.1, 1.2" is drawn from the page setting
          const isHead = /^(title|heading ?[1-9])$/i.test(name);
          if (isHead && P.numId && P.numId !== '0' && nums[P.numId] && /^heading/i.test(name)) headNumbered = true;
          const lv = !isHead && P.numId && P.numId !== '0' && nums[P.numId] ? nums[P.numId][P.ilvl || 0] || nums[P.numId].find(Boolean) || { tag: 'ul' } : null;
          if (lv) {
            const depth = Math.min(P.ilvl || 0, lists.length);   // a list can only go one level deeper at a time
            // the number this item carries in the file: numbering goes on across other paragraphs until the file restarts it
            const c = counts[numAbs[P.numId]] || (counts[numAbs[P.numId]] = []), L = P.ilvl || 0;
            if (!usedNum[P.numId]) { usedNum[P.numId] = 1; for (const [ol, v] of numOver[P.numId] || []) c[ol] = +v - 1; }
            c[L] = (c[L] == null ? (lv.start || 1) - 1 : c[L]) + 1; c.length = L + 1;
            closeTo(depth + 1);
            const cur = lists[depth];
            if (cur && (cur.tag !== lv.tag || cur.numId !== P.numId)) closeTo(depth);
            if (lists.length === depth + 1) out.push('</li>');
            else { out.push(`<${lv.tag}${lv.type ? ` type="${lv.type}"` : ''}${lv.tag === 'ol' && c[L] !== 1 ? ` start="${c[L]}"` : ''}>`); lists.push({ tag: lv.tag, numId: P.numId }); }
            out.push(`<li${src(b)}${lead}${cssOf(P, R, 'li')}>${inner || '<br>'}`);
          } else {
            closeTo(0);
            const tag = /^title$/i.test(name) ? 'h1' : /^heading ?1$/i.test(name) ? 'h2' : /^heading ?2$/i.test(name) ? 'h3' : /^heading ?[3-9]$/i.test(name) ? 'h4' : 'p';
            out.push(`<${tag}${src(b)}${lead}${tag === 'p' ? picLook(cssOf(P, R, 'p')) : cssOf(P, R, 'h')}>${inner || '<br>'}</${tag}>`);
          }
        }
        for (const box of ctx.boxes) { closeTo(0); out.push(`<div class="callout">${(await blocksHTML(box, false)) || '<p><br></p>'}</div>`); }
        if (ctx.breakAfter || sectBreak) pageBreak();
      };
      const each = async (parent) => {
        for (const b of parent.children) {
          const n = b.localName;
          if (n === 'p') await para(b);
          else if (n === 'tbl') { closeTo(0); out.push(await tableHTML(b)); }
          else if (n === 'sdt') { const sc = kid(b, 'sdtContent'); if (sc) await each(sc); }
          else if (n === 'customXml' || n === 'ins' || n === 'moveTo' || n === 'smartTag') await each(b);
          else if (n === 'AlternateContent') { const pick = kid(b, 'Choice') || kid(b, 'Fallback'); if (pick) await each(pick); }
        }
      };
      await each(container);
      closeTo(0);
      return out.join('');
    };

    let headNumbered = false;
    let html = await blocksHTML(bodyEl, true);
    html = html.replace(new RegExp(`(?:${BREAK})+$`), '');   // a page break with nothing after it is not a page
    if (notes.length) {
      const lines = [];
      for (let i = 0; i < notes.length; i++) {
        const parts = [];
        for (const p of notes[i].getElementsByTagNameNS('*', 'p')) parts.push(await inlineHTML(p, { R: {}, boxes: [], any: false }));
        lines.push(`<p><sup>${i + 1}</sup> ${parts.filter(Boolean).join('<br>')}</p>`);
      }
      html += `<div class="footnotes">${lines.join('')}</div>`;
    }

    // ---------- page set-up, header and footer ----------
    const page = { font: base.font || '', fontSize: base.size };
    if (headNumbered) page.headNums = true;
    if (notes.some((n) => n.localName === 'footnote')) page.notesAt = 'page';
    const sect = kid(bodyEl, 'sectPr') || [...bodyEl.getElementsByTagNameNS('*', 'sectPr')].pop();
    const edgeText = async (kind) => {
      const ref = kids(sect, kind + 'Reference').find((r) => (at(r, 'type') || 'default') === 'default');
      const hx = ref && rels[rid(ref)] ? await xml(part(rels[rid(ref)])) : null;
      if (!hx) return { text: '', pageNo: false };
      let pageNo = false, numP = null, total = false;
      const inSimple = (n) => { for (let q = n.parentElement; q; q = q.parentElement) if (q.localName === 'fldSimple') return true; return false; };
      const lines = [];
      for (const p of hx.getElementsByTagNameNS('*', 'p')) {
        let t = '', inField = 0;
        for (const n of p.getElementsByTagNameNS('*', '*')) {
          const ln = n.localName;
          if (ln === 'fldChar') { const ty = at(n, 'fldCharType'); if (ty === 'begin') inField++; else if (ty === 'end') inField = Math.max(0, inField - 1); }
          else if (ln === 'instrText' || ln === 'fldSimple') {
            const code = ln === 'instrText' ? n.textContent : at(n, 'instr') || '';
            if (/(^|\s)PAGE(\s|$)/.test(code)) { pageNo = true; numP = p; }
            if (/(^|\s)(NUMPAGES|SECTIONPAGES)(\s|$)/.test(code)) total = true;
          }
          else if (ln === 't' && !inField && !inSimple(n)) t += n.textContent;
          else if (ln === 'tab' && !inField) t += '   ';
        }
        if (t.trim()) lines.push(t.trim());
      }
      // how the number is written and where it sits on its line, read from the paragraph that holds it
      let side = 'l', words = '';
      if (numP) {
        const jc = at(kid(kid(numP, 'pPr'), 'jc'), 'val');
        side = jc === 'center' ? 'c' : jc === 'right' || jc === 'end' ? 'r' : numP.getElementsByTagNameNS('*', 'tab').length || numP.getElementsByTagNameNS('*', 'ptab').length ? 'r' : 'l';
        for (const n of numP.getElementsByTagNameNS('*', 't')) words += n.textContent;
      }
      let text = lines.join('   ');
      if (pageNo) text = text.replace(/\s*\bpage\b\s*(of)?\s*$/i, '').replace(/[\s|·–-]+$/, '').trim();   // "Page 3": the number is added by the app
      return { text, pageNo, side, total, word: /\bpage\b/i.test(words), dash: /-\s*-|–\s*–/.test(words.replace(/\d/g, '')), slash: /\//.test(words) };
    };
    if (sect) {
      const sz = kid(sect, 'pgSz'), mar = kid(sect, 'pgMar'), cols = kid(sect, 'cols');
      if (sz && +at(sz, 'w') && +at(sz, 'h')) {
        let w = +at(sz, 'w') / 15, h = +at(sz, 'h') / 15;
        page.landscape = w > h || at(sz, 'orient') === 'landscape';
        if (w > h) [w, h] = [h, w];
        page.size = nearest(PAPER, (p) => Math.abs(p[0] - w) + Math.abs(p[1] - h));
      }
      if (mar && at(mar, 'left') != null) { const m = (+at(mar, 'left') + +(at(mar, 'right') ?? at(mar, 'left'))) / 2 / 15; page.margin = nearest(MARGINS, (v) => Math.abs(v - m));
        // sides that are not one of the four sizes keep the file's own widths
        const own = ['left', 'right'].map((k) => Math.max(0, Math.round(+(at(mar, k) ?? at(mar, 'left')) / 15)));
        if (own.some((v) => Math.abs(v - MARGINS[page.margin]) > 1)) [page.left, page.right] = own; }
      if (kid(sect, 'lnNumType')) page.lineNums = true;
      if (cols && +at(cols, 'num') > 1) page.columns = Math.min(3, +at(cols, 'num'));
      const head = await edgeText('header'), foot = await edgeText('footer');
      page.header = head.text; page.footer = foot.text; page.pageNumbers = head.pageNo || foot.pageNo;
      if (page.pageNumbers) {
        const e = foot.pageNo ? foot : head, pt = kid(sect, 'pgNumType'), fmt = at(pt, 'fmt') || '';
        const style = fmt === 'lowerRoman' ? 'roman' : fmt === 'upperRoman' ? 'ROMAN' : fmt === 'lowerLetter' ? 'alpha' : e.total ? (e.word ? 'pageof' : e.slash ? 'slash' : 'of') : e.word ? 'page' : e.dash || fmt === 'numberInDash' ? 'dash' : 'n';
        page.num = { style, pos: (foot.pageNo ? 'b' : 't') + e.side, start: at(pt, 'start') != null && at(pt, 'start') !== '' ? Math.max(0, +at(pt, 'start') || 0) : 1, skipFirst: !!kid(sect, 'titlePg') };
      }
    }
    return { comments: talk, title: file.name.replace(/\.(docx|docm|dotx|dotm|doc)$/i, ''), html, page, mark, size: u8.length, bytes: u8, src: { main, xml: x, ps: srcPs, ns: bodyEl.namespaceURI, prefix: bodyEl.prefix || '' } };
  };

  return D;
})();
