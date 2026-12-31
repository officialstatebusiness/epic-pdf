'use strict';
// EPIC PDF — the photo editor's picture maths: adjustments (each pixel on its own) and filters (a pixel and its
// neighbours). Entirely EPIC's own code. The formulas are the ordinary published kind: lookup tables, box blurs
// run three times, luma weights, hue / saturation / lightness, a monotone curve through points, Sobel edges.
// Everything works on an ImageData in place, so the same code serves the small on-screen preview and the full picture.
CC.StudioFx = (() => {
  const X = {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lut = (f) => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = f(i / 255) * 255; return t; };
  const rgbOf = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  X.rgbOf = rgbOf;
  const luma = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;

  // hue 0..1, saturation 0..1, lightness 0..1 → writes r g b (0..255) into out
  const hsl2rgb = (h, s, l, out) => {
    if (s <= 0) { out[0] = out[1] = out[2] = l * 255; return; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { t = t < 0 ? t + 1 : t > 1 ? t - 1 : t; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    out[0] = f(h + 1 / 3) * 255; out[1] = f(h) * 255; out[2] = f(h - 1 / 3) * 255;
  };
  const rgb2hsl = (r, g, b, out) => {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d > 0) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    out[0] = h; out[1] = s; out[2] = l;
  };
  X.rgb2hsl = rgb2hsl; X.hsl2rgb = hsl2rgb;

  // A smooth curve through points that never doubles back (monotone cubic), as a 256-entry table.
  const curveLut = (pts) => {
    const p = pts.slice().sort((a, b) => a[0] - b[0]), n = p.length, t = new Uint8ClampedArray(256);
    if (n < 2) { for (let i = 0; i < 256; i++) t[i] = n ? p[0][1] : i; return t; }
    const dx = [], m = [], s = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = Math.max(1e-6, p[i + 1][0] - p[i][0]); s[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
    m[0] = s[0]; m[n - 1] = s[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (s[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      const a = m[i] / s[i], b = m[i + 1] / s[i], q = a * a + b * b;
      if (q > 9) { const k = 3 / Math.sqrt(q); m[i] = k * a * s[i]; m[i + 1] = k * b * s[i]; }
    }
    let k = 0;
    for (let x = 0; x < 256; x++) {
      if (x <= p[0][0]) { t[x] = p[0][1]; continue; }
      if (x >= p[n - 1][0]) { t[x] = p[n - 1][1]; continue; }
      while (k < n - 2 && x > p[k + 1][0]) k++;
      const h = dx[k], u = (x - p[k][0]) / h, u2 = u * u, u3 = u2 * u;
      t[x] = (2 * u3 - 3 * u2 + 1) * p[k][1] + (u3 - 2 * u2 + u) * h * m[k] + (-2 * u3 + 3 * u2) * p[k + 1][1] + (u3 - u2) * h * m[k + 1];
    }
    return t;
  };
  X.curveLut = curveLut;
  const chain = (first, then) => { const t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = then[first[i]]; return t; };
  const levelLut = (a) => lut((v) => { const x = clamp((v * 255 - a[0]) / Math.max(1, a[2] - a[0]), 0, 1); return (a[3] + Math.pow(x, 1 / clamp(a[1], 0.1, 9.99)) * (a[4] - a[3])) / 255; });

  // ---------- adjustments ----------
  // make(p) → { l: [red, green, blue] lookup tables } and/or { f(d, i) } that changes one pixel in place.
  // ui rows: [key, label, min, max, step] · ['#', heading] · [key, label, 'color'] · [key, label, 'check']
  const tmp3 = [0, 0, 0];
  const ADJ = {
    bc: { name: 'Brightness and contrast', def: { b: 0, c: 0 }, ui: [['b', 'Brightness', -100, 100, 1], ['c', 'Contrast', -100, 100, 1]],
      make: (p) => { const k = Math.tan((clamp(p.c, -99, 99) / 100 + 1) * Math.PI / 4), b = p.b / 200; const t = lut((v) => (v - 0.5) * k + 0.5 + b); return { l: [t, t, t] }; } },
    levels: { name: 'Levels', def: { rgb: [0, 1, 255, 0, 255], r: [0, 1, 255, 0, 255], g: [0, 1, 255, 0, 255], b: [0, 1, 255, 0, 255] }, ui: 'levels',
      make: (p) => { const m = levelLut(p.rgb); return { l: [chain(levelLut(p.r), m), chain(levelLut(p.g), m), chain(levelLut(p.b), m)] }; } },
    curves: { name: 'Curves', def: { rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] }, ui: 'curves',
      make: (p) => { const m = curveLut(p.rgb); return { l: [chain(curveLut(p.r), m), chain(curveLut(p.g), m), chain(curveLut(p.b), m)] }; } },
    exposure: { name: 'Exposure', def: { ev: 0, off: 0, gamma: 1 }, ui: [['ev', 'Exposure', -4, 4, 0.05], ['off', 'Offset', -0.5, 0.5, 0.01], ['gamma', 'Gamma', 0.2, 4, 0.01]],
      make: (p) => { const k = Math.pow(2, p.ev), t = lut((v) => Math.pow(clamp(v * k + p.off, 0, 1), 1 / p.gamma)); return { l: [t, t, t] }; } },
    hsl: { name: 'Hue and saturation', def: { h: 0, s: 0, l: 0, col: false }, ui: [['h', 'Hue', -180, 180, 1], ['s', 'Saturation', -100, 100, 1], ['l', 'Lightness', -100, 100, 1], ['col', 'Colourize', 'check']],
      make: (p) => { const dh = p.h / 360, ks = p.s / 100, kl = p.l / 100, o = tmp3, col = p.col, ch = ((p.h + 360) % 360) / 360, cs = clamp(0.5 + p.s / 200, 0, 1);
        return { f: (d, i) => {
          rgb2hsl(d[i], d[i + 1], d[i + 2], o);
          let h = o[0], s = o[1], l = o[2];
          if (col) { h = ch; s = cs; } else { h = (h + dh + 1) % 1; s = ks < 0 ? s * (1 + ks) : s + (1 - s) * ks * (s > 0 ? 1 : 0); }
          l = kl < 0 ? l * (1 + kl) : l + (1 - l) * kl;
          hsl2rgb(h, clamp(s, 0, 1), clamp(l, 0, 1), o); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
        } }; } },
    vibrance: { name: 'Vibrance', def: { vib: 0, sat: 0 }, ui: [['vib', 'Vibrance', -100, 100, 1], ['sat', 'Saturation', -100, 100, 1]],
      make: (p) => { const kv = p.vib / 100, ks = p.sat / 100; return { f: (d, i) => {
        const r = d[i], g = d[i + 1], b = d[i + 2], l = luma(r, g, b), s = (Math.max(r, g, b) - Math.min(r, g, b)) / 255, k = 1 + ks + kv * (1 - s);
        d[i] = l + (r - l) * k; d[i + 1] = l + (g - l) * k; d[i + 2] = l + (b - l) * k;
      } }; } },
    balance: { name: 'Colour balance', def: { sr: 0, sg: 0, sb: 0, mr: 0, mg: 0, mb: 0, hr: 0, hg: 0, hb: 0 },
      ui: [['#', 'Shadows'], ['sr', 'Cyan – Red', -100, 100, 1], ['sg', 'Magenta – Green', -100, 100, 1], ['sb', 'Yellow – Blue', -100, 100, 1],
        ['#', 'Midtones'], ['mr', 'Cyan – Red', -100, 100, 1], ['mg', 'Magenta – Green', -100, 100, 1], ['mb', 'Yellow – Blue', -100, 100, 1],
        ['#', 'Highlights'], ['hr', 'Cyan – Red', -100, 100, 1], ['hg', 'Magenta – Green', -100, 100, 1], ['hb', 'Yellow – Blue', -100, 100, 1]],
      make: (p) => { const one = (s, m, h) => lut((v) => { const ws = (1 - v) * (1 - v), wh = v * v, wm = 1 - ws - wh; return v + (s * ws + m * wm + h * wh) / 200; });
        return { l: [one(p.sr, p.mr, p.hr), one(p.sg, p.mg, p.hg), one(p.sb, p.mb, p.hb)] }; } },
    bw: { name: 'Black and white', def: { r: 30, g: 59, b: 11, th: 35, ts: 0 }, ui: [['r', 'Reds', -100, 200, 1], ['g', 'Greens', -100, 200, 1], ['b', 'Blues', -100, 200, 1], ['#', 'Tint'], ['th', 'Hue', 0, 360, 1], ['ts', 'Strength', 0, 100, 1]],
      make: (p) => { const o = tmp3, th = p.th / 360, ts = p.ts / 100; return { f: (d, i) => {
        const l = clamp((d[i] * p.r + d[i + 1] * p.g + d[i + 2] * p.b) / 100, 0, 255);
        if (ts > 0) { hsl2rgb(th, ts, l / 255, o); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; } else d[i] = d[i + 1] = d[i + 2] = l;
      } }; } },
    temp: { name: 'Warmth and tint', def: { temp: 0, tint: 0 }, ui: [['temp', 'Warmth', -100, 100, 1], ['tint', 'Tint', -100, 100, 1]],
      make: (p) => { const t = p.temp / 100, n = p.tint / 100; return { l: [lut((v) => v * (1 + t * 0.3 + n * 0.1)), lut((v) => v * (1 - n * 0.2)), lut((v) => v * (1 - t * 0.3 + n * 0.1))] }; } },
    shhi: { name: 'Shadows and highlights', def: { sh: 0, hi: 0 }, ui: [['sh', 'Shadows', -100, 100, 1], ['hi', 'Highlights', -100, 100, 1]],
      make: (p) => { const s = p.sh / 100, h = p.hi / 100; const t = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const l = i / 255; t[i] = i ? clamp(l + s * (1 - l) * (1 - l) * l * 2.2 + h * l * l * (1 - l) * 2.2, 0, 1) / l : 1; }
        return { f: (d, i) => { const k = t[Math.round(luma(d[i], d[i + 1], d[i + 2]))]; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } }; } },
    mixer: { name: 'Channel mixer', def: { rr: 100, rg: 0, rb: 0, gr: 0, gg: 100, gb: 0, br: 0, bg: 0, bb: 100 },
      ui: [['#', 'Red out'], ['rr', 'Red', -200, 200, 1], ['rg', 'Green', -200, 200, 1], ['rb', 'Blue', -200, 200, 1], ['#', 'Green out'], ['gr', 'Red', -200, 200, 1], ['gg', 'Green', -200, 200, 1], ['gb', 'Blue', -200, 200, 1],
        ['#', 'Blue out'], ['br', 'Red', -200, 200, 1], ['bg', 'Green', -200, 200, 1], ['bb', 'Blue', -200, 200, 1]],
      make: (p) => ({ f: (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2]; d[i] = (r * p.rr + g * p.rg + b * p.rb) / 100; d[i + 1] = (r * p.gr + g * p.gg + b * p.gb) / 100; d[i + 2] = (r * p.br + g * p.bg + b * p.bb) / 100; } }) },
    invert: { name: 'Invert', def: {}, ui: [], make: () => { const t = lut((v) => 1 - v); return { l: [t, t, t] }; } },
    poster: { name: 'Posterize', def: { n: 4 }, ui: [['n', 'Levels', 2, 32, 1]], make: (p) => { const n = Math.max(2, p.n | 0), t = lut((v) => Math.min(n - 1, Math.floor(v * n)) / (n - 1)); return { l: [t, t, t] }; } },
    thresh: { name: 'Threshold', def: { t: 128 }, ui: [['t', 'Level', 1, 255, 1]], make: (p) => ({ f: (d, i) => { d[i] = d[i + 1] = d[i + 2] = luma(d[i], d[i + 1], d[i + 2]) >= p.t ? 255 : 0; } }) },
    gmap: { name: 'Gradient map', def: { a: '#1b1340', b: '#ffd27a' }, ui: [['a', 'Dark colour', 'color'], ['b', 'Light colour', 'color']],
      make: (p) => { const a = rgbOf(p.a), b = rgbOf(p.b), t = new Uint8ClampedArray(768); for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) t[i * 3 + c] = a[c] + (b[c] - a[c]) * i / 255;
        return { f: (d, i) => { const k = Math.round(luma(d[i], d[i + 1], d[i + 2])) * 3; d[i] = t[k]; d[i + 1] = t[k + 1]; d[i + 2] = t[k + 2]; } }; } },
  };
  X.ADJ = ADJ;

  // Run a made adjustment over a picture. strength 0..1; mask: an RGBA array of the same size whose alpha says how much.
  X.applyAdj = (img, m, strength = 1, mask = null) => {
    const d = img.data, n = d.length, L = m.l, f = m.f;
    if (strength >= 1 && !mask) {
      if (L) { const R = L[0], G = L[1], B = L[2]; for (let i = 0; i < n; i += 4) { if (!d[i + 3]) continue; d[i] = R[d[i]]; d[i + 1] = G[d[i + 1]]; d[i + 2] = B[d[i + 2]]; } }
      if (f) for (let i = 0; i < n; i += 4) if (d[i + 3]) f(d, i);
      return img;
    }
    for (let i = 0; i < n; i += 4) {
      if (!d[i + 3]) continue;
      const k = strength * (mask ? mask[i + 3] / 255 : 1);
      if (k <= 0) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (L) { d[i] = L[0][r]; d[i + 1] = L[1][g]; d[i + 2] = L[2][b]; }
      if (f) f(d, i);
      if (k < 1) { d[i] = r + (d[i] - r) * k; d[i + 1] = g + (d[i + 1] - g) * k; d[i + 2] = b + (d[i + 2] - b) * k; }
    }
    return img;
  };

  // ---------- blur on planes ----------
  // One channel as floats, blurred by a box run three times (close to a soft round blur and cheap at any size).
  const boxPlane = (src, dst, w, h, r) => {
    const div = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      const o = y * w; let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[o + clamp(i, 0, w - 1)];
      for (let x = 0; x < w; x++) { dst[o + x] = sum / div; sum += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += dst[clamp(i, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) { src[y * w + x] = sum / div; sum += dst[Math.min(h - 1, y + r + 1) * w + x] - dst[Math.max(0, y - r) * w + x]; }
    }
  };
  const blurPlane = (p, w, h, radius) => { const r = Math.max(1, Math.round(radius * 0.6)), t = new Float32Array(p.length); for (let i = 0; i < 3; i++) boxPlane(p, t, w, h, Math.min(r, Math.max(w, h))); return p; };
  X.blurPlane = blurPlane; X.boxPlane = boxPlane;
  // ---------- blur on the graphics chip ----------
  // Large pictures are blurred by the graphics chip: the picture goes up as one sheet, is shrunk by halves until the
  // blur is only a few pixels wide, blurred across and then down, grown back and read out. Colour is weighted by how
  // solid each pixel is, as in the plain version below, which still does small pictures and is the fallback when
  // the chip cannot do it. Nothing is kept between runs except the small programs; gpuFree() drops those too.
  let G = null, gDead = false;
  X.gpu = { min: 1e6, used: 0, off: false, get live() { return !!G; } };
  const HEAD = '#version 300 es\nprecision highp float; in vec2 v; out vec4 o; uniform sampler2D t;\n';
  const SHADERS = {
    down0: 'uniform vec2 px; vec4 s(vec2 q){ vec4 c = texture(t, q); return vec4(c.rgb * c.a, c.a); } void main(){ o = 0.25 * (s(v + vec2(-0.5, -0.5) * px) + s(v + vec2(0.5, -0.5) * px) + s(v + vec2(-0.5, 0.5) * px) + s(v + vec2(0.5, 0.5) * px)); }',
    copy: 'void main(){ o = texture(t, v); }',
    blur: 'uniform vec2 d; uniform float s; uniform int pm; uniform int un; void main(){ vec4 a = vec4(0.0); float ws = 0.0; int n = int(ceil(s * 3.0)); for (int i = -n; i <= n; i++){ float w = exp(-float(i * i) / (2.0 * s * s)); vec4 c = texture(t, v + d * float(i)); if (pm == 1) c.rgb *= c.a; a += c * w; ws += w; } a /= ws; if (un == 1) a = a.a > 0.002 ? vec4(a.rgb / a.a, a.a) : vec4(0.0); o = a; }',
    out: 'void main(){ vec4 c = texture(t, v); o = c.a > 0.002 ? vec4(c.rgb / c.a, c.a) : vec4(0.0); }'
  };
  const gStart = () => {
    if (G || gDead) return G;
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const gl = cv.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false, stencil: false });
      if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no float sheets');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
      const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; out vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }');
      const P = {};
      for (const k in SHADERS) { const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, HEAD + SHADERS[k])); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link'); P[k] = pr; }
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      G = { cv, gl, P, fb: gl.createFramebuffer(), max: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
      cv.addEventListener('webglcontextlost', () => { G = null; });
    } catch (e) { G = null; gDead = true; }
    return G;
  };
  X.gpuFree = () => { if (G) { const g = G; G = null; g.cv.width = g.cv.height = 1; const e = g.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } };
  const gblur = (img, radius) => {
    const w = img.width, h = img.height;
    if (X.gpu.off || w * h < X.gpu.min || !gStart() || Math.max(w, h) > G.max) return false;
    const gl = G.gl, P = G.P, made = [];
    const tex = (tw, th, data) => {
      const t = gl.createTexture(); made.push(t); gl.bindTexture(gl.TEXTURE_2D, t);
      if (data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, tw, th);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { t, w: tw, h: th };
    };
    const draw = (pr, src, dst, linear, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? G.fb : null);
      if (dst) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst.t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('sheet'); }
      gl.viewport(0, 0, dst ? dst.w : w, dst ? dst.h : h);
      gl.useProgram(pr); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.uniform1i(gl.getUniformLocation(pr, 't'), 0); if (set) set((n) => gl.getUniformLocation(pr, n));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const pass = (src, dst, across, s, pm, un) => draw(P.blur, src, dst, false, (u) => { gl.uniform2f(u('d'), across ? 1 / src.w : 0, across ? 0 : 1 / src.h); gl.uniform1f(u('s'), s); gl.uniform1i(u('pm'), pm); gl.uniform1i(u('un'), un); });
    let ok = false;
    try {
      while (gl.getError() !== gl.NO_ERROR) { /* start clean */ }
      G.cv.width = w; G.cv.height = h;
      const sigma = Math.max(1, Math.round(radius * 0.6)) + 0.5;       // the same spread as the three box runs below
      let n = 0; while (sigma / (1 << n) > 6 && n < 7 && Math.min(w, h) >> (n + 1) >= 4) n++;
      const s = sigma / (1 << n), bytes = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.length);
      const src = tex(w, h, bytes);
      if (!n) { const a = tex(w, h); pass(src, a, true, s, 1, 0); pass(a, null, false, s, 0, 1); }
      else {
        const lv = []; let lw = w, lh = h;
        for (let i = 0; i < n; i++) { lw = Math.ceil(lw / 2); lh = Math.ceil(lh / 2); lv.push(tex(lw, lh)); }
        draw(P.down0, src, lv[0], false, (u) => gl.uniform2f(u('px'), 1 / w, 1 / h));
        for (let i = 1; i < n; i++) draw(P.copy, lv[i - 1], lv[i], true);
        const small = lv[n - 1], a = tex(small.w, small.h);
        pass(small, a, true, s, 0, 0); pass(a, small, false, s, 0, 0);
        for (let i = n - 2; i >= 0; i--) draw(P.copy, lv[i + 1], lv[i], true);
        draw(P.out, lv[0], null, true);
      }
      if (gl.getError() === gl.NO_ERROR && !gl.isContextLost()) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes); ok = gl.getError() === gl.NO_ERROR; if (ok) X.gpu.used++; }
    } catch (e) { ok = false; }
    try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); for (const t of made) gl.deleteTexture(t); if (G) G.cv.width = G.cv.height = 1; } catch (e) { /* the chip went away; the plain version takes over */ }
    return ok;
  };
  // Blur a whole picture. Colour is weighted by how solid each pixel is, so see-through edges do not turn dark.
  const blur = (img, radius) => {
    if (radius < 0.3) return img;
    if (gblur(img, radius)) return img;
    const d = img.data, w = img.width, h = img.height, n = w * h;
    const A = new Float32Array(n); for (let i = 0; i < n; i++) A[i] = d[i * 4 + 3];
    const solid = (() => { for (let i = 0; i < n; i++) if (A[i] !== 255) return false; return true; })();
    const A0 = solid ? null : A.slice();
    if (!solid) blurPlane(A, w, h, radius);
    const P = new Float32Array(n);
    for (let c = 0; c < 3; c++) {
      if (solid) for (let i = 0; i < n; i++) P[i] = d[i * 4 + c]; else for (let i = 0; i < n; i++) P[i] = d[i * 4 + c] * A0[i] / 255;
      blurPlane(P, w, h, radius);
      if (solid) for (let i = 0; i < n; i++) d[i * 4 + c] = P[i]; else for (let i = 0; i < n; i++) d[i * 4 + c] = A[i] > 0.5 ? P[i] * 255 / A[i] : 0;
    }
    if (!solid) for (let i = 0; i < n; i++) d[i * 4 + 3] = A[i];
    return img;
  };
  X.blur = blur;
  const copyData = (img) => new Uint8ClampedArray(img.data);
  // sample a copy of the picture at a fractional place (edges repeat)
  const sample = (s, w, h, x, y, d, o) => {
    x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1);
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
    for (let k = 0; k < 4; k++) d[o + k] = (s[a + k] * (1 - fx) + s[b + k] * fx) * (1 - fy) + (s[c + k] * (1 - fx) + s[e + k] * fx) * fy;
  };
  const remap = (img, geo, map) => {
    const d = img.data, w = img.width, h = img.height, s = copyData(img), out = [0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { map(x + geo.ox, y + geo.oy, out); sample(s, w, h, out[0] - geo.ox, out[1] - geo.oy, d, (y * w + x) * 4); }
    return img;
  };

  // ---------- filters ----------
  // run(img, p, scale, geo): scale is preview pixels per picture pixel (so sizes look the same small and large);
  // geo = { ox, oy, fw, fh }: where this piece sits in the whole layer and how big the whole layer is, in the same pixels.
  const FIL = {
    blur: { name: 'Blur', group: 'Blur', def: { r: 6 }, ui: [['r', 'Radius', 0.5, 120, 0.5]], run: (img, p, s) => blur(img, p.r * s) },
    motion: { name: 'Motion blur', group: 'Blur', def: { d: 30, a: 0 }, ui: [['d', 'Distance', 2, 300, 1], ['a', 'Angle', -90, 90, 1]],
      run: (img, p, s) => { const d = img.data, w = img.width, h = img.height, src = copyData(img), n = Math.max(2, Math.min(64, Math.round(p.d * s))), len = p.d * s, ax = Math.cos(p.a * Math.PI / 180), ay = -Math.sin(p.a * Math.PI / 180);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let r = 0, g = 0, b = 0, a = 0;
          for (let k = 0; k < n; k++) { const t = (k / (n - 1) - 0.5) * len, xx = clamp(Math.round(x + ax * t), 0, w - 1), yy = clamp(Math.round(y + ay * t), 0, h - 1), j = (yy * w + xx) * 4, al = src[j + 3]; r += src[j] * al; g += src[j + 1] * al; b += src[j + 2] * al; a += al; }
          const o = (y * w + x) * 4; if (a > 0) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; } d[o + 3] = a / n;
        } return img; } },
    zoomblur: { name: 'Zoom blur', group: 'Blur', def: { amt: 20 }, ui: [['amt', 'Amount', 1, 100, 1]],
      run: (img, p, s, geo) => { const d = img.data, w = img.width, h = img.height, src = copyData(img), cx = geo.fw / 2 - geo.ox, cy = geo.fh / 2 - geo.oy, n = 16, k = p.amt / 300;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let r = 0, g = 0, b = 0, a = 0;
          for (let i = 0; i < n; i++) { const t = 1 - k * i / (n - 1), xx = clamp(Math.round(cx + (x - cx) * t), 0, w - 1), yy = clamp(Math.round(cy + (y - cy) * t), 0, h - 1), j = (yy * w + xx) * 4, al = src[j + 3]; r += src[j] * al; g += src[j + 1] * al; b += src[j + 2] * al; a += al; }
          const o = (y * w + x) * 4; if (a > 0) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; } d[o + 3] = a / n;
        } return img; } },
    tilt: { name: 'Tilt blur', group: 'Blur', def: { r: 10, pos: 50, size: 25 }, ui: [['r', 'Radius', 1, 60, 0.5], ['pos', 'Sharp band', 0, 100, 1], ['size', 'Band size', 2, 80, 1]],
      run: (img, p, s, geo) => { const d = img.data, w = img.width, h = img.height, soft = blur(new ImageData(copyData(img), w, h), p.r * s).data, c = geo.fh * p.pos / 100, half = geo.fh * p.size / 200;
        for (let y = 0; y < h; y++) { const k = clamp((Math.abs(y + geo.oy - c) - half) / Math.max(1, half), 0, 1); if (k <= 0) continue; for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; for (let q = 0; q < 4; q++) d[o + q] += (soft[o + q] - d[o + q]) * k; } }
        return img; } },
    sharpen: { name: 'Sharpen', group: 'Sharpen', def: { amt: 80, r: 2, t: 0 }, ui: [['amt', 'Amount', 1, 400, 1], ['r', 'Radius', 0.5, 30, 0.5], ['t', 'Leave small detail', 0, 60, 1]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), p.r * s).data, k = p.amt / 100;
        for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const df = d[i + c] - soft[i + c]; if (Math.abs(df) > p.t) d[i + c] += df * k; } return img; } },
    clarity: { name: 'Clarity', group: 'Sharpen', def: { amt: 40 }, ui: [['amt', 'Amount', -100, 100, 1]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), 28 * s).data, k = p.amt / 100 * 0.7;
        for (let i = 0; i < d.length; i += 4) { const l = luma(d[i], d[i + 1], d[i + 2]) / 255, m = 1 - Math.abs(l * 2 - 1); for (let c = 0; c < 3; c++) d[i + c] += (d[i + c] - soft[i + c]) * k * m; } return img; } },
    highpass: { name: 'High pass', group: 'Sharpen', def: { r: 8 }, ui: [['r', 'Radius', 0.5, 80, 0.5]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), p.r * s).data; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = 128 + d[i + c] - soft[i + c]; return img; } },
    noise: { name: 'Add grain', group: 'Noise', def: { amt: 20, mono: true }, ui: [['amt', 'Amount', 1, 100, 1], ['mono', 'One colour', 'check']],
      run: (img, p) => { const d = img.data, k = p.amt * 1.6; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const n = (Math.random() - 0.5) * k; d[i] += n; d[i + 1] += p.mono ? n : (Math.random() - 0.5) * k; d[i + 2] += p.mono ? n : (Math.random() - 0.5) * k; } return img; } },
    denoise: { name: 'Reduce noise', group: 'Noise', def: { amt: 60, edge: 24 }, ui: [['amt', 'Strength', 1, 100, 1], ['edge', 'Keep edges', 4, 80, 1]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), Math.max(1, 2.2 * s)).data, k = p.amt / 100;
        for (let i = 0; i < d.length; i += 4) { const df = Math.abs(d[i] - soft[i]) + Math.abs(d[i + 1] - soft[i + 1]) + Math.abs(d[i + 2] - soft[i + 2]), m = k * clamp(1 - df / (p.edge * 3), 0, 1); if (m > 0) for (let c = 0; c < 3; c++) d[i + c] += (soft[i + c] - d[i + c]) * m; } return img; } },
    mosaic: { name: 'Mosaic', group: 'Pixels', def: { n: 12 }, ui: [['n', 'Tile size', 2, 200, 1]],
      run: (img, p, s, geo) => { const d = img.data, w = img.width, h = img.height, n = Math.max(2, Math.round(p.n * s)), sx = -(((geo.ox % n) + n) % n), sy = -(((geo.oy % n) + n) % n);
        for (let by = sy; by < h; by += n) for (let bx = sx; bx < w; bx += n) {
          let r = 0, g = 0, b = 0, a = 0, c = 0; const x0 = Math.max(0, bx), y0 = Math.max(0, by), x1 = Math.min(w, bx + n), y1 = Math.min(h, by + n);
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4, al = d[o + 3]; r += d[o] * al; g += d[o + 1] * al; b += d[o + 2] * al; a += al; c++; }
          if (!c) continue; const R = a ? r / a : 0, G = a ? g / a : 0, B = a ? b / a : 0, Al = a / c;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = Al; }
        } return img; } },
    dots: { name: 'Print dots', group: 'Pixels', def: { n: 8 }, ui: [['n', 'Dot size', 3, 60, 1]],
      run: (img, p, s, geo) => { const d = img.data, w = img.width, h = img.height, n = Math.max(3, p.n * s), c = Math.cos(0.5), sn = Math.sin(0.5);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, X0 = x + geo.ox, Y0 = y + geo.oy, u = (X0 * c + Y0 * sn) / n, v = (-X0 * sn + Y0 * c) / n, du = u - Math.round(u), dv = v - Math.round(v), dist = Math.sqrt(du * du + dv * dv) * 1.42, l = 1 - luma(d[o], d[o + 1], d[o + 2]) / 255, k = clamp((Math.sqrt(l) - dist) * n * 0.5 + 0.5, 0, 1) ; d[o] = d[o + 1] = d[o + 2] = 255 - 255 * k; }
        return img; } },
    emboss: { name: 'Emboss', group: 'Style', def: { a: 135, h: 2, amt: 100 }, ui: [['a', 'Angle', -180, 180, 1], ['h', 'Height', 1, 10, 1], ['amt', 'Amount', 10, 400, 1]],
      run: (img, p, s) => { const d = img.data, w = img.width, h = img.height, src = copyData(img), dx = Math.round(Math.cos(p.a * Math.PI / 180) * p.h * Math.max(1, s)), dy = Math.round(-Math.sin(p.a * Math.PI / 180) * p.h * Math.max(1, s)), k = p.amt / 100;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, a = (clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)) * 4, b = (clamp(y - dy, 0, h - 1) * w + clamp(x - dx, 0, w - 1)) * 4, v = 128 + (luma(src[a], src[a + 1], src[a + 2]) - luma(src[b], src[b + 1], src[b + 2])) * k; d[o] = d[o + 1] = d[o + 2] = v; }
        return img; } },
    edges: { name: 'Find edges', group: 'Style', def: { inv: true }, ui: [['inv', 'Dark lines on white', 'check']],
      run: (img, p) => { const d = img.data, w = img.width, h = img.height, L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const xm = Math.max(0, x - 1), xp = Math.min(w - 1, x + 1), ym = Math.max(0, y - 1) * w, yp = Math.min(h - 1, y + 1) * w, y0 = y * w;
          const gx = L[ym + xp] + 2 * L[y0 + xp] + L[yp + xp] - L[ym + xm] - 2 * L[y0 + xm] - L[yp + xm], gy = L[yp + xm] + 2 * L[yp + x] + L[yp + xp] - L[ym + xm] - 2 * L[ym + x] - L[ym + xp];
          const v = Math.min(255, Math.sqrt(gx * gx + gy * gy)), o = (y0 + x) * 4; d[o] = d[o + 1] = d[o + 2] = p.inv ? 255 - v : v; }
        return img; } },
    glow: { name: 'Soft glow', group: 'Style', def: { r: 14, amt: 60 }, ui: [['r', 'Radius', 1, 80, 0.5], ['amt', 'Amount', 1, 100, 1]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), p.r * s).data, k = p.amt / 100; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const a = d[i + c], b = soft[i + c] * k; d[i + c] = 255 - (255 - a) * (255 - b) / 255; } return img; } },
    softfocus: { name: 'Soft focus', group: 'Style', def: { r: 10, amt: 50 }, ui: [['r', 'Radius', 1, 60, 0.5], ['amt', 'Amount', 1, 100, 1]],
      run: (img, p, s) => { const d = img.data, soft = blur(new ImageData(copyData(img), img.width, img.height), p.r * s).data, k = p.amt / 100; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] += (soft[i + c] - d[i + c]) * k; return img; } },
    vignette: { name: 'Dark corners', group: 'Style', def: { amt: 50, size: 55 }, ui: [['amt', 'Amount', -100, 100, 1], ['size', 'Clear middle', 10, 100, 1]],
      run: (img, p, s, geo) => { const d = img.data, w = img.width, h = img.height, cx = geo.fw / 2, cy = geo.fh / 2, R = Math.sqrt(cx * cx + cy * cy), r0 = p.size / 100, k = p.amt / 100;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = x + geo.ox - cx, dy = y + geo.oy - cy, t = clamp((Math.sqrt(dx * dx + dy * dy) / R - r0) / Math.max(0.05, 1 - r0), 0, 1), m = 1 - k * t * t * (3 - 2 * t), o = (y * w + x) * 4; if (k >= 0) { d[o] *= m; d[o + 1] *= m; d[o + 2] *= m; } else { d[o] = 255 - (255 - d[o]) * (2 - m); d[o + 1] = 255 - (255 - d[o + 1]) * (2 - m); d[o + 2] = 255 - (255 - d[o + 2]) * (2 - m); } }
        return img; } },
    twirl: { name: 'Twirl', group: 'Bend', def: { a: 90 }, ui: [['a', 'Angle', -720, 720, 1]],
      run: (img, p, s, geo) => { const cx = geo.fw / 2, cy = geo.fh / 2, R = Math.min(cx, cy), k = p.a * Math.PI / 180; return remap(img, geo, (x, y, o) => { const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy); if (r >= R) { o[0] = x; o[1] = y; return; } const t = 1 - r / R, a = k * t * t, c = Math.cos(a), sn = Math.sin(a); o[0] = cx + dx * c - dy * sn; o[1] = cy + dx * sn + dy * c; }); } },
    pinch: { name: 'Pinch and bulge', group: 'Bend', def: { amt: 50 }, ui: [['amt', 'Amount', -100, 100, 1]],
      run: (img, p, s, geo) => { const cx = geo.fw / 2, cy = geo.fh / 2, R = Math.min(cx, cy), k = p.amt / 100; return remap(img, geo, (x, y, o) => { const dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy); if (r >= R || r === 0) { o[0] = x; o[1] = y; return; } const t = r / R, f = Math.pow(t, k >= 0 ? 1 - k * 0.6 : 1 / (1 + k * 0.6)) / t; o[0] = cx + dx * f; o[1] = cy + dy * f; }); } },
    ripple: { name: 'Ripple', group: 'Bend', def: { amp: 8, len: 60 }, ui: [['amp', 'Height', 1, 80, 1], ['len', 'Wave length', 8, 400, 1]],
      run: (img, p, s, geo) => { const a = p.amp * s, l = Math.max(2, p.len * s) / (Math.PI * 2); return remap(img, geo, (x, y, o) => { o[0] = x + Math.sin(y / l) * a; o[1] = y + Math.sin(x / l) * a; }); } },
  };
  X.FIL = FIL;

  // ---------- selections ----------
  // Flood from a point: every pixel within `tol` of the colour there. contiguous: only those joined to the point.
  X.flood = (d, w, h, x0, y0, tol, contiguous) => {
    const out = new Uint8Array(w * h), o0 = (y0 * w + x0) * 4, r0 = d[o0], g0 = d[o0 + 1], b0 = d[o0 + 2], a0 = d[o0 + 3], t = tol * tol * 3;
    const near = (i) => { const o = i * 4, dr = d[o] - r0, dg = d[o + 1] - g0, db = d[o + 2] - b0, da = d[o + 3] - a0; return (a0 === 0 && d[o + 3] === 0) || dr * dr + dg * dg + db * db + da * da <= t; };
    if (!contiguous) { for (let i = 0; i < w * h; i++) if (near(i)) out[i] = 255; return out; }
    const stack = new Int32Array(w * h); let n = 0; stack[n++] = y0 * w + x0; out[y0 * w + x0] = 255;
    while (n) {
      const i = stack[--n], x = i % w, y = (i - x) / w;
      if (x > 0 && !out[i - 1] && near(i - 1)) { out[i - 1] = 255; stack[n++] = i - 1; }
      if (x < w - 1 && !out[i + 1] && near(i + 1)) { out[i + 1] = 255; stack[n++] = i + 1; }
      if (y > 0 && !out[i - w] && near(i - w)) { out[i - w] = 255; stack[n++] = i - w; }
      if (y < h - 1 && !out[i + w] && near(i + w)) { out[i + w] = 255; stack[n++] = i + w; }
    }
    return out;
  };
  // the smallest box holding every pixel with any alpha; null when the picture is empty
  X.bounds = (img) => {
    const d = img.data, w = img.width, h = img.height; let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) { const o = y * w * 4 + 3; for (let x = 0; x < w; x++) if (d[o + x * 4]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  };
  // counts of each brightness, for the little chart behind levels and curves
  X.histogram = (img) => { const d = img.data, hst = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8) hst[Math.round(luma(d[i], d[i + 1], d[i + 2]))]++; return hst; };
  // ---------- smart selecting and filling (2.8) ----------
  // All of this is plain arithmetic written here: no trained model, nothing learned from other pictures.
  // A count of colours (16 steps a channel) as shares of the whole, each share spread a little onto its neighbours.
  const smoothHist = (cnt, total) => {
    const out = new Float32Array(4097); if (!total) return out;
    for (let b = 0; b < 4096; b++) {
      const c = cnt[b]; if (!c) continue;
      const v = c / total, r = b >> 8, g = (b >> 4) & 15, bl = b & 15, s = v * 0.1;
      out[b] += v * 0.4;
      out[(Math.max(0, r - 1) << 8) | (g << 4) | bl] += s; out[(Math.min(15, r + 1) << 8) | (g << 4) | bl] += s;
      out[(r << 8) | (Math.max(0, g - 1) << 4) | bl] += s; out[(r << 8) | (Math.min(15, g + 1) << 4) | bl] += s;
      out[(r << 8) | (g << 4) | Math.max(0, bl - 1)] += s; out[(r << 8) | (g << 4) | Math.min(15, bl + 1)] += s;
    }
    return out;
  };
  // Tidy a map of 0 and 1: keep the biggest blob and any blob at least `share` of its size, then close the holes
  // the outside cannot reach (only holes of up to maxHole pixels). Returns how many pixels are left on.
  // With `like` (0/1 per pixel), a hole of any size also closes when most of it is of that kind.
  const tidyBlobs = (lab, w, h, share, maxHole, like) => {
    const n = w * h, id = new Int32Array(n), stack = new Int32Array(n), sizes = [0]; let cur = 0, top = 0;
    const grow = (s, on) => {
      cur++; let size = 0; top = 0; stack[top++] = s; id[s] = cur;
      while (top) {
        const i = stack[--top], x = i % w; size++;
        if (x > 0 && on(i - 1) && !id[i - 1]) { id[i - 1] = cur; stack[top++] = i - 1; }
        if (x < w - 1 && on(i + 1) && !id[i + 1]) { id[i + 1] = cur; stack[top++] = i + 1; }
        if (i >= w && on(i - w) && !id[i - w]) { id[i - w] = cur; stack[top++] = i - w; }
        if (i < n - w && on(i + w) && !id[i + w]) { id[i + w] = cur; stack[top++] = i + w; }
      }
      sizes.push(size);
    };
    const isOn = (i) => lab[i] === 1;
    for (let s = 0; s < n; s++) if (lab[s] && !id[s]) grow(s, isOn);
    if (!cur) return 0;
    let best = 0; for (let k = 1; k <= cur; k++) if (sizes[k] > best) best = sizes[k];
    for (let i = 0; i < n; i++) if (lab[i] && sizes[id[i]] < best * share) lab[i] = 0;
    // holes: first mark everything the picture's edge can reach, then look at what is left
    id.fill(0); cur = 0; sizes.length = 1;
    const isOff = (i) => lab[i] === 0;
    const edge = (i) => { if (!lab[i] && !id[i]) grow(i, isOff); };
    for (let x = 0; x < w; x++) { edge(x); edge(n - w + x); }
    for (let y = 0; y < h; y++) { edge(y * w); edge(y * w + w - 1); }
    const outside = cur;
    for (let s = 0; s < n; s++) if (!lab[s] && !id[s]) grow(s, isOff);
    const liked = like ? new Float64Array(cur + 1) : null; if (like) for (let i = 0; i < n; i++) if (!lab[i] && like[i]) liked[id[i]]++;
    let kept = 0;
    for (let i = 0; i < n; i++) { if (!lab[i] && id[i] > outside && (sizes[id[i]] <= maxHole || (liked && liked[id[i]] >= sizes[id[i]] * 0.7))) lab[i] = 1; kept += lab[i]; }
    return kept;
  };
  // The thing inside a box. Colours seen just outside the box count as background; what is inside is sorted, a few
  // rounds over, into "like the outside" and "like the rest of the inside". d: RGBA, w × h. Returns 0/255 per pixel,
  // or null when nothing stands out.
  X.objectMask = (d, w, h, bx) => {
    const x0 = Math.max(0, Math.floor(bx.x)), y0 = Math.max(0, Math.floor(bx.y)), x1 = Math.min(w, Math.ceil(bx.x + bx.w)), y1 = Math.min(h, Math.ceil(bx.y + bx.h)), bw = x1 - x0, bh = y1 - y0;
    if (bw < 6 || bh < 6) return null;
    const n = w * h, bin = new Uint16Array(n), lab = new Uint8Array(n), sure = new Uint8Array(n);
    for (let i = 0; i < n; i++) bin[i] = d[i * 4 + 3] < 16 ? 4096 : ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4);
    const rw = Math.max(3, Math.round(Math.min(bw, bh) * 0.12)), ya = Math.max(0, y0 - rw), yb = Math.min(h, y1 + rw), xa = Math.max(0, x0 - rw), xb = Math.min(w, x1 + rw);
    let ring = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) if (x < x0 || x >= x1 || y < y0 || y >= y1) { sure[y * w + x] = 1; ring++; }
    // a box that fills the picture has no outside: its own rim stands in for it
    if (ring < (bw + bh) * rw * 0.5) { const t = Math.max(2, Math.round(rw / 2)); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (x < x0 + t || x >= x1 - t || y < y0 + t || y >= y1 - t) sure[y * w + x] = 1; }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!sure[y * w + x]) lab[y * w + x] = 1;
    const cf = new Float32Array(4097), cb = new Float32Array(4097);
    for (let round = 0; round < 4; round++) {
      cf.fill(0); cb.fill(0); let nf = 0, nb = 0;
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const i = y * w + x; if (lab[i]) { cf[bin[i]]++; nf++; } else if (sure[i] || round) { cb[bin[i]]++; nb++; } }
      if (!nf || !nb) break;
      const Hf = smoothHist(cf, nf), Hb = smoothHist(cb, nb); let changed = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x; if (sure[i]) continue; const b = bin[i], v = b < 4096 && Hf[b] > Hb[b] * (round ? 1.5 : 3) ? 1 : 0; if (v !== lab[i]) { lab[i] = v; changed++; } }
      if (!changed) break;
    }
    const p = new Float32Array(n), t = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = lab[i] * 255;
    boxPlane(p, t, w, h, Math.max(1, Math.round(Math.min(bw, bh) / 70)));
    for (let i = 0; i < n; i++) lab[i] = p[i] > 127 ? 1 : 0;
    const kept = tidyBlobs(lab, w, h, 0.15, n), area = bw * bh;
    if (kept < area * 0.01 || kept > area * 0.97) return null;
    const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = lab[i] * 255;
    return out;
  };
  // The sky: starting from the top edge, spread through pixels that look like sky (blue, or pale and even, bright
  // enough, without sharp detail) for as long as the colour changes gently. Returns 0/255 per pixel, or null.
  X.skyMask = (d, w, h) => {
    const n = w * h, L = new Float32Array(n), ok = new Uint8Array(n), pale = new Uint8Array(n), lab = new Uint8Array(n), stack = new Int32Array(n);
    for (let i = 0; i < n; i++) L[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4; if (d[o + 3] < 128) continue;
      const r = d[o], g = d[o + 1], b = d[o + 2], l = L[i];
      const gr = Math.abs(L[y * w + Math.min(w - 1, x + 1)] - L[y * w + Math.max(0, x - 1)]) + Math.abs(L[Math.min(h - 1, y + 1) * w + x] - L[Math.max(0, y - 1) * w + x]);
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (l > 140 && spread < 60 && b >= r - 6) pale[i] = 1;   // cloud, or the soft rim of one
      if (l < 70 || gr > 36) continue;
      if ((b > r + 8 && b >= g - 14) || (spread < 30 && l > 150) || (gr < 9 && l > 110 && y < h * 0.6)) ok[i] = 1;
    }
    let top = 0;
    const seed = (i) => { if (ok[i] && !lab[i]) { lab[i] = 1; stack[top++] = i; } };
    const near = (i, j) => Math.abs(d[i * 4] - d[j * 4]) + Math.abs(d[i * 4 + 1] - d[j * 4 + 1]) + Math.abs(d[i * 4 + 2] - d[j * 4 + 2]) < 40;
    for (let x = 0; x < w; x++) seed(x);
    for (let y = 0; y < h / 3; y++) { seed(y * w); seed(y * w + w - 1); }
    while (top) {
      const i = stack[--top], x = i % w;
      if (x > 0 && near(i, i - 1)) seed(i - 1);
      if (x < w - 1 && near(i, i + 1)) seed(i + 1);
      if (i >= w && near(i, i - w)) seed(i - w);
      if (i < n - w && near(i, i + w)) seed(i + w);
    }
    let kept = 0; for (let i = 0; i < n; i++) kept += lab[i];
    if (kept < n * 0.03) return null;
    tidyBlobs(lab, w, h, 0.02, Math.round(n * 0.002), pale);   // clouds with sky all round them are sky too
    const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = lab[i] * 255;
    return out;
  };
  // Fill a selected patch from what is around it. First a smooth fill: the known colours are averaged into ever
  // smaller copies and handed back down, so every gap takes the colours nearest to it. Then the fine grain of
  // neighbouring spots is laid on top so the fill is not glassy. sel: the selection's RGBA (alpha = how selected),
  // same size as img; box: the selection's box inside img. Best on even ground: sky, grass, walls, water.
  X.inpaint = (img, sel, box) => {
    const W = img.width, H = img.height, d = img.data;
    let pad = Math.max(24, Math.round(Math.max(box.w, box.h) * 0.6));
    while (pad > 24 && (box.w + 2 * pad) * (box.h + 2 * pad) > 6e6) pad = Math.round(pad / 2);
    const x0 = Math.max(0, box.x - pad), y0 = Math.max(0, box.y - pad), x1 = Math.min(W, box.x + box.w + pad), y1 = Math.min(H, box.y + box.h + pad), fw = x1 - x0, fh = y1 - y0;
    const s = Math.max(1, Math.ceil(Math.sqrt(fw * fh / 3e6))), w = Math.ceil(fw / s), h = Math.ceil(fh / s), n = w * h;
    const v = new Float32Array(n * 4), wt = new Float32Array(n), cnt = s > 1 ? new Float32Array(n) : null; let known = 0;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const i = s > 1 ? Math.floor(y / s) * w + Math.floor(x / s) : y * w + x, o = ((y0 + y) * W + x0 + x) * 4, k = 1 - sel[o + 3] / 255, a = d[o + 3] / 255 * k;
      wt[i] += k; known += k; v[i * 4] += d[o] * a; v[i * 4 + 1] += d[o + 1] * a; v[i * 4 + 2] += d[o + 2] * a; v[i * 4 + 3] += d[o + 3] * k; if (cnt) cnt[i]++;
    }
    if (known < 4) return false;
    if (cnt) for (let i = 0; i < n; i++) { const q = 1 / cnt[i]; wt[i] *= q; v[i * 4] *= q; v[i * 4 + 1] *= q; v[i * 4 + 2] *= q; v[i * 4 + 3] *= q; }
    const w0 = wt.slice(), lv = [{ w, h, v, wt }];
    while (lv[lv.length - 1].w > 1 || lv[lv.length - 1].h > 1) {
      const f = lv[lv.length - 1], cw = Math.ceil(f.w / 2), ch = Math.ceil(f.h / 2), cv = new Float32Array(cw * ch * 4), cwt = new Float32Array(cw * ch);
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = y * f.w + x, j = (y >> 1) * cw + (x >> 1); cwt[j] += f.wt[i]; cv[j * 4] += f.v[i * 4]; cv[j * 4 + 1] += f.v[i * 4 + 1]; cv[j * 4 + 2] += f.v[i * 4 + 2]; cv[j * 4 + 3] += f.v[i * 4 + 3]; }
      for (let j = 0; j < cw * ch; j++) { const t = cwt[j]; if (t > 1) { const q = 1 / t; cv[j * 4] *= q; cv[j * 4 + 1] *= q; cv[j * 4 + 2] *= q; cv[j * 4 + 3] *= q; cwt[j] = 1; } }
      lv.push({ w: cw, h: ch, v: cv, wt: cwt });
    }
    const topL = lv[lv.length - 1]; if (topL.wt[0] > 0 && topL.wt[0] < 1) { const q = 1 / topL.wt[0]; for (let c = 0; c < 4; c++) topL.v[c] *= q; topL.wt[0] = 1; }
    for (let k = lv.length - 2; k >= 0; k--) {
      const f = lv[k], c = lv[k + 1];
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x, miss = 1 - f.wt[i]; if (miss < 0.001) continue;
        const gx = (x + 0.5) / 2 - 0.5, gy = (y + 0.5) / 2 - 0.5, xa = clamp(Math.floor(gx), 0, c.w - 1), ya = clamp(Math.floor(gy), 0, c.h - 1), xb = Math.min(c.w - 1, xa + 1), yb = Math.min(c.h - 1, ya + 1), tx = clamp(gx - xa, 0, 1), ty = clamp(gy - ya, 0, 1);
        const a = (ya * c.w + xa) * 4, b = (ya * c.w + xb) * 4, e = (yb * c.w + xa) * 4, g = (yb * c.w + xb) * 4;
        for (let q = 0; q < 4; q++) f.v[i * 4 + q] += miss * ((c.v[a + q] * (1 - tx) + c.v[b + q] * tx) * (1 - ty) + (c.v[e + q] * (1 - tx) + c.v[g + q] * tx) * ty);
        f.wt[i] = 1;
      }
    }
    // even the fill out: each unknown pixel moves towards the average of its four neighbours, a few rounds
    if (s === 1) {
      const bx0 = Math.max(1, box.x - x0), by0 = Math.max(1, box.y - y0), bx1 = Math.min(w - 1, box.x - x0 + box.w), by1 = Math.min(h - 1, box.y - y0 + box.h);
      const rounds = Math.max(2, Math.min(24, Math.round(4e6 / Math.max(1, box.w * box.h))));
      for (let it = 0; it < rounds; it++) for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
        const i = y * w + x, m = 1 - w0[i]; if (m < 0.001) continue;
        for (let q = 0; q < 4; q++) { const o = i * 4 + q; v[o] += m * ((v[o - 4] + v[o + 4] + v[o - w * 4] + v[o + w * 4]) / 4 - v[o]); }
      }
    }
    // grain (only at full size; a very large fill stays smooth): what known pixels have beyond their own soft copy,
    // taken tile by tile from known spots nearby, and held to the size of ordinary grain so no edge comes along
    let grain = null;
    if (s === 1) {
      const lo = [0, 1, 2].map((c) => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = v[i * 4 + c]; return blurPlane(p, w, h, 5); });
      let sum = 0, cnt2 = 0; for (let i = 0; i < n; i += 7) if (w0[i] > 0.99) { sum += Math.abs(v[i * 4 + 1] - lo[1][i]); cnt2++; }
      const typ = cnt2 ? sum / cnt2 : 0, lim = typ * 3;
      if (lim > 1.2) {
        const T = 12, tw = Math.ceil(w / T), th = Math.ceil(h / T), off = new Int32Array(tw * th); let seed = 12345;
        const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        const reach = Math.max(box.w, box.h) + pad;
        for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
          let need = false; for (let cy = ty * T; cy < Math.min(h, ty * T + T) && !need; cy += 3) for (let cxp = tx * T; cxp < Math.min(w, tx * T + T); cxp += 3) if (w0[cy * w + cxp] < 0.999) { need = true; break; }
          if (!need) continue;
          for (let tries = 0; tries < 60; tries++) {   // a spot whose whole tile is known and holds plain grain, no edge
            const sx = Math.round((rand() * 2 - 1) * reach), sy = Math.round((rand() * 2 - 1) * reach), ax = tx * T + sx, ay = ty * T + sy;
            if (ax < 0 || ay < 0 || ax + T > w || ay + T > h) continue;
            if (w0[ay * w + ax] > 0.99 && w0[ay * w + ax + T - 1] > 0.99 && w0[(ay + T - 1) * w + ax] > 0.99 && w0[(ay + T - 1) * w + ax + T - 1] > 0.99 && w0[(ay + (T >> 1)) * w + ax + (T >> 1)] > 0.99) {
              let ab = 0, mean = 0, c2 = 0; for (let yy = ay; yy < ay + T; yy += 2) for (let xx = ax; xx < ax + T; xx += 2) { const j = yy * w + xx, dv = v[j * 4 + 1] - lo[1][j]; ab += Math.abs(dv); mean += dv; c2++; }
              if (ab / c2 > typ * 1.6 || Math.abs(mean / c2) > typ * 0.5) continue;
              off[ty * tw + tx] = sy * w + sx; break;
            }
          }
        }
        grain = { lo, lim, T, tw, off };
      }
    }
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const o = ((y0 + y) * W + x0 + x) * 4, k = sel[o + 3] / 255; if (k < 0.004) continue;
      let r, g, b, a;
      if (s === 1) {
        const i = y * w + x; r = v[i * 4]; g = v[i * 4 + 1]; b = v[i * 4 + 2]; a = v[i * 4 + 3];
        if (grain) { const sh = grain.off[Math.floor(y / grain.T) * grain.tw + Math.floor(x / grain.T)]; if (sh) { const j = i + sh, m = grain.lim * k, af = a / 255; r += clamp(v[j * 4] - grain.lo[0][j], -m, m) * af; g += clamp(v[j * 4 + 1] - grain.lo[1][j], -m, m) * af; b += clamp(v[j * 4 + 2] - grain.lo[2][j], -m, m) * af; } }
      } else {
        const gx = (x + 0.5) / s - 0.5, gy = (y + 0.5) / s - 0.5, xa = clamp(Math.floor(gx), 0, w - 1), ya = clamp(Math.floor(gy), 0, h - 1), xb = Math.min(w - 1, xa + 1), yb = Math.min(h - 1, ya + 1), tx = clamp(gx - xa, 0, 1), ty = clamp(gy - ya, 0, 1);
        const mix = (q) => (v[(ya * w + xa) * 4 + q] * (1 - tx) + v[(ya * w + xb) * 4 + q] * tx) * (1 - ty) + (v[(yb * w + xa) * 4 + q] * (1 - tx) + v[(yb * w + xb) * 4 + q] * tx) * ty;
        r = mix(0); g = mix(1); b = mix(2); a = mix(3);
      }
      const q = a > 0.5 ? 255 / a : 0;
      d[o] = r * q; d[o + 1] = g * q; d[o + 2] = b * q; d[o + 3] = a;
    }
    return true;
  };
  return X;
})();
