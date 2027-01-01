'use strict';
// Exporters: PNG, JPG, SVG, PDF (vector through the desktop app, or flat from our own
// PDF writer), slide decks (.pptx from our own OOXML writer) and the .epic file itself.

CC.X = (() => {
  const X = {};
  const enc = (s) => CC.utf8(s);

  X.pageImage = async (doc, page, fmt = 'png', scale = 1, quality = 0.92, transparent = false) => {
    await CC.R.preload(doc);
    const cv = CC.R.pageCanvas(page, doc, scale, { transparent: transparent && fmt === 'png' });
    if (fmt === 'jpg') {
      const c2 = document.createElement('canvas');
      c2.width = cv.width; c2.height = cv.height;
      const x = c2.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(cv, 0, 0);
      return CC.canvasToBlob(c2, 'image/jpeg', quality);
    }
    return CC.canvasToBlob(cv, 'image/png');
  };

  X.svg = async (doc, page) => { await CC.R.preload(doc); return CC.R.pageSvg(page, doc); };

  // ---------- our own PDF writer: one JPEG picture per page ----------
  X.flatPdf = async (doc, pages, scale = 2, quality = 0.9) => {
    await CC.R.preload(doc);
    const chunks = [], offsets = [];
    let len = 0;
    const put = (x) => { const b = typeof x === 'string' ? enc(x) : x; chunks.push(b); len += b.length; };
    const obj = (n, body, stream) => {
      offsets[n] = len;
      put(`${n} 0 obj\n${body}\n`);
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    };
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], n = 3 + i * 3;
      const cv = CC.R.pageCanvas(p, doc, scale);
      const jpg = new Uint8Array(await (await CC.canvasToBlob(cv, 'image/jpeg', quality)).arrayBuffer());
      const W = CC.round(p.w * 0.75, 2), H = CC.round(p.h * 0.75, 2);
      const content = enc(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${content.length} >>`, content);
      obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
    }
    const total = 3 + pages.length * 3;
    const xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    put(x + `trailer\n<< /Size ${total} /Root 1 0 R /Info << /Producer (EPIC PDF) /Title (${(doc.title || '').replace(/[()\\]/g, '')}) >> >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  };

  // HTML holding every page as SVG, stacked with no gaps — the desktop app turns this into a vector PDF.
  X.vectorHtml = async (doc, pages) => {
    await CC.R.preload(doc);
    const faces = Object.entries(doc.fonts).map(([f, v]) => `@font-face{font-family:"${f}";src:url(${v.src});}`).join('');
    const maxW = Math.max(...pages.map((p) => p.w));
    // Chromium takes one paper size per document unless each page names its own.
    const mixed = CC.Host.kind === 'win' && pages.some((p) => p.w !== pages[0].w || p.h !== pages[0].h);
    const named = mixed ? pages.map((p, i) => `@page pg${i}{margin:0;size:${p.w}px ${p.h}px}`).join('') : '';
    const body = pages.map((p, i) => `<div class="pg" style="${mixed ? `page:pg${i};` : ''}width:${p.w}px;height:${p.h}px">${CC.R.pageSvg(p, doc)}</div>`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${faces}html,body{margin:0;padding:0;background:#fff;width:${maxW}px}.pg{overflow:hidden;break-after:page;page-break-after:always}.pg svg{display:block}@page{margin:0;size:${pages[0].w}px ${pages[0].h}px}${named}</style></head><body>${body}</body></html>`;
  };

  // ---------- slide decks (.pptx) ----------
  const EMU = 9525; // per CSS pixel
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const emptyTree = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const rels = (list) => xmlHead + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join('')}</Relationships>`;

  const theme = () => {
    const sc = (c) => `<a:srgbClr val="${c}"/>`;
    const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
    const ln = (w) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`;
    return xmlHead + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Epic"><a:themeElements>` +
      `<a:clrScheme name="Epic"><a:dk1>${sc('1D1B2E')}</a:dk1><a:lt1>${sc('FFFFFF')}</a:lt1><a:dk2>${sc('2B2A3D')}</a:dk2><a:lt2>${sc('F1EEFB')}</a:lt2>` +
      `<a:accent1>${sc('7C5CFF')}</a:accent1><a:accent2>${sc('22C5D8')}</a:accent2><a:accent3>${sc('FF6F91')}</a:accent3><a:accent4>${sc('FFC75F')}</a:accent4><a:accent5>${sc('45D483')}</a:accent5><a:accent6>${sc('FF9F45')}</a:accent6>` +
      `<a:hlink>${sc('5B4BC4')}</a:hlink><a:folHlink>${sc('8A84B8')}</a:folHlink></a:clrScheme>` +
      `<a:fontScheme name="Epic"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
      `<a:fmtScheme name="Epic"><a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst><a:lnStyleLst>${ln(6350)}${ln(12700)}${ln(19050)}</a:lnStyleLst>` +
      `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
      `<a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
  };

  // A text box on a slide (2.10.2). Another program measures letters a little differently, so left to itself it
  // breaks lines at other words than EPIC did. So the lines are written out as EPIC laid them out (a line break after
  // each), the size is exact (hundredths of a point; it used to be cut down to whole points, which made the words
  // 1 to 2 % smaller), letter spacing is carried over, and a box without a background gets a little room to spare on
  // its free side, so that slightly wider letters do not start a line of their own. List marks are real list marks.
  // 2.10.3: that room is only what the longest line needs to be 8 % wider, and it stops at the slide's edge (2.10.2
  // widened every box by 8 %, which could push one past the edge). How much was added is noted in the shape, in the
  // file format's own place for a program's extra notes, so EPIC gets the box back exactly when it opens the file.
  X.SLIDE_NS = 'urn:epic-pdf:slides'; X.SLIDE_NOTE = '{E91C0C5A-7B1D-4E2F-9A63-45504943424F}';
  const textShape = (n, id, sx, sy, pw) => {
    const k = Math.min(sx, sy), ptc = (px) => Math.round(px * 0.75 * k * 100);
    const sz = Math.max(100, ptc(n.size));
    const col = CC.toHex6(n.color).slice(1).toUpperCase();
    const algn = { left: 'l', center: 'ctr', right: 'r' }[n.align] || 'l';
    const spc = n.ls ? ` spc="${ptc(((n.ls || 0) / 100) * n.size)}"` : '';
    const rPr = `<a:rPr lang="en-US" sz="${sz}" b="${n.weight >= 600 ? 1 : 0}" i="${n.italic ? 1 : 0}"${n.underline ? ' u="sng"' : ''}${spc} dirty="0"><a:solidFill><a:srgbClr val="${col}"/></a:solidFill><a:latin typeface="${CC.esc(n.font)}"/></a:rPr>`;
    let L = null;
    try { L = CC.R.layout(n); } catch (e) { L = null; }
    const emu = (px) => Math.round(px * sx * EMU);
    const paras = n.text.split('\n').map((t, i) => {
      const mine = L && L.lines ? L.lines.filter((ln) => ln.para === i) : [];
      const parts = mine.length ? mine.map((ln) => L.disp(ln.s.trimEnd())) : [n.upper ? t.toUpperCase() : t];
      const hang = n.list === 'bullet' || n.list === 'number' ? (mine.length ? mine[0].ind : n.size * 1.2) : 0;
      const first = !hang && mine.length ? mine[0].ind : 0;
      const mark = n.list === 'bullet' ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : n.list === 'number' ? `<a:buFont typeface="${CC.esc(n.font)}"/><a:buAutoNum type="arabicPeriod" startAt="${Math.min(32767, i + 1)}"/>` : '<a:buNone/>';
      return `<a:p><a:pPr marL="${emu(hang)}" indent="${emu(hang ? -hang : first)}" algn="${algn}"><a:lnSpc><a:spcPct val="${Math.round(n.lh * 83000)}"/></a:lnSpc>${mark}</a:pPr>` +
        parts.map((s2, j) => (j ? `<a:br>${rPr}</a:br>` : '') + `<a:r>${rPr}<a:t>${CC.esc(s2)}</a:t></a:r>`).join('') + '</a:p>';
    }).join('');
    const pad = n.bg ? n.bgPad || 0 : 0;
    // room to spare on the free side (not for a box with a background, which would show, nor a turned one)
    let x = n.x, w = n.w, sl = 0, sr = 0;
    if (n.wrap && !n.bg && !n.rot && L && L.lines) {
      const widest = L.lines.reduce((m, ln) => Math.max(m, ln.w || 0), 0);
      const need = Math.max(0, widest * 1.08 - n.w);
      const roomL = Math.max(0, n.x), roomR = Math.max(0, (pw || Infinity) - (n.x + n.w));
      if (algn === 'ctr') sl = sr = Math.min(need / 2, roomL, roomR); else if (algn === 'r') sl = Math.min(need, roomL); else sr = Math.min(need, roomR);
      x -= sl; w += sl + sr;
    }
    const note = `<a:extLst><a:ext uri="${X.SLIDE_NOTE}"><epic:box xmlns:epic="${X.SLIDE_NS}" l="${Math.round(sl * sx * EMU)}" r="${Math.round(sr * sx * EMU)}"/></a:ext></a:extLst>`;
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}">${note}</p:cNvPr><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr><a:xfrm${n.rot ? ` rot="${Math.round(n.rot * 60000)}"` : ''}><a:off x="${Math.round(x * sx * EMU)}" y="${Math.round(n.y * sy * EMU)}"/><a:ext cx="${Math.round(w * sx * EMU)}" cy="${Math.round(n.h * sy * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
      (n.bg ? `<a:solidFill><a:srgbClr val="${CC.toHex6(n.bg).slice(1)}"/></a:solidFill>` : '<a:noFill/>') + '</p:spPr>' +
      `<p:txBody><a:bodyPr wrap="${n.wrap ? 'square' : 'none'}" lIns="${Math.round(pad * EMU)}" tIns="${Math.round(pad * EMU)}" rIns="${Math.round(pad * EMU)}" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
  };

  // Slide transitions and timing carried over to the .pptx (element effects are not).
  const pptxTransition = (p) => {
    const t = CC.Motion.transName(p.transition), d = { right: 'l', left: 'r', down: 'u', up: 'd' }[p.transDir || 'right'];
    const fx = { none: '', fade: '<p:fade/>', 'fade-dark': '<p:fade thruBlk="1"/>', 'fade-light': '<p:fade/>', push: `<p:push dir="${d}"/>`, cover: `<p:cover dir="${d}"/>`, reveal: `<p:pull dir="${d}"/>`,
      wipe: `<p:wipe dir="${d}"/>`, iris: '<p:circle/>', split: '<p:split orient="vert" dir="out"/>', blinds: '<p:blinds dir="horz"/>', checker: '<p:checker dir="horz"/>', clock: '<p:wheel spokes="1"/>',
      pixels: '<p:dissolve/>', zoom: '<p:zoom/>', 'zoom-out': '<p:zoom dir="out"/>', rise: `<p:cover dir="u"/>`, spin: '<p:zoom/>', flip: '<p:fade/>', cube: `<p:push dir="${d}"/>`, glide: '<p:fade/>' }[t] ?? '<p:fade/>';
    const adv = p.advance === 'auto' ? ` advTm="${Math.round((p.duration || 5) * 1000)}"` : '';
    if (!fx && !adv) return '';
    const spd = (p.transDur || 0.8) < 0.6 ? 'fast' : (p.transDur || 0.8) > 1.2 ? 'slow' : 'med';
    return `<p:transition spd="${spd}"${adv}>${fx}</p:transition>`;
  };

  // Every slide = a picture of the non-text artwork + real, editable text boxes on top.
  X.pptx = async (doc, pages) => {
    await CC.R.preload(doc);
    const W = pages[0].w, H = pages[0].h;
    const cx = CC.clamp(Math.round(W * EMU), 914400, 51206400), cy = CC.clamp(Math.round(H * EMU), 914400, 51206400);
    const files = [];
    const slideIds = [], ctSlides = [], presRels = [['rId1', `${REL}/slideMaster`, 'slideMasters/slideMaster1.xml']];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], k = i + 1;
      const sx = cx / EMU / p.w, sy = cy / EMU / p.h;
      const simple = (n) => n.kind === 'text' && !n.hidden && !n.stroke && !(n.flipX || n.flipY) && typeof n.color === 'string';
      const cv = CC.R.pageCanvas(p, doc, 2, { skip: simple });
      const png = new Uint8Array(await (await CC.canvasToBlob(cv, 'image/png')).arrayBuffer());
      files.push({ name: `ppt/media/image${k}.png`, data: png });
      let sid = 3;
      const texts = p.items.filter(simple).map((n) => { CC.R.fitText(n); return textShape(n, sid++, sx, sy, p.w); }).join('');
      const slide = xmlHead + `<p:sld ${NS}><p:cSld><p:spTree>${emptyTree}` +
        `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Artwork"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
        `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>${texts}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${pptxTransition(p)}</p:sld>`;
      files.push({ name: `ppt/slides/slide${k}.xml`, data: slide });
      files.push({ name: `ppt/slides/_rels/slide${k}.xml.rels`, data: rels([['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml'], ['rId2', `${REL}/image`, `../media/image${k}.png`]]) });
      slideIds.push(`<p:sldId id="${255 + k}" r:id="rId${k + 1}"/>`);
      presRels.push([`rId${k + 1}`, `${REL}/slide`, `slides/slide${k}.xml`]);
      ctSlides.push(`<Override PartName="/ppt/slides/slide${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    }
    const themeRid = `rId${pages.length + 2}`;
    presRels.push([themeRid, `${REL}/theme`, 'theme/theme1.xml']);
    files.push(
      { name: '[Content_Types].xml', data: xmlHead + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
        '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
        '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
        '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
        ctSlides.join('') + '</Types>' },
      { name: '_rels/.rels', data: rels([['rId1', `${REL}/officeDocument`, 'ppt/presentation.xml'], ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'], ['rId3', `${REL}/extended-properties`, 'docProps/app.xml']]) },
      { name: 'docProps/core.xml', data: xmlHead + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${CC.esc(doc.title || '')}</dc:title><dc:creator>EPIC PDF</dc:creator></cp:coreProperties>` },
      { name: 'docProps/app.xml', data: xmlHead + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>EPIC PDF</Application><Slides>${pages.length}</Slides></Properties>` },
      { name: 'ppt/presentation.xml', data: xmlHead + `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slideIds.join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>` },
      { name: 'ppt/_rels/presentation.xml.rels', data: rels(presRels) },
      { name: 'ppt/slideMasters/slideMaster1.xml', data: xmlHead + `<p:sldMaster ${NS}><p:cSld><p:spTree>${emptyTree}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>` },
      { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: rels([['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml'], ['rId2', `${REL}/theme`, '../theme/theme1.xml']]) },
      { name: 'ppt/slideLayouts/slideLayout1.xml', data: xmlHead + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${emptyTree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
      { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: rels([['rId1', `${REL}/slideMaster`, '../slideMasters/slideMaster1.xml']]) },
      { name: 'ppt/theme/theme1.xml', data: theme() },
    );
    // [Content_Types].xml must come first in the archive
    files.sort((a, b) => (a.name === '[Content_Types].xml' ? -1 : b.name === '[Content_Types].xml' ? 1 : 0));
    return CC.zip(files);
  };

  // ---------- the design file ----------
  X.designFile = (doc) => {
    const d = Object.assign({}, doc, { assets: CC.pruneAssets(doc) });
    return JSON.stringify(d);
  };

  return X;
})();

// One way to get PDF bytes everywhere: a sharp vector PDF from the desktop app when it can
// carry everything asked for, otherwise EPIC's own writer (flattened pages).
CC.X.pdfData = async (doc, pages, o = {}) => {
  const protect = !!(o.userPassword || o.ownerPassword);
  const extras = protect || (doc.bookmarks || []).length || (doc.attachments || []).length;
  const flat = o.flat || o.pdfa || !CC.Host.kind || (CC.Host.kind !== 'mac' && extras) || (doc.attachments || []).length;
  if (!flat) {
    const html = await CC.X.vectorHtml(doc, pages);
    const outline = (doc.bookmarks || []).map((b) => ({ title: b.title, level: b.level || 0, page: pages.findIndex((p) => p.id === b.page) })).filter((b) => b.page >= 0);
    const b64 = await CC.Host.call('pdfBytes', { html, pages: pages.map((p) => ({ w: p.w, h: p.h })), meta: Object.assign({ title: doc.title }, doc.meta || {}), outline, userPassword: o.userPassword || '', ownerPassword: o.ownerPassword || '', permissions: o.permissions || {} });
    return CC.b64ToBytes(b64);
  }
  if (o.pdfa && CC.Host.kind && !o.icc) { try { o.icc = CC.b64ToBytes(await CC.Host.call('iccProfile', {})); } catch (e) { /* PDF/A without an output intent */ } }
  return CC.PDFW.write(doc, pages, o);
};
CC.X.flatPdf = (doc, pages, scale = 2, quality = 0.9) => CC.PDFW.write(doc, pages, { scale, quality });
