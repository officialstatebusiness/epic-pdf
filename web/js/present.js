'use strict';
// Writing checks (cache + desktop spell checker), the slideshow player and the presenter.

CC.Check = (() => {
  const cache = new Map(); // text -> issues
  const asked = new Set();
  const ignored = new Set();
  const enabled = () => CC.UI ? CC.UI.prefs.check !== false : true;
  const ask = (text) => {
    if (asked.has(text) || !CC.Host.has('spell')) return;
    asked.add(text);
    CC.Host.call('check', { text }).then((found) => {
      if (!found || !found.length) return;
      const mine = cache.get(text) || [];
      const merged = mine.slice();
      for (const f of found) {
        const is = { start: f.start, end: f.start + f.len, kind: f.kind === 'grammar' ? 'grammar' : 'spelling', msg: f.msg || (f.kind === 'grammar' ? 'Grammar' : `Possible spelling mistake: "${text.substr(f.start, f.len)}".`), fix: (f.guesses || []).slice(0, 4) };
        if (!merged.some((m) => is.start < m.end && is.end > m.start)) merged.push(is);
      }
      merged.sort((a, b) => a.start - b.start);
      cache.set(text, merged);
      CC.E.req(); CC.E.emit('checks');
    }).catch(() => {});
  };
  const all = (text) => {
    if (!cache.has(text)) { cache.set(text, CC.Grammar.check(text, CC.E.doc && CC.E.doc.meta && CC.E.doc.meta.lang)); setTimeout(() => ask(text), 300); }
    return cache.get(text);
  };
  return {
    issues: (n) => {
      if (!enabled() || !n.text || n.pdf || n.locked && n.name && /^PDF/.test(n.name)) return [];   // untouched PDF text isn't proof-read
      return all(n.text).filter((i) => !ignored.has(n.text.slice(i.start, i.end).toLowerCase() + '|' + i.msg));
    },
    reset: () => { cache.clear(); asked.clear(); },
    ignore: (n, i) => { ignored.add(n.text.slice(i.start, i.end).toLowerCase() + '|' + i.msg); CC.E.req(); CC.E.emit('checks'); },
    fix: (n, i, fix) => { n.text = CC.Grammar.apply(n.text, i, fix); CC.R.fitText(n); CC.E.commit(); CC.E.emit('checks'); CC.E.emit('select'); },
  };
})();


// ---------- the slideshow player (used for presenting, previews and video export) ----------
CC.Show = class {
  constructor(o) {
    this.doc = o.doc; this.pages = o.pages; this.cv = o.canvas; this.ctx = this.cv.getContext('2d');
    this.pool = o.pool || 'show:'; this.auto = !!o.auto; this.loop = !!o.loop; this.rehearse = !!o.rehearse; this.holdEnd = !!o.holdEnd;
    this.onEnd = o.onEnd || (() => {}); this.onSlide = o.onSlide || (() => {}); this.onMedia = o.onMedia || null;
    this.offB = document.createElement('canvas');
    this.idx = -1; this.times = {}; this.finished = false;
    let from = null;
    if (o.introFrom) { const r = this.regionFor(this.pages[o.start || 0]); from = { page: o.introFrom, snap: CC.R.pageCanvas(o.introFrom, this.doc, r.w / o.introFrom.w) }; }
    this.enter(o.start || 0, from);
  }
  get page() { return this.pages[this.idx]; }
  regionFor(p) {
    const W = this.cv.width, H = this.cv.height, s = Math.min(W / p.w, H / p.h);
    const w = Math.max(1, Math.round(p.w * s)), h = Math.max(1, Math.round(p.h * s));
    return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h, s };
  }
  region() { return this.regionFor(this.page); }
  enter(i, from, back = false, built = false) {
    const t = performance.now();
    if (this.idx >= 0) { this.logTime(t); this.stopVideos(); }
    this.idx = i;
    const p = this.page;
    this.plan = CC.Motion.plan(p);
    this.trans = null;
    if (from) {
      const tp = back ? from.page : p, type = CC.Motion.transName(tp.transition);
      if (type !== 'none') this.trans = { type, dir: tp.transDir || 'right', back, start: t, dur: Math.max(0.15, tp.transDur || (type === 'glide' ? 1.1 : 0.8)) * 1000, A: from.snap, fromPage: from.page };
    }
    this.built = built;
    this.stepStarts = [this.trans ? t + this.trans.dur : t];
    this.started = new Set(); this.ended = new Set();
    this.enteredAt = t;
    this.onSlide(i);
  }
  logTime(t) { if (this.rehearse && this.page) this.times[this.page.id] = (this.times[this.page.id] || 0) + (t - this.enteredAt) / 1000; }
  clock(now) {
    if (this.built) return () => Infinity;
    const ss = this.stepStarts;
    return (step) => (step < ss.length ? (now - ss[step]) / 1000 : -Infinity);
  }
  stepsLeft() { return this.built ? 0 : this.plan.steps.length - this.stepStarts.length; }
  paintSlide(ctx, s, ox, oy, now) {
    ctx.setTransform(s, 0, 0, s, ox, oy);
    CC.R.badges = false; CC.R.pool = this.pool;
    try { CC.Motion.paintPage(ctx, this.page, this.doc, this.clock(now), { k: s, plan: this.plan }); } finally { CC.R.pool = ''; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  snapshot() {
    const r = this.region(), c = document.createElement('canvas');
    c.width = r.w; c.height = r.h;
    this.paintSlide(c.getContext('2d'), r.s, 0, 0, performance.now());
    return c;
  }
  frame(now) {
    const ctx = this.ctx, r = this.region();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    const tr = this.trans;
    if (tr && now < tr.start + tr.dur) {
      const p = (now - tr.start) / tr.dur;
      if (tr.type === 'glide') {
        ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
        ctx.setTransform(r.s, 0, 0, r.s, r.x, r.y);
        CC.R.pool = this.pool;
        try { CC.Motion.glide(ctx, tr.fromPage, this.page, this.doc, p, r.s, this.clock(now), this.plan); } finally { CC.R.pool = ''; }
        ctx.restore();
      } else {
        const B = this.offB;
        if (B.width !== r.w || B.height !== r.h) { B.width = r.w; B.height = r.h; }
        const bx = B.getContext('2d');
        bx.setTransform(1, 0, 0, 1, 0, 0); bx.clearRect(0, 0, r.w, r.h);
        this.paintSlide(bx, r.s, 0, 0, now);
        CC.Motion.transition(ctx, tr.type, tr.A, B, p, r, tr.dir, tr.back);
      }
    } else {
      if (tr) this.trans = null;
      ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      this.paintSlide(ctx, r.s, r.x, r.y, now);
      ctx.restore();
    }
    this.media(now);
    this.autoAdvance(now);
  }
  // ---------- video & sound on the slide ----------
  media(now) {
    const clock = this.clock(now);
    for (const n of this.page.items) {
      if (n.kind !== 'video' || n.hidden || !this.doc.assets[n.asset]) continue;
      const v = CC.Media.video(this.doc, n, this.pool);
      if (!v) continue;
      if (!this.started.has(n.id) && n.autoplay !== false && !this.trans) {
        const recs = this.plan.byNode.get(n.id), first = recs && recs.find((q) => q.a.phase === 'in');
        if (clock(first ? first.step : 0) >= (first ? first.t0 : 0)) this.play(n, v);
      }
      if (!v.paused && n.trimEnd && v.currentTime >= n.trimEnd) this.videoEnded(n, v);
      else if (v.paused && v.ended && this.started.has(n.id) && !this.ended.has(n.id)) this.videoEnded(n, v);
    }
  }
  play(n, v) {
    this.started.add(n.id); this.ended.delete(n.id);
    v.muted = !!n.muted; v.volume = CC.clamp(n.volume ?? 1, 0, 1); v.playbackRate = n.rate || 1; v.loop = !!n.loop && !n.trimEnd;
    try { v.currentTime = n.trimStart || 0; } catch (e) { /* not loaded yet */ }
    if (this.onMedia) this.onMedia(v);
    const pr = v.play();
    if (pr) pr.catch(() => { v.muted = true; v.play().catch(() => {}); if (!CC.Show.warned) { CC.Show.warned = true; CC.toast('A video started muted — click it for sound.'); } });
  }
  videoEnded(n, v) {
    if (n.loop) { v.currentTime = n.trimStart || 0; v.play().catch(() => {}); return; }
    v.pause(); this.ended.add(n.id);
    if (n.advanceOnEnd && !this.trans && !this.finished) this.next();
  }
  toggleVideo(n) {
    const v = CC.Media.video(this.doc, n, this.pool);
    if (!v) return;
    if (!this.started.has(n.id)) return this.play(n, v);
    if (v.paused) {
      if (v.muted && !n.muted) v.muted = false;
      if (v.ended || (n.trimEnd && v.currentTime >= n.trimEnd - 0.05)) v.currentTime = n.trimStart || 0;
      this.ended.delete(n.id); v.play().catch(() => {});
    } else v.pause();
  }
  stopVideos() {
    for (const n of this.page.items) if (n.kind === 'video' && !n.playAcross) { const e = CC.Media.entry(n, this.pool); if (e) e.v.pause(); }
  }
  videoAt(cx, cy) {
    const r = this.region(), px = (cx - r.x) / r.s, py = (cy - r.y) / r.s;
    for (const n of [...this.page.items].reverse()) {
      if (n.kind !== 'video' || n.hidden) continue;
      const a = this.doc.assets[n.asset];
      if (!a || a.kind === 'audio') continue;
      const [lx, ly] = CC.toLocal(n, px, py);
      if (lx >= 0 && ly >= 0 && lx <= n.w && ly <= n.h) return n;
    }
    return null;
  }
  // ---------- moving through the show ----------
  autoAdvance(now) {
    if (this.trans || this.finished) return;
    const p = this.page, steps = this.plan.steps, cur = this.stepStarts.length - 1;
    const auto = this.auto || p.advance === 'auto';
    if (!auto) return;
    const stepEnd = this.built ? this.enteredAt : this.stepStarts[cur] + steps[cur].len * 1000;
    if (this.stepsLeft() > 0) { if (now > stepEnd + 500) this.next(); return; }
    const waiting = p.items.some((n) => n.kind === 'video' && !n.hidden && n.advanceOnEnd && n.autoplay !== false && !this.ended.has(n.id));
    if (waiting) return;
    if (this.holdEnd && this.idx === this.pages.length - 1 && !this.loop) return;
    if (now > Math.max(stepEnd + 600, this.stepStarts[0] + (p.duration || 5) * 1000)) this.next();
  }
  next() {
    if (this.finished) return this.onEnd();
    const now = performance.now();
    if (this.trans) { this.trans = null; this.stepStarts[0] = Math.min(this.stepStarts[0], now); return; }
    if (this.stepsLeft() > 0) { this.stepStarts.push(now); return; }
    if (this.idx + 1 < this.pages.length) this.goto(this.idx + 1);
    else if (this.loop) this.goto(0, false);
    else this.finish();
  }
  prev() {
    if (this.idx > 0) this.goto(this.idx - 1, true);
    else this.enter(0, null);
  }
  goto(i, back = i < this.idx) {
    if (i < 0 || i >= this.pages.length) return;
    this.finished = false;
    const from = { page: this.page, snap: this.snapshot() };
    this.enter(i, from, back, back);
  }
  finish() {
    if (this.finished) return;
    this.logTime(performance.now());
    this.finished = true; this.stopVideos();
    if (!this.holdEnd) this.onEnd();
  }
  destroy() { this.stopVideos(); CC.Media.disposePool(this.pool); }
};

// ---------- the full-screen presenter ----------
CC.Present = (() => {
  let el = null, show = null, raf = 0, st = null;
  const $ = (s) => el.querySelector(s);
  const pages = (doc) => doc.pages.filter((p) => !p.skip);

  const fit = (cv) => {
    const dpr = window.devicePixelRatio || 1, r = cv.parentElement.getBoundingClientRect();
    const W = Math.max(2, Math.round(r.width * dpr)), H = Math.max(2, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  };
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  const loop = (now) => {
    if (!el) return;
    fit(st.screen); fit(st.ink);
    show.frame(now);
    drawInk(now);
    const list = show.pages, i = show.idx;
    $('.count').textContent = `${i + 1} / ${list.length}${show.stepsLeft() > 0 ? '  ·  ' + show.stepsLeft() + ' more' : ''}`;
    $('.progress i').style.width = (((i + 1) / list.length) * 100).toFixed(2) + '%';
    const clock = fmt(now - st.startedAt);
    $('.clock').textContent = clock;
    if (st.presenter) $('.pv-clock').textContent = `${clock}   ·   ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    raf = requestAnimationFrame(loop);
  };

  // ---------- pen & laser ----------
  const drawInk = (now) => {
    const c = st.ink.getContext('2d'), W = st.ink.width, H = st.ink.height;
    c.clearRect(0, 0, W, H);
    const r = show.region(), strokes = st.inks.get(show.idx) || [];
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of strokes) {
      c.strokeStyle = s.color; c.lineWidth = s.w * r.s; c.globalAlpha = s.hl ? 0.4 : 1;
      c.beginPath(); s.pts.forEach(([x, y], k) => (k ? c.lineTo(r.x + x * r.w, r.y + y * r.h) : c.moveTo(r.x + x * r.w, r.y + y * r.h))); c.stroke();
    }
    c.globalAlpha = 1;
    if (st.tool === 'laser') {
      st.trail = st.trail.filter((p) => now - p.t < 260);
      st.trail.forEach((p, k) => { const a = 1 - (now - p.t) / 260; c.beginPath(); c.arc(p.x, p.y, 4 + 8 * a * (k / st.trail.length), 0, Math.PI * 2); c.fillStyle = `rgba(255,40,40,${(a * 0.5).toFixed(3)})`; c.fill(); });
      if (st.mouse) { const [x, y] = st.mouse; c.shadowColor = 'rgba(255,0,0,.9)'; c.shadowBlur = 18; c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fillStyle = '#ff2a2a'; c.fill(); c.shadowBlur = 0; }
    }
  };
  const toCanvas = (e) => { const b = st.ink.getBoundingClientRect(), dpr = st.ink.width / b.width; return [(e.clientX - b.left) * dpr, (e.clientY - b.top) * dpr]; };
  const setTool = (t) => {
    st.tool = st.tool === t ? null : t;
    el.classList.toggle('pen-on', st.tool === 'pen' || st.tool === 'marker');
    el.classList.toggle('laser-on', st.tool === 'laser');
    CC.$$('.bar [data-tool]', el).forEach((b) => b.classList.toggle('on', b.dataset.tool === st.tool));
  };

  const onDown = (e) => {
    if (e.target.closest('.bar,.grid,.pv,.notes')) return;
    const [x, y] = toCanvas(e);
    if (st.tool === 'pen' || st.tool === 'marker') {
      const r = show.region();
      const s = { pts: [[(x - r.x) / r.w, (y - r.y) / r.h]], color: st.tool === 'marker' ? '#ffe14d' : st.penColor, w: st.tool === 'marker' ? 26 : 5, hl: st.tool === 'marker' };
      if (!st.inks.has(show.idx)) st.inks.set(show.idx, []);
      st.inks.get(show.idx).push(s); st.drawing = s;
      st.ink.setPointerCapture(e.pointerId);
      return;
    }
    if (st.tool === 'laser') return;
    if (e.button !== 0) return;
    const v = show.videoAt(x, y);
    if (v) { show.toggleVideo(v); return; }
    if (e.clientX < innerWidth / 5) show.prev(); else show.next();
  };
  const onMove = (e) => {
    st.lastMove = performance.now(); el.classList.remove('idle');
    const [x, y] = toCanvas(e);
    st.mouse = [x, y];
    if (st.tool === 'laser') st.trail.push({ x, y, t: performance.now() });
    if (st.drawing) { const r = show.region(); st.drawing.pts.push([(x - r.x) / r.w, (y - r.y) / r.h]); }
    const overVideo = !st.tool && show.videoAt(x, y);
    st.ink.style.cursor = overVideo ? 'pointer' : '';
  };
  const onUp = () => { st.drawing = null; };

  // ---------- views ----------
  const renderNext = () => {
    if (!st.presenter) return;
    const c = $('.pv-next'), nx = show.pages[show.idx + 1];
    const box = c.parentElement.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!nx) { c.width = 2; c.height = 2; $('.pv-nextlabel').textContent = 'End of show'; }
    else {
      const s = Math.min((box.width - 4) / nx.w, 230 / nx.h) * dpr;
      const t = CC.R.pageCanvas(nx, show.doc, s);
      c.width = t.width; c.height = t.height; c.getContext('2d').drawImage(t, 0, 0);
      c.style.width = t.width / dpr + 'px'; c.style.height = t.height / dpr + 'px';
      $('.pv-nextlabel').textContent = `Next: slide ${show.idx + 2}${nx.name ? ' — ' + nx.name : ''}`;
    }
  };
  const onSlide = () => {
    if (!el || !show) return;
    const p = show.page;
    $('.notes').textContent = p.notes || 'No speaker notes for this slide.';
    $('.pv-notes').textContent = p.notes || 'No speaker notes for this slide.';
    renderNext();
  };
  const toggleGrid = () => {
    const g = $('.grid');
    if (g.classList.toggle('on')) {
      g.innerHTML = '';
      show.pages.forEach((p, i) => {
        const t = CC.R.thumb(p, show.doc, 260, 160);
        g.appendChild(CC.el('button', { class: i === show.idx ? 'on' : '', onclick: () => { g.classList.remove('on'); show.goto(i); } }, t, CC.el('span', {}, `${i + 1}${p.name ? ' · ' + p.name : ''}`)));
      });
    }
  };
  // spotlight (2.6): the room sees only a round patch of the slide, following the pointer. Moves with the pointer
  // only; nothing runs while it stands still.
  const spotlight = () => { const sp = $('.spot'); sp.classList.toggle('on'); st.spot = sp.classList.contains('on'); if (st.spot) el.classList.remove('idle'); };
  const spotMove = (e) => { if (!st.spot) return; const r = st.ink.getBoundingClientRect(), sp = $('.spot'); sp.style.setProperty('--sx', e.clientX - r.left + 'px'); sp.style.setProperty('--sy', e.clientY - r.top + 'px'); };
  // break screen (2.6): "Short break" with minutes counting down (5 to start, ↑ ↓ to change). Its once-a-second
  // tick runs only while it is up, and stops with it.
  const tick = () => { if (!st.brk) return; const left = Math.max(0, Math.round((st.brk.end - Date.now()) / 1000)); $('.brk-t').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; };
  const pause = () => {
    const b = $('.brk');
    if (st.brk) { clearInterval(st.brk.timer); st.brk = null; b.classList.remove('on'); return; }
    st.brk = { end: Date.now() + 5 * 60000, timer: setInterval(tick, 1000) };
    tick(); b.classList.add('on');
  };
  const blank = (color) => { const b = $('.blank'); const on = b.dataset.c !== color; b.dataset.c = on ? color : ''; b.style.background = color; b.classList.toggle('on', on); };

  const key = (e) => {
    if (!el) return;
    const k = e.key;
    e.stopPropagation();
    if (/^[0-9]$/.test(k)) { st.jump += k; $('.jump').textContent = 'Go to slide ' + st.jump; $('.jump').classList.add('on'); e.preventDefault(); return; }
    if (k === 'Enter' && st.jump) { show.goto(CC.clamp(parseInt(st.jump, 10) - 1, 0, show.pages.length - 1)); st.jump = ''; $('.jump').classList.remove('on'); e.preventDefault(); return; }
    if (st.jump && k === 'Escape') { st.jump = ''; $('.jump').classList.remove('on'); return; }
    if (st.brk && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); st.brk.end = Math.max(Date.now() + 60000, st.brk.end + (k === 'ArrowUp' ? 60000 : -60000)); tick(); return; }
    if (st.brk && k !== 'c' && k !== 'C' && k !== '?' && k !== '/') { e.preventDefault(); pause(); return; }   // any other key ends the break first
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); if ($('.blank').classList.contains('on')) blank($('.blank').dataset.c); else show.next(); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); show.prev(); }
    else if (k === 'Escape') { if ($('.grid').classList.contains('on')) toggleGrid(); else if (st.tool) setTool(st.tool); else stop(); }
    else if (k === 'Home') show.goto(0);
    else if (k === 'End') show.goto(show.pages.length - 1);
    else {
      const c = k.toLowerCase();
      if (c === 'n') { el.classList.toggle('with-notes'); }
      else if (c === 'p') togglePresenter();
      else if (c === 'g') toggleGrid();
      else if (c === 'b') blank('#000');
      else if (c === 's') spotlight();
      else if (c === 'c') pause();
      else if (c === 'w') blank('#fff');
      else if (c === 'l') setTool('laser');
      else if (c === 'd') setTool('pen');
      else if (c === 'h') setTool('marker');
      else if (c === 'e') { st.inks.delete(show.idx); }
      else if (c === 'a') { show.auto = !show.auto; CC.toast(show.auto ? 'Autoplay on' : 'Autoplay off'); }
      else if (c === 'm') { st.muted = !st.muted; for (const n of show.page.items) { const en = CC.Media.entry(n, show.pool); if (en) en.v.muted = st.muted || !!n.muted; } if (st.music) st.music.muted = st.muted; CC.toast(st.muted ? 'Sound off' : 'Sound on'); }
      else if (c === '?' || c === '/') CC.toast('→ next · ← back · B/W blank · S spotlight · C break · G all slides · P presenter view · N notes · D pen · H highlighter · L laser · E erase ink · M mute · A autoplay · type a number + Enter to jump', 7000);
    }
  };
  const togglePresenter = () => { st.presenter = !st.presenter; el.classList.toggle('presenter', st.presenter); requestAnimationFrame(renderNext); };

  let shell = null, starting = false;
  const start = async (opts = {}) => {
    if (el || starting) return;
    starting = true;
    const doc = CC.E.doc;
    // ask for full screen right away, while the click still counts as the user's gesture
    shell = CC.el('div', { class: 'present-shell' + (opts.windowed ? ' windowed' : '') });
    document.body.appendChild(shell);
    if (!opts.windowed && shell.requestFullscreen) shell.requestFullscreen().catch(() => {});
    // While the pictures and videos load, the screen is an empty box: Escape (or leaving full screen) gives up at once,
    // instead of waiting with no way out for the loading to end and the show to start anyway.
    let gaveUp = false;
    const giveUp = () => { if (gaveUp) return; gaveUp = true; if (shell) { shell.remove(); shell = null; } if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
    const escWait = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); giveUp(); } };
    const fsWait = () => { if (!opts.windowed && !document.fullscreenElement) giveUp(); };
    document.addEventListener('keydown', escWait, true);
    if (!opts.windowed) setTimeout(() => { if (!gaveUp && starting) document.addEventListener('fullscreenchange', fsWait); }, 400);
    try { await Promise.all([CC.R.preload(doc), CC.Media.preload(doc)]); } finally { starting = false; document.removeEventListener('keydown', escWait, true); document.removeEventListener('fullscreenchange', fsWait); }
    if (gaveUp) return;
    let list = opts.pages || pages(doc);
    if (!list.length) { shell.remove(); shell = null; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); return CC.toast('Every page is hidden from the slideshow.'); }
    let first = 0;
    if (opts.fromCurrent) first = Math.max(0, list.findIndex((p) => p.id === CC.E.page));
    CC.Media.stopPreviews();
    const sh = doc.show || {};
    const windowed = !!opts.windowed;
    el = CC.el('div', { class: 'present' + (opts.notes ? ' with-notes' : '') + (windowed ? ' windowed' : ''), tabindex: '0' },
      CC.el('div', { class: 'stage' }, CC.el('canvas', { class: 'screen' }), CC.el('canvas', { class: 'ink' }), CC.el('div', { class: 'spot' }), CC.el('div', { class: 'blank' }), CC.el('div', { class: 'brk' }, CC.el('b', {}, 'Short break'), CC.el('span', { class: 'brk-t' }), CC.el('small', {}, '↑ ↓ change the time · C to go on'))),
      CC.el('aside', { class: 'pv' },
        CC.el('div', { class: 'pv-clock' }), CC.el('div', { class: 'pv-nextlabel' }), CC.el('div', { class: 'pv-nextbox' }, CC.el('canvas', { class: 'pv-next' })),
        CC.el('div', { class: 'pv-label' }, 'Speaker notes'), CC.el('div', { class: 'pv-notes' })),
      CC.el('div', { class: 'notes' }),
      CC.el('div', { class: 'progress' + (sh.progress === false ? ' off' : '') }, CC.el('i')),
      CC.el('div', { class: 'grid' }),
      CC.el('div', { class: 'jump' }),
      CC.el('div', { class: 'bar' },
        CC.el('button', { title: 'Back (←)', onclick: () => show.prev() }, '‹'),
        CC.el('span', { class: 'count' }),
        CC.el('button', { title: 'Next (→ or Space)', onclick: () => show.next() }, '›'),
        CC.el('span', { class: 'clock' }, '0:00'),
        CC.el('i', { class: 'sep' }),
        CC.el('button', { 'data-tool': 'pen', title: 'Pen (D)', onclick: () => setTool('pen') }, '✎'),
        CC.el('button', { 'data-tool': 'marker', title: 'Highlighter (H)', onclick: () => setTool('marker') }, '▍'),
        CC.el('button', { 'data-tool': 'laser', title: 'Laser pointer (L)', onclick: () => setTool('laser') }, '◉'),
        CC.el('input', { type: 'color', value: '#ff3b3b', title: 'Pen colour', oninput: (e) => (st.penColor = e.target.value) }),
        CC.el('button', { title: 'Erase ink on this slide (E)', onclick: () => st.inks.delete(show.idx) }, '⌫'),
        CC.el('i', { class: 'sep' }),
        CC.el('button', { title: 'All slides (G)', onclick: toggleGrid }, '▦'),
        CC.el('button', { title: 'Speaker notes (N)', onclick: () => el.classList.toggle('with-notes') }, 'Notes'),
        CC.el('button', { title: 'Presenter view: next slide, notes, clock (P)', onclick: togglePresenter }, 'Presenter'),
        CC.el('button', { title: 'Plays by itself (A)', onclick: () => { show.auto = !show.auto; CC.toast(show.auto ? 'Autoplay on' : 'Autoplay off'); } }, 'Auto'),
        CC.el('button', { title: 'Keys (?)', onclick: () => key({ key: '?', stopPropagation() {}, preventDefault() {} }) }, '?'),
        CC.el('button', { class: 'exit', onclick: () => stop() }, windowed ? 'Close' : 'Exit')));
    shell.appendChild(el);
    st = { screen: $('.screen'), ink: $('.ink'), inks: new Map(), trail: [], tool: null, penColor: '#ff3b3b', jump: '', presenter: false, startedAt: performance.now(), lastMove: performance.now(), rehearse: !!opts.rehearse };
    fit(st.screen); fit(st.ink);
    const intro = opts.introFrom || null;
    show = new CC.Show({ doc, pages: list, canvas: st.screen, start: first, auto: !!opts.auto || !!sh.auto, loop: !!sh.loop && !opts.single, rehearse: !!opts.rehearse, holdEnd: !!opts.single, introFrom: intro, onSlide, onEnd: () => stop() });
    if (opts.single) show.auto = true;
    st.ink.addEventListener('pointerdown', onDown);
    st.ink.addEventListener('pointermove', onMove);
    st.ink.addEventListener('pointermove', spotMove);
    st.ink.addEventListener('pointerup', onUp);
    st.ink.addEventListener('contextmenu', (e) => { e.preventDefault(); show.prev(); });
    document.addEventListener('keydown', key, true);
    st.idleTimer = setInterval(() => { if (el && performance.now() - st.lastMove > 2500 && !st.tool) el.classList.add('idle'); }, 500);
    if (sh.music && doc.assets[sh.music] && !opts.single) {
      const url = await CC.Media.ready(doc, sh.music);
      if (url) { st.music = new Audio(url); st.music.loop = sh.musicLoop !== false; st.music.volume = CC.clamp(sh.musicVol ?? 0.6, 0, 1); st.music.play().catch(() => {}); }
    }
    if (opts.presenter) togglePresenter();
    if (!windowed) setTimeout(() => document.addEventListener('fullscreenchange', fsChange), 400);
    el.focus();
    onSlide();
    raf = requestAnimationFrame(loop);
  };
  const fsChange = () => { if (!document.fullscreenElement && el) stop(); };
  const stop = () => {
    if (!el) return;
    cancelAnimationFrame(raf);
    clearInterval(st.idleTimer);
    if (st.brk) { clearInterval(st.brk.timer); st.brk = null; }
    if (st.music) { st.music.pause(); st.music = null; }
    document.removeEventListener('keydown', key, true);
    document.removeEventListener('fullscreenchange', fsChange);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const times = show.rehearse ? show.times : null, list = show.pages;
    show.destroy(); show = null;
    el.remove(); el = null;
    if (shell) { shell.remove(); shell = null; }
    CC.E.req();
    if (times && Object.keys(times).length) {
      const total = Object.values(times).reduce((a, b) => a + b, 0);
      CC.UI.modal('Save these timings?', CC.el('p', { class: 'hint' }, `You spent ${fmt(total * 1000)} in total. Saving makes each slide move on by itself after the time you spent on it.`), [['Discard', null], ['Save timings', 'ok', 'accent']]).then((r) => {
        if (r !== 'ok') return;
        for (const p of list) if (times[p.id]) { p.duration = Math.max(1, CC.round(times[p.id], 1)); p.advance = 'auto'; }
        CC.E.commit(); CC.toast('Timings saved ✓');
      });
    }
  };

  // Preview one slide in the window: its transition (from the slide before) and all its effects.
  const preview = (page) => {
    const doc = CC.E.doc, i = doc.pages.indexOf(page);
    return start({ pages: [page], single: true, windowed: true, introFrom: i > 0 ? doc.pages[i - 1] : null });
  };

  // ---------- export the slideshow as a video file ----------
  const record = async (list, opts = {}) => {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error('This computer can\'t record video from the app. Update the system and try again.');
    const doc = CC.E.doc;
    await Promise.all([CC.R.preload(doc), CC.Media.preload(doc)]);
    const p0 = list[0], W = opts.width || 1920, H = Math.round((W * p0.h) / p0.w / 2) * 2;
    const cv = CC.el('canvas', { width: W, height: H, class: 'rec-canvas' });
    const types = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const ext = /mp4/.test(mime) ? 'mp4' : 'webm';
    const stream = cv.captureStream(opts.fps || 30);
    let ac = null, dest = null;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); dest = ac.createMediaStreamDestination(); dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); } catch (e) { ac = null; }
    const hooked = new WeakSet();
    const hook = (m) => { if (!ac || hooked.has(m)) return; hooked.add(m); try { ac.createMediaElementSource(m).connect(dest); } catch (e) { /* no sound from this clip */ } };
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10e6 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    let cancelled = false, music = null;
    const status = CC.el('div', { class: 'rec-status' }, 'Recording…');
    const box = CC.el('div', { class: 'modal-back rec' }, CC.el('div', { class: 'modal' }, CC.el('h2', {}, 'Making your slideshow video'),
      CC.el('p', { class: 'hint' }, 'It records in real time — keep this window open and in front.'), cv, status,
      CC.el('div', { class: 'modal-actions' }, CC.el('button', { class: 'btn', onclick: () => { cancelled = true; box.remove(); finish(); } }, 'Cancel'))));
    document.body.appendChild(box);
    let show = null, raf = 0, done;
    const ended = new Promise((r) => (done = r));
    const finish = () => done();
    let failed = false;
    rec.onerror = () => { failed = true; finish(); };   // a recorder that stops by itself ends the recording, not the app
    // Whatever happens below, the box goes and the recorder, sound and player are let go: the hidden crawl saw Cancel
    // leave the box up (a recorder that never says it stopped kept `await stopped` waiting for ever).
    try {
      show = new CC.Show({ doc, pages: list, canvas: cv, pool: 'rec:', auto: true, onMedia: hook, onEnd: finish });
      const sh = doc.show || {};
      if (sh.music && doc.assets[sh.music]) {
        const url = await CC.Media.ready(doc, sh.music);
        if (url) { music = new Audio(url); music.loop = sh.musicLoop !== false; music.volume = CC.clamp(sh.musicVol ?? 0.6, 0, 1); hook(music); music.play().catch(() => {}); }
      }
      const t0 = performance.now();
      const tick = (now) => { show.frame(now); status.textContent = `Slide ${show.idx + 1} of ${list.length} · ${fmt(now - t0)}`; raf = requestAnimationFrame(tick); };
      rec.start(500);
      raf = requestAnimationFrame(tick);
      await ended;
      await new Promise((r) => setTimeout(r, cancelled ? 0 : 700));
    } finally {
      cancelAnimationFrame(raf);
      box.remove();
      const stopped = new Promise((r) => { rec.onstop = r; setTimeout(r, cancelled ? 300 : 4000); });   // (the last pieces come with 'stop'; not for ever)
      if (rec.state !== 'inactive') { try { rec.stop(); } catch (e) { /* already stopped */ } await stopped; }
      if (music) music.pause();
      try { if (show) show.destroy(); } catch (e) { /* gone already */ }
      if (ac) ac.close().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
    }
    if (cancelled) return null;
    if (failed || !chunks.length) throw new Error('The video recording stopped on its own. Try again, or try a smaller size.');
    const blob = new Blob(chunks, { type: mime || 'video/webm' });
    return CC.saveOut(CC.safeName(doc.title) + '.' + ext, blob, blob.type);
  };

  return { start, stop, preview, record, active: () => !!el };
})();
