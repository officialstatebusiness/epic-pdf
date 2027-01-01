'use strict';
// EPIC PDF — the screen around the canvas: top bar, side panels, inspector,
// tool bar, menus, dialogs, keyboard shortcuts, drag & drop, saving and autosave.

CC.UI = (() => {
  const U = { prefs: { check: true }, path: null, dirty: false };
  const E = CC.E, el = CC.el, $ = CC.$;

  // ---------- icons (original line drawings in a 24 box) ----------
  const IC = {
    select: 'M5 3 L5 19 L9.5 14.5 L12.5 21 L15 20 L12 13.5 L18 13.5 Z',
    hand: 'M8 12 L8 5 C8 3.6 10 3.6 10 5 L10 11 M10 10 L10 3.5 C10 2 12 2 12 3.5 L12 10 M12 10 L12 4.5 C12 3 14 3 14 4.5 L14 11 M14 11 L14 7 C14 5.6 16 5.6 16 7 L16 14 C16 18 14 21 10.5 21 C7.5 21 6 19 4.5 16 L3 13 C2.5 11.8 4 11 5 12 L8 15',
    text: 'M5 5 L19 5 M12 5 L12 20 M9 20 L15 20',
    rect: 'M4 5 L20 5 L20 19 L4 19 Z',
    ellipse: 'M12 4 C17 4 20 7.5 20 12 C20 16.5 17 20 12 20 C7 20 4 16.5 4 12 C4 7.5 7 4 12 4 Z',
    line: 'M4 20 L20 4',
    arrow: 'M4 20 L19 5 M11 5 L19 5 L19 13',
    pen: 'M12 3 L18 13 L12 21 L6 13 Z M12 3 L12 12 M12 12 C13 12 13.5 13 12 14 C10.5 13 11 12 12 12',
    draw: 'M3 21 C5 15 8 14 9 16 C10 18 12 18 13 14 C14 10 16 8 21 3',
    brush: 'M14 4 L20 10 L11 19 L5 13 Z M5 13 C3 15 2 18 3 21 C6 22 9 21 11 19',
    eraser: 'M8 20 L3 15 L13 5 L21 13 L14 20 Z M8 10 L16 18 M8 20 L20 20',
    bucket: 'M5 11 L12 4 L20 12 L13 19 Z M5 11 L13 11 M20 12 C21 14 22 16 21 18 C20 19 19 18 19 16',
    picker: 'M15 3 L21 9 L18 12 L12 6 Z M14 8 L5 17 L4 20 L7 19 L16 10',
    highlight: 'M4 20 L20 20 M7 16 L9 10 L17 4 L20 7 L14 15 L8 17 Z',
    cover: 'M4 6 L20 6 L20 18 L4 18 Z M7 10 L17 10 M7 14 L13 14',
    note: 'M5 4 L19 4 L19 15 L14 20 L5 20 Z M14 20 L14 15 L19 15',
    undo: 'M9 7 L4 12 L9 17 M4 12 L14 12 C18 12 20 14 20 17 C20 18 20 19 19 20',
    redo: 'M15 7 L20 12 L15 17 M20 12 L10 12 C6 12 4 14 4 17 C4 18 4 19 5 20',
    eye: 'M2 12 C5 6 9 5 12 5 C15 5 19 6 22 12 C19 18 15 19 12 19 C9 19 5 18 2 12 Z M12 9 C14 9 15 10.5 15 12 C15 13.5 14 15 12 15 C10 15 9 13.5 9 12 C9 10.5 10 9 12 9 Z',
    eyeoff: 'M2 12 C5 6 9 5 12 5 C15 5 19 6 22 12 C19 18 15 19 12 19 C9 19 5 18 2 12 Z M4 4 L20 20',
    lock: 'M6 11 L18 11 L18 21 L6 21 Z M8.5 11 L8.5 7.5 C8.5 3 15.5 3 15.5 7.5 L15.5 11',
    unlock: 'M6 11 L18 11 L18 21 L6 21 Z M8.5 11 L8.5 7.5 C8.5 3 15.5 3 15.5 6',
    trash: 'M4 6 L20 6 M9 6 L9 3.5 L15 3.5 L15 6 M6 6 L7 21 L17 21 L18 6 M10 10 L10 17 M14 10 L14 17',
    copy: 'M8 8 L20 8 L20 20 L8 20 Z M4 16 L4 4 L16 4',
    up: 'M12 19 L12 5 M6 11 L12 5 L18 11',
    down: 'M12 5 L12 19 M6 13 L12 19 L18 13',
    plus: 'M12 4 L12 20 M4 12 L20 12',
    play: 'M7 4 L19 12 L7 20 Z',
    templates: 'M3 3 L11 3 L11 11 L3 11 Z M13 3 L21 3 L21 11 L13 11 Z M3 13 L11 13 L11 21 L3 21 Z M13 13 L21 13 L21 21 L13 21 Z',
    elements: 'M7 3 L12 11 L2 11 Z M17 3 C19.5 3 21 5 21 7 C21 9 19.5 11 17 11 C14.5 11 13 9 13 7 C13 5 14.5 3 17 3 Z M3 14 L11 14 L11 21 L3 21 Z M17 13 L21 17 L17 21 L13 17 Z',
    uploads: 'M12 16 L12 4 M7 9 L12 4 L17 9 M4 15 L4 20 L20 20 L20 15',
    pdf: 'M6 2 L15 2 L20 7 L20 22 L6 22 Z M15 2 L15 7 L20 7 M9 13 L17 13 M9 17 L14 17',
    pages: 'M7 3 L19 3 L19 17 L7 17 Z M4 7 L4 21 L16 21',
    layers: 'M12 3 L22 8 L12 13 L2 8 Z M2 12 L12 17 L22 12 M2 16 L12 21 L22 16',
    styles: 'M12 3 C17 3 21 6.5 21 11 C21 14 19 15 17 15 L15 15 C13.5 15 13 16.5 14 18 C15 19.5 14 21 12 21 C7 21 3 17 3 12 C3 7 7 3 12 3 Z M8 9 L8.1 9 M12 7 L12.1 7 M16 9 L16.1 9',
    check: 'M4 12 L9 17 L20 6',
    flipx: 'M12 3 L12 21 M9 7 L3 12 L9 17 Z M15 7 L21 12 L15 17 Z',
    flipy: 'M3 12 L21 12 M7 9 L12 3 L17 9 Z M7 15 L12 21 L17 15 Z',
    group: 'M3 3 L10 3 L10 10 L3 10 Z M14 14 L21 14 L21 21 L14 21 Z M12 6 L18 6 L18 12',
    alignL: 'M4 3 L4 21 M8 7 L18 7 L18 10 L8 10 Z M8 14 L14 14 L14 17 L8 17 Z',
    alignC: 'M12 3 L12 21 M6 7 L18 7 L18 10 L6 10 Z M8 14 L16 14 L16 17 L8 17 Z',
    alignR: 'M20 3 L20 21 M6 7 L16 7 L16 10 L6 10 Z M10 14 L16 14 L16 17 L10 17 Z',
    alignT: 'M3 4 L21 4 M7 8 L10 8 L10 18 L7 18 Z M14 8 L17 8 L17 14 L14 14 Z',
    alignM: 'M3 12 L21 12 M7 6 L10 6 L10 18 L7 18 Z M14 8 L17 8 L17 16 L14 16 Z',
    alignB: 'M3 20 L21 20 M7 6 L10 6 L10 16 L7 16 Z M14 10 L17 10 L17 16 L14 16 Z',
    write: 'M5 3 L15 3 L19 7 L19 21 L5 21 Z M8 9 L16 9 M8 13 L16 13 M8 17 L13 17',
    design: 'M4 4 L20 4 L20 20 L4 20 Z M4 14 L9 9 L14 14 L16 12 L20 16',
    search: 'M10.5 4 C14 4 17 7 17 10.5 C17 14 14 17 10.5 17 C7 17 4 14 4 10.5 C4 7 7 4 10.5 4 Z M15.5 15.5 L21 21',
    tools: 'M14 6 C14 3.8 16.5 2.5 18.5 3.5 L16 6 L18 8 L20.5 5.5 C21.5 7.5 20.2 10 18 10 C17.4 10 16.9 9.9 16.4 9.6 L8 18 C7 19 5 19 4.5 18.5 C4 18 4 16 5 15 L13.4 6.6 C13.1 6.1 14 6.6 14 6 Z',
    history: 'M4 12 C4 7.5 7.5 4 12 4 C16.5 4 20 7.5 20 12 C20 16.5 16.5 20 12 20 C9 20 6.5 18.5 5 16 M4 20 L4 16 L8 16 M12 8 L12 12 L15 14',
    motion: 'M3 12 C6 6 9 6 12 12 C15 18 18 18 21 12 M3 5 L6 5 M2 9 L5 9 M18 19 L21 19',
    video: 'M3 6 L15 6 L15 18 L3 18 Z M15 10 L21 7 L21 17 L15 14',
    sound: 'M4 9 L8 9 L13 5 L13 19 L8 15 L4 15 Z M16 9 C17.5 10.5 17.5 13.5 16 15 M18.5 6.5 C21.5 9.5 21.5 14.5 18.5 17.5',
  };
  const icon = (name, size = 18) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('class', 'ic');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', IC[name] || ''); s.appendChild(p);
    return s;
  };
  U.icon = icon;
  const shapeSvg = (cmds, w = 40, h = 40, fill = 'currentColor', stroke = null, sw = 0) => {
    const d = CC.cmdsToD(cmds);
    return el('span', { class: 'shape-ico', html: `<svg viewBox="-3 -3 ${w + 6} ${h + 6}" width="44" height="44"><path d="${d}" fill="${fill || 'none'}" ${stroke ? `stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"` : ''} fill-rule="evenodd"/></svg>` });
  };

  // ---------- small controls ----------
  const btn = (label, onclick, cls = '', title = '') => el('button', { class: 'btn ' + cls, onclick, title: title || (typeof label === 'string' ? label : '') }, label);
  const ibtn = (ic, onclick, title, active) => el('button', { class: 'ibtn' + (active ? ' on' : ''), onclick, title }, icon(ic));
  const row = (label, ...c) => el('div', { class: 'row' }, label ? el('label', {}, label) : null, el('div', { class: 'ctl' }, ...c));
  const section = (title, ...c) => el('section', { class: 'sec' }, title ? el('h4', {}, title) : null, ...c);
  const num = (v, onInput, o = {}) => {
    const i = el('input', { type: 'number', value: CC.round(v ?? 0, 2), step: o.step || 1, min: o.min, max: o.max, class: 'num' });
    i.addEventListener('input', () => { const x = parseFloat(i.value); if (isFinite(x)) onInput(x, true); });
    i.addEventListener('change', () => { const x = parseFloat(i.value); if (isFinite(x)) onInput(x, false); });
    return o.suffix ? el('span', { class: 'numwrap' }, i, el('small', {}, o.suffix)) : i;
  };
  const slider = (v, min, max, step, onInput, fmt = (x) => x) => {
    const out = el('small', { class: 'sv' }, fmt(v));
    const i = el('input', { type: 'range', min, max, step, value: v });
    i.addEventListener('input', () => { out.textContent = fmt(+i.value); onInput(+i.value, true); });
    i.addEventListener('change', () => onInput(+i.value, false));
    return el('span', { class: 'slider' }, i, out);
  };
  const seg = (opts, cur, onPick) => el('div', { class: 'seg' }, opts.map(([v, label, title]) => el('button', { class: v === cur ? 'on' : '', title: title || '', onclick: () => onPick(v) }, typeof label === 'string' && IC[label] ? icon(label, 16) : label)));
  const sel = (opts, cur, onPick) => {
    const s = el('select', { onchange: () => onPick(s.value) }, opts.map(([v, l]) => el('option', { value: v, selected: String(v) === String(cur) }, l)));
    return s;
  };
  const check = (label, on, onChange) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!on, onchange: (e) => onChange(e.target.checked) }), label);

  // colour button with a pop-over: picker, design palette, colours already used, "none"
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  U.closePop = closePop;
  let shutMenu = null, shutAt = 0;   // the menu a press has just closed (pressing its own button again must not reopen it)
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.colorbtn'))) { shutMenu = pop.dataset.menu || null; shutAt = performance.now(); closePop(); } }, true);
  // the last colours you picked or painted with, newest first; shown in every colour pop-up and in the Paint panel
  U.noteColor = (c) => {
    if (typeof c !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(c)) return;
    c = c.toLowerCase();
    const list = (U.prefs.recentColors || []).filter((x) => x !== c);
    if ((U.prefs.recentColors || [])[0] === c) return;
    list.unshift(c); U.prefs.recentColors = list.slice(0, 12);
    CC.store.set('prefs', U.prefs);
  };
  const colorBtn = (value, onPick, allowNone = false) => {
    const sw = el('span', { class: 'sw' });
    const paint = (v) => { sw.style.background = !v ? 'repeating-linear-gradient(45deg,#fff 0 4px,#f33 4px 5px)' : typeof v === 'string' ? v : `linear-gradient(90deg, ${v.stops.map((s) => s[1]).join(',')})`; };
    paint(value);
    const b = el('button', { class: 'colorbtn', title: 'Colour' }, sw);
    b.onclick = () => {
      closePop();
      const r = b.getBoundingClientRect();
      const inp = el('input', { type: 'color', value: typeof value === 'string' && value ? CC.toHex6(value) : '#ff6a3d' });
      inp.addEventListener('input', () => { value = inp.value; paint(value); onPick(value, true); });
      inp.addEventListener('change', () => { U.noteColor(value); onPick(value, false); });
      const pick = (c) => { value = c; paint(c); U.noteColor(c); onPick(c, false); closePop(); };
      const recent = (U.prefs.recentColors || []).slice(0, 12);
      const used = U.docColors().slice(0, 16);
      pop = el('div', { class: 'pop color-pop', style: { left: Math.min(r.left, innerWidth - 250) + 'px', top: r.bottom + 6 + 'px' } },
        el('div', { class: 'pop-row' }, inp, el('input', { class: 'hex', value: typeof value === 'string' ? value : '', placeholder: '#hex', onchange: (e) => pick(e.target.value) }), allowNone ? btn('None', () => pick(null), 'small') : null),
        recent.length ? el('h5', {}, 'Recent') : null,
        recent.length ? el('div', { class: 'swatches' }, recent.map((c) => el('button', { class: 'swatch', style: { background: c }, title: c, onclick: () => pick(c) }))) : null,
        el('h5', {}, 'Design palette'),
        el('div', { class: 'swatches' }, E.doc.palette.map((c) => el('button', { class: 'swatch', style: { background: c }, title: c, onclick: () => pick(c) }))),
        used.length ? el('h5', {}, 'Colours in this design') : null,
        el('div', { class: 'swatches' }, used.map((c) => el('button', { class: 'swatch', style: { background: c }, title: c, onclick: () => pick(c) }))),
        el('h5', {}, 'Basics'),
        el('div', { class: 'swatches' }, ['#000000', '#ffffff', '#6b7280', '#ef4444', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#a16207'].map((c) => el('button', { class: 'swatch', style: { background: c }, onclick: () => pick(c) }))));
      document.body.appendChild(pop);
    };
    return b;
  };
  // fill editor: solid / linear / radial
  const fillEditor = (fill, onPick, allowNone = true) => {
    const kind = !fill ? 'none' : typeof fill === 'string' ? 'solid' : fill.kind;
    const wrap = el('div', { class: 'fill-ed' });
    const set = (f, live) => onPick(f, live);
    wrap.appendChild(seg([['solid', 'Solid'], ['linear', 'Gradient'], ['radial', 'Glow']].concat(allowNone ? [['none', 'None']] : []), kind, (k) => {
      if (k === 'none') return set(null);
      const base = typeof fill === 'string' ? fill : fill ? fill.stops[0][1] : '#ff6a3d';
      if (k === 'solid') return set(base);
      set({ kind: k, angle: fill && fill.angle != null ? fill.angle : 90, stops: fill && fill.stops ? fill.stops : [[0, base], [1, '#ffb627']] });
    }));
    if (kind === 'solid') wrap.appendChild(colorBtn(fill, (c, live) => set(c, live)));
    if (kind === 'linear' || kind === 'radial') {
      const f = CC.clone(fill);
      wrap.appendChild(el('div', { class: 'grad-row' },
        colorBtn(f.stops[0][1], (c, live) => { f.stops[0][1] = c; set(CC.clone(f), live); }),
        el('span', { class: 'grad-prev', style: { background: `linear-gradient(90deg, ${f.stops[0][1]}, ${f.stops[f.stops.length - 1][1]})` } }),
        colorBtn(f.stops[f.stops.length - 1][1], (c, live) => { f.stops[f.stops.length - 1][1] = c; set(CC.clone(f), live); })));
      if (kind === 'linear') wrap.appendChild(row('Angle', slider(f.angle || 0, 0, 360, 1, (v, live) => { f.angle = v; set(CC.clone(f), live); }, (v) => v + '°')));
    }
    return wrap;
  };

  U.docColors = () => {
    const c = new Map();
    const add = (v) => { if (typeof v === 'string' && v[0] === '#') c.set(v.toLowerCase(), (c.get(v.toLowerCase()) || 0) + 1); };
    for (const p of E.doc.pages) { add(p.bg); for (const n of p.items) { add(n.fill); add(n.color); add(n.stroke); add(n.bg); } }
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  };

  // ---------- applying settings to the selection ----------
  const selNodes = () => E.selNodes();
  const setProp = (key, val, live) => {
    for (const n of selNodes()) {
      if (n.locked) continue;
      if (key.includes('.')) {
        const [a, b] = key.split('.');
        n[a] = Object.assign({}, n[a] || {}, { [b]: val });
      } else if (key in n || ['shadow', 'bg', 'stroke', 'fill', 'mask', 'filter'].includes(key)) n[key] = val;
      if (n.kind === 'text') CC.R.fitText(n);
      if (key === 'font') E.lastFont = val;
    }
    if (live) E.touch(); else { E.commit(); if (!live) renderInspector(); }
  };
  const P = (key, live) => (v, l) => setProp(key, v, live || l);

  // ---------- fonts ----------
  const fontOk = (() => {
    const c = document.createElement('canvas').getContext('2d'), memo = {};
    const w = (f) => { c.font = `40px ${f}`; return c.measureText('mmmmmmmmmmlli WQ@#1').width; };
    const mono = w('monospace'), serif = w('serif');
    return (f) => (f in memo ? memo[f] : (memo[f] = w(`"${f}", monospace`) !== mono || w(`"${f}", serif`) !== serif));
  })();
  U.hostFonts = [];
  U.fontList = () => {
    const custom = Object.keys(E.doc.fonts || {}).concat(U.savedFonts || []);
    const base = CC.FONT_LIST.filter((f) => fontOk(f));
    return [...new Set([...custom, ...base, ...U.hostFonts])];
  };
  const fontPicker = (cur, onPick) => {
    const b = el('button', { class: 'fontbtn', style: { fontFamily: CC.R.fontFamily(cur) } }, cur);
    b.onclick = () => {
      closePop();
      const r = b.getBoundingClientRect();
      const list = el('div', { class: 'font-list' });
      const q = el('input', { class: 'search', placeholder: 'Search fonts…' });
      const fill = () => {
        list.innerHTML = '';
        const s = q.value.toLowerCase();
        U.fontList().filter((f) => f.toLowerCase().includes(s)).slice(0, 400).forEach((f) => list.appendChild(el('button', { class: f === cur ? 'on' : '', style: { fontFamily: CC.R.fontFamily(f) }, onclick: () => { onPick(f); closePop(); } }, f)));
      };
      q.oninput = fill;
      pop = el('div', { class: 'pop font-pop', style: { left: Math.min(r.left, innerWidth - 290) + 'px', top: Math.min(r.bottom + 6, innerHeight - 420) + 'px' } }, q, list, btn('Upload a font…', async () => { closePop(); const f = await CC.pickFiles('.ttf,.otf,.woff,.woff2', true); if (f.length) await CC.I.fontFiles(f); }, 'small wide'));
      document.body.appendChild(pop);
      fill(); q.focus();
    };
    return b;
  };

  U.h = { btn, ibtn, row, section, num, slider, seg, sel, check, colorBtn, fillEditor, icon, get modal() { return modal; }, get prompt() { return U.prompt; } };
  // What a file is: name, folder, size, dates; for the document in front also its words and pages.
  const sizeOf = (n) => (n > 1048576 ? `${Math.round(n / 104857.6) / 10} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const front = () => {
    if (U.mode === 'write' && CC.W) {
      const s = CC.W.state(), n = CC.W.x.stats();
      return { name: s.title, path: s.path, dirty: s.dirty, more: [['Word count', n.words], ['Characters', n.chars], ['Pages', n.pages]] };
    }
    if (U.mode === 'sheet' && CC.Sheet && CC.Sheet._ && CC.Sheet._.book) { const b = CC.Sheet._.book; return { name: b.name, path: b.path, more: [] }; }
    return { name: CC.E.doc.title, path: U.path, dirty: U.dirty, more: [['Pages', CC.E.doc.pages.length]] };
  };
  U.details = async (file) => {
    const open = front(), it = file ? (open.path && open.path === file.path ? { ...open, name: file.name } : { ...file, more: [] }) : open;
    let info = null;
    if (it.path && CC.Host.kind) { try { info = await CC.Host.call('fileInfo', { path: it.path }); } catch (e) { info = null; } }
    const day = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');
    const lines = [['Name', it.path ? CC.Save.fileName(it.path) : it.name], ['Location', it.path || null]];
    if (info && info.exists) lines.push(['Size', sizeOf(info.size)], ['Created', day(info.created)], ['Changed', day(info.changed)]);
    for (const [k, v] of it.more) lines.push([k, Number(v).toLocaleString()]);
    const table = el('dl', { class: 'file-facts' }, lines.filter((l) => l[1] || l[0] === 'Location').flatMap(([k, v]) => [el('dt', {}, k), v ? el('dd', { class: 'no-t' }, String(v)) : el('dd', {}, 'Not saved yet')]));
    const note = info && !info.exists ? 'This file is no longer there.' : it.path && it.dirty ? 'The newest changes are not saved yet.' : '';
    U.modal('Document details', el('div', {}, table, note ? el('p', { class: 'hint' }, note) : null), [
      ...(info && info.exists ? [['Show in folder', () => { CC.Host.call('reveal', { path: it.path }).catch(() => {}); }]] : []), ['Close', true, 'accent']]);
  };
  U.popMenu = (anchor, items) => {
    closePop();
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.clientX, bottom: anchor.clientY, top: anchor.clientY };
    pop = el('div', { class: 'pop menu' }, items.map((it) => (it ? el('button', { onclick: () => { closePop(); it[1](); } }, el('span', {}, it[0]), it[2] ? el('kbd', {}, it[2]) : null) : el('hr'))));
    (document.fullscreenElement || document.body).appendChild(pop);
    const h = pop.offsetHeight, w = pop.offsetWidth;
    const top = r.bottom + 4 + h > innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4;
    Object.assign(pop.style, { left: Math.min(innerWidth - w - 6, r.left) + 'px', top: top + 'px' });
  };

  // ---------- the inspector (right side) ----------
  let inspHold = false;
  const renderInspector = () => {
    const box = $('#inspector');
    if (box.contains(document.activeElement) && document.activeElement.tagName !== 'BUTTON') { inspHold = true; return; }
    inspHold = false;
    box.innerHTML = '';
    const nodes = selNodes();
    if (!nodes.length) return box.appendChild(pageInspector());
    const n = nodes[0], kinds = new Set(nodes.map((x) => x.kind));
    const one = kinds.size === 1 ? n.kind : null;
    const title = nodes.length > 1 ? `${nodes.length} selected` : { text: 'Text', shape: 'Shape', line: 'Line', image: n.paint ? 'Paint layer' : 'Picture', path: 'Drawing', chart: 'Chart', field: 'Form field', qr: 'QR code', video: E.doc.assets[n.asset] && E.doc.assets[n.asset].kind === 'audio' ? 'Sound' : 'Video' }[n.kind];
    box.appendChild(el('div', { class: 'insp-head' }, el('h3', {}, title),
      ibtn('copy', () => E.duplicate(), 'Duplicate (⌘D)'), ibtn(n.locked ? 'lock' : 'unlock', () => { nodes.forEach((x) => (x.locked = !n.locked)); E.commit(); renderInspector(); }, n.locked ? 'Unlock' : 'Lock'), ibtn('trash', () => E.deleteSel(), 'Delete')));
    if (n.locked) { box.appendChild(section(null, el('p', { class: 'hint' }, 'This is locked. Unlock it to make changes.'))); return; }

    if (one === 'text') box.appendChild(textSection(n));
    if (one === 'shape' || one === 'path') box.appendChild(shapeSection(n));
    if (one === 'line') box.appendChild(lineSection(n));
    if (one === 'image') box.appendChild(n.paint ? paintLayerSection(n) : imageSection(n));
    if (one === 'chart') box.appendChild(chartSection(n));
    if (one === 'video') box.appendChild(videoSection(n));
    if (one === 'field') box.appendChild(CC.Markup.fieldInspector(n));
    if (one === 'qr') box.appendChild(section('QR code', el('p', { class: 'hint' }, n.text.slice(0, 80)), btn('Edit QR code…', () => CC.QR.dialog(n), 'small accent'), row('Colour', colorBtn(n.fg, P('fg')))));
    if (one === 'text' && nodes.length === 1) box.appendChild(CC.TextArt.inspector(n));
    [CC.Markup.linkInspector(nodes), CC.Tools.altInspector(nodes)].forEach((x) => x && box.appendChild(x));
    box.appendChild(animSummary(nodes));

    // arrange
    box.appendChild(section('Arrange',
      el('div', { class: 'btnrow' }, ibtn('alignL', () => E.align('left'), 'Align left'), ibtn('alignC', () => E.align('center'), 'Align centre'), ibtn('alignR', () => E.align('right'), 'Align right'),
        ibtn('alignT', () => E.align('top'), 'Align top'), ibtn('alignM', () => E.align('middle'), 'Align middle'), ibtn('alignB', () => E.align('bottom'), 'Align bottom')),
      el('div', { class: 'btnrow' }, btn('Forward', () => E.order('forward'), 'small'), btn('Backward', () => E.order('backward'), 'small'), btn('To front', () => E.order('front'), 'small'), btn('To back', () => E.order('back'), 'small')),
      el('div', { class: 'btnrow' }, ibtn('flipx', () => { nodes.forEach((x) => (x.flipX = !x.flipX)); E.commit(); }, 'Flip left–right'), ibtn('flipy', () => { nodes.forEach((x) => (x.flipY = !x.flipY)); E.commit(); }, 'Flip upside down'),
        nodes.length > 1 ? btn(nodes.every((x) => x.group && x.group === n.group) ? 'Ungroup' : 'Group', () => (nodes.every((x) => x.group && x.group === n.group) ? E.ungroup() : E.group()), 'small') : n.group ? btn('Ungroup', () => E.ungroup(), 'small') : null,
        nodes.length > 2 ? btn('Space across', () => E.distribute('h'), 'small') : null, nodes.length > 2 ? btn('Space down', () => E.distribute('v'), 'small') : null)));
    box.appendChild(CC.Tools.arrangeInspector(nodes));
    if (nodes.length === 1) {
      box.appendChild(section('Position & size',
        el('div', { class: 'grid2' }, row('X', num(n.x, P('x'))), row('Y', num(n.y, P('y'))), row('W', num(n.w, (v, l) => { if (n.kind === 'text') n.wrap = true; setProp('w', Math.max(1, v), l); })), n.kind === 'text' ? null : row('H', num(n.h, (v, l) => setProp('h', Math.max(1, v), l)))),
        row('Rotate', slider(n.rot || 0, -180, 180, 1, P('rot'), (v) => v + '°')),
        row('Name', el('input', { value: n.name || '', placeholder: 'Layer name', onchange: (e) => setProp('name', e.target.value) }))));
    }
    // effects
    const sh = n.shadow;
    box.appendChild(section('Effects',
      row('Opacity', slider(Math.round((n.opacity ?? 1) * 100), 0, 100, 1, (v, l) => setProp('opacity', v / 100, l), (v) => v + '%')),
      row('Blend', sel([['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['color-dodge', 'Dodge'], ['color-burn', 'Burn'], ['soft-light', 'Soft light'], ['hard-light', 'Hard light'], ['difference', 'Difference'], ['exclusion', 'Exclusion'], ['hue', 'Hue'], ['saturation', 'Saturation'], ['color', 'Colour'], ['luminosity', 'Luminosity']], n.blend || 'source-over', P('blend'))),
      check('Shadow', !!sh, (on) => setProp('shadow', on ? { x: 0, y: 10, blur: 24, color: 'rgba(20,10,50,0.35)' } : null)),
      sh ? el('div', { class: 'sub' },
        row('Colour', colorBtn(sh.color, (c, l) => setProp('shadow.color', CC.withAlpha(c, CC.alphaOf(sh.color) || 0.35), l))),
        row('Blur', slider(sh.blur, 0, 120, 1, P('shadow.blur'))),
        row('Across', slider(sh.x, -80, 80, 1, P('shadow.x'))),
        row('Down', slider(sh.y, -80, 80, 1, P('shadow.y'))),
        row('Strength', slider(Math.round(CC.alphaOf(sh.color) * 100), 0, 100, 1, (v, l) => setProp('shadow.color', CC.withAlpha(sh.color, v / 100), l), (v) => v + '%'))) : null));
  };
  U.renderInspector = renderInspector;

  const textSection = (n) => {
    const issues = CC.Check.issues(n);
    return el('div', {},
      section('Text',
        row('Font', fontPicker(n.font, P('font'))),
        // each on its own line: side by side, "Weight" and the chosen weight were both cut short in the panel
        row('Size', num(n.size, (v, l) => setProp('size', Math.max(1, v), l), { min: 1 })),
        row('Weight', sel([[100, 'Thin'], [200, 'Extra light'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']], n.weight, (v) => setProp('weight', +v))),
        row('Fine weight', slider(n.weight, 100, 900, 10, P('weight'))),
        el('div', { class: 'btnrow' },
          el('button', { class: 'tbtn' + (n.weight >= 600 ? ' on' : ''), onclick: () => setProp('weight', n.weight >= 600 ? 400 : 700) }, el('b', {}, 'B')),
          el('button', { class: 'tbtn' + (n.italic ? ' on' : ''), onclick: () => setProp('italic', !n.italic) }, el('i', {}, 'I')),
          el('button', { class: 'tbtn' + (n.underline ? ' on' : ''), onclick: () => setProp('underline', !n.underline) }, el('u', {}, 'U')),
          el('button', { class: 'tbtn' + (n.strike ? ' on' : ''), onclick: () => setProp('strike', !n.strike) }, el('s', {}, 'S')),
          el('button', { class: 'tbtn' + (n.upper ? ' on' : ''), onclick: () => setProp('upper', !n.upper), title: 'All capitals' }, 'aA'),
          seg([['left', 'alignL'], ['center', 'alignC'], ['right', 'alignR']], n.align, P('align'))),
        row('Colour', fillEditor(n.color, (v, l) => setProp('color', v || '#17181d', l), false)),
        row('Spacing', slider(n.ls || 0, -10, 80, 1, P('ls'))),
        row('Line height', slider(n.lh, 0.7, 3, 0.05, P('lh'))),
        row('List', seg([['none', 'None'], ['bullet', '• List'], ['number', '1. List']], n.list || 'none', P('list'))),
        check('Grow sideways (no wrapping)', !n.wrap, (v) => setProp('wrap', !v))),
      section('Paragraphs',
        row('Columns', seg([[1, '1'], [2, '2'], [3, '3']], n.cols || 1, (v) => { if (v > 1) n.wrap = true; setProp('cols', +v); })),
        (n.cols || 1) > 1 ? row('Gap', slider(n.colGap ?? 24, 0, 120, 1, P('colGap'))) : null,
        row('First line', slider(n.indent || 0, 0, 200, 1, P('indent'))),
        row('After ¶', slider(n.ps || 0, 0, 120, 1, P('ps'))),
        btn('Drop cap', () => dropCap(n), 'small')),
      section('Text effects',
        row('Highlight', colorBtn(n.bg, (c, l) => { if (c && !n.bgPad) n.bgPad = Math.round(n.size * 0.3); setProp('bg', c, l); }, true)),
        n.bg ? row('Padding', slider(n.bgPad || 0, 0, 120, 1, P('bgPad'))) : null,
        n.bg ? row('Roundness', slider(n.bgRadius || 0, 0, 100, 1, P('bgRadius'))) : null,
        row('Outline', colorBtn(n.stroke, (c, l) => { if (c && !n.strokeW) n.strokeW = Math.max(1, Math.round(n.size / 20)); setProp('stroke', c, l); }, true)),
        n.stroke ? row('Thickness', slider(n.strokeW || 0, 0, 30, 0.5, P('strokeW'))) : null),
      section(`Writing check${issues.length ? ` (${issues.length})` : ''}`,
        issues.length ? issues.slice(0, 12).map((i) => issueCard(n, i)) : el('p', { class: 'hint ok' }, U.prefs.check ? 'No problems found.' : 'Writing checks are turned off (View menu).'),
        el('p', { class: 'hint' }, 'Double-click text on the page to edit it.')));
  };
  // big first letter: its own text box, with the paragraph indented beside it
  const dropCap = (n) => {
    const t = n.text.replace(/^\s+/, '');
    if (t.length < 2) return;
    const p = E.activePage(), lines = 3, big = n.size * n.lh * lines * 0.95;
    const cap = CC.make.text({ text: t[0], font: n.font, size: big, weight: 700, color: n.color, wrap: false, lh: 0.9, x: n.x, y: n.y - big * 0.06, group: n.group || CC.uid('g'), name: 'Drop cap' });
    CC.R.fitText(cap);
    n.group = cap.group; n.text = t.slice(1); n.indent = 0;
    const capW = cap.w + n.size * 0.3;
    // the first lines sit beside the letter: emulate with a left pad on a separate box for those lines
    const L = CC.R.layout(Object.assign({}, n, { w: n.w - capW }));
    const firstEnd = L.lines[Math.min(lines, L.lines.length) - 1];
    const cut = firstEnd ? firstEnd.start + firstEnd.s.length : n.text.length;
    const side = CC.make.text(Object.assign(CC.clone(n), { id: CC.uid('t'), text: n.text.slice(0, cut).trimEnd(), x: n.x + capW, w: n.w - capW, name: 'Beside drop cap' }));
    n.text = n.text.slice(cut).replace(/^\s+/, '');
    CC.R.fitText(side);
    n.y = side.y + side.h;
    p.items.splice(p.items.indexOf(n), 0, cap, side);
    if (!n.text) p.items.splice(p.items.indexOf(n), 1);
    else CC.R.fitText(n);
    E.select([cap.id, side.id].concat(n.text ? [n.id] : [])); E.commit();
  };
  const issueCard = (n, i) => el('div', { class: 'issue ' + i.kind },
    el('div', { class: 'issue-msg' }, el('b', {}, `"${n.text.slice(i.start, i.end)}"`), ' ', i.msg),
    el('div', { class: 'btnrow' }, i.fix.map((f) => btn(f === '' ? 'Remove' : f === ' ' ? 'One space' : f, () => CC.Check.fix(n, i, f), 'small accent')), btn('Ignore', () => CC.Check.ignore(n, i), 'small')));

  const shapeSection = (n) => {
    const isPath = n.kind === 'path';
    return section(isPath ? 'Drawing' : 'Shape',
      !isPath && !n.shape.startsWith('icon:') ? row('Shape', sel(Object.entries(CC.SHAPES).map(([k, s]) => [k, s.label]), n.shape, P('shape'))) : null,
      !isPath || n.closed ? row('Fill', fillEditor(n.fill, P('fill'))) : null,
      row('Border', colorBtn(n.stroke, (c, l) => { if (c && !n.strokeW) n.strokeW = 4; setProp('stroke', c, l); }, true)),
      n.stroke ? row('Thickness', slider(n.strokeW || 0, 0, 60, 0.5, P('strokeW'))) : null,
      n.stroke ? check('Dashed', n.dash, P('dash')) : null,
      !isPath && (n.shape === 'rect' || n.shape === 'rounded') ? row('Corners', slider(n.radius ?? (n.shape === 'rounded' ? Math.round(Math.min(n.w, n.h) * 0.18) : 0), 0, Math.round(Math.min(n.w, n.h) / 2), 1, P('radius'))) : null,
      isPath ? check('Smooth curves', n.smooth, P('smooth')) : null,
      isPath ? check('Closed shape', n.closed, (v) => { if (v && !n.fill) n.fill = '#ffc75f'; setProp('closed', v); }) : null,
      isPath ? btn('Edit points', () => { E.pathEdit = n.id; E.req(); CC.toast('Drag points. Double-click a line to add one; Alt-click to remove. Esc when done.'); }, 'small') : null,
      !isPath ? btn('Use as picture frame', () => {
        const img = CC.make.image(Object.assign({}, n, { kind: 'image', id: CC.uid('i'), mask: n.shape, asset: null, fill: undefined }));
        const p = E.activePage(); p.items[p.items.indexOf(n)] = img; E.select(img.id); E.commit(); CC.toast('Drop a picture on it to fill the frame.');
      }, 'small') : null);
  };
  const lineSection = (n) => section('Line',
    row('Colour', colorBtn(n.stroke, P('stroke'))),
    row('Thickness', slider(n.strokeW, 1, 60, 0.5, P('strokeW'))),
    row('Style', seg([[false, 'Solid'], [true, 'Dotted']], !!n.dash, P('dash'))),
    row('Start', sel([['none', 'Plain'], ['arrow', 'Arrow'], ['dot', 'Dot']], n.start, P('start'))),
    row('End', sel([['none', 'Plain'], ['arrow', 'Arrow'], ['dot', 'Dot']], n.end, P('end'))),
    check('Round ends', n.round, P('round')));
  const imageSection = (n) => {
    const f = n.filter || {};
    const fs = (k, label, min, max) => row(label, slider(f[k] || 0, min, max, 1, (v, l) => setProp('filter.' + k, v, l)));
    return el('div', {},
      section('Picture',
        n.asset ? el('div', { class: 'btnrow' }, btn('✂ Crop & edit photo…', () => CC.Photo.editNode(n), 'small accent', 'Crop, rotate, straighten, light and colour, retouch brushes, effects, cut-outs'), btn('Copy as picture', () => CC.Snip.copyNodes(), 'small'), btn('Open in the photo editor', () => CC.Studio.editNode(n), 'small', 'Layers, masks, selections, adjustments, filters and retouching')) : null,
        el('div', { class: 'btnrow' }, btn('Replace…', () => U.replaceImage(n), 'small'), n.asset ? btn('Reset crop', () => setProp('fit', { zoom: 1, fx: 0.5, fy: 0.5 }), 'small') : null,
          n.asset ? btn('Fit whole picture', () => { const a = E.doc.assets[n.asset]; const s = Math.min(n.w / a.w, n.h / a.h); n.w = a.w * s; n.h = a.h * s; n.fit = { zoom: 1, fx: 0.5, fy: 0.5 }; E.commit(); }, 'small') : null),
        n.asset ? row('Zoom', slider((n.fit || {}).zoom || 1, 1, 5, 0.01, (v, l) => setProp('fit', Object.assign({}, n.fit, { zoom: v }), l))) : null,
        n.asset ? row('Pan ↔', slider(Math.round(((n.fit || {}).fx ?? 0.5) * 100), 0, 100, 1, (v, l) => setProp('fit', Object.assign({}, n.fit, { fx: v / 100 }), l))) : null,
        n.asset ? row('Pan ↕', slider(Math.round(((n.fit || {}).fy ?? 0.5) * 100), 0, 100, 1, (v, l) => setProp('fit', Object.assign({}, n.fit, { fy: v / 100 }), l))) : null,
        row('Shape', sel([['', 'Rectangle'], ...Object.entries(CC.SHAPES).filter(([k]) => k !== 'rect').map(([k, s]) => [k, s.label])], n.mask || '', (v) => setProp('mask', v || null))),
        !n.mask ? row('Corners', slider(n.radius || 0, 0, Math.round(Math.min(n.w, n.h) / 2), 1, P('radius'))) : null,
        row('Border', colorBtn(n.stroke, (c, l) => { if (c && !n.strokeW) n.strokeW = 6; setProp('stroke', c, l); }, true)),
        n.stroke ? row('Thickness', slider(n.strokeW || 0, 0, 40, 0.5, P('strokeW'))) : null),
      n.asset ? section('Filters', el('div', { class: 'filter-grid' }, CC.FILTER_PRESETS.map((p) => el('button', { class: 'filter-chip' + (JSON.stringify(p.f) === JSON.stringify(n.filter || null) ? ' on' : ''), onclick: () => setProp('filter', p.f ? CC.clone(p.f) : null) }, filterThumb(n, p.f), el('span', {}, p.name))))) : null,
      n.asset ? section('Adjust',
        fs('bright', 'Brightness', -100, 100), fs('contrast', 'Contrast', -100, 100), fs('sat', 'Saturation', -100, 100), fs('warm', 'Warmth', -100, 100),
        fs('fade', 'Fade', 0, 100), fs('gray', 'Black & white', 0, 100), fs('sepia', 'Old photo', 0, 100), fs('vignette', 'Vignette', 0, 100),
        row('Blur', slider(f.blur || 0, 0, 40, 1, (v, l) => setProp('filter.blur', v, l))),
        row('Tint', colorBtn(f.tint || null, (c, l) => setProp('filter.tint', c, l), true)),
        check('Invert colours', f.invert, (v) => setProp('filter.invert', v)),
        btn('Reset adjustments', () => setProp('filter', null), 'small')) : null);
  };
  const thumbSrc = new Map(); // asset id → small copy used for filter previews
  const filterThumb = (n, f) => {
    const c = el('canvas', { width: 56, height: 40 });
    const img = CC.R.image(E.doc, n.asset);
    if (img) setTimeout(() => {
      let small = thumbSrc.get(n.asset);
      if (!small) {
        small = document.createElement('canvas');
        const r = CC.R.crop({ w: 112, h: 80, fit: { zoom: 1, fx: 0.5, fy: 0.5 } }, img.naturalWidth, img.naturalHeight);
        small.width = 112; small.height = 80;
        small.getContext('2d').drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, 112, 80);
        thumbSrc.set(n.asset, small);
      }
      c.getContext('2d').drawImage(f ? CC.R.applyFilter(small, f) : small, 0, 0, 56, 40);
    }, 0);
    return c;
  };
  const paintLayerSection = (n) => section('Paint layer',
    el('p', { class: 'hint' }, 'Pick a brush in the Paint panel and paint straight onto this layer.'),
    el('div', { class: 'btnrow' }, btn('Paint on it', () => { U.showPanel('paint'); E.setTool('brush'); }, 'small accent'),
      btn('Clear', () => { n.asset = null; CC.R.live.delete(n.id); E.commit(); }, 'small'),
      btn('Turn into picture', () => { n.paint = false; n.name = 'Painting'; E.commit(); renderInspector(); }, 'small')));
  const videoSection = (n) => {
    const a = E.doc.assets[n.asset] || {}, audio = a.kind === 'audio', dur = a.dur || 0;
    const playing = CC.Media.isPreviewing(n);
    const t = (v) => CC.Media.fmtTime(v);
    return section(audio ? 'Sound' : 'Video',
      el('div', { class: 'btnrow' },
        btn(playing ? '❚❚ Pause' : '▶ Play here', () => { CC.Media.togglePreview(E.doc, n); setTimeout(renderInspector, 60); }, 'small accent'),
        btn('Replace…', () => CC.Media.replace(n), 'small'),
        btn('✂ Edit video', () => CC.Cut.open(n), 'small', 'Cut, join, add titles and music in the video editor'),
        !audio ? btn('Fill the page', () => { const p = E.activePage(); Object.assign(n, { x: 0, y: 0, w: p.w, h: p.h, rot: 0, fit: 'cover' }); const i = p.items.indexOf(n); p.items.splice(i, 1); p.items.unshift(n); E.commit(); }, 'small', 'Use as a moving background') : null),
      el('p', { class: 'hint' }, `${a.name || ''}${dur ? ' · ' + t(dur) : ''}${a.w && !audio ? ` · ${a.w}×${a.h}` : ''}`),
      el('h4', {}, 'In the slideshow'),
      row('Starts', seg([[true, 'By itself'], [false, 'When clicked']], n.autoplay !== false, P('autoplay'))),
      check('Play again and again (loop)', n.loop, P('loop')),
      check('Go to the next slide when it ends', n.advanceOnEnd, P('advanceOnEnd')),
      check('Keep playing on the next slides', n.playAcross, P('playAcross')),
      audio ? check('Hide the sound card while presenting', n.hideInShow !== false, P('hideInShow')) : null,
      check('Muted', n.muted, P('muted')),
      !n.muted ? row('Volume', slider(Math.round((n.volume ?? 1) * 100), 0, 100, 1, (v, l) => setProp('volume', v / 100, l), (v) => v + '%')) : null,
      row('Speed', sel([[0.25, '¼×'], [0.5, '½×'], [0.75, '¾×'], [1, 'Normal'], [1.25, '1¼×'], [1.5, '1½×'], [2, '2×']], n.rate || 1, (v) => setProp('rate', +v))),
      dur ? el('h4', {}, 'Trim') : null,
      dur ? row('Start at', slider(n.trimStart || 0, 0, dur, 0.1, (v, l) => setProp('trimStart', Math.min(v, (n.trimEnd || dur) - 0.2), l), t)) : null,
      dur ? row('End at', slider(n.trimEnd || dur, 0, dur, 0.1, (v, l) => setProp('trimEnd', v >= dur - 0.05 ? 0 : Math.max(v, (n.trimStart || 0) + 0.2), l), t)) : null,
      !audio && dur ? row('Still frame', slider(n.poster || 0, 0, dur, 0.1, (v, l) => setProp('poster', v, l), t)) : null,
      !audio ? el('h4', {}, 'Look') : null,
      !audio ? row('Fit', seg([['cover', 'Fill frame'], ['contain', 'Whole video']], n.fit || 'cover', P('fit'))) : null,
      !audio ? row('Corners', slider(n.radius || 0, 0, Math.round(Math.min(n.w, n.h) / 2), 1, P('radius'))) : null,
      !audio ? row('Border', colorBtn(n.stroke, (c, l) => { if (c && !n.strokeW) n.strokeW = 6; setProp('stroke', c, l); }, true)) : null,
      el('p', { class: 'hint' }, 'Double-click the video on the page to play or pause it while you edit. Exports (PDF, pictures) use the still frame.'));
  };
  const animSummary = (nodes) => {
    const count = nodes.reduce((s, x) => s + (x.anims || []).length, 0);
    return section('Motion',
      el('p', { class: 'hint' }, count ? `${count} effect${count > 1 ? 's' : ''} on ${nodes.length > 1 ? 'these' : 'this'}.` : 'No animation yet.'),
      el('div', { class: 'btnrow' }, btn(count ? 'Edit motion' : '✦ Animate…', () => U.showPanel('motion', true), 'small accent'),
        count ? btn('Preview slide', () => CC.Present.preview(E.activePage()), 'small') : null));
  };
  const chartSection = (n) => section('Chart',
    row('Type', seg([['bar', 'Bars'], ['line', 'Line'], ['pie', 'Pie'], ['donut', 'Ring']], n.chart, P('chart'))),
    el('label', { class: 'lbl' }, 'Data — one "label, number" per line'),
    (() => { const t = el('textarea', { class: 'data', rows: 6 }); t.value = n.data; t.oninput = () => setProp('data', t.value, true); t.onchange = () => setProp('data', t.value); return t; })(),
    row('Text font', fontPicker(n.font, P('font'))),
    row('Text size', slider(n.size, 8, 60, 1, P('size'))),
    row('Text colour', colorBtn(n.color, P('color'))),
    row('Colours', el('div', { class: 'swatches' }, n.colors.map((c, i) => colorBtn(c, (v, l) => { const cs = n.colors.slice(); cs[i] = v; setProp('colors', cs, l); })))));

  // nothing selected → page settings
  const pageInspector = () => {
    const p = E.activePage(), i = E.doc.pages.indexOf(p);
    const preset = CC.PAGE_PRESETS.find((x) => x.w === p.w && x.h === p.h);
    return el('div', {},
      el('div', { class: 'insp-head' }, el('h3', {}, `Page ${i + 1}`)),
      section('Page',
        row('Name', el('input', { value: p.name || '', placeholder: 'Optional', onchange: (e) => { p.name = e.target.value; E.commit(); } })),
        row('Size', sel([['', preset ? preset.name : 'Custom'], ...CC.PAGE_PRESETS.map((x) => [x.key, `${x.name} (${x.w}×${x.h})`])], '', (k) => { const x = CC.PAGE_PRESETS.find((q) => q.key === k); if (x) U.resizePage(p, x.w, x.h); })),
        el('div', { class: 'grid2' }, row('W', num(p.w, (v, l) => !l && U.resizePage(p, Math.max(16, v), p.h))), row('H', num(p.h, (v, l) => !l && U.resizePage(p, p.w, Math.max(16, v))))),
        btn('Turn sideways', () => U.resizePage(p, p.h, p.w), 'small'),
        row('Background', fillEditor(p.bg, (f, l) => { p.bg = f || '#ffffff'; l ? E.touch() : E.commit(); if (!l) renderInspector(); }, false)),
        el('div', { class: 'swatches bgs' }, CC.BG_PRESETS.map((b) => el('button', { class: 'swatch big', style: { background: typeof b === 'string' ? b : b.kind === 'radial' ? `radial-gradient(${b.stops.map((s) => s[1]).join(',')})` : `linear-gradient(${b.angle + 90}deg, ${b.stops.map((s) => s[1]).join(',')})` }, onclick: () => { p.bg = CC.clone(b); E.commit(); renderInspector(); } })))),
      slideshowSection(p),
      section('Tips', el('p', { class: 'hint' }, 'Drag pictures, PDFs, slide decks (.pptx), videos or fonts onto the window. Hold Space and drag to move around; pinch or ⌘-scroll to zoom.')));
  };

  const slideshowSection = (p) => {
    const tr = CC.Motion.transName(p.transition);
    return section('Slideshow',
      row('Transition', sel(CC.Motion.TRANSITIONS, tr, (v) => { p.transition = v; E.commit(); renderInspector(); })),
      tr !== 'none' ? row('Speed', slider(p.transDur || (tr === 'glide' ? 1.1 : 0.8), 0.2, 3, 0.1, (v, l) => { p.transDur = v; l ? E.touch() : E.commit(); }, (v) => v + 's')) : null,
      CC.Motion.TRANS_DIR.has(tr) ? row('From', sel([['right', 'Right'], ['left', 'Left'], ['down', 'Bottom'], ['up', 'Top']], p.transDir || 'right', (v) => { p.transDir = v; E.commit(); })) : null,
      tr === 'glide' ? el('p', { class: 'hint' }, 'Glide match moves anything that is on both slides (duplicate a slide, then move or resize things) to its new spot. Items with the same layer name also match.') : null,
      row('Next slide', seg([['click', 'On click'], ['auto', 'Automatically']], p.advance || 'click', (v) => { p.advance = v; E.commit(); renderInspector(); })),
      p.advance === 'auto' ? row('After', num(p.duration || 5, (v, l) => { if (!l) { p.duration = Math.max(0.5, v); E.commit(); } }, { step: 0.5, suffix: 's' })) : null,
      check('Skip this page in the slideshow', p.skip, (v) => { p.skip = v; E.commit(); }),
      el('div', { class: 'btnrow' }, btn('▶ Preview this slide', () => CC.Present.preview(p), 'small accent'), btn('Animate…', () => U.showPanel('motion', true), 'small')),
      el('label', { class: 'lbl' }, 'Speaker notes'),
      (() => { const t = el('textarea', { class: 'notes-in', rows: 5, placeholder: 'Only you see these while presenting (press N or P).', spellcheck: 'true' }); t.value = p.notes || ''; t.onchange = () => { p.notes = t.value; E.commit(); }; return t; })(),
      el('div', { class: 'btnrow wrap' }, btn('Present', () => CC.Present.start({}), 'small accent'), btn('From here', () => CC.Present.start({ fromCurrent: true }), 'small'), btn('Presenter view', () => CC.Present.start({ fromCurrent: true, presenter: true }), 'small'), btn('Rehearse timings', () => CC.Present.start({ rehearse: true }), 'small')));
  };

  U.resizePage = (p, w, h) => {
    const kx = w / p.w, ky = h / p.h, k = Math.min(kx, ky);
    for (const n of p.items) {
      const cx = (n.x + n.w / 2) * kx, cy = (n.y + n.h / 2) * ky;
      if (n.paint) { n.w = w; n.h = h; n.x = 0; n.y = 0; continue; }
      n.w *= k; n.h *= k;
      if (n.size) n.size *= k;
      if (n.strokeW) n.strokeW *= k;
      n.x = cx - n.w / 2; n.y = cy - n.h / 2;
    }
    p.w = Math.round(w); p.h = Math.round(h);
    E.commit(); E.zoomFit(true); renderInspector();
  };

  // ---------- left panels ----------
  const PANELS = [
    ['templates', 'Starters', 'templates'], ['elements', 'Shapes', 'elements'], ['text', 'Type', 'text'], ['uploads', 'Media', 'uploads'],
    ['pages', 'Slides', 'pages'], ['motion', 'Motion', 'motion'], ['pdf', 'PDF', 'pdf'], ['draw', 'Draw', 'draw'], ['paint', 'Paint', 'brush'],
    ['layers', 'Layers', 'layers'], ['styles', 'Looks', 'styles'], ['check', 'Grammar', 'check'],
    ['doc', 'Document', 'pdf'], ['markup', 'Markup', 'highlight'], ['search', 'Search', 'search'], ['tools', 'Tools', 'tools'], ['history', 'History', 'history'],
  ];
  // panels used to carry a decorative character each; removed 11 Dec 2026
  const SIGNS = {};
  U.curPanel = () => ($('#app').classList.contains('panel-closed') ? null : curPanel);
  let curPanel = null;
  U.showPanel = (name, keep) => {
    if (keep && curPanel === name && !$('#app').classList.contains('panel-closed')) { renderPanel(); return; }
    if (curPanel === name && !$('#app').classList.contains('panel-closed') && name !== U._forcePanel) { $('#app').classList.add('panel-closed'); $('#rail .on') && $('#rail .on').classList.remove('on'); E.overlayHook = null; E.req(); return; }
    U._forcePanel = null;
    curPanel = name;
    $('#app').classList.remove('panel-closed');
    CC.$$('#rail button').forEach((b) => b.classList.toggle('on', b.dataset.p === name));
    renderPanel();
  };
  const renderPanel = () => {
    if (!curPanel) return;
    const box = $('#panel');
    const scroll = box.scrollTop;
    box.innerHTML = '';
    box.dataset.sign = SIGNS[curPanel] || '';
    const f = { templates: templatesPanel, elements: elementsPanel, text: textPanel, uploads: uploadsPanel, draw: drawPanel, paint: paintPanel, pdf: pdfPanel, pages: pagesPanel, layers: layersPanel, styles: stylesPanel, check: checkPanel, motion: motionPanel, doc: () => CC.Docs.panel(), markup: () => CC.Markup.panel(), search: () => CC.Tools.searchPanel(), tools: () => CC.Tools.panel(), history: () => CC.Tools.historyPanel() }[curPanel];
    E.overlayHook = curPanel === 'motion' && !$('#app').classList.contains('panel-closed') ? motionOverlay : null;
    E.req();
    box.appendChild(f());
    box.scrollTop = scroll;
  };
  U.renderPanel = renderPanel;

  const addCentered = (n) => { const p = E.activePage(); E.add(n, p, true, true); E.setTool('select'); };

  let tplCat = 'All', tplQuery = '';
  const tplThumbs = new Map();
  let gfxGroup = 'All';
  U.showGraphics = (group) => { gfxGroup = group || 'All'; U.showPanel('elements', true); };   // opens Shapes & graphics at one group (2.6)
  const templatesPanel = () => {
    const grid = el('div', { class: 'tgrid' }), count = el('p', { class: 'hint' });
    const fill = () => {
      grid.innerHTML = '';
      // previews are drawn only when they scroll into view, so hundreds of starters stay quick
      const io = new IntersectionObserver((entries) => entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        const t = en.target._tpl;
        if (!tplThumbs.has(t.id)) tplThumbs.set(t.id, CC.R.thumb(CC.templatePage(t), E.doc, 150, 150).toDataURL('image/png'));
        en.target.firstChild.appendChild(el('img', { src: tplThumbs.get(t.id), alt: t.name }));
      }), { root: $('#panel'), rootMargin: '300px' });
      const list = CC.TEMPLATES.filter((t) => (tplCat === 'All' || t.cat === tplCat) && (t.name + ' ' + t.cat).toLowerCase().includes(tplQuery));
      count.textContent = `${list.length} starter${list.length === 1 ? '' : 's'}`;
      list.forEach((t) => {
        const card = el('button', { class: 'tcard', title: `${t.name} · ${t.cat}`, onclick: () => useTemplate(CC.templatePage(t)) }, el('div', { class: 'thumbbox' }), el('span', {}, t.name));
        card._tpl = t;
        grid.appendChild(card);
        io.observe(card);
      });
    };
    fill();
    const mine = el('div', { class: 'tgrid' });
    CC.store.get('mytemplates').then((list = []) => {
      list.forEach((t) => {
        const card = el('div', { class: 'tcard mine' }, el('div', { class: 'thumbbox' }, el('img', { src: t.thumb })), el('span', {}, t.name),
          el('button', { class: 'x', title: 'Delete template', onclick: async (e) => { e.stopPropagation(); const l = (await CC.store.get('mytemplates')) || []; await CC.store.set('mytemplates', l.filter((q) => q.id !== t.id)); renderPanel(); } }, '×'));
        card.onclick = () => { Object.assign(E.doc.assets, t.assets); useTemplate(Object.assign(CC.clone(t.page), { id: CC.uid('p') })); };
        mine.appendChild(card);
      });
    });
    return el('div', {},
      el('h3', {}, 'Starters'),
      el('input', { class: 'search', placeholder: 'Search starters…', value: tplQuery, oninput: (e) => { tplQuery = e.target.value.toLowerCase(); fill(); } }),
      el('div', { class: 'chips' }, CC.TEMPLATE_CATS.map((c) => el('button', { class: 'chip' + (c === tplCat ? ' on' : ''), onclick: () => { tplCat = c; renderPanel(); } }, c))),
      count, grid,
      el('h4', {}, 'My templates'),
      btn('Save this page as a template', () => U.saveTemplate(), 'wide'),
      mine);
  };
  const useTemplate = (page) => {
    const cur = E.activePage();
    page = CC.clone(page);
    page.items.forEach((n) => (n.id = CC.uid(n.kind[0])));
    if (!cur.items.length) {
      const idx = E.doc.pages.indexOf(cur);
      page.id = cur.id;
      E.doc.pages[idx] = page;
    } else {
      page.id = CC.uid('p');
      E.doc.pages.splice(E.doc.pages.indexOf(cur) + 1, 0, page);
    }
    E.sel.clear(); E.commit(); E.scrollToPage(page.id); E.zoomFit(true);
    CC.toast('Template added. Click anything to change it.');
  };
  U.saveTemplate = async () => {
    const p = E.activePage();
    const name = await U.prompt('Template name', E.doc.title || 'My template');
    if (!name) return;
    const assets = {};
    for (const n of p.items) if (n.asset && E.doc.assets[n.asset]) assets[n.asset] = E.doc.assets[n.asset];
    const list = (await CC.store.get('mytemplates')) || [];
    list.unshift({ id: CC.uid('t'), name, page: CC.clone(p), assets, thumb: CC.R.thumb(p, E.doc, 300, 300).toDataURL('image/jpeg', 0.8) });
    await CC.store.set('mytemplates', list);
    CC.toast('Saved to My templates.');
    if (curPanel === 'templates') renderPanel();
  };

  const elementsPanel = () => {
    const p = E.activePage(), unit = Math.min(p.w, p.h) * 0.3;
    const shapes = el('div', { class: 'egrid' }, Object.entries(CC.SHAPES).map(([k, s]) => el('button', { title: s.label, onclick: () => addCentered(CC.make.shape({ shape: k, w: unit, h: unit, fill: E.doc.palette[2] || '#ff6a3d' })) }, shapeSvg(CC.outlineCmds({ kind: 'shape', shape: k, w: 40, h: 40, radius: k === 'rounded' ? 8 : null }), 40, 40, '#a08f7c'))));
    const lines = el('div', { class: 'egrid' },
      [['Line', {}], ['Arrow', { end: 'arrow' }], ['Double arrow', { start: 'arrow', end: 'arrow' }], ['Dotted', { dash: true }], ['Dot ends', { start: 'dot', end: 'dot' }]].map(([t, o]) =>
        el('button', { title: t, onclick: () => addCentered(CC.make.line(Object.assign({ w: unit * 1.5, strokeW: Math.max(3, unit / 40) }, o))) }, el('span', { class: 'line-ico' + (o.dash ? ' dash' : '') }, o.start === 'arrow' ? '◀' : o.start === 'dot' ? '●' : '', el('i'), o.end === 'arrow' ? '▶' : o.end === 'dot' ? '●' : ''))));
    const icons = el('div', { class: 'egrid' }, Object.keys(CC.ICONS).map((k) => el('button', { title: k, onclick: () => addCentered(CC.make.shape({ name: k, shape: 'icon:' + k, w: unit * 0.6, h: unit * 0.6, fill: null, stroke: E.doc.palette[0] || '#17181d', strokeW: Math.max(2, unit / 45) })) }, shapeSvg(CC.scaleCmds(CC.parsePath(CC.ICONS[k]), 40, 40), 40, 40, 'none', '#4d4863', 2.5))));
    const frames = el('div', { class: 'egrid' }, ['rect', 'ellipse', 'rounded', 'arch', 'blob', 'heart', 'star', 'hexagon', 'drop', 'shield'].map((k) => el('button', { title: 'Picture frame', onclick: () => addCentered(CC.make.image({ name: 'Frame', mask: k === 'rect' ? null : k, w: unit * 1.2, h: unit * 1.2, radius: 0 })) }, shapeSvg(CC.outlineCmds({ kind: 'shape', shape: k, w: 40, h: 40 }), 40, 40, '#d9d2f7', '#a08f7c', 1.5))));
    const charts = el('div', { class: 'btnrow wrap' }, [['bar', 'Bar chart'], ['line', 'Line chart'], ['pie', 'Pie chart'], ['donut', 'Ring chart']].map(([k, t]) => btn(t, () => addCentered(CC.make.chart({ chart: k, w: unit * 1.8, h: unit * 1.2, size: Math.max(12, unit / 16), colors: E.doc.palette.slice(2).concat(['#45d483', '#ff9f45']) })), 'small')));
    const groups = ['All', ...new Set(CC.GRAPHICS.map((g) => g.group))];
    const gfx = el('div', { class: 'gfxgrid' });
    CC.GRAPHICS.filter((g) => gfxGroup === 'All' || g.group === gfxGroup).forEach((g) => {
      const b = el('button', { title: g.name, onclick: () => {
        const items = CC.makeGraphic(g, unit * 1.6, E.doc), bb = CC.aabb(items);
        items.forEach((n) => { n.x += (p.w - bb.w) / 2 - bb.x; n.y += (p.h - bb.h) / 2 - bb.y; p.items.push(n); });
        E.page = p.id; E.select(items.map((n) => n.id)); E.commit(); E.setTool('select');
      } });
      gfx.appendChild(b);
      requestAnimationFrame(() => { try { b.appendChild(CC.graphicThumb(g, E.doc, 52)); } catch (e) { b.textContent = g.name; } });
    });
    return el('div', {}, el('h3', {}, 'Shapes & graphics'),
      el('h4', {}, `Graphics (${CC.GRAPHICS.length})`),
      el('div', { class: 'chips' }, groups.map((c) => el('button', { class: 'chip' + (c === gfxGroup ? ' on' : ''), onclick: () => { gfxGroup = c; renderPanel(); } }, c))),
      el('p', { class: 'hint' }, 'They use your design\'s palette (Looks panel). Every piece stays editable and recolourable.'), gfx,
      el('h4', {}, 'Shapes'), shapes, el('h4', {}, 'Lines & arrows'), lines, el('h4', {}, 'Icons'), icons,
      el('h4', {}, 'Picture frames'), el('p', { class: 'hint' }, 'Drop a photo onto a frame to fill it.'), frames,
      el('h4', {}, 'Charts'), charts,
      el('h4', {}, 'Sticky note'), btn('Add a sticky note', () => E.setTool('note'), 'small'));
  };

  const textPanel = () => {
    const p = E.activePage(), k = Math.max(0.5, Math.min(p.w, p.h) / 1080);
    return el('div', {}, el('h3', {}, 'Type'),
      btn('Add a text box (T)', () => E.setTool('text'), 'wide accent'),
      el('div', { class: 'text-styles' }, CC.TEXT_STYLES.map((s) => el('button', { class: 'tstyle', style: { fontSize: Math.min(28, s.o.size / 2.4) + 'px', fontWeight: s.o.weight }, onclick: () => addCentered(CC.make.text(Object.assign({}, s.o, { size: s.o.size * k, w: s.o.w * k, font: E.lastFont || 'Avenir Next', color: E.doc.palette[0] || '#17181d' }))) }, s.label))),
      el('h4', {}, 'Font pairs'),
      el('div', { class: 'pairs' }, CC.FONT_PAIRS.map((fp) => el('button', { class: 'pair', onclick: () => {
        const g = CC.uid('g'), c = E.doc.palette[0] || '#17181d';
        const h = CC.make.text(Object.assign({ text: fp.sample, size: 72 * k, w: 640 * k, color: c, group: g }, fp.head));
        const b = CC.make.text(Object.assign({ text: 'Add a few words to go with your heading.', size: 26 * k, w: 640 * k, color: c, group: g, lh: 1.4 }, fp.body));
        CC.R.fitText(h); h.x = (p.w - h.w) / 2; h.y = p.h / 2 - h.h; b.x = h.x; b.y = h.y + h.h + 16 * k;
        p.items.push(h, b); E.select([h.id, b.id]); E.commit();
      } }, el('span', { style: { fontFamily: CC.R.fontFamily(fp.head.font), fontWeight: fp.head.weight, fontStyle: fp.head.italic ? 'italic' : 'normal' } }, fp.sample), el('small', { style: { fontFamily: CC.R.fontFamily(fp.body.font) } }, `${fp.head.font} + ${fp.body.font}`)))),
      el('h4', {}, 'Your fonts'),
      btn('Upload a font (.ttf, .otf, .woff)', async () => { const f = await CC.pickFiles('.ttf,.otf,.woff,.woff2', true); if (f.length) await CC.I.fontFiles(f); renderPanel(); }, 'wide'),
      el('div', { class: 'font-chips' }, Object.keys(E.doc.fonts).concat(U.savedFonts || []).map((f) => el('span', { class: 'chip', style: { fontFamily: CC.R.fontFamily(f) } }, f))),
      el('p', { class: 'hint' }, `${U.fontList().length} fonts available on this computer.`),
      CC.TextArt.panel());
  };

  U.library = [];
  U.addToLibrary = async (a) => {
    if (!a || U.library.some((x) => x.src.length === a.src.length && x.name === a.name)) return;
    U.library.unshift({ id: CC.uid('l'), name: a.name, src: a.src });
    U.library = U.library.slice(0, 150);
    await CC.store.set('library', U.library);
    if (curPanel === 'uploads') renderPanel();
  };
  const upCard = (ic, title, sub, accept) => el('button', { class: 'upcard', onclick: async () => { const f = await CC.pickFiles(accept, true); if (f.length) await CC.I.files(f); } },
    icon(ic, 24), el('span', {}, el('b', {}, title), el('small', {}, sub)));
  const uploadsPanel = () => el('div', {}, el('h3', {}, 'Media'),
    btn('Upload any file to edit…', async () => { const f = await CC.pickFiles(CC.ACCEPT_ALL, true); if (f.length) await CC.I.files(f); }, 'wide accent'),
    el('p', { class: 'hint' }, 'Or drag files anywhere onto the window.'),
    el('h4', {}, 'Documents'),
    upCard('pdf', 'PDF', CC.Host.kind ? 'Edit text, mark up, sign, add pages' : 'Needs the desktop app', '.pdf,application/pdf'),
    upCard('write', 'DOCX / text document', /^(mac|linux)$/.test(CC.Host.kind) ? '.docx, .doc, .rtf, .odt — opens in Write' : '.docx — opens in Write', /^(mac|linux)$/.test(CC.Host.kind) ? '.docx,.docm,.dotx,.dotm,.doc,.rtf,.odt' : '.docx,.docm,.dotx,.dotm'),
    upCard('templates', 'Slide deck', '.pptx — every slide becomes a page', '.pptx'),
    upCard('text', 'Text, Markdown or web page', '.txt, .md, .html — opens in Write', '.txt,.md,.markdown,.html,.htm'),
    upCard('video', 'Video or sound', 'MP4, MOV, WebM, MP3, M4A, WAV — plays right on your slides', CC.Media.ACCEPT),
    el('button', { class: 'upcard', onclick: () => CC.Cut.open() }, icon('video', 22), el('span', {}, el('b', {}, 'Video editor'), el('small', {}, 'Cut and join clips, add titles and music, save a video'))),
    el('button', { class: 'upcard', onclick: () => CC.Studio.open() }, icon('image', 22), el('span', {}, el('b', {}, 'Photo editor'), el('small', {}, 'Layers, retouching, filters and effects for photos'))),
    upCard('design', 'EPIC design', '.epic — continue a saved design', '.epic,.kristal,.json'),
    upCard('text', 'Font', '.ttf, .otf, .woff — adds it to your font list', '.ttf,.otf,.woff,.woff2'),
    el('h4', {}, 'Pictures'),
    btn('Upload pictures', async () => { const f = await CC.pickFiles('image/*', true); if (f.length) await CC.I.imageFiles(f); }, 'wide'),
    el('p', { class: 'hint' }, 'PNG, JPG, GIF (animated too), WebP, SVG. You can also paste with ⌘V.'),
    el('div', { class: 'lib' }, U.library.map((it) => el('div', { class: 'libitem' },
      el('img', { src: it.src, title: it.name, draggable: true, onclick: async () => { const id = Object.keys(E.doc.assets).find((k) => E.doc.assets[k].src === it.src) || await CC.I.addAsset(it.src, it.name, /^data:image\/gif/.test(it.src) ? CC.dataUrlToBytes(it.src) : null); CC.I.placeAsset(id); },
        ondragstart: (e) => e.dataTransfer.setData('text/epic-lib', it.id) }),
      el('button', { class: 'x', title: 'Remove from uploads', onclick: async () => { U.library = U.library.filter((q) => q.id !== it.id); await CC.store.set('library', U.library); renderPanel(); } }, '×')))));

  const toolBtn = (t, ic, label) => el('button', { class: 'toolcard' + (E.tool === t ? ' on' : ''), onclick: () => { E.setTool(t); renderPanel(); } }, icon(ic, 22), el('span', {}, label));
  const drawPanel = () => el('div', {}, el('h3', {}, 'Draw'),
    el('div', { class: 'toolgrid' }, toolBtn('draw', 'draw', 'Freehand'), toolBtn('pen', 'pen', 'Pen (click points)'), toolBtn('line', 'line', 'Line'), toolBtn('arrow', 'arrow', 'Arrow'), toolBtn('rect', 'rect', 'Box'), toolBtn('ellipse', 'ellipse', 'Circle')),
    row('Stroke', seg([['pen', 'Pen'], ['marker', 'Marker']], E.draw.mode, (v) => { E.draw.mode = v; renderPanel(); })),
    row('Colour', colorBtn(E.draw.color, (c) => { E.draw.color = c; })),
    row('Thickness', slider(E.draw.width, 1, 80, 1, (v) => { E.draw.width = v; })),
    el('p', { class: 'hint' }, 'Freehand strokes become smooth shapes you can recolour, resize and edit point by point (double-click a drawing). With the pen, click to place points; click the first point to close the shape, or press Enter to finish.'));

  const BRUSHES = [['round', 'Round brush'], ['pencil', 'Pencil'], ['marker', 'Marker'], ['soft', 'Soft brush'], ['glow', 'Glow'], ['spray', 'Spray can'], ['nib', 'Ink nib']];
  // every brush as a small picture of the mark it makes; the list keeps its place when one is picked
  let brushScroll = 0;
  const brushPicker = () => {
    const tile = (id, name) => el('button', { class: 'brushtile' + (E.paint.brush === id ? ' on' : ''), title: name, onclick: () => { brushScroll = box.scrollTop; E.paint.brush = id; E.setTool('brush'); renderPanel(); } }, CC.Brushes.preview(id, 84, 42), el('small', {}, name));
    const box = el('div', { class: 'brushbox', onscroll: () => { brushScroll = box.scrollTop; } },
      el('h5', {}, 'Basics'), el('div', { class: 'brushgrid' }, BRUSHES.map(([k, l]) => tile(k, l))),
      ...CC.Brushes.groups.flatMap((g) => [el('h5', {}, g), el('div', { class: 'brushgrid' }, CC.Brushes.list.filter((b) => b.group === g).map((b) => tile(b.id, b.name)))]));
    const keep = brushScroll;
    requestAnimationFrame(() => { box.scrollTop = keep; });
    return box;
  };
  const paintPanel = () => el('div', {}, el('h3', {}, 'Paint'),
    el('div', { class: 'toolgrid' }, toolBtn('brush', 'brush', 'Brush (B)'), toolBtn('eraser', 'eraser', 'Eraser (E)'), toolBtn('bucket', 'bucket', 'Fill (G)'), toolBtn('picker', 'picker', 'Colour picker (I)')),
    el('h4', {}, 'Brush: ' + (CC.Brushes.has(E.paint.brush) ? CC.Brushes.name(E.paint.brush) : (BRUSHES.find(([k]) => k === E.paint.brush) || ['', 'Round brush'])[1])),
    brushPicker(),
    row('Colour', colorBtn(E.paint.color, (c) => { E.paint.color = c; })),
    el('div', { class: 'swatches' }, E.doc.palette.concat(['#000000', '#ffffff', '#ef4444', '#facc15', '#22c55e', '#3b82f6']).map((c) => el('button', { class: 'swatch', style: { background: c }, onclick: () => { E.paint.color = c; renderPanel(); } }))),
    (U.prefs.recentColors || []).length ? row('Recent', el('div', { class: 'swatches recent-colors' }, U.prefs.recentColors.slice(0, 12).map((c) => el('button', { class: 'swatch', style: { background: c }, title: c, onclick: () => { E.paint.color = c; renderPanel(); } })))) : null,
    row('Size', slider(E.paint.size, 1, 300, 1, (v) => { E.paint.size = v; E.req(); })),
    row('Strength', slider(Math.round(E.paint.opacity * 100), 5, 100, 1, (v) => { E.paint.opacity = v / 100; }, (v) => v + '%')),
    row('Steady hand', slider(E.paint.steady, 0, 100, 5, (v) => { E.paint.steady = v; }, (v) => (v ? v + '%' : 'Off'))),
    row('Mirror', seg([['off', 'Off', 'Paint normally'], ['x', 'Left–right', 'Everything you paint also appears on the other side'], ['y', 'Up–down', 'Everything you paint also appears above or below'], ['both', 'Both', 'Four copies at once: good for snowflakes and patterns']], E.paint.mirror, (v) => { E.paint.mirror = v; brushScroll = (document.querySelector('.brushbox') || {}).scrollTop || 0; renderPanel(); E.req(); })),
    check('Paint inside only', E.paint.inside, (v) => { E.paint.inside = v; }),
    row('Fill reach', slider(E.paint.tolerance, 0, 200, 1, (v) => { E.paint.tolerance = v; })),
    el('div', { class: 'btnrow' }, btn('New paint layer', () => {
      const p = E.activePage(); const n = CC.make.image({ name: 'Paint layer', paint: true, w: p.w, h: p.h }); p.items.push(n); E.paintLayer = n.id; E.commit(); E.setTool('brush'); CC.toast('New paint layer ready.');
    }, 'small'), btn('Paper', () => { const p = E.activePage(); p.bg = '#fffdf6'; E.commit(); }, 'small')),
    el('p', { class: 'hint' }, 'Hold Shift while you paint for a straight line. “Paint inside only” colours over paint that is already on the layer, so you stay inside the lines.'),
    el('p', { class: 'hint' }, 'Painting goes onto a paint layer (made for you on first stroke). Each layer shows up in Layers, so you can hide, lock, reorder or fade it like anything else. The fill bucket fills areas on the paint layer; on an empty layer it fills the whole page.'));

  const pdfPanel = () => el('div', {}, el('h3', {}, 'PDF tools'),
    btn('Open a PDF to edit…', async () => { const f = await CC.pickFiles('.pdf,application/pdf'); if (f[0]) U.askPdf(f[0]); }, 'wide accent'),
    btn('Add pages from another PDF…', async () => { const f = await CC.pickFiles('.pdf,application/pdf'); if (f[0]) CC.I.pdf(f[0], { editable: true, append: true }); }, 'wide'),
    !CC.Host.kind ? el('p', { class: 'hint warn' }, 'Opening PDFs works in the desktop app. In a browser you can still mark up and export PDFs.') : null,
    el('h4', {}, 'Mark up'),
    el('div', { class: 'toolgrid' }, toolBtn('text', 'text', 'Type text'), toolBtn('highlight', 'highlight', 'Highlight'), toolBtn('cover', 'cover', 'Cover up / white-out'), toolBtn('draw', 'draw', 'Sign / draw'), toolBtn('note', 'note', 'Sticky note'), toolBtn('arrow', 'arrow', 'Arrow')),
    el('p', { class: 'hint' }, 'Cover-up picks the colour under your first click, so it blends with the paper. Imported text sits on matching cover patches: double-click to rewrite it.'),
    el('h4', {}, 'Pages'),
    el('div', { class: 'btnrow wrap' }, btn('Rotate page', () => U.resizePage(E.activePage(), E.activePage().h, E.activePage().w), 'small'), btn('Delete page', () => U.deletePage(E.activePage()), 'small'), btn('Duplicate page', () => U.dupPage(E.activePage()), 'small')),
    el('h4', {}, 'Save'),
    el('div', { class: 'btnrow wrap' }, btn('Export PDF…', () => U.exportDialog('pdf'), 'small accent'), btn('Export some pages…', () => U.exportDialog('pdf', true), 'small')));

  const pagesPanel = () => {
    const list = el('div', { class: 'pagelist' });
    E.doc.pages.forEach((p, i) => {
      const item = el('div', { class: 'pageitem' + (p.id === E.page ? ' on' : ''), draggable: true },
        el('div', { class: 'pthumb', onclick: () => E.scrollToPage(p.id) }),
        el('div', { class: 'pmeta' }, el('b', {}, `Page ${i + 1}`), el('small', {}, `${p.name || ''} ${p.w}×${p.h}${p.skip ? ' · hidden in show' : ''}`)),
        el('div', { class: 'pacts' }, ibtn('up', () => movePage(i, -1), 'Move up'), ibtn('down', () => movePage(i, 1), 'Move down'), ibtn('copy', () => U.dupPage(p), 'Duplicate'), ibtn('trash', () => U.deletePage(p), 'Delete')));
      item.ondragstart = (e) => e.dataTransfer.setData('text/epic-page', String(i));
      item.ondragover = (e) => e.preventDefault();
      item.ondrop = (e) => { const from = +e.dataTransfer.getData('text/epic-page'); if (isFinite(from) && from !== i) { const [m] = E.doc.pages.splice(from, 1); E.doc.pages.splice(i, 0, m); E.commit(); } };
      list.appendChild(item);
      requestAnimationFrame(() => { if (!E.doc || !E.doc.pages.includes(p)) return; const t = CC.Docs.thumb(p); const c = document.createElement('canvas'); const s = Math.min(92 / t.width, 70 / t.height, 1); c.width = t.width * s; c.height = t.height * s; c.getContext('2d').drawImage(t, 0, 0, c.width, c.height); item.firstChild.appendChild(c); });
    });
    return el('div', {}, el('h3', {}, 'Slides & pages'),
      el('div', { class: 'btnrow wrap' }, btn('+ Add slide', () => U.addPage(), 'small accent'), btn('Present ▶', () => CC.Present.start({}), 'small'), btn('Presenter view', () => CC.Present.start({ presenter: true }), 'small')),
      el('p', { class: 'hint' }, 'Tip: duplicate a slide, move things around, and pick the "Glide match" transition — everything travels to its new spot.'),
      list, showSettings());
  };
  const showSettings = () => {
    const sh = E.doc.show || {};
    const setS = (k, v) => { E.doc.show = Object.assign({}, E.doc.show, { [k]: v }); E.commit(); renderPanel(); };
    const music = sh.music && E.doc.assets[sh.music];
    return el('div', {}, el('h4', {}, 'Slideshow settings'),
      check('Loop forever (screens & kiosks)', sh.loop, (v) => setS('loop', v)),
      check('Play by itself (each slide\'s own time)', sh.auto, (v) => setS('auto', v)),
      check('Thin progress bar while presenting', sh.progress !== false, (v) => setS('progress', v)),
      el('label', { class: 'lbl' }, 'Background music'),
      music ? el('div', { class: 'btnrow' }, el('span', { class: 'hint', style: { flex: '1' } }, '♪ ' + music.name), btn('Remove', () => setS('music', null), 'small'))
        : btn('Add music…', async () => { const f = await CC.pickFiles('audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac'); if (!f[0]) return; try { const id = await CC.Media.addAsset(f[0]); setS('music', id); } catch (e) { CC.toast(e.message, 5000); } }, 'small'),
      music ? row('Volume', slider(Math.round((sh.musicVol ?? 0.6) * 100), 0, 100, 1, (v, l) => { if (!l) setS('musicVol', v / 100); }, (v) => v + '%')) : null,
      music ? check('Repeat the music', sh.musicLoop !== false, (v) => setS('musicLoop', v)) : null,
      el('div', { class: 'btnrow wrap' }, btn('Rehearse timings', () => CC.Present.start({ rehearse: true }), 'small'), btn('Export as video…', () => U.exportDialog('video'), 'small')));
  };

  // ---------- motion panel ----------
  let motionPhase = 'in';
  const fxChip = (phase, fx, label, onPick) => {
    const c = el('canvas', { width: 112, height: 72 });
    const pv = CC.Motion.chipPreview(c, phase, fx);
    return el('button', { class: 'fxchip', title: label, onmouseenter: () => pv.play(), onmouseleave: () => pv.stop(), onclick: onPick }, c, el('span', {}, label));
  };
  const addAnim = (nodes, phase, fx) => {
    const page = E.activePage();
    let seq = CC.Motion.nextSeq(page);
    nodes.forEach((n, i) => {
      const a = CC.Motion.newAnim(phase, fx, seq++);
      if (i > 0) a.start = 'with';
      if (phase === 'path') { a.dx = Math.round(page.w * 0.25); a.dy = 0; }
      n.anims = (n.anims || []).concat(a);
    });
    E.commit(); renderPanel();
    CC.toast(`Added "${CC.Motion.label(nodes[0].anims[nodes[0].anims.length - 1])}". Press ▶ Preview slide to watch.`);
  };
  const START = [['click', 'On click'], ['with', 'With previous'], ['after', 'After previous']];
  const animCard = (page, x, list) => {
    const { a, n } = x, M = CC.Motion;
    const set = (k, v, live) => { a[k] = v; if (live) E.touch(); else { E.commit(); renderPanel(); } };
    const i = list.indexOf(x);
    const move = (d) => { const o = list[i + d]; if (!o) return; const t = a.seq; a.seq = o.a.seq; o.a.seq = t; if (a.seq === o.a.seq) a.seq += d * 0.5; E.commit(); renderPanel(); };
    const tag = { in: 'IN', emph: 'FX', out: 'OUT', path: 'PATH' }[a.phase];
    return el('div', { class: 'animcard ' + a.phase },
      el('div', { class: 'anim-head' }, el('b', { class: 'tag' }, tag),
        sel(M.effectsFor(a.phase), a.fx, (v) => set('fx', v)),
        ibtn('up', () => move(-1), 'Earlier'), ibtn('down', () => move(1), 'Later'),
        ibtn('trash', () => { n.anims = n.anims.filter((q) => q !== a); E.commit(); renderPanel(); }, 'Remove effect')),
      row('Starts', sel(START, a.start, (v) => set('start', v))),
      row('Length', slider(a.dur, 0.1, 6, 0.1, (v, l) => set('dur', v, l), (v) => v + 's')),
      row('Wait', slider(a.delay || 0, 0, 6, 0.1, (v, l) => set('delay', v, l), (v) => v + 's')),
      a.phase !== 'emph' ? row('Feel', sel(M.EASES, a.ease, (v) => set('ease', v))) : null,
      M.hasDir(a) ? row('Direction', sel(M.DIRS, a.dir || 'left', (v) => set('dir', v))) : null,
      a.phase === 'emph' ? row('Repeat', num(a.repeat || 1, (v, l) => !l && set('repeat', CC.clamp(Math.round(v), 1, 20)), { min: 1, max: 20 })) : null,
      a.phase === 'path' ? el('div', { class: 'grid2' }, row('→', num(a.dx || 0, (v, l) => set('dx', v, l))), row('↓', num(a.dy || 0, (v, l) => set('dy', v, l)))) : null,
      a.phase === 'path' ? el('div', { class: 'btnrow' }, [['←', -1, 0], ['→', 1, 0], ['↑', 0, -1], ['↓', 0, 1]].map(([l, x2, y2]) => btn(l + ' ' + Math.round(page.w / 4), () => { a.dx = x2 * Math.round(page.w / 4); a.dy = y2 * Math.round(page.h / 4); E.commit(); renderPanel(); }, 'small'))) : null);
  };
  const motionPanel = () => {
    const page = E.activePage(), nodes = selNodes().filter((n) => !n.locked), M = CC.Motion;
    const all = M.list(page);
    const box = el('div', {}, el('h3', {}, 'Motion'));
    if (nodes.length) {
      box.append(el('p', { class: 'hint' }, nodes.length > 1 ? `Adds the effect to all ${nodes.length} selected items, together.` : 'Hover an effect to see it move. Click to add it.'),
        seg(M.PHASES, motionPhase, (v) => { motionPhase = v; renderPanel(); }),
        el('div', { class: 'fxgrid' }, M.effectsFor(motionPhase).map(([fx, label]) => fxChip(motionPhase, fx, label, () => addAnim(nodes, motionPhase, fx)))));
      const mine = all.filter((x) => nodes.includes(x.n));
      if (mine.length) { box.append(el('h4', {}, 'Effects on the selection')); mine.forEach((x) => box.append(animCard(page, x, all))); }
    } else box.append(el('p', { class: 'hint' }, 'Click something on the slide — text, a picture, a shape, a chart or a video — then pick how it comes in, stands out, leaves or travels.'));
    box.append(el('h4', {}, `Build order on this slide (${all.length})`));
    if (!all.length) box.append(el('p', { class: 'hint' }, 'Nothing moves on this slide yet.'));
    else {
      const plan = M.plan(page), ol = el('div', { class: 'buildlist' });
      plan.steps.forEach((stp, k) => {
        if (!stp.items.length) return;
        ol.appendChild(el('div', { class: 'build-step' }, k === 0 ? 'When the slide appears' : `Click ${k}`));
        stp.items.forEach((r) => {
          const nm = r.n.name || (r.n.kind === 'text' ? r.n.text.split('\n')[0].slice(0, 24) : r.n.kind);
          ol.appendChild(el('button', { class: 'build-item ' + r.a.phase + (E.sel.has(r.n.id) ? ' on' : ''), onclick: () => { E.select(r.n.id); } },
            el('span', { class: 'bi-name' }, nm || r.n.kind), el('small', {}, `${M.label(r.a)} · ${CC.round(r.t0, 1)}–${CC.round(r.t1, 1)}s`)));
        });
      });
      box.append(ol);
    }
    box.append(el('div', { class: 'btnrow wrap' }, btn('▶ Preview slide', () => CC.Present.preview(page), 'small accent'),
      all.length ? btn('Remove all on slide', () => { page.items.forEach((n) => (n.anims = [])); E.commit(); renderPanel(); }, 'small') : null));
    const tr = M.transName(page.transition);
    box.append(el('h4', {}, 'Transition into this slide'),
      row('Style', sel(M.TRANSITIONS, tr, (v) => { page.transition = v; E.commit(); renderPanel(); })),
      el('div', { class: 'btnrow wrap' }, btn('Use on every slide', () => { E.doc.pages.forEach((p) => { p.transition = page.transition; p.transDur = page.transDur; p.transDir = page.transDir; }); E.commit(); CC.toast('Transition copied to every slide ✓'); }, 'small')));
    box.append(el('h4', {}, 'Quick motion for the whole deck'),
      el('p', { class: 'hint' }, 'Animates every slide at once — titles first, then text, then pictures and videos — and adds a transition. It replaces effects you already have.'),
      el('div', { class: 'btnrow wrap' }, [['subtle', 'Subtle'], ['lively', 'Lively'], ['bold', 'Bold'], ['glide', 'Glide']].map(([k, l]) => btn(l, async () => {
        const r = await modal('Quick motion: ' + l, el('p', { class: 'hint' }, 'This replaces the animations and transitions on every slide. ⌘Z undoes it.'), [['Cancel', null], ['Animate my deck', 'ok', 'accent']]);
        if (r !== 'ok') return;
        const c = M.autoAnimate(E.doc, k); E.commit(); renderPanel(); CC.toast(`Added ${c} effects ✓ — press ▶ Preview slide or Present.`);
      }, 'small'))));
    return box;
  };
  const motionOverlay = (ctx, page, toScr) => {
    const plan = CC.Motion.plan(page);
    if (!plan.byNode.size) return;
    ctx.save();
    ctx.font = '700 11px -apple-system, "Segoe UI", sans-serif'; ctx.textBaseline = 'middle';
    for (const n of page.items) {
      const recs = plan.byNode.get(n.id);
      if (!recs || n.hidden) continue;
      let cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      for (const r of recs) if (r.a.phase === 'path') {
        const fx = CC.Motion.PATH[r.a.fx] || CC.Motion.PATH.line;
        ctx.beginPath();
        for (let i = 0; i <= 48; i++) { const [dx, dy] = fx.at(i / 48, r.a.dx || 0, r.a.dy || 0); const [sx, sy] = toScr(cx + dx, cy + dy); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
        ctx.setLineDash([6, 4]); ctx.strokeStyle = '#ff6a3d'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
        const [ex, ey] = toScr(cx + (r.a.dx || 0), cy + (r.a.dy || 0));
        ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.fillStyle = '#ff6a3d'; ctx.fill();
        cx += r.a.dx || 0; cy += r.a.dy || 0;
      }
      const label = [...new Set(recs.map((r) => (r.step === 0 ? '▸' : String(r.step))))].join(' ');
      const [x, y] = toScr(...CC.corners(n)[0]);
      const w = ctx.measureText(label).width + 12, h = 18, bx = x - 4, by = y - h - 4;
      ctx.beginPath(); ctx.moveTo(bx + 9, by); ctx.arcTo(bx + w, by, bx + w, by + h, 9); ctx.arcTo(bx + w, by + h, bx, by + h, 9); ctx.arcTo(bx, by + h, bx, by, 9); ctx.arcTo(bx, by, bx + w, by, 9); ctx.closePath();
      ctx.fillStyle = '#ffb627'; ctx.fill();
      ctx.fillStyle = '#1a1206'; ctx.fillText(label, bx + 6, by + h / 2 + 0.5);
    }
    ctx.restore();
  };
  const movePage = (i, d) => { const j = i + d; if (j < 0 || j >= E.doc.pages.length) return; const a = E.doc.pages; [a[i], a[j]] = [a[j], a[i]]; E.commit(); };
  U.addPage = () => { const cur = E.activePage(); const p = CC.newPage(cur.w, cur.h); E.doc.pages.splice(E.doc.pages.indexOf(cur) + 1, 0, p); E.commit(); E.scrollToPage(p.id); };
  U.dupPage = (p) => { p.items.forEach((n) => { n.twin = n.twin || n.id; }); const c = CC.clone(p); c.id = CC.uid('p'); c.items.forEach((n) => (n.id = CC.uid(n.kind[0]))); E.doc.pages.splice(E.doc.pages.indexOf(p) + 1, 0, c); E.commit(); E.scrollToPage(c.id); };
  U.deletePage = (p) => {
    if (E.doc.pages.length === 1) { p.items = []; p.bg = '#ffffff'; E.commit(); return; }
    const i = E.doc.pages.indexOf(p);
    E.doc.pages.splice(i, 1); E.sel.clear(); E.page = E.doc.pages[Math.max(0, i - 1)].id; E.commit(); E.emit('select');
    CC.toast('Page deleted. ⌘Z brings it back.');
  };

  const kindIcon = (n) => ({ text: 'text', shape: 'rect', line: 'line', image: n.paint ? 'brush' : 'design', path: 'draw', chart: 'templates', video: E.doc.assets[n.asset] && E.doc.assets[n.asset].kind === 'audio' ? 'sound' : 'video' }[n.kind]);
  const layersPanel = () => {
    const p = E.activePage();
    const list = el('div', { class: 'layers' });
    [...p.items].reverse().forEach((n) => {
      const label = n.name || (n.kind === 'text' ? n.text.split('\n')[0].slice(0, 30) : n.kind === 'shape' ? (CC.SHAPES[n.shape] || {}).label || (n.shape === 'custom' ? 'Shape' : n.shape.replace('icon:', '')) : n.kind);
      const nameEl = el('span', { class: 'lname', title: 'Double-click to rename' }, label || n.kind);
      nameEl.ondblclick = async () => { const v = await U.prompt('Layer name', n.name || label); if (v != null) { n.name = v; E.commit(); } };
      const item = el('div', { class: 'layer' + (E.sel.has(n.id) ? ' on' : '') + (n.hidden ? ' hidden' : ''), draggable: true },
        icon(kindIcon(n), 15), nameEl, n.group ? el('small', { class: 'grp' }, 'group') : null,
        el('button', { class: 'ibtn mini', title: n.hidden ? 'Show' : 'Hide', onclick: (e) => { e.stopPropagation(); n.hidden = !n.hidden; E.commit(); } }, icon(n.hidden ? 'eyeoff' : 'eye', 14)),
        el('button', { class: 'ibtn mini', title: n.locked ? 'Unlock' : 'Lock', onclick: (e) => { e.stopPropagation(); n.locked = !n.locked; E.commit(); } }, icon(n.locked ? 'lock' : 'unlock', 14)));
      item.onclick = (e) => E.select(n.id, e.shiftKey || e.metaKey || e.ctrlKey);
      item.ondragstart = (e) => e.dataTransfer.setData('text/epic-layer', n.id);
      item.ondragover = (e) => { e.preventDefault(); item.classList.add('dropto'); };
      item.ondragleave = () => item.classList.remove('dropto');
      item.ondrop = (e) => {
        const id = e.dataTransfer.getData('text/epic-layer');
        const from = p.items.findIndex((x) => x.id === id), to = p.items.indexOf(n);
        if (from < 0 || from === to) return;
        const [m] = p.items.splice(from, 1); p.items.splice(to, 0, m); E.commit();
      };
      list.appendChild(item);
    });
    return el('div', {}, el('h3', {}, 'Layers'), el('p', { class: 'hint' }, 'Top of the list is in front. Drag to reorder.'),
      p.items.length ? list : el('p', { class: 'hint' }, 'This page is empty.'),
      el('div', { class: 'btnrow' }, btn('Show all', () => { p.items.forEach((n) => (n.hidden = false)); E.commit(); }, 'small'), btn('Unlock all', () => { p.items.forEach((n) => (n.locked = false)); E.commit(); }, 'small')));
  };

  let shuffleOff = 0;
  const stylesPanel = () => el('div', {}, el('h3', {}, 'Looks'),
    el('h4', {}, 'Design palette'),
    el('div', { class: 'swatches' }, E.doc.palette.map((c, i) => colorBtn(c, (v, l) => { E.doc.palette[i] = v; if (!l) { E.commit(); renderPanel(); } }))),
    el('div', { class: 'btnrow wrap' },
      btn('Recolour design with palette', () => recolour(), 'small accent'),
      btn('Palette from picture', () => paletteFromPicture(), 'small')),
    el('h4', {}, 'Palette ideas'),
    [['Ember', ['#17181d', '#ffffff', '#ff6a3d', '#ffb627', '#ff6f91', '#ffc75f']], ['Forest', ['#14281d', '#f4f1de', '#2d6a4f', '#95d5b2', '#e9c46a', '#bc6c25']], ['Ocean', ['#03045e', '#ffffff', '#0077b6', '#00b4d8', '#90e0ef', '#ffb703']], ['Sunset', ['#2b2d42', '#fff8f0', '#ef476f', '#ff9f1c', '#ffd166', '#06d6a0']], ['Clay', ['#3d2c22', '#f7f1e6', '#b08968', '#ddb892', '#7f5539', '#e6ccb2']], ['Mono', ['#111111', '#ffffff', '#444444', '#888888', '#cccccc', '#eeeeee']], ['Lacquer & gold', ['#1a1214', '#fbf3e2', '#c8102e', '#e8b04a', '#2e6b5e', '#f2c661']]]
      .map(([name, cols]) => el('button', { class: 'palette-row', onclick: () => { E.doc.palette = cols.slice(); E.commit(); renderPanel(); } }, el('span', {}, name), el('span', { class: 'mini-sw' }, cols.map((c) => el('i', { style: { background: c } }))))),
    el('h4', {}, 'Fonts for the whole design'),
    el('div', { class: 'pairs' }, CC.FONT_PAIRS.map((fp) => el('button', { class: 'pair', onclick: () => applyPair(fp) }, el('span', { style: { fontFamily: CC.R.fontFamily(fp.head.font) } }, fp.head.font), el('small', {}, 'with ' + fp.body.font)))));
  const recolour = () => {
    const pal = E.doc.palette, map = new Map(), used = U.docColors();
    const darks = pal.filter((c) => CC.luma(c) < 0.35), lights = pal.filter((c) => CC.luma(c) > 0.85), mids = pal.filter((c) => CC.luma(c) >= 0.35 && CC.luma(c) <= 0.85);
    shuffleOff++;
    used.forEach((c, i) => {
      const l = CC.luma(c);
      const group = l < 0.3 && darks.length ? darks : l > 0.88 && lights.length ? lights : mids.length ? mids : pal;
      map.set(c, group[(i + shuffleOff) % group.length]);
    });
    const m = (v) => (typeof v === 'string' && map.has(v.toLowerCase()) ? map.get(v.toLowerCase()) : v);
    for (const p of E.doc.pages) { p.bg = m(p.bg); for (const n of p.items) { if (n.fill) n.fill = m(n.fill); if (n.color) n.color = m(n.color); if (n.stroke) n.stroke = m(n.stroke); if (n.bg) n.bg = m(n.bg); } }
    E.commit(); CC.toast('Recoloured. Click again for another mix.');
  };
  const paletteFromPicture = () => {
    const n = E.selNodes().find((x) => x.kind === 'image' && x.asset);
    if (!n) return CC.toast('Select a picture first.');
    const img = CC.R.image(E.doc, n.asset);
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    const frames = [{ data: d }];
    void frames;
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 4) { const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5); const b = buckets.get(k) || [0, 0, 0, 0]; b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; buckets.set(k, b); }
    const top = [...buckets.values()].sort((a, b) => b[3] - a[3]).slice(0, 12).map((b) => CC.hex({ r: b[0] / b[3], g: b[1] / b[3], b: b[2] / b[3] }));
    const picked = [];
    for (const col of top) if (picked.every((p) => Math.abs(CC.luma(p) - CC.luma(col)) > 0.08 || CC.toHex6(p) !== CC.toHex6(col))) picked.push(col);
    picked.sort((a, b) => CC.luma(a) - CC.luma(b));
    E.doc.palette = [picked[0], picked[picked.length - 1], ...picked.slice(1, 5)].slice(0, 6);
    E.commit(); renderPanel();
  };
  U.recolour = () => recolour();
  U.applyFontPair = (fp) => applyPair(fp);
  const applyPair = (fp) => {
    for (const p of E.doc.pages) {
      const texts = p.items.filter((n) => n.kind === 'text');
      if (!texts.length) continue;
      const big = Math.max(...texts.map((t) => t.size));
      for (const t of texts) Object.assign(t, t.size >= big * 0.7 ? fp.head : fp.body);
      texts.forEach((t) => CC.R.fitText(t));
    }
    E.commit();
  };

  const DOC_LANGS = [['', 'English (default)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'], ['it', 'Italiano'], ['nl', 'Nederlands'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['other', 'Another language']];
  const checkList = () => {
    const out = [];
    E.doc.pages.forEach((p, pi) => p.items.filter((n) => n.kind === 'text' && !n.hidden).forEach((n) => out.push({ p, pi, n, is: CC.Check.issues(n) })));
    return out;
  };
  U.checkCount = () => (U.prefs.check === false ? 0 : checkList().reduce((a, t) => a + t.is.length, 0));
  const checkPanel = () => {
    const list = checkList(), bad = list.filter((t) => t.is.length);
    const count = bad.reduce((a, t) => a + t.is.length, 0);
    const sure = bad.reduce((a, t) => a + t.is.filter((i) => i.fix.length === 1 && i.kind !== 'style').length, 0);
    const st = CC.Grammar.stats(list.filter((t) => !t.n.pdf).map((t) => t.n.text).join('. '));
    const lang = (E.doc.meta && E.doc.meta.lang) || '';
    const out = el('div', {}, el('h3', {}, 'Grammar check'),
      check('Check my writing as I type', U.prefs.check, (v) => { U.prefs.check = v; savePrefs(); E.req(); renderPanel(); U.grammarBadge(); }),
      row('Written in', sel(DOC_LANGS.some((l) => l[0] === lang) ? DOC_LANGS : DOC_LANGS.concat([[lang, lang]]), lang, (v) => { E.doc.meta = E.doc.meta || {}; E.doc.meta.lang = v; CC.Check.reset(); E.commit(); E.req(); renderPanel(); })),
      el('p', { class: 'hint' }, CC.Host.has('spell') ? 'Uses EPIC\'s own grammar rules plus your computer\'s dictionary. Problems are underlined on the page: red for spelling, blue for grammar, purple for style.' : 'Uses EPIC\'s own grammar and typo rules. Problems are underlined on the page: red for spelling, blue for grammar, purple for style.'),
      st.words ? el('div', { class: 'gstats' },
        el('div', {}, el('b', {}, String(count)), el('small', {}, count === 1 ? 'thing to look at' : 'things to look at')),
        el('div', {}, el('b', {}, String(st.words)), el('small', {}, 'words')),
        el('div', {}, el('b', {}, String(st.minutes) + ' min'), el('small', {}, 'to read')),
        el('div', {}, el('b', {}, String(st.ease)), el('small', {}, st.level))) : null,
      sure ? btn(`Fix the ${sure} clear mistake${sure === 1 ? '' : 's'} for me`, () => {
        let n = 0;
        for (const t of bad) { const r = CC.Grammar.fixAll(t.n.text, t.is); if (r.n) { t.n.text = r.text; CC.R.fitText(t.n); n += r.n; } }
        E.commit(); E.emit('checks'); CC.toast(`Fixed ${n}. Press undo to take it back.`);
      }, 'wide accent', 'Fixes the mistakes that have one clear answer. Style tips are left for you.') : null);
    for (const t of bad) out.appendChild(el('div', { class: 'check-block' }, el('button', { class: 'linky', onclick: () => { E.scrollToPage(t.p.id); E.select(t.n.id); } }, `Page ${t.pi + 1}: "${t.n.text.slice(0, 40)}${t.n.text.length > 40 ? '…' : ''}"`), t.is.map((i) => issueCard(t.n, i))));
    if (!count) out.appendChild(el('p', { class: 'hint ok' }, U.prefs.check ? (st.words ? '✓ No problems found in this design.' : 'Add some text and it is checked as you type.') : 'Checking is off.'));
    return out;
  };
  U.grammarBadge = CC.debounce(() => {
    const b = $('#grammarBtn'); if (!b) return;
    const n = U.checkCount();
    b.classList.toggle('has', n > 0);
    b.querySelector('b').textContent = n ? String(n) : '✓';
    b.title = n ? `Grammar check: ${n} to look at` : 'Grammar check: no problems found';
  }, 500);

  // ---------- tools bar ----------
  const TOOLS = [['select', 'select', 'Select (V)'], ['hand', 'hand', 'Move around (H or hold Space)'], ['text', 'text', 'Text (T)'], ['rect', 'rect', 'Box (R)'], ['ellipse', 'ellipse', 'Circle (O)'], ['line', 'line', 'Line (L)'], ['arrow', 'arrow', 'Arrow (A)'], ['pen', 'pen', 'Pen (P)'], ['draw', 'draw', 'Draw (D)'], ['brush', 'brush', 'Paint brush (B)'], ['eraser', 'eraser', 'Eraser (E)'], ['bucket', 'bucket', 'Fill bucket (G)'], ['picker', 'picker', 'Colour picker (I)'], ['highlight', 'highlight', 'Highlighter'], ['cover', 'cover', 'Cover up']];
  const renderTools = () => {
    const t = $('#toolbar');
    t.innerHTML = '';
    TOOLS.forEach(([k, ic, title], i) => {
      if (i === 3 || i === 9 || i === 13) t.appendChild(el('span', { class: 'tsep' }));
      t.appendChild(el('button', { class: 'tool' + (E.tool === k ? ' on' : ''), 'data-k': k, 'aria-label': title, onclick: () => { E.setTool(k); if (['brush', 'eraser', 'bucket'].includes(k)) { U._forcePanel = 'paint'; U.showPanel('paint'); } } }, icon(ic, 20)));
    });
  };

  // ---------- menus ----------
  U.menuMore = {};   // name → [() => entries]: other files add to a menu here (2.6)
  const MENUS = {
    File: () => [
      ['New design…', () => U.newDialog(), '⌘N'], ['New document (Write)', () => CC.W && CC.W.newDoc()], ['Home', () => CC.Start.show(true)],
      ...(CC.Tabs && CC.Tabs.list.length ? [['Close this tab', () => CC.Tabs.close(CC.Tabs.active())], ...(CC.Tabs.active() && !(CC.Share && CC.Share.guest) ? [['Duplicate this tab', () => CC.Tabs.copy()]] : [])] : []), ...(CC.Tabs && CC.Tabs.canReopen() ? [['Reopen closed tab', () => CC.Tabs.reopen(), '⇧⌘T']] : []), ...(CC.Tabs && CC.Tabs.list.length > 1 ? [['Next tab', () => CC.Tabs.step(1), 'Ctrl+Tab']] : []), null,
      ['Open…', () => U.open(), '⌘O'], ['My designs…', () => CC.Save.browse()], ['Recent files…', () => CC.Docs.recent()], null,
      ['Save', () => U.save(), '⌘S'], ['Save as…', () => U.save(true), '⇧⌘S'], ['Save to the Desktop', () => U.saveToDesktop()],
      [(U.prefs.autoSave === false ? '' : '✓ ') + 'Save automatically', () => { U.prefs.autoSave = U.prefs.autoSave === false; savePrefs(); CC.toast(U.prefs.autoSave ? 'Saved designs now stay up to date by themselves.' : 'Automatic saving is off. Press ⌘S to save.'); if (U.prefs.autoSave) fileAutosave(); }],
      ...(U.path && CC.Host.kind ? [['Show this file in its folder', () => CC.Host.call('reveal', { path: U.path }).catch(() => {})]] : []), ['Document details…', () => U.details()], null,
      ['Open PDF to edit…', async () => { const f = await CC.pickFiles('.pdf'); if (f[0]) U.askPdf(f[0]); }],
      ['Open slide deck (.pptx)…', async () => { const f = await CC.pickFiles('.pptx'); if (f[0]) CC.I.pptx(f[0]).catch((e) => CC.toast(e.message)); }],
      ['Insert pictures…', async () => { const f = await CC.pickFiles('image/*', true); if (f.length) CC.I.imageFiles(f); }], null,
      ['Export / download…', () => U.exportDialog(), '⌘E'], ['Save as video document…', () => U.exportDialog('vdoc')], ['Print…', () => U.print(), '⌘P'], ['Print layout / booklet…', () => CC.Tools.printLayout()], ['Save page as template', () => U.saveTemplate()], null,
      ['Version history…', () => CC.Docs.versions()], ['Batch process files…', () => CC.Tools.batch()], ['Document info & bookmarks', () => U.showPanel('doc', true)], null,
      ['User agreement & privacy…', () => CC.Terms.show(false)],
    ],
    Edit: () => (U.mode === 'write' && CC.W ? [
      ['Undo', () => CC.W.cmd('undo'), '⌘Z'], ['Redo', () => CC.W.cmd('redo'), '⇧⌘Z'], null,
      ['Cut', () => CC.W.cmd('cut'), '⌘X'], ['Copy', () => CC.W.cmd('copy'), '⌘C'], ['Paste without formatting', () => CC.W.pastePlain(), '⇧⌘V'], ['Delete', () => CC.W.cmd('delete'), '⌫'], null,
      ['Select all', () => CC.W.cmd('selectAll'), '⌘A'], ['Find & replace…', () => CC.W.find(), '⌘F'], null,
      ['Snip part of the window…', () => CC.Snip.start()], ['Search the web…', () => CC.WebSearch.open()],
    ] : [
      ['Undo', () => E.undo(), '⌘Z'], ['Redo', () => E.redo(), '⇧⌘Z'], null,
      ['Cut', () => E.cut(), '⌘X'], ['Copy', () => E.copy(), '⌘C'], ['Paste', () => E.paste(), '⌘V'], ['Duplicate', () => E.duplicate(), '⌘D'], ['Delete', () => E.deleteSel(), '⌫'], null,
      ['Select all', () => E.selectAll(), '⌘A'], ['Select everything like this', () => CC.Extras.selectSimilar()], ['Select everything of this kind', () => E.selectSame('kind')], ['Select everything in this colour', () => E.selectSame('colour')], ['Group', () => E.group(), '⌘G'], ['Ungroup', () => E.ungroup(), '⇧⌘G'], null,
      ['Copy style', () => CC.Extras.copyStyle(), '⌥⌘C'], ['Paste style', () => CC.Extras.pasteStyle(), '⌥⌘V'], null,
      ['Snip part of the window…', () => CC.Snip.start()], ['Copy the selection as a picture', () => CC.Snip.copyNodes()], ['Search the web…', () => CC.WebSearch.open()], null,
      ['Find & replace…', () => U.findReplace(), '⌘F'], ['Edit all the words…', () => U.allWords()], ['Replace a colour everywhere…', () => CC.Extras.replaceColor()], ['Replace a font everywhere…', () => CC.Extras.replaceFont()],
    ]),
    View: () => [
      ['Command palette…', () => CC.Cmd.palette(), CC.Cmd.pretty('mod+k')], [($('#app').classList.contains('insp-closed') ? 'Show' : 'Hide') + ' the right-hand panel', () => U.setInspector($('#app').classList.contains('insp-closed'))], ['Full screen', () => CC.Cmd.toggleFullscreen(), 'F11'], [(U.prefs.view === 'night' ? '✓ ' : '') + 'Night mode', () => CC.Tools.setView(U.prefs.view === 'night' ? 'day' : 'night')], [(U.prefs.view === 'sepia' ? '✓ ' : '') + 'Sepia', () => CC.Tools.setView(U.prefs.view === 'sepia' ? 'day' : 'sepia')], [(CC.Docs.collapsed ? '' : '✓ ') + 'Page strip', () => { CC.Docs.collapsed = !CC.Docs.collapsed; CC.Docs.render(); }], null,
      ...(U.mode === 'write' && CC.WDesk
        ? [['Zoom in', () => CC.WDesk.zoom(CC.W.x.zoom + 0.1), '⌘+'], ['Zoom out', () => CC.WDesk.zoom(CC.W.x.zoom - 0.1), '⌘−'], ['Actual size', () => CC.WDesk.zoom(1), '⌘0']]
        : [['Zoom in', () => E.zoomBy(1.25), '⌘+'], ['Zoom out', () => E.zoomBy(0.8), '⌘−'], ['Fit page', () => E.zoomFitSmooth(), '⌘0'], ['Actual size', () => E.zoomTo(1), '⌘1']]), null,
      [(E.snapOn ? '✓ ' : '') + 'Smart guides & snapping', () => { E.snapOn = !E.snapOn; }],
      [(E.rulers ? '✓ ' : '') + 'Rulers & guides', () => CC.Extras.setRulers(!E.rulers), '⌘R'], ['Clear guides on this page', () => CC.Cmd.run('vw.clearguides')], ['Zoom to selection', () => E.zoomToSel(), '⌘2'], [(CC.Perf.show ? '✓ ' : '') + 'Speed meter', () => CC.Perf.toggle()],
      [(U.prefs.check ? '✓ ' : '') + 'Underline writing problems', () => { U.prefs.check = !U.prefs.check; savePrefs(); E.req(); }],
      [(U.prefs.dark ? '✓ ' : '') + 'Dark theme', () => { U.prefs.dark = !U.prefs.dark; U.prefs.followSystem = false; savePrefs(); applyTheme(); }],
      [(U.prefs.followSystem ? '✓ ' : '') + 'Follow the computer’s light or dark setting', () => U.followSystem(!U.prefs.followSystem)],
      ...[['station', 'Glass sky look'], ['rock', 'Pop-rock look'], ['classic', 'Classic look']].map(([k, l]) => [(lookNow() === k ? '✓ ' : '') + l, () => U.setLook(k)]),
      ['Language…', () => CC.T.dialog()], ['Grammar check', () => U.showPanel('check', true)], null,
      ['Present slideshow', () => CC.Present.start({}), '⌘↩'], ['Present with notes', () => CC.Present.start({ notes: true })],
    ],
    Slides: () => [
      ['Present from the start', () => CC.Present.start({}), '⌘↩'], ['Present from this slide', () => CC.Present.start({ fromCurrent: true })],
      ['Presenter view', () => CC.Present.start({ fromCurrent: true, presenter: true })], ['Rehearse timings', () => CC.Present.start({ rehearse: true })],
      ['Preview this slide', () => CC.Present.preview(E.activePage())], null,
      ['Video editor…', () => CC.Cut.open()], ['Photo editor…', () => CC.Studio.open()], ['Motion panel (animations)', () => U.showPanel('motion', true)], ['Insert video or sound…', async () => { const f = await CC.pickFiles(CC.Media.ACCEPT, true); if (f.length) CC.Media.addFiles(f); }], null,
      ['Quick motion: subtle', () => { CC.Motion.autoAnimate(E.doc, 'subtle'); E.commit(); renderPanel(); }], ['Quick motion: lively', () => { CC.Motion.autoAnimate(E.doc, 'lively'); E.commit(); renderPanel(); }],
      ['Remove every animation', () => { E.doc.pages.forEach((p) => p.items.forEach((n) => (n.anims = []))); E.commit(); renderPanel(); }], null,
      ['Add slide', () => U.addPage()], ['Duplicate slide', () => U.dupPage(E.activePage())], ['Export slideshow video…', () => U.exportDialog('video')],
    ],
    Tools: () => [
      ['Search…', () => U.showPanel('search', true), CC.Cmd.pretty('mod+shift+f')], ['Recognise text (OCR)…', () => CC.Tools.ocrDialog()], ['Summary', () => CC.Tools.summary()], ['Ask this document…', () => CC.Tools.ask()], ['Read aloud', () => CC.Tools.readAloud()], null,
      ['Add signature…', () => CC.Markup.signature()], ['Auto-detect form fields', () => CC.Markup.detect()], ['Fill in form…', () => CC.Markup.formView()], ['Redact all matches…', () => CC.Markup.redactSearch()], ['Apply redactions…', () => CC.Markup.applyRedactions()], ['Watermark…', () => CC.Markup.watermark()], ['QR code…', () => CC.QR.dialog()], null,
      ['Compare with a file…', () => CC.Tools.compare()], ['Accessibility check', () => CC.Tools.access()], ['Tables → spreadsheet…', () => CC.Tools.tables()], ['Pictures: extract & replace…', () => CC.Tools.images()], ['Compress pictures…', () => CC.Tools.compress()], null,
      ['Convert to DOCX', () => CC.Tools.toDocx()], ['Convert to XLSX', () => CC.Tools.toXlsx()], ['Keyboard shortcuts…', () => CC.Cmd.editShortcuts()],
    ],
    Arrange: () => [
      ['Bring to front', () => E.order('front'), '⇧⌘]'], ['Bring forward', () => E.order('forward'), '⌘]'], ['Send backward', () => E.order('backward'), '⌘['], ['Send to back', () => E.order('back'), '⇧⌘['], null,
      ['Align left', () => E.align('left')], ['Align centre', () => E.align('center')], ['Align right', () => E.align('right')], ['Align top', () => E.align('top')], ['Align middle', () => E.align('middle')], ['Align bottom', () => E.align('bottom')], null,
      ['Space evenly across', () => E.distribute('h')], ['Space evenly down', () => E.distribute('v')], null,
      ['Resize design…', () => CC.Extras.resizeDialog()], ['Photo grid…', () => CC.Extras.photoGrid()], ['Bulk create from a list…', () => CC.Extras.bulkCreate()], null,
      ['Add page', () => U.addPage()], ['Duplicate page', () => U.dupPage(E.activePage())], ['Delete page', () => U.deletePage(E.activePage())],
    ],
  };
  const openMenu = (name, anchor) => {
    closePop();
    if (shutMenu === name && performance.now() - shutAt < 500) { shutMenu = null; return; }
    const r = anchor.getBoundingClientRect();
    pop = el('div', { class: 'pop menu', 'data-menu': name, style: { left: r.left + 'px', top: r.bottom + 4 + 'px' } },
      (MENUS[name] ? MENUS[name]() : []).concat(...(U.menuMore[name] || []).map((f) => { const more = f(); return more.length && MENUS[name] ? [null, ...more] : more; })).map((it) => (it ? el('button', { onclick: () => { closePop(); it[1](); } }, el('span', {}, it[0]), it[2] ? el('kbd', {}, it[2]) : null) : el('hr'))));
    document.body.appendChild(pop);
  };
  const contextMenu = (e) => {
    e.preventDefault();
    closePop();
    const has = E.sel.size > 0;
    const picked = E.selNodes(), isPic = picked.some((n) => n.kind === 'image' && !n.paint && n.asset), lines = picked.filter((n) => n.kind === 'text').length;
    const pics = picked.filter((n) => n.kind === 'image' && !n.paint && n.asset && !n.locked), swap = pics.length === 1 ? pics[0] : null;
    const items = has ? [['Copy', () => E.copy()], ['Paste', () => E.paste()], ['Duplicate', () => E.duplicate()], ['Delete', () => E.deleteSel()], null,
      ['Copy as a picture', () => CC.Snip.copyNodes()], ...(isPic ? [['Crop & edit the photo…', () => CC.Photo.editNode(picked.find((n) => n.kind === 'image' && !n.paint && n.asset))]] : []), ['Copy style', () => CC.Extras.copyStyle()], ['Paste style', () => CC.Extras.pasteStyle()], ['Select everything of this kind', () => E.selectSame('kind')], ['Select everything in this colour', () => E.selectSame('colour')], ...(swap ? [['Swap picture…', () => U.replaceImage(swap)]] : []), ...(pics.length === 2 ? [['Swap these two pictures', () => E.tradePictures()]] : []), ...(isPic ? [['Remove background', () => CC.Extras.removeBackground()]] : []), ...(lines > 1 ? [['Join text lines into one box', () => CC.Extras.joinLines()]] : []), null,
      ['Bring to front', () => E.order('front')], ['Send to back', () => E.order('back')], ['Group', () => E.group()], ['Ungroup', () => E.ungroup()], ['Lock / unlock', () => { E.selNodes().forEach((n) => (n.locked = !n.locked)); E.commit(); }]]
      : [['Paste', () => E.paste()], ['Select all', () => E.selectAll()], ['Snip part of the page…', () => CC.Snip.start()], ['Add page', () => U.addPage()], ['Page settings', () => renderInspector()]];
    pop = el('div', { class: 'pop menu', style: { left: e.clientX + 'px', top: e.clientY + 'px' } }, items.map((it) => (it ? el('button', { onclick: () => { closePop(); it[1](); } }, it[0]) : el('hr'))));
    document.body.appendChild(pop);
  };

  // ---------- dialogs ----------
  // A question on top of the window. It behaves like a desktop dialog: Escape always cancels, Return presses the
  // main button, Tab stays inside it, the keys never reach the design underneath, and when it closes the cursor
  // goes back to where it was.
  const modal = (title, body, actions) => new Promise((res) => {
    const before = document.activeElement;
    let open = true;
    const close = (v) => {
      if (!open) return;
      open = false;
      document.removeEventListener('keydown', keys, true);
      m.remove();
      if (before && before !== document.body && document.contains(before) && before.focus) { try { before.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
      res(v);
    };
    const m = el('div', { class: 'modal-back', onclick: (e) => { if (e.target === m) close(null); } },
      el('div', { class: 'modal' }, el('h2', {}, title), body, el('div', { class: 'modal-actions' }, actions.map(([label, val, cls]) => btn(label, () => close(typeof val === 'function' ? val() : val), cls || '')))));
    m.closeModal = close;   // CC.shutModal() closes the dialog on top through this, so its promise always settles
    const keys = (e) => {
      if (!open) return;
      if (!m.isConnected) { open = false; document.removeEventListener('keydown', keys, true); res(null); return; }   // taken off the page by hand: settle, and let the keys go
      if (m.parentNode.lastElementChild !== m) return;            // a newer dialog on top answers first
      const t = e.target, inside = m.contains(t);
      // keys typed with the cursor in the main window (or nowhere) while the dialog is up; a picker or a tool that
      // the dialog opened on top of itself keeps its own keys
      const behind = !inside && (t === document.body || t === document.documentElement || (t.closest && !!t.closest('#app')));
      if (!inside && !behind) return;
      if (behind) {
        // nothing in the dialog has the cursor: the keys still belong to the dialog, never to the design behind it
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); close(null); }
        else if (e.key === 'Enter') { const a = m.querySelector('.modal-actions .accent'); if (a) { e.preventDefault(); a.click(); } }
        else if (e.key === 'Tab') { const f = focusables(); if (f.length) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
        else if (!e.metaKey && !e.ctrlKey) e.preventDefault();
        return;
      }
      if (e.key === 'Tab') {
        const f = focusables();
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && t === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && t === last) { e.preventDefault(); first.focus(); }
      }
    };
    const focusables = () => [...m.querySelectorAll('input,select,textarea,button,[contenteditable="true"],[tabindex]')].filter((x) => !x.disabled && x.tabIndex >= 0 && x.offsetParent !== null);
    document.addEventListener('keydown', keys, true);
    m.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { close(null); return; }
      // Return in a plain one-line box presses the main button, unless that box has its own use for the key
      if (e.key === 'Enter' && !e.defaultPrevented && open && e.target.tagName === 'INPUT' && !/^(checkbox|radio|range|color|file|button|submit)$/.test(e.target.type) && !e.target.onkeydown) {
        const a = m.querySelector('.modal-actions .accent');
        if (a) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); if (open) a.click(); }
      }
    });
    $('#modal-root').appendChild(m);
    const f = m.querySelector('input,select,textarea,button.accent');
    if (f) f.focus();
  });
  U.modal = modal;
  U.prompt = (title, value = '') => {
    const i = el('input', { class: 'wide-in', value });
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.closest('.modal').querySelector('.accent').click(); });
    return modal(title, i, [['Cancel', null], ['OK', () => i.value, 'accent']]);
  };
  U.busy = (msg) => { const b = $('#busy'); b.textContent = msg || ''; b.classList.toggle('on', !!msg); };

  U.newDialog = async () => {
    let w = 1080, h = 1080;
    const wi = num(w, (v) => (w = v)), hi = num(h, (v) => (h = v));
    const grid = el('div', { class: 'preset-grid' }, CC.PAGE_PRESETS.map((p) => el('button', { class: 'preset', onclick: (e) => { w = p.w; h = p.h; wi.value = w; hi.value = h; CC.$$('.preset').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); } },
      el('i', { style: { aspectRatio: `${p.w}/${p.h}` } }), el('b', {}, p.name), el('small', {}, `${p.w} × ${p.h}`))));
    const r = await modal('Start something new', el('div', {}, grid, el('div', { class: 'grid2' }, row('Width', wi), row('Height', hi))), [['Cancel', null], ['Text document (Write)', 'write'], ['Create design', 'ok', 'accent']]);
    if (r === 'write') return CC.W && CC.W.newDoc();
    if (r !== 'ok') return;
    U.openDoc(CC.newDoc(w, h), null);
  };

  U.askPdf = async (file) => {
    if (!CC.Host.kind) return CC.toast('Opening PDFs needs the desktop app (Mac, Windows or Linux).');
    let editable = true;
    const r = await modal(`Open "${file.name}"`, el('div', {},
      check('Make the text editable (recommended)', true, (v) => (editable = v)),
      el('p', { class: 'hint' }, 'Exact layout: each page keeps its look, with its text laid on top ready to retype. Turn the box off to keep pages exactly as they are.'),
      el('p', { class: 'hint' }, 'Text document: pulls the words out into Write mode so you can edit them like any text document (headings, paragraphs, bold).')),
    [['Cancel', null], ['Edit as text document', 'write'], ['Add to this design', 'append'], ['Edit with exact layout', 'new', 'accent']]);
    if (!r) return;
    try {
      if (r === 'write') await CC.W.fromPdf(file);
      else await CC.I.pdf(file, { editable, append: r === 'append' });
    } catch (e) { CC.toast(e.message || String(e), 5000); }
  };

  U.replaceImage = async (n) => {
    const f = await CC.pickFiles('image/*');
    if (!f[0]) return;
    const bytes = new Uint8Array(await f[0].arrayBuffer());
    const id = await CC.I.addAsset(await CC.blobToDataUrl(f[0]), f[0].name, bytes);
    U.addToLibrary(E.doc.assets[id]);
    n.asset = id; n.fit = { zoom: 1, fx: 0.5, fy: 0.5 };
    E.commit(); renderInspector();
  };

  const parseRange = CC.pageRange;
  U.exportDialog = async (fmt0 = 'png', some = false, picked = null) => {
    if (U.mode === 'write' && CC.W) return CC.W.exportDialog(fmt0);   // the document in front, not the design behind it
    const stripSel = CC.Docs && CC.Docs.sel.size > 1 ? CC.Docs.selected() : null;
    picked = picked || stripSel;
    let fmt = fmt0, which = picked ? 'picked' : some ? 'range' : E.doc.pages.length > 1 && ['pdf', 'pdfflat', 'pdfa', 'pptx', 'gif', 'video', 'vdoc'].includes(fmt0) ? 'all' : 'current', range = '1', scale = 2, quality = 92, transparent = false, delay = 1.5;
    const vopt = { editable: true };
    let comp = 'std', protect = false, upw = '', opw = '', perm = { print: true, copy: true, change: false, comment: true, forms: true };
    const body = el('div', { class: 'export' });
    const draw = () => {
      body.innerHTML = '';
      const FM = [['pdf', 'PDF', CC.Host.kind ? 'Sharp text & shapes (vector)' : 'Print quality'], ['pdfflat', 'PDF (flattened)', 'Looks the same everywhere; links, bookmarks, files'], ['pdfa', 'PDF/A (archive)', 'Long-term archive layout (2b)'],
        ['png', 'PNG picture', 'Sharp, best for graphics'], ['jpg', 'JPG picture', 'Smaller, best for photos'], ['svg', 'SVG vector', 'Scales to any size'], ['pptx', 'PPTX slides', 'Editable text + slide transitions'],
        ['docx', 'DOCX document', 'Text into a word-processor file'], ['xlsx', 'XLSX spreadsheet', 'Tables found on the pages'], ['gif', 'Animated GIF', 'Each page is a frame'],
        ['video', 'Slideshow video', 'Effects, transitions & clips (MP4 / WebM)'], ['vdoc', 'Video document', 'Pages with video that plays, in any web browser'], ['epic', 'EPIC design file', 'Open and edit later'], ['json', 'JSON', 'The whole design as readable data']];
      body.appendChild(el('div', { class: 'fmt-grid' }, FM.map(([k, l, d]) => el('button', { class: 'fmt' + (fmt === k ? ' on' : ''), onclick: () => { fmt = k; if (['pdf', 'pdfflat', 'pdfa', 'pptx', 'gif', 'video', 'vdoc', 'docx', 'xlsx'].includes(k) && which === 'current' && E.doc.pages.length > 1) which = 'all'; draw(); } }, el('b', {}, l), el('small', {}, d)))));
      if (fmt !== 'epic') {
        const opts = [['current', 'This page'], ['all', `All (${E.doc.pages.length})`], ['range', 'Choose']];
        if (picked) opts.unshift(['picked', `Selected (${picked.length})`]);
        body.appendChild(row('Pages', seg(opts, which, (v) => { which = v; draw(); })));
        if (which === 'range') body.appendChild(row('Which', el('input', { value: range, placeholder: 'e.g. 1-3, 5', oninput: (e) => (range = e.target.value) })));
      }
      if (['png', 'jpg'].includes(fmt)) body.appendChild(row('Sharpness', seg([[1, '1×'], [2, '2×'], [3, '3×'], [4, '4×']], scale, (v) => { scale = v; draw(); })));
      if (['pdfflat', 'pdfa'].includes(fmt)) body.appendChild(row('File size', seg([['best', 'Best'], ['std', 'Standard'], ['small', 'Smaller'], ['tiny', 'Smallest']], comp, (v) => { comp = v; draw(); })));
      if (fmt === 'jpg') body.appendChild(row('Quality', slider(quality, 40, 100, 1, (v) => (quality = v), (v) => v + '%')));
      if (fmt === 'png') body.appendChild(check('See-through background', transparent, (v) => (transparent = v)));
      if (fmt === 'gif') body.appendChild(row('Seconds per page', num(delay, (v) => (delay = v), { step: 0.1 })));
      if (fmt === 'pdfa') body.appendChild(el('p', { class: 'hint' }, 'PDF/A-2b layout: pages are pictures, with archive metadata' + (CC.Host.kind ? ' and the sRGB colour profile' : '') + '. Passwords and attachments are not allowed in PDF/A, so they are left out.'));
      if (['pdf', 'pdfflat'].includes(fmt)) {
        body.appendChild(check('Protect with a password', protect, (v) => { protect = v; draw(); }));
        if (protect) body.appendChild(el('div', { class: 'sub' },
          row('Open with', el('input', { type: 'password', value: upw, placeholder: 'Password to open (optional)', oninput: (e) => (upw = e.target.value) })),
          row('Owner', el('input', { type: 'password', value: opw, placeholder: 'Password to change settings', oninput: (e) => (opw = e.target.value) })),
          check('Allow printing', perm.print, (v) => (perm.print = v)), check('Allow copying text & pictures', perm.copy, (v) => (perm.copy = v)),
          check('Allow changes', perm.change, (v) => (perm.change = v)), check('Allow comments', perm.comment, (v) => (perm.comment = v)), check('Allow filling forms', perm.forms, (v) => (perm.forms = v)),
          el('p', { class: 'hint' }, 'Uses the standard 128-bit PDF password lock. Permissions are honoured by well-behaved PDF readers; the open password actually scrambles the file.')));
        if (fmt === 'pdf' && /^(win|linux)$/.test(CC.Host.kind) && (protect || E.doc.bookmarks.length)) body.appendChild(el('p', { class: 'hint warn' }, CC.Host.kind === 'win' ? 'On Windows, protection and bookmarks are written into the flattened PDF.' : 'On Linux, protection and bookmarks are written into the flattened PDF.'));
      }
      if (fmt === 'vdoc') body.appendChild(CC.VDoc.options(vopt));
      if (fmt === 'video') body.appendChild(el('p', { class: 'hint' }, 'Plays the show by itself in real time and records it with sound: every effect, transition and video clip. Slides that move "on click" wait their own time (Slides panel → After).'));
    };
    draw();
    const go = await modal('Export', body, [['Cancel', null], ['Export', 'go', 'accent']]);
    if (!go) return;
    if (protect && !upw && !opw) return CC.toast('Type at least one password, or untick "Protect".');
    const pages = fmt === 'epic' ? E.doc.pages : which === 'picked' ? picked : which === 'current' ? [E.activePage()] : which === 'all' ? E.doc.pages : parseRange(range, E.doc.pages.length).map((i) => E.doc.pages[i]);
    if (!pages.length) return CC.toast('No pages picked.');
    const base = CC.safeName(E.doc.title);
    if (fmt === 'vdoc') {
      U.busy('Making the video document…');
      try { const s = await CC.VDoc.save(E.doc, pages, vopt); if (s) CC.toast('Video document saved ✓ — it opens in any web browser.', 5000); } catch (e) { console.error(e); CC.toast('Could not make the video document: ' + (e.message || e), 6000); } finally { U.busy(null); }
      return;
    }
    if (fmt === 'video') {
      try { const s = await CC.Present.record(pages.filter((p) => !p.skip).length ? pages.filter((p) => !p.skip) : pages); if (s) CC.toast('Video saved ✓'); } catch (e) { console.error(e); CC.toast('Video export failed: ' + (e.message || e), 6000); }
      return;
    }
    U.busy('Exporting…');
    try {
      let saved;
      const C = { best: [3, 0.95], std: [2, 0.88], small: [1.5, 0.72], tiny: [1, 0.55] }[comp];
      const pdfOpts = { scale: C[0], quality: C[1], userPassword: protect ? upw : '', ownerPassword: protect ? opw : '', permissions: perm };
      if (fmt === 'png' || fmt === 'jpg') {
        const files = [];
        for (const p of pages) files.push({ name: `${base}${pages.length > 1 ? '-' + (E.doc.pages.indexOf(p) + 1) : ''}.${fmt}`, data: await CC.X.pageImage(E.doc, p, fmt, scale, quality / 100, transparent), mime: 'image/' + (fmt === 'jpg' ? 'jpeg' : 'png') });
        saved = await CC.saveMany(`${base}-pages.zip`, files);
      } else if (fmt === 'svg') {
        const files = [];
        for (const p of pages) files.push({ name: `${base}${pages.length > 1 ? '-' + (E.doc.pages.indexOf(p) + 1) : ''}.svg`, data: CC.utf8(await CC.X.svg(E.doc, p)), mime: 'image/svg+xml' });
        saved = await CC.saveMany(`${base}-svg.zip`, files);
      } else if (fmt === 'pdf') saved = await CC.saveOut(base + '.pdf', await CC.X.pdfData(E.doc, pages, pdfOpts), 'application/pdf');
      else if (fmt === 'pdfflat') saved = await CC.saveOut(base + '.pdf', await CC.X.pdfData(E.doc, pages, Object.assign(pdfOpts, { flat: true })), 'application/pdf');
      else if (fmt === 'pdfa') saved = await CC.saveOut(base + ' (PDF-A).pdf', await CC.X.pdfData(E.doc, pages, { flat: true, pdfa: true, scale: C[0], quality: C[1] }), 'application/pdf');
      else if (fmt === 'pptx') saved = await CC.saveOut(base + '.pptx', await CC.X.pptx(E.doc, pages), 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
      else if (fmt === 'docx') saved = await CC.Tools.toDocx(pages);
      else if (fmt === 'xlsx') saved = await CC.Tools.toXlsx(pages);
      else if (fmt === 'gif') saved = await CC.saveOut(base + '.gif', await CC.X.gif(E.doc, pages, 900, delay * 1000), 'image/gif');
      else if (fmt === 'epic') saved = await U.save(true);
      else if (fmt === 'json') saved = await CC.saveOut(base + '.json', JSON.stringify(JSON.parse(CC.X.designFile(Object.assign({}, E.doc, { pages }))), null, 2), 'application/json');
      if (saved) CC.toast('Exported ✓');
    } catch (e) { console.error(e); CC.toast('Export failed: ' + (e.message || e), 6000); } finally { U.busy(null); }
  };

  U.print = async () => {
    if (U.mode === 'write' && CC.W) return CC.W.print();
    if (CC.Host.kind) {
      const html = await CC.X.vectorHtml(E.doc, E.doc.pages);
      return CC.Host.call('print', { html, pages: E.doc.pages.map((p) => ({ w: p.w, h: p.h })) }).catch((e) => CC.toast(e.message));
    }
    const html = await CC.X.vectorHtml(E.doc, E.doc.pages);
    const w = window.open('', '_blank');
    if (!w) return CC.toast('Allow pop-ups to print.');
    w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400);
  };

  U.findReplace = async () => {
    const f = el('input', { class: 'wide-in', placeholder: 'Find' }), r = el('input', { class: 'wide-in', placeholder: 'Replace with' });
    let mc = false;
    const res = await modal('Find & replace', el('div', {}, f, r, check('Match capitals', false, (v) => (mc = v))), [['Cancel', null], ['Replace all', 'all', 'accent']]);
    if (res !== 'all' || !f.value) return;
    const re = new RegExp(f.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mc ? 'g' : 'gi');
    let count = 0;   // (the replacement goes in as typed: '$&', '$1' or '$$' are not patterns here)
    for (const p of E.doc.pages) for (const n of p.items) if (n.kind === 'text' && re.test(n.text)) { re.lastIndex = 0; count += (n.text.match(re) || []).length; n.text = n.text.replace(re, () => r.value); CC.R.fitText(n); }
    E.commit(); CC.toast(`Replaced ${count} time${count === 1 ? '' : 's'}.`);
  };

  // every piece of text of the design in one list, page by page: retype what you like, and it all goes in as one step
  U.allWords = async () => {
    if (E.editing) E.stopEdit(); else E.commit();
    const doc = E.doc, rows = [];
    const list = el('div', { class: 'words-list' });
    doc.pages.forEach((p, i) => {
      const its = p.items.filter((n) => n.kind === 'text' && !n.hidden).map((n, k) => [n, k]).sort((a, b) => a[0].y - b[0].y || a[0].x - b[0].x || a[1] - b[1]);
      if (!its.length) return;
      list.append(el('h3', {}, el('span', {}, 'Page'), el('span', { class: 'no-t' }, ` ${i + 1}${p.name ? ' · ' + p.name : ''}`)));
      for (const [n] of its) {
        const t = el('textarea', { class: 'no-t', rows: Math.min(6, n.text.split('\n').length + (n.text.length > 90 ? 1 : 0)), disabled: n.locked, title: n.locked ? 'Locked' : '' });
        t.value = n.text; list.append(t); rows.push({ id: n.id, page: p.id, t, was: t.value });
      }
    });
    if (!rows.length) return CC.toast('There are no words in this design yet.');
    if (await modal('Edit all the words', list, [['Cancel', null], ['Change them', 'ok', 'accent']]) !== 'ok') return;
    if (E.doc !== doc) return;
    let count = 0;   // found again by name: someone else may have moved or removed one meanwhile
    for (const r of rows) {
      if (r.t.value === r.was) continue;
      const f = E.findNode(r.id); if (!f || f.node.locked) continue;
      f.node.text = r.t.value; CC.R.fitText(f.node); count++;
    }
    if (count) { E.commit(); renderInspector(); }
    CC.toast(`Changed ${count} of ${rows.length}.`);
  };

  // ---------- files ----------
  const setTitleBar = () => { document.title = `${E.doc.title}${U.dirty ? ' •' : ''} — EPIC PDF`; if (CC.Feel) CC.Feel.tellTitle(); showSaveState(); if (CC.Tabs) CC.Tabs.soon(); };
  // the little note beside the Save button: where this design lives and whether it is up to date
  let saveNote = '';
  const showSaveState = (note) => {
    if (note !== undefined) saveNote = note;
    const box = $('#saveState');
    if (!box) return;
    let text, tip;
    if (U.mode === 'write') { text = ''; tip = ''; }
    else if (saveNote) { text = saveNote; tip = U.path || ''; }
    else if (!CC.Host.kind) { text = U.dirty ? 'Edited' : ''; tip = 'Save downloads a copy of this design'; }
    else if (!U.path) { text = 'Not saved yet'; tip = 'Press Save to give this design a name and a place'; }
    else if (U.dirty) { text = 'Edited'; tip = U.path; }
    else { text = 'Saved · ' + CC.Save.whereIs(U.path); tip = U.path; }
    box.textContent = text; box.title = tip;
    box.classList.toggle('warn', text === 'Not saved yet' || /Could/.test(text));
  };
  U.showSaveState = showSaveState;
  U.openDoc = async (doc, path, o) => {
    CC.validateDoc(doc);
    await CC.I.loadDocFonts(doc);
    if (CC.Tabs) CC.Tabs.beforeOpen('design', o);   // what is open now steps aside onto its own tab
    E.setDoc(doc);
    U.path = path; U.dirty = false;
    E.hits = null; CC.Docs.sel.clear();
    if (path) CC.Docs.remember(doc.title + '.epic', path);
    $('#title').value = doc.title;
    U.setMode('design');
    CC.Docs.render();
    setTitleBar(); renderPanel(); renderInspector();
    autosave();
  };
  // A design coming back from its tab (tabs.js): the same design object, with its undo steps, page and view.
  U.unpark = async (p) => {
    if (!p.hist) { CC.validateDoc(p.doc); await CC.I.loadDocFonts(p.doc); }
    E.setDoc(p.doc, !!p.view);
    if (p.hist) E.hist = p.hist;
    if (p.page && E.pageById(p.page)) E.page = p.page;
    if (p.view) E.setView(p.view);
    U.path = p.path || null; U.dirty = !!p.dirty; saveNote = '';
    E.hits = null; CC.Docs.sel.clear();
    $('#title').value = p.doc.title;
    CC.Docs.render();
    setTitleBar(); renderPanel(); renderInspector();
    E.emit('select'); E.req();
  };
  U.openDesignFile = async (file) => {
    const doc = JSON.parse(await file.text());
    if (doc.format === 'epic-pdf-writer' || doc.format === 'kristals-canvas-writer') return CC.W.load(doc, /\.(epic|kristal)$/i.test(file.path || '') ? file.path : null);
    await U.openDoc(doc, /\.(epic|kristal)$/i.test(file.path || '') ? file.path : null);
  };
  U.open = async () => {
    const f = await CC.Save.pickToOpen();
    if (f.length) await CC.I.files(f);
  };
  // Save: straight to the design's file if it has one. Otherwise (and for Save as) ask for a name and a place.
  let saving = false, lastSnap = 0;
  const keepVersion = (label) => { lastSnap = Date.now(); CC.Docs.snapshot(label).catch(() => {}); };
  U.save = async (as) => {
    if (U.mode === 'write') return CC.W.save(as);
    if (saving) return null;
    saving = true;
    // A save takes a moment, and another tab can come to the front meanwhile: the file, the saved mark and the
    // name all go to the design this save started with (d), and edits made while it ran stay unsaved.
    const d = E.doc, tab = CC.Tabs && CC.Tabs.live.design, here = () => E.doc === d || !!(tab && CC.Tabs.live.design === tab);
    try {
      if (!as && U.path && CC.Host.kind) {
        const n = U.edits, to = U.path;
        showSaveState('Saving…');
        await CC.Save.toPath(to, CC.X.designFile(d));
        if (here()) { if (U.edits === n) U.dirty = false; setTitleBar(); keepVersion('Saved'); }
        showSaveState('');
        CC.toast(`Saved ✓  ${CC.Save.fileName(to)} · ${CC.Save.whereIs(to)}`);
        return to;
      }
      const r = await CC.Save.ask({ heading: as ? 'Save as' : 'Save', name: E.doc.title, formats: [
        { key: 'epic', label: 'EPIC design (.epic)', hint: 'Keeps everything editable. Open it again any time.' },
        { key: 'pdf', label: 'PDF (.pdf)', hint: 'A finished copy to send or print.' }] });
      if (!r) return null;
      if (!here()) { CC.toast('Not saved: another design came to the front.'); return null; }
      if (r.fmt === 'pdf') {
        U.busy('Making the PDF…');
        let path;
        try { path = await CC.Save.put({ name: r.name + '.pdf', data: await CC.X.pdfData(d, d.pages, { scale: 2, quality: 0.88 }), place: r.place, mime: 'application/pdf' }); } finally { U.busy(null); }
        if (path) CC.toast(`PDF saved ✓  ${CC.Save.fileName(path)}${CC.Host.kind ? ' · ' + CC.Save.whereIs(path) : ''}`, 4000);
        return path;
      }
      if (r.name && r.name !== E.doc.title) { E.doc.title = r.name; $('#title').value = r.name; E.commit(); }
      const name = r.name + '.epic', n = U.edits;
      const path = await CC.Save.put({ name, data: CC.X.designFile(d), place: r.place, mime: 'application/json' });
      if (!path) return null;
      if (!here()) { CC.toast('Saved ✓  ' + CC.Save.fileName(path)); return path; }   // its tab stays marked as changed, so nothing is lost
      if (CC.Host.kind) { U.path = path; CC.Docs.remember(CC.Save.fileName(path), path); }
      if (U.edits === n) U.dirty = false;
      showSaveState(''); setTitleBar();
      keepVersion('Saved');
      autosave();
      CC.toast(CC.Host.kind ? `Saved ✓  ${CC.Save.fileName(path)} · ${CC.Save.whereIs(path)}` : 'Saved ✓', 4000);
      return path;
    } catch (e) { showSaveState('Could not save'); CC.toast('Could not save: ' + e.message, 6000); return null; } finally { saving = false; }
  };
  // one click: this design onto the Desktop (it becomes the design's file if it had none)
  U.saveToDesktop = async () => {
    if (U.mode === 'write') return CC.W.save(true);
    if (!CC.Host.kind) return U.save(true);
    const pl = await CC.Save.places();
    if (U.path && pl && U.path.replace(/[\\/][^\\/]*$/, '') === pl.desktop) return U.save();   // it already lives on the Desktop
    try {
      const path = await CC.Save.put({ name: CC.safeName(E.doc.title) + '.epic', data: CC.X.designFile(E.doc), place: 'desktop', mime: 'application/json' });
      if (!path) return null;
      if (!U.path) { U.path = path; U.dirty = false; CC.Docs.remember(CC.Save.fileName(path), path); }
      showSaveState(''); setTitleBar();
      CC.toast(`Saved to the Desktop ✓  ${CC.Save.fileName(path)}`, 4000);
      return path;
    } catch (e) { CC.toast('Could not save: ' + e.message, 6000); return null; }
  };
  // Keep the design's file up to date by itself, a moment after each change.
  const fileAutosave = CC.debounce(async () => {
    if (U.prefs.autoSave === false || !U.path || !U.dirty || U.mode !== 'design' || !CC.Host.kind || saving) return;
    if (E.drag || E.editing) return fileAutosave();   // wait until the hand is off the page
    saving = true;
    const path = U.path;
    try {
      showSaveState('Saving…');
      await CC.Save.toPath(path, CC.X.designFile(E.doc));
      if (U.path === path) { U.dirty = false; showSaveState(''); setTitleBar(); }
      if (Date.now() - lastSnap > 600000) keepVersion('Auto (saved by itself)');
    } catch (e) { showSaveState('Could not save'); } finally { saving = false; }
  }, 2500);
  U.fileAutosave = fileAutosave;
  // Autosave: big clips are stored once on their own, so typing doesn't re-save a whole video.
  const storedAssets = new Set();
  // A design as text for a safety copy; its big pictures are stored once each under their own names.
  // `alive` (optional) is asked before each picture: when it says no, the design has left (its tab was switched away
  // or closed while this copy was being made) and the work stops; the answer then has `stale` set.
  const pack = async (d, alive) => {
    const assets = {}, big = [];
    for (const [id, a] of Object.entries(d.assets || {})) {
      if (a.src && a.src.length > 2e4) {   // pictures are stored once each, so this safety copy stays small and quick
        if (alive && !alive()) return { json: null, big, stale: true };
        if (!storedAssets.has(id)) { await CC.store.set('asset:' + id, a.src); storedAssets.add(id); }
        assets[id] = Object.assign({}, a, { src: null, stored: true }); big.push(id);
      } else assets[id] = a;
    }
    if (alive && !alive()) return { json: null, big, stale: true };
    return { json: JSON.stringify(Object.assign({}, d, { assets })), big };
  };
  const unpack = async (json) => {
    const d = JSON.parse(json);
    for (const [id, x] of Object.entries(d.assets || {})) if (x.stored) { x.src = await CC.store.get('asset:' + id); delete x.stored; if (x.src) storedAssets.add(id); else delete d.assets[id]; }
    return d;
  };
  // Which stored pictures each safety copy needs ('live' is the design in the editor, 'tab:<id>' a parked one).
  // A picture is dropped from the storage only when no copy needs it any more.
  const assetUse = new Map();
  const useAssets = (name, ids) => {
    const before = assetUse.get(name) || [];
    if (ids) assetUse.set(name, ids); else assetUse.delete(name);
    const all = new Set();
    for (const l of assetUse.values()) for (const id of l) all.add(id);
    for (const id of before) if (!all.has(id)) { CC.store.del('asset:' + id); storedAssets.delete(id); }
  };
  // Stored pictures that no safety copy names are taken out again (a copy that was given up half-way leaves some).
  const sweepAssets = (ids) => {
    const all = new Set();
    for (const l of assetUse.values()) for (const id of l) all.add(id);
    for (const id of ids) if (!all.has(id) && storedAssets.has(id)) { CC.store.del('asset:' + id); storedAssets.delete(id); }
  };
  U.safety = { pack, unpack, use: useAssets, sweep: sweepAssets };
  // The safety copy of the design in the editor. Copies are made strictly one after another, and each is of the design
  // that is in the editor when its turn comes: an older, slower copy can then never land on top of a newer one (it
  // used to be possible when a tab was switched while the pictures of a big PDF were still being stored).
  let autoRun = Promise.resolve();
  U.saveAuto = () => (autoRun = autoRun.then(async () => {
    const d = E.doc;
    if (!d) return;
    const path = U.path;
    const { json, big, stale } = await pack(d, () => E.doc === d);
    if (stale) { sweepAssets(big); return; }   // the design left the editor meanwhile; its tab keeps its own copy
    await CC.store.set('autosave', { doc: json, path, t: Date.now() });
    if (E.doc !== d) { sweepAssets(big); return; }
    useAssets('live', big);
    CC.store.set('autosave-assets', big);
  }).catch((e) => console.warn('autosave', e)));
  const autosave = CC.debounce(() => { U.saveAuto(); }, 1200);
  const savePrefs = () => CC.store.set('prefs', U.prefs);
  // Three looks: 'station' (the space office, the one the app arrives in), 'rock' (pop-rock) and 'classic'.
  const lookNow = () => (U.prefs.look === 'rock' || U.prefs.look === 'classic' ? U.prefs.look : 'station');
  const applyTheme = () => {
    const c = document.documentElement.classList, k = lookNow();
    c.toggle('dark', !!U.prefs.dark); c.toggle('rock', k === 'rock'); c.toggle('station', k === 'station');
    if (CC.Feel && themeTold) CC.Feel.look();
    if (CC.Sheet && CC.Sheet.restyle) CC.Sheet.restyle();
  };
  U.setLook = (k) => { U.prefs.look = k; savePrefs(); applyTheme(); if (E.doc) E.zoomFit(true); };
  U.lookNow = lookNow;
  let themeTold = false;
  // Night or day from the computer's own setting (2.6), only when switched on. The desktop app is asked (its window
  // takes the editor's look, so the page cannot tell by itself) and says when the setting changes; a plain browser
  // uses the media query and its change event. Nothing runs on a timer.
  let sysMq = null;
  const systemDark = async () => {
    if (CC.Host.kind) { try { return !!(await CC.Host.call('systemDark', {})); } catch (e) { /* older desktop app */ } }
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  };
  U.syncSystemLook = async () => {
    if (!U.prefs.followSystem) return;
    const d = await systemDark();
    if (U.prefs.followSystem && d !== !!U.prefs.dark) { U.prefs.dark = d; savePrefs(); applyTheme(); }
  };
  U.followSystem = (on, quiet) => {
    if (!!U.prefs.followSystem !== !!on) { U.prefs.followSystem = !!on; savePrefs(); }
    if (!CC.Host.kind && window.matchMedia) {
      if (on && !sysMq) { sysMq = matchMedia('(prefers-color-scheme: dark)'); sysMq.addEventListener('change', U.syncSystemLook); }
      if (!on && sysMq) { sysMq.removeEventListener('change', U.syncSystemLook); sysMq = null; }
    }
    if (on) U.syncSystemLook();
    if (!quiet) CC.toast(on ? 'Night or day now follows the computer’s own setting.' : 'Night or day is now set here only (View ▸ Dark theme).');
  };   // the window is told about the look once it is ready, and at every change after that

  // ---------- modes ----------
  U.mode = 'design';
  U.setMode = (m) => {
    U.mode = m;
    showSaveState();
    $('#app').classList.toggle('write-mode', m === 'write');
    CC.$$('#modeSwitch button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    if (m === 'write' && CC.W) CC.W.show(); else { E.req(); if (E.doc) $('#title').value = E.doc.title || ''; }   // the name box shows the design's name again, not the document's
    if (CC.Tabs) CC.Tabs.onMode(m);
  };

  // ---------- keyboard ----------
  const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
  const onKey = (e) => {
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
    if (document.querySelector('.pal-back')) { if (e.key === 'Escape' && CC.Cmd.closePalette) { e.preventDefault(); CC.Cmd.closePalette(); } return; }
    if (mod && k === 'k' && !(U.mode === 'write' && e.shiftKey)) { e.preventDefault(); CC.Cmd.palette(); return; }
    if (k === 'f11' || (mod && e.ctrlKey && e.metaKey && k === 'f')) { e.preventDefault(); CC.Cmd.toggleFullscreen(); return; }
    if (CC.Present.active()) return;
    if (e.ctrlKey && k === 'tab' && CC.Tabs && !(CC.Cut && CC.Cut.isOpen()) && !(CC.Studio && CC.Studio.isOpen()) && !document.querySelector('.modal-back,.home-back,.terms-back')) { e.preventDefault(); CC.Tabs.step(e.shiftKey ? -1 : 1); return; }
    if (CC.Cmd.handleKey(e)) return;
    if (mod && e.shiftKey && k === 't' && CC.Tabs && CC.Tabs.canReopen() && !document.querySelector('.modal-back,.terms-back')) { e.preventDefault(); CC.Tabs.reopen(); return; }
    if (mod && k === 's') { e.preventDefault(); U.save(e.shiftKey); return; }
    if (mod && k === 'o') { e.preventDefault(); U.open(); return; }
    if (mod && k === 'n') { e.preventDefault(); U.newDialog(); return; }
    if (mod && k === 'p') { e.preventDefault(); U.mode === 'write' ? CC.W.print() : U.print(); return; }
    if (U.mode === 'write' || typing(e)) return;
    if (mod && k === 'e') { e.preventDefault(); U.exportDialog(); return; }
    if (mod && k === 'enter') { e.preventDefault(); CC.Present.start({}); return; }
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? E.redo() : E.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); E.redo(); return; }
    if (mod && k === 'd') { e.preventDefault(); E.duplicate(); return; }
    if (mod && k === 'a') { e.preventDefault(); E.selectAll(); return; }
    if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? E.ungroup() : E.group(); return; }
    if (mod && k === 'f') { e.preventDefault(); if (e.shiftKey) U.findReplace(); else U.showPanel('search', true); return; }
    if (mod && (k === '=' || k === '+')) { e.preventDefault(); E.zoomBy(1.25); return; }
    if (mod && k === '-') { e.preventDefault(); E.zoomBy(0.8); return; }
    if (mod && k === '0') { e.preventDefault(); E.zoomFitSmooth(); return; }
    if (mod && k === '1') { e.preventDefault(); E.zoomTo(1); return; }
    if (mod && k === ']') { e.preventDefault(); E.order(e.shiftKey ? 'front' : 'forward'); return; }
    if (mod && k === '[') { e.preventDefault(); E.order(e.shiftKey ? 'back' : 'backward'); return; }
    if (mod && ['b', 'i', 'u'].includes(k)) {
      const t = E.selNodes().filter((n) => n.kind === 'text');
      if (t.length) { e.preventDefault(); t.forEach((n) => { if (k === 'b') n.weight = n.weight >= 600 ? 400 : 700; if (k === 'i') n.italic = !n.italic; if (k === 'u') n.underline = !n.underline; }); E.commit(); renderInspector(); }
      return;
    }
    if (mod) return;
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); E.deleteSel(); return; }
    if (k === 'escape') { if (E.pen) E.penFinish(false); else if (E.pathEdit) { E.pathEdit = null; E.req(); } else if (E.tool !== 'select') E.setTool('select'); else E.clearSel(); return; }
    if (k === 'enter') { if (E.pen) { E.penFinish(false); return; } const s = E.selNodes(); if (s.length === 1 && s[0].kind === 'text') { e.preventDefault(); E.startEdit(s[0].id); } return; }
    if (k.startsWith('arrow')) { e.preventDefault(); const d = e.shiftKey ? 10 : 1; E.nudge(k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0); return; }
    if (k === ' ') { if (!E.spaceDown) { E.spaceDown = true; E.canvas.style.cursor = 'grab'; } e.preventDefault(); return; }
    const map = { v: 'select', h: 'hand', t: 'text', r: 'rect', o: 'ellipse', l: 'line', a: 'arrow', p: 'pen', d: 'draw', b: 'brush', e: 'eraser', g: 'bucket', i: 'picker' };
    if (map[k]) { E.setTool(map[k]); if (['brush', 'eraser', 'bucket'].includes(map[k]) && curPanel !== 'paint') { U._forcePanel = 'paint'; U.showPanel('paint'); } }
    if (k === '[' || k === ']') { E.paint.size = CC.clamp(Math.round(E.paint.size * (k === ']' ? 1.2 : 0.83)), 1, 300); E.req(); }
  };

  // ---------- quick actions (always on screen, also in full screen) ----------
  // (Until 2.11 a floating bar sat over the page here. Everything on it has a home of its own: page buttons and
  // the page count in the strip under the page, Undo, Redo, Present and Export in the top bar, Search in the rail,
  // Sign in the Make menu, every tool by name under ⌘K and on the Home screen, full screen in the View menu.)

  U.registerCommands = () => {
    const C = CC.Cmd, D = CC.Docs, T = CC.Tools, M = CC.Markup, d = () => U.mode === 'design';
    const pg = 'Pages', dc = 'Document', mk = 'Markup & forms', tl = 'Tools', vw = 'View', fl = 'File';
    C.add(
      { id: 'page.add', label: 'Add page', group: pg, run: () => D.add(), key: 'alt+n', when: d },
      { id: 'page.dup', label: 'Duplicate page(s)', group: pg, run: () => D.duplicate(), when: d },
      { id: 'page.del', label: 'Delete page(s)', group: pg, run: () => D.remove(), key: 'mod+alt+backspace', when: d },
      { id: 'page.rot', label: 'Rotate page(s) right', group: pg, run: () => D.rotate(90), key: 'mod+alt+r', when: d },
      { id: 'page.rotl', label: 'Rotate page(s) left', group: pg, run: () => D.rotate(-90), when: d },
      { id: 'page.next', label: 'Next page', group: pg, run: () => { const ps = E.doc.pages, i = ps.indexOf(E.activePage()); if (i < ps.length - 1) E.scrollToPage(ps[i + 1].id); }, key: 'pagedown', when: d },
      { id: 'page.prev', label: 'Previous page', group: pg, run: () => { const ps = E.doc.pages, i = ps.indexOf(E.activePage()); if (i > 0) E.scrollToPage(ps[i - 1].id); }, key: 'pageup', when: d },
      { id: 'page.insert', label: 'Insert pages from files (merge)…', group: pg, run: () => D.insertFiles('after'), words: 'merge combine', when: d },
      { id: 'page.extract', label: 'Extract pages…', group: pg, run: D.extract, when: d },
      { id: 'page.split', label: 'Split into several PDFs…', group: pg, run: D.split, when: d },
      { id: 'page.crop', label: 'Crop page(s)…', group: pg, run: D.crop, when: d },
      { id: 'page.reverse', label: 'Reverse page order', group: pg, run: D.reverse, when: d },
      { id: 'ed.samekind', label: 'Select everything of this kind', group: 'Edit', run: () => E.selectSame('kind'), when: d },
      { id: 'ed.samecolour', label: 'Select everything in this colour', group: 'Edit', run: () => E.selectSame('colour'), when: d },
      { id: 'ed.allwords', label: 'Edit all the words…', group: 'Edit', run: () => U.allWords(), when: d },
      { id: 'ed.trade', label: 'Swap these two pictures', group: 'Edit', run: () => { if (!E.tradePictures()) CC.toast('Pick two pictures first.'); }, when: d },
      { id: 'page.selall', label: 'Select all pages', group: pg, run: D.selectAll, when: d },
      { id: 'page.dupes', label: 'Find duplicate pages', group: pg, run: D.findDuplicates, when: d },
      { id: 'page.bg', label: 'Page background picture…', group: pg, run: D.background, when: d },
      { id: 'doc.hf', label: 'Header, footer & page numbers…', group: dc, run: () => D.headerFooter(), when: d },
      { id: 'doc.bates', label: 'Bates numbering…', group: dc, run: () => D.headerFooter(true), when: d },
      { id: 'doc.toc', label: 'Make a table of contents page', group: dc, run: D.toc, when: d },
      { id: 'doc.bm', label: 'Bookmark this page', group: dc, run: () => D.addBookmark(), key: 'mod+shift+b', when: d },
      { id: 'doc.bmauto', label: 'Bookmarks: one per page', group: dc, run: D.autoBookmarks, when: d },
      { id: 'doc.panel', label: 'Document info, bookmarks & attachments', group: dc, run: () => U.showPanel('doc', true), when: d },
      { id: 'doc.versions', label: 'Version history…', group: dc, run: D.versions },
      { id: 'doc.recent', label: 'Recent files…', group: fl, run: D.recent },
      { id: 'mk.sign', label: 'Add signature…', group: mk, run: () => M.signature(), key: 'mod+alt+s', when: d },
      { id: 'mk.detect', label: 'Auto-detect form fields', group: mk, run: () => M.detect(), when: d },
      { id: 'mk.fill', label: 'Fill in form…', group: mk, run: M.formView, when: d },
      { id: 'mk.text', label: 'Add form text box', group: mk, run: () => M.addField('text'), when: d },
      { id: 'mk.check', label: 'Add form checkbox', group: mk, run: () => M.addField('check'), when: d },
      { id: 'mk.radio', label: 'Add form choice (radio)', group: mk, run: () => M.addField('radio'), when: d },
      { id: 'mk.select', label: 'Add form dropdown', group: mk, run: () => M.addField('select'), when: d },
      { id: 'mk.signfield', label: 'Add signature field', group: mk, run: () => M.addField('sign'), when: d },
      { id: 'mk.redact', label: 'Redact: mark area', group: mk, run: () => E.setTool('redact'), when: d },
      { id: 'mk.redactfind', label: 'Redact all matches…', group: mk, run: M.redactSearch, when: d },
      { id: 'mk.redactapply', label: 'Apply redactions…', group: mk, run: M.applyRedactions, when: d },
      { id: 'mk.flatten', label: 'Flatten page(s)…', group: mk, run: () => M.flatten(), when: d },
      { id: 'mk.wm', label: 'Watermark…', group: mk, run: M.watermark, when: d },
      { id: 'mk.stamp', label: 'Stamp: APPROVED', group: mk, run: () => M.stamp('APPROVED', '#2c9a5b'), when: d },
      { id: 'mk.measure', label: 'Measure distance', group: mk, run: () => E.setTool('measure'), when: d },
      { id: 'mk.area', label: 'Measure area', group: mk, run: () => E.setTool('area'), when: d },
      { id: 'mk.hl', label: 'Highlight', group: mk, run: () => E.setTool('highlight'), when: d },
      { id: 'mk.ul', label: 'Underline (mark)', group: mk, run: () => E.setTool('uline'), when: d },
      { id: 'mk.st', label: 'Strike out (mark)', group: mk, run: () => E.setTool('strike'), when: d },
      { id: 'mk.note', label: 'Sticky note', group: mk, run: () => E.setTool('note'), when: d },
      { id: 'tl.search', label: 'Search the document', group: tl, run: () => U.showPanel('search', true) },
      { id: 'tl.ocr', label: 'Recognise text (OCR)…', group: tl, run: T.ocrDialog, when: d },
      { id: 'tl.sum', label: 'Summary of this document', group: tl, run: T.summary, when: d },
      { id: 'tl.ask', label: 'Ask this document…', group: tl, run: T.ask, key: 'mod+shift+a', when: d },
      { id: 'tl.read', label: 'Read aloud', group: tl, run: T.readAloud, when: d },
      { id: 'tl.stopread', label: 'Stop reading aloud', group: tl, run: T.stopReading },
      { id: 'tl.compare', label: 'Compare with another file…', group: tl, run: T.compare, when: d },
      { id: 'tl.access', label: 'Accessibility check', group: tl, run: T.access, when: d },
      { id: 'tl.tables', label: 'Find tables → spreadsheet…', group: tl, run: T.tables, when: d },
      { id: 'tl.images', label: 'Pictures: extract & replace…', group: tl, run: T.images, when: d },
      { id: 'tl.compress', label: 'Compress pictures…', group: tl, run: T.compress, when: d },
      { id: 'tl.docx', label: 'Convert to DOCX (word processor)', group: tl, run: () => T.toDocx(), when: d },
      { id: 'tl.xlsx', label: 'Convert to XLSX (spreadsheet)', group: tl, run: () => T.toXlsx(), when: d },
      { id: 'tl.batch', label: 'Batch process many files…', group: tl, run: T.batch },
      { id: 'tl.qr', label: 'QR code…', group: tl, run: () => CC.QR.dialog(), when: d },
      { id: 'tl.booklet', label: 'Print layout / booklet…', group: fl, run: T.printLayout, when: d },
      { id: 'tl.history', label: 'Undo history panel', group: tl, run: () => U.showPanel('history', true), when: d },
      { id: 'tl.textart', label: 'Text art & title blocks', group: tl, run: () => U.showPanel('text', true), when: d },
      { id: 'tl.style', label: 'Save selected style', group: tl, run: () => CC.TextArt.saveStyle(), when: d },
      { id: 'tl.brand', label: 'Brand kits…', group: tl, run: () => CC.TextArt.brandKits(), when: d },
      { id: 'ar.tidy', label: 'Tidy selection into a grid', group: 'Arrange', run: T.tidy, when: d },
      { id: 'ar.pagec', label: 'Centre on page', group: 'Arrange', run: () => { T.alignPage('center'); T.alignPage('middle'); }, when: d },
      { id: 'ar.samew', label: 'Make same width', group: 'Arrange', run: () => T.matchSize('w'), when: d },
      { id: 'vw.night', label: 'Night mode', group: vw, run: () => T.setView(U.prefs.view === 'night' ? 'day' : 'night') },
      { id: 'vw.sepia', label: 'Sepia mode', group: vw, run: () => T.setView(U.prefs.view === 'sepia' ? 'day' : 'sepia') },
      { id: 'vw.day', label: 'Normal colours', group: vw, run: () => T.setView('day') },
      { id: 'vw.fs', label: 'Full screen', group: vw, run: () => CC.Cmd.toggleFullscreen() },
      { id: 'vw.strip', label: 'Show / hide page strip', group: vw, run: () => { CC.Docs.collapsed = !CC.Docs.collapsed; CC.Docs.render(); }, when: d },
      { id: 'vw.dark', label: 'Dark theme', group: vw, run: () => { U.prefs.dark = !U.prefs.dark; U.prefs.followSystem = false; savePrefs(); applyTheme(); } },
      { id: 'vw.follow', label: 'Follow the computer’s light or dark setting', group: vw, run: () => U.followSystem(!U.prefs.followSystem) },
      { id: 'vw.keys', label: 'Keyboard shortcuts…', group: vw, run: () => CC.Cmd.editShortcuts() },
      { id: 'sl.present', label: 'Present slideshow', group: 'Slides', run: () => CC.Present.start({}), when: d },
      { id: 'sl.presenter', label: 'Presenter view', group: 'Slides', run: () => CC.Present.start({ fromCurrent: true, presenter: true }), when: d },
      { id: 'sl.motion', label: 'Motion panel (animations)', group: 'Slides', run: () => U.showPanel('motion', true), when: d },
      { id: 'sl.video', label: 'Insert video or sound…', group: 'Slides', run: async () => { const f = await CC.pickFiles(CC.Media.ACCEPT, true); if (f.length) CC.Media.addFiles(f); }, when: d },
      { id: 'fl.new', label: 'New design…', group: fl, run: () => U.newDialog() },
      { id: 'fl.open', label: 'Open…', group: fl, run: () => U.open() },
      { id: 'fl.save', label: 'Save', group: fl, run: () => U.save() },
      { id: 'fl.saveas', label: 'Save as…', group: fl, run: () => U.save(true), words: 'copy rename folder' },
      { id: 'fl.details', label: 'Document details…', group: fl, run: () => U.details(), words: 'size location dates word count information' },
      { id: 'fl.desktop', label: 'Save to the Desktop', group: fl, run: () => U.saveToDesktop() },
      { id: 'fl.mine', label: 'My designs (EPIC PDF folder)…', group: fl, run: () => CC.Save.browse(), words: 'open saved folder' },
      { id: 'fl.export', label: 'Export…', group: fl, run: () => U.exportDialog() },
      { id: 'fl.script', label: 'Run a script…', group: fl, run: () => CC.Host.call('runScript', {}).catch((e) => CC.toast(e.message)), words: 'automate javascript batch', when: () => !!CC.Host.kind },
      { id: 'fl.pdfa', label: 'Export PDF/A (archive)…', group: fl, run: () => U.exportDialog('pdfa'), when: d },
      { id: 'fl.protect', label: 'Export a password-protected PDF…', group: fl, run: () => U.exportDialog('pdfflat'), words: 'password encrypt lock', when: d },
      { id: 'fl.print', label: 'Print…', group: fl, run: () => (U.mode === 'write' ? CC.W.print() : U.print()) },
      { id: 'md.write', label: 'Switch to Write mode', group: 'Mode', run: () => U.setMode('write') },
      { id: 'md.design', label: 'Switch to Design mode', group: 'Mode', run: () => U.setMode('design') },
    );
    PANELS.forEach(([k, label]) => C.add({ id: 'panel.' + k, label: `Open ${label} panel`, group: 'Panels', run: () => U.showPanel(k, true), when: d }));
  };

  // ---------- boot ----------
  U.init = async () => {
    const prefs = await CC.store.get('prefs');
    if (prefs) Object.assign(U.prefs, prefs);
    // 2.11: the space office look arrives switched on, by day, once (the other looks stay under View).
    if (U.prefs.lookGen !== 2) { U.prefs.look = 'station'; if (!U.prefs.followSystem) U.prefs.dark = false; U.prefs.lookGen = 2; savePrefs(); }
    applyTheme();
    if (U.prefs.followSystem) U.followSystem(true, true);
    await CC.T.load();
    U.library = (await CC.store.get('library')) || [];
    // fonts the user uploaded before
    U.savedFonts = [];
    try {
      for (const k of ((await CC.store.get('fontnames')) || [])) { const src = await CC.store.get('font:' + k); if (src) { await CC.I.registerFont(k, src); U.savedFonts.push(k); } }
    } catch (e) { /* ignore */ }
    if (CC.Host.kind) CC.Host.call('fonts').then((f) => { U.hostFonts = (f || []).sort(); }).catch(() => {});

    // top bar
    CC.$$('#menus button').forEach((b) => (b.onclick = () => openMenu(b.dataset.menu, b)));
    $('#undo').onclick = () => (U.mode === 'write' ? CC.W.cmd('undo') : E.undo());
    $('#redo').onclick = () => (U.mode === 'write' ? CC.W.cmd('redo') : E.redo());
    $('#title').onchange = (e) => { if (U.mode === 'write') return CC.W.setTitle(e.target.value); E.doc.title = e.target.value || 'Untitled design'; E.commit(); setTitleBar(); };
    $('#zoomIn').onclick = () => E.zoomBy(1.25); $('#zoomOut').onclick = () => E.zoomBy(0.8); $('#zoomFit').onclick = () => E.zoomFitSmooth();
    $('#zoomPct').onclick = () => E.zoomTo(1);
    $('#presentBtn').onclick = () => CC.Present.start({ fromCurrent: false });
    $('#exportBtn').onclick = () => (U.mode === 'write' ? CC.W.exportDialog() : U.exportDialog());
    $('#saveBtn').onclick = (e) => U.save(e.shiftKey);
    CC.Save.places().then(() => showSaveState());
    CC.$$('#modeSwitch button').forEach((b) => (b.onclick = () => (b.dataset.m === 'video' ? CC.Cut.open() : b.dataset.m === 'photo' ? CC.Studio.open() : b.dataset.m === 'sheet' ? (CC.Sheet ? CC.Sheet.open() : CC.toast('The spreadsheet is not part of this copy.')) : U.setMode(b.dataset.m))));
    $('#grammarBtn').onclick = () => { if (U.mode === 'write') return CC.W.toggleChecks && CC.W.toggleChecks(); U._forcePanel = 'check'; U.showPanel('check'); };

    // rail
    const rail = $('#rail');
    // The panel on the right folds away to give the page the room (the left one folds by pressing its rail button again).
    const fold = el('button', { id: 'inspToggle', class: 'no-t', onclick: () => U.setInspector($('#app').classList.contains('insp-closed')) });
    U.setInspector = (open, quiet) => {
      $('#app').classList.toggle('insp-closed', !open);
      fold.textContent = open ? '›' : '‹';
      fold.title = open ? 'Fold the right-hand panel away' : 'Show the right-hand panel';
      fold.setAttribute('aria-label', fold.title);
      if (!quiet) { U.prefs.inspClosed = !open; savePrefs(); }
      E.req(); requestAnimationFrame(() => E.req());
    };
    $('#stage').appendChild(fold);
    U.setInspector(!U.prefs.inspClosed, true);
    PANELS.forEach(([k, label, ic]) => rail.appendChild(el('button', { 'data-p': k, onclick: () => U.showPanel(k), title: label }, el('i', { class: 'sign no-t', 'aria-hidden': 'true' }, SIGNS[k] || ''), icon(ic, 22), el('span', {}, label))));
    rail.addEventListener('wheel', (e) => { if (rail.scrollWidth > rail.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { rail.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    E.init($('#canvas'), $('#stage'));
    CC.Feel.init();
    CC.Cmd.load();
    if (U.prefs.view) CC.Tools.setView(U.prefs.view);
    CC.TextArt.load(); CC.Markup.loadSigns();
    U.registerCommands();
    CC.Extras.init();
    CC.Perf.init();
    E.on('doc', () => { CC.Docs.render(); U.grammarBadge(); });
    E.on('select', () => { renderInspector(); if (curPanel === 'layers' || curPanel === 'motion') renderPanel(); CC.Docs.renderLight(); });
    E.on('change', () => { U.grammarBadge(); U.dirty = true; U.edits = (U.edits || 0) + 1; setTitleBar(); autosave(); fileAutosave(); renderInspector(); if (['pages', 'layers', 'check', 'styles', 'motion', 'doc', 'history'].includes(curPanel)) renderPanel(); CC.Docs.renderSoon(); if (E.hits && curPanel === 'search') CC.Tools.search(CC.$('#panel input') ? CC.$('#panel input').value : '', true); });
    E.on('change-live', () => { U.dirty = true; });
    if (CC.Share) { E.on('change', CC.Share.touched); E.on('change-live', CC.Share.touched); }
    E.on('checks', () => { U.grammarBadge(); if (curPanel === 'check') renderPanel(); if (!$('#inspector').contains(document.activeElement)) renderInspector(); });
    E.on('tool', () => { renderTools(); if (['draw', 'paint', 'pdf'].includes(curPanel)) renderPanel(); });
    E.on('view', () => { $('#zoomPct').textContent = Math.round(E.view.z * 100) + '%'; });
    E.on('fonts', () => { renderInspector(); if (curPanel === 'text') renderPanel(); CC.store.set('fontnames', [...new Set(Object.keys(E.doc.fonts).concat(U.savedFonts))]); });
    E.on('paint', () => { if (curPanel === 'paint') renderPanel(); });
    E.on('painted', (c) => {   // the colour just painted with joins the recent ones (the row is refilled where it stands)
      const before = (U.prefs.recentColors || [])[0]; if (c) U.noteColor(c);
      if (curPanel === 'paint' && (U.prefs.recentColors || [])[0] !== before) { const keep = (document.querySelector('.brushbox') || {}).scrollTop || 0; renderPanel(); const bb = document.querySelector('.brushbox'); if (bb) bb.scrollTop = keep; }
    });
    E.on('editing', () => renderInspector());
    // Words being typed into a text box reach the safety copy while the box is still open: about a second after a
    // pause, and at least every five seconds of steady typing. (Before 2.9.1 they were saved only when the box was
    // left, so a crash or a forced quit in the middle of typing lost them.)
    let typeT = 0;
    E.on('change-live', () => {
      if (!E.editing) return;
      if (!U.dirty) { U.dirty = true; setTitleBar(); }
      autosave(); fileAutosave();
      if (!typeT) typeT = setTimeout(() => { typeT = 0; if (E.editing) U.saveAuto(); }, 5000);
    });
    E.on('replace-image', (n) => U.replaceImage(n));
    $('#inspector').addEventListener('focusout', () => setTimeout(() => { if (inspHold && !$('#inspector').contains(document.activeElement)) renderInspector(); }, 50));
    $('#stage').addEventListener('contextmenu', contextMenu);
    // dialogs, menus and messages must live inside whatever is full screen, or they'd be invisible
    // (held by reference: the slideshow takes its full-screen box away before the browser says full screen ended, and
    // looked up by id then, they were in that removed box: no dialog or message could show again until a restart)
    const holders = ['toasts', 'modal-root', 'busy'].map((id) => $('#' + id)).filter(Boolean);
    document.addEventListener('fullscreenchange', () => { const host = document.fullscreenElement || document.body; for (const h of holders) host.appendChild(h); });
    renderTools();

    // keyboard, clipboard, drag & drop
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', (e) => { if (e.key === ' ') { E.spaceDown = false; E.setTool(E.tool); } });
    document.addEventListener('copy', (e) => { if (U.mode !== 'design' || typing(e)) return; if (E.copy()) { U.clipText = E.selNodes().map((n) => n.text || '').join('\n') || ' '; e.clipboardData.setData('text/plain', U.clipText); e.preventDefault(); } });
    document.addEventListener('cut', (e) => { if (U.mode !== 'design' || typing(e)) return; if (E.copy()) { U.clipText = ' '; e.clipboardData.setData('text/plain', U.clipText); e.preventDefault(); E.deleteSel(); } });
    document.addEventListener('paste', async (e) => {
      if (U.mode !== 'design' || typing(e)) return;
      e.preventDefault();
      const files = [...(e.clipboardData.files || [])];
      if (files.length) return CC.I.files(files);
      const text = e.clipboardData.getData('text/plain');
      if (E.clip && (!text || text === U.clipText)) return E.paste();
      if (text) { const p = E.activePage(); addCentered(CC.make.text({ text, w: Math.min(p.w * 0.8, 700), size: Math.max(18, Math.min(p.w, p.h) / 30), font: E.lastFont || 'Avenir Next' })); }
    });
    const stage = $('#stage');
    stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('dropping'); });
    stage.addEventListener('dragleave', () => stage.classList.remove('dropping'));
    stage.addEventListener('drop', async (e) => {
      e.preventDefault(); stage.classList.remove('dropping');
      const r = $('#canvas').getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const lib = e.dataTransfer.getData('text/epic-lib');
      // the page it was dropped on (a picture dropped on page 2 while page 1 was the active one landed off page 1)
      const pg = E.pageAtScreen(sx, sy) || E.activePage();
      if (pg.id !== E.page) { E.sel.clear(); E.inGroup = null; E.page = pg.id; E.emit('select'); }
      const at = E.screenToPage(pg, sx, sy);
      if (lib) { const it = U.library.find((x) => x.id === lib); if (it) { const id = await CC.I.addAsset(it.src, it.name); CC.I.placeAsset(id, at); } return; }
      if (e.dataTransfer.files.length) await CC.I.files([...e.dataTransfer.files], at);
    });
    window.addEventListener('beforeunload', () => { U.saveAuto(); });

    // The app was started: Home comes up with nothing open, and unsaved work waits on its list. A page that only loads
    // again (its process stopped) goes on with the tabs it had: the crash-safe autosave below.
    let opened = false, home = false;
    if (CC.Tabs && !CC.WIN && !(CC.Share && CC.Share.guest) && (!window.EPIC_TEST || window.EPIC_FRESH)) { try { home = await CC.Tabs.launch(); } catch (e) { console.warn('launch', e); } }
    const idx = CC.Tabs ? await CC.Tabs.index() : null, hadTabs = !!(idx && idx.list.length);
    const ghost = hadTabs && !(idx.live && idx.live.design);   // tabs were open last time, and the design editor held none of them
    try { useAssets('live', (await CC.store.get('autosave-assets')) || []); } catch (e) { /* none stored */ }
    try {
      const a = await CC.store.get('autosave');
      if (a && a.doc && !ghost) { await U.openDoc(await unpack(a.doc), a.path); U.dirty = false; opened = true; }
    } catch (e) { console.warn('autosave', e); }
    if (!opened) {
      const doc = CC.newDoc(1080, 1080);
      if (!hadTabs && !CC.WIN && !home) { doc.title = 'My first design'; doc.pages[0] = CC.templatePage(CC.TEMPLATES.find((t) => t.id === 'party-invite')); }   // the sample is for the very first start, not for a new window
      await U.openDoc(doc, null);
    }
    U.showPanel('templates');
    if (CC.W) { try { await CC.W.init(); if (CC.WDesk) CC.WDesk.init(); if (CC.WReview) CC.WReview.init(); if (CC.WSuggest) CC.WSuggest.init(); } catch (e) { console.error(e); } }
    if (CC.Tabs) await CC.Tabs.start(idx, home ? { home } : { design: hadTabs ? opened : true, sample: !opened, write: !!(CC.W && CC.W.kept) && !(hadTabs && !(idx.live && idx.live.write)), writeText: !!(CC.W && CC.W.hasText && CC.W.hasText()) });
    U.grammarBadge();
    CC.Terms.gate();
    if (CC.Share) CC.Share.init();
    if (CC.Share && CC.Share.guest) CC.Share.begin(); else if (!(CC.WIN && hadTabs)) CC.Start.show(home || !!(CC.Tabs && CC.Tabs.fresh));   // a second window that opens with projects in it goes straight to them
    themeTold = true; CC.Feel.ready();
    // desktop app: files opened from the file manager, and menu commands
    window.EpicOpenFile = async (name, b64, path) => {
      CC.Start.close();
      const bytes = CC.b64ToBytes(b64);
      if (path) CC.Docs.remember(name, path, /\.(epic|kristal|json)$/i.test(name) ? 'design' : 'file');
      const type = /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.gif$/i.test(name) ? 'image/gif' : '';
      const f = new File([bytes], name, { type });
      if (path) f.path = path;
      if (await CC.VDoc.isFile(f)) return CC.VDoc.openFile(f);
      await CC.I.files([f]);
    };
    // files that arrived while the app was still starting (see boot.js)
    { const early = window.EpicWaiting || []; window.EpicWaiting = null;
      for (const [n, b, p, done] of early) { try { await window.EpicOpenFile(n, b, p); } catch (e) { console.error(e); } done(); } }
    // quitting: a design with a file is saved first; one without is reported so the app can ask
    window.EpicBeforeQuit = () => CC.Host.whileBusy(async () => {
      try {
        if (CC.Tabs) await CC.Tabs.beforeQuit();   // every tab's safety copy is written; parked ones with a file are saved
        if (CC.Sheet && CC.Sheet.beforeQuit) { try { await CC.Sheet.beforeQuit(); } catch (e) { /* its safety copies so far stay */ } }
        if (U.mode === 'write') return CC.W.quitState();
        if (!U.dirty) return { state: 'ok' };
        if (U.path && U.prefs.autoSave !== false) { await CC.Save.toPath(U.path, CC.X.designFile(E.doc)); U.dirty = false; return { state: 'ok' }; }
        await U.saveAuto();
        return { state: 'unsaved', title: E.doc.title };
      } catch (e) { return { state: 'unsaved', title: E.doc ? E.doc.title : 'this design' }; }
    });
    // several windows (2.10): what the desktop app asks of each window, and what another window's saving changes here
    window.EpicLeave = (win, all) => CC.Tabs.leave(win, !!all);
    window.EpicAdopt = (tabs, moved) => CC.Tabs.adopt(tabs, moved ? 'Moved here from the window that was closed. It has changes that are not saved.' : '');
    window.EpicHasFile = (path) => CC.Tabs.has(path);
    // Is this file open anywhere in this window? Asked before a file is renamed or put in the Trash.
    window.EpicFileInUse = async (path) => {
      const w = CC.W && CC.W.state();   // nothing yet when Write has not been used
      if (CC.Tabs.has(path) || U.path === path || (w && w.path === path)) return true;
      if (CC.Sheet && CC.Sheet._ && CC.Sheet._.books.some((b) => b.path === path)) return true;
      const kept = await CC.store.get('sheet-open');
      for (const id of (kept && kept.ids) || []) { const b = await CC.store.get('sheet:' + id); if (b && b.path === path) return true; }
      return false;
    };
    window.EpicIsEmpty = () => CC.Tabs.empty();
    Object.assign(CC.store.onChange, {
      prefs: async () => { const p = await CC.store.get('prefs'); if (p) { Object.assign(U.prefs, p); applyTheme(); } },
      library: async () => { U.library = (await CC.store.get('library')) || []; },
      styles: () => { if (CC.TextArt && CC.TextArt.load) CC.TextArt.load(); },
      brands: () => { if (CC.TextArt && CC.TextArt.load) CC.TextArt.load(); },
      signs: () => { if (CC.Markup && CC.Markup.loadSigns) CC.Markup.loadSigns(); },
      lang: async () => { const l = (await CC.store.get('lang')) || 'en'; if (CC.T && CC.T.set && CC.T.lang !== l) CC.T.set(l, false); },
    });
    window.EpicCommand = (c) => ({ newWindow: () => CC.Tabs.newWindow(), moveTab: () => CC.Tabs.toNewWindow(), spread: () => CC.Tabs.spread(), gather: () => CC.Tabs.gather(), saveThenQuit: async () => { const p = await U.save(); if (p) CC.Host.call('quit', {}).catch(() => {}); }, mine: () => CC.Save.browse(), saveDesktop: () => U.saveToDesktop(),
      systemLook: () => U.syncSystemLook(), new: U.newDialog, open: U.open, save: () => U.save(), saveAs: () => U.save(true), export: () => U.exportDialog(), print: U.print, undo: () => (U.mode === 'write' && CC.W ? CC.W.cmd('undo') : E.undo()), redo: () => (U.mode === 'write' && CC.W ? CC.W.cmd('redo') : E.redo()), present: () => CC.Present.start({}) }[c] || (() => {}))();
  };

  return U;
})();
