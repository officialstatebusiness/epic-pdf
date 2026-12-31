'use strict';
// Animated GIF writer (our own): median-cut palette shared by all frames + LZW packing.

CC.GIF = (() => {
  function palette(frames) {
    // sample pixels from every frame
    const samples = [];
    const per = Math.max(1, Math.floor(frames.reduce((s, f) => s + f.data.length / 4, 0) / 60000));
    for (const f of frames) for (let i = 0; i < f.data.length; i += 4 * per) samples.push([f.data[i], f.data[i + 1], f.data[i + 2]]);
    let boxes = [samples];
    while (boxes.length < 256) {
      let bi = -1, br = -1, bc = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let c = 0; c < 3; c++) {
          let lo = 255, hi = 0;
          for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; }
          if (hi - lo > br) { br = hi - lo; bi = i; bc = c; }
        }
      });
      if (bi < 0 || br <= 0) break;
      const b = boxes[bi].sort((p, q) => p[bc] - q[bc]);
      const mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    const pal = boxes.map((b) => {
      const s = [0, 0, 0];
      for (const p of b) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
      return s.map((v) => Math.round(v / Math.max(1, b.length)));
    });
    while (pal.length < 256) pal.push([0, 0, 0]);
    return pal;
  }

  function indexer(pal) {
    const table = new Int16Array(32768).fill(-1);
    return (r, g, b) => {
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let v = table[key];
      if (v >= 0) return v;
      let best = 0, bd = Infinity;
      for (let i = 0; i < 256; i++) {
        const p = pal[i], d = (p[0] - r) ** 2 * 3 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 2;
        if (d < bd) { bd = d; best = i; }
      }
      table[key] = best;
      return best;
    };
  }

  function lzw(idx, out) {
    const minSize = 8, clear = 256, eoi = 257;
    let size = 9, next = 258, dict = new Map();
    const bytes = [];
    let acc = 0, bits = 0;
    const write = (code) => {
      acc |= code << bits; bits += size;
      while (bits >= 8) { bytes.push(acc & 255); acc >>>= 8; bits -= 8; }
    };
    write(clear);
    let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = (prefix << 8) | k;
      const hit = dict.get(key);
      if (hit !== undefined) { prefix = hit; continue; }
      write(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next > (1 << size) && size < 12) size++;
      } else {
        write(clear);
        dict = new Map(); next = 258; size = 9;
      }
      prefix = k;
    }
    write(prefix);
    write(eoi);
    if (bits > 0) bytes.push(acc & 255);
    out.push(minSize);
    for (let i = 0; i < bytes.length; i += 255) {
      const n = Math.min(255, bytes.length - i);
      out.push(n);
      for (let j = 0; j < n; j++) out.push(bytes[i + j]);
    }
    out.push(0);
  }

  // frames: [{ data: Uint8ClampedArray RGBA, delay: ms }], all w×h
  function encode(frames, w, h) {
    const pal = palette(frames), find = indexer(pal);
    const out = [];
    const s = (t) => { for (const c of t) out.push(c.charCodeAt(0)); };
    const u16 = (v) => out.push(v & 255, (v >> 8) & 255);
    s('GIF89a'); u16(w); u16(h); out.push(0xf7, 0, 0);
    for (const p of pal) out.push(p[0], p[1], p[2]);
    out.push(0x21, 0xff, 11); s('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0); // loop forever
    for (const f of frames) {
      out.push(0x21, 0xf9, 4, 0x04); u16(Math.round((f.delay || 1000) / 10)); out.push(0, 0);
      out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0);
      const idx = new Uint8Array(w * h);
      for (let i = 0, j = 0; i < idx.length; i++, j += 4) idx[i] = find(f.data[j], f.data[j + 1], f.data[j + 2]);
      lzw(idx, out);
    }
    out.push(0x3b);
    return new Uint8Array(out);
  }

  // Does this GIF have more than one frame?
  const isAnimated = (u8) => {
    let n = 0;
    for (let i = 0; i < u8.length - 1; i++) if (u8[i] === 0x21 && u8[i + 1] === 0xf9 && ++n > 1) return true;
    return false;
  };

  return { encode, isAnimated };
})();

// Pages → animated GIF (each page is one frame)
CC.X.gif = async (doc, pages, maxSide = 800, delay = 1500) => {
  await CC.R.preload(doc);
  const W = pages[0].w, H = pages[0].h, s = Math.min(1, maxSide / Math.max(W, H));
  const w = Math.round(W * s), h = Math.round(H * s);
  const frames = pages.map((p) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.drawImage(CC.R.pageCanvas(p, doc, s * Math.min(W / p.w, H / p.h)), 0, 0);
    return { data: x.getImageData(0, 0, w, h).data, delay: (p.duration || delay / 1000) * 1000 };
  });
  return CC.GIF.encode(frames, w, h);
};
