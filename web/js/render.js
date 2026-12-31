'use strict';
// Drawing: one painter for the screen, image export and thumbnails, plus an SVG writer
// that mirrors it for vector export.

CC.R = (() => {
  const imgs = new Map(); // asset id -> { img, ready }
  const fcache = new Map(); // filtered-picture cache
  const mctx = document.createElement('canvas').getContext('2d');
  const R = { onReady: () => {}, live: new Map(), badges: false, pool: '', kinds: {} };

  // Paint layers keep the picture of each finished stroke in memory, by asset id. Undo and redo then switch
  // between pictures that are already unpacked. Without this, Undo had to unpack the saved PNG again, and a
  // brush click in that moment either lost the stroke or started from an empty sheet and wiped the layer.
  R.bits = new Map();   // asset id -> canvas (never drawn on again once it is in here)
  R.keepBits = (id, canvas) => {
    R.bits.delete(id); R.bits.set(id, canvas);
    let bytes = 0; for (const c of R.bits.values()) bytes += c.width * c.height * 4;
    for (const [k, c] of R.bits) { if (bytes <= 260e6 || R.bits.size <= 3) break; R.bits.delete(k); bytes -= c.width * c.height * 4; }
  };
  // the picture of a paint layer, ready to draw from right now (null while a saved one is still being unpacked)
  R.paintNow = (doc, n) => {
    const b = R.bits.get(n.asset); if (b) return b;
    const img = R.image(doc, n.asset), e = imgs.get(n.asset);
    return img && e && e.warm ? img : null;
  };

  // ---------- pictures ----------
  // Let go of decoded pictures that belong to no design still in memory (a closed tab, or one waiting in storage).
  R.prune = (docs) => { for (const id of [...imgs.keys()]) if (!docs.some((d) => d.assets && d.assets[id])) imgs.delete(id); fcache.clear(); };
  R.held = () => imgs.size;
  // `quiet`: start loading without asking for a redraw when it arrives (used to get the next page ready ahead of time)
  R.image = (doc, id, quiet) => {
    if (!id) return null;
    let e = imgs.get(id);
    const a = doc.assets[id];
    if (!a) return null;
    if (!e || e.src !== a.src) {
      const img = new Image();
      e = { img, ready: false, src: a.src, asked: false, warm: false };
      img.onload = () => {
        e.ready = true;
        if (e.asked) R.onReady();
        // unpacked off to the side, so the first time it is drawn does not hold the window up
        const done = () => { e.warm = true; if (e.asked) R.onReady(); };   // drawn once more now that it is unpacked
        if (img.decode) img.decode().then(done, done); else done();
      };
      img.onerror = () => { e.warm = true; e.failed = true; };   // (remembered: its error event will not come again)
      img.src = a.src;
      imgs.set(id, e);
    }
    if (!e.ready && !quiet) e.asked = true;
    return e.ready ? e.img : null;
  };
  // Are all of a page's pictures loaded and unpacked? Starts loading the ones that are not, quietly.
  R.pageReady = (doc, p) => {
    let ok = true;
    const want = (id) => { const a = doc.assets[id]; if (!a || !a.src || CC.Media.isMedia(a)) return; R.image(doc, id, true); const e = imgs.get(id); if (e && !e.warm) ok = false; };
    for (const n of p.items) if (n.asset && !n.hidden) want(n.asset);
    if (p.bgImage && p.bgImage.asset) want(p.bgImage.asset);
    return ok;
  };
  R.preload = (doc) => Promise.all(Object.keys(doc.assets).filter((id) => !CC.Media.isMedia(doc.assets[id])).map((id) => new Promise((res) => {
    R.image(doc, id);
    const e = imgs.get(id);
    if (!e || e.ready || e.failed) return res();   // a picture that could not be read must not hold an export up for ever
    e.img.addEventListener('load', res, { once: true });
    e.img.addEventListener('error', res, { once: true });
  })));

  const isPlain = (f) => !f || Object.values(f).every((v) => !v);
  R.filtered = (doc, n) => {
    const img = (n.paint && R.bits.get(n.asset)) || R.image(doc, n.asset);
    if (!img || isPlain(n.filter)) return img;
    const key = n.asset + '|' + JSON.stringify(n.filter);
    let c = fcache.get(key);
    if (!c) {
      c = applyFilter(img, n.filter);
      fcache.set(key, c);
      if (fcache.size > 30) fcache.delete(fcache.keys().next().value);
    }
    return c;
  };

  function boxBlur(src, w, h, r) {
    if (r < 1) return;
    const tmp = new Float32Array(src.length);
    const pass = (from, to, horiz) => {
      const len = horiz ? w : h, lines = horiz ? h : w, div = r * 2 + 1;
      for (let l = 0; l < lines; l++) {
        const idx = (i) => (horiz ? (l * w + i) * 4 : (i * w + l) * 4);
        let sr = 0, sg = 0, sb = 0, sa = 0;
        for (let i = -r; i <= r; i++) {
          const j = idx(CC.clamp(i, 0, len - 1));
          sr += from[j]; sg += from[j + 1]; sb += from[j + 2]; sa += from[j + 3];
        }
        for (let i = 0; i < len; i++) {
          const o = idx(i);
          to[o] = sr / div; to[o + 1] = sg / div; to[o + 2] = sb / div; to[o + 3] = sa / div;
          const a = idx(CC.clamp(i - r, 0, len - 1)), b = idx(CC.clamp(i + r + 1, 0, len - 1));
          sr += from[b] - from[a]; sg += from[b + 1] - from[a + 1]; sb += from[b + 2] - from[a + 2]; sa += from[b + 3] - from[a + 3];
        }
      }
    };
    for (let k = 0; k < 3; k++) { pass(src, tmp, true); pass(tmp, src, false); }
  }

  R.applyFilter = (img, f) => applyFilter(img, f);
  function applyFilter(img, f) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.min(1, 1800 / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * s)), h = Math.max(1, Math.round(ih * s));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h), d = id.data;
    const br = (f.bright || 0) * 1.1;
    const c = (f.contrast || 0) * 2.55, cf = (259 * (c + 255)) / (255 * (259 - c));
    const sat = 1 + (f.sat || 0) / 100, warm = (f.warm || 0) * 0.5;
    const gray = (f.gray || 0) / 100, sep = (f.sepia || 0) / 100, fade = (f.fade || 0) / 100, vig = (f.vignette || 0) / 100;
    const tint = f.tint ? CC.parseColor(f.tint) : null, tintAmt = (f.tintAmt || 30) / 100;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        r += br; g += br; b += br;
        r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128;
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
        r += warm; b -= warm;
        if (gray) { r += (l - r) * gray; g += (l - g) * gray; b += (l - b) * gray; }
        if (sep) {
          const sr = r * 0.393 + g * 0.769 + b * 0.189, sg = r * 0.349 + g * 0.686 + b * 0.168, sb = r * 0.272 + g * 0.534 + b * 0.131;
          r += (sr - r) * sep; g += (sg - g) * sep; b += (sb - b) * sep;
        }
        if (tint) { r += (tint.r - r) * tintAmt; g += (tint.g - g) * tintAmt; b += (tint.b - b) * tintAmt; }
        if (fade) { r = 38 * fade + r * (1 - 0.22 * fade); g = 38 * fade + g * (1 - 0.22 * fade); b = 44 * fade + b * (1 - 0.22 * fade); }
        if (vig) {
          const dx = x / w - 0.5, dy = y / h - 0.5, m = 1 - vig * 1.4 * (dx * dx + dy * dy);
          r *= m; g *= m; b *= m;
        }
        if (f.invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    }
    if (f.blur) boxBlur(d, w, h, Math.round(f.blur * s));
    ctx.putImageData(id, 0, 0);
    return cv;
  }

  // ---------- paint helpers ----------
  R.fontFamily = (f) => `"${f}", ${CC.FONT_FALLBACK[f] || 'sans-serif'}`;
  R.fontStr = (n, size) => `${n.italic ? 'italic ' : ''}${n.weight || 400} ${size}px ${R.fontFamily(n.font)}`;

  R.paint = (ctx, f, w, h) => {
    if (!f || typeof f === 'string') return f || 'transparent';
    if (f.kind === 'stripes') {
      const sz = Math.max(4, f.size || 14), c = document.createElement('canvas'); c.width = c.height = Math.ceil(sz * 2);
      const x = c.getContext('2d'); x.fillStyle = f.c1 || '#ffb627'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = f.c2 || '#ff6a3d';
      x.beginPath(); x.moveTo(0, 0); x.lineTo(sz, 0); x.lineTo(0, sz); x.closePath(); x.moveTo(c.width, 0); x.lineTo(c.width, sz); x.lineTo(sz, c.height); x.lineTo(0, c.height); x.closePath(); x.fill();
      return ctx.createPattern(c, 'repeat');
    }
    const stops = f.stops || [[0, '#000'], [1, '#fff']];
    let g;
    if (f.kind === 'radial') g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    else {
      const a = ((f.angle || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const half = (Math.abs(w * c) + Math.abs(h * s)) / 2;
      g = ctx.createLinearGradient(w / 2 - c * half, h / 2 - s * half, w / 2 + c * half, h / 2 + s * half);
    }
    for (const [o, col] of stops) g.addColorStop(CC.clamp(o, 0, 1), col);
    return g;
  };
  R.gradLine = (f, w, h) => {
    const a = ((f.angle || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const half = (Math.abs(w * c) + Math.abs(h * s)) / 2;
    return [w / 2 - c * half, h / 2 - s * half, w / 2 + c * half, h / 2 + s * half];
  };

  // ---------- text layout ----------
  // laying out text is the slow part of drawing, so remember each box's layout until it changes
  const lcache = new WeakMap();
  R.layoutGen = 0;
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { R.layoutGen++; R.onReady(); });
  R.layout = (n) => {
    const key = `${R.layoutGen}|${n.text}|${n.font}|${n.size}|${n.weight}|${n.italic}|${n.w}|${n.wrap}|${n.ls}|${n.lh}|${n.list}|${n.upper}|${n.align}|${n.bg ? n.bgPad : 0}|${n.cols}|${n.colGap}|${n.indent}|${n.ps}`;
    const c = lcache.get(n);
    if (c && c.key === key) return c.L;
    const L = layoutNow(n);
    lcache.set(n, { key, L });
    return L;
  };
  const layoutNow = (n) => {
    const ctx = mctx;
    ctx.font = R.fontStr(n, n.size);
    const lsPx = ((n.ls || 0) / 100) * n.size;
    const disp = (s) => (n.upper ? s.toUpperCase() : s);
    const adv = (s) => (s ? ctx.measureText(disp(s)).width + lsPx * s.length : 0);
    const pad = n.bg ? n.bgPad || 0 : 0;
    const cols = n.wrap ? Math.max(1, Math.min(6, n.cols || 1)) : 1, gap = n.colGap ?? 24;
    const colW = n.wrap ? Math.max(8, (n.w - pad * 2 - gap * (cols - 1)) / cols) : Infinity;
    const maxW = colW;
    const lines = [];
    let idx = 0;
    const indent = n.indent || 0;
    n.text.split('\n').forEach((p, pi) => {
      const prefix = n.list === 'bullet' ? '•  ' : n.list === 'number' ? `${pi + 1}.  ` : '';
      const ind0 = prefix ? adv(prefix) : 0;
      let first = true;
      let avail = maxW - ind0 - (prefix ? 0 : indent);
      const push = (s, start) => { lines.push({ s, start, prefix: first ? prefix : '', ind: ind0 + (first && !prefix ? indent : 0), para: pi }); first = false; avail = maxW - ind0; };
      if (!p.length) push('', idx);
      else {
        const toks = p.match(/\S+\s*|\s+/g) || [];
        let cur = '', curStart = idx, pos = idx;
        for (const t of toks) {
          if (cur && adv((cur + t).trimEnd()) - lsPx > avail) { push(cur, curStart); cur = ''; curStart = pos; }
          if (!cur && adv(t.trimEnd()) - lsPx > avail) {
            let chunk = '', cs = pos;
            for (const ch of t) {
              if (chunk && adv(chunk + ch) - lsPx > avail) { push(chunk, cs); cs += chunk.length; chunk = ''; }
              chunk += ch;
            }
            cur = chunk; curStart = cs;
          } else cur += t;
          pos += t.length;
        }
        push(cur, curStart);
      }
      idx += p.length + 1;
    });
    const m = ctx.measureText('Hgjy');
    const asc = m.fontBoundingBoxAscent || n.size * 0.8, desc = m.fontBoundingBoxDescent || n.size * 0.22;
    const lh = n.size * n.lh;
    let maxLine = 0;
    for (const L of lines) {
      const t = L.s.trimEnd();
      L.w = L.ind + (t ? adv(t) - lsPx : 0);
      if (L.w > maxLine) maxLine = L.w;
    }
    const width = n.wrap ? n.w : maxLine + pad * 2 + 2;
    const inner = n.wrap ? colW : width - pad * 2;
    const ps = n.ps || 0;
    const per = cols > 1 ? Math.ceil(lines.length / cols) : lines.length || 1;
    let colH = 0, maxH = 0, prevPara = -1, col = 0;
    lines.forEach((L, i) => {
      const c = cols > 1 ? Math.floor(i / per) : 0;
      if (c !== col) { col = c; colH = 0; prevPara = L.para; }
      if (prevPara !== -1 && L.para !== prevPara && colH > 0) colH += ps;
      prevPara = L.para;
      L.x = pad + (c ? c * (colW + gap) : 0) + (n.align === 'center' ? (inner - L.w) / 2 : n.align === 'right' ? inner - L.w : 0);
      L.y = pad + colH + (lh - (asc + desc)) / 2 + asc;
      colH += lh; maxH = Math.max(maxH, colH);
    });
    return { lines, lh, asc, desc, lsPx, adv, disp, height: maxH + pad * 2, width, pad };
  };
  R.fitText = (n) => {
    const L = R.layout(n);
    n.h = Math.max(1, L.height);
    if (!n.wrap) n.w = Math.max(4, L.width);
    return L;
  };
  // x offset (element space) of character `i` of the original text in a laid-out line
  R.caretX = (n, L, line, i) => {
    mctx.font = R.fontStr(n, n.size);
    return line.x + line.ind + L.adv(line.s.slice(0, i - line.start));
  };

  function drawStr(ctx, s, x, y, lsPx, stroke) {
    if (!s) return;
    if (!lsPx) { stroke ? ctx.strokeText(s, x, y) : ctx.fillText(s, x, y); return; }
    for (const ch of s) {
      stroke ? ctx.strokeText(ch, x, y) : ctx.fillText(ch, x, y);
      x += ctx.measureText(ch).width + lsPx;
    }
  }

  function roundRectPath(ctx, w, h, r) {
    ctx.beginPath();
    const p = CC.cmdsToPath2D(CC.roundRectCmds(w, h, r));
    return p;
  }

  function paintText(ctx, n, L) {
    if (n.bg) { ctx.fillStyle = n.bg; ctx.fill(roundRectPath(ctx, n.w, n.h, n.bgRadius || 0)); ctx.shadowColor = 'transparent'; }
    ctx.font = R.fontStr(n, n.size);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    if (n.art && n.art.curve && R.artCurve && R.artCurve(ctx, n, L)) return;
    const drawLines = (fill, stroke, sw, dx = 0, dy = 0) => {
      ctx.lineJoin = 'round';
      for (const ln of L.lines) {
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw; drawStr(ctx, ln.prefix, ln.x + dx, ln.y + dy, L.lsPx, true); drawStr(ctx, L.disp(ln.s.trimEnd()), ln.x + ln.ind + dx, ln.y + dy, L.lsPx, true); }
        if (fill) { ctx.fillStyle = fill; drawStr(ctx, ln.prefix, ln.x + dx, ln.y + dy, L.lsPx, false); drawStr(ctx, L.disp(ln.s.trimEnd()), ln.x + ln.ind + dx, ln.y + dy, L.lsPx, false); }
      }
    };
    if (n.art && R.artBefore) R.artBefore(ctx, n, L, drawLines);
    const passes = n.stroke && n.strokeW ? ['stroke', 'fill'] : ['fill'];
    for (const pass of passes) {
      if (pass === 'stroke') { ctx.strokeStyle = R.paint(ctx, n.stroke, n.w, n.h); ctx.lineWidth = n.strokeW * 2; ctx.lineJoin = 'round'; }
      else ctx.fillStyle = R.paint(ctx, n.color, n.w, n.h);
      for (const ln of L.lines) {
        drawStr(ctx, ln.prefix, ln.x, ln.y, L.lsPx, pass === 'stroke');
        drawStr(ctx, L.disp(ln.s.trimEnd()), ln.x + ln.ind, ln.y, L.lsPx, pass === 'stroke');
      }
      if (pass === 'stroke') ctx.shadowColor = 'transparent';
    }
    if (n.art && R.artAfter) R.artAfter(ctx, n, L, drawLines);
    if (n.underline || n.strike) {
      ctx.fillStyle = R.paint(ctx, n.color, n.w, n.h);
      const t = Math.max(1, n.size / 16);
      for (const ln of L.lines) {
        const w = ln.w - ln.ind;
        if (w <= 0) continue;
        if (n.underline) ctx.fillRect(ln.x + ln.ind, ln.y + n.size * 0.12, w, t);
        if (n.strike) ctx.fillRect(ln.x + ln.ind, ln.y - n.size * 0.3, w, t);
      }
    }
  }

  // ---------- line ends ----------
  const headLen = (n) => n.strokeW * 3 + 8;
  R.lineGeom = (n) => {
    const y = n.h / 2, hl = headLen(n);
    const x0 = n.start === 'arrow' ? hl * 0.7 : 0, x1 = n.end === 'arrow' ? n.w - hl * 0.7 : n.w;
    const heads = [];
    const tri = (tipX, dir) => [['M', tipX, y], ['L', tipX - dir * hl, y - hl * 0.62], ['L', tipX - dir * hl, y + hl * 0.62], ['Z']];
    if (n.end === 'arrow') heads.push(tri(n.w, 1));
    if (n.start === 'arrow') heads.push(tri(0, -1));
    const dots = [];
    if (n.end === 'dot') dots.push([n.w - n.strokeW, y]);
    if (n.start === 'dot') dots.push([n.strokeW, y]);
    return { y, x0, x1, heads, dots, r: n.strokeW * 1.6 };
  };

  // ---------- charts ----------
  R.chartRows = (n) => n.data.split('\n').map((l) => {
    const i = l.lastIndexOf(',');
    if (i < 0) return null;
    const v = parseFloat(l.slice(i + 1));
    return isFinite(v) ? { label: l.slice(0, i).trim(), v } : null;
  }).filter(Boolean);

  function paintChart(ctx, n) {
    const rows = R.chartRows(n);
    if (!rows.length) return;
    const fs = n.size, font = `500 ${fs}px ${R.fontFamily(n.font)}`;
    ctx.font = font;
    ctx.fillStyle = n.color;
    ctx.textBaseline = 'middle';
    if (n.chart === 'pie' || n.chart === 'donut') {
      const total = rows.reduce((s, r) => s + Math.max(0, r.v), 0) || 1;
      const side = n.w > n.h * 1.25;
      const d = side ? Math.min(n.h, n.w * 0.55) : Math.min(n.w, n.h - rows.length * fs * 1.5);
      const cx = side ? d / 2 : n.w / 2, cy = d / 2, r = Math.max(4, d / 2 - 2);
      let a = -Math.PI / 2;
      rows.forEach((row, i) => {
        const span = (Math.max(0, row.v) / total) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, a + span); ctx.closePath();
        ctx.fillStyle = n.colors[i % n.colors.length]; ctx.fill();
        a += span;
      });
      if (n.chart === 'donut') {
        ctx.save(); ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      rows.forEach((row, i) => {
        const lx = side ? d + fs * 1.5 : fs, ly = side ? cy - (rows.length * fs * 1.5) / 2 + i * fs * 1.5 + fs * 0.75 : d + fs * 0.9 + i * fs * 1.5;
        ctx.fillStyle = n.colors[i % n.colors.length]; ctx.fillRect(lx, ly - fs * 0.4, fs * 0.8, fs * 0.8);
        ctx.fillStyle = n.color; ctx.textAlign = 'left';
        ctx.fillText(`${row.label}  ${Math.round((row.v / total) * 100)}%`, lx + fs * 1.2, ly);
      });
      return;
    }
    const max = Math.max(...rows.map((r) => r.v), 0) || 1;
    const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
    const left = fs * 2.6, bottom = fs * 2, top = fs * 0.8, cw = n.w - left - 4, ch = n.h - bottom - top;
    ctx.strokeStyle = CC.withAlpha(n.color, 0.15); ctx.lineWidth = 1; ctx.textAlign = 'right';
    for (let k = 0; k <= 4; k++) {
      const y = top + ch - (ch * k) / 4;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(n.w, y); ctx.stroke();
      ctx.fillStyle = CC.withAlpha(n.color, 0.6); ctx.fillText(CC.round((nice * k) / 4, 1), left - fs * 0.5, y);
    }
    const slot = cw / rows.length;
    ctx.textAlign = 'center';
    if (n.chart === 'line') {
      const pts = rows.map((r, i) => [left + slot * (i + 0.5), top + ch - (r.v / nice) * ch]);
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.lineTo(pts[pts.length - 1][0], top + ch); ctx.lineTo(pts[0][0], top + ch); ctx.closePath();
      ctx.fillStyle = CC.withAlpha(n.colors[0], 0.16); ctx.fill();
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = n.colors[0]; ctx.lineWidth = Math.max(2, fs / 5); ctx.lineJoin = 'round'; ctx.stroke();
      pts.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, fs / 3.5, 0, Math.PI * 2); ctx.fillStyle = n.colors[0]; ctx.fill(); });
    } else {
      rows.forEach((r, i) => {
        const bh = (Math.max(0, r.v) / nice) * ch, bw = slot * 0.62, x = left + slot * i + (slot - bw) / 2;
        ctx.fillStyle = n.colors[i % n.colors.length];
        ctx.fill(CC.cmdsToPath2D(CC.roundRectCmds(bw, bh, Math.min(bw / 4, 10)).map((c) => c.map((v, j) => (j ? (j % 2 ? v + x : v + top + ch - bh) : v)))));
      });
    }
    ctx.fillStyle = n.color;
    rows.forEach((r, i) => ctx.fillText(r.label, left + slot * (i + 0.5), n.h - fs * 0.9));
  }

  // ---------- elements ----------
  R.setShadow = (ctx, s, k) => {
    ctx.shadowColor = s.color || 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = (s.blur || 0) * k;
    ctx.shadowOffsetX = (s.x || 0) * k;
    ctx.shadowOffsetY = (s.y || 0) * k;
  };

  R.paintNode = (ctx, n, doc, k = 1) => {
    if (n.hidden) return;
    if (n.pdf && (n.kind === 'text' || n.kind === 'shape')) return;   // untouched text or shape of an opened PDF: the original page shows it
    R._k = k;
    const L = n.kind === 'text' ? R.fitText(n) : null;
    ctx.save();
    ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
    if (n.rot) ctx.rotate((n.rot * Math.PI) / 180);
    if (n.flipX || n.flipY) ctx.scale(n.flipX ? -1 : 1, n.flipY ? -1 : 1);
    ctx.translate(-n.w / 2, -n.h / 2);
    ctx.globalAlpha *= n.opacity == null ? 1 : n.opacity;
    if (n.blend && n.blend !== 'source-over') ctx.globalCompositeOperation = n.blend;
    if (n.shadow) R.setShadow(ctx, n.shadow, k);
    switch (n.kind) {
      case 'text': paintText(ctx, n, L); break;
      case 'shape':
      case 'path': {
        const p = CC.cmdsToPath2D(CC.outlineCmds(n));
        const isIcon = n.kind === 'shape' && n.shape && n.shape.startsWith('icon:');
        const rule = n.kind === 'shape' && (n.evenodd || (CC.SHAPES[n.shape] && CC.SHAPES[n.shape].evenodd)) ? 'evenodd' : 'nonzero';
        if (n.fill && (n.kind === 'shape' || n.closed)) { ctx.fillStyle = R.paint(ctx, n.fill, n.w, n.h); ctx.fill(p, rule); ctx.shadowColor = 'transparent'; }
        if (n.stroke && n.strokeW) {
          ctx.strokeStyle = R.paint(ctx, n.stroke, n.w, n.h); ctx.lineWidth = n.strokeW;
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          if (n.dash) ctx.setLineDash([n.strokeW * 2.4, n.strokeW * 1.8]);
          ctx.stroke(p);
        }
        void isIcon;
        break;
      }
      case 'line': {
        const g = R.lineGeom(n);
        ctx.strokeStyle = n.stroke; ctx.fillStyle = n.stroke; ctx.lineWidth = n.strokeW; ctx.lineCap = n.round ? 'round' : 'butt';
        if (n.dash) ctx.setLineDash([n.strokeW * 0.01 + (n.round ? 0.1 : n.strokeW * 2), n.strokeW * 2.2]);
        ctx.beginPath(); ctx.moveTo(g.x0, g.y); ctx.lineTo(g.x1, g.y); ctx.stroke();
        ctx.setLineDash([]); ctx.shadowColor = 'transparent';
        for (const h of g.heads) ctx.fill(CC.cmdsToPath2D(h));
        for (const [x, y] of g.dots) { ctx.beginPath(); ctx.arc(x, y, g.r, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'image': {
        const clip = n.mask ? CC.cmdsToPath2D(CC.outlineCmds(n, n.mask)) : CC.cmdsToPath2D(CC.roundRectCmds(n.w, n.h, n.radius || 0));
        const lv = R.live.get(n.id);
        const src = lv && (lv.asset === 'stroke' || lv.asset === n.asset) ? lv.canvas : R.filtered(doc, n);
        if (n.paint && !src) break;
        if (n.shadow) { ctx.fillStyle = '#fff'; ctx.fill(clip); ctx.shadowColor = 'transparent'; }
        ctx.save();
        ctx.clip(clip);
        if (src) {
          const r = R.crop(n, src.naturalWidth || src.width, src.naturalHeight || src.height);
          ctx.drawImage(src, r.sx, r.sy, r.sw, r.sh, 0, 0, n.w, n.h);
        } else {
          ctx.fillStyle = '#ece8e0'; ctx.fillRect(0, 0, n.w, n.h);
          ctx.fillStyle = '#c4bcae';
          const s = Math.min(n.w, n.h) * 0.28;
          ctx.fill(CC.cmdsToPath2D(CC.scaleCmds(CC.parsePath('M0 100 L35 45 L58 75 L72 58 L100 100 Z'), s * 1.5, s).map((c) => c.map((v, j) => (j ? (j % 2 ? v + n.w / 2 - s * 0.75 : v + n.h / 2 - s / 2) : v)))));
        }
        ctx.restore();
        if (n.stroke && n.strokeW) { ctx.strokeStyle = n.stroke; ctx.lineWidth = n.strokeW * 2; ctx.save(); ctx.clip(clip); ctx.stroke(clip); ctx.restore(); }
        break;
      }
      case 'chart': paintChart(ctx, n); break;
      case 'video': CC.Media.paint(ctx, n, doc, R); break;
      default: if (R.kinds[n.kind]) R.kinds[n.kind](ctx, n, doc, R, k);
    }
    ctx.restore();
  };

  R.crop = (n, iw, ih) => {
    const f = n.fit || { zoom: 1, fx: 0.5, fy: 0.5 };
    const scale = Math.max(n.w / iw, n.h / ih) * (f.zoom || 1);
    const sw = n.w / scale, sh = n.h / scale;
    return { sx: (iw - sw) * f.fx, sy: (ih - sh) * f.fy, sw, sh };
  };

  R.paintPage = (ctx, page, doc, opts = {}) => {
    const k = opts.k || 1;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, page.w, page.h); ctx.clip();
    if (!opts.transparent) { ctx.fillStyle = R.paint(ctx, page.bg || '#fff', page.w, page.h); ctx.fillRect(0, 0, page.w, page.h); R.paintBgImage(ctx, page, doc); }
    for (const n of page.items) {
      if (opts.skip && opts.skip(n)) continue;
      R.paintNode(ctx, n, doc, k);
    }
    ctx.restore();
  };

  R.paintBgImage = (ctx, page, doc) => {
    const b = page.bgImage;
    if (!b || !b.asset) return;
    const img = R.image(doc, b.asset);
    if (!img) return;
    ctx.save(); ctx.globalAlpha *= b.opacity ?? 1;
    if (b.fit === 'tile') { const s = (b.scale || 1); const pat = ctx.createPattern(img, 'repeat'); pat.setTransform && pat.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0])); ctx.fillStyle = pat; ctx.fillRect(0, 0, page.w, page.h); }
    else { const r = R.crop({ w: page.w, h: page.h, fit: { zoom: 1, fx: 0.5, fy: 0.5 } }, img.naturalWidth, img.naturalHeight); ctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, page.w, page.h); }
    ctx.restore();
  };

  R.pageCanvas = (page, doc, scale = 1, opts = {}) => {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(page.w * scale));
    cv.height = Math.max(1, Math.round(page.h * scale));
    const ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    R.paintPage(ctx, page, doc, Object.assign({ k: scale }, opts));
    return cv;
  };

  R.thumb = (page, doc, maxW = 160, maxH = 160) => R.pageCanvas(page, doc, Math.min(maxW / page.w, maxH / page.h));

  // ---------- SVG ----------
  const blendName = (b) => (!b || b === 'source-over' ? 'normal' : b);
  const num = (v) => CC.round(v, 2);
  const dataCache = new WeakMap();
  const srcData = (doc, n, src) => {
    if (src instanceof HTMLImageElement) return doc.assets[n.asset].src;
    let d = dataCache.get(src);
    if (!d) { d = src.toDataURL('image/jpeg', 0.92); dataCache.set(src, d); }
    return d;
  };

  R.pageSvg = (page, doc) => {
    let uid = 0;
    const id = (p) => `${p}${++uid}`;
    const defs = [];
    const svgPaint = (f, w, h) => {
      if (!f) return 'none';
      if (f.kind === 'stripes') return CC.hex(CC.parseColor(f.c1 || '#ffb627'));
      if (typeof f === 'string') {
        const c = CC.parseColor(f);
        return c.a < 1 ? `${CC.hex(c)}" ${'fill-opacity'}="${num(c.a)}` : CC.hex(c);
      }
      const gid = id('g');
      const stops = (f.stops || []).map(([o, c]) => {
        const p = CC.parseColor(c);
        return `<stop offset="${num(o)}" stop-color="${CC.hex(p)}" stop-opacity="${num(p.a)}"/>`;
      }).join('');
      if (f.kind === 'radial') defs.push(`<radialGradient id="${gid}" gradientUnits="userSpaceOnUse" cx="${num(w / 2)}" cy="${num(h / 2)}" r="${num(Math.hypot(w, h) / 2)}">${stops}</radialGradient>`);
      else {
        const [x1, y1, x2, y2] = R.gradLine(f, w, h);
        defs.push(`<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}">${stops}</linearGradient>`);
      }
      return `url(#${gid})`;
    };
    const strokePaint = (c) => {
      const p = CC.parseColor(c);
      return `stroke="${CC.hex(p)}"${p.a < 1 ? ` stroke-opacity="${num(p.a)}"` : ''}`;
    };
    const fontsUsed = new Set();
    const body = page.items.filter((n) => !n.hidden).map((n) => {
      const tf = `translate(${num(n.x + n.w / 2)} ${num(n.y + n.h / 2)}) rotate(${num(n.rot || 0)}) scale(${n.flipX ? -1 : 1} ${n.flipY ? -1 : 1}) translate(${num(-n.w / 2)} ${num(-n.h / 2)})`;
      let inner = '';
      if (n.pdf && n.kind === 'shape') return '';   // an untouched shape of an opened PDF is in the page picture already
      const asleep = n.pdf && n.kind === 'text';   // untouched PDF text: kept as invisible words, so the export can still be searched
      if (n.kind === 'text' && !n.art) {
        const L = R.fitText(n);
        fontsUsed.add(n.font);
        if (n.bg) inner += `<path d="${CC.cmdsToD(CC.roundRectCmds(n.w, n.h, n.bgRadius || 0))}" fill="${svgPaint(n.bg, n.w, n.h)}"/>`;
        const deco = [n.underline && 'underline', n.strike && 'line-through'].filter(Boolean).join(' ');
        const spans = L.lines.map((ln) => (ln.prefix ? `<tspan x="${num(ln.x)}" y="${num(ln.y)}">${CC.esc(ln.prefix)}</tspan>` : '') +
          `<tspan x="${num(ln.x + ln.ind)}" y="${num(ln.y)}">${CC.esc(L.disp(ln.s.trimEnd())) || ' '}</tspan>`).join('');
        const stroke = n.stroke && n.strokeW ? ` ${strokePaint(n.stroke)} stroke-width="${num(n.strokeW * 2)}" stroke-linejoin="round" paint-order="stroke"` : '';
        inner += `<text xml:space="preserve" font-family='${R.fontFamily(n.font).replace(/'/g, '')}' font-size="${num(n.size)}" font-weight="${n.weight || 400}"${n.italic ? ' font-style="italic"' : ''}${L.lsPx ? ` letter-spacing="${num(L.lsPx)}"` : ''}${deco ? ` text-decoration="${deco}"` : ''} fill="${svgPaint(n.color, n.w, n.h)}"${stroke}>${spans}</text>`;
      } else if (n.kind === 'shape' || n.kind === 'path') {
        const d = CC.cmdsToD(CC.outlineCmds(n));
        const rule = n.kind === 'shape' && (n.evenodd || (CC.SHAPES[n.shape] && CC.SHAPES[n.shape].evenodd)) ? ' fill-rule="evenodd"' : '';
        const fill = n.fill && (n.kind === 'shape' || n.closed) ? svgPaint(n.fill, n.w, n.h) : 'none';
        const stroke = n.stroke && n.strokeW ? ` ${strokePaint(n.stroke)} stroke-width="${num(n.strokeW)}" stroke-linejoin="round" stroke-linecap="round"${n.dash ? ` stroke-dasharray="${num(n.strokeW * 2.4)} ${num(n.strokeW * 1.8)}"` : ''}` : '';
        inner = `<path d="${d}" fill="${fill}"${rule}${stroke}/>`;
      } else if (n.kind === 'line') {
        const g = R.lineGeom(n);
        inner = `<path d="M${num(g.x0)} ${num(g.y)} L${num(g.x1)} ${num(g.y)}" ${strokePaint(n.stroke)} stroke-width="${num(n.strokeW)}" stroke-linecap="${n.round ? 'round' : 'butt'}"${n.dash ? ` stroke-dasharray="${n.round ? 0.1 : num(n.strokeW * 2)} ${num(n.strokeW * 2.2)}"` : ''} fill="none"/>`;
        for (const h of g.heads) inner += `<path d="${CC.cmdsToD(h)}" fill="${svgPaint(n.stroke)}"/>`;
        for (const [x, y] of g.dots) inner += `<circle cx="${num(x)}" cy="${num(y)}" r="${num(g.r)}" fill="${svgPaint(n.stroke)}"/>`;
      } else if (n.kind === 'image') {
        const cid = id('c');
        const clipCmds = n.mask ? CC.outlineCmds(n, n.mask) : CC.roundRectCmds(n.w, n.h, n.radius || 0);
        defs.push(`<clipPath id="${cid}"><path d="${CC.cmdsToD(clipCmds)}"/></clipPath>`);
        const src = R.filtered(doc, n);
        if (src) {
          const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height, r = R.crop(n, iw, ih);
          inner = `<g clip-path="url(#${cid})"><svg x="0" y="0" width="${num(n.w)}" height="${num(n.h)}" viewBox="${num(r.sx)} ${num(r.sy)} ${num(r.sw)} ${num(r.sh)}" preserveAspectRatio="none"><image width="${iw}" height="${ih}" href="${srcData(doc, n, src)}" xlink:href="${srcData(doc, n, src)}"/></svg></g>`;
        } else inner = `<rect width="${num(n.w)}" height="${num(n.h)}" fill="#ece8e0" clip-path="url(#${cid})"/>`;
        if (n.stroke && n.strokeW) inner += `<g clip-path="url(#${cid})"><path d="${CC.cmdsToD(clipCmds)}" fill="none" ${strokePaint(n.stroke)} stroke-width="${num(n.strokeW * 2)}"/></g>`;
      } else {
        // charts and anything else: embed a sharp picture of it
        const s = 2, cv = document.createElement('canvas');
        cv.width = Math.ceil(n.w * s); cv.height = Math.ceil(n.h * s);
        const c = cv.getContext('2d'); c.scale(s, s);
        R.paintNode(c, Object.assign({}, n, { x: 0, y: 0, rot: 0, flipX: false, flipY: false, shadow: null, opacity: 1, blend: null }), doc, s);
        inner = `<image width="${num(n.w)}" height="${num(n.h)}" href="${cv.toDataURL('image/png')}"/>`;
      }
      let g = `<g transform="${tf}"${asleep ? ' opacity="0"' : n.opacity < 1 ? ` opacity="${num(n.opacity)}"` : ''}>${inner}</g>`;
      if (n.link && /^(https?:|mailto:)/i.test(n.link)) g = `<a href="${CC.esc(n.link)}" xlink:href="${CC.esc(n.link)}" target="_blank">${g}</a>`;
      if (n.blend && n.blend !== 'source-over') g = `<g style="mix-blend-mode:${blendName(n.blend)}">${g}</g>`;
      if (n.shadow) {
        const fid = id('f'), p = CC.parseColor(n.shadow.color || 'rgba(0,0,0,.35)');
        defs.push(`<filter id="${fid}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${num(n.shadow.x || 0)}" dy="${num(n.shadow.y || 0)}" stdDeviation="${num((n.shadow.blur || 0) / 2)}" flood-color="${CC.hex(p)}" flood-opacity="${num(p.a)}"/></filter>`);
        g = `<g filter="url(#${fid})">${g}</g>`;
      }
      return g;
    }).join('\n');
    const faces = [...fontsUsed].filter((f) => doc.fonts[f]).map((f) => `@font-face{font-family:"${f}";src:url(${doc.fonts[f].src});}`).join('');
    let bg = `<rect width="${page.w}" height="${page.h}" fill="${svgPaint(page.bg || '#fff', page.w, page.h)}"/>`;
    if (page.bgImage && page.bgImage.asset && R.image(doc, page.bgImage.asset)) {
      const c = document.createElement('canvas'), s = Math.min(2, 2400 / Math.max(page.w, page.h)); c.width = Math.round(page.w * s); c.height = Math.round(page.h * s);
      const x = c.getContext('2d'); x.scale(s, s); R.paintBgImage(x, page, doc);
      bg += `<image width="${page.w}" height="${page.h}" href="${c.toDataURL('image/png')}"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${page.w}" height="${page.h}" viewBox="0 0 ${page.w} ${page.h}">` +
      (faces ? `<style>${faces}</style>` : '') + `<defs>${defs.join('')}</defs>${bg}\n${body}</svg>`;
  };

  return R;
})();
