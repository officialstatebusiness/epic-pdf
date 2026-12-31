'use strict';
// Video and sound on the page. Clips are kept inside the design (as data), turned into
// playable blob addresses when needed, and drawn frame by frame onto the canvas.

CC.Media = (() => {
  const M = { mode: 'edit' };
  const urls = new Map(); // asset id → { src, url, p }
  const els = new Map();  // pool + node id → { v, url }
  const EXT_MIME = { mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', opus: 'audio/ogg' };
  M.ACCEPT = 'video/*,audio/*,.mp4,.m4v,.mov,.webm,.mp3,.m4a,.aac,.wav,.ogg,.flac';
  M.isMediaFile = (f) => /^(video|audio)\//.test(f.type) || /\.(mp4|m4v|mov|webm|ogv|mp3|m4a|aac|wav|ogg|oga|flac|opus)$/i.test(f.name);
  M.isMedia = (a) => !!a && (a.kind === 'video' || a.kind === 'audio');

  const req = () => { if (CC.E && CC.E.req) (CC.E.reqLive || CC.E.req)(); };
  // Let go of the clip addresses of designs that are no longer in memory (their data stays in the design itself).
  M.prune = (docs) => { for (const [id, e] of [...urls]) if (!docs.some((d) => d.assets && d.assets[id])) { if (e.url) URL.revokeObjectURL(e.url); urls.delete(id); } };   // clips are drawn fresh every frame

  // blob address for an asset (made once, from the data kept in the design)
  M.url = (doc, id) => {
    const a = doc && doc.assets[id];
    if (!a) return null;
    let e = urls.get(id);
    if (!e || e.src !== a.src) {
      e = { src: a.src, url: null };
      urls.set(id, e);
      e.p = fetch(a.src).then((r) => r.blob()).then((b) => { if (urls.get(id) !== e) return null; e.url = URL.createObjectURL(b); req(); return e.url; }).catch(() => null);
    }
    return e.url;
  };
  M.ready = (doc, id) => { M.url(doc, id); const e = urls.get(id); return e && e.p ? e.p : Promise.resolve(null); };
  M.preload = (doc) => Promise.all(Object.entries(doc.assets).filter(([, a]) => M.isMedia(a)).map(([id]) => M.ready(doc, id)));

  // the <video> that plays one element (pool keeps the editor, slideshow and recorder apart)
  M.video = (doc, n, pool = '') => {
    const key = pool + n.id;
    const url = M.url(doc, n.asset);
    let e = els.get(key);
    if (!url) return e ? e.v : null;
    if (!e || e.url !== url) {
      if (e) { try { e.v.pause(); e.v.removeAttribute('src'); e.v.load(); } catch (x) { /* ignore */ } }
      const v = document.createElement('video');
      v.playsInline = true; v.preload = 'auto'; v.muted = !pool; v.crossOrigin = 'anonymous';
      v.setAttribute('playsinline', '');
      v.src = url;
      e = { v, url, pool };
      v.addEventListener('loadeddata', req);
      v.addEventListener('seeked', req);
      v.addEventListener('pause', req);
      els.set(key, e);
    }
    const v = e.v;
    // editor: rest on the chosen still frame
    if (!pool && v.paused && !e.previewing && v.readyState >= 1 && !v.seeking) {
      const t = Math.max(0.04, n.poster || n.trimStart || 0);
      if (Math.abs(v.currentTime - t) > 0.06) { try { v.currentTime = Math.min(t, (v.duration || t + 1) - 0.05); } catch (x) { /* ignore */ } }
    }
    return v;
  };
  M.entry = (n, pool = '') => els.get(pool + n.id);

  // ---------- playing ----------
  let ticking = false;
  const tickLoop = () => {
    let any = false;
    for (const [, e] of els) {
      if (e.pool || e.v.paused) continue;
      any = true;
      const n = e.node && e.node();
      if (n && n.trimEnd && e.v.currentTime >= n.trimEnd) { if (n.loop) e.v.currentTime = n.trimStart || 0; else { e.v.pause(); e.previewing = false; } }
    }
    req();
    if (any) requestAnimationFrame(tickLoop); else ticking = false;
  };
  // Editor preview: double-click a video (or press its Play button) to watch it in place.
  M.togglePreview = (doc, n) => {
    const v = M.video(doc, n);
    if (!v) return CC.toast('The clip is still loading…');
    const e = els.get(n.id);
    e.node = () => CC.E.findNode(n.id) && CC.E.findNode(n.id).node;
    if (!v.paused) { v.pause(); e.previewing = false; req(); return; }
    e.previewing = true;
    v.muted = !!n.muted; v.volume = CC.clamp(n.volume ?? 1, 0, 1); v.playbackRate = n.rate || 1; v.loop = false;
    if (v.ended || (n.trimEnd && v.currentTime >= n.trimEnd - 0.05) || v.currentTime < (n.trimStart || 0)) v.currentTime = n.trimStart || 0;
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    if (!ticking) { ticking = true; requestAnimationFrame(tickLoop); }
  };
  M.isPreviewing = (n) => { const e = els.get(n.id); return !!(e && !e.v.paused); };
  M.stopPreviews = () => { for (const [, e] of els) if (!e.pool) { e.v.pause(); e.previewing = false; } req(); };
  M.disposePool = (pool) => {
    for (const [k, e] of [...els]) if (e.pool === pool) { try { e.v.pause(); e.v.removeAttribute('src'); e.v.load(); } catch (x) { /* ignore */ } els.delete(k); }
  };

  // ---------- adding clips ----------
  const probe = (url, kind) => new Promise((res) => {
    const v = document.createElement(kind === 'audio' ? 'audio' : 'video');
    const done = (r) => { clearTimeout(t); v.removeAttribute('src'); res(r); };
    const t = setTimeout(() => done({ w: 0, h: 0, dur: 0, bad: true }), 12000);
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = () => done({ w: v.videoWidth || 0, h: v.videoHeight || 0, dur: isFinite(v.duration) ? v.duration : 0 });
    v.onerror = () => done({ w: 0, h: 0, dur: 0, bad: true });
    v.src = url;
  });
  // keep a clip in the design without placing it (e.g. background music); returns the asset id
  M.addAsset = async (file) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = file.type || EXT_MIME[ext] || 'video/mp4';
    const kind = /^audio\//.test(mime) ? 'audio' : 'video';
    if (file.size > 600e6) throw new Error(`"${file.name}" is over 600 MB. Trim or compress it first, then add it again.`);
    const blob = file.type ? file : new Blob([file], { type: mime });
    const objUrl = URL.createObjectURL(blob);
    const meta = await probe(objUrl, kind);
    if (meta.bad) { URL.revokeObjectURL(objUrl); throw new Error(`This computer can't play "${file.name}". MP4 (H.264) and MP3 work everywhere.`); }
    const isAudio = kind === 'audio' || !meta.w;
    const src = await CC.blobToDataUrl(blob);
    const id = CC.uid('a');
    CC.E.doc.assets[id] = { name: file.name, src, kind: isAudio ? 'audio' : 'video', w: meta.w || 640, h: meta.h || 160, dur: meta.dur, mime, size: file.size };
    urls.set(id, { src, url: objUrl, p: Promise.resolve(objUrl) });
    if (file.size > 150e6) CC.toast('That is a big clip — saving this design will take a little longer.', 5000);
    return id;
  };
  M.addFile = async (file, at) => {
    const ed = CC.E, id = await M.addAsset(file), a = ed.doc.assets[id], isAudio = a.kind === 'audio';
    const p = ed.activePage();
    let w, h;
    if (isAudio) { w = Math.min(p.w * 0.5, 520); h = Math.max(70, w * 0.22); }
    else { const s = Math.min(1, (p.w * 0.7) / a.w, (p.h * 0.7) / a.h); w = a.w * s; h = a.h * s; }
    const n = CC.make.video({ name: file.name.replace(/\.[^.]+$/, ''), asset: id, w, h });
    if (isAudio) { n.hideInShow = true; n.name = '♪ ' + n.name; }
    if (at) { n.x = at[0] - w / 2; n.y = at[1] - h / 2; } else { n.x = (p.w - w) / 2; n.y = (p.h - h) / 2; }
    return ed.add(n, p);
  };
  M.addFiles = async (files, at) => {
    CC.UI.busy(files.length > 1 ? `Adding ${files.length} clips…` : 'Adding clip…');
    try { for (let i = 0; i < files.length; i++) await M.addFile(files[i], at && [at[0] + i * 30, at[1] + i * 30]); }
    catch (e) { CC.toast(e.message || String(e), 6000); }
    finally { CC.UI.busy(null); }
  };
  M.replace = async (n) => {
    const f = await CC.pickFiles(M.ACCEPT);
    if (!f[0]) return;
    const keep = CC.clone(n);
    const added = await M.addFile(f[0]).catch((e) => { CC.toast(e.message, 5000); return null; });
    if (!added) return;
    const p = CC.E.activePage();
    p.items.splice(p.items.indexOf(added), 1);
    Object.assign(n, { asset: added.asset, name: keep.name, trimStart: 0, trimEnd: 0, poster: 0 });
    CC.E.select(n.id); CC.E.commit();
  };

  // ---------- drawing ----------
  M.fmtTime = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const roundRect = (ctx, w, h, r) => CC.cmdsToPath2D(CC.roundRectCmds(w, h, r));
  M.paint = (ctx, n, doc, R) => {
    const a = doc.assets[n.asset];
    if (a && a.kind === 'audio') {
      if (!R.badges) return; // sound clips are only a card while editing
      const r = Math.min(n.h / 2, 22);
      ctx.fillStyle = '#1b1d23'; ctx.fill(roundRect(ctx, n.w, n.h, r));
      ctx.shadowColor = 'transparent';
      const c = n.h / 2, s = Math.min(n.h * 0.32, 26);
      ctx.fillStyle = '#ffb627';
      ctx.beginPath(); ctx.moveTo(c - s * 0.9, c - s * 0.35); ctx.lineTo(c - s * 0.35, c - s * 0.35); ctx.lineTo(c + s * 0.25, c - s * 0.85); ctx.lineTo(c + s * 0.25, c + s * 0.85); ctx.lineTo(c - s * 0.35, c + s * 0.35); ctx.lineTo(c - s * 0.9, c + s * 0.35); ctx.closePath(); ctx.fill();
      const bars = Math.max(6, Math.floor((n.w - n.h * 1.2) / 9));
      const v = M.entry(n);
      const t = v && !v.v.paused ? performance.now() / 160 : 0;
      for (let i = 0; i < bars; i++) {
        const bh = (0.25 + 0.6 * Math.abs(Math.sin(i * 1.7 + t + i * i * 0.13))) * n.h * 0.55;
        ctx.fillStyle = i / bars < (v && v.v.duration ? v.v.currentTime / v.v.duration : 0) ? '#ffb627' : 'rgba(255,255,255,.45)';
        ctx.fillRect(n.h * 1.05 + i * 9, (n.h - bh) / 2, 5, bh);
      }
      ctx.fillStyle = '#fff'; ctx.font = `600 ${Math.max(9, Math.min(14, n.h * 0.2))}px -apple-system, "Segoe UI", sans-serif`; ctx.textBaseline = 'top';
      ctx.fillText(((n.name || 'Sound').replace(/^♪ /, '') + (a.dur ? '  ·  ' + M.fmtTime(a.dur) : '')).slice(0, 48), n.h * 1.05, 6);
      return;
    }
    const clip = roundRect(ctx, n.w, n.h, n.radius || 0);
    const v = a ? M.video(doc, n, R.pool || '') : null;
    if (n.shadow) { ctx.fillStyle = '#000'; ctx.fill(clip); ctx.shadowColor = 'transparent'; }
    ctx.save();
    ctx.clip(clip);
    if (v && v.readyState >= 2 && v.videoWidth) {
      const iw = v.videoWidth, ih = v.videoHeight;
      if (n.fit === 'contain') {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, n.w, n.h);
        const s = Math.min(n.w / iw, n.h / ih);
        ctx.drawImage(v, (n.w - iw * s) / 2, (n.h - ih * s) / 2, iw * s, ih * s);
      } else {
        const r = R.crop({ w: n.w, h: n.h, fit: n.crop || { zoom: 1, fx: 0.5, fy: 0.5 } }, iw, ih);
        ctx.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, n.w, n.h);
      }
    } else {
      const g = ctx.createLinearGradient(0, 0, n.w, n.h); g.addColorStop(0, '#22252d'); g.addColorStop(1, '#3a3530');
      ctx.fillStyle = g; ctx.fillRect(0, 0, n.w, n.h);
      if (R.badges || !a) {
        const s = Math.min(n.w, n.h) * 0.16;
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath(); ctx.moveTo(n.w / 2 - s * 0.6, n.h / 2 - s); ctx.lineTo(n.w / 2 + s, n.h / 2); ctx.lineTo(n.w / 2 - s * 0.6, n.h / 2 + s); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    if (n.stroke && n.strokeW) { ctx.strokeStyle = n.stroke; ctx.lineWidth = n.strokeW * 2; ctx.save(); ctx.clip(clip); ctx.stroke(clip); ctx.restore(); }
    if (R.badges && a && !(v && !v.paused)) {
      const k = Math.max(0.6, Math.min(2.2, Math.min(n.w, n.h) / 220));
      const bw = 74 * k, bh = 26 * k, x = 10 * k, y = n.h - bh - 10 * k;
      ctx.fillStyle = 'rgba(15,16,20,.72)'; ctx.fill(new Path2D(CC.cmdsToD(CC.roundRectCmds(bw, bh, bh / 2).map((c) => c.map((q, j) => (j ? (j % 2 ? q + x : q + y) : q))))));
      ctx.fillStyle = '#ffb627';
      ctx.beginPath(); ctx.moveTo(x + 9 * k, y + 7 * k); ctx.lineTo(x + 19 * k, y + bh / 2); ctx.lineTo(x + 9 * k, y + bh - 7 * k); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `600 ${12 * k}px -apple-system, "Segoe UI", sans-serif`; ctx.textBaseline = 'middle';
      const len = (n.trimEnd || a.dur || 0) - (n.trimStart || 0);
      ctx.fillText(M.fmtTime(len), x + 25 * k, y + bh / 2 + 0.5);
    }
  };

  return M;
})();
