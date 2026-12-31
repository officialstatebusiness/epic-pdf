'use strict';
// EPIC's own PDF writer for flattened PDFs: one picture per page plus real PDF features —
// document info, bookmarks (outline), clickable links, attached files, password protection
// with permissions (the standard 128-bit security handler from the public PDF format), and
// a PDF/A-2b layout (XMP metadata + sRGB output intent). Written from the published PDF
// specification; MD5 and RC4 below are written for this app.

CC.PDFW = (() => {
  const W = {};

  // ---------- MD5 (RFC 1321) ----------
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  W.md5 = (bytes) => {
    const n = bytes.length, total = ((n + 8) >> 6) * 64 + 64;
    const m = new Uint8Array(total); m.set(bytes); m[n] = 0x80;
    const bits = n * 8; for (let i = 0; i < 8; i++) m[total - 8 + i] = Math.floor(bits / 2 ** (8 * i)) & 255;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) M[i] = m[off + i * 4] | (m[off + i * 4 + 1] << 8) | (m[off + i * 4 + 2] << 16) | (m[off + i * 4 + 3] << 24);
      let A = a0, B = b0, C = c0, Dd = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & Dd); g = i; } else if (i < 32) { F = (Dd & B) | (~Dd & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ Dd; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~Dd); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0;
        A = Dd; Dd = C; C = B; B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + Dd) >>> 0;
    }
    const out = new Uint8Array(16);
    [a0, b0, c0, d0].forEach((v, i) => { for (let j = 0; j < 4; j++) out[i * 4 + j] = (v >>> (8 * j)) & 255; });
    return out;
  };
  // ---------- RC4 ----------
  W.rc4 = (key, data) => {
    const s = new Uint8Array(256); for (let i = 0; i < 256; i++) s[i] = i;
    for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
    const out = new Uint8Array(data.length);
    for (let k = 0, i = 0, j = 0; k < data.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[k] = data[k] ^ s[(s[i] + s[j]) & 255]; }
    return out;
  };
  const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const PAD = new Uint8Array([0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a]);
  const padPw = (pw) => { const b = CC.utf8(pw || '').slice(0, 32); return cat(b, PAD.slice(0, 32 - b.length)); };
  const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

  // the standard security handler, revision 3, 128-bit key
  const security = (userPw, ownerPw, perms, id0) => {
    let h = W.md5(padPw(ownerPw || userPw));
    for (let i = 0; i < 50; i++) h = W.md5(h);
    const okey = h.slice(0, 16);
    let O = W.rc4(okey, padPw(userPw));
    for (let i = 1; i <= 19; i++) O = W.rc4(okey.map((b) => b ^ i), O);
    const P = perms | 0;
    const pb = new Uint8Array([P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255]);
    let key = W.md5(cat(padPw(userPw), O, pb, id0));
    for (let i = 0; i < 50; i++) key = W.md5(key.slice(0, 16));
    key = key.slice(0, 16);
    let U = W.rc4(key, W.md5(cat(PAD, id0)));
    for (let i = 1; i <= 19; i++) U = W.rc4(key.map((b) => b ^ i), U);
    U = cat(U, new Uint8Array(16));
    return { key, O, U, P };
  };
  // permission bits (1-based, from the PDF format): 3 print, 4 change, 5 copy, 6 comment, 9 fill forms, 10 accessibility, 11 assemble, 12 high-quality print
  W.perms = (o) => {
    let p = 0xfffff0c0 | 0;
    const set = (bit, on) => { if (on) p |= 1 << (bit - 1); };
    set(3, o.print !== false); set(12, o.print !== false); set(4, o.change !== false); set(5, o.copy !== false); set(6, o.comment !== false); set(9, o.forms !== false); set(10, true); set(11, o.change !== false);
    return p;
  };

  // ---------- text helpers ----------
  const utf16 = (s) => { const out = [0xfe, 0xff]; for (const ch of String(s)) { const c = ch.codePointAt(0); if (c > 0xffff) { const v = c - 0x10000; const hi = 0xd800 + (v >> 10), lo = 0xdc00 + (v & 1023); out.push(hi >> 8, hi & 255, lo >> 8, lo & 255); } else out.push(c >> 8, c & 255); } return new Uint8Array(out); };
  const xmlEsc = (s) => String(s || '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  const pdfDate = (d) => { const z = (n) => String(n).padStart(2, '0'); const o = -d.getTimezoneOffset(); return `D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}${o >= 0 ? '+' : '-'}${z(Math.floor(Math.abs(o) / 60))}'${z(Math.abs(o) % 60)}'`; };
  const isoDate = (d) => { const z = (n) => String(n).padStart(2, '0'); const o = -d.getTimezoneOffset(); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}${o >= 0 ? '+' : '-'}${z(Math.floor(Math.abs(o) / 60))}:${z(Math.abs(o) % 60)}`; };

  // opts: { scale, quality, pdfa, icc (Uint8Array), userPassword, ownerPassword, permissions:{print,copy,change,comment,forms}, attachments: bool }
  W.write = async (doc, pages, opts = {}) => {
    await CC.R.preload(doc);
    const scale = opts.scale || 2, quality = opts.quality || 0.9;
    const pdfa = !!opts.pdfa;
    const encrypt = !pdfa && (opts.userPassword || opts.ownerPassword);
    const id0 = crypto.getRandomValues(new Uint8Array(16));
    // without its own owner password, permissions could be lifted with the open password, so make a random one
    const owner = opts.ownerPassword && opts.ownerPassword !== opts.userPassword ? opts.ownerPassword : CC.bytesToB64(crypto.getRandomValues(new Uint8Array(18)));
    const sec = encrypt ? security(opts.userPassword || '', owner, W.perms(opts.permissions || {}), id0) : null;
    const objKey = (n) => { const k = W.md5(cat(sec.key, new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, 0, 0]))); return k.slice(0, 16); };
    const encBytes = (n, b) => (sec ? W.rc4(objKey(n), b) : b);
    const str = (n, s) => `<${hex(encBytes(n, utf16(s)))}>`;
    const strA = (n, s) => `<${hex(encBytes(n, CC.utf8(s)))}>`;

    // allocate object numbers
    let next = 1;
    const num = () => next++;
    const catalogN = num(), pagesN = num(), infoN = num();
    const pageNs = pages.map(() => ({ page: num(), content: num(), image: num(), annots: [] }));
    const meta = doc.meta || {};
    const outline = (doc.bookmarks || []).map((b) => ({ b, i: pages.findIndex((p) => p.id === b.page) })).filter((x) => x.i >= 0);
    const outlineN = outline.length ? num() : 0;
    outline.forEach((o) => (o.n = num()));
    const atts = !pdfa && opts.attachments !== false ? (doc.attachments || []) : [];
    const attNs = atts.map(() => ({ spec: num(), file: num() }));
    const namesN = atts.length ? num() : 0;
    const xmpN = pdfa ? num() : 0, iccN = pdfa && opts.icc ? num() : 0;
    const encN = sec ? num() : 0;

    const chunks = []; const offsets = []; let len = 0;
    const put = (x) => { const b = typeof x === 'string' ? CC.utf8(x) : x; chunks.push(b); len += b.length; };
    const obj = (n, body, stream) => {
      offsets[n] = len;
      put(`${n} 0 obj\n${body}\n`);
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    };
    put(pdfa ? '%PDF-1.7\n%\xE2\xE3\xCF\xD3\n' : '%PDF-1.6\n%\xE2\xE3\xCF\xD3\n');

    // pages
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], N = pageNs[i];
      const cv = CC.R.pageCanvas(p, doc, scale);
      const jpg = new Uint8Array(await (await CC.canvasToBlob(cv, 'image/jpeg', quality)).arrayBuffer());
      const Wd = CC.round(p.w * 0.75, 2), Ht = CC.round(p.h * 0.75, 2);
      // links on this page
      const annots = [];
      for (const n of p.items) {
        if (!n.link || n.hidden) continue;
        const bb = CC.aabb([n]);
        const rect = `[${CC.round(bb.x * 0.75, 2)} ${CC.round((p.h - bb.y - bb.h) * 0.75, 2)} ${CC.round((bb.x + bb.w) * 0.75, 2)} ${CC.round((p.h - bb.y) * 0.75, 2)}]`;
        const an = num();
        let action = '';
        const m = /^#page:(.+)$/.exec(n.link);
        if (m) { const ti = pages.findIndex((q) => q.id === m[1]); if (ti < 0) continue; action = `/Dest [${pageNs[ti].page} 0 R /Fit]`; }
        else if (/^(https?:|mailto:)/i.test(n.link)) action = `/A << /S /URI /URI ${strA(an, n.link)} >>`;
        else continue;
        annots.push({ n: an, body: `<< /Type /Annot /Subtype /Link /Rect ${rect} /Border [0 0 0] /F 4 ${action} >>` });
      }
      N.annots = annots;
      const content = CC.utf8(`q ${Wd} 0 0 ${Ht} 0 0 cm /Im0 Do Q`);
      obj(N.page, `<< /Type /Page /Parent ${pagesN} 0 R /MediaBox [0 0 ${Wd} ${Ht}] /Resources << /XObject << /Im0 ${N.image} 0 R >> >> /Contents ${N.content} 0 R${annots.length ? ` /Annots [${annots.map((a) => a.n + ' 0 R').join(' ')}]` : ''} >>`);
      const c2 = encBytes(N.content, content);
      obj(N.content, `<< /Length ${c2.length} >>`, c2);
      const j2 = encBytes(N.image, jpg);
      obj(N.image, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j2.length} >>`, j2);
      for (const a of annots) obj(a.n, a.body);
      await new Promise((r) => setTimeout(r, 0));
    }
    obj(pagesN, `<< /Type /Pages /Kids [${pageNs.map((x) => x.page + ' 0 R').join(' ')}] /Count ${pages.length} >>`);

    // outline (bookmarks), nested by level
    if (outline.length) {
      const root = { n: outlineN, kids: [], level: -1 }; const stack = [root];
      for (const o of outline) {
        const lv = CC.clamp(o.b.level || 0, 0, 4);
        while (stack.length > 1 && stack[stack.length - 1].level >= lv) stack.pop();
        const parent = stack[stack.length - 1];
        const node = { n: o.n, title: o.b.title || 'Untitled', page: pageNs[o.i].page, kids: [], level: lv, parent };
        parent.kids.push(node); stack.push(node);
      }
      const count = (x) => x.kids.reduce((s, k) => s + 1 + count(k), 0);
      const emit = (x) => {
        x.kids.forEach((k, i) => {
          const parts = [`/Title ${str(k.n, k.title)}`, `/Parent ${x.n} 0 R`, `/Dest [${k.page} 0 R /Fit]`];
          if (i > 0) parts.push(`/Prev ${x.kids[i - 1].n} 0 R`);
          if (i < x.kids.length - 1) parts.push(`/Next ${x.kids[i + 1].n} 0 R`);
          if (k.kids.length) parts.push(`/First ${k.kids[0].n} 0 R /Last ${k.kids[k.kids.length - 1].n} 0 R /Count ${count(k)}`);
          obj(k.n, `<< ${parts.join(' ')} >>`);
          emit(k);
        });
      };
      obj(outlineN, `<< /Type /Outlines /First ${root.kids[0].n} 0 R /Last ${root.kids[root.kids.length - 1].n} 0 R /Count ${count(root)} >>`);
      emit(root);
    }

    // attachments
    atts.forEach((a, i) => {
      const N = attNs[i], data = CC.dataUrlToBytes(a.data), d2 = encBytes(N.file, data);
      obj(N.file, `<< /Type /EmbeddedFile /Length ${d2.length} /Params << /Size ${data.length} >> >>`, d2);
      obj(N.spec, `<< /Type /Filespec /F ${str(N.spec, a.name)} /UF ${str(N.spec, a.name)} /EF << /F ${N.file} 0 R /UF ${N.file} 0 R >> >>`);
    });
    if (namesN) obj(namesN, `<< /Names [${atts.map((a, i) => `${str(namesN, a.name)} ${attNs[i].spec} 0 R`).join(' ')}] >>`);

    // info + XMP
    const now = new Date();
    const title = meta.title || doc.title || 'Untitled';
    const info = [`/Title ${str(infoN, title)}`, `/Producer ${str(infoN, 'EPIC PDF')}`, `/Creator ${str(infoN, 'EPIC PDF')}`, `/CreationDate ${strA(infoN, pdfDate(now))}`, `/ModDate ${strA(infoN, pdfDate(now))}`];
    if (meta.author) info.push(`/Author ${str(infoN, meta.author)}`);
    if (meta.subject) info.push(`/Subject ${str(infoN, meta.subject)}`);
    if (meta.keywords) info.push(`/Keywords ${str(infoN, meta.keywords)}`);
    obj(infoN, `<< ${info.join(' ')} >>`);
    if (pdfa) {
      const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
        `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>` +
        `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>` +
        (meta.author ? `<dc:creator><rdf:Seq><rdf:li>${xmlEsc(meta.author)}</rdf:li></rdf:Seq></dc:creator>` : '') +
        (meta.subject ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(meta.subject)}</rdf:li></rdf:Alt></dc:description>` : '') + `</rdf:Description>` +
        `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreateDate>${isoDate(now)}</xmp:CreateDate><xmp:ModifyDate>${isoDate(now)}</xmp:ModifyDate><xmp:CreatorTool>EPIC PDF</xmp:CreatorTool></rdf:Description>` +
        `<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>EPIC PDF</pdf:Producer>${meta.keywords ? `<pdf:Keywords>${xmlEsc(meta.keywords)}</pdf:Keywords>` : ''}</rdf:Description>` +
        `</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
      const xb = CC.utf8(xmp);
      obj(xmpN, `<< /Type /Metadata /Subtype /XML /Length ${xb.length} >>`, xb);
      if (iccN) obj(iccN, `<< /N 3 /Length ${opts.icc.length} >>`, opts.icc);
    }
    if (sec) obj(encN, `<< /Filter /Standard /V 2 /R 3 /Length 128 /O <${hex(sec.O)}> /U <${hex(sec.U)}> /P ${sec.P} >>`);

    const cat2 = [`/Type /Catalog /Pages ${pagesN} 0 R`];
    if (outlineN) cat2.push(`/Outlines ${outlineN} 0 R /PageMode /UseOutlines`);
    if (namesN) cat2.push(`/Names << /EmbeddedFiles ${namesN} 0 R >>`);
    if (meta.lang) cat2.push(`/Lang ${str(catalogN, meta.lang)}`);
    if (pdfa) { cat2.push(`/Metadata ${xmpN} 0 R`); if (iccN) cat2.push(`/OutputIntents [<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB IEC61966-2.1) /Info (sRGB IEC61966-2.1) /DestOutputProfile ${iccN} 0 R >>]`); }
    obj(catalogN, `<< ${cat2.join(' ')} >>`);

    const total = next;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offsets[i] || 0).padStart(10, '0') + ' 00000 n \n';
    put(x + `trailer\n<< /Size ${total} /Root ${catalogN} 0 R /Info ${infoN} 0 R /ID [<${hex(id0)}> <${hex(id0)}>]${sec ? ` /Encrypt ${encN} 0 R` : ''} >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  };

  return W;
})();
