// EPIC PDF — the photo editor: crop and straighten, light and colour, looks and effects, retouch brushes,
// selections and cut-outs, resize. It works on the picture's own pixels and is entirely EPIC's own code:
// the maths is the ordinary published kind (lookup tables, box blurs, the standard hue and sepia matrices).
'use strict';
CC.Photo = (() => {
  const { el } = CC;
  const P = {};
  const MAXSIDE = 4200, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // Every working canvas keeps its pixels in ordinary memory (the editor reads them back all the time), and a copy
  // is made pixel by pixel there and then: a drawn copy can be put off by the engine and then picks up later changes,
  // which would make Undo hand back the picture as it is now.
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); c.getContext('2d', { willReadFrequently: true }); return c; };
  const copyOf = (c) => { const o = mk(c.width, c.height); o.getContext('2d').putImageData(c.getContext('2d').getImageData(0, 0, c.width, c.height), 0, 0); return o; };
  const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // ---------- pixel maths ----------
  const boxBlur = (src, w, h, r) => {
    r = Math.max(1, Math.round(r));
    const tmp = new Uint8ClampedArray(src.length), dst = new Uint8ClampedArray(src.length), div = 2 * r + 1;
    const pass = (a, b, n, m, sn, sm) => {
      for (let j = 0; j < m; j++) for (let c = 0; c < 4; c++) {
        const base = j * sm + c; let sum = 0;
        for (let i = -r; i <= r; i++) sum += a[base + clamp(i, 0, n - 1) * sn];
        for (let i = 0; i < n; i++) { b[base + i * sn] = sum / div; sum += a[base + Math.min(n - 1, i + r + 1) * sn] - a[base + Math.max(0, i - r) * sn]; }
      }
    };
    pass(src, tmp, w, h, 4, w * 4); pass(tmp, dst, h, w, w * 4, 4);
    return dst;
  };
  const softBlur = (d, w, h, r) => { let a = d; for (let i = 0; i < 3; i++) a = boxBlur(a, w, h, r); return a; };
  const ZERO = { exposure: 0, bright: 0, contrast: 0, hi: 0, sh: 0, sat: 0, vib: 0, temp: 0, tint: 0, hue: 0, fade: 0, bp: 0, wp: 255, gamma: 1, vig: 0, grain: 0, sharpen: 0, clarity: 0, blur: 0, denoise: 0, rg: 1, gg: 1, bg: 1 };
  const isZero = (a) => Object.keys(ZERO).every((k) => a[k] === ZERO[k]);
  // light and colour, all sliders at once; `scale` keeps blur sizes the same on the small preview and the full picture
  const adjust = (img, a, scale = 1) => {
    const w = img.width, h = img.height; let d = img.data;
    if (a.denoise > 0) { const b = boxBlur(d, w, h, Math.max(1, Math.round(1.5 * scale))), k = a.denoise / 100 * 0.8; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] += (b[i + c] - d[i + c]) * k; }
    if (a.blur > 0) { const b = softBlur(d, w, h, Math.max(1, a.blur * 0.4 * scale)); for (let i = 0; i < d.length; i += 4) { d[i] = b[i]; d[i + 1] = b[i + 1]; d[i + 2] = b[i + 2]; } }
    if (a.sharpen > 0) { const b = boxBlur(d, w, h, Math.max(1, Math.round(1.2 * scale))), k = a.sharpen / 100 * 1.6; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - b[i + c]) * k; }
    if (a.clarity !== 0) { const b = softBlur(d, w, h, Math.max(2, 14 * scale)), k = a.clarity / 100 * 0.7; for (let i = 0; i < d.length; i += 4) { const L = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, mid = 1 - Math.abs(L - 0.5) * 2; for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - b[i + c]) * k * mid; } }
    const lut = new Float32Array(256), ex = Math.pow(2, a.exposure / 50), cc = a.contrast * 1.28, cf = (259 * (cc + 255)) / (255 * (259 - cc)), f = a.fade / 100, span = Math.max(1, a.wp - a.bp);
    for (let v = 0; v < 256; v++) { let x = clamp(((v - a.bp) * 255) / span, 0, 255); x = 255 * Math.pow(x / 255, 1 / a.gamma); x = x * ex + a.bright * 1.2; x = cf * (x - 128) + 128; x = x * (1 - 0.25 * f) + 50 * f; lut[v] = clamp(x, 0, 255); }
    const colour = a.temp || a.tint || a.hi || a.sh || a.sat || a.vib || a.hue || a.vig || a.grain || a.rg !== 1 || a.gg !== 1 || a.bg !== 1;
    const th = (a.hue * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), sat = 1 + a.sat / 100, cx = w / 2, cy = h / 2, md = Math.sqrt(cx * cx + cy * cy);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      let r = lut[d[i]], g = lut[d[i + 1]], b = lut[d[i + 2]];
      if (colour) {
        r = r * a.rg + a.temp * 0.6 + a.tint * 0.25; g = g * a.gg - a.tint * 0.5; b = b * a.bg - a.temp * 0.6 + a.tint * 0.25;
        let L = (r * 0.299 + g * 0.587 + b * 0.114);
        if (a.hi || a.sh) { const t = clamp(L / 255, 0, 1), add = a.sh * 0.9 * (1 - t) * (1 - t) + a.hi * 0.9 * t * t; r += add; g += add; b += add; L += add; }
        if (a.vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), k = 1 + (a.vib / 100) * (1 - clamp((mx - mn) / 255, 0, 1)); r = L + (r - L) * k; g = L + (g - L) * k; b = L + (b - L) * k; }
        if (a.sat) { r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; }
        if (a.hue) {
          const r2 = r * (0.213 + co * 0.787 - si * 0.213) + g * (0.715 - co * 0.715 - si * 0.715) + b * (0.072 - co * 0.072 + si * 0.928);
          const g2 = r * (0.213 - co * 0.213 + si * 0.143) + g * (0.715 + co * 0.285 + si * 0.140) + b * (0.072 - co * 0.072 - si * 0.283);
          const b2 = r * (0.213 - co * 0.213 - si * 0.787) + g * (0.715 - co * 0.715 + si * 0.715) + b * (0.072 + co * 0.928 + si * 0.072);
          r = r2; g = g2; b = b2;
        }
        if (a.vig) { const x = p % w, y = (p / w) | 0, t = clamp((Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / md - 0.35) / 0.65, 0, 1), k = 1 - (a.vig / 100) * t * t * (a.vig > 0 ? 0.85 : 1.2); r *= k; g *= k; b *= k; }
        if (a.grain) { const n = (Math.random() - 0.5) * a.grain * 1.1; r += n; g += n; b += n; }
      }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    return img;
  };
  const lumOf = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  // one-step effects: (pixels, strength 0..1, options)
  const FX = {
    bw: ['Black & white', (im, k) => { const d = im.data; for (let i = 0; i < d.length; i += 4) { const L = lumOf(d, i); d[i] += (L - d[i]) * k; d[i + 1] += (L - d[i + 1]) * k; d[i + 2] += (L - d[i + 2]) * k; } }],
    sepia: ['Old photo', (im, k) => { const d = im.data; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = r + (r * 0.393 + g * 0.769 + b * 0.189 - r) * k; d[i + 1] = g + (r * 0.349 + g * 0.686 + b * 0.168 - g) * k; d[i + 2] = b + (r * 0.272 + g * 0.534 + b * 0.131 - b) * k; } }],
    duotone: ['Two colours', (im, k, o) => { const d = im.data, A = hex(o.a), B = hex(o.b); for (let i = 0; i < d.length; i += 4) { const t = lumOf(d, i) / 255; for (let c = 0; c < 3; c++) d[i + c] += (A[c] + (B[c] - A[c]) * t - d[i + c]) * k; } }],
    invert: ['Negative', (im, k) => { const d = im.data; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] += (255 - 2 * d[i + c]) * k; }],
    poster: ['Poster', (im, k) => { const d = im.data, n = Math.round(9 - k * 7), s = 255 / (n - 1); for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[i + c] / s) * s; }],
    thresh: ['Ink stamp', (im, k) => { const d = im.data, t = 40 + k * 175; for (let i = 0; i < d.length; i += 4) { const v = lumOf(d, i) > t ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; } }],
    solar: ['Solarise', (im, k) => { const d = im.data; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const v = d[i + c]; d[i + c] = v + ((v > 128 ? 255 - v : v) * 2 - v) * k; } }],
    pixel: ['Mosaic', (im, k, o, scale) => { const d = im.data, w = im.width, h = im.height, s = Math.max(2, Math.round((3 + k * 37) * scale)); for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { let r = 0, g = 0, b = 0, n = 0; for (let yy = y; yy < Math.min(h, y + s); yy++) for (let xx = x; xx < Math.min(w, x + s); xx++) { const i = (yy * w + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } r /= n; g /= n; b /= n; for (let yy = y; yy < Math.min(h, y + s); yy++) for (let xx = x; xx < Math.min(w, x + s); xx++) { const i = (yy * w + xx) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; } } }],
    dots: ['Print dots', (im, k, o, scale) => { const w = im.width, h = im.height, s = Math.max(3, Math.round((4 + k * 16) * scale)), src = im.data, c = mk(w, h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#111'; for (let y = 0; y < h; y += s) for (let xx = 0; xx < w; xx += s) { const i = (Math.min(h - 1, y + (s >> 1)) * w + Math.min(w - 1, xx + (s >> 1))) * 4, dark = 1 - lumOf(src, i) / 255; x.beginPath(); x.arc(xx + s / 2, y + s / 2, (s / 2) * Math.sqrt(dark) * 1.05, 0, 6.2832); x.fill(); } const o2 = x.getImageData(0, 0, w, h).data; for (let i = 0; i < src.length; i += 4) { src[i] = o2[i]; src[i + 1] = o2[i + 1]; src[i + 2] = o2[i + 2]; } }],
    emboss: ['Emboss', (im, k) => { const d = im.data, w = im.width, h = im.height, s = new Uint8ClampedArray(d); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const v = -2 * s[i - w * 4 - 4 + c] - s[i - w * 4 + c] - s[i - 4 + c] + s[i + c] + s[i + 4 + c] + s[i + w * 4 + c] + 2 * s[i + w * 4 + 4 + c]; d[i + c] = s[i + c] + (v - s[i + c]) * k; } } }],
    sketch: ['Pencil sketch', (im, k, o, scale) => { const d = im.data, w = im.width, h = im.height, g = new Uint8ClampedArray(d.length); for (let i = 0; i < d.length; i += 4) { const L = lumOf(d, i); g[i] = g[i + 1] = g[i + 2] = 255 - L; g[i + 3] = 255; } const b = softBlur(g, w, h, Math.max(1, 3 * scale)); for (let i = 0; i < d.length; i += 4) { const L = lumOf(d, i), v = b[i] >= 255 ? 255 : Math.min(255, (L * 255) / (255 - b[i])); d[i] += (v - d[i]) * k; d[i + 1] += (v - d[i + 1]) * k; d[i + 2] += (v - d[i + 2]) * k; } }],
    glow: ['Soft glow', (im, k, o, scale) => { const d = im.data, b = softBlur(d, im.width, im.height, Math.max(2, 8 * scale)); for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const v = 255 - ((255 - d[i + c]) * (255 - b[i + c])) / 255; d[i + c] += (v - d[i + c]) * k; } }],
    tilt: ['Miniature (tilt blur)', (im, k, o, scale) => { const d = im.data, w = im.width, h = im.height, b = softBlur(d, w, h, Math.max(2, 7 * scale)); for (let y = 0; y < h; y++) { const t = clamp((Math.abs(y / h - 0.5) - 0.12) / 0.3, 0, 1) * k; if (!t) continue; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[i + c] += (b[i + c] - d[i + c]) * t; } } }],
    edges: ['Outline', (im, k) => { const d = im.data, w = im.width, h = im.height, s = new Uint8ClampedArray(d); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4, gx = lumOf(s, i + 4) - lumOf(s, i - 4), gy = lumOf(s, i + w * 4) - lumOf(s, i - w * 4), v = 255 - clamp(Math.sqrt(gx * gx + gy * gy) * 3, 0, 255); for (let c = 0; c < 3; c++) d[i + c] = s[i + c] + (v - s[i + c]) * k; } }],
  };
  // ready-made looks: they only move the Light & colour sliders, so each one can be fine-tuned afterwards
  const LOOKS = {
    Vivid: { contrast: 14, sat: 22, vib: 25, clarity: 12 }, Soft: { contrast: -12, fade: 22, sat: -8, hi: -10 }, Warm: { temp: 22, sat: 8, hi: -6 }, Cool: { temp: -22, tint: -4, contrast: 6 },
    Dramatic: { contrast: 32, sh: -16, hi: -14, sat: -12, clarity: 30, vig: 30 }, Faded: { fade: 46, contrast: -8, sat: -22 }, Golden: { temp: 30, tint: 8, exposure: 6, vig: 16, fade: 10 },
    Crisp: { sharpen: 45, clarity: 22, contrast: 8 }, Moody: { exposure: -10, contrast: 18, sat: -28, temp: -8, vig: 38 }, Film: { fade: 20, grain: 20, temp: 8, contrast: 8, sat: -10 }, Bright: { exposure: 16, sh: 24, sat: 8 }, 'Night fix': { exposure: 22, sh: 40, denoise: 50, contrast: 6 },
  };

  // ---------- the editor ----------
  P.edit = (src, startTab) => new Promise((resolve) => {
    let work = null, orig = null, view = null, vctx = null, ov = null, octx = null, mcv = null, hasSel = false;
    let zoom = 1, tab = startTab || 'crop', busy = false, comparing = false, dirty = false;
    const undo = [], redo = [];
    let pv = null, pvScale = 1;                                  // the small copy the sliders work on
    const A = Object.assign({}, ZERO);                           // Light & colour sliders
    let fx = null, fxK = 0.8; const fxO = { a: '#1b2a49', b: '#ffd27a' };
    let crop = null, cropRatio = 0, angle = 0;
    let brush = 'heal', bSize = 40, bPow = 60, cloneSrc = null, paintCol = '#ff3b30';
    let selTool = 'rect', selTol = 32, selWhole = false, feather = 0;
    let lockRatio = true;
    const stage = el('div', { class: 'photo-stage' }), panel = el('div', { class: 'photo-panel' }), tabs = el('div', { class: 'photo-tabs' }), info = el('span', { class: 'photo-info' });
    const holder = el('div', { class: 'photo-holder' });
    stage.appendChild(holder);
    const box = el('div', { class: 'photo', tabindex: '-1' });
    const say = (t) => CC.toast(t);
    const working = async (label, fn) => { if (busy) return; busy = true; info.textContent = label; box.classList.add('busy'); await new Promise((r) => setTimeout(r, 30)); try { await fn(); } catch (e) { say('That did not work: ' + (e.message || e)); } busy = false; box.classList.remove('busy'); status(); };
    const status = () => { info.textContent = `${work.width} × ${work.height} px · ${Math.round(zoom * 100)}%${hasSel ? ' · part selected: changes touch only that part' : ''}`; };

    const push = () => { undo.push({ c: copyOf(work), m: hasSel ? copyOf(mcv) : null }); let bytes = 0; for (const u of undo) bytes += u.c.width * u.c.height * 4; while (undo.length > 30 || (bytes > 420e6 && undo.length > 2)) { const u = undo.shift(); bytes -= u.c.width * u.c.height * 4; } redo.length = 0; dirty = true; };
    const restore = (from, to) => { const u = from.pop(); if (!u) return; to.push({ c: copyOf(work), m: hasSel ? copyOf(mcv) : null }); setWork(u.c, true); if (u.m && u.m.width === work.width) { mcv = u.m; hasSel = true; } else clearSel(); refresh(); };
    const setWork = (c, keepSel) => { work = c; if (!keepSel || !mcv || mcv.width !== work.width || mcv.height !== work.height) { mcv = mk(work.width, work.height); hasSel = false; } pv = null; crop = null; angle = 0; layout(); };
    const layout = () => {
      if (!work) return;   // the picture is still loading
      const side = Math.max(work.width, work.height), k = Math.min(1, 1700 / side);
      if (!view || view.width !== Math.round(work.width * k) || view.height !== Math.round(work.height * k)) {
        view = mk(work.width * k, work.height * k); view.className = 'photo-view'; vctx = view.getContext('2d');
        ov = mk(10, 10); ov.className = 'photo-ov'; octx = ov.getContext('2d');
        holder.innerHTML = ''; holder.append(view, ov);
        ov.addEventListener('mousedown', down);
        ov.addEventListener('mousemove', hover);
        ov.addEventListener('mouseleave', () => { cursor = null; overlay(); });
      }
      const cw = work.width * zoom, ch = work.height * zoom;
      Object.assign(holder.style, { width: cw + 'px', height: ch + 'px' });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ov.width = Math.max(1, Math.round(cw * dpr)); ov.height = Math.max(1, Math.round(ch * dpr));
      draw(); overlay(); status();
    };
    const fit = () => { if (!work) return; const r = stage.getBoundingClientRect(); zoom = clamp(Math.min((r.width - 48) / work.width, (r.height - 48) / work.height), 0.02, 8); if (!isFinite(zoom) || zoom <= 0) zoom = 0.25; layout(); };
    const draw = (from) => { vctx.clearRect(0, 0, view.width, view.height); vctx.drawImage(comparing ? orig : (from || work), 0, 0, view.width, view.height); view.style.transform = tab === 'crop' && angle ? `rotate(${angle}deg)` : ''; };
    const maskData = () => (hasSel ? mcv.getContext('2d').getImageData(0, 0, mcv.width, mcv.height).data : null);

    // ----- preview of slider work -----
    const makePv = () => { const k = Math.min(1, 1000 / Math.max(work.width, work.height)); pvScale = k; pv = { c: mk(work.width * k, work.height * k), m: null }; pv.c.getContext('2d').drawImage(work, 0, 0, pv.c.width, pv.c.height); pv.d = pv.c.getContext('2d').getImageData(0, 0, pv.c.width, pv.c.height); if (hasSel) { const m = mk(pv.c.width, pv.c.height); m.getContext('2d').drawImage(mcv, 0, 0, m.width, m.height); pv.m = m.getContext('2d').getImageData(0, 0, m.width, m.height).data; } };
    const blendMask = (out, old, m) => { if (!m) return; const d = out.data; for (let i = 0; i < d.length; i += 4) { const a = m[i + 3] / 255; if (a >= 1) continue; d[i] = old[i] + (d[i] - old[i]) * a; d[i + 1] = old[i + 1] + (d[i + 1] - old[i + 1]) * a; d[i + 2] = old[i + 2] + (d[i + 2] - old[i + 2]) * a; d[i + 3] = old[i + 3] + (d[i + 3] - old[i + 3]) * a; } };
    const process = (img, scale) => { if (tab === 'fx' && fx) FX[fx][1](img, fxK, fxO, scale); else adjust(img, A, scale); return img; };
    const pending = () => (tab === 'fx' ? !!fx : !isZero(A));
    let pvTimer = 0;
    const preview = () => { cancelAnimationFrame(pvTimer); pvTimer = requestAnimationFrame(() => { if (!pending()) { draw(); hist(); return; } if (!pv) makePv(); const img = new ImageData(new Uint8ClampedArray(pv.d.data), pv.d.width, pv.d.height); process(img, pvScale); blendMask(img, pv.d.data, pv.m); const c = mk(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0); draw(c); hist(img); }); };
    const bake = (label = 'Applying…') => working(label, async () => { if (!pending()) return; push(); const x = work.getContext('2d'), old = x.getImageData(0, 0, work.width, work.height), img = new ImageData(new Uint8ClampedArray(old.data), old.width, old.height); process(img, 1); blendMask(img, old.data, maskData()); x.putImageData(img, 0, 0); Object.assign(A, ZERO); fx = null; pv = null; draw(); renderPanel(); });
    let histCv = null;
    const hist = (img) => { if (!histCv || !histCv.isConnected) return; if (!img) { if (!pv) makePv(); img = pv.d; } const b = new Uint32Array(256), d = img.data; for (let i = 0; i < d.length; i += 16) b[lumOf(d, i) | 0]++; let mx = 1; for (let i = 1; i < 255; i++) mx = Math.max(mx, b[i]); const x = histCv.getContext('2d'); x.clearRect(0, 0, 256, 60); x.fillStyle = 'rgba(128,128,128,.85)'; for (let i = 0; i < 256; i++) { const hh = Math.min(60, (b[i] / mx) * 58); x.fillRect(i, 60 - hh, 1, hh); } };

    // ----- pointer → picture pixels -----
    const at = (e) => { const r = ov.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * work.width, ((e.clientY - r.top) / r.height) * work.height]; };
    let cursor = null;
    const overlay = () => {
      const k = ov.width / work.width; octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, ov.width, ov.height); octx.setTransform(k, 0, 0, k, 0, 0);
      const px = 1 / k;
      if (tab === 'crop' && crop) {
        octx.fillStyle = 'rgba(0,0,0,.55)'; octx.beginPath(); octx.rect(0, 0, work.width, work.height); octx.rect(crop.x, crop.y, crop.w, crop.h); octx.fill('evenodd');
        octx.strokeStyle = '#fff'; octx.lineWidth = 1.5 * px; octx.strokeRect(crop.x, crop.y, crop.w, crop.h);
        octx.lineWidth = 0.6 * px; octx.strokeStyle = 'rgba(255,255,255,.6)'; octx.beginPath(); for (let i = 1; i < 3; i++) { octx.moveTo(crop.x + (crop.w * i) / 3, crop.y); octx.lineTo(crop.x + (crop.w * i) / 3, crop.y + crop.h); octx.moveTo(crop.x, crop.y + (crop.h * i) / 3); octx.lineTo(crop.x + crop.w, crop.y + (crop.h * i) / 3); } octx.stroke();
        octx.fillStyle = '#fff'; for (const [hx, hy] of handles()) octx.fillRect(hx - 5 * px, hy - 5 * px, 10 * px, 10 * px);
      }
      if (hasSel && tab !== 'crop') { const t = mk(ov.width, ov.height), tx = t.getContext('2d'); tx.fillStyle = 'rgba(10,20,60,.5)'; tx.fillRect(0, 0, t.width, t.height); tx.globalCompositeOperation = 'destination-out'; tx.drawImage(mcv, 0, 0, t.width, t.height); octx.setTransform(1, 0, 0, 1, 0, 0); octx.drawImage(t, 0, 0); octx.setTransform(k, 0, 0, k, 0, 0); }
      if (selDraft) { octx.strokeStyle = '#fff'; octx.lineWidth = 1.5 * px; octx.setLineDash([6 * px, 4 * px]); octx.beginPath(); if (selDraft.pts) { selDraft.pts.forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y))); } else if (selTool === 'ellipse') octx.ellipse(selDraft.x + selDraft.w / 2, selDraft.y + selDraft.h / 2, Math.abs(selDraft.w / 2), Math.abs(selDraft.h / 2), 0, 0, 6.2832); else octx.rect(selDraft.x, selDraft.y, selDraft.w, selDraft.h); octx.stroke(); octx.setLineDash([]); }
      if (tab === 'retouch' && cursor) { octx.strokeStyle = '#fff'; octx.lineWidth = 1.5 * px; octx.beginPath(); octx.arc(cursor[0], cursor[1], bSize / 2, 0, 6.2832); octx.stroke(); octx.strokeStyle = 'rgba(0,0,0,.6)'; octx.lineWidth = 0.7 * px; octx.beginPath(); octx.arc(cursor[0], cursor[1], bSize / 2 + px, 0, 6.2832); octx.stroke(); if (brush === 'heal' && cloneSrc) { octx.strokeStyle = '#4cd964'; octx.beginPath(); octx.moveTo(cloneSrc[0] - 8 * px, cloneSrc[1]); octx.lineTo(cloneSrc[0] + 8 * px, cloneSrc[1]); octx.moveTo(cloneSrc[0], cloneSrc[1] - 8 * px); octx.lineTo(cloneSrc[0], cloneSrc[1] + 8 * px); octx.stroke(); } }
    };
    const hover = (e) => { if (tab === 'retouch') { cursor = at(e); overlay(); } };

    // ----- crop -----
    const handles = () => { const c = crop; return [[c.x, c.y], [c.x + c.w / 2, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h / 2], [c.x + c.w, c.y + c.h], [c.x + c.w / 2, c.y + c.h], [c.x, c.y + c.h], [c.x, c.y + c.h / 2]]; };
    const fullCrop = () => { crop = { x: 0, y: 0, w: work.width, h: work.height }; if (cropRatio) { const r = cropRatio; let w = work.width, h = w / r; if (h > work.height) { h = work.height; w = h * r; } crop = { x: (work.width - w) / 2, y: (work.height - h) / 2, w, h }; } };
    const cropDown = (e) => {
      const [x, y] = at(e), grab = 12 / zoom; let hit = -1;
      handles().forEach(([hx, hy], i) => { if (Math.abs(x - hx) < grab && Math.abs(y - hy) < grab) hit = i; });
      const inside = x > crop.x && x < crop.x + crop.w && y > crop.y && y < crop.y + crop.h, c0 = Object.assign({}, crop);
      const mv = (m) => {
        const [mx, my] = at(m); let { x: cx, y: cy, w: cw, h: chh } = c0; const x2 = c0.x + c0.w, y2 = c0.y + c0.h;
        if (hit < 0) {
          if (inside) { cx = clamp(c0.x + mx - x, 0, work.width - cw); cy = clamp(c0.y + my - y, 0, work.height - chh); } else { cx = Math.min(x, mx); cy = Math.min(y, my); cw = Math.abs(mx - x); chh = Math.abs(my - y); if (cropRatio) chh = cw / cropRatio; }
        } else {
          let l = c0.x, t = c0.y, r = x2, b = y2;
          if ([0, 6, 7].includes(hit)) l = Math.min(mx, r - 8); if ([2, 3, 4].includes(hit)) r = Math.max(mx, l + 8); if ([0, 1, 2].includes(hit)) t = Math.min(my, b - 8); if ([4, 5, 6].includes(hit)) b = Math.max(my, t + 8);
          if (cropRatio) { if ([1, 5].includes(hit)) { const w2 = (b - t) * cropRatio, mid = (l + r) / 2; l = mid - w2 / 2; r = mid + w2 / 2; } else { const h2 = (r - l) / cropRatio; if ([0, 1, 2].includes(hit)) t = b - h2; else b = t + h2; } }
          cx = l; cy = t; cw = r - l; chh = b - t;
        }
        cx = clamp(cx, 0, work.width - 4); cy = clamp(cy, 0, work.height - 4); cw = clamp(cw, 4, work.width - cx); chh = clamp(chh, 4, work.height - cy);
        if (cropRatio && hit >= 0) { if (cw / chh > cropRatio) cw = chh * cropRatio; else chh = cw / cropRatio; }
        crop = { x: cx, y: cy, w: cw, h: chh }; overlay(); sizeLabel();
      };
      drag(mv, () => renderPanel());
    };
    let sizeEl = null;
    const sizeLabel = () => { if (sizeEl && crop) sizeEl.textContent = `${Math.round(crop.w)} × ${Math.round(crop.h)} px`; };
    const applyCrop = () => working('Cropping…', async () => {
      push();
      let src = work, c = crop || { x: 0, y: 0, w: work.width, h: work.height };
      if (angle) { // turn the whole picture, then keep the biggest upright rectangle that has no empty corners
        const a = (angle * Math.PI) / 180, co = Math.abs(Math.cos(a)), si = Math.abs(Math.sin(a)), W = work.width, H = work.height, long = Math.max(W, H), short = Math.min(W, H);
        let iw, ih; if (short <= 2 * si * co * long || Math.abs(si - co) < 1e-6) { const x = 0.5 * short; [iw, ih] = W >= H ? [x / si, x / co] : [x / co, x / si]; } else { const c2 = co * co - si * si; iw = (W * co - H * si) / c2; ih = (H * co - W * si) / c2; }
        const t = mk(iw, ih), tx = t.getContext('2d'); tx.translate(t.width / 2, t.height / 2); tx.rotate(a * Math.sign(angle)); tx.drawImage(work, -W / 2, -H / 2);
        const kx = t.width / W, ky = t.height / H; src = t; c = crop && (crop.w < W - 1 || crop.h < H - 1) ? { x: crop.x * kx, y: crop.y * ky, w: crop.w * kx, h: crop.h * ky } : { x: 0, y: 0, w: t.width, h: t.height };
      }
      const o = mk(c.w, c.h); o.getContext('2d').drawImage(src, -Math.round(c.x), -Math.round(c.y));
      setWork(o); fit(); renderPanel();
    });
    const turn = (q) => working('Turning…', async () => { push(); const o = q % 2 ? mk(work.height, work.width) : mk(work.width, work.height), x = o.getContext('2d'); x.translate(o.width / 2, o.height / 2); x.rotate((q * Math.PI) / 2); x.drawImage(work, -work.width / 2, -work.height / 2); setWork(o); fit(); renderPanel(); });
    const flip = (hz) => working('Flipping…', async () => { push(); const o = mk(work.width, work.height), x = o.getContext('2d'); x.translate(hz ? o.width : 0, hz ? 0 : o.height); x.scale(hz ? -1 : 1, hz ? 1 : -1); x.drawImage(work, 0, 0); setWork(o); layout(); });

    // ----- selections -----
    let selDraft = null;
    const clearSel = () => { mcv.getContext('2d').clearRect(0, 0, mcv.width, mcv.height); hasSel = false; pv = null; };
    const selApply = (drawShape, e) => { const x = mcv.getContext('2d'); if (!hasSel || !(e.shiftKey || e.altKey)) x.clearRect(0, 0, mcv.width, mcv.height); x.globalCompositeOperation = e.altKey && hasSel ? 'destination-out' : 'source-over'; x.fillStyle = '#fff'; drawShape(x); x.globalCompositeOperation = 'source-over'; hasSel = true; pv = null; if (feather) featherSel(feather); checkSel(); };
    const checkSel = () => { const d = mcv.getContext('2d').getImageData(0, 0, mcv.width, mcv.height).data; let any = false; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 8) { any = true; break; } if (!any) for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { any = true; break; } hasSel = any; };
    const featherSel = (r) => { const x = mcv.getContext('2d'), im = x.getImageData(0, 0, mcv.width, mcv.height); im.data.set(softBlur(im.data, mcv.width, mcv.height, r)); x.putImageData(im, 0, 0); pv = null; };
    const wand = (px, py, e) => {
      const w = work.width, h = work.height, d = work.getContext('2d').getImageData(0, 0, w, h).data, x0 = clamp(px | 0, 0, w - 1), y0 = clamp(py | 0, 0, h - 1), i0 = (y0 * w + x0) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], a0 = d[i0 + 3], tol = selTol * 3;
      const hit = new Uint8Array(w * h), same = (p) => { const i = p * 4; return Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) + Math.abs(d[i + 3] - a0) <= tol; };
      if (selWhole) { for (let p = 0; p < w * h; p++) if (same(p)) hit[p] = 1; } else {
        const st = [y0 * w + x0]; hit[st[0]] = 1;
        while (st.length) { const p = st.pop(), x = p % w; if (x > 0 && !hit[p - 1] && same(p - 1)) { hit[p - 1] = 1; st.push(p - 1); } if (x < w - 1 && !hit[p + 1] && same(p + 1)) { hit[p + 1] = 1; st.push(p + 1); } if (p >= w && !hit[p - w] && same(p - w)) { hit[p - w] = 1; st.push(p - w); } if (p < w * (h - 1) && !hit[p + w] && same(p + w)) { hit[p + w] = 1; st.push(p + w); } }
      }
      const t = mk(w, h), tx = t.getContext('2d'), im = tx.createImageData(w, h); for (let p = 0; p < w * h; p++) if (hit[p]) { im.data[p * 4] = im.data[p * 4 + 1] = im.data[p * 4 + 2] = 255; im.data[p * 4 + 3] = 255; } tx.putImageData(im, 0, 0);
      selApply((x) => x.drawImage(t, 0, 0), e);
    };
    const selDown = (e) => {
      const [x, y] = at(e);
      if (selTool === 'wand') { wand(x, y, e); overlay(); status(); renderPanel(); return; }
      selDraft = selTool === 'lasso' ? { pts: [[x, y]] } : { x, y, w: 0, h: 0 };
      drag((m) => { const [mx, my] = at(m); if (selDraft.pts) selDraft.pts.push([mx, my]); else { selDraft.w = mx - x; selDraft.h = my - y; } overlay(); }, (m) => {
        const s = selDraft; selDraft = null;
        if (s.pts ? s.pts.length > 2 : Math.abs(s.w) > 2 && Math.abs(s.h) > 2) selApply((c) => { c.beginPath(); if (s.pts) s.pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); else if (selTool === 'ellipse') c.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.abs(s.w / 2), Math.abs(s.h / 2), 0, 0, 6.2832); else c.rect(s.x, s.y, s.w, s.h); c.fill(); }, m);
        else if (!(m.shiftKey || m.altKey)) clearSel();
        overlay(); status(); renderPanel();
      });
    };
    const selBox = () => { const w = mcv.width, h = mcv.height, d = mcv.getContext('2d').getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
    const selPiece = () => { const b = selBox(); if (!b) return null; const o = mk(b.w, b.h), x = o.getContext('2d'); x.drawImage(work, -b.x, -b.y); x.globalCompositeOperation = 'destination-in'; x.drawImage(mcv, -b.x, -b.y); return o; };
    const selDo = (what) => working('Working…', async () => {
      if (!hasSel) return say('Select a part of the picture first.');
      if (what === 'copy') { const o = selPiece(); if (o) CC.Pic.card(o.toDataURL('image/png'), 'The part you selected'); return; }
      push(); const x = work.getContext('2d');
      if (what === 'crop') { const b = selBox(); const o = mk(b.w, b.h); o.getContext('2d').drawImage(work, -b.x, -b.y); setWork(o); fit(); }
      if (what === 'erase') { x.globalCompositeOperation = 'destination-out'; x.drawImage(mcv, 0, 0); x.globalCompositeOperation = 'source-over'; }
      if (what === 'keep') { x.globalCompositeOperation = 'destination-in'; x.drawImage(mcv, 0, 0); x.globalCompositeOperation = 'source-over'; const b = selBox(); const o = mk(b.w, b.h); o.getContext('2d').drawImage(work, -b.x, -b.y); setWork(o); fit(); }
      if (what === 'fill') { const t = mk(work.width, work.height), tx = t.getContext('2d'); tx.fillStyle = paintCol; tx.fillRect(0, 0, t.width, t.height); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(mcv, 0, 0); x.drawImage(t, 0, 0); }
      pv = null; draw(); overlay(); renderPanel();
    });

    // ----- retouch brushes -----
    const BRUSH = { heal: 'Clone / heal', spot: 'Spot remover', blur: 'Blur', sharp: 'Sharpen', dodge: 'Lighten', burn: 'Darken', satp: 'More colour', satm: 'Less colour', smudge: 'Smudge', paint: 'Paint', erase: 'Erase', redeye: 'Red-eye fix' };
    const stamp = (x, y, st) => {
      const r = Math.max(1, bSize / 2), x0 = Math.floor(x - r), y0 = Math.floor(y - r), n = Math.ceil(r * 2) + 1, cx = work.getContext('2d');
      const im = cx.getImageData(x0, y0, n, n), d = im.data, k = bPow / 100, pc = hex(paintCol);
      let srcD = null, blurD = null;
      if (brush === 'heal' && st.off) srcD = st.snap.getContext('2d').getImageData(x0 + st.off[0], y0 + st.off[1], n, n).data;
      if (brush === 'blur' || brush === 'sharp') blurD = boxBlur(d, n, n, Math.max(1, Math.round(r / 6)));
      if (brush === 'smudge' && !st.carry) st.carry = new Float32Array(d);
      const m = hasSel ? mcv.getContext('2d').getImageData(x0, y0, n, n).data : null;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dist = Math.sqrt((i + x0 + 0.5 - x) * (i + x0 + 0.5 - x) + (j + y0 + 0.5 - y) * (j + y0 + 0.5 - y)) / r; if (dist >= 1) continue;
        const p = (j * n + i) * 4; let wgt = (1 - dist * dist) * k; if (m) wgt *= m[p + 3] / 255; if (wgt <= 0) continue;
        if (brush === 'heal' && srcD) { const ww = Math.min(1, (1 - dist) * 2.2) * (m ? m[p + 3] / 255 : 1); for (let c = 0; c < 4; c++) d[p + c] += (srcD[p + c] - d[p + c]) * ww; } else if (brush === 'blur') { for (let c = 0; c < 3; c++) d[p + c] += (blurD[p + c] - d[p + c]) * wgt; } else if (brush === 'sharp') { for (let c = 0; c < 3; c++) d[p + c] += (d[p + c] - blurD[p + c]) * wgt * 0.8; } else if (brush === 'dodge') { for (let c = 0; c < 3; c++) d[p + c] += (255 - d[p + c]) * wgt * 0.12; } else if (brush === 'burn') { for (let c = 0; c < 3; c++) d[p + c] -= d[p + c] * wgt * 0.12; } else if (brush === 'satp' || brush === 'satm') { const L = lumOf(d, p), f = brush === 'satp' ? wgt * 0.15 : -wgt * 0.15; for (let c = 0; c < 3; c++) d[p + c] = L + (d[p + c] - L) * (1 + f); } else if (brush === 'paint') { for (let c = 0; c < 3; c++) d[p + c] += (pc[c] - d[p + c]) * wgt * 0.5; d[p + 3] += (255 - d[p + 3]) * wgt * 0.5; } else if (brush === 'erase') { d[p + 3] -= d[p + 3] * wgt * 0.6; } else if (brush === 'smudge') { for (let c = 0; c < 4; c++) { const v = d[p + c]; d[p + c] = v + (st.carry[p + c] - v) * wgt * 0.7; st.carry[p + c] = st.carry[p + c] * 0.6 + v * 0.4; } } else if (brush === 'redeye') { const rr = d[p], g = d[p + 1], b = d[p + 2]; if (rr > 70 && rr > (g + b) * 0.82) { const v = (g + b) / 2; d[p] = rr + (v * 0.7 - rr) * Math.min(1, wgt * 3); } }
      }
      cx.putImageData(im, x0, y0);
    };
    // one click: the blemish is covered with the nearby patch that matches its surroundings best
    const spot = (x, y) => {
      const r = Math.max(3, bSize / 2), cx = work.getContext('2d'), n = Math.ceil(r * 2) + 1, x0 = Math.floor(x - r), y0 = Math.floor(y - r), here = cx.getImageData(x0, y0, n, n).data;
      let best = null, bestErr = Infinity;
      for (let a = 0; a < 12; a++) for (const dist of [2.2, 3.2]) { const ox = Math.round(Math.cos((a * Math.PI) / 6) * r * dist), oy = Math.round(Math.sin((a * Math.PI) / 6) * r * dist); if (x0 + ox < 0 || y0 + oy < 0 || x0 + ox + n > work.width || y0 + oy + n > work.height) continue; const there = cx.getImageData(x0 + ox, y0 + oy, n, n).data; let err = 0, cnt = 0; for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) { const dd = Math.sqrt((i - r) * (i - r) + (j - r) * (j - r)) / r; if (dd < 0.85 || dd > 1.15) continue; const p = (j * n + i) * 4; err += Math.abs(here[p] - there[p]) + Math.abs(here[p + 1] - there[p + 1]) + Math.abs(here[p + 2] - there[p + 2]); cnt++; } err /= cnt || 1; if (err < bestErr) { bestErr = err; best = there; } }
      if (!best) return;
      const im = cx.getImageData(x0, y0, n, n), d = im.data; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const dd = Math.sqrt((i - r) * (i - r) + (j - r) * (j - r)) / r; if (dd >= 1) continue; const p = (j * n + i) * 4, w = Math.min(1, (1 - dd) * 3); for (let c = 0; c < 3; c++) d[p + c] += (best[p + c] - d[p + c]) * w; }
      cx.putImageData(im, x0, y0);
    };
    const brushDown = (e) => {
      const [x, y] = at(e);
      if (brush === 'heal' && (e.altKey || !cloneSrc)) { cloneSrc = [x, y]; overlay(); say('Source set. Now paint over the part to cover.'); renderPanel(); return; }
      push();
      if (brush === 'spot') { spot(x, y); draw(); return; }
      const st = { snap: brush === 'heal' ? copyOf(work) : null, off: brush === 'heal' ? [Math.round(cloneSrc[0] - x), Math.round(cloneSrc[1] - y)] : null, carry: null };
      let lx = x, ly = y; stamp(x, y, st); draw();
      drag((m) => { const [mx, my] = at(m), dist = Math.hypot(mx - lx, my - ly), step = Math.max(1, bSize / 5); if (dist < step) return; for (let t = step; t <= dist; t += step) stamp(lx + ((mx - lx) * t) / dist, ly + ((my - ly) * t) / dist, st); lx = mx; ly = my; cursor = [mx, my]; draw(); overlay(); }, () => { pv = null; });
    };

    const drag = (mv, up) => { const u = (m) => { document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', u, true); if (up) up(m); }; document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', u, true); };
    const down = (e) => { if (busy || e.button !== 0) return; e.preventDefault(); if (tab === 'crop') { if (!crop) fullCrop(); cropDown(e); } else if (tab === 'select') selDown(e); else if (tab === 'retouch') brushDown(e); };

    // ----- the side panel -----
    const b = (label, fn, title, on) => el('button', { class: 'pbtn' + (on ? ' on' : ''), title: title || '', onclick: fn }, label);
    const slide = (label, obj, key, min, max, step, onInput, def) => { const out = el('output', {}, String(obj[key])), s = el('input', { type: 'range', min, max, step, value: obj[key], oninput: (e) => { obj[key] = +e.target.value; out.textContent = String(obj[key]); onInput && onInput(); }, ondblclick: (e) => { obj[key] = def == null ? 0 : def; e.target.value = obj[key]; out.textContent = String(obj[key]); onInput && onInput(); } }); return el('label', { class: 'prow', title: 'Double-click the slider to reset it' }, el('span', {}, label), s, out); };
    const TABS = [['crop', 'Crop & turn'], ['light', 'Light & colour'], ['fx', 'Effects'], ['retouch', 'Retouch'], ['select', 'Select & cut out'], ['size', 'Resize']];
    const go = async (t) => { if (t === tab) return; if (pending() && (tab === 'light' || tab === 'fx')) await bake(); tab = t; if (t === 'crop' && !crop) fullCrop(); renderTabs(); renderPanel(); draw(); overlay(); };
    const renderTabs = () => { tabs.innerHTML = ''; TABS.forEach(([k, l]) => tabs.append(el('button', { class: tab === k ? 'on' : '', onclick: () => go(k) }, l))); };
    const renderPanel = () => {
      panel.innerHTML = ''; histCv = null; sizeEl = null;
      const h = (t) => el('h4', {}, t), row = (...k) => el('div', { class: 'pgrid' }, ...k), hint = (t) => el('p', { class: 'hint' }, t);
      if (tab === 'crop') {
        if (!crop) fullCrop();
        sizeEl = el('b', {});
        const R = [[0, 'Free'], [work.width / work.height, 'Same shape'], [1, 'Square'], [4 / 3, '4:3'], [3 / 2, '3:2'], [16 / 9, '16:9'], [3 / 4, '3:4'], [2 / 3, '2:3'], [9 / 16, '9:16'], [4 / 5, '4:5'], [8.5 / 11, 'US Letter'], [210 / 297, 'A4']];
        panel.append(h('Shape of the crop'), row(R.map(([r, l]) => b(l, () => { cropRatio = r; fullCrop(); overlay(); renderPanel(); }, '', Math.abs(cropRatio - r) < 1e-6))),
          el('p', { class: 'hint' }, 'Drag the corners or sides on the picture. Drag inside the box to move it. Size: ', sizeEl),
          h('Turn and flip'), row(b('⟲ Left', () => turn(3)), b('⟳ Right', () => turn(1)), b('↔ Flip', () => flip(true)), b('↕ Flip', () => flip(false))),
          h('Straighten'), slide('Angle', { get a() { return angle; }, set a(v) { angle = v; } }, 'a', -45, 45, 0.5, () => draw()),
          row(b('Apply crop', () => applyCrop(), 'Cuts the picture to the box (and straightens it)', true), b('Reset', () => { cropRatio = 0; angle = 0; fullCrop(); draw(); overlay(); renderPanel(); })));
        sizeLabel();
      } else if (tab === 'light') {
        histCv = el('canvas', { width: 256, height: 60, class: 'photo-hist' });
        const s = (l, k, mn, mx, st = 1, def) => slide(l, A, k, mn, mx, st, preview, def);
        panel.append(histCv, row(b('Auto light', () => { if (!pv) makePv(); const hb = new Uint32Array(256), d = pv.d.data; let n = 0; for (let i = 0; i < d.length; i += 4) { hb[lumOf(d, i) | 0]++; n++; } let lo = 0, hi = 255, acc = 0; for (; lo < 255 && (acc += hb[lo]) < n * 0.005; lo++); acc = 0; for (; hi > 0 && (acc += hb[hi]) < n * 0.005; hi--); if (hi - lo > 20) { A.bp = lo; A.wp = hi; } renderPanel(); preview(); }, 'Stretches the darkest part to black and the brightest to white'),
          b('Auto colour', () => { if (!pv) makePv(); const d = pv.d.data; let r = 0, g = 0, bb = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; bb += d[i + 2]; } const m = (r + g + bb) / 3; A.rg = clamp(m / (r || 1), 0.6, 1.6); A.gg = clamp(m / (g || 1), 0.6, 1.6); A.bg = clamp(m / (bb || 1), 0.6, 1.6); preview(); }, 'Removes a colour cast'),
          b('Reset all', () => { Object.assign(A, ZERO); renderPanel(); preview(); })),
          h('Looks'), row(Object.entries(LOOKS).map(([n, v]) => b(n, () => { Object.assign(A, ZERO, v); renderPanel(); preview(); }))),
          h('Light'), s('Exposure', 'exposure', -100, 100), s('Brightness', 'bright', -100, 100), s('Contrast', 'contrast', -100, 100), s('Highlights', 'hi', -100, 100), s('Shadows', 'sh', -100, 100),
          h('Levels'), s('Black point', 'bp', 0, 120), s('White point', 'wp', 135, 255, 1, 255), s('Midtones', 'gamma', 0.3, 3, 0.05, 1),
          h('Colour'), s('Saturation', 'sat', -100, 100), s('Vibrance', 'vib', -100, 100), s('Warmth', 'temp', -100, 100), s('Tint', 'tint', -100, 100), s('Hue', 'hue', -180, 180),
          h('Detail'), s('Sharpen', 'sharpen', 0, 100), s('Clarity', 'clarity', -100, 100), s('Blur', 'blur', 0, 100), s('Smooth noise', 'denoise', 0, 100),
          h('Finish'), s('Fade', 'fade', 0, 100), s('Vignette', 'vig', -100, 100), s('Film grain', 'grain', 0, 100),
          row(b('Apply', () => bake(), 'Makes these changes part of the picture', true)), hint(hasSel ? 'Only the selected part changes.' : 'Tip: select a part first (Select & cut out) to change only that part.'));
        hist();
      } else if (tab === 'fx') {
        panel.append(h('Effect'), row(Object.entries(FX).map(([k, v]) => b(v[0], () => { fx = fx === k ? null : k; renderPanel(); preview(); }, '', fx === k))),
          slide('Strength', { get k() { return Math.round(fxK * 100); }, set k(v) { fxK = v / 100; } }, 'k', 5, 100, 1, preview, 80),
          fx === 'duotone' ? row(el('label', { class: 'prow' }, el('span', {}, 'Dark colour'), el('input', { type: 'color', value: fxO.a, oninput: (e) => { fxO.a = e.target.value; preview(); } })), el('label', { class: 'prow' }, el('span', {}, 'Light colour'), el('input', { type: 'color', value: fxO.b, oninput: (e) => { fxO.b = e.target.value; preview(); } }))) : null,
          row(b('Apply', () => bake(), 'Makes the effect part of the picture', true), b('None', () => { fx = null; renderPanel(); preview(); })), hint(hasSel ? 'Only the selected part changes.' : 'Effects can be stacked: apply one, then pick another.'));
      } else if (tab === 'retouch') {
        panel.append(h('Brush'), row(Object.entries(BRUSH).map(([k, l]) => b(l, () => { brush = k; renderPanel(); }, '', brush === k))),
          slide('Size', { get s() { return bSize; }, set s(v) { bSize = v; } }, 's', 4, 400, 1, null, 40), slide('Strength', { get s() { return bPow; }, set s(v) { bPow = v; } }, 's', 5, 100, 1, null, 60),
          brush === 'paint' ? el('label', { class: 'prow' }, el('span', {}, 'Colour'), el('input', { type: 'color', value: paintCol, oninput: (e) => { paintCol = e.target.value; } })) : null,
          brush === 'heal' ? row(b(cloneSrc ? 'Pick a new source' : 'Click the picture to set the source', () => { cloneSrc = null; overlay(); renderPanel(); })) : null,
          hint({ heal: 'First click a clean area (the source). Then paint over what you want to cover; the source follows your brush. Hold Option (Alt) and click to move the source.', spot: 'Click a blemish, a speck of dust or a small mark. It is covered with matching skin or background from next to it.', redeye: 'Paint over the red pupils.', erase: 'Rubs the picture away to see-through.', smudge: 'Drags colour along, like a finger in wet paint.' }[brush] || 'Paint on the picture. Several passes build the change up.'));
      } else if (tab === 'select') {
        const T = [['rect', 'Rectangle'], ['ellipse', 'Oval'], ['lasso', 'Freehand'], ['wand', 'Same colour']];
        panel.append(h('Select with'), row(T.map(([k, l]) => b(l, () => { selTool = k; renderPanel(); }, '', selTool === k))),
          selTool === 'wand' ? slide('How close a colour must be', { get s() { return selTol; }, set s(v) { selTol = v; } }, 's', 1, 120, 1, null, 32) : null,
          selTool === 'wand' ? el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: selWhole, onchange: (e) => { selWhole = e.target.checked; } }), 'Everywhere in the picture, not only touching') : null,
          slide('Soft edge', { get s() { return feather; }, set s(v) { feather = v; } }, 's', 0, 60, 1, null, 0),
          hint('Drag on the picture (or click, for Same colour). Hold Shift to add to the selection, Option (Alt) to take away.'),
          row(b('Everything', () => { const x = mcv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, mcv.width, mcv.height); hasSel = true; pv = null; overlay(); status(); }), b('Nothing', () => { clearSel(); overlay(); status(); }),
            b('Swap', () => { const x = mcv.getContext('2d'); x.globalCompositeOperation = 'xor'; x.fillStyle = '#fff'; x.fillRect(0, 0, mcv.width, mcv.height); x.globalCompositeOperation = 'source-over'; checkSel(); pv = null; overlay(); status(); }, 'Selects everything that was not selected'),
            b('Soften edge now', () => { if (hasSel) { featherSel(Math.max(2, feather || 6)); overlay(); } })),
          h('With the selected part'), row(b('Copy it', () => selDo('copy'), 'A picture of just this part, to copy, save or place', true), b('Crop to it', () => selDo('crop')), b('Cut it out (keep only this)', () => selDo('keep'), 'Everything else becomes see-through'), b('Erase it', () => selDo('erase'), 'This part becomes see-through'), b('Fill with colour', () => selDo('fill'))),
          el('label', { class: 'prow' }, el('span', {}, 'Fill colour'), el('input', { type: 'color', value: paintCol, oninput: (e) => { paintCol = e.target.value; } })),
          hint('While a part is selected, Light & colour, Effects and the Retouch brushes change only that part.'));
      } else {
        const wIn = el('input', { type: 'number', min: 1, max: 12000, value: work.width, class: 'wide-in' }), hIn = el('input', { type: 'number', min: 1, max: 12000, value: work.height, class: 'wide-in' }), r = work.width / work.height;
        wIn.oninput = () => { if (lockRatio) hIn.value = Math.max(1, Math.round(wIn.value / r)); }; hIn.oninput = () => { if (lockRatio) wIn.value = Math.max(1, Math.round(hIn.value * r)); };
        const resize = (w, hh) => working('Resizing…', async () => { w = clamp(Math.round(w), 1, 12000); hh = clamp(Math.round(hh), 1, 12000); push(); let c = work; while (c.width / 2 > w && c.height / 2 > hh) { const t = mk(c.width / 2, c.height / 2), tx = t.getContext('2d'); tx.imageSmoothingQuality = 'high'; tx.drawImage(c, 0, 0, t.width, t.height); c = t; } const o = mk(w, hh), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, hh); setWork(o); fit(); renderPanel(); });
        const pad = { n: 40 }; let padCol = '#ffffff';
        panel.append(h('Picture size (pixels)'), el('label', { class: 'prow' }, el('span', {}, 'Width'), wIn), el('label', { class: 'prow' }, el('span', {}, 'Height'), hIn),
          el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: lockRatio, onchange: (e) => { lockRatio = e.target.checked; } }), 'Keep the shape'),
          row(b('Resize', () => resize(+wIn.value, +hIn.value), '', true), b('25%', () => resize(work.width * 0.25, work.height * 0.25)), b('50%', () => resize(work.width * 0.5, work.height * 0.5)), b('200%', () => resize(work.width * 2, work.height * 2))),
          h('Border'), slide('Thickness', pad, 'n', 2, 400, 1, null, 40), el('label', { class: 'prow' }, el('span', {}, 'Colour'), el('input', { type: 'color', value: padCol, oninput: (e) => { padCol = e.target.value; } })),
          row(b('Add border', () => working('Adding…', async () => { push(); const o = mk(work.width + pad.n * 2, work.height + pad.n * 2), x = o.getContext('2d'); x.fillStyle = padCol; x.fillRect(0, 0, o.width, o.height); x.drawImage(work, pad.n, pad.n); setWork(o); fit(); renderPanel(); })),
            b('Round the corners', () => working('Rounding…', async () => { push(); const o = mk(work.width, work.height), x = o.getContext('2d'), rr = Math.min(work.width, work.height) * 0.08; x.beginPath(); x.moveTo(rr, 0); x.arcTo(o.width, 0, o.width, o.height, rr); x.arcTo(o.width, o.height, 0, o.height, rr); x.arcTo(0, o.height, 0, 0, rr); x.arcTo(0, 0, o.width, 0, rr); x.closePath(); x.clip(); x.drawImage(work, 0, 0); setWork(o); layout(); }))),
          hint('Making a picture much bigger than it was cannot add detail; it only spreads the same pixels out.'));
      }
    };

    const finish = async (keep) => {
      if (keep && pending() && (tab === 'light' || tab === 'fx')) await bake();
      if (keep && tab === 'crop' && crop && (angle || crop.w < work.width - 1 || crop.h < work.height - 1)) await applyCrop();
      document.removeEventListener('keydown', keys, true); removeEventListener('resize', fit); box.remove();
      if (!keep || !dirty) return resolve(null);
      // a picture with see-through parts stays PNG; a plain photo goes back as JPEG so the file does not balloon
      const d = work.getContext('2d').getImageData(0, 0, work.width, work.height).data; let clear = false; for (let i = 3; i < d.length; i += 4 * 53) if (d[i] < 250) { clear = true; break; }
      resolve(clear || /^data:image\/png/.test(src) && work.width * work.height < 1.5e6 ? work.toDataURL('image/png') : work.toDataURL('image/jpeg', 0.93));
    };
    const keys = (e) => {
      if (!box.isConnected || document.querySelector('.modal-back')) return; const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && k !== 'escape') return;
      if (mod && k === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) restore(redo, undo); else restore(undo, redo); } else if (k === 'escape') { e.preventDefault(); e.stopPropagation(); if (selDraft) { selDraft = null; overlay(); } else cancel(); } else if (k === '[' && tab === 'retouch') { bSize = Math.max(4, Math.round(bSize * 0.85)); overlay(); renderPanel(); } else if (k === ']' && tab === 'retouch') { bSize = Math.min(400, Math.round(bSize * 1.18) + 1); overlay(); renderPanel(); } else if (mod && (k === '=' || k === '+')) { e.preventDefault(); e.stopPropagation(); zoom = Math.min(8, zoom * 1.25); layout(); } else if (mod && k === '-') { e.preventDefault(); e.stopPropagation(); zoom = Math.max(0.02, zoom / 1.25); layout(); } else if (mod && k === '0') { e.preventDefault(); e.stopPropagation(); fit(); } else if (!mod) e.stopPropagation();
    };
    const cancel = async () => { if (dirty || pending()) { const ok = await CC.UI.modal('Leave the photo editor?', el('p', {}, 'Your changes to this picture will be dropped.'), [['Keep editing', null], ['Drop changes', true, 'accent']]); if (!ok) return; } finish(false); };
    const refresh = () => { pv = null; if (tab === 'crop') fullCrop(); draw(); overlay(); renderPanel(); status(); if (pending()) preview(); };
    const cmp = el('button', { class: 'pbtn', title: 'Hold down to see the picture as it was' }, 'Hold: before');
    cmp.addEventListener('mousedown', () => { comparing = true; draw(); }); const endCmp = () => { if (comparing) { comparing = false; if (pending()) preview(); else draw(); } }; cmp.addEventListener('mouseup', endCmp); cmp.addEventListener('mouseleave', endCmp);
    box.append(el('div', { class: 'photo-bar' }, el('b', {}, 'Photo editor'), tabs, el('span', { class: 'pv-sp' }), info,
      b('↶', () => restore(undo, redo), 'Undo (⌘Z)'), b('↷', () => restore(redo, undo), 'Redo (⇧⌘Z)'), b('−', () => { zoom = Math.max(0.02, zoom / 1.25); layout(); }, 'Smaller'), b('+', () => { zoom = Math.min(8, zoom * 1.25); layout(); }, 'Bigger'), b('Fit', () => fit()), b('100%', () => { zoom = 1; layout(); }), cmp,
      b('Cancel', () => cancel()), el('button', { class: 'pbtn accent', onclick: () => finish(true) }, 'Done')),
    el('div', { class: 'photo-main' }, stage, panel));
    document.body.appendChild(box);
    CC.Pic.load(src).then((img) => {
      const k = Math.min(1, MAXSIDE / Math.max(img.naturalWidth, img.naturalHeight)), c = mk(img.naturalWidth * k, img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      orig = copyOf(c); setWork(c); renderTabs(); if (tab === 'crop') fullCrop(); renderPanel(); fit(); box.focus();
      if (k < 1) say(`This picture is very large, so it is edited at ${c.width} × ${c.height} pixels.`);
      document.addEventListener('keydown', keys, true); addEventListener('resize', fit);
      P._test = { get work() { return work; }, go, bake, A, setFx: (k2) => { fx = k2; }, applyCrop, setCrop: (c2) => { crop = c2; }, turn, finish, selAll: () => { const x = mcv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, mcv.width / 2, mcv.height); hasSel = true; pv = null; }, selDo, spot, stamp, push, setBrush: (k2) => { brush = k2; }, wand, hasSel: () => hasSel };
    }).catch(() => { box.remove(); say('Could not open that picture.'); resolve(null); });
  });

  // a picture on a design page: edit it, and the edited copy takes its place (Undo brings the old one back)
  P.editNode = async (n) => {
    const E = CC.E, a = n && n.asset && E.doc.assets[n.asset];
    if (!a) return CC.toast('Click a picture first.');
    const out = await P.edit(a.src, 'crop');
    if (!out) return;
    const id = await CC.I.addAsset(out, a.name || 'Picture', null, E.doc), na = E.doc.assets[id];
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2, w = n.w, h = w * (na.h / na.w);
    n.asset = id; n.w = w; n.h = h; n.x = cx - w / 2; n.y = cy - h / 2; n.fit = { zoom: 1, fx: 0.5, fy: 0.5 };
    E.commit(); CC.UI.renderInspector();
  };
  return P;
})();
