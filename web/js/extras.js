'use strict';
// More tools: copy / paste style, resize a whole design, remove a picture's background, photo grids,
// bulk create from a list, replace a colour or a font everywhere, select similar things, and the
// PDF helpers that turn part of a flat page into a piece that can be moved (lift area, join lines).

CC.Extras = (() => {
  const X = {};
  const el = CC.el, E = () => CC.E, H = () => CC.UI.h, U = () => CC.UI;

  // ---------- copy style / paste style ----------
  const COMMON = ['shadow', 'opacity', 'blend'];
  const STYLE = {
    text: ['font', 'size', 'weight', 'italic', 'underline', 'strike', 'color', 'lh', 'ls', 'upper', 'align', 'bg', 'bgPad', 'bgRadius', 'stroke', 'strokeW', 'art'],
    shape: ['fill', 'stroke', 'strokeW', 'dash', 'radius'],
    path: ['fill', 'stroke', 'strokeW', 'dash'],
    line: ['stroke', 'strokeW', 'dash', 'start', 'end', 'round'],
    image: ['radius', 'filter', 'stroke', 'strokeW', 'mask'],
    video: ['radius', 'stroke', 'strokeW'],
    chart: ['colors', 'font', 'color', 'size'],
  };
  let styleClip = null;
  X.copyStyle = () => {
    const n = E().selNodes()[0];
    if (!n) return CC.toast('Pick the thing whose look you want to copy first.');
    const props = {};
    for (const k of (STYLE[n.kind] || []).concat(COMMON)) if (n[k] !== undefined) props[k] = CC.clone(n[k]);
    styleClip = { kind: n.kind, props };
    CC.toast('Style copied. Pick something else and choose Paste style.');
  };
  X.pasteStyle = () => {
    if (!styleClip) return CC.toast('Copy a style first (Edit ▸ Copy style).');
    const nodes = E().selNodes().filter((n) => !n.locked);
    if (!nodes.length) return CC.toast('Pick what should get the copied look.');
    const from = styleClip.kind, P = styleClip.props;
    for (const n of nodes) {
      const mine = new Set((STYLE[n.kind] || []).concat(COMMON));
      for (const [k, v] of Object.entries(P)) if (mine.has(k)) n[k] = CC.clone(v);
      // the main colour crosses over between writing and shapes
      if (from === 'text' && (n.kind === 'shape' || n.kind === 'path') && P.color) n.fill = CC.clone(P.color);
      if ((from === 'shape' || from === 'path') && n.kind === 'text' && P.fill && typeof P.fill === 'string') n.color = P.fill;
      if (n.kind === 'text') CC.R.fitText(n);
    }
    E().commit(); U().renderInspector();
  };

  // ---------- select similar ----------
  X.selectSimilar = () => {
    const ed = E(), n = ed.selNodes()[0];
    if (!n) return CC.toast('Pick one thing first.');
    const same = (m) => {
      if (m.kind !== n.kind || m.locked || m.hidden) return false;
      if (n.kind === 'text') return m.font === n.font && Math.abs(m.size - n.size) < 0.6 && m.weight === n.weight;
      if (n.kind === 'shape') return m.shape === n.shape && JSON.stringify(m.fill) === JSON.stringify(n.fill);
      if (n.kind === 'line' || n.kind === 'path') return m.stroke === n.stroke && m.strokeW === n.strokeW;
      return true;
    };
    const ids = ed.activePage().items.filter(same).map((m) => m.id);
    ed.inGroup = null; ed.select(ids);
    CC.toast(`${ids.length} alike on this page.`);
  };

  // ---------- resize the whole design ----------
  const scaleNode = (n, s) => {
    n.w *= s; n.h *= s;
    for (const k of ['size', 'strokeW', 'bgPad', 'bgRadius', 'colGap', 'indent', 'ps']) if (typeof n[k] === 'number') n[k] = CC.round(n[k] * s, 2);
    if (typeof n.radius === 'number') n.radius *= s;
    if (n.shadow) n.shadow = Object.assign({}, n.shadow, { x: (n.shadow.x || 0) * s, y: (n.shadow.y || 0) * s, blur: (n.shadow.blur || 0) * s });
  };
  X.resizePage = (page, nw, nh) => {
    const ed = E(), s = Math.min(nw / page.w, nh / page.h), ox = (nw - page.w * s) / 2, oy = (nh - page.h * s) / 2;
    for (const n of page.items) {
      if (ed.isBackdrop(page, n) && !n.rot) {   // backgrounds stretch to fill the new shape
        n.x = (n.x / page.w) * nw; n.y = (n.y / page.h) * nh; n.w = (n.w / page.w) * nw; n.h = (n.h / page.h) * nh;
        continue;
      }
      const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      scaleNode(n, s);
      n.x = cx * s + ox - n.w / 2; n.y = cy * s + oy - n.h / 2;
      if (n.kind === 'text') CC.R.fitText(n);
    }
    if (page.guides) page.guides = { v: (page.guides.v || []).map((v) => v * s + ox), h: (page.guides.h || []).map((v) => v * s + oy) };
    page.w = Math.round(nw); page.h = Math.round(nh);
  };
  X.resizeDialog = async () => {
    const ed = E(), cur = ed.activePage();
    let w = cur.w, h = cur.h, all = ed.doc.pages.length > 1, copy = false;
    const wi = el('input', { type: 'number', class: 'num', value: w, min: 16, max: 12000 }), hi = el('input', { type: 'number', class: 'num', value: h, min: 16, max: 12000 });
    wi.oninput = () => { w = +wi.value; mark(); }; hi.oninput = () => { h = +hi.value; mark(); };
    const grid = el('div', { class: 'preset-grid' });
    const mark = () => CC.$$('.preset', grid).forEach((b) => b.classList.toggle('on', +b.dataset.w === w && +b.dataset.h === h));
    for (const p of CC.PAGE_PRESETS) {
      const k = 40 / Math.max(p.w, p.h);
      grid.appendChild(el('button', { class: 'preset', 'data-w': p.w, 'data-h': p.h, onclick: () => { w = p.w; h = p.h; wi.value = w; hi.value = h; mark(); } },
        el('i', { style: { width: Math.max(8, p.w * k) + 'px', height: Math.max(8, p.h * k) + 'px' } }), el('span', {}, p.name), el('small', {}, `${p.w} × ${p.h}`)));
    }
    const body = el('div', {}, el('p', { class: 'hint' }, 'Everything on the page is scaled and re-centred to suit the new size; full backgrounds stretch to fill it.'), grid,
      el('div', { class: 'grid2' }, el('div', { class: 'row' }, el('label', {}, 'W'), el('div', { class: 'ctl' }, wi)), el('div', { class: 'row' }, el('label', {}, 'H'), el('div', { class: 'ctl' }, hi))),
      ed.doc.pages.length > 1 ? el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: all, onchange: (e) => (all = e.target.checked) }), 'Every page (not just this one)') : null,
      el('label', { class: 'chk' }, el('input', { type: 'checkbox', onchange: (e) => (copy = e.target.checked) }), 'Keep the original and add the resized version as new page(s)'));
    mark();
    const r = await H().modal('Resize design', body, [['Cancel', null], ['Resize', 'go', 'accent']]);
    if (r !== 'go' || !(w >= 16 && h >= 16)) return;
    let pages = all ? ed.doc.pages.slice() : [cur];
    if (copy) {
      pages = pages.map((p) => { const c = CC.clone(p); c.id = CC.uid('p'); const m = {}; for (const n of c.items) { n.id = CC.uid(n.kind[0]); if (n.group) n.group = m[n.group] || (m[n.group] = CC.uid('g')); } return c; });
      ed.doc.pages.push(...pages);
    }
    for (const p of pages) X.resizePage(p, w, h);
    ed.sel.clear(); ed.commit(); ed.scrollToPage(pages[0].id); ed.zoomFit(true);
    CC.toast(`Resized to ${Math.round(w)} × ${Math.round(h)} ✓`);
  };

  // ---------- remove a picture's background ----------
  // Without the system's subject finder: take away the plain colour round the edges (works for logos,
  // product shots on white, scans), with a soft edge.
  const removePlainBg = (img, tol = 34) => {
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height, k = Math.min(1, 2400 / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    const id = x.getImageData(0, 0, w, h), d = id.data;
    const seen = new Uint8Array(w * h), stack = [];
    const ok = (i, r, g, b) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) <= tol * 3 / 2;
    const seed = (px, py) => {
      const i0 = (py * w + px) * 4, r = d[i0], g = d[i0 + 1], b = d[i0 + 2];
      stack.push(px, py);
      while (stack.length) {
        const y = stack.pop(), x0 = stack.pop(), p = y * w + x0;
        if (x0 < 0 || y < 0 || x0 >= w || y >= h || seen[p] || !ok(p * 4, r, g, b)) continue;
        seen[p] = 1;
        stack.push(x0 + 1, y, x0 - 1, y, x0, y + 1, x0, y - 1);
      }
    };
    for (let px = 0; px < w; px += Math.max(1, Math.floor(w / 24))) { seed(px, 0); seed(px, h - 1); }
    for (let py = 0; py < h; py += Math.max(1, Math.floor(h / 24))) { seed(0, py); seed(w - 1, py); }
    let gone = 0;
    for (let p = 0; p < w * h; p++) if (seen[p]) { d[p * 4 + 3] = 0; gone++; }
    // soften the cut edge by one pixel
    for (let y = 1; y < h - 1; y++) for (let x0 = 1; x0 < w - 1; x0++) {
      const p = y * w + x0;
      if (!seen[p] && (seen[p - 1] || seen[p + 1] || seen[p - w] || seen[p + w])) d[p * 4 + 3] = Math.round(d[p * 4 + 3] * 0.55);
    }
    x.putImageData(id, 0, 0);
    return { src: c.toDataURL('image/png'), share: gone / (w * h) };
  };
  X.removeBackground = async () => {
    const ed = E(), n = ed.selNodes().find((m) => m.kind === 'image' && !m.paint && m.asset);
    if (!n) return CC.toast('Pick a picture first.');
    const a = ed.doc.assets[n.asset];
    if (!a || CC.Media.isMedia(a)) return CC.toast('That one is not a still picture.');
    U().busy('Removing the background…');
    try {
      let src = null;
      if (CC.Host.kind === 'mac' && /^data:image\//.test(a.src)) {
        try { const b64 = await CC.Host.call('cutout', { b64: a.src.slice(a.src.indexOf(',') + 1) }); if (b64) src = 'data:image/png;base64,' + b64; } catch (e) { src = null; }
      }
      if (!src) {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that picture.')); i.src = a.src; });
        const r = removePlainBg(img);
        if (r.share < 0.02) { CC.toast('No plain background found round the edges of this picture.', 5000); return; }
        src = r.src;
      }
      n.asset = await CC.I.addAsset(src, (a.name || 'Picture') + ' (cut out)');
      n.filter = n.filter || null;
      ed.commit(); ed.req();
      CC.toast('Background removed ✓  (Undo brings it back)');
    } catch (e) { CC.toast('Could not remove the background: ' + (e.message || e), 5000); } finally { U().busy(null); }
  };

  // ---------- photo grids ----------
  // each layout: cells as [x, y, w, h] in fractions of the area
  const GRIDS = {
    'Two side by side': [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]],
    'Two stacked': [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]],
    'Three across': [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]],
    'One big, two small': [[0, 0, 0.62, 1], [0.62, 0, 0.38, 0.5], [0.62, 0.5, 0.38, 0.5]],
    'Four': [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
    'Top wide, three under': [[0, 0, 1, 0.58], [0, 0.58, 1 / 3, 0.42], [1 / 3, 0.58, 1 / 3, 0.42], [2 / 3, 0.58, 1 / 3, 0.42]],
    'Six': [[0, 0, 1 / 3, 0.5], [1 / 3, 0, 1 / 3, 0.5], [2 / 3, 0, 1 / 3, 0.5], [0, 0.5, 1 / 3, 0.5], [1 / 3, 0.5, 1 / 3, 0.5], [2 / 3, 0.5, 1 / 3, 0.5]],
    'Nine': Array.from({ length: 9 }, (_, i) => [(i % 3) / 3, Math.floor(i / 3) / 3, 1 / 3, 1 / 3]),
  };
  X.photoGrid = async () => {
    const ed = E(), page = ed.activePage();
    let pick = 'Four', gap = Math.round(Math.min(page.w, page.h) * 0.015), margin = Math.round(Math.min(page.w, page.h) * 0.05), radius = 0;
    const grid = el('div', { class: 'gridpick' });
    const draw = () => {
      grid.innerHTML = '';
      for (const [name, cells] of Object.entries(GRIDS)) {
        const ico = el('i', { style: { position: 'relative', display: 'block' } });
        for (const [x, y, w, h] of cells) ico.appendChild(el('b', { style: { position: 'absolute', left: x * 100 + '%', top: y * 100 + '%', width: `calc(${w * 100}% - 2px)`, height: `calc(${h * 100}% - 2px)` } }));
        grid.appendChild(el('button', { class: name === pick ? 'on' : '', onclick: () => { pick = name; draw(); } }, ico, name));
      }
    };
    draw();
    const num = (label, v, set) => el('div', { class: 'row' }, el('label', {}, label), el('div', { class: 'ctl' }, el('input', { type: 'number', class: 'num', value: v, min: 0, oninput: (e) => set(Math.max(0, +e.target.value || 0)) })));
    const body = el('div', {}, el('p', { class: 'hint' }, 'Adds empty picture frames. Drop a photo onto a frame (or double-click it) to fill it; the photo is cropped to fit.'), grid,
      el('div', { class: 'grid3' }, num('Gap', gap, (v) => (gap = v)), num('Margin', margin, (v) => (margin = v)), num('Corners', radius, (v) => (radius = v))));
    const r = await H().modal('Photo grid', body, [['Cancel', null], ['Add frames', 'go', 'accent']]);
    if (r !== 'go') return;
    const W = page.w - margin * 2, Hh = page.h - margin * 2, g = CC.uid('g'), made = [];
    for (const [x, y, w, h] of GRIDS[pick]) {
      const n = CC.make.image({ name: 'Photo frame', x: margin + x * W + gap / 2, y: margin + y * Hh + gap / 2, w: Math.max(8, w * W - gap), h: Math.max(8, h * Hh - gap), radius, group: g });
      page.items.push(n); made.push(n.id);
    }
    ed.select(made); ed.commit();
    CC.toast('Frames added. Drop photos onto them. Click a frame twice to work on just that one.', 5000);
  };

  // ---------- bulk create (one page per row of a list) ----------
  const parseRows = (text) => {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return null;
    const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
    const cut = (l) => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === sep) { out.push(cur.trim()); cur = ''; } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const head = cut(lines[0]);
    return { head, rows: lines.slice(1).map(cut) };
  };
  X.bulkCreate = async () => {
    const ed = E(), page = ed.activePage();
    const used = new Set();
    for (const n of page.items) if (n.kind === 'text') for (const m of n.text.matchAll(/\{([^{}\n]{1,40})\}/g)) used.add(m[1].trim());
    const ta = el('textarea', { class: 'data', rows: 8, placeholder: 'Name, Role\nAda Park, Designer\nSam Reyes, Editor' });
    const body = el('div', {},
      el('p', { class: 'hint' }, 'Makes one copy of this page for every row of a list. In the page, write the column name in curly brackets where each value should go, for example {Name}. The first row of the list holds the column names. Paste from a spreadsheet, or type with commas.'),
      el('p', { class: 'hint' + (used.size ? ' ok' : ' warn') }, used.size ? `Blanks on this page: ${[...used].map((u) => '{' + u + '}').join(' ')}` : 'This page has no {blanks} yet. Add some to a text box first, e.g. “Hello {Name}”.'),
      ta, H().btn('Load a .csv file…', async () => { const f = await CC.pickFiles('.csv,.tsv,.txt'); if (f[0]) ta.value = await f[0].text(); }, 'small'));
    const r = await H().modal('Bulk create', body, [['Cancel', null], ['Make the pages', 'go', 'accent']]);
    if (r !== 'go') return;
    const data = parseRows(ta.value);
    if (!data || !data.rows.length) return CC.toast('The list needs a first row of column names and at least one more row.', 5000);
    const key = (s) => s.trim().toLowerCase();
    const at = ed.doc.pages.indexOf(page);
    const out = [];
    for (const row of data.rows.slice(0, 500)) {
      const map = {}; data.head.forEach((h, i) => (map[key(h)] = row[i] == null ? '' : row[i]));
      const c = CC.clone(page); c.id = CC.uid('p'); c.name = row[0] || '';
      const gm = {};
      for (const n of c.items) {
        n.id = CC.uid(n.kind[0]); if (n.group) n.group = gm[n.group] || (gm[n.group] = CC.uid('g'));
        if (n.kind === 'text') { n.text = n.text.replace(/\{([^{}\n]{1,40})\}/g, (m, k) => (key(k) in map ? map[key(k)] : m)); CC.R.fitText(n); }
        if (n.kind === 'qr' && typeof n.data === 'string') n.data = n.data.replace(/\{([^{}\n]{1,40})\}/g, (m, k) => (key(k) in map ? map[key(k)] : m));
      }
      out.push(c);
    }
    ed.doc.pages.splice(at + 1, 0, ...out);
    ed.commit(); ed.scrollToPage(out[0].id);
    CC.toast(`Made ${out.length} page${out.length > 1 ? 's' : ''} ✓  (the page with the blanks is still there as page ${at + 1})`, 5000);
  };

  // ---------- replace a colour / a font everywhere ----------
  const eachColor = (doc, fn) => {   // fn(value) → new value or undefined
    const fix = (o, k) => {
      const v = o[k];
      if (typeof v === 'string') { const r = fn(v); if (r !== undefined) o[k] = r; }
      else if (v && Array.isArray(v.stops)) v.stops = v.stops.map(([p, c]) => { const r = fn(c); return [p, r !== undefined ? r : c]; });
      else if (v && v.kind === 'stripes') for (const kk of ['c1', 'c2']) if (v[kk]) { const r = fn(v[kk]); if (r !== undefined) v[kk] = r; }
    };
    for (const p of doc.pages) {
      fix(p, 'bg');
      for (const n of p.items) {
        for (const k of ['fill', 'stroke', 'color', 'bg']) if (n[k]) fix(n, k);
        if (Array.isArray(n.colors)) n.colors = n.colors.map((c) => { const r = fn(c); return r !== undefined ? r : c; });
      }
    }
  };
  const norm = (c) => { const p = CC.parseColor(c); return p.a < 1 ? null : CC.hex(p); };
  X.replaceColor = async () => {
    const ed = E(), count = new Map();
    eachColor(ed.doc, (c) => { const k = norm(c); if (k) count.set(k, (count.get(k) || 0) + 1); });
    const list = [...count].sort((a, b) => b[1] - a[1]).slice(0, 40);
    if (!list.length) return CC.toast('No plain colours found.');
    let from = list[0][0], to = '#ff6a3d';
    const sw = el('div', { class: 'swpick' });
    const draw = () => { sw.innerHTML = ''; for (const [c, k] of list) sw.appendChild(el('button', { class: c === from ? 'on' : '', title: `${c} · used ${k}×`, style: { background: c }, onclick: () => { from = c; draw(); } })); };
    draw();
    const inp = el('input', { type: 'color', value: to, oninput: (e) => (to = e.target.value) });
    const pal = el('div', { class: 'swatches' }, (ed.doc.palette || []).map((c) => el('button', { class: 'swatch', style: { background: c }, onclick: () => { to = CC.toHex6(c); inp.value = to; } })));
    const body = el('div', {}, el('label', { class: 'lbl' }, 'Change this colour (everywhere in the design)'), sw, el('label', { class: 'lbl' }, 'to'), el('div', { class: 'pop-row' }, inp, pal));
    const r = await H().modal('Replace a colour everywhere', body, [['Cancel', null], ['Replace', 'go', 'accent']]);
    if (r !== 'go') return;
    let n = 0;
    eachColor(ed.doc, (c) => { if (norm(c) === from) { n++; return to; } });
    ed.doc.palette = (ed.doc.palette || []).map((c) => (norm(c) === from ? to : c));
    ed.commit(); ed.req(); U().renderInspector();
    CC.toast(`Changed in ${n} place${n === 1 ? '' : 's'} ✓`);
  };
  X.replaceFont = async () => {
    const ed = E(), count = new Map();
    for (const p of ed.doc.pages) for (const n of p.items) if (n.font) count.set(n.font, (count.get(n.font) || 0) + 1);
    if (!count.size) return CC.toast('No writing in this design yet.');
    const fromSel = el('select', {}, [...count].sort((a, b) => b[1] - a[1]).map(([f, k]) => el('option', { value: f }, `${f}  (${k})`)));
    const fonts = [...new Set(CC.FONT_LIST.concat(Object.keys(ed.doc.fonts || {}), U().savedFonts || []))].sort();
    const toSel = el('select', {}, fonts.map((f) => el('option', { value: f }, f)));
    const body = el('div', {}, el('div', { class: 'row' }, el('label', {}, 'Change'), el('div', { class: 'ctl' }, fromSel)), el('div', { class: 'row' }, el('label', {}, 'to'), el('div', { class: 'ctl' }, toSel)));
    const r = await H().modal('Replace a font everywhere', body, [['Cancel', null], ['Replace', 'go', 'accent']]);
    if (r !== 'go') return;
    let n = 0;
    for (const p of ed.doc.pages) for (const m of p.items) if (m.font === fromSel.value) { m.font = toSel.value; if (m.kind === 'text') CC.R.fitText(m); n++; }
    ed.commit(); ed.req(); U().renderInspector();
    CC.toast(`Changed ${n} text box${n === 1 ? '' : 'es'} ✓`);
  };

  // ---------- flat pages (opened PDFs, scans): make part of the page a movable piece ----------
  const hasFlat = (page, r) => page.items.some((n) => n.locked && !n.hidden && n.kind === 'image' && !n.paint && (() => { const b = CC.aabb([n]); return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y; })());
  // the commonest colour round the edge of a canvas: the "paper" to patch the hole with
  const edgeColor = (cv) => {
    const x = cv.getContext('2d', { willReadFrequently: true }), w = cv.width, h = cv.height, counts = new Map();
    const d = x.getImageData(0, 0, w, h).data;
    const add = (px, py) => { const i = (py * w + px) * 4, k = (d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3); const e = counts.get(k) || { n: 0, r: 0, g: 0, b: 0 }; e.n++; e.r += d[i]; e.g += d[i + 1]; e.b += d[i + 2]; counts.set(k, e); };
    const sx = Math.max(1, Math.floor(w / 60)), sy = Math.max(1, Math.floor(h / 60));
    for (let px = 0; px < w; px += sx) { add(px, 0); add(px, h - 1); }
    for (let py = 0; py < h; py += sy) { add(0, py); add(w - 1, py); }
    let best = null;
    for (const e of counts.values()) if (!best || e.n > best.n) best = e;
    return best ? CC.hex({ r: best.r / best.n, g: best.g / best.n, b: best.b / best.n }) : '#ffffff';
  };
  X.lift = async (page, rect, alsoIds = []) => {
    const ed = E();
    const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y)), x1 = Math.min(page.w, Math.ceil(rect.x + rect.w)), y1 = Math.min(page.h, Math.ceil(rect.y + rect.h));
    const r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (r.w < 6 || r.h < 6) return null;
    if (!hasFlat(page, r)) { CC.toast('There is no flat picture under that box. Things you can already click don’t need lifting.', 5000); return null; }
    const s = CC.clamp(Math.sqrt(6e6 / (r.w * r.h)), 1, 3);
    const cv = document.createElement('canvas'); cv.width = Math.round(r.w * s); cv.height = Math.round(r.h * s);
    const x = cv.getContext('2d');
    x.scale(s, s); x.translate(-r.x, -r.y);
    CC.R.paintPage(x, page, ed.doc, { k: s, skip: (n) => !n.locked });   // only what is flat: the page picture and its patches
    // untouched PDF text inside the box is in that picture already: it leaves with the piece
    const gone = new Set();
    for (const n of page.items) {
      if (!(n.pdf && n.kind === 'text')) continue;
      const ix = Math.min(n.x + n.w, r.x + r.w) - Math.max(n.x, r.x), iy = Math.min(n.y + n.h, r.y + r.h) - Math.max(n.y, r.y);
      if (ix > 0 && iy > 0 && ix * iy >= n.w * n.h * 0.6) gone.add(n.id);
    }
    if (gone.size) page.items = page.items.filter((n) => !gone.has(n.id) && !(n.forId && gone.has(n.forId)));
    const big = cv.width * cv.height > 1.6e6;
    const id = await CC.I.addAsset(big ? cv.toDataURL('image/jpeg', 0.93) : cv.toDataURL('image/png'), 'Lifted piece');
    const cover = CC.make.shape({ name: 'Cover', shape: 'rect', x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2, fill: edgeColor(cv), locked: true, cover: true });
    const piece = CC.make.image({ name: 'Lifted piece', asset: id, x: r.x, y: r.y, w: r.w, h: r.h });
    // above the page picture and every patch, under everything else
    let at = 0;
    page.items.forEach((n, i) => { if (n.pdfBg || n.cover || (n.name === 'Cover' && n.kind === 'shape')) at = i + 1; });
    page.items.splice(at, 0, cover, piece);
    ed.inGroup = null;
    ed.select([piece.id, ...alsoIds.filter((i) => !gone.has(i) && ed.findNode(i))]);
    ed.commit();
    CC.toast('That area is now its own piece: drag it, resize it, or delete it.', 4500);
    return piece;
  };
  // after a selection box is drawn over a flat page: offer to lift what is inside it
  let pill = null;
  const dropPill = () => { if (pill) { pill.remove(); pill = null; } };
  const offerLift = (m) => {
    dropPill();
    const ed = E();
    if (!m || m.w < 8 || m.h < 8 || !hasFlat(m.page, m)) return;
    const stage = CC.$('#stage'), o = ed.pos()[m.page.id];
    const [sx, sy] = ed.toScreen(o.x + m.x + m.w, o.y + m.y + m.h);
    pill = el('button', { class: 'liftpill', title: 'Cuts this part out of the flat page so it becomes a piece you can move and resize. The gap is filled with the paper colour.',
      onclick: () => { const mm = m; dropPill(); X.lift(mm.page, mm, mm.ids).catch((e) => CC.toast(e.message || String(e))); } }, '✂ Lift this area so it can be moved');
    stage.appendChild(pill);
    const pw = pill.offsetWidth || 240;
    pill.style.left = CC.clamp(sx - pw, 60, Math.max(60, stage.clientWidth - pw - 10)) + 'px';
    pill.style.top = CC.clamp(sy + 8, 44, Math.max(44, stage.clientHeight - 44)) + 'px';
    const mine = pill;
    setTimeout(() => { if (pill === mine) dropPill(); }, 12000);
  };

  // several lines of PDF text → one text box that re-flows
  X.joinLines = () => {
    const ed = E(), page = ed.activePage();
    const ts = ed.selNodes().filter((n) => n.kind === 'text' && !n.locked).sort((a, b) => a.y - b.y || a.x - b.x);
    if (ts.length < 2) return CC.toast('Pick two or more lines of text first (drag a box over them).');
    // the line whose size is in the middle sets the look (so one big heading among body lines doesn't)
    const mid = ts.slice().sort((a, b2) => a.size - b2.size)[Math.floor((ts.length - 1) / 2)];
    const first = ts[0], x0 = Math.min(...ts.map((n) => n.x)), x1 = Math.max(...ts.map((n) => n.x + n.w));
    for (const k of ['font', 'size', 'weight', 'italic', 'color', 'ls']) first[k] = mid[k];
    let text = '', pitch = 0, steps = 0;
    ts.forEach((n, i) => {
      if (i) {
        const gap = n.y - ts[i - 1].y;
        if (gap > 2) { pitch += gap; steps++; }
        text += gap > first.size * 2.2 ? '\n' : text.endsWith('-') ? '' : ' ';
      }
      text += n.text.trim();
    });
    const lh = steps ? CC.clamp(pitch / steps / first.size, 0.9, 2) : first.lh;
    // patches that were grouped with the old lines stay behind, locked, to keep hiding the original words
    const groups = new Set(ts.map((t) => t.group).filter(Boolean));
    for (const n of page.items) if (n.group && groups.has(n.group) && n.kind === 'shape' && n.name === 'Cover') { n.group = null; n.locked = true; n.cover = true; }
    const keep = Object.assign(first, { text, x: x0, y: first.y, w: Math.max(40, x1 - x0 + 4), wrap: true, lh: CC.round(lh, 2), group: null });
    const gone = new Set(ts.slice(1).map((n) => n.id));
    page.items = page.items.filter((n) => !gone.has(n.id));
    CC.R.fitText(keep);
    ed.inGroup = null; ed.select([keep.id]); ed.commit();
    CC.toast('Joined into one text box. Drag its side handles to re-flow it.', 4500);
  };

  // ---------- wiring ----------
  X.init = () => {
    const ed = E(), C = CC.Cmd, d = () => U().mode === 'design';
    ed.on('marquee', offerLift);
    ed.on('pointer-down', dropPill); ed.on('view', dropPill); ed.on('doc', dropPill); ed.on('change', dropPill);
    ed.toolHandlers.lift = { create: (page, r) => { if (!r.clicked) X.lift(page, r).catch((e) => CC.toast(e.message || String(e))); } };
    const ar = 'Arrange', tl = 'Tools', vw = 'View';
    C.add(
      { id: 'ed.copystyle', label: 'Copy style', group: 'Edit', run: X.copyStyle, key: 'mod+alt+c', when: d, words: 'format painter look' },
      { id: 'ed.pastestyle', label: 'Paste style', group: 'Edit', run: X.pasteStyle, key: 'mod+alt+v', when: d, words: 'format painter look' },
      { id: 'ed.similar', label: 'Select everything like this', group: 'Edit', run: X.selectSimilar, when: d, words: 'same similar' },
      { id: 'ar.resize', label: 'Resize design…', group: ar, run: X.resizeDialog, when: d, words: 'magic size format switch' },
      { id: 'tl.cutout', label: 'Remove picture background', group: tl, run: X.removeBackground, when: d, words: 'cut out transparent eraser' },
      { id: 'tl.grid', label: 'Photo grid (picture frames)…', group: tl, run: X.photoGrid, when: d, words: 'collage frames layout' },
      { id: 'tl.bulk', label: 'Bulk create from a list…', group: tl, run: X.bulkCreate, when: d, words: 'mail merge csv names certificates' },
      { id: 'tl.recolor', label: 'Replace a colour everywhere…', group: tl, run: X.replaceColor, when: d, words: 'change all colors' },
      { id: 'tl.refont', label: 'Replace a font everywhere…', group: tl, run: X.replaceFont, when: d, words: 'change all fonts' },
      { id: 'tl.lift', label: 'Lift an area (make part of a flat page movable)', group: tl, run: () => { ed.setTool('lift'); CC.toast('Drag a box round the part of the page you want to move.'); }, when: d, words: 'pdf cut move piece scan' },
      { id: 'tl.join', label: 'Join text lines into one box', group: tl, run: X.joinLines, when: d, words: 'pdf paragraph merge reflow' },
      { id: 'vw.rulers', label: 'Rulers & guides', group: vw, run: () => X.setRulers(!ed.rulers), key: 'mod+r', when: d },
      { id: 'vw.clearguides', label: 'Clear guides on this page', group: vw, run: () => { ed.activePage().guides = { v: [], h: [] }; ed.commit(); }, when: d },
      { id: 'vw.zoomsel', label: 'Zoom to selection', group: vw, run: () => ed.zoomToSel(), key: 'mod+2', when: d },
      { id: 'vw.speed', label: 'Speed meter (shows frames per second and what was slow)', group: vw, run: () => CC.Perf.toggle(), words: 'fps lag slow performance' },
      { id: 'pt.brushes', label: 'Brush styles', group: tl, run: () => { U()._forcePanel = 'paint'; U().showPanel('paint'); ed.setTool('brush'); }, when: d, words: 'paint brushes lightning neon chalk watercolour' },
    );
    if (U().prefs.rulers) ed.setRulers(true);
  };
  X.setRulers = (on) => { U().prefs.rulers = !!on; CC.store.set('prefs', U().prefs); E().setRulers(on); if (on) CC.toast('Rulers on. Drag from a ruler onto the page to make a guide; drag a guide back to the ruler to remove it.', 5000); };

  // buttons for the Tools panel
  X.panelRows = () => {
    const b = (label, fn) => H().btn(label, fn, 'small');
    return [
      el('h4', {}, 'Design'), el('div', { class: 'btnrow wrap' }, b('⤢ Resize design…', X.resizeDialog), b('▦ Photo grid…', X.photoGrid), b('✂ Remove picture background', X.removeBackground), b('🎨 Replace a colour…', X.replaceColor), b('🔤 Replace a font…', X.replaceFont), b('🖌 Copy style', X.copyStyle), b('Paste style', X.pasteStyle)),
      el('h4', {}, 'Make many'), el('div', { class: 'btnrow wrap' }, b('⚡ Bulk create from a list…', X.bulkCreate)),
      el('h4', {}, 'Flat pages (PDFs, scans)'), el('div', { class: 'btnrow wrap' }, b('✂ Lift an area…', () => CC.Cmd.run('tl.lift')), b('¶ Join text lines', X.joinLines)),
    ];
  };

  return X;
})();
