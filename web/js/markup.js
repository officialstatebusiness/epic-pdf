'use strict';
// Markup & forms: form fields you can create and fill (text, checkbox, radio, dropdown, date,
// signature), automatic field detection, real redaction (burned in), watermarks, a stamp
// library, links, measuring, underline / strike-out marks, and saved signatures.

CC.Markup = (() => {
  const M = {};
  const el = CC.el, R = CC.R;
  const H = () => CC.UI.h;
  const E = () => CC.E;

  // ---------- form fields ----------
  CC.make.field = (p = {}) => Object.assign({
    id: CC.uid('f'), kind: 'field', name: '', x: 0, y: 0, w: 240, h: 34, rot: 0, opacity: 1, blend: 'source-over', locked: false, hidden: false, group: null, shadow: null, flipX: false, flipY: false,
    ftype: 'text', fname: '', value: '', options: ['Option 1', 'Option 2'], rgroup: '', size: 14, color: '#17181d', font: 'Helvetica Neue', border: true, required: false, asset: null,
  }, p);
  R.kinds.field = (ctx, n, doc, R2) => {
    const edit = R2.badges, t = n.ftype, s = n.size || 14;
    const box = () => { if (n.border !== false) { ctx.strokeStyle = edit ? '#5b7bd5' : '#8f9bb3'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, n.w - 1, n.h - 1); } };
    if (edit) { ctx.fillStyle = 'rgba(70,110,230,0.07)'; ctx.fillRect(0, 0, n.w, n.h); }
    ctx.fillStyle = n.color; ctx.font = `${s}px ${R.fontFamily(n.font)}`; ctx.textBaseline = 'middle';
    if (t === 'check' || t === 'radio') {
      const d = Math.min(n.w, n.h);
      ctx.lineWidth = Math.max(1, d / 14); ctx.strokeStyle = '#3d4658';
      if (t === 'check') { ctx.strokeRect(d * 0.1, d * 0.1, d * 0.8, d * 0.8); if (n.value) { ctx.beginPath(); ctx.moveTo(d * 0.25, d * 0.52); ctx.lineTo(d * 0.43, d * 0.7); ctx.lineTo(d * 0.76, d * 0.3); ctx.lineWidth = d / 8; ctx.strokeStyle = n.color; ctx.lineCap = 'round'; ctx.stroke(); } }
      else { ctx.beginPath(); ctx.arc(d / 2, d / 2, d * 0.4, 0, Math.PI * 2); ctx.stroke(); if (n.value) { ctx.beginPath(); ctx.arc(d / 2, d / 2, d * 0.2, 0, Math.PI * 2); ctx.fillStyle = n.color; ctx.fill(); } }
      if (n.label) { ctx.fillStyle = n.color; ctx.fillText(n.label, d * 1.2, d / 2); }
      return;
    }
    if (t === 'sign') {
      const img = n.asset && R.image(doc, n.asset);
      if (img) { const sc = Math.min(n.w / img.naturalWidth, n.h / img.naturalHeight); ctx.drawImage(img, (n.w - img.naturalWidth * sc) / 2, (n.h - img.naturalHeight * sc) / 2, img.naturalWidth * sc, img.naturalHeight * sc); }
      else if (edit) { ctx.fillStyle = '#5b7bd5'; ctx.fillText('✍ Sign here', 8, n.h / 2); }
      ctx.strokeStyle = '#8f9bb3'; ctx.beginPath(); ctx.moveTo(0, n.h - 0.5); ctx.lineTo(n.w, n.h - 0.5); ctx.stroke();
      return;
    }
    box();
    const v = n.value || (edit ? n.fname || (t === 'date' ? 'dd/mm/yyyy' : t === 'select' ? 'Choose…' : '') : '');
    ctx.fillStyle = n.value ? n.color : '#9aa3b5';
    ctx.save(); ctx.beginPath(); ctx.rect(2, 0, n.w - 4 - (t === 'select' ? s : 0), n.h); ctx.clip();
    ctx.fillText(v, 6, n.h / 2); ctx.restore();
    if (t === 'select' && edit) { ctx.fillStyle = '#5b7bd5'; ctx.fillText('▾', n.w - s, n.h / 2); }
  };
  const fieldLabel = { text: 'Text box', check: 'Checkbox', radio: 'Choice (radio)', select: 'Dropdown', date: 'Date', sign: 'Signature' };
  M.addField = (ftype) => {
    const p = E().activePage(), k = Math.max(p.w, p.h) / 1000;
    const sz = { text: [260, 32], date: [150, 32], select: [200, 32], check: [22, 22], radio: [22, 22], sign: [260, 70] }[ftype];
    const count = p.items.filter((n) => n.kind === 'field').length + 1;
    const n = CC.make.field({ ftype, fname: `${fieldLabel[ftype]} ${count}`, w: sz[0] * k, h: sz[1] * k, size: 14 * k, rgroup: ftype === 'radio' ? 'choice' : '' });
    E().add(n, p, true, true);
  };
  M.fill = async (n, page) => {
    const t = n.ftype;
    if (t === 'check') { n.value = !n.value; }
    else if (t === 'radio') { (page || E().activePage()).items.forEach((x) => { if (x.kind === 'field' && x.ftype === 'radio' && x.rgroup === n.rgroup) x.value = false; }); n.value = true; }
    else if (t === 'select') { const v = await H().modal(n.fname || 'Choose', el('div', {}, (n.options || []).map((o) => el('button', { class: 'palette-row', onclick: (e) => { e.currentTarget.closest('.modal').querySelector('.accent').dataset.v = o; e.currentTarget.closest('.modal').querySelector('.accent').click(); } }, o))), [['Cancel', null], ['Clear', ''], ['OK', () => document.querySelector('.modal .accent').dataset.v || n.value, 'accent']]); if (v == null) return; n.value = v; }
    else if (t === 'sign') { const id = await M.signature(true); if (!id) return; n.asset = id; }
    else { const v = await H().prompt(n.fname || 'Fill in', n.value || (t === 'date' ? new Date().toLocaleDateString() : '')); if (v == null) return; n.value = v; }
    E().commit();
  };
  E().dblHandlers = Object.assign(E().dblHandlers || {}, { field: (n, page) => M.fill(n, page) });
  M.fieldInspector = (n) => H().section('Form field',
    H().row('Type', H().sel(Object.entries(fieldLabel), n.ftype, (v) => { n.ftype = v; E().commit(); CC.UI.renderInspector(); })),
    H().row('Name', el('input', { value: n.fname || '', onchange: (e) => { n.fname = e.target.value; E().commit(); } })),
    ['text', 'date', 'select'].includes(n.ftype) ? H().row('Value', el('input', { value: n.value || '', onchange: (e) => { n.value = e.target.value; E().commit(); } })) : null,
    n.ftype === 'check' || n.ftype === 'radio' ? H().check('Ticked', !!n.value, (v) => { if (v && n.ftype === 'radio') return M.fill(n); n.value = v; E().commit(); }) : null,
    n.ftype === 'check' || n.ftype === 'radio' ? H().row('Label', el('input', { value: n.label || '', placeholder: 'Text beside it', onchange: (e) => { n.label = e.target.value; n.w = Math.max(n.w, n.h + (n.label.length * n.size * 0.6)); E().commit(); } })) : null,
    n.ftype === 'radio' ? H().row('Set', el('input', { value: n.rgroup || '', placeholder: 'Choices with the same set name go together', onchange: (e) => { n.rgroup = e.target.value; E().commit(); } })) : null,
    n.ftype === 'select' ? el('div', {}, el('label', { class: 'lbl' }, 'Choices (one per line)'), (() => { const t = el('textarea', { class: 'data', rows: 4 }); t.value = (n.options || []).join('\n'); t.onchange = () => { n.options = t.value.split('\n').map((x) => x.trim()).filter(Boolean); E().commit(); }; return t; })()) : null,
    H().row('Text size', H().slider(n.size || 14, 6, 48, 1, (v, l) => { n.size = v; l ? E().touch() : E().commit(); })),
    H().check('Required', n.required, (v) => { n.required = v; E().commit(); }), H().check('Show border', n.border !== false, (v) => { n.border = v; E().commit(); }),
    el('div', { class: 'btnrow' }, H().btn(n.ftype === 'sign' ? 'Sign…' : 'Fill in…', () => M.fill(n), 'small accent')),
    el('p', { class: 'hint' }, 'Double-click a field on the page to fill it. Fields print as their filled value; Flatten turns them into plain artwork.'));

  M.formView = async () => {
    const fields = E().doc.pages.flatMap((p, i) => p.items.filter((n) => n.kind === 'field').map((n) => ({ n, p, i })));
    if (!fields.length) return CC.toast('No form fields yet — add some, or use Auto-detect.');
    const body = el('div', { class: 'formview' }, fields.map(({ n, p, i }) => {
      const lab = el('label', { class: 'lbl' }, `${n.fname || fieldLabel[n.ftype]}${n.required ? ' *' : ''} · page ${i + 1}`);
      let ctl;
      if (n.ftype === 'check') ctl = el('input', { type: 'checkbox', checked: !!n.value, onchange: (e) => { n.value = e.target.checked; } });
      else if (n.ftype === 'radio') ctl = el('input', { type: 'radio', name: 'r-' + n.rgroup + p.id, checked: !!n.value, onchange: () => { p.items.forEach((x) => { if (x.kind === 'field' && x.ftype === 'radio' && x.rgroup === n.rgroup) x.value = x === n; }); } });
      else if (n.ftype === 'select') { ctl = el('select', { onchange: (e) => (n.value = e.target.value) }, el('option', { value: '' }, '—'), (n.options || []).map((o) => el('option', { value: o, selected: o === n.value }, o))); }
      else if (n.ftype === 'sign') ctl = H().btn(n.asset ? 'Signed ✓ (sign again)' : 'Sign…', async () => { await M.fill(n, p); }, 'small');
      else ctl = el('input', { class: 'wide-in', type: n.ftype === 'date' ? 'text' : 'text', value: n.value || '', oninput: (e) => (n.value = e.target.value) });
      return el('div', {}, lab, ctl);
    }));
    await H().modal('Fill in the form', body, [['Done', 'ok', 'accent']]);
    const missing = fields.filter(({ n }) => n.required && !n.value && !n.asset);
    E().commit();
    if (missing.length) CC.toast(`${missing.length} required field${missing.length > 1 ? 's are' : ' is'} still empty.`, 5000);
  };

  // ---------- automatic form-field detection ----------
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  M.detect = async (pages = E().doc.pages) => {
    await R.preload(E().doc);
    let added = 0;
    CC.UI.busy('Looking for form fields…');
    try {
      for (const p of pages) {
        const found = [];
        const lines = [];
        for (const n of p.items) if (n.kind === 'text' && !n.hidden) { const L = R.layout(n); L.lines.forEach((ln) => lines.push({ text: ln.s, x: n.x + ln.x, y: n.y + ln.y - n.size * 0.85, w: ln.w, h: n.size * 1.15, size: n.size, node: n, ln, L })); }
        for (const l of p.pdfText || []) if (!p.items.some((n) => n.kind === 'text' && Math.abs(n.x - l.x) < 3 && Math.abs(n.y - l.y) < 3)) lines.push(Object.assign({}, l));
        for (const l of lines) {
          // underscores / dotted blanks inside the text
          const re = /[_.]{5,}/g; let m;
          while ((m = re.exec(l.text))) {
            const k = l.text.length ? l.w / l.text.length : l.size * 0.5;
            const x = l.x + m.index * k, w = m[0].length * k;
            found.push({ x, y: l.y - l.h * 0.15, w, h: l.h * 1.1, ftype: 'text', fname: l.text.slice(0, m.index).replace(/[:\s]+$/, '').slice(-30) || 'Field' });
          }
          // "Label:" with empty space after it
          if (/:\s*$/.test(l.text.trim()) && l.text.trim().length < 40) {
            const x = l.x + l.w + 6, room = lines.filter((o) => o !== l && Math.abs(o.y - l.y) < l.h * 0.6 && o.x > x).map((o) => o.x).concat([p.w - p.w * 0.06]);
            const w = Math.min(...room) - x - 6;
            if (w > l.size * 4) found.push({ x, y: l.y - l.h * 0.1, w, h: l.h * 1.15, ftype: /date|dob|born/i.test(l.text) ? 'date' : /sign/i.test(l.text) ? 'sign' : 'text', fname: l.text.replace(/:\s*$/, '').trim() });
          }
          // empty tick boxes typed as characters
          for (let i = 0; i < l.text.length; i++) if ('☐□❑▢'.includes(l.text[i])) { const k = l.w / Math.max(1, l.text.length); found.push({ x: l.x + i * k, y: l.y, w: l.h * 0.9, h: l.h * 0.9, ftype: 'check', fname: l.text.slice(i + 1).trim().slice(0, 30) || 'Checkbox' }); }
        }
        // ruled lines and boxes drawn in a scanned / imported page
        const bg = p.items.find((n) => n.kind === 'image' && n.asset && n.w >= p.w * 0.95 && n.h >= p.h * 0.95);
        if (bg) {
          const img = R.image(E().doc, bg.asset);
          if (img) {
            const s = Math.min(1, 1200 / p.w), W = Math.round(p.w * s), Hh = Math.round(p.h * s);
            const c = document.createElement('canvas'); c.width = W; c.height = Hh;
            const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, Hh);
            const d = x.getImageData(0, 0, W, Hh).data, dark = (i, j) => { const o = (j * W + i) * 4; return d[o] + d[o + 1] + d[o + 2] < 300; };
            const minRun = Math.round(W * 0.12);
            for (let j = 2; j < Hh - 2; j++) {
              let run = 0;
              for (let i = 0; i <= W; i++) {
                if (i < W && dark(i, j) && !dark(i, j - 2)) run++;
                else {
                  if (run > minRun) {
                    const x0 = (i - run) / s, w = run / s, y0 = j / s;
                    let clear = true; for (let q = i - run; q < i && clear; q += 3) for (let r = 3; r < 14 && clear; r++) if (j - r > 0 && dark(q, j - r)) clear = false;
                    if (clear) found.push({ x: x0, y: y0 - 26, w, h: 24, ftype: 'text', fname: 'Line field' });
                    j += 2;
                  }
                  run = 0;
                }
              }
            }
            // small empty squares
            const box = Math.round(10 * s), maxB = Math.round(26 * s);
            for (let j = 2; j < Hh - maxB; j += 2) for (let i = 2; i < W - maxB; i += 2) {
              if (!dark(i, j) || dark(i - 1, j) || !dark(i + 1, j)) continue;
              let sz = 0; while (sz < maxB && dark(i + sz, j)) sz++;
              if (sz < box || sz >= maxB) continue;
              let ok = true;
              for (let t = 0; t < sz && ok; t++) if (!dark(i, j + t) || !dark(i + sz - 1, j + t) || !dark(i + t, j + sz - 1)) ok = false;
              if (!ok) continue;
              let ink = 0; for (let a = 3; a < sz - 3; a++) for (let b = 3; b < sz - 3; b++) if (dark(i + a, j + b)) ink++;
              if (ink < (sz - 6) * (sz - 6) * 0.1) { found.push({ x: i / s, y: j / s, w: sz / s, h: sz / s, ftype: 'check', fname: 'Checkbox' }); i += sz; }
            }
          }
        }
        const existing = p.items.filter((n) => n.kind === 'field');
        for (const f of found) {
          if (f.w < 6 || existing.some((e) => overlaps(e, f))) continue;
          const n = CC.make.field(Object.assign({ size: Math.max(9, Math.min(f.h * 0.6, 18)) }, f));
          p.items.push(n); existing.push(n); added++;
        }
      }
    } finally { CC.UI.busy(null); }
    E().commit();
    CC.toast(added ? `Found ${added} field${added > 1 ? 's' : ''}. Check them, then double-click to fill.` : 'No blanks, ruled lines or tick boxes found.', 5000);
  };

  // ---------- redaction ----------
  E().toolHandlers.redact = { sticky: true, create: (page, r) => {
    if (r.clicked) return;
    page.items.push(CC.make.shape({ name: 'Redaction', shape: 'rect', x: r.x, y: r.y, w: r.w, h: r.h, fill: 'rgba(0,0,0,0.28)', stroke: '#d62828', strokeW: 2, dash: true, redact: true }));
    E().commit();
  } };
  M.redactSearch = async () => {
    const term = await H().prompt('Mark every place this appears for redaction (words, numbers, emails…)', '');
    if (!term) return;
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let count = 0;
    for (const p of E().doc.pages) {
      for (const n of p.items) {
        if (n.kind !== 'text' || n.hidden || n.rot) continue;
        const L = R.layout(n);
        for (const ln of L.lines) {
          let m; re.lastIndex = 0;
          while ((m = re.exec(ln.s))) {
            const x0 = R.caretX(n, L, ln, ln.start + m.index), x1 = R.caretX(n, L, ln, ln.start + m.index + m[0].length);
            p.items.push(CC.make.shape({ name: 'Redaction', shape: 'rect', x: n.x + x0 - 2, y: n.y + ln.y - n.size * 0.95, w: x1 - x0 + 4, h: n.size * 1.25, fill: 'rgba(0,0,0,0.28)', stroke: '#d62828', strokeW: 2, dash: true, redact: true }));
            count++;
          }
        }
      }
      for (const l of p.pdfText || []) {
        let m; re.lastIndex = 0;
        while ((m = re.exec(l.text))) { const k = l.w / Math.max(1, l.text.length); p.items.push(CC.make.shape({ name: 'Redaction', shape: 'rect', x: l.x + m.index * k - 2, y: l.y - 2, w: m[0].length * k + 4, h: l.h + 4, fill: 'rgba(0,0,0,0.28)', stroke: '#d62828', strokeW: 2, dash: true, redact: true })); count++; }
      }
    }
    E().commit();
    CC.toast(count ? `Marked ${count} place${count > 1 ? 's' : ''}. Review them, then Apply redactions.` : 'Not found.');
  };
  M.applyRedactions = async () => {
    const doc = E().doc, pages = doc.pages.filter((p) => p.items.some((n) => n.redact));
    if (!pages.length) return CC.toast('Mark areas first with the Redact tool (or "Redact all matches").');
    const marks = pages.reduce((s, p) => s + p.items.filter((n) => n.redact).length, 0);
    const r = await H().modal('Apply redactions?', el('div', {}, el('p', {}, `${marks} area${marks > 1 ? 's' : ''} on ${pages.length} page${pages.length > 1 ? 's' : ''} will be blacked out for good.`),
      el('p', { class: 'hint warn' }, 'Each affected page is turned into a single picture, so the hidden words are really gone — not just covered. Text on those pages will no longer be editable. You can still undo until you save.')), [['Cancel', null], ['Black out for good', 'ok', 'accent']]);
    if (r !== 'ok') return;
    await R.preload(doc);
    CC.UI.busy('Redacting…');
    try {
      for (const p of pages) {
        const boxes = p.items.filter((n) => n.redact);
        boxes.forEach((b) => Object.assign(b, { fill: '#000000', stroke: null, strokeW: 0, dash: false, opacity: 1, blend: 'source-over' }));
        const cv = R.pageCanvas(p, doc, 2);
        const src = cv.toDataURL('image/png');
        const id = await CC.I.addAsset(src, `Redacted page ${doc.pages.indexOf(p) + 1}`);
        p.items = [CC.make.image({ name: 'Redacted page', asset: id, w: p.w, h: p.h, locked: true })];
        p.pdfText = (p.pdfText || []).filter((l) => !boxes.some((b) => overlaps(b, l)));
        p.ocr = (p.ocr || []).filter((l) => !boxes.some((b) => overlaps(b, l)));
        delete p.bgImage;
      }
    } finally { CC.UI.busy(null); }
    E().sel.clear(); E().commit(); E().emit('select');
    CC.toast('Redactions applied ✓ — save or export to keep them.');
  };

  // ---------- flatten ----------
  M.flatten = async (pages) => {
    const doc = E().doc;
    pages = pages || CC.Docs.selected();
    const r = await H().modal('Flatten', el('p', { class: 'hint' }, `Turns everything on ${pages.length > 1 ? `${pages.length} pages` : 'this page'} — fields, notes, drawings, text — into one fixed picture. Use it to lock a filled form before sending.`), [['Cancel', null], ['Flatten', 'ok', 'accent']]);
    if (r !== 'ok') return;
    await R.preload(doc);
    for (const p of pages) {
      const cv = R.pageCanvas(p, doc, 2);
      const id = await CC.I.addAsset(cv.toDataURL('image/png'), `Flattened page ${doc.pages.indexOf(p) + 1}`);
      p.items = [CC.make.image({ name: 'Flattened page', asset: id, w: p.w, h: p.h, locked: true })];
      delete p.bgImage;
    }
    E().sel.clear(); E().commit(); E().emit('select'); CC.toast('Flattened ✓');
  };

  // ---------- watermark ----------
  M.watermark = async () => {
    const st = Object.assign({ text: 'CONFIDENTIAL', size: 90, color: '#d62828', opacity: 0.18, angle: -35, tiled: false, which: 'all', image: null }, E().doc.wm || {});
    const body = el('div', {},
      H().row('Text', el('input', { value: st.text, oninput: (e) => (st.text = e.target.value) })),
      H().row('Size', H().num(st.size, (v) => (st.size = v))), H().row('Colour', H().colorBtn(st.color, (c) => (st.color = c))),
      H().row('Strength', H().slider(Math.round(st.opacity * 100), 3, 100, 1, (v) => (st.opacity = v / 100), (v) => v + '%')),
      H().row('Angle', H().slider(st.angle, -90, 90, 1, (v) => (st.angle = v), (v) => v + '°')),
      H().check('Repeat across the page', st.tiled, (v) => (st.tiled = v)),
      H().row('Pages', H().seg([['all', 'All'], ['sel', 'Selected']], st.which, (v) => (st.which = v))),
      H().btn('Use a picture instead…', async () => { const f = await CC.pickFiles('image/*'); if (f[0]) { st.image = await CC.I.addAsset(await CC.blobToDataUrl(f[0]), f[0].name); CC.toast('Picture chosen — press Apply.'); } }, 'small'));
    const r = await H().modal('Watermark', body, [['Cancel', null], ['Remove watermarks', 'clear'], ['Apply', 'ok', 'accent']]);
    if (!r) return;
    for (const p of E().doc.pages) p.items = p.items.filter((n) => n.stamp !== 'wm');
    if (r === 'clear') { delete E().doc.wm; E().commit(); return; }
    E().doc.wm = st;
    const targets = st.which === 'sel' ? CC.Docs.selected() : E().doc.pages;
    for (const p of targets) {
      const k = Math.max(p.w, p.h) / 1100;
      const make = (cx, cy) => {
        let n;
        if (st.image) { const a = E().doc.assets[st.image], s = (p.w * 0.5) / a.w; n = CC.make.image({ asset: st.image, w: a.w * s, h: a.h * s }); }
        else { n = CC.make.text({ text: st.text, size: st.size * k * (st.tiled ? 0.45 : 1), weight: 800, color: st.color, wrap: false, align: 'center', font: 'Avenir Next' }); R.fitText(n); }
        Object.assign(n, { x: cx - n.w / 2, y: cy - n.h / 2, rot: st.angle, opacity: st.opacity, stamp: 'wm', locked: true, name: 'Watermark' });
        p.items.push(n);
      };
      if (st.tiled) for (let y = p.h * 0.12; y < p.h; y += p.h * 0.22) for (let x = p.w * 0.18; x < p.w; x += p.w * 0.38) make(x, y);
      else make(p.w / 2, p.h / 2);
    }
    E().commit(); CC.toast('Watermark added ✓');
  };

  // ---------- stamps ----------
  M.STAMPS = [['APPROVED', '#2c9a5b'], ['REJECTED', '#d62828'], ['DRAFT', '#5a6ad8'], ['CONFIDENTIAL', '#d62828'], ['PAID', '#2c9a5b'], ['RECEIVED', '#2b6cb0'], ['FINAL', '#17181d'], ['VOID', '#d62828'], ['COPY', '#6c685f'], ['REVIEWED', '#2b6cb0'], ['URGENT', '#e0770a'], ['SIGN HERE', '#e0770a'], ['FOR YOUR INFO', '#5a6ad8'], ['COMPLETED', '#2c9a5b']];
  M.stamp = (label, color, withDate = true) => {
    const p = E().activePage(), k = Math.max(p.w, p.h) / 1000, g = CC.uid('g');
    const t = CC.make.text({ text: label, size: 34 * k, weight: 800, color, wrap: false, ls: 6, font: 'Avenir Next', group: g, name: 'Stamp' });
    R.fitText(t);
    const d = withDate ? CC.make.text({ text: new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase(), size: 13 * k, weight: 700, color, wrap: false, ls: 3, group: g, name: 'Stamp date' }) : null;
    if (d) R.fitText(d);
    const w = Math.max(t.w, d ? d.w : 0) + 36 * k, h = t.h + (d ? d.h + 4 * k : 0) + 22 * k;
    const box = CC.make.shape({ shape: 'rounded', radius: 8 * k, w, h, fill: CC.withAlpha(color, 0.06), stroke: color, strokeW: 4 * k, group: g, name: 'Stamp frame' });
    const x0 = (p.w - w) / 2, y0 = (p.h - h) / 2;
    Object.assign(box, { x: x0, y: y0 }); t.x = x0 + (w - t.w) / 2; t.y = y0 + 11 * k; if (d) { d.x = x0 + (w - d.w) / 2; d.y = t.y + t.h + 2 * k; }
    const items = [box, t, d].filter(Boolean);
    items.forEach((n) => { const cx = x0 + w / 2, cy = y0 + h / 2, a = (-8 * Math.PI) / 180, ox = n.x + n.w / 2 - cx, oy = n.y + n.h / 2 - cy; n.x = cx + ox * Math.cos(a) - oy * Math.sin(a) - n.w / 2; n.y = cy + ox * Math.sin(a) + oy * Math.cos(a) - n.h / 2; n.rot = -8; p.items.push(n); });
    E().select(items.map((n) => n.id)); E().commit();
  };

  // ---------- links ----------
  M.linkInspector = (nodes) => {
    if (nodes.length !== 1) return null;
    const n = nodes[0], pages = E().doc.pages, m = /^#page:(.+)$/.exec(n.link || '');
    const kind = !n.link ? 'none' : m ? 'page' : 'web';
    return H().section('Link',
      H().row('Goes to', H().seg([['none', 'Nothing'], ['web', 'Web / email'], ['page', 'A page']], kind, (v) => { n.link = v === 'none' ? '' : v === 'page' ? '#page:' + pages[0].id : 'https://'; E().commit(); CC.UI.renderInspector(); })),
      kind === 'web' ? H().row('Address', el('input', { value: n.link, placeholder: 'https://… or mailto:…', onchange: (e) => { const v = e.target.value.trim(); n.link = /^(https?:|mailto:)/i.test(v) ? v : v ? 'https://' + v : ''; E().commit(); } })) : null,
      kind === 'page' ? H().row('Page', H().sel(pages.map((p, i) => [p.id, `Page ${i + 1}${p.name ? ' — ' + p.name : ''}`]), m[1], (v) => { n.link = '#page:' + v; E().commit(); })) : null,
      kind !== 'none' ? el('p', { class: 'hint' }, 'Clickable in exported PDFs and while presenting.') : null);
  };

  // ---------- measuring ----------
  M.units = () => Object.assign({ unit: 'in', scale: 1 }, E().doc.measure || {});
  const fmtLen = (px) => { const u = M.units(), inch = px / 96, v = { in: inch, cm: inch * 2.54, mm: inch * 25.4, pt: inch * 72, px, ft: inch / 12, m: inch * 0.0254 }[u.unit] * u.scale; return `${CC.round(v, v < 10 ? 2 : 1)} ${u.unit}`; };
  const fmtArea = (w, h) => { const u = M.units(), k = { in: 1 / 96, cm: 2.54 / 96, mm: 25.4 / 96, pt: 72 / 96, px: 1, ft: 1 / 1152, m: 0.0254 / 96 }[u.unit] * u.scale; return `${CC.round(w * k, 2)} × ${CC.round(h * k, 2)} = ${CC.round(w * h * k * k, 2)} ${u.unit}²`; };
  E().toolHandlers.measure = { line: true, sticky: true, create: (page, r) => {
    const dx = r.x2 - r.x1, dy = r.y2 - r.y1, len = Math.hypot(dx, dy);
    if (len < 4) return;
    const g = CC.uid('g'), k = Math.max(page.w, page.h) / 1000;
    const line = CC.make.line({ w: len, h: 24, stroke: '#d62828', strokeW: 1.5 * k, start: 'arrow', end: 'arrow', group: g, name: 'Measure', measure: true });
    line.rot = (Math.atan2(dy, dx) * 180) / Math.PI; line.x = (r.x1 + r.x2) / 2 - len / 2; line.y = (r.y1 + r.y2) / 2 - 12;
    const t = CC.make.text({ text: fmtLen(len), size: 13 * k, weight: 700, color: '#d62828', wrap: false, bg: '#ffffff', bgPad: 3 * k, group: g, name: 'Measure label' });
    R.fitText(t); t.x = (r.x1 + r.x2) / 2 - t.w / 2; t.y = (r.y1 + r.y2) / 2 - t.h - 6 * k;
    page.items.push(line, t); E().commit();
  } };
  E().toolHandlers.area = { sticky: true, create: (page, r) => {
    if (r.clicked) return;
    const g = CC.uid('g'), k = Math.max(page.w, page.h) / 1000;
    const box = CC.make.shape({ shape: 'rect', x: r.x, y: r.y, w: r.w, h: r.h, fill: 'rgba(214,40,40,0.06)', stroke: '#d62828', strokeW: 1.5 * k, dash: true, group: g, name: 'Area' });
    const t = CC.make.text({ text: fmtArea(r.w, r.h), size: 13 * k, weight: 700, color: '#d62828', wrap: false, bg: '#ffffff', bgPad: 3 * k, group: g, name: 'Area label' });
    R.fitText(t); t.x = r.x + (r.w - t.w) / 2; t.y = r.y + (r.h - t.h) / 2;
    page.items.push(box, t); E().commit();
  } };
  M.setScale = async () => {
    const u = M.units();
    const body = el('div', {}, H().row('Unit', H().sel([['in', 'inches'], ['cm', 'centimetres'], ['mm', 'millimetres'], ['pt', 'points'], ['px', 'pixels'], ['ft', 'feet'], ['m', 'metres']], u.unit, (v) => (u.unit = v))),
      H().row('Scale', H().num(u.scale, (v) => (u.scale = v), { step: 0.1 })), el('p', { class: 'hint' }, 'Scale 1 measures the real paper. For a plan drawn at 1:50, use metres and scale 50 (or feet and the drawing\'s ratio).'));
    if (await H().modal('Measuring scale', body, [['Cancel', null], ['OK', 'ok', 'accent']]) !== 'ok') return;
    E().doc.measure = u; E().commit();
  };
  // ---------- text marks ----------
  const mark = (name, color, kind) => ({ line: true, sticky: true, create: (page, r) => {
    const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
    if (len < 4) return;
    const k = Math.max(page.w, page.h) / 1000;
    const n = CC.make.line({ w: len, h: 12, stroke: color, strokeW: (kind === 'squiggle' ? 2 : 2.2) * k, round: true, dash: false, name, opacity: 0.9 });
    n.rot = (Math.atan2(r.y2 - r.y1, r.x2 - r.x1) * 180) / Math.PI; n.x = (r.x1 + r.x2) / 2 - len / 2; n.y = (r.y1 + r.y2) / 2 - 6;
    page.items.push(n); E().commit();
  } });
  E().toolHandlers.uline = mark('Underline', '#2b6cb0');
  E().toolHandlers.strike = mark('Strike-out', '#d62828');

  // ---------- signatures ----------
  M.signs = [];
  M.loadSigns = async () => { M.signs = (await CC.store.get('signs')) || []; };
  // returns an asset id of the chosen signature (or places it when place=true)
  M.signature = async (forField = false) => {
    let tab = 'draw', typed = 'Your Name', font = 'Snell Roundhand', upload = null, keep = true, ink = '#1b2a6b';
    const pad = el('canvas', { width: 1200, height: 360, class: 'sigpad' });
    const px = pad.getContext('2d');
    let drawing = false, last = null, strokes = 0;
    const pos = (e) => { const r = pad.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pad.width, ((e.clientY - r.top) / r.height) * pad.height]; };
    pad.onpointerdown = (e) => { drawing = true; last = pos(e); pad.setPointerCapture(e.pointerId); strokes++; };
    pad.onpointermove = (e) => { if (!drawing) return; const p = pos(e); px.strokeStyle = ink; px.lineWidth = 5 + (e.pressure ? e.pressure * 4 : 2); px.lineCap = 'round'; px.beginPath(); px.moveTo(...last); px.lineTo(...p); px.stroke(); last = p; };
    pad.onpointerup = () => { drawing = false; };
    const typedCv = el('canvas', { width: 1200, height: 360, class: 'sigpad' });
    const drawTyped = () => { const x = typedCv.getContext('2d'); x.clearRect(0, 0, 1200, 360); x.fillStyle = ink; x.textBaseline = 'middle'; let s = 150; x.font = `${s}px ${R.fontFamily(font)}`; while (x.measureText(typed).width > 1120 && s > 30) { s -= 6; x.font = `${s}px ${R.fontFamily(font)}`; } x.fillText(typed, 40, 190); };
    const body = el('div');
    const draw = () => {
      body.innerHTML = '';
      if (M.signs.length) body.append(el('h4', {}, 'Saved'), el('div', { class: 'siglist' }, M.signs.map((s, i) => el('div', { class: 'sigsaved' }, el('img', { src: s.src, onclick: () => { body.dataset.pick = String(i); body.closest('.modal').querySelector('.accent').click(); } }), el('button', { class: 'x', onclick: async () => { M.signs.splice(i, 1); await CC.store.set('signs', M.signs); draw(); } }, '×')))));
      body.append(el('h4', {}, 'New signature'), H().seg([['draw', 'Draw'], ['type', 'Type'], ['upload', 'Picture']], tab, (v) => { tab = v; draw(); }));
      if (tab === 'draw') body.append(pad, el('div', { class: 'btnrow' }, H().btn('Clear', () => { px.clearRect(0, 0, 1200, 360); strokes = 0; }, 'small'), H().colorBtn(ink, (c) => (ink = c))));
      if (tab === 'type') { drawTyped(); body.append(el('input', { class: 'wide-in', value: typed, oninput: (e) => { typed = e.target.value; drawTyped(); } }), H().row('Style', H().sel(['Snell Roundhand', 'Bradley Hand', 'Segoe Script', 'Brush Script MT', 'Ink Free', 'Noteworthy', 'Marker Felt'].map((f) => [f, f]), font, (v) => { font = v; drawTyped(); })), typedCv); }
      if (tab === 'upload') body.append(H().btn(upload ? 'Picture chosen ✓ (choose another)' : 'Choose a picture of your signature…', async () => { const f = await CC.pickFiles('image/*'); if (f[0]) { upload = await M.knockOutWhite(await CC.blobToDataUrl(f[0])); draw(); } }, 'small'), upload ? el('img', { src: upload, class: 'sigprev' }) : null, el('p', { class: 'hint' }, 'White paper around it is made see-through.'));
      body.append(H().check('Save it for next time', keep, (v) => (keep = v)));
    };
    draw();
    const r = await H().modal(forField ? 'Sign' : 'Add a signature', body, [['Cancel', null], ['Use signature', 'ok', 'accent']]);
    if (!r) return null;
    let src;
    if (body.dataset.pick) src = M.signs[+body.dataset.pick].src;
    else if (tab === 'draw') { if (!strokes) { CC.toast('Draw your signature first.'); return null; } src = M.trim(pad); }
    else if (tab === 'type') src = M.trim(typedCv);
    else src = upload;
    if (!src) return null;
    if (keep && !body.dataset.pick) { M.signs.unshift({ id: CC.uid('s'), src }); M.signs = M.signs.slice(0, 12); await CC.store.set('signs', M.signs); }
    const id = await CC.I.addAsset(src, 'Signature');
    if (!forField) {
      const p = E().activePage(), a = E().doc.assets[id], s = (p.w * 0.28) / a.w;
      E().add(CC.make.image({ name: 'Signature', asset: id, w: a.w * s, h: a.h * s }), p, true, true);
    }
    return id;
  };
  M.trim = (cv) => {
    const x = cv.getContext('2d', { willReadFrequently: true }), d = x.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
    for (let y = 0; y < cv.height; y++) for (let i = 0; i < cv.width; i++) if (d[(y * cv.width + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return null;
    const c = document.createElement('canvas'); c.width = x1 - x0 + 20; c.height = y1 - y0 + 20;
    c.getContext('2d').drawImage(cv, x0 - 10, y0 - 10, c.width, c.height, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  };
  M.knockOutWhite = async (src) => {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = src; });
    const s = Math.min(1, 1600 / img.naturalWidth), c = document.createElement('canvas'); c.width = img.naturalWidth * s; c.height = img.naturalHeight * s;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height);
    const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 200) d[i + 3] = Math.max(0, Math.round((255 - l) * 4.5)); }
    x.putImageData(id, 0, 0);
    return M.trim(c) || c.toDataURL('image/png');
  };

  // ---------- panel ----------
  M.panel = () => {
    const h = H();
    const tool = (t, label) => el('button', { class: 'toolcard' + (E().tool === t ? ' on' : ''), onclick: () => { E().setTool(E().tool === t ? 'select' : t); CC.UI.renderPanel(); } }, el('span', {}, label));
    return el('div', {}, el('h3', {}, 'Markup & forms'),
      el('h4', {}, 'Mark up'),
      el('div', { class: 'toolgrid' }, tool('highlight', '🖍 Highlight'), tool('uline', 'U̲ Underline'), tool('strike', 'S̶ Strike out'), tool('note', '🗒 Sticky note'), tool('draw', '✎ Freehand'), tool('rect', '▭ Box'), tool('ellipse', '◯ Circle'), tool('arrow', '➚ Arrow')),
      el('h4', {}, 'Sign'),
      el('div', { class: 'btnrow wrap' }, h.btn('✍ Add signature…', () => M.signature(false), 'small accent'), h.btn('Signature field', () => M.addField('sign'), 'small')),
      el('h4', {}, 'Form fields'),
      el('div', { class: 'btnrow wrap' }, [['text', 'Text box'], ['check', 'Checkbox'], ['radio', 'Choice'], ['select', 'Dropdown'], ['date', 'Date']].map(([k, l]) => h.btn('+ ' + l, () => M.addField(k), 'small'))),
      el('div', { class: 'btnrow wrap' }, h.btn('🔎 Auto-detect fields', () => M.detect(), 'small accent'), h.btn('Fill in form…', M.formView, 'small'), h.btn('Flatten…', () => M.flatten(), 'small')),
      el('h4', {}, 'Redact'),
      el('div', { class: 'btnrow wrap' }, tool('redact', '⬛ Mark area'), h.btn('Mark all matches…', M.redactSearch, 'small'), h.btn('Apply redactions…', M.applyRedactions, 'small accent')),
      el('p', { class: 'hint' }, 'Marked areas show as red dashed boxes until you apply them.'),
      el('h4', {}, 'Stamps & watermarks'),
      el('div', { class: 'stampgrid' }, M.STAMPS.map(([l, c]) => el('button', { class: 'stampbtn', style: { color: c, borderColor: c }, onclick: () => M.stamp(l, c) }, l))),
      h.btn('Watermark…', M.watermark, 'small'),
      el('h4', {}, 'Measure'),
      el('div', { class: 'toolgrid' }, tool('measure', '📏 Distance'), tool('area', '⬚ Area')),
      el('div', { class: 'btnrow' }, h.btn(`Scale: ${M.units().scale} ${M.units().unit}…`, M.setScale, 'small')));
  };

  return M;
})();
