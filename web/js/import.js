'use strict';
// Bringing things in: pictures (incl. animated GIFs), fonts, designs, PDFs, slide decks.

CC.I = (() => {
  const I = {};
  const E = () => CC.E;

  // ---------- pictures ----------
  I.addAsset = async (src, name, bytes, doc) => {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that picture.')); i.src = src; });
    const id = CC.uid('a');
    const animated = /^data:image\/gif/.test(src) && bytes ? CC.GIF.isAnimated(bytes) : false;
    (doc || E().doc).assets[id] = { name: name || 'Picture', src, w: img.naturalWidth, h: img.naturalHeight, animated };
    img.removeAttribute('src');   // only its size was needed; the decoded copy is given back now
    return id;
  };
  I.imageFiles = async (files, at) => {
    // while a document is being written the picture goes into it, at the cursor, and not onto the design behind it
    if (!at && CC.UI && CC.UI.mode === 'write' && CC.Pic) {
      for (const f of files) { try { await CC.Pic.place(await CC.blobToDataUrl(f), f.name); } catch (e) { CC.toast(`Could not read "${f.name}".`, 5000); } }
      return [];
    }
    const ids = [];
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const src = await CC.blobToDataUrl(f);
      const id = await I.addAsset(src, f.name, bytes);
      ids.push(id);
      CC.UI && CC.UI.addToLibrary(E().doc.assets[id]);
    }
    ids.forEach((id, i) => I.placeAsset(id, at && [at[0] + i * 30, at[1] + i * 30]));
    return ids;
  };
  // put a picture on the page; if dropped on an empty frame or picture, fill it instead
  I.placeAsset = (id, at, page) => {
    const ed = E(), p = page || ed.activePage(), a = ed.doc.assets[id];
    if (at) {
      const target = [...p.items].reverse().find((n) => n.kind === 'image' && !n.paint && !n.locked && (() => { const [lx, ly] = CC.toLocal(n, at[0], at[1]); return lx >= 0 && ly >= 0 && lx <= n.w && ly <= n.h; })());
      if (target) { target.asset = id; target.fit = { zoom: 1, fx: 0.5, fy: 0.5 }; ed.select(target.id); ed.commit(); return target; }
    }
    const sel = ed.selNodes();
    if (!at && sel.length === 1 && sel[0].kind === 'image' && !sel[0].asset && !sel[0].paint) { sel[0].asset = id; ed.commit(); return sel[0]; }
    const s = Math.min(1, (p.w * 0.6) / a.w, (p.h * 0.6) / a.h);
    const n = CC.make.image({ name: a.name.replace(/\.[^.]+$/, ''), asset: id, w: a.w * s, h: a.h * s });
    if (at) { n.x = at[0] - n.w / 2; n.y = at[1] - n.h / 2; } else { n.x = (p.w - n.w) / 2; n.y = (p.h - n.h) / 2; }
    return ed.add(n, p);
  };

  // ---------- fonts ----------
  I.registerFont = async (name, src) => {
    try { const ff = new FontFace(name, `url(${src})`); await ff.load(); document.fonts.add(ff); CC.R.layoutGen++; } catch (e) { console.warn('font', name, e); }
  };
  I.fontFiles = async (files) => {
    for (const f of files) {
      const name = f.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ');
      const src = await CC.blobToDataUrl(f);
      await I.registerFont(name, src);
      E().doc.fonts[name] = { src };
      CC.store.set('font:' + name, src);
      CC.toast(`Font "${name}" added.`);
    }
    E().emit('fonts'); E().req();
  };
  I.loadDocFonts = async (doc) => { for (const [n, f] of Object.entries(doc.fonts || {})) await I.registerFont(n, f.src); };

  // ---------- PDF (desktop app reads it with the system's PDF engine) ----------
  I.pdfPages = async (file, editable, doc) => {
      const b64 = CC.bytesToB64(new Uint8Array(await file.arrayBuffer()));
      const res = await CC.Host.call('pdfImport', { b64, scale: 2 });
      const pages = [];
      // Shapes that sit in the same place on most pages (a frame, corner pieces, a running line) are the paper, not
      // the content: they stay in the locked page picture. Counted here, once, for the whole file.
      const sigOf = (q) => [q.k, Math.round(q.x / 2), Math.round(q.y / 2), Math.round(q.w / 2), Math.round(q.h / 2), q.fill || '', q.stroke || ''].join('|');
      const seenOn = new Map();
      if (editable && res.pages.length >= 3) for (const rp of res.pages) { const here = new Set(); for (const q of rp.shapes || []) here.add(sigOf(q)); for (const k of here) seenOn.set(k, (seenOn.get(k) || 0) + 1); }
      const furniture = (q) => res.pages.length >= 3 && (seenOn.get(sigOf(q)) || 0) >= Math.max(3, res.pages.length * 0.6);
      for (let i = 0; i < res.pages.length; i++) {
        const rp = res.pages[i];
        const page = CC.newPage(Math.round(rp.w), Math.round(rp.h));
        page.name = `${file.name.replace(/\.pdf$/i, '')} p${i + 1}`;
        const id = await I.addAsset(rp.image, `PDF page ${i + 1}`, null, doc);
        page.items.push(CC.make.image({ name: `PDF page ${i + 1}`, asset: id, w: page.w, h: page.h, locked: true, pdfBg: true }));
        page.pdfText = (rp.lines || []).map((l) => ({ text: l.text, x: l.x, y: l.y, w: l.w, h: l.h, size: l.size }));
        // Every line of text and every picture becomes its own piece that can be moved, resized or deleted.
        // Until a piece is changed the page looks exactly like the original: text pieces are "asleep" (not
        // drawn, the original shows) and the paper-coloured patch that will hide the original is hidden.
        // The moment a piece is edited, moved or deleted it wakes up and its patch appears (see CC.wakePdf).
        // Order: page picture, patches, pictures, text.
        const inside = (a, b2) => { const ix = Math.min(a.x + a.w, b2.x + b2.w) - Math.max(a.x, b2.x), iy = Math.min(a.y + a.h, b2.y + b2.h) - Math.max(a.y, b2.y); return ix > 0 && iy > 0 ? (ix * iy) / Math.max(1, a.w * a.h) : 0; };
        const pics = !editable ? [] : (rp.images || []).map((im) => {
          const r = { x: Math.max(0, Math.floor(im.x)), y: Math.max(0, Math.floor(im.y)) };
          r.w = Math.min(page.w, Math.ceil(im.x + im.w)) - r.x; r.h = Math.min(page.h, Math.ceil(im.y + im.h)) - r.y;
          return r;
        }).filter((r) => r.w >= 12 && r.h >= 12 && r.w * r.h <= page.w * page.h * 0.5);   // a picture that fills most of the page stays flat
        // words printed on top of a picture stay part of that picture
        const lines = editable ? (rp.lines || []).filter((ln) => ln.text.trim() && !pics.some((r) => inside(ln, r) >= 0.6)) : [];
        // Drawn shapes (2.9.1): boxes, lines, bullet dots, shaded bars and ornaments become pieces of their own too.
        const area = page.w * page.h;
        let drawn = !editable ? [] : (rp.shapes || []).map((q) => Object.assign({}, q, { w: Math.max(q.w, 0.5), h: Math.max(q.h, 0.5) })).filter((q) =>
          q.w * q.h < area * 0.5 && !(q.w < 0.8 && q.h < 0.8) && q.x < page.w && q.y < page.h && q.x + q.w > 0 && q.y + q.h > 0 &&
          (q.fill || q.stroke || q.k === 'shade' || q.k === 'path') && !furniture(q) && !pics.some((r) => inside(q, r) >= 0.6));
        if (drawn.length > 500) drawn = [];   // an intricate drawing: it stays one flat picture
        if (lines.length || pics.length || drawn.length) {
          const sampler = await pageSampler(rp.image, page.w, page.h);
          const textCovers = [], picCovers = [], shapeCovers = [], texts = [], pieces = [], shapes = [];
          const patch = (r, forId) => CC.make.shape({ name: 'Cover', shape: 'rect', x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2, fill: sampler.patch(r), locked: true, cover: true, hidden: true, forId });
          for (const ln of lines) {
            const size = Math.max(4, ln.size);
            const t = CC.make.text({ name: ln.text.slice(0, 24), x: ln.x, y: ln.y, w: ln.w + 4, text: ln.text, font: ln.font || 'Helvetica Neue', size, weight: ln.bold ? 700 : 400, italic: !!ln.italic, color: ln.color || '#000000', wrap: false, lh: CC.clamp(ln.h / size, 0.9, 1.6) });
            const fit = CC.R.fitText(t), w0 = fit && fit.lines[0] ? fit.lines[0].w : 0;
            // Keep the line as wide as it is on the page (a justified line, or a font that runs a little wider or
            // narrower here): the small difference is spread over the letters, so a woken line still ends where it did.
            if (w0 > 20 && ln.text.length >= 8 && Math.abs(ln.w - w0) > Math.max(1, w0 * 0.004) && Math.abs(ln.w - w0) < w0 * 0.1) {
              const ls = Math.round(((ln.w - w0) / (ln.text.length - 1) / size) * 10000) / 100;
              if (Math.abs(ls) <= 6) { t.ls = ls; CC.R.fitText(t); }
            }
            t.pdf = CC.pdfSnap(t);
            const tc = patch(ln, t.id); tc.txt = true;
            textCovers.push(tc); texts.push(t);
          }
          const crop = async (r, name) => {
            const k = sampler.img.naturalWidth / page.w;
            const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
            c.getContext('2d').drawImage(sampler.img, r.x * k, r.y * k, r.w * k, r.h * k, 0, 0, c.width, c.height);
            const aid = await I.addAsset(c.toDataURL('image/jpeg', 0.95), name, null, doc);
            c.width = c.height = 0;
            return aid;
          };
          for (const r of pics) {
            const piece = CC.make.image({ name: 'Picture', asset: await crop(r, `Picture (page ${i + 1})`), x: r.x, y: r.y, w: r.w, h: r.h });
            piece.pdf = CC.pdfSnap(piece);
            picCovers.push(patch(r, piece.id)); pieces.push(piece);
          }
          // ----- shapes, in the order they were painted -----
          const inText = (px, py) => lines.some((ln) => px >= ln.x - 1 && px <= ln.x + ln.w + 1 && py >= ln.y - 1 && py <= ln.y + ln.h + 1);
          const far = (c1, c2) => Math.abs(c1[0] - c2[0]) + Math.abs(c1[1] - c2[1]) + Math.abs(c1[2] - c2[2]);
          const hexOf = (c) => CC.hex({ r: c[0], g: c[1], b: c[2] });
          // the colours of a shaded box, read from the page picture where no words are in the way
          const shadeOf = (q) => {
            const take = (pts) => { const v = pts.map(([px, py]) => (inText(px, py) ? null : sampler.at(px, py))); for (let n = 0; n < v.length; n++) if (!v[n]) v[n] = v.slice(n).find(Boolean) || v.slice(0, n).reverse().find(Boolean) || null; return v; };
            const fr = [0, 0.25, 0.5, 0.75, 1];
            let H, V;
            if (q.oval) {   // through the middle, both ways
              H = take(fr.map((f) => [q.x + 2 + (q.w - 4) * f, q.y + q.h / 2])); V = take(fr.map((f) => [q.x + q.w / 2, q.y + 2 + (q.h - 4) * f]));
            } else {        // along the top and down the left side, just inside (and clear of round corners)
              const inX = Math.min(Math.max(2, q.r || 0), q.w / 4), inY = Math.min(2, q.h / 4);
              H = take(fr.map((f) => [q.x + inX + (q.w - 2 * inX) * f, q.y + inY])); V = take(fr.map((f) => [q.x + inX, q.y + inY + (q.h - 2 * inY) * f]));
            }
            if (!H[0] || !V[0]) return null;
            const dH = Math.max(far(H[0], H[4]), far(H[0], H[2])), dV = Math.max(far(V[0], V[4]), far(V[0], V[2]));
            if (Math.max(dH, dV) < 14) return hexOf(H[2]);
            const S = dH >= dV ? H : V;
            return { kind: 'linear', angle: dH >= dV ? 0 : 90, stops: fr.map((f, n) => [f, hexOf(S[n])]) };
          };
          const made = [];   // { piece, cover, box } in paint order
          const hard = [];   // boxes of what cannot be drawn as a shape; joined into picture pieces below
          for (const q of drawn) {
            const sw = q.stroke ? Math.max(q.sw || 0.5, 0.5) : 0;
            const tiny = Math.max(q.w, q.h) <= 16;
            let n = null;
            if (q.k === 'rect' || q.k === 'ellipse') {
              const box = sw ? { x: q.x + sw / 2, y: q.y + sw / 2, w: Math.max(0.5, q.w - sw), h: Math.max(0.5, q.h - sw) } : q;
              n = CC.make.shape({ name: q.k === 'ellipse' ? (tiny ? 'Dot' : 'Oval') : (Math.min(q.w, q.h) <= 3 ? 'Line' : 'Box'), shape: q.k, x: box.x, y: box.y, w: box.w, h: box.h, fill: q.fill || null, stroke: q.stroke || null, strokeW: sw, radius: q.r ? q.r : null });
            } else if (q.k === 'line' && (Math.abs(q.x1 - q.x2) < 0.6 || Math.abs(q.y1 - q.y2) < 0.6)) {
              n = CC.make.shape({ name: 'Line', shape: 'rect', x: q.x, y: q.y, w: q.w, h: q.h, fill: q.stroke, stroke: null, strokeW: 0 });
            } else if (q.k === 'shade') {
              const f = shadeOf(q);
              if (f) n = CC.make.shape({ name: q.oval ? 'Oval' : 'Bar', shape: q.oval ? 'ellipse' : 'rect', x: q.x, y: q.y, w: q.w, h: q.h, fill: f, stroke: null, strokeW: 0, radius: q.r ? q.r : null });
            } else if (q.k === 'path' && q.d && (q.fill || q.stroke)) {
              // a form of its own (a diamond, a curl, a slanted line): kept as a true outline
              n = CC.make.shape({ name: tiny ? 'Mark' : 'Shape', shape: 'custom', d: q.d, evenodd: !!q.eo, x: q.px, y: q.py, w: Math.max(0.5, q.pw), h: Math.max(0.5, q.ph), fill: q.fill || null, stroke: q.stroke || null, strokeW: sw });
            }
            if (!n) { hard.push({ x: q.x, y: q.y, w: q.w, h: q.h, at: made.length }); continue; }
            if (q.a != null && q.a < 1) n.opacity = q.a;
            n.pdf = CC.pdfSnap(n);
            // The patch that hides the original once the piece is changed: a plain box for a filled box, otherwise the
            // piece's own form in the colour of the paper around it (so nothing next to it is hidden).
            let cover;
            if (n.shape === 'rect' && n.fill) cover = patch(q, n.id);
            else cover = CC.make.shape({ name: 'Cover', shape: n.shape, x: n.x, y: n.y, w: n.w, h: n.h, radius: n.radius, fill: n.fill ? sampler(q) : null, stroke: sampler(q), strokeW: sw + 2, locked: true, cover: true, hidden: true, forId: n.id, [n.fill ? 'loose' : 'ring']: true });
            if (n.opacity < 1) cover.thin = true;
            made.push({ piece: n, cover, box: q });
          }
          // what is left (patterns, things cut by a window): neighbours are joined, and each group becomes one picture
          // piece cut from the page - unless words touch it (they would be cut along with it and show twice)
          const groups = [];
          for (const h of hard) {
            let g = { x: h.x - 1, y: h.y - 1, w: h.w + 2, h: h.h + 2, at: h.at };
            for (let again = true; again;) {
              again = false;
              for (let k = groups.length - 1; k >= 0; k--) {
                const o = groups[k];
                if (o.x < g.x + g.w && o.x + o.w > g.x && o.y < g.y + g.h && o.y + o.h > g.y) {
                  const x0 = Math.min(o.x, g.x), y0 = Math.min(o.y, g.y);
                  g = { x: x0, y: y0, w: Math.max(o.x + o.w, g.x + g.w) - x0, h: Math.max(o.y + o.h, g.y + g.h) - y0, at: Math.min(o.at, g.at) };
                  groups.splice(k, 1); again = true;
                }
              }
            }
            groups.push(g);
          }
          let cut = 0;
          const touches = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
          for (const g of groups.sort((p, q) => q.at - p.at)) {
            const r = { x: Math.max(0, Math.floor(g.x)), y: Math.max(0, Math.floor(g.y)) };
            r.w = Math.min(page.w, Math.ceil(g.x + g.w)) - r.x; r.h = Math.min(page.h, Math.ceil(g.y + g.h)) - r.y;
            if (r.w < 3 || r.h < 3 || r.w * r.h > area * 0.25 || cut >= 60) continue;
            if (lines.some((ln) => touches(ln, r)) || pics.some((p) => inside(r, p) >= 0.6)) continue;
            const piece = CC.make.image({ name: 'Ornament', asset: await crop(r, `Ornament (page ${i + 1})`), x: r.x, y: r.y, w: r.w, h: r.h });
            piece.pdf = CC.pdfSnap(piece);
            made.splice(g.at, 0, { piece, cover: patch(r, piece.id), box: r });   // later groups first, so the places stay right
            cut++;
          }
          for (const m of made) { shapes.push(m.piece); shapeCovers.unshift(m.cover); }
          // Words that lie on a plainly filled piece (a table cell, a pill) leave that piece's own colour behind, not a
          // guess from around them: the colour is known from the piece itself.
          const filled = shapes.filter((n) => n.kind === 'shape' && n.fill && n.w * n.h < area * 0.9);
          for (let k = 0; k < texts.length; k++) {
            const t = texts[k], ln = lines[k], tc = textCovers[k];
            let C = null;
            for (const n of filled) if (inside(ln, n) >= 0.9 && (!C || n.w * n.h <= C.w * C.h)) C = n;
            if (!C) continue;
            if (typeof C.fill === 'object') continue;   // a shaded bar: the run of colours read beside the words fits best
            if ((C.opacity == null ? 1 : C.opacity) >= 0.98) tc.fill = C.fill;
            else tc.fill = sampler.within(C, lines) || C.fill;   // a see-through piece: its colour as it shows on the page
          }
          // ----- what belongs together moves together (a double click still reaches each piece) -----
          const join = (a, b) => {
            if (a.group && b.group) { if (a.group !== b.group) { const old = b.group; for (const n of shapes.concat(texts)) if (n.group === old) n.group = a.group; } return; }
            const g = a.group || b.group || CC.uid('g'); a.group = g; b.group = g;
          };
          // a filled form and its outline, painted as two things on the same spot
          for (let k = 1; k < made.length; k++) {
            const a = made[k - 1], b = made[k], tol = 1.5 + Math.max(a.piece.strokeW || 0, b.piece.strokeW || 0);
            if (Math.abs(a.box.x - b.box.x) <= tol && Math.abs(a.box.y - b.box.y) <= tol && Math.abs(a.box.x + a.box.w - b.box.x - b.box.w) <= tol && Math.abs(a.box.y + a.box.h - b.box.y - b.box.h) <= tol) join(a.piece, b.piece);
          }
          // an ornament made of several forms (a cloud with its curls, a heading drawn as outlines) is one thing
          const forms = made.filter((m) => m.piece.shape === 'custom' && m.box.w * m.box.h < area * 0.25 && (m.piece.d.match(/[LC]/g) || []).length >= 3);
          for (let a = 0; a < forms.length; a++) for (let b = a + 1; b < forms.length; b++) {
            const A = forms[a].box, B = forms[b].box, gap = Math.min(8, 0.35 * Math.min(A.h, B.h));
            if (A.x - gap < B.x + B.w && A.x + A.w + gap > B.x && A.y - gap < B.y + B.h && A.y + A.h + gap > B.y) join(forms[a].piece, forms[b].piece);
          }
          const rings = made.filter((m) => m.piece.shape === 'ellipse' && !m.piece.fill && m.box.w * m.box.h < area * 0.25);
          for (const o of rings) {
            const inside = forms.filter((m) => { const cx = m.box.x + m.box.w / 2, cy = m.box.y + m.box.h / 2; return cx > o.box.x && cx < o.box.x + o.box.w && cy > o.box.y && cy < o.box.y + o.box.h; });
            if (!inside.length) continue;
            for (const f of inside) join(o.piece, f.piece);
            for (const l of made) if (l.piece.name === 'Line' && !l.piece.group && l.box.w <= o.box.w * 1.4 && l.box.x >= o.box.x - 12 && l.box.y >= o.box.y - 12 && l.box.x + l.box.w <= o.box.x + o.box.w + 12 && l.box.y + l.box.h <= o.box.y + o.box.h + 12) join(o.piece, l.piece);
          }
          // a bullet stays with its line: the dot (drawn, or a lone bullet character) and the words next to it
          const lone = /^[•◦▪■●○·‣⁃∙◆◇❖✦✧★☆➤▸▶→✓✔*-]$/;
          const marks = shapes.filter((n) => n.kind === 'shape' && n.w <= 16 && n.h <= 16 && n.w >= 1.5 && n.h >= 1.5).concat(texts.filter((t) => lone.test(t.text.trim())));
          for (const m of marks) {
            const cy = m.y + m.h / 2;
            let best = null;
            for (const t of texts) {
              if (t === m || lone.test(t.text.trim())) continue;
              const gap = t.x - (m.x + m.w);
              if (gap < -1 || gap > 46 || cy < t.y - 1 || cy > t.y + t.h + 1) continue;
              if (!best || gap < best.gap) best = { t, gap };
            }
            if (best) join(m, best.t);
          }
          // Patches lie in the reverse of the painting order (the patch of what was painted first is on top), so the
          // patch of a moved bar also hides the patch of words that were moved off it earlier.
          page.items.push(...textCovers, ...picCovers, ...shapeCovers, ...shapes, ...pieces, ...texts);
          sampler.done();
        }
        pages.push(page);
      }
      return pages;
  };
  I.pdf = async (file, { editable = true, append = false, at = null } = {}) => {
    if (!CC.Host.kind) { CC.toast('Opening PDFs needs the desktop app (Mac, Windows or Linux).'); return; }
    CC.UI.busy('Reading PDF…');
    try {
      if (append || at != null) {
        const pages = await I.pdfPages(file, editable);
        if (!pages.length) throw new Error('That PDF has no pages.');
        const ed = E();
        ed.doc.pages.splice(at != null ? at : ed.doc.pages.length, 0, ...pages); ed.commit(); ed.scrollToPage(pages[0].id);
        CC.toast(`Added ${pages.length} page${pages.length > 1 ? 's' : ''} from ${file.name}.`);
        return pages;
      }
      const doc = CC.newDoc();
      doc.title = file.name.replace(/\.pdf$/i, '');
      const pages = await I.pdfPages(file, editable, doc);
      if (!pages.length) throw new Error('That PDF has no pages.');
      doc.pages = pages;
      doc.meta = { title: doc.title };
      CC.UI.openDoc(doc, null);
      CC.toast(`PDF opened: ${pages.length} page${pages.length > 1 ? 's' : ''}.${editable ? ' Double-click any text to edit it.' : ''}`);
    } finally { CC.UI.busy(null); }
  };
  // pick the paper colour around a line of text so the cover patch blends in
  const pageSampler = async (src, w, h) => {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; });
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    const sample = (ln) => {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const px = ln.x + (ln.w * k) / 8;
        pts.push([px, ln.y - 2], [px, ln.y + ln.h + 2]);
      }
      pts.push([ln.x - 3, ln.y + ln.h / 2], [ln.x + ln.w + 3, ln.y + ln.h / 2]);
      const counts = new Map();
      for (const [px, py] of pts) {
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const d = x.getImageData(Math.floor(px), Math.floor(py), 1, 1).data;
        const k = CC.hex({ r: d[0] & 0xf8, g: d[1] & 0xf8, b: d[2] & 0xf8 });
        const e = counts.get(k) || { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += d[0]; e.g += d[1]; e.b += d[2];
        counts.set(k, e);
      }
      let best = null;
      for (const e of counts.values()) if (!best || e.n > best.n) best = e;
      return best ? CC.hex({ r: best.r / best.n, g: best.g / best.n, b: best.b / best.n }) : '#ffffff';
    };
    sample.img = img;
    // the whole page is read once for the many small look-ups below
    let D = null;
    const at = (px, py) => {
      px = Math.floor(px); py = Math.floor(py);
      if (px < 0 || py < 0 || px >= c.width || py >= c.height) return null;
      if (!D) D = x.getImageData(0, 0, c.width, c.height).data;
      const o = (py * c.width + px) * 4;
      return [D[o], D[o + 1], D[o + 2]];
    };
    sample.at = at;
    // the commonest colour inside a box, away from the words in it
    sample.within = (r, words) => {
      const counts = new Map(), stepX = Math.max(1, r.w / 40), stepY = Math.max(1, r.h / 12);
      for (let py = r.y + 1.5; py < r.y + r.h - 1; py += stepY) for (let px = r.x + 2; px < r.x + r.w - 2; px += stepX) {
        if (words.some((ln) => px >= ln.x - 1.5 && px <= ln.x + ln.w + 1.5 && py >= ln.y - 1 && py <= ln.y + ln.h + 1)) continue;
        const v = at(px, py); if (!v) continue;
        const key = ((v[0] >> 3) << 10) | ((v[1] >> 3) << 5) | (v[2] >> 3);
        const e = counts.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += v[0]; e.g += v[1]; e.b += v[2]; counts.set(key, e);
      }
      let best = null;
      for (const e of counts.values()) if (!best || e.n > best.n) best = e;
      return best && best.n >= 3 ? CC.hex({ r: best.r / best.n, g: best.g / best.n, b: best.b / best.n }) : null;
    };
    // What goes where a piece was, once it is moved or deleted: the paper as it runs past that spot. Nine places along
    // the box are read just outside it on both sides (the commonest colour wins, so the letters of a neighbouring line
    // do not count); on plain paper that is one colour, on a shaded bar or a glow it is a run of colours.
    sample.patch = (r) => {
      const flat = sample(r), horiz = r.w >= r.h, len = horiz ? r.w : r.h, N = 9;
      if (len < 24) return flat;
      const win = Math.max(2, Math.min(10, len / (N - 1) / 2)), cols = [];
      for (let k = 0; k < N; k++) {
        const t = k / (N - 1), counts = new Map();
        for (let d = -win; d <= win; d++) for (const off of [-2, -3.5, 2, 3.5]) {
          const px = horiz ? r.x + r.w * t + d : (off < 0 ? r.x + off : r.x + r.w + off);
          const py = horiz ? (off < 0 ? r.y + off : r.y + r.h + off) : r.y + r.h * t + d;
          const v = at(px, py); if (!v) continue;
          const key = ((v[0] >> 3) << 10) | ((v[1] >> 3) << 5) | (v[2] >> 3);
          const e = counts.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += v[0]; e.g += v[1]; e.b += v[2]; counts.set(key, e);
        }
        let best = null;
        for (const e of counts.values()) if (!best || e.n > best.n) best = e;
        cols.push(best ? [best.r / best.n, best.g / best.n, best.b / best.n] : null);
      }
      for (let k = 0; k < N; k++) if (!cols[k]) cols[k] = cols.slice(k).find(Boolean) || cols.slice(0, k).reverse().find(Boolean) || null;
      if (!cols[0]) return flat;
      // The colours were read beside the box; across its middle the paper may be a touch lighter or darker (a bar that
      // is shaded both ways). The tone just past the two ends, at mid height, says by how much: if both ends agree,
      // the whole run is shifted by that.
      const endTone = (first) => {
        const counts = new Map();
        for (let d = -3; d <= 3; d++) for (const o of [3, 4.5, 6]) {
          const along = first ? -o : len + o, across = (horiz ? r.h : r.w) / 2 + d * Math.min(1, (horiz ? r.h : r.w) / 14);
          const v = horiz ? at(r.x + along, r.y + across) : at(r.x + across, r.y + along); if (!v) continue;
          const key = ((v[0] >> 3) << 10) | ((v[1] >> 3) << 5) | (v[2] >> 3);
          const e = counts.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          e.n++; e.r += v[0]; e.g += v[1]; e.b += v[2]; counts.set(key, e);
        }
        let best = null;
        for (const e of counts.values()) if (!best || e.n > best.n) best = e;
        return best ? [best.r / best.n, best.g / best.n, best.b / best.n] : null;
      };
      const eA = endTone(true), eB = endTone(false);
      if (eA && eB) {
        const dA = eA.map((v, i) => v - cols[0][i]), dB = eB.map((v, i) => v - cols[N - 1][i]);
        const size = (d) => Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]);
        if (size(dA) < 60 && size(dB) < 60 && size(dA.map((v, i) => v - dB[i])) < 24 && Math.max(size(dA), size(dB)) > 4)
          for (let k = 0; k < N; k++) { const u = k / (N - 1); cols[k] = cols[k].map((v, i) => v + dA[i] + (dB[i] - dA[i]) * u); }
      }
      let spread = 0;
      for (const v of cols) spread = Math.max(spread, Math.abs(v[0] - cols[0][0]) + Math.abs(v[1] - cols[0][1]) + Math.abs(v[2] - cols[0][2]));
      if (spread < 9) return flat;
      return { kind: 'linear', angle: horiz ? 0 : 90, stops: cols.map((v, k) => [k / (N - 1), CC.hex({ r: v[0], g: v[1], b: v[2] })]) };
    };
    // the page-sized working canvas and picture are given back at once (left to the cleaner they pile up: one for each page)
    sample.done = () => { D = null; c.width = c.height = 0; img.removeAttribute('src'); };
    return sample;
  };

  // ---------- ZIP reading (for slide decks) ----------
  I.unzip = async (u8) => {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eo = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error('This file is damaged, or it is not the kind of file its name says.');
    const count = dv.getUint16(eo + 10, true);
    let p = dv.getUint32(eo + 16, true);
    const entries = new Map();
    const dec = new TextDecoder();
    for (let k = 0; k < count; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      entries.set(name, { method, csize, lo });
      p += 46 + nl + xl + cl;
    }
    const read = async (name) => {
      const e = entries.get(name);
      if (!e) return null;
      const start = e.lo + 30 + dv.getUint16(e.lo + 26, true) + dv.getUint16(e.lo + 28, true);
      const raw = u8.subarray(start, start + e.csize);
      if (e.method === 0) return raw;
      const ds = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(ds).arrayBuffer());
    };
    return { names: [...entries.keys()], read, text: async (n) => { const b = await read(n); return b ? dec.decode(b) : null; } };
  };

  // The same package again with some parts replaced: { 'word/document.xml': bytes }. Every other part is copied as
  // it lies in the file (still packed, not unpacked and packed again), in the same order.
  I.rezip = async (u8, replace) => {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eo = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error('This file is damaged, or it is not the kind of file its name says.');
    const count = dv.getUint16(eo + 10, true);
    let p = dv.getUint32(eo + 16, true);
    const parts = [], central = [];
    let offset = 0;
    const pack = async (bytes) => {
      if (typeof CompressionStream !== 'function') return null;
      try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
    };
    for (let k = 0; k < count; k++) {
      const flags = dv.getUint16(p + 8, true) & ~8, nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const nameBytes = u8.subarray(p + 46, p + 46 + nl), name = new TextDecoder().decode(nameBytes);
      let method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true), data;
      if (flags & 1) throw new Error('This file is locked with a password.');
      if (replace[name]) {
        const raw = replace[name], packed = await pack(raw);
        crc = CC.crc32(raw) >>> 0; usize = raw.length;
        if (packed && packed.length < raw.length) { method = 8; data = packed; } else { method = 0; data = raw; }
        csize = data.length;
      } else {
        const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
        data = u8.subarray(start, start + csize);
      }
      const head = new Uint8Array(30), hv = new DataView(head.buffer);
      hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, flags, true); hv.setUint16(8, method, true);
      hv.setUint16(10, dv.getUint16(p + 12, true), true); hv.setUint16(12, dv.getUint16(p + 14, true), true);
      hv.setUint32(14, crc, true); hv.setUint32(18, csize, true); hv.setUint32(22, usize, true); hv.setUint16(26, nl, true); hv.setUint16(28, 0, true);
      parts.push(head, nameBytes, data);
      const c = new Uint8Array(46), cv = new DataView(c.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, flags, true); cv.setUint16(10, method, true);
      cv.setUint16(12, dv.getUint16(p + 12, true), true); cv.setUint16(14, dv.getUint16(p + 14, true), true);
      cv.setUint32(16, crc, true); cv.setUint32(20, csize, true); cv.setUint32(24, usize, true); cv.setUint16(28, nl, true);
      cv.setUint32(38, dv.getUint32(p + 38, true), true); cv.setUint32(42, offset, true);
      central.push(c, nameBytes);
      offset += 30 + nl + data.length;
      p += 46 + nl + xl + cl;
    }
    const cdSize = central.reduce((n, b) => n + b.length, 0);
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, count, true); ev.setUint16(10, count, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const out = new Uint8Array(offset + cdSize + 22);
    let at = 0;
    for (const b of [...parts, ...central, end]) { out.set(b, at); at += b.length; }
    return out;
  };

  // ---------- slide decks (.pptx) ----------
  const EMU = 9525;
  const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
  const kid = (el, name) => kids(el, name)[0] || null;
  const find = (el, name) => (el ? el.getElementsByTagNameNS('*', name)[0] || null : null);
  const relsOf = async (z, path) => {
    const dir = path.slice(0, path.lastIndexOf('/') + 1), file = path.slice(path.lastIndexOf('/') + 1);
    const t = await z.text(`${dir}_rels/${file}.rels`);
    const m = {};
    if (!t) return m;
    for (const r of xml(t).getElementsByTagNameNS('*', 'Relationship')) {
      let target = r.getAttribute('Target');
      if (!target.startsWith('/')) {
        const parts = (dir + target).split('/'), out = [];
        for (const q of parts) { if (q === '..') out.pop(); else if (q !== '.') out.push(q); }
        target = out.join('/');
      } else target = target.slice(1);
      m[r.getAttribute('Id')] = target;
    }
    return m;
  };
  const SHAPE_MAP = { rect: 'rect', roundRect: 'rounded', ellipse: 'ellipse', triangle: 'triangle', rtTriangle: 'rtriangle', diamond: 'diamond', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star', heart: 'heart', rightArrow: 'arrow', chevron: 'chevron', plus: 'plus', cloud: 'cloud', parallelogram: 'parallel', trapezoid: 'trapezoid', donut: 'ring', moon: 'moon', lightningBolt: 'bolt', wedgeRoundRectCallout: 'bubble', blockArc: 'arch' };

  I.pptx = async (file) => {
    CC.UI.busy('Reading slide deck…');
    try {
      const z = await I.unzip(new Uint8Array(await file.arrayBuffer()));
      const pres = xml(await z.text('ppt/presentation.xml'));
      const sz = find(pres, 'sldSz');
      const W = Math.round(+sz.getAttribute('cx') / EMU), H = Math.round(+sz.getAttribute('cy') / EMU);
      const prels = await relsOf(z, 'ppt/presentation.xml');
      // theme colours
      const theme = {};
      const themePath = Object.values(prels).find((t) => /theme/.test(t));
      if (themePath) {
        const th = xml(await z.text(themePath)), cs = find(th, 'clrScheme');
        if (cs) for (const c of cs.children) { const v = find(c, 'srgbClr') || find(c, 'sysClr'); if (v) theme[c.localName] = '#' + (v.getAttribute('val') === 'windowText' ? '000000' : v.getAttribute('val') === 'window' ? 'FFFFFF' : v.getAttribute('lastClr') || v.getAttribute('val')); }
      }
      const alias = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
      const colorOf = (el) => {
        if (!el) return null;
        const s = find(el, 'srgbClr'), sc = find(el, 'schemeClr');
        let c = s ? '#' + s.getAttribute('val') : sc ? theme[alias[sc.getAttribute('val')] || sc.getAttribute('val')] : null;
        if (!c) return null;
        const node = s || sc, a = find(node, 'alpha');
        if (a) c = CC.withAlpha(c, +a.getAttribute('val') / 100000);
        return c;
      };
      const doc = CC.newDoc(W, H);
      doc.title = file.name.replace(/\.pptx$/i, '');
      doc.pages = [];
      const ids = [...pres.getElementsByTagNameNS('*', 'sldId')].map((s) => s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id'));
      let skipped = 0;
      for (const rid of ids) {
        const path = prels[rid];
        const sx = xml(await z.text(path));
        const rels = await relsOf(z, path);
        const page = CC.newPage(W, H);
        // placeholder positions come from the slide layout (then the master)
        const layoutPath = Object.values(rels).find((t) => /slideLayout/.test(t));
        const phXfrm = {};
        const collect = async (p) => {
          if (!p) return;
          const lx = xml(await z.text(p));
          for (const sp of lx.getElementsByTagNameNS('*', 'sp')) {
            const ph = find(sp, 'ph'), xf = find(kid(sp, 'spPr'), 'xfrm');
            if (!ph || !xf) continue;
            const key = ph.getAttribute('type') || 'body', idx = ph.getAttribute('idx');
            if (!phXfrm['t:' + key]) phXfrm['t:' + key] = xf;
            if (idx && !phXfrm['i:' + idx]) phXfrm['i:' + idx] = xf;
          }
          return lx;
        };
        await collect(layoutPath);
        if (layoutPath) { const lr = await relsOf(z, layoutPath); await collect(Object.values(lr).find((t) => /slideMaster/.test(t))); }
        const bg = find(sx, 'bg');
        if (bg) { const c = colorOf(find(bg, 'solidFill')); if (c) page.bg = c; }
        const box = (xf, tf) => {
          const off = kid(xf, 'off'), ext = kid(xf, 'ext');
          let x = +off.getAttribute('x'), y = +off.getAttribute('y'), w = +ext.getAttribute('cx'), h = +ext.getAttribute('cy');
          [x, y, w, h] = tf(x, y, w, h);
          return { x: x / EMU, y: y / EMU, w: Math.max(1, w / EMU), h: Math.max(1, h / EMU), rot: (+xf.getAttribute('rot') || 0) / 60000, flipX: xf.getAttribute('flipH') === '1', flipY: xf.getAttribute('flipV') === '1' };
        };
        const walk = async (tree, tf) => {
          for (const el of tree.children) {
            if (el.localName === 'grpSp') {
              const xf = find(kid(el, 'grpSpPr'), 'xfrm');
              let inner = tf;
              if (xf && kid(xf, 'chOff')) {
                const o = kid(xf, 'off'), e = kid(xf, 'ext'), co = kid(xf, 'chOff'), ce = kid(xf, 'chExt');
                const sxk = +e.getAttribute('cx') / (+ce.getAttribute('cx') || 1), syk = +e.getAttribute('cy') / (+ce.getAttribute('cy') || 1);
                inner = (x, y, w, h) => tf(+o.getAttribute('x') + (x - co.getAttribute('x')) * sxk, +o.getAttribute('y') + (y - co.getAttribute('y')) * syk, w * sxk, h * syk);
              }
              await walk(el, inner);
            } else if (el.localName === 'sp' || el.localName === 'cxnSp') {
              const spPr = kid(el, 'spPr');
              let xf = find(spPr, 'xfrm');
              if (!xf) { const ph = find(el, 'ph'); if (ph) xf = phXfrm['i:' + ph.getAttribute('idx')] || phXfrm['t:' + (ph.getAttribute('type') || 'body')]; }
              if (!xf) { skipped++; continue; }
              const b = box(xf, tf);
              const geom = find(spPr, 'prstGeom'), prst = geom ? geom.getAttribute('prst') : 'rect';
              const fillEl = kid(spPr, 'solidFill'), ln = kid(spPr, 'ln');
              const fill = colorOf(fillEl);
              const stroke = ln && !kid(ln, 'noFill') ? colorOf(kid(ln, 'solidFill')) : null;
              const strokeW = ln && ln.getAttribute('w') ? +ln.getAttribute('w') / EMU : stroke ? 1 : 0;
              if (prst === 'line' || el.localName === 'cxnSp') {
                const len = Math.hypot(b.w, b.h);
                page.items.push(CC.make.line({ x: b.x + b.w / 2 - len / 2, y: b.y + b.h / 2 - 12, w: len, h: 24, rot: (Math.atan2(b.h * (b.flipY ? -1 : 1), b.w * (b.flipX ? -1 : 1)) * 180) / Math.PI + b.rot, stroke: stroke || '#000', strokeW: strokeW || 2 }));
                continue;
              }
              if (fill || stroke) page.items.push(CC.make.shape(Object.assign({ shape: SHAPE_MAP[prst] || 'rect', fill, stroke, strokeW }, b)));
              const tx = kid(el, 'txBody');
              if (tx) {
                const paras = kids(tx, 'p');
                // (a line break inside a paragraph counts as a break; in a file EPIC wrote it only marks where a line
                // wrapped, so there the words run on with a space)
                const own = /^Text \d+$/.test((find(el, 'cNvPr') || { getAttribute: () => '' }).getAttribute('name') || '') && !!kid(kid(tx, 'bodyPr') || tx, 'noAutofit');
                const lines = paras.map((p) => [...p.getElementsByTagNameNS('*', '*')].filter((e) => e.localName === 't' || e.localName === 'br').map((e) => (e.localName === 'br' ? (own ? ' ' : '\n') : e.textContent)).join(''));
                const text = lines.join('\n');
                if (!text.trim()) continue;
                const r0 = find(tx, 'rPr') || find(tx, 'defRPr');
                const ph = find(el, 'ph');
                const isTitle = ph && /title/i.test(ph.getAttribute('type') || '');
                const pt = r0 && r0.getAttribute('sz') ? +r0.getAttribute('sz') / 100 : isTitle ? 40 : 20;
                const latin = r0 && find(r0, 'latin');
                const algn = (find(tx, 'pPr') || { getAttribute: () => null }).getAttribute('algn');
                const body = kid(tx, 'bodyPr');
                const ins = (k, d) => (body && body.getAttribute(k) != null ? +body.getAttribute(k) / EMU : d);
                const l = ins('lIns', 9.6), t = ins('tIns', 4.8), r = ins('rIns', 9.6);
                const font = latin && !/^\+/.test(latin.getAttribute('typeface')) ? latin.getAttribute('typeface') : 'Arial';
                // a box EPIC wrote may have been given room to spare on its free side: taken off again here. Since 2.10.3
                // the shape says how much; a file from 2.10.2 (known by its paragraph margins) always had 8 %; older ones none.
                let bx = b.x, bw = b.w;
                const cnv = find(el, 'cNvPr'), noteEl = cnv && cnv.getElementsByTagNameNS('urn:epic-pdf:slides', 'box')[0];
                if (noteEl) { const sl = (+noteEl.getAttribute('l') || 0) / EMU, sr = (+noteEl.getAttribute('r') || 0) / EMU; bx += sl; bw -= sl + sr; }
                else if (own && !fill && !b.rot && body && body.getAttribute('wrap') === 'square' && (find(tx, 'pPr') || { hasAttribute: () => false }).hasAttribute('marL')) { const w0 = bw / 1.08, more = bw - w0; if (algn === 'ctr') bx += more / 2; else if (algn === 'r') bx += more; bw = w0; }
                page.items.push(CC.make.text({
                  x: bx + l, y: b.y + t, w: Math.max(10, bw - l - r), rot: b.rot, text, size: pt / 0.75, font,
                  weight: r0 && r0.getAttribute('b') === '1' ? 700 : isTitle ? 700 : 400, italic: !!(r0 && r0.getAttribute('i') === '1'),
                  color: colorOf(r0) || (fill && CC.luma(fill) < 0.5 ? '#ffffff' : theme.dk1 || '#000000'),
                  align: algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : 'left',
                  list: !isTitle && paras.some((p) => find(p, 'buChar')) ? 'bullet' : !isTitle && paras.some((p) => find(p, 'buAutoNum')) ? 'number' : 'none', lh: 1.15,
                }));
              }
            } else if (el.localName === 'pic') {
              const blip = find(el, 'blip'), xf = find(kid(el, 'spPr'), 'xfrm');
              const rId = blip && (blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip.getAttribute('r:embed'));
              const target = rels[rId];
              if (!xf || !target || !/\.(png|jpe?g|gif|bmp|webp)$/i.test(target)) { skipped++; continue; }
              const bytes = await z.read(target);
              const ext = target.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
              const src = `data:image/${ext};base64,${CC.bytesToB64(bytes)}`;
              const prev = CC.E.doc; CC.E.doc = doc;
              const id = await I.addAsset(src, target.split('/').pop(), bytes);
              CC.E.doc = prev;
              page.items.push(CC.make.image(Object.assign({ asset: id }, box(xf, tf))));
            } else if (el.localName === 'graphicFrame') skipped++;
          }
        };
        await walk(find(sx, 'spTree'), (x, y, w, h) => [x, y, w, h]);
        const notesPath = Object.values(rels).find((t) => /notesSlide/.test(t));
        if (notesPath) {
          const nx = xml(await z.text(notesPath));
          page.notes = [...nx.getElementsByTagNameNS('*', 'sp')].filter((sp) => { const ph = find(sp, 'ph'); return ph && ph.getAttribute('type') === 'body'; })
            .map((sp) => [...sp.getElementsByTagNameNS('*', 'p')].map((p) => [...p.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join('')).join('\n')).join('\n').trim();
        }
        doc.pages.push(page);
      }
      if (!doc.pages.length) throw new Error('No slides found in that file.');
      CC.UI.openDoc(doc, null);
      CC.toast(`Opened ${doc.pages.length} slide${doc.pages.length > 1 ? 's' : ''}.${skipped ? ` ${skipped} item(s) (tables, charts or special shapes) couldn't be brought in.` : ''}`, 5000);
    } finally { CC.UI.busy(null); }
  };

  // ---------- any file ----------
  CC.ACCEPT_ALL = '.epic,.kristal,.epicphoto,.epicsheet,.xlsx,.csv,.tsv,.json,.pdf,.docx,.docm,.dotx,.dotm,.doc,.rtf,.odt,.txt,.md,.html,.htm,.pptx,.ttf,.otf,.woff,.woff2,image/*,' + CC.Media.ACCEPT;
  // A design, PDF, slide deck or document opened from outside belongs in the main window: the start screen and the
  // video editor step aside, and the photo editor asks first if its picture has changes that are not saved.
  const toMain = async () => {
    if (CC.Start && CC.Start.open()) CC.Start.close();
    if (CC.Cut && CC.Cut.isOpen()) CC.Cut.close();
    return !(CC.Studio && CC.Studio.isOpen()) || CC.Studio.close();
  };
  I.files = async (files, at) => {
    const imgs = [], fonts = [], media = [];
    for (const f of files) {
      const n = f.name.toLowerCase();
      try {
        // a project file that is already open on a tab is not opened twice: its tab comes to the front
        if (CC.Tabs && /\.(epic|kristal|json|pdf|pptx|docx?|docm|dot[xm]|rtf|odt|txt|md|markdown|html?)$/.test(n) && (await CC.Tabs.incoming(f))) { await toMain(); continue; }
        if (/\.epicphoto$/.test(n)) await CC.Studio.openFiles([f]);
        else if (/\.(epic|kristal|json)$/.test(n)) { if (await toMain()) await CC.UI.openDesignFile(f); }
        else if (/\.pdf$/.test(n)) { if (await toMain()) await CC.UI.askPdf(f); }
        else if (/\.pptx$/.test(n)) { if (await toMain()) await I.pptx(f); }
        else if (await CC.VDoc.isFile(f)) { if (await toMain()) await CC.VDoc.openFile(f); }
        else if (/\.(docx?|docm|dot[xm]|rtf|odt|txt|md|markdown|html?)$/.test(n)) { if (await toMain()) await CC.W.openFile(f); }
        else if (/\.(epicsheet|xlsx|csv|tsv)$/.test(n) && CC.Sheet) { if (CC.Start && CC.Start.open()) CC.Start.close(); await CC.Sheet.openFiles([f]); }   // the spreadsheet is a section of its own
        else if (/\.(ppt|key|pages|xlsx?|numbers)$/.test(n)) CC.toast(`"${f.name}" is an older or different format. Save it as .pptx, .docx or PDF from its own app, then upload that.`, 7000);
        else if (/\.(ttf|otf|woff2?)$/.test(n)) fonts.push(f);
        else if (CC.Media.isMediaFile(f)) media.push(f);
        else if (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|svg|heic)$/.test(n)) imgs.push(f);
        else CC.toast(`EPIC PDF can't open "${f.name}" yet.`);
      } catch (e) { CC.toast(e.message || String(e), 5000); console.error(e); } finally { if (CC.Tabs) CC.Tabs.settled(); }
    }
    if (fonts.length) await I.fontFiles(fonts);
    if (imgs.length) await I.imageFiles(imgs, at);
    if (media.length) { if (CC.UI.mode === 'write') CC.UI.setMode('design'); await CC.Media.addFiles(media, at); }
  };

  return I;
})();
