'use strict';
// Text art: EPIC's own decorative text effects (3D extrude, long shadow, neon, echo, split,
// double outline, stripes, shine, arcs), a style generator, editable title blocks, and saved
// text/shape styles and brand kits. All effects are drawn by the shared painter, so they show
// live while you drag sliders and come out the same in every export.

CC.TextArt = (() => {
  const T = {};
  const R = CC.R;
  const el = CC.el;
  const H = () => CC.UI.h;
  const E = () => CC.E;

  const shade = (c, k) => { const p = CC.parseColor(c); const f = (v) => CC.clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255); return `rgba(${f(p.r)},${f(p.g)},${f(p.b)},${p.a})`; };

  // ---------- painting (called from the text painter) ----------
  R.artBefore = (ctx, n, L, drawLines) => {
    const a = n.art, k = n.size / 60;
    const ang = ((a.angle ?? 45) * Math.PI) / 180, dx = Math.cos(ang), dy = Math.sin(ang);
    ctx.save();
    switch (a.type) {
      case 'extrude': {
        const d = Math.max(1, Math.round((a.depth ?? 10) * k));
        for (let i = d; i >= 1; i--) drawLines(shade(a.c1 || '#7a2e12', -0.25 * (i / d)), null, 0, dx * i, dy * i);
        break;
      }
      case 'long': {
        const d = Math.round((a.depth ?? 40) * k * 3);
        ctx.globalAlpha *= 0.9;
        for (let i = d; i >= 1; i -= Math.max(1, Math.round(k))) { ctx.globalAlpha = 0.9 * (1 - i / d) + 0.05; drawLines(a.c1 || 'rgba(0,0,0,.35)', null, 0, dx * i, dy * i); }
        break;
      }
      case 'neon': {
        const blur = (a.blur ?? 22) * k;
        ctx.shadowColor = a.c1 || '#ff3bd4';
        for (const b of [blur * 2, blur, blur / 2]) { ctx.shadowBlur = b * (R._k || 1); drawLines(a.c1 || '#ff3bd4', a.c1 || '#ff3bd4', Math.max(1, n.size / 30)); }
        break;
      }
      case 'echo': {
        const steps = Math.max(1, Math.round(a.count ?? 4)), d = (a.depth ?? 10) * k;
        for (let i = steps; i >= 1; i--) { ctx.globalAlpha = 0.18 + 0.5 * (1 - i / steps); drawLines(a.c1 || '#ff6a3d', null, 0, dx * d * i, dy * d * i); }
        break;
      }
      case 'split': {
        const d = (a.depth ?? 5) * k;
        ctx.globalCompositeOperation = 'source-over';
        drawLines(a.c1 || '#00d8ff', null, 0, -d, 0);
        drawLines(a.c2 || '#ff2d6f', null, 0, d, 0);
        break;
      }
      case 'outline2': {
        const w = Math.max(2, (a.depth ?? 8) * k);
        drawLines(null, a.c2 || '#17181d', w * 2 + Math.max(2, n.size / 12));
        drawLines(null, a.c1 || '#ffffff', w * 2);
        break;
      }
      case 'shadow3': {
        drawLines(a.c1 || '#17181d', null, 0, dx * 4 * k, dy * 4 * k);
        drawLines(a.c2 || '#ff6a3d', null, 0, dx * 8 * k, dy * 8 * k);
        break;
      }
      default:
    }
    ctx.restore();
  };
  R.artAfter = (ctx, n, L, drawLines) => {
    const a = n.art;
    if (a.stripes) { ctx.save(); drawLines(R.paint(ctx, { kind: 'stripes', c1: a.s1 || '#ffb627', c2: a.s2 || '#ff6a3d', size: Math.max(4, n.size / 6) }, n.w, n.h), null, 0); ctx.restore(); }
    if (a.shine) {
      ctx.save();
      const g = ctx.createLinearGradient(0, 0, 0, n.h);
      g.addColorStop(0, 'rgba(255,255,255,0.75)'); g.addColorStop(0.48, 'rgba(255,255,255,0.15)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      drawLines(g, null, 0); ctx.restore();
    }
  };
  // text along an arc (one line)
  R.artCurve = (ctx, n, L) => {
    const a = n.art, bend = CC.clamp(a.curve, -180, 180);
    if (!bend) return false;
    const text = L.disp(n.text.replace(/\n/g, ' ')), chars = [...text];
    const widths = chars.map((c) => ctx.measureText(c).width + L.lsPx);
    const total = widths.reduce((s, w) => s + w, 0) - L.lsPx;
    const theta = (Math.abs(bend) * Math.PI) / 180, r = total / theta;
    const cx = n.w / 2, up = bend > 0;
    const cy = up ? n.size + r : n.h - n.size * 0.3 - r;
    let ang = -theta / 2;
    const paints = [];
    if (n.art.type === 'extrude' || n.art.type === 'neon') { /* keep it simple on arcs: colour + outline */ }
    if (n.stroke && n.strokeW) paints.push(['stroke', R.paint(ctx, n.stroke, n.w, n.h), n.strokeW * 2]);
    paints.push(['fill', R.paint(ctx, n.color, n.w, n.h)]);
    for (const [mode, style, lw] of paints) {
      let t = -theta / 2;
      chars.forEach((c, i) => {
        const w = widths[i], mid = t + (w / 2) / r;
        ctx.save();
        if (up) { ctx.translate(cx + Math.sin(mid) * r, cy - Math.cos(mid) * r); ctx.rotate(mid); }
        else { ctx.translate(cx + Math.sin(-mid) * r * -1, cy + Math.cos(mid) * r); ctx.rotate(-mid); }
        if (mode === 'stroke') { ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.strokeText(c, -w / 2 + L.lsPx / 2, 0); }
        else { ctx.fillStyle = style; ctx.fillText(c, -w / 2 + L.lsPx / 2, 0); }
        ctx.restore();
        t += w / r;
      });
    }
    void ang;
    return true;
  };

  // ---------- the style generator ----------
  const lin = (a, c1, c2, c3) => ({ kind: 'linear', angle: a, stops: c3 ? [[0, c1], [0.5, c2], [1, c3]] : [[0, c1], [1, c2]] });
  T.STYLES = [
    ['Ember 3D', { font: 'Impact', weight: 400, color: lin(90, '#ffd36b', '#ff6a3d'), art: { type: 'extrude', c1: '#8a2c10', depth: 10, angle: 50 } }],
    ['Neon night', { font: 'Avenir Next', weight: 700, color: '#ffe8fb', art: { type: 'neon', c1: '#ff3bd4', blur: 22 } }],
    ['Ice glow', { font: 'Futura', weight: 700, color: '#f2fdff', art: { type: 'neon', c1: '#28c6ff', blur: 18 } }],
    ['Retro split', { font: 'Futura', weight: 800, color: '#17181d', upper: true, art: { type: 'split', c1: '#00d8ff', c2: '#ff2d6f', depth: 5 } }],
    ['Long shadow', { font: 'Arial Black', weight: 900, color: '#ffffff', art: { type: 'long', c1: 'rgba(23,24,29,0.45)', depth: 40, angle: 45 } }],
    ['Comic pop', { font: 'Marker Felt', weight: 700, color: '#ffe14d', stroke: '#17181d', strokeW: 3, art: { type: 'extrude', c1: '#17181d', depth: 7, angle: 60 } }],
    ['Gold foil', { font: 'Didot', weight: 700, color: lin(90, '#fff1b5', '#d39b2a', '#8f5c12'), stroke: '#5a3a08', strokeW: 1, art: { type: 'none', shine: true } }],
    ['Steel', { font: 'Avenir Next', weight: 900, color: lin(90, '#ffffff', '#8d96a8', '#2e3440'), stroke: '#1d2027', strokeW: 1.5, art: { type: 'extrude', c1: '#3a404c', depth: 4, angle: 90, shine: true } }],
    ['Candy stripes', { font: 'Arial Black', weight: 900, color: '#ff6a3d', stroke: '#ffffff', strokeW: 3, art: { type: 'outline2', c1: '#ffffff', c2: '#c2410c', depth: 4, stripes: true, s1: '#ffb627', s2: '#ff6a3d' } }],
    ['Sticker', { font: 'Avenir Next', weight: 900, color: '#ff6a3d', art: { type: 'outline2', c1: '#ffffff', c2: '#17181d', depth: 8 } }],
    ['Echo', { font: 'Futura', weight: 800, color: '#17181d', art: { type: 'echo', c1: '#ff6a3d', depth: 6, count: 4, angle: 30 } }],
    ['Sunset', { font: 'Avenir Next', weight: 800, color: lin(0, '#ff3d77', '#ffb627'), art: { type: 'shadow3', c1: '#17181d', c2: '#ffb627', angle: 45 } }],
    ['Outline only', { font: 'Helvetica Neue', weight: 800, color: 'rgba(0,0,0,0)', stroke: '#17181d', strokeW: 2, art: { type: 'none' } }],
    ['Arc badge', { font: 'Avenir Next', weight: 800, color: '#ff6a3d', upper: true, ls: 8, wrap: false, art: { type: 'none', curve: 120 } }],
    ['Smile arc', { font: 'Marker Felt', weight: 700, color: '#2c9a5b', wrap: false, art: { type: 'none', curve: -90 } }],
    ['Stamp', { font: 'American Typewriter', weight: 700, color: '#c62828', upper: true, ls: 10, stroke: '#c62828', strokeW: 0.5, art: { type: 'outline2', c1: 'rgba(0,0,0,0)', c2: '#c62828', depth: 6 } }],
  ];
  T.apply = (n, style) => {
    const s = CC.clone(style);
    Object.assign(n, { stroke: null, strokeW: 0, upper: false, ls: 0 }, s);
    if (s.art && s.art.curve) n.wrap = false;
    R.fitText(n);
  };
  T.previewCanvas = (text, style, w = 240, h = 90) => {
    const c = el('canvas', { width: w * 2, height: h * 2, style: { width: w + 'px', height: h + 'px' } });
    const n = CC.make.text({ text: text || 'Epic', w: w - 16, size: 34, align: 'center' });
    T.apply(n, style);
    if (style.art && style.art.curve) { n.size = 26; }
    R.fitText(n);
    // shrink to fit the box
    for (let i = 0; i < 12 && (n.h > h - 10 || (!n.wrap && n.w > w - 10)); i++) { n.size *= 0.86; R.fitText(n); }
    n.x = (w - n.w) / 2; n.y = (h - n.h) / 2;
    const x = c.getContext('2d'); x.scale(2, 2);
    x.fillStyle = /Neon|Ice/.test(style._name || '') ? '#14151b' : '#fffdf9'; x.fillRect(0, 0, w, h);
    R.paintNode(x, n, E().doc, 2);
    return c;
  };

  T.panel = () => {
    const box = el('div', {});
    const input = el('input', { class: 'wide-in', value: T.lastText || 'Make it epic', placeholder: 'Your words', oninput: () => { T.lastText = input.value; drawGrid(); } });
    const grid = el('div', { class: 'artgrid' });
    const drawGrid = CC.debounce(() => {
      grid.innerHTML = '';
      T.STYLES.forEach(([name, st]) => {
        st._name = name;
        grid.appendChild(el('button', { class: 'artcard', title: name, onclick: () => {
          const sel = E().selNodes().filter((n) => n.kind === 'text');
          if (sel.length) { sel.forEach((n) => T.apply(n, st)); E().commit(); CC.UI.renderInspector(); return; }
          const p = E().activePage(), n = CC.make.text({ text: input.value || 'Epic', size: Math.round(Math.min(p.w, p.h) / 9), align: 'center', w: p.w * 0.8 });
          T.apply(n, st); E().add(n, p, true, true);
        } }, T.previewCanvas(input.value, st, 124, 58), el('span', {}, name)));
      });
    }, 120);
    drawGrid();
    box.append(el('h4', {}, 'Text art'), el('p', { class: 'hint' }, 'Click a style to add it, or to restyle the selected text. Every colour and depth can be changed in the inspector.'), input, grid,
      el('h4', {}, 'Title blocks'), el('p', { class: 'hint' }, 'Ready-made headers. Every piece stays editable.'),
      el('div', { class: 'titlegrid' }, T.TITLES.map(([name, fn]) => el('button', { class: 'tstyle', onclick: () => T.addTitle(fn) }, name))),
      el('h4', {}, 'Saved styles'), T.savedSection());
    return box;
  };

  // ---------- inspector section for text art ----------
  T.inspector = (n) => {
    const a = n.art || { type: 'none' };
    const set = (k, v, live) => { n.art = Object.assign({}, n.art || { type: 'none' }, { [k]: v }); live ? E().touch() : (E().commit(), CC.UI.renderInspector()); };
    const P = (k) => (v, l) => set(k, v, l);
    const types = [['none', 'None'], ['extrude', '3D extrude'], ['long', 'Long shadow'], ['neon', 'Neon glow'], ['echo', 'Echo'], ['split', 'Colour split'], ['outline2', 'Double outline'], ['shadow3', 'Stacked shadow']];
    return H().section('Text art',
      H().row('Effect', H().sel(types, a.type || 'none', (v) => set('type', v))),
      ['extrude', 'long', 'echo', 'shadow3'].includes(a.type) ? H().row('Angle', H().slider(a.angle ?? 45, -180, 180, 1, P('angle'), (v) => v + '°')) : null,
      ['extrude', 'long', 'echo', 'split', 'outline2'].includes(a.type) ? H().row('Depth', H().slider(a.depth ?? 10, 1, 80, 1, P('depth'))) : null,
      a.type === 'neon' ? H().row('Glow', H().slider(a.blur ?? 22, 2, 80, 1, P('blur'))) : null,
      a.type === 'echo' ? H().row('Copies', H().slider(a.count ?? 4, 1, 10, 1, P('count'))) : null,
      a.type && a.type !== 'none' ? H().row('Effect colour', H().colorBtn(a.c1 || '#8a2c10', P('c1'))) : null,
      ['split', 'outline2', 'shadow3'].includes(a.type) ? H().row('Second colour', H().colorBtn(a.c2 || '#ff2d6f', P('c2'))) : null,
      H().check('Shine', a.shine, (v) => set('shine', v)),
      H().check('Stripes', a.stripes, (v) => set('stripes', v)),
      a.stripes ? el('div', { class: 'btnrow' }, H().colorBtn(a.s1 || '#ffb627', P('s1')), H().colorBtn(a.s2 || '#ff6a3d', P('s2'))) : null,
      H().row('Arc', H().slider(a.curve || 0, -180, 180, 1, (v, l) => { if (v && n.wrap) n.wrap = false; set('curve', v, l); }, (v) => v + '°')),
      el('p', { class: 'hint' }, 'Arc bends one line of text; drag it to 0 to straighten.'));
  };

  // ---------- title blocks ----------
  const G = () => CC.uid('g');
  T.TITLES = [
    ['Ribbon banner', (W) => { const g = G(), w = W * 0.62, h = W * 0.09; return [
      CC.make.path({ name: 'Ribbon tail', x: 0, y: h * 0.25, w: h * 0.9, h, pts: [[0, 0], [1, 0], [1, 1], [0, 1], [0.35, 0.5]], closed: true, smooth: false, fill: '#c2410c', stroke: null, group: g }),
      CC.make.path({ name: 'Ribbon tail', x: w - h * 0.9, y: h * 0.25, w: h * 0.9, h, pts: [[0, 0], [1, 0], [0.65, 0.5], [1, 1], [0, 1]], closed: true, smooth: false, fill: '#c2410c', stroke: null, group: g }),
      CC.make.shape({ name: 'Ribbon', shape: 'rect', x: h * 0.45, y: 0, w: w - h * 0.9, h, fill: '#ff6a3d', group: g }),
      CC.make.text({ x: h * 0.45, y: h * 0.18, w: w - h * 0.9, text: 'GRAND OPENING', size: h * 0.48, weight: 800, color: '#ffffff', align: 'center', ls: 6, group: g })]; }],
    ['Underline heading', (W) => { const g = G(); return [
      CC.make.text({ x: 0, y: 0, w: W * 0.7, text: 'Section heading', size: W * 0.06, weight: 800, font: 'Avenir Next', color: '#17181d', group: g }),
      CC.make.shape({ name: 'Underline', shape: 'rounded', x: 0, y: W * 0.085, w: W * 0.12, h: W * 0.012, radius: W * 0.006, fill: '#ff6a3d', group: g })]; }],
    ['Boxed label', (W) => { const g = G(), w = W * 0.4, h = W * 0.07; return [
      CC.make.shape({ name: 'Label box', shape: 'rounded', x: 0, y: 0, w, h, radius: h / 2, fill: '#17181d', group: g }),
      CC.make.text({ x: 0, y: h * 0.22, w, text: 'NEW · LIMITED', size: h * 0.42, weight: 700, color: '#ffb627', align: 'center', ls: 8, group: g })]; }],
    ['Kicker + title', (W) => { const g = G(); return [
      CC.make.text({ x: 0, y: 0, w: W * 0.8, text: 'CHAPTER ONE', size: W * 0.018, weight: 700, color: '#ff6a3d', ls: 24, group: g }),
      CC.make.text({ x: 0, y: W * 0.035, w: W * 0.8, text: 'A title with presence', size: W * 0.065, weight: 800, font: 'Didot', color: '#17181d', group: g }),
      CC.make.line({ x: 0, y: W * 0.13, w: W * 0.8, h: 6, strokeW: 1.5, stroke: '#cfc8b8', group: g })]; }],
    ['Side bar title', (W) => { const g = G(), h = W * 0.11; return [
      CC.make.shape({ name: 'Bar', shape: 'rect', x: 0, y: 0, w: W * 0.012, h, fill: '#ffb627', group: g }),
      CC.make.text({ x: W * 0.03, y: 0, w: W * 0.7, text: 'Big idea', size: W * 0.05, weight: 800, color: '#17181d', group: g }),
      CC.make.text({ x: W * 0.03, y: W * 0.065, w: W * 0.7, text: 'A short line that explains it', size: W * 0.022, color: '#6c685f', group: g })]; }],
    ['Numbered section', (W) => { const g = G(); return [
      CC.make.text({ x: 0, y: 0, w: W * 0.2, text: '01', size: W * 0.11, weight: 900, font: 'Arial Black', color: 'rgba(0,0,0,0)', stroke: '#ff6a3d', strokeW: 2, group: g }),
      CC.make.text({ x: W * 0.2, y: W * 0.035, w: W * 0.6, text: 'First step', size: W * 0.05, weight: 800, color: '#17181d', group: g })]; }],
    ['Circle badge', (W) => { const g = G(), d = W * 0.26; return [
      CC.make.shape({ name: 'Badge', shape: 'ellipse', x: 0, y: 0, w: d, h: d, fill: '#17181d', group: g }),
      CC.make.shape({ name: 'Badge ring', shape: 'ring', x: d * 0.06, y: d * 0.06, w: d * 0.88, h: d * 0.88, fill: '#ffb627', group: g }),
      Object.assign(CC.make.text({ x: d * 0.1, y: d * 0.1, w: d * 0.8, text: 'EST. 2026 · MADE WITH CARE', size: d * 0.075, weight: 700, color: '#ffb627', wrap: false, ls: 6, art: { type: 'none', curve: 160 }, group: g }), {}),
      CC.make.text({ x: 0, y: d * 0.4, w: d, text: 'EPIC', size: d * 0.2, weight: 900, color: '#ffffff', align: 'center', group: g })]; }],
    ['Pull quote', (W) => { const g = G(); return [
      CC.make.text({ x: 0, y: 0, w: W * 0.1, text: '“', size: W * 0.14, weight: 800, font: 'Georgia', color: '#ffb627', group: g }),
      CC.make.text({ x: W * 0.08, y: W * 0.04, w: W * 0.65, text: 'Words worth repeating go here, big and proud.', size: W * 0.032, italic: true, font: 'Georgia', color: '#17181d', lh: 1.35, group: g }),
      CC.make.text({ x: W * 0.08, y: W * 0.17, w: W * 0.6, text: '— Someone wise', size: W * 0.02, weight: 600, color: '#6c685f', group: g })]; }],
  ];
  T.addTitle = (fn) => {
    const p = E().activePage(), items = fn(p.w);
    items.forEach((n) => { if (n.kind === 'text') R.fitText(n); });
    const bb = CC.aabb(items), dx = (p.w - bb.w) / 2 - bb.x, dy = p.h * 0.18 - bb.y;
    items.forEach((n) => { n.x += dx; n.y += dy; p.items.push(n); });
    E().select(items.map((n) => n.id)); E().commit();
  };

  // ---------- saved styles & brand kits ----------
  const TEXT_KEYS = ['font', 'size', 'weight', 'italic', 'underline', 'strike', 'color', 'align', 'lh', 'ls', 'upper', 'stroke', 'strokeW', 'bg', 'bgPad', 'bgRadius', 'shadow', 'art', 'cols', 'ps', 'indent', 'opacity'];
  const SHAPE_KEYS = ['fill', 'stroke', 'strokeW', 'dash', 'radius', 'shadow', 'opacity', 'blend'];
  T.saved = [];
  T.load = async () => { T.saved = (await CC.store.get('styles')) || []; T.brands = (await CC.store.get('brands')) || []; };
  T.saveStyle = async () => {
    const n = E().selNodes()[0];
    if (!n) return CC.toast('Select a text box or shape first.');
    const keys = n.kind === 'text' ? TEXT_KEYS : SHAPE_KEYS;
    const name = await H().prompt('Name this style', n.kind === 'text' ? `${n.font} ${Math.round(n.size)}` : 'Shape style');
    if (name == null) return;
    const props = {}; keys.forEach((k) => { if (n[k] !== undefined) props[k] = CC.clone(n[k]); });
    T.saved.push({ id: CC.uid('s'), name: name || 'Style', kind: n.kind === 'text' ? 'text' : 'shape', props });
    await CC.store.set('styles', T.saved); CC.UI.renderPanel(); CC.toast('Style saved ✓');
  };
  T.useStyle = (s) => {
    const sel = E().selNodes().filter((n) => (s.kind === 'text' ? n.kind === 'text' : n.kind !== 'text'));
    if (!sel.length) {
      if (s.kind !== 'text') return CC.toast('Select a shape to use this style.');
      const n = CC.make.text({ text: s.name }); Object.assign(n, CC.clone(s.props)); E().add(n, E().activePage(), true, true); return;
    }
    sel.forEach((n) => { Object.assign(n, CC.clone(s.props)); if (n.kind === 'text') R.fitText(n); });
    E().commit(); CC.UI.renderInspector();
  };
  T.savedSection = () => el('div', {},
    T.saved.length ? el('div', { class: 'savedlist' }, T.saved.map((s, i) => el('div', { class: 'snap' },
      el('button', { class: 'linky', onclick: () => T.useStyle(s), style: s.kind === 'text' ? { fontFamily: R.fontFamily(s.props.font), fontWeight: s.props.weight, color: typeof s.props.color === 'string' ? s.props.color : '#ff6a3d' } : {} }, s.name),
      el('small', {}, s.kind), H().btn('×', async () => { T.saved.splice(i, 1); await CC.store.set('styles', T.saved); CC.UI.renderPanel(); }, 'small')))) : el('p', { class: 'hint' }, 'Style something you like, then save it here to reuse anywhere.'),
    el('div', { class: 'btnrow wrap' }, H().btn('+ Save selected style', T.saveStyle, 'small accent'), H().btn('Brand kits…', T.brandKits, 'small')));
  T.brandKits = async () => {
    const doc = E().doc;
    const body = el('div', {}, el('p', { class: 'hint' }, 'A brand kit keeps your colours and heading/body fonts. Applying one sets the palette, recolours the design and switches fonts.'),
      (T.brands || []).length ? T.brands.map((b, i) => el('div', { class: 'snap' }, el('span', {}, el('b', {}, b.name), el('br'), el('small', { class: 'mini-sw' }, b.palette.map((c) => el('i', { style: { background: c } }))), el('small', {}, ` ${b.head} / ${b.body}`)),
        H().btn('Apply', () => { doc.palette = b.palette.slice(); CC.UI.applyFontPair({ head: { font: b.head }, body: { font: b.body } }); CC.UI.recolour(); E().commit(); CC.shutModal(); }, 'small accent'),
        H().btn('×', async () => { T.brands.splice(i, 1); await CC.store.set('brands', T.brands); CC.shutModal(); T.brandKits(); }, 'small'))) : null);
    const r = await H().modal('Brand kits', body, [['Close', null], ['Save current palette & fonts as a kit', 'save', 'accent']]);
    if (r !== 'save') return;
    const texts = E().doc.pages.flatMap((p) => p.items.filter((n) => n.kind === 'text'));
    const head = texts.slice().sort((a, b) => b.size - a.size)[0], body2 = texts.slice().sort((a, b) => a.size - b.size)[Math.floor(texts.length / 2)];
    const name = await H().prompt('Kit name', 'My brand');
    if (name == null) return;
    T.brands = T.brands || [];
    T.brands.push({ id: CC.uid('k'), name: name || 'Brand', palette: doc.palette.slice(), head: head ? head.font : 'Avenir Next', body: body2 ? body2.font : 'Georgia' });
    await CC.store.set('brands', T.brands); CC.toast('Brand kit saved ✓');
  };

  return T;
})();
