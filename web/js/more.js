// EPIC PDF — looking things up on the web, snipping any part of the window as a picture, copying one graphic,
// and sizing / cropping the pictures inside a written document. All of it is EPIC's own code.
'use strict';

// ---------- pictures to the clipboard / to a file ----------
CC.Pic = (() => {
  const P = {};
  P.load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that picture.')); i.src = src; });
  // any picture address → a PNG data address (the clipboard and the Save box both want PNG)
  P.toPng = async (src) => {
    if (/^data:image\/png/.test(src)) return src;
    const img = await P.load(src), c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/png');
  };
  P.copy = async (src) => {
    try {
      const png = await P.toPng(src);
      if (CC.Host.kind) { await CC.Host.call('copyImage', { b64: png.split(',')[1] }); } else {
        const blob = await (await fetch(png)).blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      }
      CC.toast('Copied. Paste it anywhere.');
      return true;
    } catch (e) { CC.toast('Could not copy the picture here. Use "Save as PNG" instead.'); return false; }
  };
  P.save = async (src, name = 'picture') => {
    const png = await P.toPng(src);
    return CC.saveOut(name.replace(/\.[a-z0-9]+$/i, '') + '.png', CC.b64ToBytes(png.split(',')[1]), 'image/png');
  };
  // put a picture into whatever is open: at the cursor in Write, in the middle of the page in Design
  P.place = async (src, name = 'Picture', shrink = 1) => {
    if (CC.UI.mode === 'write' && CC.W && CC.W.x) {
      const x = CC.W.x, img = await P.load(src), s = getSelection();
      if (!(s.rangeCount && x.body.contains(s.anchorNode))) { const r = document.createRange(); r.selectNodeContents(x.body); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
      x.insertHTML(`<img src="${src}" alt="${CC.esc(name)}" style="width:${Math.round(img.naturalWidth / shrink)}px;max-width:100%">`);
      return 'document';
    }
    if (CC.UI.mode !== 'design') CC.UI.setMode('design');
    const E = CC.E, id = await CC.I.addAsset(src, name, null, E.doc), a = E.doc.assets[id], p = E.activePage();
    const k = Math.min(1 / shrink, (p.w * 0.8) / a.w, (p.h * 0.8) / a.h);
    E.add(CC.make.image({ asset: id, w: a.w * k, h: a.h * k }), p, true, true);
    return 'design';
  };
  // the card every picture ends up in: look at it, then copy, save, place or edit it
  P.card = async (src, title = 'Your picture', shrink = 1) => {
    const img = await P.load(src);
    const pick = await CC.UI.modal(title, CC.el('div', { class: 'snip-card' },
      CC.el('div', { class: 'snip-prev' }, CC.el('img', { src, alt: '' })),
      CC.el('p', { class: 'hint' }, `${img.naturalWidth} × ${img.naturalHeight} pixels`)),
    [['Close', null], ['Edit…', 'edit'], ['Save as PNG…', 'save'], ['Put it in my ' + (CC.UI.mode === 'write' ? 'document' : 'design'), 'place'], ['Copy', 'copy', 'accent']]);
    if (pick === 'copy') await P.copy(src);
    else if (pick === 'save') await P.save(src, 'snip');
    else if (pick === 'place') await P.place(src, 'Snip', shrink);
    else if (pick === 'edit' && CC.Photo) { const out = await CC.Photo.edit(src); if (out) return P.card(out, title, shrink); }
    return pick;
  };
  return P;
})();

// ---------- snip: drag over any part of the window and get it as a picture ----------
CC.Snip = (() => {
  const { el } = CC;
  const S = {};
  let ov = null;
  const settle = () => new Promise((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 160); });
  // straight from the drawing surface of Design mode (used where the app cannot photograph its own window)
  const fromCanvas = (r) => {
    const c = document.querySelector('#canvas');
    if (!c || CC.UI.mode !== 'design') return null;
    const cr = c.getBoundingClientRect(), k = c.width / cr.width;
    const x = Math.max(r.x, cr.left), y = Math.max(r.y, cr.top), w = Math.min(r.x + r.w, cr.right) - x, h = Math.min(r.y + r.h, cr.bottom) - y;
    if (w < 4 || h < 4) return null;
    const o = document.createElement('canvas');
    o.width = Math.round(w * k); o.height = Math.round(h * k);
    o.getContext('2d').drawImage(c, (x - cr.left) * k, (y - cr.top) * k, w * k, h * k, 0, 0, o.width, o.height);
    return { image: o.toDataURL('image/png'), shrink: k };
  };
  S.grab = async (r) => {
    // a clean picture: no handles around a selected thing, no blinking cursor
    let back = null;
    if (CC.UI.mode === 'design' && CC.E && CC.E.sel.size) { const keep = [...CC.E.sel]; CC.E.select([]); CC.E.req(); back = () => CC.E.select(keep); }
    const act = document.activeElement; if (act && act.blur && CC.UI.mode === 'write') act.blur();
    await settle();
    let got = null;
    if (CC.Host.kind) { try { const a = await CC.Host.call('snap', { x: r.x, y: r.y, w: r.w, h: r.h, vw: innerWidth, scale: Math.max(2, Math.min(3, window.devicePixelRatio || 2)) }); if (a && a.image) got = { image: a.image, shrink: a.w / r.w }; } catch (e) { got = null; } }
    if (!got) got = fromCanvas(r);
    if (back) back();
    return got;
  };
  S.stop = () => { if (ov) { ov.remove(); ov = null; document.removeEventListener('keydown', onKey, true); } };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); S.stop(); } };
  S.start = () => {
    if (ov) return S.stop();
    const box = el('div', { class: 'snip-box' }), tip = el('div', { class: 'snip-tip' }, 'Drag over the part you want. It becomes a picture you can copy, save or place. Esc cancels.');
    ov = el('div', { class: 'snip-ov' }, tip, box);
    let x0 = 0, y0 = 0, drag = false, r = null;
    const move = (e) => {
      if (!drag) return;
      r = { x: Math.min(x0, e.clientX), y: Math.min(y0, e.clientY), w: Math.abs(e.clientX - x0), h: Math.abs(e.clientY - y0) };
      Object.assign(box.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      box.dataset.size = `${Math.round(r.w)} × ${Math.round(r.h)}`;
    };
    ov.addEventListener('mousedown', (e) => { e.preventDefault(); drag = true; x0 = e.clientX; y0 = e.clientY; tip.style.display = 'none'; ov.classList.add('dragging'); move(e); });
    ov.addEventListener('mousemove', move);
    ov.addEventListener('mouseup', async () => {
      if (!drag) return;
      drag = false; S.stop();
      if (!r || r.w < 6 || r.h < 6) return;
      const got = await S.grab(r);
      if (!got) return CC.toast('That part cannot be captured here. In the desktop app, Snip works on everything.');
      CC.Pic.card(got.image, 'Your snip', got.shrink);
    });
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey, true);
  };

  // One graphic (or several) from a design, alone on a clear background: a pasted PDF's logo, a chart, a shape…
  S.nodesImage = async (nodes, scale = 2) => {
    const E = CC.E, pad = 16;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      const w = n.w || 0, h = n.h || 0, cx = n.x + w / 2, cy = n.y + h / 2, a = ((n.rot || n.rotation || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      const bw = w * c + h * s + (n.strokeW || 0) * 2, bh = w * s + h * c + (n.strokeW || 0) * 2;
      x0 = Math.min(x0, cx - bw / 2); y0 = Math.min(y0, cy - bh / 2); x1 = Math.max(x1, cx + bw / 2); y1 = Math.max(y1, cy + bh / 2);
    }
    if (!isFinite(x0)) return null;
    const page = CC.newPage(Math.max(8, x1 - x0 + pad * 2), Math.max(8, y1 - y0 + pad * 2));
    page.bg = null;
    page.items = nodes.map((n) => { const c = CC.clone(n); c.x -= x0 - pad; c.y -= y0 - pad; delete c.anim; delete c.anims; return c; });
    const k = Math.min(scale, 6000 / Math.max(page.w, page.h));
    const blob = await CC.X.pageImage(E.doc, page, 'png', k, 1, true);
    return { image: await CC.blobToDataUrl(blob), shrink: k };
  };
  S.copyNodes = async () => {
    const nodes = CC.E.selNodes();
    if (!nodes.length) return CC.toast('Click the graphic you want first.');
    const got = await S.nodesImage(nodes);
    if (got) CC.Pic.card(got.image, nodes.length === 1 ? 'This graphic as a picture' : 'These graphics as a picture', got.shrink);
  };
  return S;
})();

// ---------- web search ----------
CC.WebSearch = (() => {
  const { el } = CC;
  const S = {};
  // no search site is built in: the person chooses the address (with %s where the words go)
  S.ENGINES = [];
  const ok = (u) => /^https:\/\/[^\s]+%s/i.test(u || '') || /^https:\/\/[^\s]*%s/i.test(u || '');
  S.engine = () => (ok(CC.UI.prefs.searchEngine) ? CC.UI.prefs.searchEngine : '');
  S.url = (q, engine) => (engine || S.engine()).replace('%s', encodeURIComponent(q));
  S.go = async (q) => {
    q = (q || '').trim();
    if (CC.Host.kind) { try { await CC.Host.call('webSearch', { query: q, engine: S.engine() }); return true; } catch (e) { /* fall through to the browser */ } }
    if (!q) return false;
    window.open(S.url(q), '_blank', 'noopener');
    return true;
  };
  // the words to start from: what is selected right now
  const picked = () => {
    if (CC.UI.mode === 'write') return (getSelection().toString() || '').trim().replace(/\s+/g, ' ').slice(0, 200);
    const t = CC.E && CC.E.selNodes().find((n) => n.kind === 'text');
    return t ? String(t.text || '').replace(/\s+/g, ' ').slice(0, 200) : '';
  };
  S.open = async (words) => {
    const askAddress = (start) => CC.UI.prompt('Search address, with %s where the words go (it must start with https://)', start);
    const save = (u) => { CC.UI.prefs.searchEngine = u; CC.store.set('prefs', CC.UI.prefs); };
    if (!S.engine()) {
      const first = await askAddress('https://example.com/search?q=%s');
      if (!first) return;
      if (!ok(first.trim())) return CC.toast('That address needs https:// at the start and %s where the words go.');
      save(first.trim()); CC.toast('Search address saved.');
    }
    const cur = S.engine();
    const hostOf = (u) => u.replace(/^https:\/\//, '').split('/')[0] + ' (yours)';
    const q = el('input', { class: 'wide-in', value: words != null ? words : picked(), placeholder: 'What are you looking for?' });
    const mine = el('option', { value: cur, selected: true }, hostOf(cur));
    const eng = el('select', {}, mine, el('option', { value: 'other' }, 'Another address…'));
    eng.addEventListener('change', async () => {
      if (eng.value !== 'other') return;
      const u = await askAddress(S.engine());
      if (u && ok(u.trim())) { save(u.trim()); mine.value = u.trim(); mine.textContent = hostOf(u.trim()); CC.toast('Search address saved.'); } else if (u) CC.toast('That address needs https:// at the start and %s where the words go.');
      eng.value = S.engine();
    });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); q.closest('.modal').querySelector('.accent').click(); } });
    const go = await CC.UI.modal('Search the web', el('div', { class: 'numdlg' }, q,
      el('label', { class: 'numrow' }, el('span', {}, 'Search with'), eng),
      el('p', { class: 'hint' }, CC.Host.kind
        ? 'A separate window opens. When you click a result, a small card first shows where the link really goes, with a look ahead at the page. Nothing from the web can change your work unless you press “Add link to my document”.'
        : 'The results open in a new browser tab. In the desktop app they open in EPIC’s own window, with a card that shows where each link really goes.')),
    [['Cancel', null], ['Search', true, 'accent']]);
    if (!go) return;
    if (eng.value !== 'other' && ok(eng.value)) { CC.UI.prefs.searchEngine = eng.value; CC.store.set('prefs', CC.UI.prefs); }
    if (!q.value.trim() && !CC.Host.kind) return CC.toast('Type what you are looking for.');
    S.go(q.value);
  };
  // called by the search window's "Add link to my document"; answers with where the link went
  S.addLink = (url, text) => {
    if (!/^https?:\/\//i.test(url || '')) return 'none';
    const label = (text || '').trim() || url;
    if (CC.UI.mode === 'write' && CC.W && CC.W.x && CC.W.x.body) {
      const x = CC.W.x, s = getSelection(), inside = s.rangeCount && x.body.contains(s.anchorNode);
      if (inside && !s.isCollapsed) { x.ex('createLink', url); return 'document'; }
      if (!inside) { const r = document.createRange(); r.selectNodeContents(x.body); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
      x.insertHTML(`<a href="${CC.esc(url)}">${CC.esc(label)}</a>&nbsp;`);
      return 'document';
    }
    if (CC.UI.mode !== 'design') return 'none';
    const E = CC.E, one = E.selNodes();
    if (one.length === 1) { one[0].link = url; E.commit(); CC.toast('The selected thing now links to that page.'); return 'design'; }
    const p = E.activePage(), n = CC.make.text({ text: label.slice(0, 120), x: p.w * 0.1, y: p.h * 0.1, w: p.w * 0.8 });
    n.link = url; n.underline = true;
    E.add(n, p, true, true);
    return 'design';
  };
  return S;
})();

// ---------- pictures inside a written document: click one to size, crop, wrap or copy it ----------
CC.WImg = (() => {
  const { el } = CC;
  const I = {};
  let cur = null, frame = null, bar = null;
  const x = () => CC.W.x;
  const place = () => {
    if (!cur || !frame) return;
    if (!cur.isConnected) return I.drop();
    const r = cur.getBoundingClientRect();
    Object.assign(frame.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    frame.dataset.size = `${Math.round(cur.offsetWidth)} × ${Math.round(cur.offsetHeight)} px · ${(cur.offsetWidth / 96).toFixed(2)} × ${(cur.offsetHeight / 96).toFixed(2)} in`;
    const bh = bar.offsetHeight || 34, top = r.top - bh - 8 > 96 ? r.top - bh - 8 : Math.min(innerHeight - bh - 8, r.bottom + 8);
    Object.assign(bar.style, { left: Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, r.left)) + 'px', top: top + 'px' });
  };
  I.drop = () => { if (frame) frame.remove(); if (bar) bar.remove(); frame = bar = cur = null; };
  const done = () => { x().changed(); place(); };
  const wrap = (mode) => {
    Object.assign(cur.style, { float: '', display: '', margin: '' });
    if (mode === 'left') Object.assign(cur.style, { float: 'left', margin: '4px 16px 8px 0' });
    if (mode === 'right') Object.assign(cur.style, { float: 'right', margin: '4px 0 8px 16px' });
    if (mode === 'centre') Object.assign(cur.style, { display: 'block', margin: '8px auto' });
    done(); build();
  };
  const wrapOf = () => (cur.style.float === 'left' ? 'left' : cur.style.float === 'right' ? 'right' : cur.style.display === 'block' ? 'centre' : 'line');
  const widthPct = (p) => { const max = x().body.clientWidth; cur.style.width = Math.round(max * p) + 'px'; cur.style.height = 'auto'; cur.style.maxWidth = '100%'; done(); };
  const build = () => {
    if (!bar) return;
    bar.innerHTML = '';
    const b = (label, fn, title, on) => el('button', { class: on ? 'on' : '', title: title || label, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
    const w = wrapOf();
    bar.append(
      b('✂ Crop & edit…', async () => { const img = cur; const out = CC.Photo ? await CC.Photo.edit(img.src, 'crop') : null; if (out && img.isConnected) { const keepW = img.offsetWidth, old = await CC.Pic.load(img.src), nu = await CC.Pic.load(out); img.src = out; img.style.width = Math.max(16, Math.round(keepW * (nu.naturalWidth / old.naturalWidth))) + 'px'; img.style.height = 'auto'; x().changed(); I.pick(img); } }, 'Crop, rotate, straighten, adjust light and colour, retouch'),
      el('span', { class: 'sep' }),
      b('¼', () => widthPct(0.25), 'A quarter of the text width'), b('½', () => widthPct(0.5), 'Half the text width'), b('¾', () => widthPct(0.75), 'Three quarters of the text width'), b('Full', () => widthPct(1), 'The full text width'),
      b('1:1', () => { cur.style.width = cur.naturalWidth + 'px'; cur.style.height = 'auto'; done(); }, 'The picture’s own size'),
      el('span', { class: 'sep' }),
      b('In line', () => wrap('line'), 'Sits in the line of text', w === 'line'), b('◧ Left', () => wrap('left'), 'Text flows round it on the right', w === 'left'),
      b('▣ Centre', () => wrap('centre'), 'On its own line, in the middle', w === 'centre'), b('◨ Right', () => wrap('right'), 'Text flows round it on the left', w === 'right'),
      el('span', { class: 'sep' }),
      b('Copy', () => CC.Pic.copy(cur.src), 'Copy this picture'), b('Save…', () => CC.Pic.save(cur.src, cur.alt || 'picture'), 'Save this picture as a PNG file'),
      b('Caption', () => { const p = document.createElement('p'); p.style.cssText = 'text-align:center;font-style:italic;font-size:10pt'; p.textContent = 'Figure: describe the picture'; const host = cur.closest('p,div') && x().body.contains(cur.closest('p,div')) && cur.closest('p,div') !== x().body ? cur.closest('p,div') : cur; host.after(p); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); I.drop(); x().changed(); }, 'Adds a caption line under the picture'),
      b('Alt text', async () => { const img = cur; const t = await CC.UI.prompt('Describe the picture for people who cannot see it', img.alt || ''); if (t != null) { img.alt = t; x().changed(); } }, 'A description read out by screen readers'),
      b('🗑', () => { const img = cur; I.drop(); img.remove(); x().changed(); }, 'Delete the picture'));
    place();
  };
  I.pick = (img) => {
    I.drop();
    cur = img;
    frame = el('div', { class: 'wimg-frame' }, ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => el('i', { class: 'h ' + h, 'data-h': h })));
    bar = el('div', { class: 'wimg-bar' });
    document.body.append(frame, bar);
    frame.addEventListener('mousedown', (e) => {
      const h = e.target.dataset && e.target.dataset.h;
      if (!h) return;
      e.preventDefault(); e.stopPropagation();
      const r = cur.getBoundingClientRect(), k = r.width / (cur.offsetWidth || 1), w0 = cur.offsetWidth, h0 = cur.offsetHeight, sx = e.clientX, sy = e.clientY, ratio = w0 / (h0 || 1), max = x().body.clientWidth;
      const corner = h.length === 2;
      const mv = (m) => {
        const dx = (m.clientX - sx) / k * (h.includes('w') ? -1 : 1), dy = (m.clientY - sy) / k * (h.includes('n') ? -1 : 1);
        let w = w0, hh = h0;
        if (corner) { const free = m.shiftKey; w = w0 + dx; hh = free ? h0 + dy : w / ratio; if (!free && Math.abs(dy) > Math.abs(dx)) { hh = h0 + dy; w = hh * ratio; } } else if (h === 'e' || h === 'w') w = w0 + dx; else hh = h0 + dy;
        w = CC.clamp(Math.round(w), 16, max); hh = Math.max(16, Math.round(corner && !m.shiftKey ? w / ratio : hh));
        cur.style.width = w + 'px'; cur.style.height = (corner && !m.shiftKey) ? 'auto' : hh + 'px'; cur.style.maxWidth = '100%';
        place();
      };
      const up = () => { document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); done(); };
      document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
    });
    build();
  };
  I.init = () => {
    const X = x();
    if (!X || !X.body || X.body._wimg) return;
    X.body._wimg = true;
    X.body.addEventListener('click', (e) => { if (e.target.tagName === 'IMG') { e.preventDefault(); I.pick(e.target); } else I.drop(); });
    X.body.addEventListener('contextmenu', (e) => {
      if (e.target.tagName !== 'IMG') return;
      e.preventDefault(); const img = e.target; I.pick(img);
      CC.UI.popMenu(e, [['Copy this picture', () => CC.Pic.copy(img.src)], ['Save this picture…', () => CC.Pic.save(img.src, img.alt || 'picture')], ['Crop & edit…', () => bar && bar.querySelector('button').click()], null, ['Delete it', () => { I.drop(); img.remove(); X.changed(); }]]);
    });
    X.body.addEventListener('input', () => (cur ? place() : 0));
    X.body.addEventListener('keydown', (e) => { if (cur && (e.key === 'Backspace' || e.key === 'Delete')) { e.preventDefault(); const img = cur; I.drop(); img.remove(); X.changed(); } else if (cur && e.key === 'Escape') I.drop(); });
    const wrapEl = X.root.querySelector('.w-wrap') || X.root;
    wrapEl.addEventListener('scroll', () => (cur ? place() : 0), true);
    addEventListener('resize', () => (cur ? place() : 0));
    document.addEventListener('mousedown', (e) => { if (cur && !X.body.contains(e.target) && !(bar && bar.contains(e.target)) && !(frame && frame.contains(e.target)) && !e.target.closest('.modal-back,.pop,.photo')) I.drop(); }, true);
  };
  return I;
})();

// ---------- where these show up ----------
(() => {
  const start = () => {
    const top = document.querySelector('#grammarBtn');
    if (top && !document.querySelector('#snipBtn')) {
      const mk = (id, label, title, fn) => { const b = CC.el('button', { id, class: 'btn small', title, onclick: fn }, CC.el('b', { class: 'no-t' }, label[0]), ' ', CC.el('span', {}, label[1])); return b; };
      top.after(mk('snipBtn', ['✂', 'Snip'], 'Drag over any part of the window (a picture, a PDF page, a line of text, a chart) and copy it as a picture', () => CC.Snip.start()),
        mk('webBtn', ['🔎', 'Web'], 'Search the web without leaving the app', () => CC.WebSearch.open()));
    }
    if (CC.W && CC.W.extra) {
      CC.W.extra.insert.push((g, tb) => g(tb('✂ Snip', () => CC.Snip.start(), 'Drag over any part of the page and copy it as a picture'), tb('🔎 Search the web', () => CC.WebSearch.open(), 'Looks up the words you selected (or anything you type)')));
      CC.W.extra.review.push((g, tb) => g(tb('🔎 Look it up', () => CC.WebSearch.open(), 'Search the web for the words you selected')));
    }
    const hook = () => { if (CC.W && CC.W.x && CC.W.x.body) CC.WImg.init(); else setTimeout(hook, 300); };
    hook();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
})();
