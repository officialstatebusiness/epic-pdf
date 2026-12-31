'use strict';
// The video editor. Join clips and pictures on a timeline, trim and split them, change speed,
// sound and look, add titles and a music track, then save a video file or put it on the page.
// The project is kept inside the design (doc.cut) and its clips in the design's assets, so it
// saves with the design. Playback and export draw every frame on a canvas; export records that
// canvas and the mixed sound in real time with the system's own recorder.

CC.Cut = (() => {
  const C = {};
  const el = CC.el, clamp = CC.clamp;
  // this editor's own styles
  if (!document.querySelector('link[href="css/cut.css"]')) document.head.appendChild(el('link', { rel: 'stylesheet', href: 'css/cut.css' }));
  const SIZES = [['1920x1080', 'Wide 16:9 (1080p)'], ['1280x720', 'Wide 16:9 (720p)'], ['1080x1920', 'Tall 9:16'], ['1080x1080', 'Square 1:1'], ['1080x1350', 'Portrait 4:5']];
  const TRANS = [['cut', 'Straight cut'], ['fade', 'Cross-fade'], ['black', 'Dip to black'], ['white', 'Dip to white'], ['slide', 'Slide in from the right'], ['slideL', 'Slide in from the left'], ['push', 'Push up'], ['wipe', 'Wipe across'], ['circle', 'Circle opens'], ['zoom', 'Zoom in']];
  const ANIMS = [['fade', 'Fade'], ['rise', 'Rise up'], ['drop', 'Drop in'], ['slide', 'Slide in'], ['pop', 'Pop'], ['type', 'Typewriter'], ['none', 'None']];
  const MOVES = [['none', 'Still'], ['in', 'Slowly zoom in'], ['out', 'Slowly zoom out'], ['left', 'Glide left'], ['right', 'Glide right'], ['up', 'Glide up'], ['down', 'Glide down']];
  // ready-made looks: each only sets the Look sliders, so it can be fine-tuned afterwards
  const PLAIN = { bright: 100, contrast: 100, sat: 100, gray: 0, warm: 0, blur: 0, hue: 0, vig: 0 };
  const CLIPLOOKS = { Vivid: { contrast: 112, sat: 140 }, Film: { contrast: 92, sat: 82, warm: 18, vig: 35 }, Mono: { gray: 100, contrast: 118 }, Warm: { warm: 30, sat: 112, bright: 104 }, Cool: { hue: -12, sat: 92, contrast: 106 }, Faded: { contrast: 80, bright: 110, sat: 75 }, Dream: { blur: 2, bright: 112, sat: 120, vig: 25 }, Night: { bright: 132, contrast: 112, sat: 85 } };
  // ready-made title styles
  const TSTYLES = { 'Big centre': { x: 0.5, y: 0.5, size: 12, weight: 900, bg: 'none', align: 'center', anim: 'pop', stroke: false }, 'Lower third': { x: 0.06, y: 0.84, size: 5, weight: 700, bg: 'box', align: 'left', anim: 'slide', stroke: false }, Caption: { x: 0.5, y: 0.9, size: 4.5, weight: 700, bg: 'box', align: 'center', anim: 'none', stroke: false }, 'Top label': { x: 0.5, y: 0.1, size: 4, weight: 700, bg: 'bar', align: 'center', anim: 'drop', stroke: false }, Outline: { x: 0.5, y: 0.5, size: 11, weight: 900, bg: 'none', align: 'center', anim: 'fade', stroke: true }, Typed: { x: 0.5, y: 0.5, size: 6, weight: 400, bg: 'none', align: 'center', anim: 'type', font: 'Menlo', stroke: false } };
  const FONTS = ['Avenir Next', 'Helvetica Neue', 'Georgia', 'Impact', 'Futura', 'Menlo', 'Arial', 'Times New Roman', 'Courier New', 'Verdana'];

  let P = null, doc = null, root = null, cv = null, ctx = null;
  let sel = null, time = 0, playing = false, last = 0, raf = 0, pps = 60, dirty = false;
  let undo = [], redo = [], hot = false;
  let boxes = new Map(), guides = [];     // where each thing on top was last drawn (for dragging on the picture)
  const folds = new Map();                // which groups of settings are open
  const pool = new Map();      // preview players: clip id → <video>
  const imgs = new Map();      // asset id → Image
  const thumbs = new Map();    // asset@time → data URL
  const canFilter = (() => { try { return 'filter' in document.createElement('canvas').getContext('2d'); } catch (e) { return false; } })();

  // ---------- the project ----------
  const blank = () => ({ w: 1920, h: 1080, bg: '#000000', clips: [], titles: [], tracks: [], overlap: true });
  const dur = (c) => (c.kind === 'video' ? Math.max(0.1, (c.b - c.a) / (c.speed || 1)) : Math.max(0.2, c.len));
  const trans = (c) => c.trans && c.trans !== 'cut';
  // how long clip i shares the screen with the one before it, when clips overlap
  const overlapOf = (i) => (P.overlap && i && trans(P.clips[i]) ? Math.min(0.6, dur(P.clips[i]) / 2, dur(P.clips[i - 1]) / 2) : 0);
  // how long the change into clip i takes (without overlap the clip before runs on past its end, if it has more to show)
  const transLen = (i) => (!i || !trans(P.clips[i]) ? 0 : P.overlap ? overlapOf(i) : Math.min(0.6, dur(P.clips[i]) / 2));
  const starts = () => { let t = 0; return P.clips.map((c, i) => { t -= overlapOf(i); const s = t; t += dur(c); return s; }); };
  const total = () => { const n = P.clips.length; return n ? starts()[n - 1] + dur(P.clips[n - 1]) : 0; };
  const at = (t) => {
    if (!P.clips.length) return null;
    const st = starts(); let i = P.clips.length - 1;
    while (i > 0 && t < st[i]) i--;
    const d = dur(P.clips[i]);
    return { clip: P.clips[i], i, start: st[i], local: clamp(t - st[i], 0, d), d, st };
  };
  // older projects had one music file; now any number of sounds
  const upgrade = (p) => {
    if (!p.tracks) p.tracks = [];
    if (p.music) p.tracks.push(Object.assign({ id: CC.uid('s') }, p.music));
    delete p.music;
    return p;
  };
  const fmt = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`; };
  const snap = () => { undo.push(JSON.stringify(P)); if (undo.length > 80) undo.shift(); redo = []; };
  const changed = (live) => { dirty = true; if (!live) { doc.cut = P; } draw(); if (!live) { timeline(); } };
  const edit = (fn) => { snap(); fn(); changed(); props(); };

  // ---------- media ----------
  const image = (id) => {
    let i = imgs.get(id);
    if (!i) { i = new Image(); i.onload = draw; i.src = doc.assets[id].src; imgs.set(id, i); }
    return i.complete && i.naturalWidth ? i : null;
  };
  const player = (pl, c) => {
    let v = pl.get(c.id);
    if (v) return v;
    const url = CC.Media.url(doc, c.asset);
    if (!url) return null;
    v = document.createElement('video');
    v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = url;
    v.addEventListener('seeked', () => { if (!playing) draw(); });
    v.addEventListener('loadeddata', () => { if (!playing) draw(); });
    pl.set(c.id, v);
    if (pl.hook) pl.hook(v);
    try { v.currentTime = c.a || 0.01; } catch (e) { /* not ready yet */ }
    return v;
  };
  const setVol = (pl, v, g) => { g = clamp(g, 0, 1); if (pl.gains && pl.gains.get(v)) { pl.gains.get(v).gain.value = g; v.muted = false; v.volume = 1; } else { v.volume = g; v.muted = g === 0; } };
  const thumb = (c, cb) => {
    if (c.kind === 'image') return cb(doc.assets[c.asset].src);
    if (c.kind !== 'video') return;
    const key = c.asset + '@' + Math.round(c.a * 2) / 2;
    if (thumbs.has(key)) return cb(thumbs.get(key));
    CC.Media.ready(doc, c.asset).then((url) => {
      if (!url) return;
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = url;
      const done = () => {
        try { const k = document.createElement('canvas'); k.width = 128; k.height = 72; const x = k.getContext('2d'); const s = Math.max(128 / v.videoWidth, 72 / v.videoHeight); x.drawImage(v, (128 - v.videoWidth * s) / 2, (72 - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s); thumbs.set(key, k.toDataURL('image/jpeg', 0.6)); cb(thumbs.get(key)); } catch (e) { /* no picture */ }
        v.removeAttribute('src'); v.load();
      };
      v.addEventListener('seeked', done, { once: true });
      v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(c.a + 0.05, (v.duration || 1) - 0.05); }, { once: true });
    });
  };

  // ---------- drawing one moment of the video ----------
  const fitBox = (W, H, iw, ih, fit) => { const s = fit === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih); return [(W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s]; };
  const look = (c) => {
    if (!canFilter) return 'none';
    const f = [];
    if ((c.bright ?? 100) !== 100) f.push(`brightness(${c.bright}%)`);
    if ((c.contrast ?? 100) !== 100) f.push(`contrast(${c.contrast}%)`);
    if ((c.sat ?? 100) !== 100) f.push(`saturate(${c.sat}%)`);
    if (c.gray) f.push(`grayscale(${c.gray}%)`);
    if (c.warm) f.push(`sepia(${c.warm}%)`);
    if (c.hue) f.push(`hue-rotate(${c.hue}deg)`);
    if (c.blur) f.push(`blur(${c.blur}px)`);
    return f.join(' ') || 'none';
  };
  // Where the canvas has no filters of its own (the Mac app's engine), the same look is worked out here instead:
  // the colour changes become one small sum per pixel, done by the graphics chip, and blur is a shrink-and-grow.
  const lookSum = (c) => {
    let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], off = [0, 0, 0], plain = true;
    const then = (m, o) => { // this step after the ones so far
      const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(m[i * 3] * M[j] + m[i * 3 + 1] * M[3 + j] + m[i * 3 + 2] * M[6 + j]);
      off = [0, 1, 2].map((i) => m[i * 3] * off[0] + m[i * 3 + 1] * off[1] + m[i * 3 + 2] * off[2] + (o ? o[i] : 0)); M = r; plain = false;
    };
    const sat = (v) => [0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v, 0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v];
    const b = (c.bright ?? 100) / 100, k = (c.contrast ?? 100) / 100, sv = (c.sat ?? 100) / 100;
    if (b !== 1) then([b, 0, 0, 0, b, 0, 0, 0, b]);
    if (k !== 1) then([k, 0, 0, 0, k, 0, 0, 0, k], [0.5 * (1 - k), 0.5 * (1 - k), 0.5 * (1 - k)]);
    if (sv !== 1) then(sat(sv));
    if (c.gray) then(sat(1 - clamp(c.gray / 100, 0, 1)));
    if (c.warm) { const q = 1 - clamp(c.warm / 100, 0, 1); then([0.393 + 0.607 * q, 0.769 - 0.769 * q, 0.189 - 0.189 * q, 0.349 - 0.349 * q, 0.686 + 0.314 * q, 0.168 - 0.168 * q, 0.272 - 0.272 * q, 0.534 - 0.534 * q, 0.131 + 0.869 * q]); }
    if (c.hue) { const a = (c.hue * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a); then([0.213 + co * 0.787 - si * 0.213, 0.715 - co * 0.715 - si * 0.715, 0.072 - co * 0.072 + si * 0.928, 0.213 - co * 0.213 + si * 0.143, 0.715 + co * 0.285 + si * 0.140, 0.072 - co * 0.072 - si * 0.283, 0.213 - co * 0.213 - si * 0.787, 0.715 - co * 0.715 + si * 0.715, 0.072 + co * 0.928 + si * 0.072]); }
    return plain ? null : { M, off };
  };
  const chip = (() => {
    let cvg = null, gl = null, loc = null, dead = false;
    const start = () => {
      if (gl || dead) return !!gl;
      try {
        cvg = document.createElement('canvas'); gl = cvg.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
        if (!gl) throw new Error('none');
        const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error('shader'); return o; };
        const pr = gl.createProgram();
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }'));
        gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float; uniform sampler2D t; uniform mat3 m; uniform vec3 o; varying vec2 v; void main(){ vec4 c = texture2D(t, v); vec3 r = clamp(m * c.rgb + o, 0.0, 1.0); gl_FragColor = vec4(r * c.a, c.a); }'));
        gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const at2 = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(at2); gl.vertexAttribPointer(at2, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k2, v2] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k2, v2);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        loc = { m: gl.getUniformLocation(pr, 'm'), o: gl.getUniformLocation(pr, 'o') };
        cvg.addEventListener('webglcontextlost', () => { gl = null; });
        return true;
      } catch (e) { gl = null; dead = true; return false; }
    };
    // the picture with the colour sum applied, as a canvas to draw from; null when this computer cannot do it
    const run = (src, iw, ih, L, most) => {
      if (!start()) return null;
      try {
        const k2 = Math.min(1, (most || 1920) / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k2)), h2 = Math.max(1, Math.round(ih * k2));
        if (cvg.width !== w || cvg.height !== h2) { cvg.width = w; cvg.height = h2; }
        gl.viewport(0, 0, w, h2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        const M = L.M; gl.uniformMatrix3fv(loc.m, false, new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]])); gl.uniform3fv(loc.o, new Float32Array(L.off));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return cvg;
      } catch (e) { return null; }
    };
    return { run, ok: () => start() };
  })();
  let softCv = null;
  // blur without a filter: shrink the picture, then let the smooth grow-back do the blurring
  const soften = (src, iw, ih, px) => {
    const k2 = 1 / (1 + px * 0.9), w = Math.max(2, Math.round(iw * k2)), h2 = Math.max(2, Math.round(ih * k2));
    softCv = softCv || [document.createElement('canvas'), document.createElement('canvas')];
    const [a2, b2] = softCv; a2.width = w; a2.height = h2; const ax = a2.getContext('2d'); ax.imageSmoothingQuality = 'high'; ax.drawImage(src, 0, 0, w, h2);
    // a second pass at half that size takes the blockiness out of big blurs
    b2.width = Math.max(2, w >> 1); b2.height = Math.max(2, h2 >> 1); const bx = b2.getContext('2d'); bx.imageSmoothingQuality = 'high'; bx.drawImage(a2, 0, 0, b2.width, b2.height);
    ax.clearRect(0, 0, w, h2); ax.drawImage(b2, 0, 0, w, h2);
    return a2;
  };
  const canLook = () => canFilter || chip.ok();
  const drawClip = (x, W, H, hit, pl, run, gain = 1) => {
    const c = hit.clip;
    let src = null, iw = 0, ih = 0;
    const fin = c.fadeIn ? clamp(hit.local / c.fadeIn, 0, 1) : 1, fout = c.fadeOut ? clamp((hit.d - hit.local) / c.fadeOut, 0, 1) : 1;
    const fade = Math.min(fin, fout);
    if (c.kind === 'video') {
      const v = player(pl, c);
      if (v) {
        const long = (doc.assets[c.asset] || {}).dur || c.b;
        const want = Math.min(c.a + hit.local * (c.speed || 1), Math.max(c.a, long - 0.03));
        if (run) {
          v.playbackRate = c.speed || 1;
          if (v.paused) { if (Math.abs(v.currentTime - want) > 0.12) v.currentTime = want; if (!v.ended && want < long - 0.05) v.play().catch(() => {}); }
          else if (Math.abs(v.currentTime - want) > 0.6 && !v.seeking) v.currentTime = want;
          setVol(pl, v, c.muted ? 0 : (c.vol ?? 1) * fade * gain);
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - want) > 0.03 && !v.seeking) { try { v.currentTime = want; } catch (e) { /* not ready */ } }
        }
        if (v.readyState >= 2 && v.videoWidth) { src = v; iw = v.videoWidth; ih = v.videoHeight; }
      }
    } else if (c.kind === 'image') { const i = image(c.asset); if (i) { src = i; iw = i.naturalWidth; ih = i.naturalHeight; } }
    x.save();
    x.globalAlpha *= fade;   // times, not instead of: a cross-fade or zoom has already set how see-through the clip is
    if (c.kind === 'color') { x.fillStyle = c.color || '#111'; x.fillRect(0, 0, W, H); }
    else if (src) {
      const [dx, dy, dw, dh] = fitBox(W, H, iw, ih, c.fit);
      // framing: zoom, where the picture sits, a turn, and a slow camera move over the life of the clip
      const p = hit.d ? hit.local / hit.d : 0, mv = c.move || (c.kind === 'image' && c.drift ? 'in' : 'none');
      let z = (c.zoom || 100) / 100, ox = (c.px || 0) / 100, oy = (c.py || 0) / 100;
      if (mv === 'in') z *= 1 + 0.12 * p; else if (mv === 'out') z *= 1.12 - 0.12 * p;
      else if (mv !== 'none') { z *= 1.14; const g = p * 2 - 1; if (mv === 'left') ox -= g; else if (mv === 'right') ox += g; else if (mv === 'up') oy -= g; else oy += g; }
      ox = clamp(ox, -1, 1); oy = clamp(oy, -1, 1);
      const gx = (dw * z - W) / 2, gy = (dh * z - H) / 2;   // room to move: spare picture outside the frame, or spare frame round the picture
      let pic = src;
      if (!canFilter) { const L = lookSum(c); if (L) pic = chip.run(src, iw, ih, L, Math.max(x.canvas.width, x.canvas.height)) || src; if (c.blur) { const pw = pic === src ? iw : pic.width, ph = pic === src ? ih : pic.height; pic = soften(pic, pw, ph, (c.blur * pw) / Math.max(1, dw)); } }
      x.save();
      x.filter = look(c);
      x.imageSmoothingQuality = 'high';
      x.translate(W / 2 - ox * gx, H / 2 - oy * gy);
      if (c.rot) x.rotate((c.rot * Math.PI) / 180);
      x.scale(z * (c.flip ? -1 : 1), z * (c.flipV ? -1 : 1));
      x.drawImage(pic, dx - W / 2, dy - H / 2, dw, dh);
      x.restore();
      if (c.vig) { // darker corners
        const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${clamp(c.vig / 100, 0, 1) * 0.85})`);
        x.fillStyle = g; x.fillRect(0, 0, W, H);
      }
    }
    x.restore();
  };
  const drawTitles = (x, W, H, t, st, run) => {
    const sc = x.getTransform().a, seen = new Map();
    for (const ti of P.titles) {
      const l = t - ti.start;
      if (l < 0 || l >= ti.len) continue;
      const still = ti.anim === 'none' || ti.anim === 'type';
      const k = still ? 1 : clamp(Math.min(l / 0.35, (ti.len - l) / 0.35), 0, 1), e = 1 - (1 - k) * (1 - k);
      if (ti.asset) { // a picture on top of the video: a logo, a sticker, a small picture in the corner
        let im = null, iw = 0, ih = 0;
        if (ti.video) {
          const v = player(st.pl, { id: ti.id, asset: ti.asset, a: 0 }); if (!v) continue;
          const long = (doc.assets[ti.asset] || {}).dur || 1e9, want = Math.min(l, Math.max(0, long - 0.03));
          if (run) {
            if (v.paused) { if (Math.abs(v.currentTime - want) > 0.12) v.currentTime = want; if (l < long - 0.05) v.play().catch(() => {}); }
            else if (Math.abs(v.currentTime - want) > 0.6 && !v.seeking) v.currentTime = want;
            setVol(st.pl, v, ti.muted ? 0 : ti.vol ?? 1);
          } else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - want) > 0.03 && !v.seeking) { try { v.currentTime = want; } catch (e) { /* not ready */ } } }
          if (v.readyState >= 2 && v.videoWidth) { im = v; iw = v.videoWidth; ih = v.videoHeight; }
        } else { im = image(ti.asset); if (im) { iw = im.naturalWidth; ih = im.naturalHeight; } }
        if (!im) continue;
        const w = (ti.size / 100) * W, hh = w * (ih / iw), cx = ti.x * W;
        seen.set(ti.id, [cx - w / 2, ti.y * H - hh / 2, w, hh]);
        const cy = ti.y * H + (ti.anim === 'rise' ? (1 - e) * hh * 0.3 : ti.anim === 'drop' ? -(1 - e) * hh * 0.3 : 0), sx = ti.anim === 'slide' ? -(1 - e) * w * 0.4 : 0;
        x.save();
        x.globalAlpha = (ti.anim === 'pop' ? Math.min(1, k * 2) : e) * (ti.op ?? 1);
        x.translate(cx + sx, cy); if (ti.anim === 'pop') { const sc = 0.6 + 0.4 * e; x.scale(sc, sc); } if (ti.rot) x.rotate((ti.rot * Math.PI) / 180);
        if (ti.round) { x.beginPath(); x.roundRect(-w / 2, -hh / 2, w, hh, (Math.min(w, hh) / 2) * (ti.round / 100)); x.clip(); }
        if (ti.edge) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = w * 0.04 * sc; }
        x.drawImage(im, -w / 2, -hh / 2, w, hh);
        x.restore();
        continue;
      }
      if (!ti.text) continue;
      const size = (ti.size / 100) * H;
      let lines = String(ti.text).split('\n');
      x.save();
      x.globalAlpha = ti.anim === 'pop' ? Math.min(1, k * 2) : e;
      x.font = `${ti.italic ? 'italic ' : ''}${ti.weight || 800} ${size}px ${CC.R.fontFamily(ti.font || 'Avenir Next')}`;
      if ('letterSpacing' in x) x.letterSpacing = ti.spacing ? `${(ti.spacing / 100) * size}px` : '0px';
      x.textBaseline = 'middle';
      const al = ti.align === 'left' || ti.align === 'right' ? ti.align : 'center';
      const ax = ti.x * W + (ti.anim === 'slide' ? -(1 - e) * size * 1.5 : 0), lh = size * 1.2, bh = lh * lines.length;
      const cy = ti.y * H + (ti.anim === 'rise' ? (1 - e) * size * 0.8 : ti.anim === 'drop' ? -(1 - e) * size * 0.8 : 0);
      const widths = lines.map((s) => x.measureText(s).width), tw = Math.max(...widths);
      const left = al === 'left' ? ax : al === 'right' ? ax - tw : ax - tw / 2, mid = left + tw / 2;
      seen.set(ti.id, [(al === 'left' ? ti.x * W : al === 'right' ? ti.x * W - tw : ti.x * W - tw / 2) - size * 0.3, ti.y * H - bh / 2 - size * 0.15, tw + size * 0.6, bh + size * 0.3]);
      if (ti.anim === 'pop') { x.translate(mid, cy); const s = 0.6 + 0.4 * e; x.scale(s, s); x.translate(-mid, -cy); }
      if (ti.bg === 'bar') { x.fillStyle = ti.bgColor || 'rgba(0,0,0,.6)'; x.fillRect(0, cy - bh / 2 - size * 0.35, W, bh + size * 0.7); }
      else if (ti.bg === 'box') { x.fillStyle = ti.bgColor || 'rgba(0,0,0,.6)'; const px = size * 0.5, py = size * 0.3; x.beginPath(); x.roundRect(left - px, cy - bh / 2 - py, tw + px * 2, bh + py * 2, size * 0.25); x.fill(); }
      else if (!ti.stroke) { x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = size * 0.18 * sc; x.shadowOffsetY = size * 0.04 * sc; }
      // typewriter: the letters arrive one by one (each line keeps its place, so nothing jumps about)
      if (ti.anim === 'type') { const all = lines.reduce((n, s) => n + s.length, 0); let show = Math.ceil(all * clamp(l / Math.max(0.3, Math.min(ti.len * 0.6, all * 0.06)), 0, 1)); lines = lines.map((s) => { const part = s.slice(0, Math.max(0, show)); show -= s.length; return part; }); }
      x.textAlign = 'left'; x.lineJoin = 'round';
      lines.forEach((s, i) => {
        const lx = al === 'left' ? left : al === 'right' ? left + tw - widths[i] : left + (tw - widths[i]) / 2, ly = cy - bh / 2 + lh * (i + 0.5);
        if (ti.stroke) { x.strokeStyle = ti.strokeColor || '#000000'; x.lineWidth = size * 0.14; x.strokeText(s, lx, ly); }
        x.fillStyle = ti.color || '#fff'; x.fillText(s, lx, ly);
      });
      x.restore();
    }
    return seen;
  };
  // is this clip's picture ready to be drawn?
  const ready = (hit, pl) => { if (!hit || hit.clip.kind !== 'video') return true; const v = player(pl, hit.clip); return !v ? false : v.readyState >= 2 && !!v.videoWidth; };
  // st: { pl (players), music (track id → sound) }. Returns false when it kept the last picture because the next is not ready.
  const frame = (x, W, H, t, st, run) => {
    const hit = at(t);
    let before = null, k = 1;
    if (hit) {
      const T = transLen(hit.i);
      if (T > 0 && hit.local < T) {
        const p = P.clips[hit.i - 1];
        k = clamp(hit.local / T, 0, 1);
        before = { clip: p, i: hit.i - 1, start: hit.st[hit.i - 1], local: t - hit.st[hit.i - 1], d: dur(p) };
      }
    }
    const busy = new Set();
    if (hit) busy.add(hit.clip.id);
    if (before) busy.add(before.clip.id);
    for (const ti of P.titles) if (ti.video && t >= ti.start && t < ti.start + ti.len) busy.add(ti.id);
    for (const [id, v] of st.pl) if (typeof id === 'string' && !busy.has(id) && !v.paused && !(st.music && st.music.has(id))) v.pause();
    // a clip that is still loading or seeking keeps the last picture up instead of flashing the background
    if (hit && !ready(hit, st.pl)) { const v = st.pl.get(hit.clip.id); if (v && (run || v.seeking)) { if (run) drawClip(document.createElement('canvas').getContext('2d'), W, H, hit, st.pl, run, 0); return false; } }
    x.fillStyle = P.bg || '#000'; x.fillRect(0, 0, W, H);
    if (hit) {
      const c = hit.clip, e = k * k * (3 - 2 * k);
      const now = (gain = before ? k : 1) => drawClip(x, W, H, hit, st.pl, run, gain);
      // the clip before, still moving, while the new one comes in
      const old = (dx = 0, dy = 0) => { x.save(); x.translate(dx, dy); x.beginPath(); x.rect(0, 0, W, H); x.clip(); drawClip(x, W, H, before, st.pl, run, 1 - k); x.restore(); };
      const moved = (dx, dy) => { x.save(); x.translate(dx, dy); x.beginPath(); x.rect(0, 0, W, H); x.clip(); now(); x.restore(); };
      if (!before) now();
      else if (c.trans === 'black' || c.trans === 'white') {
        if (k < 0.5) { now(); x.fillStyle = P.bg || '#000'; x.fillRect(0, 0, W, H); old(); x.globalAlpha = k * 2; }   // the new clip is drawn underneath so that it starts playing
        else { now(); x.globalAlpha = 1 - (k - 0.5) * 2; }
        x.fillStyle = c.trans === 'white' ? '#fff' : '#000'; x.fillRect(0, 0, W, H); x.globalAlpha = 1;
      } else if (c.trans === 'slide' || c.trans === 'slideL') {
        const dir = c.trans === 'slideL' ? -1 : 1;
        old(-dir * e * W, 0); moved(dir * (1 - e) * W, 0);
      } else if (c.trans === 'push') { old(0, -e * H); moved(0, (1 - e) * H); }
      else if (c.trans === 'wipe' || c.trans === 'circle') {
        old(); x.save(); x.beginPath();
        if (c.trans === 'wipe') x.rect(0, 0, e * W, H); else x.arc(W / 2, H / 2, (e * Math.hypot(W, H)) / 2 + 1, 0, Math.PI * 2);
        x.clip(); now(); x.restore();
      } else if (c.trans === 'zoom') {
        old(); x.save(); x.globalAlpha = e; x.translate(W / 2, H / 2); x.scale(0.7 + 0.3 * e, 0.7 + 0.3 * e); x.translate(-W / 2, -H / 2); now(); x.restore();
      } else { old(); x.save(); x.globalAlpha = e; now(); x.restore(); }   // cross-fade
      // get the coming clips ready well before they are needed
      if (run) for (let j = hit.i + 1; j < P.clips.length && j <= hit.i + 2; j++) {
        const nx = P.clips[j];
        if (nx.kind === 'video' && hit.st[j] - t < 4) { const v = player(st.pl, nx); if (v && v.paused && Math.abs(v.currentTime - nx.a) > 0.05 && !v.seeking) { try { v.currentTime = nx.a; } catch (er) { /* not ready */ } } }
      }
    }
    const seen = drawTitles(x, W, H, t, st, run);
    if (st === view) boxes = seen;
    // music and other sounds
    if (st.music) {
      const end = total();
      for (const m of P.tracks) {
        const a = st.music.get(m.id); if (!a) continue;
        const want = t - (m.at || 0) + (m.start || 0);
        if (run && t >= (m.at || 0) && want < (a.duration || 1e9) && t < end) {
          if (a.paused) { a.currentTime = want; a.play().catch(() => {}); } else if (Math.abs(a.currentTime - want) > 0.3) a.currentTime = want;
          const g = (m.vol ?? 0.6) * (m.fadeOut ? clamp((end - t) / m.fadeOut, 0, 1) : 1) * (m.fadeIn ? clamp((t - (m.at || 0)) / m.fadeIn, 0, 1) : 1);
          if (st.pl.gains && st.pl.gains.get(a)) st.pl.gains.get(a).gain.value = clamp(g, 0, 1); else a.volume = clamp(g, 0, 1);
        } else if (!a.paused) a.pause();
      }
    }
    return true;
  };
  // The next moment to show in the preview. Time runs on the computer's clock and leans gently toward the playing
  // video, so the two stay together without jumps. A new clip takes a moment to get going: time carries on through
  // that. It only waits at the very start, or if a clip stops to load (never for more than a second and a half).
  const advance = (t, dt, st) => {
    const hit = at(t);
    if (!hit || hit.clip.kind !== 'video') { st.stall = 0; return t + dt; }
    const c = hit.clip, v = st.pl.get(c.id);
    if (v && !v.ended && !v.paused && !v.seeking && v.readyState >= 3 && v.currentTime > c.a + 0.02) {
      st.stall = 0; st.rolling = true;
      const vt = hit.start + (v.currentTime - c.a) / (c.speed || 1);
      return t + dt + (v.currentTime >= c.b - 0.02 ? 0 : clamp((vt - t - dt) * 0.2, -dt * 0.5, dt * 0.5));
    }
    st.stall = (st.stall || 0) + dt;
    if (st.stall > 1.5 || (st.rolling && (hit.local < 0.8 || (v && v.ended)))) return t + dt;
    return t;
  };

  // ---------- preview ----------
  const view = { pl: pool, music: new Map() };
  // The preview is drawn only as large as it is shown (and smaller still while playing), which is what keeps it smooth.
  const size = () => {
    const r = cv.getBoundingClientRect(), shown = r.width && r.height ? Math.min(r.width / P.w, r.height / P.h) * (window.devicePixelRatio || 1) : 0.5;
    let k = clamp(shown, 0.2, 1);
    if (playing) k = Math.min(k, 960 / Math.max(P.w, P.h));
    const w = Math.max(2, Math.round(P.w * k)), h2 = Math.max(2, Math.round(P.h * k));
    if (cv.width === w && cv.height === h2) return;
    // keep what was showing, in case the next frame is not ready yet
    const keep = el('canvas', { width: cv.width, height: cv.height }); keep.getContext('2d').drawImage(cv, 0, 0);
    cv.width = w; cv.height = h2; ctx.drawImage(keep, 0, 0, w, h2);
  };
  const draw = () => {
    if (!cv) return;
    size();
    ctx.setTransform(cv.width / P.w, 0, 0, cv.height / P.h, 0, 0);
    if (frame(ctx, P.w, P.h, time, view, playing) && !playing) overlay();
    clock();
  };
  // the outline and handle of the selected thing, and the snapping guides (preview only, never in the saved video)
  const overlay = () => {
    const b = sel && sel.type === 'title' ? boxes.get(sel.id) : null, one = P.w / Math.max(1, cv.getBoundingClientRect().width);
    ctx.save(); ctx.lineWidth = 1.5 * one; ctx.strokeStyle = '#ffc531';
    for (const g of guides) { ctx.beginPath(); if (g === 'v') { ctx.moveTo(P.w / 2, 0); ctx.lineTo(P.w / 2, P.h); } else { ctx.moveTo(0, P.h / 2); ctx.lineTo(P.w, P.h / 2); } ctx.stroke(); }
    if (b) { ctx.setLineDash([6 * one, 4 * one]); ctx.strokeRect(b[0], b[1], b[2], b[3]); ctx.setLineDash([]); ctx.fillStyle = '#ffc531'; ctx.fillRect(b[0] + b[2] - 6 * one, b[1] + b[3] - 6 * one, 12 * one, 12 * one); }
    ctx.restore();
  };
  const clock = () => {
    if (!root) return;
    CC.$('.cut-time', root).textContent = `${fmt(time)} / ${fmt(total())}`;
    const ph = CC.$('.cut-head', root); if (ph) ph.style.left = time * pps + 'px';
    CC.$('.cut-play', root).textContent = playing ? '❚❚' : '▶';
  };
  const tick = (now) => {
    if (!playing) return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    time = advance(time, dt, view);
    if (time >= total()) { time = total(); stop(); return; }
    draw();
    const sc = CC.$('.cut-scroll', root), x = time * pps;
    if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = Math.max(0, x - 80);
    raf = requestAnimationFrame(tick);
  };
  const play = () => { if (!P.clips.length || playing) return; if (time >= total() - 0.05) time = 0; playing = true; view.stall = 0; view.rolling = false; last = performance.now(); raf = requestAnimationFrame(tick); clock(); };
  const stop = () => { const was = playing; playing = false; cancelAnimationFrame(raf); for (const [, v] of pool) v.pause(); for (const [, a] of view.music) a.pause(); if (was) draw(); else clock(); };
  const seek = (t) => { time = clamp(t, 0, total()); if (playing) { view.stall = 0; view.rolling = false; for (const [, v] of pool) v.pause(); } draw(); };
  const loadMusic = async (st = view) => {
    for (const [id, a] of st.music) if (!P.tracks.some((m) => m.id === id && a.dataset.asset === m.asset)) { a.pause(); st.music.delete(id); }
    for (const m of P.tracks) {
      if (st.music.has(m.id) || !doc.assets[m.asset]) continue;
      const url = await CC.Media.ready(doc, m.asset);
      if (url && !st.music.has(m.id)) { const a = new Audio(url); a.dataset.asset = m.asset; st.music.set(m.id, a); }
    }
  };

  // ---------- dragging on the picture ----------
  const point = (e) => {
    const r = cv.getBoundingClientRect(), k = Math.min(r.width / P.w, r.height / P.h) || 1;   // the picture is centred in its box
    return [(e.clientX - r.left - (r.width - P.w * k) / 2) / k, (e.clientY - r.top - (r.height - P.h * k) / 2) / k, k];
  };
  const overAt = (x, y) => [...P.titles].reverse().find((t) => { const b = boxes.get(t.id); return b && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; });
  // how far the clip's picture can be moved each way before it runs out
  const room = (c) => {
    const v = pool.get(c.id), im = c.kind === 'image' ? image(c.asset) : null;
    const iw = im ? im.naturalWidth : v && v.videoWidth, ih = im ? im.naturalHeight : v && v.videoHeight;
    if (!iw || !ih) return [0, 0];
    const [, , dw, dh] = fitBox(P.w, P.h, iw, ih, c.fit), z = (c.zoom || 100) / 100;
    return [(dw * z - P.w) / 2, (dh * z - P.h) / 2];
  };
  const pictureDown = (e) => {
    if (!P.clips.length && !P.titles.length) return;
    stop(); draw();
    const [x0, y0, k] = point(e), one = 1 / k;
    let t = selTitle();
    const sb = t && boxes.get(t.id), grip = !!sb && Math.abs(x0 - (sb[0] + sb[2])) < 14 * one && Math.abs(y0 - (sb[1] + sb[3])) < 14 * one;
    if (!grip) t = overAt(x0, y0);
    const hit = at(time), c = !t && hit && hit.clip.kind !== 'color' ? hit.clip : null;
    sel = t ? { type: 'title', id: t.id } : hit ? { type: 'clip', id: hit.clip.id } : null;
    timeline(); props(); draw();
    if (!t && !c) return;
    const o = CC.clone(t || c), gap = c ? room(c) : null;
    const from = t ? Math.hypot(x0 - t.x * P.w, y0 - t.y * P.h) : 0;
    let moved = false;
    cv.setPointerCapture(e.pointerId);
    cv.onpointermove = (ev) => {
      const [x, y] = point(ev);
      if (!moved && Math.hypot(x - x0, y - y0) < 4 * one) return;
      if (!moved) { snap(); moved = true; }
      guides = [];
      if (t && grip) t.size = CC.round(clamp(o.size * (Math.hypot(x - t.x * P.w, y - t.y * P.h) / Math.max(1, from)), t.asset ? 3 : 2, t.asset ? 100 : 24), 1);
      else if (t) {
        let nx = o.x + (x - x0) / P.w, ny = o.y + (y - y0) / P.h;
        if (Math.abs(nx - 0.5) < 0.015) { nx = 0.5; guides.push('v'); }
        if (Math.abs(ny - 0.5) < 0.015) { ny = 0.5; guides.push('h'); }
        t.x = clamp(nx, 0, 1); t.y = clamp(ny, 0, 1);
      } else { // the picture follows the pointer
        if (Math.abs(gap[0]) > 1) c.px = Math.round(clamp((o.px || 0) / 100 - (x - x0) / gap[0], -1, 1) * 100);
        if (Math.abs(gap[1]) > 1) c.py = Math.round(clamp((o.py || 0) / 100 - (y - y0) / gap[1], -1, 1) * 100);
      }
      changed(true);
    };
    cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = cv.onpointerup = cv.onpointercancel = null; guides = []; if (moved) { changed(); props(); } else draw(); };
  };
  // scrolling or pinching over the picture makes the selected thing (or the clip) larger or smaller
  let wheeling = 0;
  const pictureWheel = (e) => {
    const t = selTitle(), c = t ? null : selClip();
    if (!t && !(c && c.kind !== 'color')) return;
    e.preventDefault(); stop();
    if (!wheeling) snap();
    clearTimeout(wheeling);
    wheeling = setTimeout(() => { wheeling = 0; if (root) { changed(); props(); } }, 300);
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
    if (t) t.size = CC.round(clamp(t.size * f, t.asset ? 3 : 2, t.asset ? 100 : 24), 1); else c.zoom = Math.round(clamp((c.zoom || 100) * f, 20, 400));
    changed(true);
  };

  // ---------- adding things ----------
  const addFiles = async (files) => {
    CC.UI.busy('Adding…');
    try {
      for (const f of files) {
        if (CC.Media.isMediaFile(f)) {
          const id = await CC.Media.addAsset(f), a = doc.assets[id];
          if (a.kind === 'audio') { snap(); const m = { id: CC.uid('s'), asset: id, vol: P.tracks.length ? 1 : 0.6, start: 0, at: P.tracks.length ? time : 0, fadeOut: 1.5 }; P.tracks.push(m); await loadMusic(); sel = { type: 'music', id: m.id }; }
          else { snap(); const c = { id: CC.uid('c'), kind: 'video', asset: id, a: 0, b: a.dur || 5, speed: 1, vol: 1, muted: false, fadeIn: 0, fadeOut: 0, fit: 'cover', trans: 'cut' }; P.clips.push(c); sel = { type: 'clip', id: c.id }; if (P.clips.length === 1 && a.w && a.h) fitProject(a.w, a.h); }
        } else if (/^image\//.test(f.type) || /\.(png|jpe?g|gif|webp)$/i.test(f.name)) {
          const src = await CC.blobToDataUrl(f), id = await CC.I.addAsset(src, f.name);
          snap(); const c = { id: CC.uid('c'), kind: 'image', asset: id, len: 4, fit: 'cover', trans: 'fade', drift: true, fadeIn: 0, fadeOut: 0 }; P.clips.push(c); sel = { type: 'clip', id: c.id };
        } else CC.toast(`"${f.name}" is not a video, picture or sound.`);
      }
    } catch (e) { CC.toast(e.message || String(e), 6000); } finally { CC.UI.busy(null); }
    changed(); props();
  };
  const fitProject = (w, h) => { const r = w / h; const s = r > 1.5 ? [1920, 1080] : r < 0.7 ? [1080, 1920] : r < 0.9 ? [1080, 1350] : r < 1.15 ? [1080, 1080] : [1920, 1080]; P.w = s[0]; P.h = s[1]; };
  const addTitle = () => edit(() => { const t = { id: CC.uid('t'), text: 'Your title', start: Math.min(time, Math.max(0, total() - 1)), len: 3, x: 0.5, y: 0.82, size: 7, color: '#ffffff', font: 'Avenir Next', weight: 800, bg: 'none', bgColor: 'rgba(0,0,0,0.6)', anim: 'fade' }; P.titles.push(t); sel = { type: 'title', id: t.id }; });
  const addCard = () => edit(() => { const c = { id: CC.uid('c'), kind: 'color', color: '#111111', len: 2, trans: 'fade', fadeIn: 0, fadeOut: 0 }; P.clips.push(c); sel = { type: 'clip', id: c.id }; });
  // a picture or a second video that sits on top (a logo, a sticker, a small window in a corner); it lives on the titles rows
  const addOver = async () => {
    const f = await CC.pickFiles('image/*,' + CC.Media.ACCEPT, false); if (!f.length) return;
    CC.UI.busy('Adding…');
    try {
      const video = CC.Media.isMediaFile(f[0]);
      const id = video ? await CC.Media.addAsset(f[0]) : await CC.I.addAsset(await CC.blobToDataUrl(f[0]), f[0].name);
      const a = doc.assets[id];
      if (video && a.kind !== 'video') return CC.toast('Choose a picture or a video. Add sounds with “Add clips, pictures or music”.');
      edit(() => {
        const t = { id: CC.uid('t'), asset: id, text: '', start: Math.min(time, Math.max(0, total() - 1)), len: video ? a.dur || 5 : Math.max(3, Math.min(8, total() || 4)), x: video ? 0.78 : 0.85, y: video ? 0.24 : 0.15, size: video ? 34 : 18, op: 1, round: 0, anim: 'fade' };
        if (video) Object.assign(t, { video: true, vol: 1, muted: false });
        P.titles.push(t); sel = { type: 'title', id: t.id };
      });
    } catch (e) { CC.toast(e.message || String(e), 6000); } finally { CC.UI.busy(null); }
  };
  // captions: one line of words per caption, shared out over the rest of the video from the playhead
  const addCaptions = async () => {
    if (!P.clips.length) return CC.toast('Add a clip first.');
    const ta = el('textarea', { class: 'cut-text', rows: 9, placeholder: 'One caption per line…' });
    const ok = await CC.UI.modal('Captions', el('div', {}, el('p', { class: 'hint' }, 'Type or paste the words, one caption per line. They are shared out evenly from the playhead to the end; afterwards drag each one on the timeline to match the speech.'), ta), [['Cancel', null], ['Add captions', true, 'accent']]);
    const lines = ok ? ta.value.split('\n').map((q) => q.trim()).filter(Boolean) : [];
    if (!lines.length) return;
    edit(() => { const from = Math.min(time, Math.max(0, total() - 1)), each = Math.max(0.8, (total() - from) / lines.length); lines.forEach((text, i) => P.titles.push(Object.assign({ id: CC.uid('t'), text, start: from + i * each, len: Math.max(0.6, each - 0.1), color: '#ffffff', font: 'Avenir Next', bgColor: 'rgba(0,0,0,0.6)' }, TSTYLES.Caption))); sel = null; });
    CC.toast(`${lines.length} captions added.`);
  };
  // the picture the playhead is on, kept as a still for a moment (the clip is cut there and the still goes in between)
  const freeze = async () => {
    const hit = P.clips.length ? at(time) : null;
    if (!hit || hit.clip.kind !== 'video') return CC.toast('Put the playhead on a video clip first.');
    const v = pool.get(hit.clip.id);
    if (!v || v.readyState < 2 || !v.videoWidth) return CC.toast('The clip is still loading. Try again in a moment.');
    stop();
    const fc = el('canvas', { width: v.videoWidth, height: v.videoHeight }); fc.getContext('2d').drawImage(v, 0, 0);
    let src; try { src = fc.toDataURL('image/jpeg', 0.92); } catch (e) { return CC.toast('This clip does not allow stills.'); }
    const id = await CC.I.addAsset(src, 'Freeze frame');
    edit(() => {
      const c = hit.clip, keep = ['fit', 'flip', 'flipV', 'zoom', 'px', 'py', 'rot', 'bright', 'contrast', 'sat', 'gray', 'warm', 'blur', 'hue', 'vig'];
      const still = { id: CC.uid('c'), kind: 'image', asset: id, len: 2, trans: 'cut', move: 'none', fadeIn: 0, fadeOut: 0 }; keep.forEach((q) => { if (c[q] != null) still[q] = c[q]; });
      let i = hit.i + 1;
      if (hit.local >= 0.1 && hit.d - hit.local >= 0.1) { const n = Object.assign(CC.clone(c), { id: CC.uid('c'), trans: 'cut', fadeIn: 0 }), cutAt = c.a + hit.local * (c.speed || 1); n.a = cutAt; c.b = cutAt; c.fadeOut = 0; P.clips.splice(i, 0, n); }
      else if (hit.local < 0.1) i = hit.i;
      P.clips.splice(i, 0, still); sel = { type: 'clip', id: still.id };
    });
  };
  // the frame on screen as a picture: copy it, save it, or put it on the page
  const still = () => {
    if (!cv || !P.clips.length) return CC.toast('Add a clip first.');
    stop();
    const full = el('canvas', { width: P.w, height: P.h });
    frame(full.getContext('2d'), P.w, P.h, time, { pl: pool }, false);   // full size, without the outlines
    try { CC.Pic.card(full.toDataURL('image/png'), 'This frame'); } catch (e) { CC.toast('This frame cannot be saved as a picture.'); }
  };
  // trim the clip under the playhead so that it starts (or ends) exactly here
  const trimHere = (end) => {
    const hit = P.clips.length ? at(time) : null;
    if (!hit || hit.local < 0.05 || hit.d - hit.local < 0.05) return CC.toast('Move the playhead inside a clip first.');
    const c = hit.clip, was = hit.start;
    edit(() => { if (c.kind === 'video') { const cutAt = c.a + hit.local * (c.speed || 1); if (end) c.b = cutAt; else c.a = cutAt; } else c.len = end ? hit.local : c.len - hit.local; if (!end) time = was; sel = { type: 'clip', id: c.id }; });
  };
  const selClip = () => (sel && sel.type === 'clip' ? P.clips.find((c) => c.id === sel.id) : null);
  const selTitle = () => (sel && sel.type === 'title' ? P.titles.find((t) => t.id === sel.id) : null);

  // ---------- editing ----------
  const split = () => {
    const hit = at(time);
    if (!hit || hit.local < 0.1 || hit.d - hit.local < 0.1) return CC.toast('Move the playhead inside a clip, away from its ends, then split.');
    edit(() => {
      const c = hit.clip, n = Object.assign(CC.clone(c), { id: CC.uid('c'), trans: 'cut', fadeIn: 0 });
      if (c.kind === 'video') { const cutAt = c.a + hit.local * (c.speed || 1); n.a = cutAt; c.b = cutAt; } else { n.len = c.len - hit.local; c.len = hit.local; }
      c.fadeOut = 0;
      P.clips.splice(hit.i + 1, 0, n); sel = { type: 'clip', id: n.id };
    });
  };
  const removeSel = () => {
    if (!sel) return;
    edit(() => {
      if (sel.type === 'clip') { const i = P.clips.findIndex((c) => c.id === sel.id); if (i >= 0) { const v = pool.get(sel.id); if (v) { v.pause(); pool.delete(sel.id); } P.clips.splice(i, 1); sel = P.clips[i] || P.clips[i - 1] ? { type: 'clip', id: (P.clips[i] || P.clips[i - 1]).id } : null; } }
      else if (sel.type === 'title') { P.titles = P.titles.filter((t) => t.id !== sel.id); sel = null; }
      else if (sel.type === 'music') { P.tracks = P.tracks.filter((m) => m.id !== sel.id); loadMusic(); sel = null; }
      time = Math.min(time, total());
    });
  };
  const dupSel = () => {
    const c = selClip(), t = selTitle();
    if (c) edit(() => { const n = Object.assign(CC.clone(c), { id: CC.uid('c') }); P.clips.splice(P.clips.indexOf(c) + 1, 0, n); sel = { type: 'clip', id: n.id }; });
    else if (t) edit(() => { const n = Object.assign(CC.clone(t), { id: CC.uid('t'), start: Math.min(t.start + t.len, Math.max(0, total() - 0.5)) }); P.titles.push(n); sel = { type: 'title', id: n.id }; });
  };
  const move = (d) => { const c = selClip(); if (!c) return; const i = P.clips.indexOf(c), j = i + d; if (j < 0 || j >= P.clips.length) return; edit(() => { P.clips.splice(i, 1); P.clips.splice(j, 0, c); }); };
  const doUndo = () => { if (!undo.length) return; redo.push(JSON.stringify(P)); P = JSON.parse(undo.pop()); after(); };
  const doRedo = () => { if (!redo.length) return; undo.push(JSON.stringify(P)); P = JSON.parse(redo.pop()); after(); };
  const after = () => {
    doc.cut = P; dirty = true;
    const list = { clip: P.clips, title: P.titles, music: P.tracks };
    if (sel && !list[sel.type].some((q) => q.id === sel.id)) sel = null;
    time = Math.min(time, total()); loadMusic().then(draw); draw(); timeline(); props();
  };

  // ---------- sound pictures on the timeline ----------
  const peaks = new Map();   // asset id → loudness, 50 steps a second (or null while it is worked out / when there is none)
  const loud = (id, done) => {
    if (peaks.has(id)) { const p = peaks.get(id); if (p) done(p); return; }
    const a = doc.assets[id], Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    peaks.set(id, null);
    if (!a || !Off || (a.size || 0) > 150e6 || (a.dur || 0) > 900) return;   // very long files are left plain
    CC.Media.ready(doc, id).then((url) => url && fetch(url)).then((r) => r && r.arrayBuffer()).then((buf) => buf && new Promise((ok, no) => new Off(1, 1, 22050).decodeAudioData(buf, ok, no))).then((au) => {
      if (!au) return;
      const d = au.getChannelData(0), step = Math.max(1, Math.round(au.sampleRate / 50)), p = new Float32Array(Math.ceil(d.length / step));
      for (let i = 0; i < d.length; i += 4) { const j = (i / step) | 0, v = Math.abs(d[i]); if (v > p[j]) p[j] = v; }
      peaks.set(id, p); if (root) timeline();
    }).catch(() => { /* no sound in this file */ });
  };
  const wave = (b, id, from, to, width) => loud(id, (p) => {
    const w = Math.max(2, Math.min(2000, Math.round(width))), k = el('canvas', { class: 'cut-wave', width: w, height: 24 }), x = k.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < w; i += 2) { const j = Math.floor((from + ((to - from) * i) / w) * 50), v = Math.min(1, p[j] || 0); x.fillRect(i, 24 - Math.max(1, v * 24), 1, Math.max(1, v * 24)); }
    b.appendChild(k);
  });

  // ---------- the timeline ----------
  const timeline = () => {
    if (!root) return;
    const lane = CC.$('.cut-lanes', root), T = Math.max(total(), 1), sc = CC.$('.cut-scroll', root);
    const W = Math.max(sc.clientWidth - 8, (T + 2) * pps);
    lane.innerHTML = ''; lane.style.width = W + 'px';
    // ruler
    const step = pps >= 120 ? 0.5 : pps >= 50 ? 1 : pps >= 22 ? 2 : pps >= 10 ? 5 : 10;
    const ruler = el('div', { class: 'cut-ruler' });
    for (let s = 0; s <= T + 2; s += step) ruler.appendChild(el('span', { style: { left: s * pps + 'px' } }, s % 1 ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`));
    const scrub = (e) => { const r = lane.getBoundingClientRect(); seek((e.clientX - r.left) / pps); };
    ruler.onpointerdown = (e) => { ruler.setPointerCapture(e.pointerId); scrub(e); ruler.onpointermove = scrub; ruler.onpointerup = () => { ruler.onpointermove = null; }; };
    lane.appendChild(ruler);
    // clips
    const vt = el('div', { class: 'cut-track video' }, el('i', { class: 'cut-tl' }, 'Video'));
    const st = starts();
    P.clips.forEach((c, i) => {
      const a = doc.assets[c.asset] || {};
      const b = el('div', { class: 'cut-clip ' + c.kind + (sel && sel.type === 'clip' && sel.id === c.id ? ' on' : ''), style: { left: st[i] * pps + 'px', width: Math.max(8, dur(c) * pps - 2) + 'px' } },
        el('span', { class: 'cut-name' }, c.kind === 'color' ? 'Colour card' : (a.name || 'Clip').replace(/\.[^.]+$/, '')), el('small', {}, fmt(dur(c)) + (c.trans && c.trans !== 'cut' && i ? ' · ⤳' : '') + (c.speed && c.speed !== 1 ? ` · ${c.speed}×` : '')),
        el('b', { class: 'hl' }), el('b', { class: 'hr' }));
      if (c.kind === 'video' && !c.muted) wave(b, c.asset, c.a, c.b, dur(c) * pps);
      if (c.kind === 'color') b.style.background = c.color; else thumb(c, (u) => { b.style.backgroundImage = `linear-gradient(rgba(10,8,12,.25),rgba(10,8,12,.7)),url(${u})`; });
      b.onpointerdown = (e) => clipDown(e, c, b);
      vt.appendChild(b);
    });
    if (!P.clips.length) vt.appendChild(el('span', { class: 'cut-empty' }, 'Add clips or pictures to start. They play one after another along this line.'));
    lane.appendChild(vt);
    // titles
    const tt = el('div', { class: 'cut-track titles' }, el('i', { class: 'cut-tl' }, 'Titles'));
    // things that are on screen at the same time each get a row of their own, so none hides under another
    const rowOf = new Map(), ends = [];
    for (const t of [...P.titles].sort((q, r) => q.start - r.start)) { let r = ends.findIndex((e2) => e2 <= t.start + 0.01); if (r < 0) r = ends.length; ends[r] = t.start + t.len; rowOf.set(t.id, r); }
    tt.style.height = Math.max(1, ends.length) * 28 + 2 + 'px';
    for (const t of P.titles) {
      const b = el('div', { class: 'cut-clip title' + (t.asset ? ' over' : '') + (sel && sel.type === 'title' && sel.id === t.id ? ' on' : ''), style: { left: t.start * pps + 'px', width: Math.max(8, t.len * pps - 2) + 'px', top: 2 + rowOf.get(t.id) * 28 + 'px', height: '26px', bottom: 'auto' } }, el('span', { class: 'cut-name' }, t.asset ? (t.video ? '🎞 ' : '🖼 ') + ((doc.assets[t.asset] || {}).name || 'Picture') : String(t.text).split('\n')[0] || 'Title'), el('b', { class: 'hl' }), el('b', { class: 'hr' }));
      b.onpointerdown = (e) => titleDown(e, t, b);
      tt.appendChild(b);
    }
    lane.appendChild(tt);
    // music and other sounds; ones that play together get their own rows
    const mt = el('div', { class: 'cut-track music' }, el('i', { class: 'cut-tl' }, 'Sound'));
    const endOf = (m) => Math.max((m.at || 0) + 0.3, Math.min(total(), (m.at || 0) + Math.max(0, ((doc.assets[m.asset] || {}).dur || 1e9) - (m.start || 0))));
    const rows = [];
    for (const m of [...P.tracks].sort((q, r) => (q.at || 0) - (r.at || 0))) {
      if (!doc.assets[m.asset]) continue;
      let r = rows.findIndex((e2) => e2 <= (m.at || 0) + 0.01); if (r < 0) r = rows.length; rows[r] = endOf(m);
      const len = endOf(m) - (m.at || 0);
      const b = el('div', { class: 'cut-clip music' + (sel && sel.type === 'music' && sel.id === m.id ? ' on' : ''), style: { left: (m.at || 0) * pps + 'px', width: Math.max(8, len * pps - 2) + 'px', top: 2 + r * 28 + 'px', height: '26px', bottom: 'auto' } }, el('span', { class: 'cut-name' }, '♪ ' + (doc.assets[m.asset].name || 'Music').replace(/\.[^.]+$/, '')));
      wave(b, m.asset, m.start || 0, (m.start || 0) + len, len * pps);
      b.onpointerdown = (e) => { e.stopPropagation(); sel = { type: 'music', id: m.id }; const x0 = e.clientX, a0 = m.at || 0; let moved = false; b.setPointerCapture(e.pointerId);
        b.onpointermove = (ev) => { if (!moved && Math.abs(ev.clientX - x0) < 4) return; if (!moved) { snap(); moved = true; } m.at = snapTime(clamp(a0 + (ev.clientX - x0) / pps, 0, Math.max(0, total() - 0.5))); b.style.left = m.at * pps + 'px'; };
        b.onpointerup = () => { b.onpointermove = null; if (moved) changed(); else timeline(); props(); }; };
      mt.appendChild(b);
    }
    mt.style.height = Math.max(1, rows.length) * 28 + 2 + 'px';
    lane.appendChild(mt);
    lane.appendChild(el('div', { class: 'cut-head', style: { left: time * pps + 'px' } }));
  };
  // pull a time onto the playhead, the start or a cut when it is very close
  const snapTime = (t) => { const near = 7 / pps; for (const q of [time, 0, ...starts(), total()]) if (Math.abs(q - t) < near) return q; return t; };
  const clipDown = (e, c, b) => {
    e.stopPropagation();
    const edge = e.target.classList.contains('hl') ? 'l' : e.target.classList.contains('hr') ? 'r' : null;
    const x0 = e.clientX, o = CC.clone(c), a = doc.assets[c.asset] || {};
    let moved = false;
    sel = { type: 'clip', id: c.id };
    CC.$$('.cut-clip.on', root).forEach((q) => q.classList.remove('on')); b.classList.add('on');
    b.setPointerCapture(e.pointerId);
    b.onpointermove = (ev) => {
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < 4) return;
      if (!moved) { snap(); moved = true; stop(); }
      const ds = dx / pps;
      if (edge && c.kind === 'video') {
        if (edge === 'l') c.a = clamp(o.a + ds * (c.speed || 1), 0, c.b - 0.2); else c.b = clamp(o.b + ds * (c.speed || 1), c.a + 0.2, a.dur || o.b);
        b.style.width = Math.max(8, dur(c) * pps - 2) + 'px';
        const v = pool.get(c.id); if (v) { try { v.currentTime = edge === 'l' ? c.a : Math.max(c.a, c.b - 0.05); } catch (er) { /* not ready */ } }
      } else if (edge) { c.len = clamp(o.len + (edge === 'r' ? ds : -ds), 0.3, 120); b.style.width = Math.max(8, dur(c) * pps - 2) + 'px'; }
      else b.style.transform = `translateX(${dx}px)`, b.style.zIndex = 5, b.style.opacity = 0.8;
    };
    b.onpointerup = (ev) => {
      b.onpointermove = null;
      if (moved && !edge) {   // drop in its new place
        const r = CC.$('.cut-lanes', root).getBoundingClientRect(), x = (ev.clientX - r.left) / pps, rest = P.clips.filter((q) => q !== c);
        let t = 0, j = rest.length;
        for (let k = 0; k < rest.length; k++) { const d = dur(rest[k]); if (x < t + d / 2) { j = k; break; } t += d; }
        rest.splice(j, 0, c); P.clips = rest;
      }
      if (moved) { changed(); } else { const st = starts(); const i = P.clips.indexOf(c); if (time < st[i] || time > st[i] + dur(c)) seek(st[i] + 0.01); timeline(); }
      props();
    };
  };
  const titleDown = (e, t, b) => {
    e.stopPropagation();
    const edge = e.target.classList.contains('hl') ? 'l' : e.target.classList.contains('hr') ? 'r' : null;
    const x0 = e.clientX, o = CC.clone(t);
    let moved = false;
    sel = { type: 'title', id: t.id };
    CC.$$('.cut-clip.on', root).forEach((q) => q.classList.remove('on')); b.classList.add('on');
    b.setPointerCapture(e.pointerId);
    b.onpointermove = (ev) => {
      const ds = (ev.clientX - x0) / pps;
      if (!moved && Math.abs(ev.clientX - x0) < 4) return;
      if (!moved) { snap(); moved = true; }
      if (edge === 'l') { const s = clamp(o.start + ds, 0, o.start + o.len - 0.3); t.len = o.len + (o.start - s); t.start = s; }
      else if (edge === 'r') t.len = clamp(o.len + ds, 0.3, 600);
      else { const s = Math.max(0, o.start + ds), a = snapTime(s), z = snapTime(s + t.len) - t.len; t.start = a !== s ? a : Math.max(0, z); }
      b.style.left = t.start * pps + 'px'; b.style.width = Math.max(8, t.len * pps - 2) + 'px';
      draw();
    };
    b.onpointerup = () => { b.onpointermove = null; if (moved) changed(); else { if (time < t.start || time > t.start + t.len) seek(t.start + 0.4); timeline(); } props(); };
  };

  // ---------- the settings on the right ----------
  const props = () => {
    if (!root) return;
    const h = Object.assign({}, CC.UI.h), box = CC.$('.cut-props', root), c = selClip(), t = selTitle();
    // each group folds away; the ones used most start open, and each stays how it was left
    h.section = (title, ...kids) => {
      const open = folds.has(title) ? folds.get(title) : /Trim|Length|When|Size and place|Shape|Sound|Ready-made/.test(title);
      const d = el('details', { class: 'cut-fold', open }, el('summary', {}, title), ...kids.flat().filter(Boolean));
      d.addEventListener('toggle', () => folds.set(title, d.open));
      return d;
    };
    const set = (o, k) => (v, live) => { if (!hot) snap(); hot = !!live; o[k] = v; changed(live); };
    const pct = (v) => v + '%', sec = (v) => CC.round(v, 1) + ' s';
    box.innerHTML = '';
    if (c) {
      const a = doc.assets[c.asset] || {}, i = P.clips.indexOf(c);
      box.appendChild(el('h3', {}, c.kind === 'video' ? 'Clip' : c.kind === 'image' ? 'Picture' : 'Colour card'));
      box.appendChild(el('p', { class: 'hint cut-name' }, c.kind === 'color' ? '' : `${a.name || ''}${a.w ? ` · ${a.w}×${a.h}` : ''}`));
      if (c.kind === 'video') {
        const D = a.dur || c.b;
        box.appendChild(h.section('Trim',
          h.row('Start', h.slider(CC.round(c.a, 1), 0, CC.round(D, 1), 0.1, (v, l) => set(c, 'a')(Math.min(v, c.b - 0.2), l), sec)),
          h.row('End', h.slider(CC.round(c.b, 1), 0, CC.round(D, 1), 0.1, (v, l) => set(c, 'b')(Math.max(v, c.a + 0.2), l), sec)),
          el('p', { class: 'hint' }, 'You can also drag the ends of the clip on the timeline, or split it at the playhead with ✂.')));
        box.appendChild(h.section('Speed and sound',
          h.row('Speed', h.sel([[0.25, '¼× (slow motion)'], [0.5, '½×'], [0.75, '¾×'], [1, 'Normal'], [1.5, '1½×'], [2, '2× (fast)'], [3, '3×'], [4, '4×'], [8, '8× (time-lapse)']], c.speed || 1, (v) => edit(() => { c.speed = +v; }))),
          h.check('Mute this clip', c.muted, (v) => edit(() => { c.muted = v; })),
          !c.muted ? h.row('Volume', h.slider(Math.round((c.vol ?? 1) * 100), 0, 100, 1, (v, l) => set(c, 'vol')(v / 100, l), pct)) : null));
      } else {
        box.appendChild(h.section('Length',
          h.row('Shown for', h.slider(CC.round(c.len, 1), 0.5, 20, 0.1, set(c, 'len'), sec)),
          c.kind === 'image' ? null : h.row('Colour', h.colorBtn(c.color, (v, l) => { if (v) set(c, 'color')(v, l); }))));
      }
      box.appendChild(h.section('Start and finish',
        i ? h.row('Comes in', h.sel(TRANS, c.trans || 'cut', (v) => edit(() => { c.trans = v; }))) : null,
        h.row('Fade in', h.slider(c.fadeIn || 0, 0, 3, 0.1, set(c, 'fadeIn'), sec)),
        h.row('Fade out', h.slider(c.fadeOut || 0, 0, 3, 0.1, set(c, 'fadeOut'), sec))));
      if (c.kind !== 'color') box.appendChild(h.section('Crop, size and movement',
        h.row('Fit', h.seg([['cover', 'Fill frame'], ['contain', 'Whole picture']], c.fit || 'cover', (v) => edit(() => { c.fit = v; }))),
        h.row('Zoom', h.slider(c.zoom || 100, 20, 400, 1, set(c, 'zoom'), pct)),
        h.row('Across', h.slider(c.px || 0, -100, 100, 1, set(c, 'px'))), h.row('Down', h.slider(c.py || 0, -100, 100, 1, set(c, 'py'))),
        el('p', { class: 'hint' }, 'Or drag the picture above. Scroll over it to zoom.'),
        h.row('Turn', h.slider(c.rot || 0, -180, 180, 1, set(c, 'rot'), (v) => v + '°')),
        el('div', { class: 'btnrow' }, h.btn('⟲ 90°', () => edit(() => { c.rot = ((((c.rot || 0) - 90 + 180) % 360) + 360) % 360 - 180; }), 'small'), h.btn('⟳ 90°', () => edit(() => { c.rot = ((((c.rot || 0) + 90 + 180) % 360) + 360) % 360 - 180; }), 'small'),
          h.btn('⇋ Flip', () => edit(() => { c.flip = !c.flip; }), 'small' + (c.flip ? ' on' : ''), 'Flip left to right'), h.btn('⇅ Flip', () => edit(() => { c.flipV = !c.flipV; }), 'small' + (c.flipV ? ' on' : ''), 'Flip top to bottom'),
          h.btn('Reset', () => edit(() => { Object.assign(c, { zoom: 100, px: 0, py: 0, rot: 0, flip: false, flipV: false, move: 'none', drift: false }); }), 'small')),
        h.row('Camera', h.sel(MOVES, c.move || (c.kind === 'image' && c.drift ? 'in' : 'none'), (v) => edit(() => { c.move = v; c.drift = false; }))),
        el('p', { class: 'hint' }, 'Zoom in and slide Across / Down to crop to the part you want. Camera moves slowly over the life of the clip.')));
      if (c.kind !== 'color') box.appendChild(h.section('Look',
        canLook() ? [
          el('div', { class: 'btnrow cut-looks' }, Object.keys(CLIPLOOKS).map((n) => h.btn(n, () => edit(() => { Object.assign(c, PLAIN, CLIPLOOKS[n]); }), 'small'))),
          h.row('Brightness', h.slider(c.bright ?? 100, 40, 180, 1, set(c, 'bright'), pct)), h.row('Contrast', h.slider(c.contrast ?? 100, 40, 180, 1, set(c, 'contrast'), pct)),
          h.row('Colour', h.slider(c.sat ?? 100, 0, 220, 1, set(c, 'sat'), pct)), h.row('Black & white', h.slider(c.gray || 0, 0, 100, 1, set(c, 'gray'), pct)),
          h.row('Warm tone', h.slider(c.warm || 0, 0, 100, 1, set(c, 'warm'), pct)), h.row('Blur', h.slider(c.blur || 0, 0, 20, 1, set(c, 'blur'))),
          h.row('Colour shift', h.slider(c.hue || 0, -180, 180, 1, set(c, 'hue'), (v) => v + '°')), h.row('Dark corners', h.slider(c.vig || 0, 0, 100, 1, set(c, 'vig'), pct)),
          h.btn('Reset the look', () => edit(() => { Object.assign(c, PLAIN); }), 'small'),
        ] : el('p', { class: 'hint' }, 'Colour adjustments need a newer system than this one.')));
    } else if (t && t.asset) {
      box.appendChild(el('h3', {}, t.video ? 'Video on top' : 'Picture on top'));
      box.appendChild(el('p', { class: 'hint cut-name' }, (doc.assets[t.asset] || {}).name || ''));
      box.appendChild(h.section('When',
        h.row('Starts at', h.slider(CC.round(t.start, 1), 0, Math.max(1, CC.round(total(), 1)), 0.1, set(t, 'start'), sec)),
        h.row('Stays for', h.slider(CC.round(t.len, 1), 0.5, Math.max(30, CC.round(total(), 1)), 0.1, set(t, 'len'), sec)),
        h.btn('Show for the whole video', () => edit(() => { t.start = 0; t.len = Math.max(0.5, total()); }), 'small'),
        h.row('Arrives', h.sel(ANIMS.filter((a) => a[0] !== 'type'), t.anim || 'fade', (v) => edit(() => { t.anim = v; })))));
      if (t.video) box.appendChild(h.section('Sound', h.check('Mute', t.muted, (v) => edit(() => { t.muted = v; })), h.row('Volume', h.slider(Math.round((t.vol ?? 1) * 100), 0, 100, 1, (v, l) => set(t, 'vol')(v / 100, l), pct))));
      box.appendChild(h.section('Size and place',
        h.row('Size', h.slider(t.size, 3, 100, 1, set(t, 'size'), pct)),
        h.row('Across', h.slider(Math.round(t.x * 100), 0, 100, 1, (v, l) => set(t, 'x')(v / 100, l), pct)),
        h.row('Down', h.slider(Math.round(t.y * 100), 0, 100, 1, (v, l) => set(t, 'y')(v / 100, l), pct)),
        el('div', { class: 'btnrow' }, [['↖', 0.15, 0.15], ['↗', 0.85, 0.15], ['●', 0.5, 0.5], ['↙', 0.15, 0.85], ['↘', 0.85, 0.85]].map(([lab, px, py]) => h.btn(lab, () => edit(() => { t.x = px; t.y = py; }), 'small'))),
        h.row('See-through', h.slider(Math.round((1 - (t.op ?? 1)) * 100), 0, 95, 1, (v, l) => set(t, 'op')(1 - v / 100, l), pct)),
        h.row('Round corners', h.slider(t.round || 0, 0, 100, 1, set(t, 'round'), pct)),
        h.row('Turn', h.slider(t.rot || 0, -180, 180, 1, set(t, 'rot'), (v) => v + '°')),
        h.check('Soft shadow', t.edge, (v) => edit(() => { t.edge = v; }))));
    } else if (t) {
      box.appendChild(el('h3', {}, 'Title'));
      const ta = el('textarea', { class: 'cut-text', rows: 3, spellcheck: 'true', oninput: (e) => { set(t, 'text')(e.target.value, true); }, onchange: () => { hot = false; changed(); } });
      ta.value = t.text;
      box.appendChild(ta);
      box.appendChild(h.section('When',
        h.row('Starts at', h.slider(CC.round(t.start, 1), 0, Math.max(1, CC.round(total(), 1)), 0.1, set(t, 'start'), sec)),
        h.row('Stays for', h.slider(CC.round(t.len, 1), 0.5, 30, 0.1, set(t, 'len'), sec)),
        h.row('Arrives', h.sel(ANIMS, t.anim || 'fade', (v) => edit(() => { t.anim = v; })))));
      box.appendChild(h.section('Ready-made styles', el('div', { class: 'btnrow cut-looks' }, Object.keys(TSTYLES).map((n) => h.btn(n, () => edit(() => { Object.assign(t, TSTYLES[n]); }), 'small')))));
      box.appendChild(h.section('Look',
        h.row('Font', h.sel(FONTS.map((f) => [f, f]), t.font, (v) => edit(() => { t.font = v; }))),
        h.row('Size', h.slider(t.size, 2, 24, 0.5, set(t, 'size'))),
        h.row('Weight', h.seg([[400, 'Light'], [700, 'Bold'], [900, 'Heavy']], t.weight >= 850 ? 900 : t.weight >= 600 ? 700 : 400, (v) => edit(() => { t.weight = v; }))),
        h.row('Colour', h.colorBtn(t.color, (v, l) => { if (v) set(t, 'color')(v, l); })),
        h.row('Line up', h.seg([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], t.align || 'center', (v) => edit(() => { t.align = v; }))),
        h.row('Letter gap', h.slider(t.spacing || 0, -5, 40, 1, set(t, 'spacing'))),
        h.check('Slanted', t.italic, (v) => edit(() => { t.italic = v; })),
        h.check('Outline round the letters', t.stroke, (v) => edit(() => { t.stroke = v; })),
        t.stroke ? h.row('Outline', h.colorBtn(t.strokeColor || '#000000', (v, l) => { if (v) set(t, 'strokeColor')(v, l); })) : null,
        h.row('Behind it', h.seg([['none', 'Shadow'], ['bar', 'Band'], ['box', 'Box']], t.bg || 'none', (v) => edit(() => { t.bg = v; }))),
        h.row('Across', h.slider(Math.round(t.x * 100), 5, 95, 1, (v, l) => set(t, 'x')(v / 100, l), pct)),
        h.row('Down', h.slider(Math.round(t.y * 100), 5, 95, 1, (v, l) => set(t, 'y')(v / 100, l), pct))));
    } else if (sel && sel.type === 'music' && P.tracks.some((q) => q.id === sel.id)) {
      const m = P.tracks.find((q) => q.id === sel.id), a = doc.assets[m.asset] || {};
      box.appendChild(el('h3', {}, 'Music'));
      box.appendChild(el('p', { class: 'hint cut-name' }, `${a.name || ''}${a.dur ? ' · ' + fmt(a.dur) : ''}`));
      box.appendChild(h.section('Sound',
        h.row('Volume', h.slider(Math.round((m.vol ?? 0.6) * 100), 0, 100, 1, (v, l) => set(m, 'vol')(v / 100, l), pct)),
        h.row('Skip intro', h.slider(CC.round(m.start || 0, 1), 0, Math.max(1, CC.round((a.dur || 60) - 1, 1)), 0.5, set(m, 'start'), sec)),
        h.row('Fade in', h.slider(m.fadeIn || 0, 0, 6, 0.5, set(m, 'fadeIn'), sec)),
        h.row('Fade out', h.slider(m.fadeOut || 0, 0, 6, 0.5, set(m, 'fadeOut'), sec)),
        el('p', { class: 'hint' }, 'Drag the bar on the timeline to choose where it starts. It stops when the video ends. Only use music you have the right to use.')));
    } else {
      box.appendChild(el('h3', {}, 'Video'));
      box.appendChild(h.section('Shape',
        h.row('Size', h.sel(SIZES, `${P.w}x${P.h}`, (v) => edit(() => { const [w, hh] = v.split('x').map(Number); P.w = w; P.h = hh; }))),
        h.row('Background', h.colorBtn(P.bg, (v, l) => { if (v) set(P, 'bg')(v, l); })),
        h.check('Overlap clips during transitions', !!P.overlap, (v) => edit(() => { P.overlap = v; time = Math.min(time, total()); }))));
      if (P.clips.length) box.appendChild(h.section('All at once',
        h.row('Between clips', h.sel([['', 'Choose…']].concat(TRANS), '', (v) => { if (v) edit(() => { P.clips.forEach((c, i) => { if (i) c.trans = v; }); }); })),
        h.row('Pictures for', h.sel([['', 'Choose…'], [2, '2 s each'], [3, '3 s each'], [4, '4 s each'], [5, '5 s each'], [8, '8 s each']], '', (v) => { if (v) edit(() => { P.clips.forEach((c) => { if (c.kind === 'image') c.len = +v; }); }); })),
        el('div', { class: 'btnrow' }, h.btn('Fade in at the start, out at the end', () => edit(() => { P.clips[0].fadeIn = 1; P.clips[P.clips.length - 1].fadeOut = 1; }), 'small'),
          h.btn('Same look on every clip', () => { const c0 = P.clips.find((c) => c.kind !== 'color' && Object.keys(PLAIN).some((k) => (c[k] ?? PLAIN[k]) !== PLAIN[k])); if (!c0) return CC.toast('Give one clip a look first; this copies it to the others.'); edit(() => { P.clips.forEach((c) => { if (c.kind !== 'color') Object.keys(PLAIN).forEach((k) => { c[k] = c0[k] ?? PLAIN[k]; }); }); }); }, 'small'))));
      box.appendChild(el('div', { class: 'cut-help' }, el('p', { class: 'hint' }, 'Click a clip, a title or the music on the timeline to change it.'),
        el('p', { class: 'hint' }, 'Drag words and pictures on the preview to move them, and the corner square to resize. Space plays and pauses. S splits the clip at the playhead; I and O trim it to start or end there. F freezes the frame. Delete removes what is selected. ← and → move one frame.')));
    }
    if (sel) box.appendChild(el('div', { class: 'btnrow cut-acts' },
      selClip() ? h.btn('◀ Earlier', () => move(-1), 'small') : null, selClip() ? h.btn('Later ▶', () => move(1), 'small') : null,
      sel.type !== 'music' ? h.btn('Duplicate', dupSel, 'small') : null, h.btn('Delete', removeSel, 'small')));
  };

  // ---------- making the video file ----------
  const record = async () => {
    if (!P.clips.length) { CC.toast('Add a clip first.'); return null; }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('This computer can\'t record video from the app. Update the system and try again.');
    stop();
    const W = P.w, H = P.h, T = total();
    const rc = el('canvas', { width: W, height: H, class: 'rec-canvas' }), rx = rc.getContext('2d');
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = types.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const stream = rc.captureStream(30);
    const pl = new Map(); pl.gains = new Map();
    let ac = null, dest = null;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); dest = ac.createMediaStreamDestination(); dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); if (ac.state === 'suspended') await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 800))]); } catch (e) { ac = null; }
    pl.hook = (m) => { if (!ac) return; try { const g = ac.createGain(); ac.createMediaElementSource(m).connect(g); g.connect(dest); pl.gains.set(m, g); } catch (e) { /* this clip records without sound */ } };
    const st = { pl, music: new Map() };
    await loadMusic(st);
    for (const [, a] of st.music) pl.hook(a);
    // have every clip loaded and resting on its first frame before the recording starts
    await Promise.all(P.clips.filter((c) => c.kind === 'video').concat(P.titles.filter((q) => q.video)).map((c) => CC.Media.ready(doc, c.asset)));
    for (const c of P.clips) if (c.kind === 'video') player(pl, c); else if (c.kind === 'image') image(c.asset);
    for (const q of P.titles) if (q.video) player(pl, { id: q.id, asset: q.asset, a: 0 }); else if (q.asset) image(q.asset);
    // wait until the opening picture is really there (at most a few seconds)
    for (let i = 0; i < 80; i++) { await new Promise((r) => setTimeout(r, 50)); if (i > 5 && frame(rx, W, H, 0, st, false) && ![...pl.values()].some((v) => v.seeking)) break; }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: Math.round(W * H * 5.5) } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    let cancelled = false, done;
    const ended = new Promise((r) => (done = r));
    const status = el('div', { class: 'rec-status' }, 'Starting…'), bar = el('div', { class: 'cut-prog' }, el('i'));
    const box = el('div', { class: 'modal-back rec' }, el('div', { class: 'modal' }, el('h2', {}, 'Making your video'),
      el('p', { class: 'hint' }, 'It records in real time: a one-minute video takes one minute. Keep this window open and in front.'), rc, bar, status,
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn', onclick: () => { cancelled = true; done(); } }, 'Cancel'))));
    document.body.appendChild(box);
    let id = 0, t = 0, was = 0, began = 0;
    const first = P.clips[0];
    const step = (now) => {
      if (!began) began = now;
      if (rec.state === 'inactive') {   // the file starts when the opening clip is really moving
        frame(rx, W, H, 0, st, true);
        const v = first.kind === 'video' ? pl.get(first.id) : null;
        if (!v || (!v.paused && !v.seeking && v.currentTime > first.a + 0.02) || now - began > 2500) { rec.start(500); was = now; }
        id = requestAnimationFrame(step); return;
      }
      t += Math.max(0, (now - was) / 1000); was = now;
      if (t >= T) { frame(rx, W, H, Math.max(0, T - 0.001), st, true); return done(); }
      frame(rx, W, H, t, st, true);
      status.textContent = `${fmt(t)} of ${fmt(T)}`; bar.firstChild.style.width = (t / T) * 100 + '%';
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    await ended;
    cancelAnimationFrame(id);
    for (const [, v] of pl) v.pause();
    for (const [, a] of st.music) a.pause();
    await new Promise((r) => setTimeout(r, cancelled ? 0 : 150));
    if (rec.state !== 'inactive') { const stopped = new Promise((r) => (rec.onstop = r)); rec.stop(); await stopped; }
    for (const [, v] of pl) { v.removeAttribute('src'); v.load(); }
    if (ac) ac.close().catch(() => {});
    box.remove();
    if (cancelled) return null;
    const type = (mime || 'video/webm').split(';')[0];
    return { blob: new Blob(chunks, { type }), ext: /mp4/.test(type) ? 'mp4' : 'webm', type };
  };
  C.record = record;
  const exportFile = async () => {
    try { const r = await record(); if (!r) return; const s = await CC.saveOut(CC.safeName(doc.title) + ' video.' + r.ext, r.blob, r.type); if (s) CC.toast('Video saved ✓'); }
    catch (e) { console.error(e); CC.toast('Could not make the video: ' + (e.message || e), 6000); }
  };
  const toPage = async () => {
    try {
      const r = await record(); if (!r) return;
      const f = new File([r.blob], CC.safeName(doc.title) + ' video.' + r.ext, { type: r.type });
      close();
      const n = await CC.Media.addFile(f);
      if (n) { CC.E.select(n.id); CC.toast('Your video is on the page. Export → Video document makes a file where it plays.', 6000); }
    } catch (e) { console.error(e); CC.toast('Could not make the video: ' + (e.message || e), 6000); }
  };

  // ---------- window ----------
  const onKey = (e) => {
    if (!root || document.querySelector('.modal-back,.pop')) return;   // a question or a colour/font pop-up on top has the keys
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    e.stopPropagation();
    if (typing && e.key !== 'Escape') return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
    else if (e.key === 'Escape') { if (typing) e.target.blur(); else close(); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (e.key.toLowerCase() === 's' && !mod) split();
    else if (e.key.toLowerCase() === 'i' && !mod) trimHere(false);
    else if (e.key.toLowerCase() === 'o' && !mod) trimHere(true);
    else if (e.key.toLowerCase() === 'f' && !mod) freeze();
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); seek(time - (e.shiftKey ? 1 : 1 / 30)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stop(); seek(time + (e.shiftKey ? 1 : 1 / 30)); }
    else if (e.key === 'Home') seek(0);
    else if (e.key === 'End') seek(total());
  };
  const close = () => {
    if (!root) return;
    stop();
    for (const [, v] of pool) { v.pause(); v.removeAttribute('src'); v.load(); }
    pool.clear(); for (const [, a] of view.music) a.pause(); view.music.clear();
    clearTimeout(wheeling); wheeling = 0; if (watch) watch.disconnect(); watch = null; peaks.clear(); boxes = new Map(); guides = [];
    window.removeEventListener('keydown', onKey, true);
    root.remove(); root = null; cv = null;
    if (dirty) { doc.cut = P; CC.E.commit(); dirty = false; }
    document.documentElement.classList.remove('cutting');
  };
  let watch = null;
  C.close = close;
  C.isOpen = () => !!root;

  // from: a video already on the page to start with (optional)
  C.open = async (from) => {
    if (root) return;
    CC.Media.stopPreviews();
    doc = CC.E.doc;
    P = doc.cut ? upgrade(CC.clone(doc.cut)) : blank();
    P.clips = (P.clips || []).filter((c) => c.kind === 'color' || doc.assets[c.asset]); P.titles = (P.titles || []).filter((t) => !t.asset || doc.assets[t.asset]);
    P.tracks = P.tracks.filter((m) => doc.assets[m.asset]);
    undo = []; redo = []; sel = null; time = 0; dirty = false;
    if (from && from.asset && doc.assets[from.asset] && doc.assets[from.asset].kind === 'video' && !P.clips.some((c) => c.asset === from.asset)) {
      const a = doc.assets[from.asset];
      const c = { id: CC.uid('c'), kind: 'video', asset: from.asset, a: from.trimStart || 0, b: from.trimEnd || a.dur || 5, speed: from.rate || 1, vol: from.volume ?? 1, muted: !!from.muted, fadeIn: 0, fadeOut: 0, fit: 'cover', trans: 'cut' };
      if (!P.clips.length && a.w && a.h) fitProject(a.w, a.h);
      P.clips.push(c); sel = { type: 'clip', id: c.id }; dirty = true;
    }
    const h = CC.UI.h;
    cv = el('canvas', { class: 'cut-canvas' }); ctx = cv.getContext('2d');
    cv.addEventListener('pointerdown', pictureDown); cv.addEventListener('wheel', pictureWheel, { passive: false });
    root = el('div', { class: 'cut' },
      el('header', { class: 'cut-top' },
        el('span', { class: 'seal no-t', 'aria-hidden': 'true' }, 'V'), el('h2', {}, 'Video editor'),
        h.btn('+ Add clips, pictures or music', async () => { const f = await CC.pickFiles(CC.Media.ACCEPT + ',image/*', true); if (f.length) addFiles(f); }, 'accent small'),
        h.btn('+ Title', addTitle, 'small', 'Add words over the video'),
        el('details', { class: 'cut-more' }, el('summary', { class: 'btn small' }, '+ More ▾'),
          el('div', { class: 'cut-menu', onclick: (e) => e.currentTarget.parentNode.removeAttribute('open') },
            h.btn('+ Captions', addCaptions, 'small', 'Paste lines of words; each becomes a caption'), h.btn('+ Picture or video on top', addOver, 'small', 'A logo, a sticker or a small video over the main one'), h.btn('+ Colour card', addCard, 'small', 'A plain coloured screen, good behind a title'))),
        el('span', { class: 'spacer' }),
        h.btn('Undo', doUndo, 'small'), h.btn('Redo', doRedo, 'small'),
        h.btn('Put on the page', toPage, 'small', 'Make the video and place it on the current page'),
        h.btn('Save video…', exportFile, 'accent small', 'Make a video file (MP4 or WebM)'),
        h.btn('Close', () => CC.Win.home(), 'small')),
      el('div', { class: 'cut-mid' },
        el('div', { class: 'cut-stage' }, cv,
          el('div', { class: 'cut-transport' },
            h.btn('⏮', () => { stop(); seek(0); }, 'small', 'Go to the start'), el('button', { class: 'btn accent cut-play', title: 'Play or pause (Space)', onclick: () => (playing ? stop() : play()) }, '▶'),
            h.btn('⏭', () => { stop(); seek(total()); }, 'small', 'Go to the end'), el('span', { class: 'cut-time no-t' }, '0:00.0 / 0:00.0'),
            el('span', { class: 'spacer' }),
            h.btn('⇤ Start here', () => trimHere(false), 'small', 'Trim the clip so it starts at the playhead (I)'), h.btn('End here ⇥', () => trimHere(true), 'small', 'Trim the clip so it ends at the playhead (O)'),
            h.btn('✂ Split', split, 'small', 'Cut the clip in two at the playhead (S)'), h.btn('❄ Freeze', freeze, 'small', 'Hold the picture at the playhead for two seconds (F)'), h.btn('📷 Still', still, 'small', 'Copy or save the frame you see as a picture'),
            el('label', { class: 'cut-zoom' }, 'Zoom', el('input', { type: 'range', min: 6, max: 240, value: pps, oninput: (e) => { pps = +e.target.value; timeline(); } })))),
        el('aside', { class: 'cut-props' })),
      el('div', { class: 'cut-scroll', onpointerdown: (e) => { if (e.target.classList.contains('cut-track') || e.target.classList.contains('cut-lanes')) { sel = null; timeline(); props(); } } }, el('div', { class: 'cut-lanes' })));
    document.body.appendChild(root);
    document.documentElement.classList.add('cutting');
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('dragover', (e) => e.preventDefault());
    root.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });
    await Promise.all(P.clips.filter((c) => c.kind === 'video').map((c) => CC.Media.ready(doc, c.asset)));
    await loadMusic();
    if (!root) return;
    if (window.ResizeObserver) { watch = new ResizeObserver(() => { if (cv && !playing) draw(); }); watch.observe(cv); }
    const T = total();
    if (T > 0) pps = clamp((CC.$('.cut-scroll', root).clientWidth - 60) / T, 6, 240);
    timeline(); props(); draw();
    setTimeout(draw, 400);
  };

  // for scripts and self-tests
  C._ = { pool, canLook, lookSum, get P() { return P; }, set P(v) { P = upgrade(v); }, advance, starts, overAt, get boxes() { return boxes; }, get sel() { return sel; }, get playing() { return playing; }, frame, total, at, addFiles, split, play, stop, seek, trimHere, freeze, still, addCaptions, addTitle, select: (v) => { sel = v; props(); timeline(); }, TRANS, MOVES, CLIPLOOKS, TSTYLES, get time() { return time; }, timeline, props, draw, doUndo };
  return C;
})();
