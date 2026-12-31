'use strict';
// Motion: element animations (entrances, emphasis, exits, motion paths), the build order
// of a slide, and slide transitions. Everything is painted on canvas by EPIC's own code.
//
// An animation lives on the element it moves:  n.anims = [{ id, phase, fx, start, dur,
// delay, ease, dir, repeat, dx, dy, seq }]. `seq` orders all animations of a slide.

CC.Motion = (() => {
  const M = {};
  const PI = Math.PI;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // ---------- easing ----------
  const EASE = {
    linear: (t) => t,
    smooth: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    in: (t) => t * t * t,
    back: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    bounce: (t) => {
      const n1 = 7.5625, d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
      if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
      return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
    elastic: (t) => (t <= 0 || t >= 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * PI) / 3)) + 1),
  };
  M.EASE = EASE;
  M.EASES = [['smooth', 'Smooth'], ['out', 'Soft landing'], ['in', 'Speed up'], ['linear', 'Steady'], ['back', 'Overshoot'], ['bounce', 'Bounce'], ['elastic', 'Springy']];
  M.DIRS = [['left', 'From left'], ['right', 'From right'], ['up', 'From top'], ['down', 'From bottom']];

  // distance that takes an element fully off the slide in a direction
  const offSlide = (n, g, dir) => (dir === 'left' ? [-(n.x + n.w + 30), 0] : dir === 'right' ? [g.pw - n.x + 30, 0] : dir === 'up' ? [0, -(n.y + n.h + 30)] : [0, g.ph - n.y + 30]);
  const nudge = (n, dir, k) => { const d = Math.max(50, Math.max(n.w, n.h) * k); return dir === 'left' ? [-d, 0] : dir === 'right' ? [d, 0] : dir === 'up' ? [0, -d] : [0, d]; };

  // ---------- entrances (also played backwards as exits) ----------
  // f(state, eased, raw, node, geometry, dir)
  const IN = {
    fade: { label: 'Fade', out: 'Fade out', f: (s, e) => { s.a *= clamp01(e); } },
    rise: { label: 'Rise up', out: 'Sink away', f: (s, e, p, n) => { s.a *= clamp01(p * 1.8); s.ty += (1 - e) * Math.max(40, n.h * 0.45); } },
    drop: { label: 'Drop down', out: 'Lift away', f: (s, e, p, n) => { s.a *= clamp01(p * 1.8); s.ty -= (1 - e) * Math.max(40, n.h * 0.45); } },
    glide: { label: 'Glide', out: 'Glide out', dir: true, f: (s, e, p, n, g, d) => { const [x, y] = nudge(n, d || 'left', 0.35); s.a *= clamp01(p * 1.6); s.tx += (1 - e) * x; s.ty += (1 - e) * y; } },
    fly: { label: 'Fly in', out: 'Fly out', dir: true, f: (s, e, p, n, g, d) => { const [x, y] = offSlide(n, g, d || 'left'); s.tx += (1 - e) * x; s.ty += (1 - e) * y; } },
    zoom: { label: 'Zoom', out: 'Zoom out', f: (s, e, p) => { s.a *= clamp01(p * 2); const k = Math.max(0.001, e); s.sx *= k; s.sy *= k; } },
    pop: { label: 'Pop', out: 'Pop away', ease: 'back', f: (s, e, p) => { s.a *= clamp01(p * 3); const k = Math.max(0.001, e); s.sx *= k; s.sy *= k; } },
    focus: { label: 'Zoom down', out: 'Zoom past', f: (s, e) => { s.a *= clamp01(e); const k = 1 + (1 - e) * 0.9; s.sx *= k; s.sy *= k; } },
    spin: { label: 'Spin', out: 'Spin away', f: (s, e, p) => { s.a *= clamp01(p * 1.6); s.rot += (1 - e) * -300; const k = 0.25 + 0.75 * e; s.sx *= k; s.sy *= k; } },
    flip: { label: 'Flip', out: 'Flip away', f: (s, e, p) => { s.a *= clamp01(p * 3); s.sx *= Math.max(0.001, Math.sin(clamp01(e) * PI / 2)); } },
    unfold: { label: 'Unfold', out: 'Fold up', f: (s, e, p) => { s.a *= clamp01(p * 3); s.sy *= Math.max(0.001, e); } },
    swing: { label: 'Swing', out: 'Swing away', ease: 'elastic', f: (s, e, p) => { s.a *= clamp01(p * 3); s.rot += (1 - e) * -40; } },
    bounce: { label: 'Bounce', out: null, ease: 'bounce', f: (s, e, p, n) => { s.a *= clamp01(p * 5); s.ty -= (1 - e) * Math.max(90, n.h * 1.2); } },
    wipe: { label: 'Wipe', out: 'Wipe away', dir: true, ease: 'out', f: (s, e, p, n, g, d) => { s.clip = { kind: 'wipe', dir: d || 'left', e }; } },
    iris: { label: 'Circle reveal', out: 'Circle close', ease: 'out', f: (s, e) => { s.clip = { kind: 'iris', e }; } },
    split: { label: 'Split open', out: 'Split close', ease: 'out', f: (s, e) => { s.clip = { kind: 'split', e }; } },
    blinds: { label: 'Blinds', out: 'Blinds close', ease: 'out', f: (s, e) => { s.clip = { kind: 'blinds', e }; } },
    roll: { label: 'Roll in', out: 'Roll away', dir: true, f: (s, e, p, n, g, d) => { const [x, y] = nudge(n, d || 'left', 1.1); s.a *= clamp01(p * 2); s.tx += (1 - e) * x; s.ty += (1 - e) * y; s.rot += (1 - e) * (d === 'right' || d === 'down' ? 200 : -200); } },
    stretch: { label: 'Stretch', out: 'Squash away', ease: 'back', f: (s, e, p) => { s.a *= clamp01(p * 3); s.sx *= Math.max(0.001, e); s.sy *= 1 + (1 - clamp01(e)) * 0.35; } },
    swoop: { label: 'Swoop in', out: 'Swoop away', f: (s, e, p, n) => { s.a *= clamp01(p * 2); const k = 1 + (1 - e) * 1.6; s.sx *= k; s.sy *= k; s.tx -= (1 - e) * Math.max(120, n.w * 0.8); s.ty -= Math.sin((1 - e) * PI / 2) * Math.max(90, n.h * 0.9); s.rot += (1 - e) * -18; } },
    float: { label: 'Float in', out: 'Float away', ease: 'out', f: (s, e, p, n) => { s.a *= clamp01(e); s.ty += (1 - e) * Math.max(24, n.h * 0.18); const k = 0.94 + 0.06 * e; s.sx *= k; s.sy *= k; } },
    diamond: { label: 'Diamond reveal', out: 'Diamond close', ease: 'out', f: (s, e) => { s.clip = { kind: 'diamond', e }; } },
    blur: { label: 'Soft focus', out: 'Blur out', f: (s, e) => { s.a *= clamp01(e); s.blur += (1 - clamp01(e)) * 24; } },
    type: { label: 'Typewriter', out: 'Backspace', text: true, ease: 'linear', f: (s, e, p, n) => { if (n.kind === 'text') s.chars = Math.round(n.text.length * clamp01(p)); else s.a *= clamp01(p); } },
    words: { label: 'Word by word', out: null, text: true, ease: 'linear', f: (s, e, p, n) => { if (n.kind === 'text') s.words = clamp01(p); else s.a *= clamp01(p); } },
  };
  // ---------- emphasis (returns to normal unless `keep`) ----------
  const EMPH = {
    pulse: { label: 'Pulse', f: (s, p) => { const k = 1 + 0.14 * Math.sin(PI * p); s.sx *= k; s.sy *= k; } },
    heartbeat: { label: 'Heartbeat', f: (s, p) => { const k = 1 + 0.12 * Math.abs(Math.sin(2 * PI * p)) * (1 - p * 0.3); s.sx *= k; s.sy *= k; } },
    shake: { label: 'Shake', f: (s, p, n) => { s.tx += Math.sin(p * PI * 10) * Math.max(6, n.w * 0.04) * (1 - p); } },
    wobble: { label: 'Wobble', f: (s, p) => { s.rot += Math.sin(p * PI * 6) * 11 * (1 - p); } },
    jump: { label: 'Jump', f: (s, p, n) => { s.ty -= Math.sin(PI * p) * Math.max(30, n.h * 0.3); } },
    spin: { label: 'Turn around', f: (s, p) => { s.rot += 360 * EASE.smooth(p); } },
    flash: { label: 'Blink', f: (s, p) => { s.a *= 0.55 + 0.45 * Math.cos(p * PI * 6); } },
    glow: { label: 'Glow', f: (s, p) => { s.glow = Math.max(s.glow, Math.sin(PI * p)); } },
    jelly: { label: 'Jelly', f: (s, p) => { const w = Math.sin(p * PI * 4) * 0.12 * (1 - p); s.sx *= 1 + w; s.sy *= 1 - w; } },
    tada: { label: 'Ta-da', f: (s, p) => { const k = p < 0.2 ? 1 - 0.1 * (p / 0.2) : 1.12 - 0.12 * clamp01((p - 0.85) / 0.15) * 1; s.sx *= k; s.sy *= k; if (p > 0.2 && p < 0.85) s.rot += Math.sin((p - 0.2) * PI * 9) * 5; } },
    float: { label: 'Float', f: (s, p, n) => { s.ty -= Math.sin(2 * PI * p) * Math.max(8, n.h * 0.06); } },
    rock: { label: 'Rock', f: (s, p) => { s.rot += Math.sin(2 * PI * p) * 7; } },
    flipround: { label: 'Flip round', f: (s, p) => { s.sx *= Math.cos(2 * PI * EASE.smooth(p)) || 0.001; } },
    breathe: { label: 'Breathe', f: (s, p) => { const k = 1 + 0.05 * Math.sin(2 * PI * p); s.sx *= k; s.sy *= k; s.a *= 0.9 + 0.1 * Math.cos(2 * PI * p); } },
    grow: { label: 'Grow (stays)', keep: true, f: (s, p) => { const k = 1 + 0.25 * EASE.smooth(p); s.sx *= k; s.sy *= k; } },
    shrink: { label: 'Shrink (stays)', keep: true, f: (s, p) => { const k = 1 - 0.2 * EASE.smooth(p); s.sx *= k; s.sy *= k; } },
    dim: { label: 'Dim (stays)', keep: true, f: (s, p) => { s.a *= 1 - 0.65 * EASE.smooth(p); } },
    tilt: { label: 'Tilt (stays)', keep: true, f: (s, p) => { s.rot += 12 * EASE.smooth(p); } },
  };
  // ---------- motion paths (the element stays where the path ends) ----------
  const PATH = {
    line: { label: 'Straight line', at: (e, dx, dy) => [dx * e, dy * e] },
    arc: { label: 'Arc', at: (e, dx, dy) => { const h = Math.max(80, Math.hypot(dx, dy) * 0.35); return [dx * e, dy * e - Math.sin(PI * e) * h]; } },
    wave: { label: 'Wave', at: (e, dx, dy) => { const L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, a = Math.sin(e * PI * 4) * Math.min(60, L * 0.12); return [dx * e + nx * a, dy * e + ny * a]; } },
    loop: { label: 'Loop the loop', at: (e, dx, dy) => { const r = 70, t = e * 2 * PI; return [dx * e + Math.sin(t) * r, dy * e - (1 - Math.cos(t)) * r]; } },
    zigzag: { label: 'Zigzag', at: (e, dx, dy) => { const L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, t = (e * 4) % 1, a = (t < 0.5 ? t * 4 - 1 : 3 - t * 4) * Math.min(50, L * 0.1) * Math.sin(PI * Math.min(1, e * 8)) * (e < 1 ? 1 : 0); return [dx * e + nx * a, dy * e + ny * a]; } },
    spiral: { label: 'Spiral in', at: (e, dx, dy) => { const r = (1 - e) * Math.max(60, Math.hypot(dx, dy) * 0.3), t = e * 4 * PI; return [dx * e + (Math.cos(t) - 1) * r, dy * e + Math.sin(t) * r]; } },
    swerve: { label: 'S-curve', at: (e, dx, dy) => { const L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, a = Math.sin(e * 2 * PI) * Math.min(90, L * 0.2); return [dx * e + nx * a, dy * e + ny * a]; } },
    bounce: { label: 'Bouncing', at: (e, dx, dy) => [dx * e, dy * e - Math.abs(Math.sin(e * PI * 3)) * 90 * (1 - e)] },
  };
  M.IN = IN; M.EMPH = EMPH; M.PATH = PATH;
  M.PHASES = [['in', 'Entrance'], ['emph', 'Emphasis'], ['out', 'Exit'], ['path', 'Motion path']];
  M.effectsFor = (phase) => {
    if (phase === 'in') return Object.entries(IN).map(([k, v]) => [k, v.label]);
    if (phase === 'out') return Object.entries(IN).filter(([, v]) => v.out).map(([k, v]) => [k, v.out]);
    if (phase === 'emph') return Object.entries(EMPH).map(([k, v]) => [k, v.label]);
    return Object.entries(PATH).map(([k, v]) => [k, v.label]);
  };
  M.label = (a) => {
    const t = a.phase === 'in' ? IN[a.fx] && IN[a.fx].label : a.phase === 'out' ? IN[a.fx] && IN[a.fx].out : a.phase === 'emph' ? EMPH[a.fx] && EMPH[a.fx].label : PATH[a.fx] && PATH[a.fx].label;
    return t || a.fx;
  };
  M.hasDir = (a) => (a.phase === 'in' || a.phase === 'out') && IN[a.fx] && IN[a.fx].dir;
  M.newAnim = (phase, fx, seq) => {
    const def = phase === 'emph' ? EMPH[fx] : phase === 'path' ? PATH[fx] : IN[fx];
    return {
      id: CC.uid('m'), phase, fx, start: 'click', dur: phase === 'emph' ? 0.8 : phase === 'path' ? 1.4 : fx === 'type' || fx === 'words' ? 1.6 : 0.7,
      delay: 0, ease: (def && def.ease) || (phase === 'out' ? 'in' : phase === 'path' ? 'smooth' : 'out'), dir: 'left', repeat: 1, dx: 300, dy: 0, seq,
    };
  };

  // ---------- the build order of a slide ----------
  M.list = (page) => {
    const out = [];
    for (const n of page.items) for (const a of n.anims || []) out.push({ a, n });
    out.sort((x, y) => (x.a.seq || 0) - (y.a.seq || 0));
    return out;
  };
  M.nextSeq = (page) => M.list(page).reduce((m, x) => Math.max(m, x.a.seq || 0), 0) + 1;
  // steps[0] plays when the slide appears; each "on click" effect starts a new step.
  M.plan = (page) => {
    const steps = [{ items: [], len: 0 }];
    const byNode = new Map();
    let prevStart = 0, prevEnd = 0;
    for (const it of M.list(page)) {
      if (it.n.hidden) continue;
      const a = it.a;
      if (a.start === 'click') { steps.push({ items: [], len: 0 }); prevStart = 0; prevEnd = 0; }
      const st = steps[steps.length - 1];
      const t0 = (a.start === 'after' ? prevEnd : prevStart) + Math.max(0, a.delay || 0);
      const len = Math.max(0.05, a.dur || 0.7) * (a.phase === 'emph' ? Math.max(1, a.repeat || 1) : 1);
      const rec = { a, n: it.n, t0, t1: t0 + len, step: steps.length - 1 };
      st.items.push(rec); st.len = Math.max(st.len, rec.t1);
      prevStart = t0; prevEnd = rec.t1;
      if (!byNode.has(it.n.id)) byNode.set(it.n.id, []);
      byNode.get(it.n.id).push(rec);
    }
    return { steps, byNode };
  };

  // ---------- where an element is at a moment ----------
  // clock(step) → seconds since that step started (−Infinity before, +Infinity when all done)
  M.nodeState = (n, recs, clock, g) => {
    const s = { a: 1, tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, clip: null, chars: null, words: null, blur: 0, glow: 0, hide: false };
    for (const r of recs) {
      const a = r.a, t = clock(r.step) - r.t0;
      if (a.phase === 'in') {
        if (!(t >= 0)) { s.hide = true; continue; }
        s.hide = false;
        const len = r.t1 - r.t0;
        if (t < len) {
          const fx = IN[a.fx] || IN.fade, p = t / len;
          fx.f(s, (EASE[a.ease] || EASE.out)(p), p, n, g, a.dir);
        }
      } else if (a.phase === 'out') {
        if (!(t >= 0)) continue;
        const len = r.t1 - r.t0;
        if (t >= len) { s.hide = true; continue; }
        const fx = IN[a.fx] || IN.fade, p = t / len;
        fx.f(s, 1 - (EASE[a.ease] || EASE.in)(p), 1 - p, n, g, a.dir);
      } else if (a.phase === 'emph') {
        if (!(t >= 0)) continue;
        const fx = EMPH[a.fx] || EMPH.pulse, len = r.t1 - r.t0;
        if (t >= len) { if (fx.keep) fx.f(s, 1, n); continue; }
        const one = len / Math.max(1, a.repeat || 1);
        fx.f(s, fx.keep ? Math.min(1, t / one) : (t % one) / one, n);
      } else if (a.phase === 'path') {
        if (!(t >= 0)) continue;
        const p = clamp01(t / (r.t1 - r.t0)), fx = PATH[a.fx] || PATH.line;
        const [x, y] = fx.at((EASE[a.ease] || EASE.smooth)(p), a.dx || 0, a.dy || 0);
        s.tx += x; s.ty += y;
      }
    }
    return s;
  };

  const canFilter = (() => { try { const c = document.createElement('canvas').getContext('2d'); c.filter = 'blur(2px)'; return c.filter === 'blur(2px)'; } catch (e) { return false; } })();

  const applyClip = (ctx, n, c) => {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2, ang = ((n.rot || 0) * PI) / 180;
    const m = Math.max(n.w, n.h) * 0.5 + 60, W = n.w, H = n.h, x0 = -W / 2, y0 = -H / 2, e = clamp01(c.e);
    ctx.translate(cx, cy); ctx.rotate(ang);
    ctx.beginPath();
    if (c.kind === 'wipe') {
      if (c.dir === 'right') ctx.rect(x0 + W * (1 - e), y0 - m, W * e + m, H + 2 * m);
      else if (c.dir === 'up') ctx.rect(x0 - m, y0 - m, W + 2 * m, m + H * e);
      else if (c.dir === 'down') ctx.rect(x0 - m, y0 + H * (1 - e), W + 2 * m, H * e + m);
      else ctx.rect(x0 - m, y0 - m, m + W * e, H + 2 * m);
    } else if (c.kind === 'iris') ctx.arc(0, 0, e * (Math.hypot(W, H) / 2 + m), 0, 2 * PI);
    else if (c.kind === 'diamond') { const r = e * (W / 2 + H / 2 + 2 * m); ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); }
    else if (c.kind === 'split') ctx.rect(x0 - m, -(H / 2 + m) * e, W + 2 * m, 2 * (H / 2 + m) * e);
    else if (c.kind === 'blinds') { const k = 7, sh = (H + 2 * m) / k; for (let i = 0; i < k; i++) ctx.rect(x0 - m, y0 - m + i * sh, W + 2 * m, sh * e); }
    ctx.clip();
    ctx.rotate(-ang); ctx.translate(-cx, -cy);
  };

  M.paintWith = (ctx, n, doc, k, s) => {
    ctx.save();
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    ctx.translate(cx + s.tx, cy + s.ty);
    if (s.rot) ctx.rotate((s.rot * PI) / 180);
    if (s.sx !== 1 || s.sy !== 1) ctx.scale(s.sx || 0.001, s.sy || 0.001);
    ctx.translate(-cx, -cy);
    ctx.globalAlpha *= clamp01(s.a);
    if (s.blur > 0.4 && canFilter) ctx.filter = `blur(${CC.round(s.blur * k, 1)}px)`;
    else if (s.blur > 0.4) ctx.globalAlpha *= clamp01(1 - s.blur / 24);
    if (s.glow > 0.01) { ctx.shadowColor = `rgba(255,186,60,${CC.round(0.95 * s.glow, 3)})`; ctx.shadowBlur = 46 * s.glow * k; }
    if (s.clip) applyClip(ctx, n, s.clip);
    let node = n;
    if (s.chars != null) node = Object.assign({}, n, { text: n.text.slice(0, s.chars) });
    else if (s.words != null) {
      const parts = n.text.match(/\S+\s*|\s+/g) || [];
      const words = parts.filter((w) => /\S/.test(w)).length, show = Math.round(words * s.words);
      let out = '', c = 0;
      for (const w of parts) { if (/\S/.test(w)) { if (c >= show) break; c++; } out += w; }
      node = Object.assign({}, n, { text: out });
    }
    CC.R.paintNode(ctx, node, doc, k);
    ctx.restore();
  };

  // Paint a page as it looks at a moment of its build.
  M.paintPage = (ctx, page, doc, clock, opts = {}) => {
    const k = opts.k || 1, plan = opts.plan || M.plan(page), g = { pw: page.w, ph: page.h };
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, page.w, page.h); ctx.clip();
    if (!opts.noBg) { ctx.fillStyle = CC.R.paint(ctx, page.bg || '#fff', page.w, page.h); ctx.fillRect(0, 0, page.w, page.h); }
    for (const n of page.items) {
      if (n.hidden) continue;
      const recs = plan.byNode.get(n.id);
      if (!recs) { CC.R.paintNode(ctx, n, doc, k); continue; }
      const s = M.nodeState(n, recs, clock, g);
      if (s.hide || s.a <= 0.002) continue;
      M.paintWith(ctx, n, doc, k, s);
    }
    ctx.restore();
  };

  // ---------- slide transitions ----------
  M.TRANSITIONS = [
    ['none', 'Cut (none)'], ['fade', 'Crossfade'], ['fade-dark', 'Dip to black'], ['fade-light', 'Dip to white'],
    ['push', 'Push'], ['cover', 'Slide over'], ['reveal', 'Slide away'], ['rise', 'Rise'],
    ['wipe', 'Wipe'], ['iris', 'Circle'], ['split', 'Split'], ['blinds', 'Blinds'], ['checker', 'Checkerboard'], ['clock', 'Clock sweep'], ['pixels', 'Pixel dissolve'],
    ['zoom', 'Zoom in'], ['zoom-out', 'Zoom out'], ['spin', 'Whirl'], ['flip', 'Card flip'], ['cube', 'Box turn'], ['glide', 'Glide match (moves matching items)'],
  ];
  M.TRANS_DIR = new Set(['push', 'cover', 'reveal', 'wipe']);
  M.transName = (t) => (t === 'slide' ? 'cover' : t || 'fade'); // older designs used "slide"
  const pixelOrder = (() => { const n = 24 * 14, a = [...Array(n).keys()]; let s = 7; for (let i = n - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } const r = new Array(n); a.forEach((v, i) => (r[v] = i)); return r; })();

  // Draw transition frame p (0..1) from canvas A to canvas B into the rect r of ctx.
  // dir: where the new slide comes from ('right' means it enters moving left).
  M.transition = (ctx, type, A, B, p, r, dir = 'right', back = false) => {
    const e = EASE.smooth(clamp01(p)), W = r.w, H = r.h;
    let d = dir; if (back) d = { right: 'left', left: 'right', up: 'down', down: 'up' }[d] || 'left';
    const vx = d === 'right' ? 1 : d === 'left' ? -1 : 0, vy = d === 'down' ? 1 : d === 'up' ? -1 : 0;
    const draw = (c, x = 0, y = 0, a = 1) => { if (!c) return; ctx.globalAlpha = a; ctx.drawImage(c, r.x + x, r.y + y, W, H); ctx.globalAlpha = 1; };
    const clipped = (path) => { ctx.save(); ctx.beginPath(); path(); ctx.clip(); draw(B); ctx.restore(); };
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, W, H); ctx.clip();
    switch (type) {
      case 'none': draw(B); break;
      case 'fade-dark': case 'fade-light': {
        ctx.fillStyle = type === 'fade-dark' ? '#000' : '#fff'; ctx.fillRect(r.x, r.y, W, H);
        if (p < 0.5) draw(A, 0, 0, 1 - EASE.smooth(p * 2)); else draw(B, 0, 0, EASE.smooth(p * 2 - 1));
        break;
      }
      case 'push': draw(A, -vx * e * W, -vy * e * H); draw(B, vx * (1 - e) * W, vy * (1 - e) * H); break;
      case 'cover': draw(A); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 40; draw(B, vx * (1 - e) * W, vy * (1 - e) * H); break;
      case 'reveal': draw(B); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 40; draw(A, -vx * e * W, -vy * e * H); break;
      case 'rise': draw(A, 0, 0, 1); draw(B, 0, (1 - e) * H * 0.12, e); break;
      case 'wipe': draw(A); clipped(() => {
        if (vx > 0) ctx.rect(r.x + W * (1 - e), r.y, W * e, H); else if (vx < 0) ctx.rect(r.x, r.y, W * e, H);
        else if (vy > 0) ctx.rect(r.x, r.y + H * (1 - e), W, H * e); else ctx.rect(r.x, r.y, W, H * e);
      }); break;
      case 'iris': draw(A); clipped(() => ctx.arc(r.x + W / 2, r.y + H / 2, (e * Math.hypot(W, H)) / 2, 0, 2 * PI)); break;
      case 'split': draw(A); clipped(() => ctx.rect(r.x + (W / 2) * (1 - e), r.y, W * e, H)); break;
      case 'blinds': draw(A); clipped(() => { const k = 9, sh = H / k; for (let i = 0; i < k; i++) ctx.rect(r.x, r.y + i * sh, W, sh * e); }); break;
      case 'checker': draw(A); clipped(() => {
        const cols = 12, rows = Math.max(4, Math.round((cols * H) / W)), cw = W / cols, ch = H / rows;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
          const q = clamp01(p * 1.8 - ((x + (y % 2) * 0.5) / cols) * 0.8);
          if (q > 0) ctx.rect(r.x + x * cw, r.y + y * ch, cw * q + 0.5, ch + 0.5);
        }
      }); break;
      case 'clock': draw(A); clipped(() => { const cx = r.x + W / 2, cy = r.y + H / 2; ctx.moveTo(cx, cy); ctx.arc(cx, cy, Math.hypot(W, H), -PI / 2, -PI / 2 + e * 2 * PI); ctx.closePath(); }); break;
      case 'pixels': draw(A); clipped(() => { const cols = 24, rows = 14, cw = W / cols, ch = H / rows, lim = p * cols * rows; for (let i = 0; i < cols * rows; i++) if (pixelOrder[i] < lim) ctx.rect(r.x + (i % cols) * cw, r.y + Math.floor(i / cols) * ch, cw + 0.6, ch + 0.6); }); break;
      case 'zoom': draw(A, 0, 0, 1); { const k = 0.55 + 0.45 * e; ctx.globalAlpha = clamp01(p * 1.4); ctx.drawImage(B, r.x + (W * (1 - k)) / 2, r.y + (H * (1 - k)) / 2, W * k, H * k); ctx.globalAlpha = 1; } break;
      case 'zoom-out': draw(B); { const k = 1 + 0.6 * e; ctx.globalAlpha = 1 - e; ctx.drawImage(A, r.x + (W * (1 - k)) / 2, r.y + (H * (1 - k)) / 2, W * k, H * k); ctx.globalAlpha = 1; } break;
      case 'spin': {
        ctx.fillStyle = '#000'; ctx.fillRect(r.x, r.y, W, H);
        const half = p < 0.5, q = half ? EASE.in(p * 2) : 1 - EASE.out(p * 2 - 1), c = half ? A : B;
        ctx.translate(r.x + W / 2, r.y + H / 2); ctx.rotate((half ? 1 : -1) * q * PI * 0.9); const k = 1 - q * 0.85; ctx.scale(k, k);
        ctx.globalAlpha = 1 - q * 0.6; ctx.drawImage(c, -W / 2, -H / 2, W, H); break;
      }
      case 'flip': {
        ctx.fillStyle = '#000'; ctx.fillRect(r.x, r.y, W, H);
        const ang = e * PI, c = ang < PI / 2 ? A : B, k = Math.abs(Math.cos(ang)), lift = 1 - Math.sin(ang) * 0.12;
        ctx.translate(r.x + W / 2, r.y + H / 2); ctx.scale(Math.max(0.002, k) * lift, lift);
        ctx.drawImage(c, -W / 2, -H / 2, W, H);
        ctx.fillStyle = `rgba(0,0,0,${CC.round((1 - k) * 0.5, 3)})`; ctx.fillRect(-W / 2, -H / 2, W, H); break;
      }
      case 'cube': {
        ctx.fillStyle = '#000'; ctx.fillRect(r.x, r.y, W, H);
        const s = back ? -1 : 1, wa = W * (1 - e), wb = W * e;
        ctx.save(); ctx.translate(s > 0 ? r.x : r.x + W - wa, r.y); ctx.drawImage(A, 0, 0, Math.max(0.5, wa), H); ctx.fillStyle = `rgba(0,0,0,${CC.round(e * 0.55, 3)})`; ctx.fillRect(0, 0, wa, H); ctx.restore();
        ctx.save(); ctx.translate(s > 0 ? r.x + wa : r.x, r.y); ctx.drawImage(B, 0, 0, Math.max(0.5, wb), H); ctx.fillStyle = `rgba(0,0,0,${CC.round((1 - e) * 0.55, 3)})`; ctx.fillRect(0, 0, wb, H); ctx.restore();
        break;
      }
      default: draw(A); draw(B, 0, 0, e); // fade
    }
    ctx.restore();
  };

  // ---------- glide match: items that appear on both slides travel to their new place ----------
  const mixColor = (a, b, t) => {
    if (typeof a !== 'string' || typeof b !== 'string') return t < 0.5 ? a : b;
    const p = CC.parseColor(a), q = CC.parseColor(b), L = (x, y) => x + (y - x) * t;
    return `rgba(${Math.round(L(p.r, q.r))},${Math.round(L(p.g, q.g))},${Math.round(L(p.b, q.b))},${CC.round(L(p.a, q.a), 3)})`;
  };
  const twinKey = (n) => n.twin || n.id;
  M.glide = (ctx, pa, pb, doc, p, k, clockB, planB) => {
    const e = EASE.smooth(clamp01(p)), L = (x, y) => x + (y - x) * e;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, pb.w, pb.h); ctx.clip();
    ctx.fillStyle = CC.R.paint(ctx, pa.bg || '#fff', pb.w, pb.h); ctx.fillRect(0, 0, pb.w, pb.h);
    ctx.globalAlpha = e; ctx.fillStyle = CC.R.paint(ctx, pb.bg || '#fff', pb.w, pb.h); ctx.fillRect(0, 0, pb.w, pb.h); ctx.globalAlpha = 1;
    const byKey = new Map(), byName = new Map(), used = new Set();
    for (const n of pa.items) { if (n.hidden) continue; byKey.set(twinKey(n), n); if (n.name && n.name.trim()) byName.set(n.kind + ':' + n.name.trim(), n); }
    const pairs = new Map();
    for (const b of pb.items) {
      if (b.hidden) continue;
      const a = byKey.get(twinKey(b)) || byKey.get(b.twin) || (b.name && b.name.trim() ? byName.get(b.kind + ':' + b.name.trim()) : null);
      if (a && a.kind === b.kind && !used.has(a.id)) { pairs.set(b.id, a); used.add(a.id); }
    }
    const sx = pb.w / pa.w, sy = pb.h / pa.h;
    for (const a of pa.items) if (!a.hidden && !used.has(a.id)) { ctx.save(); ctx.globalAlpha = 1 - e; ctx.scale(sx, sy); CC.R.paintNode(ctx, a, doc, k); ctx.restore(); }
    const g = { pw: pb.w, ph: pb.h };
    for (const b of pb.items) {
      if (b.hidden) continue;
      const a = pairs.get(b.id);
      if (!a) {
        const recs = planB && planB.byNode.get(b.id);
        const s = recs ? M.nodeState(b, recs, clockB, g) : null;
        if (s && (s.hide || s.a <= 0.002)) continue;
        ctx.save(); ctx.globalAlpha = e;
        if (s) M.paintWith(ctx, b, doc, k, s); else CC.R.paintNode(ctx, b, doc, k);
        ctx.restore(); continue;
      }
      const m = Object.assign({}, b, {
        x: L(a.x * sx, b.x), y: L(a.y * sy, b.y), w: L(a.w * sx, b.w), h: L(a.h * sy, b.h), rot: L(a.rot || 0, b.rot || 0),
        opacity: L(a.opacity ?? 1, b.opacity ?? 1),
      });
      if (b.kind === 'text') { m.size = L(a.size * Math.min(sx, sy), b.size); m.color = mixColor(a.color, b.color, e); m.lh = L(a.lh || 1.2, b.lh || 1.2); }
      if (b.kind === 'shape' || b.kind === 'path') { m.fill = mixColor(a.fill, b.fill, e); m.stroke = mixColor(a.stroke, b.stroke, e); m.strokeW = L(a.strokeW || 0, b.strokeW || 0); if (b.radius != null || a.radius != null) m.radius = L(a.radius || 0, b.radius || 0); }
      if (b.kind === 'line') { m.stroke = mixColor(a.stroke, b.stroke, e); m.strokeW = L(a.strokeW, b.strokeW); }
      if (b.kind === 'text' && a.text !== b.text) {
        const ma = Object.assign({}, m, { text: a.text }), mb = Object.assign({}, m, { text: b.text });
        if (b.wrap) { ma.w = mb.w = m.w; }
        ctx.save(); ctx.globalAlpha = 1 - e; CC.R.paintNode(ctx, ma, doc, k); ctx.restore();
        ctx.save(); ctx.globalAlpha = e; CC.R.paintNode(ctx, mb, doc, k); ctx.restore();
      } else if (b.kind === 'image' && a.asset !== b.asset) {
        ctx.save(); ctx.globalAlpha = 1 - e; CC.R.paintNode(ctx, Object.assign({}, m, { asset: a.asset, fit: a.fit }), doc, k); ctx.restore();
        ctx.save(); ctx.globalAlpha = e; CC.R.paintNode(ctx, m, doc, k); ctx.restore();
      } else CC.R.paintNode(ctx, m, doc, k);
    }
    ctx.restore();
  };

  // ---------- quick motion: tasteful animations for a whole deck in one go ----------
  M.autoAnimate = (doc, style = 'subtle') => {
    const STY = {
      subtle: { trans: 'fade', title: ['rise', 'out'], body: ['fade', 'out'], pic: ['focus', 'out'], step: 'after', dur: 0.6 },
      lively: { trans: 'push', title: ['glide', 'back'], body: ['rise', 'out'], pic: ['pop', 'back'], step: 'after', dur: 0.7 },
      bold: { trans: 'cube', title: ['fly', 'out'], body: ['wipe', 'out'], pic: ['spin', 'out'], step: 'click', dur: 0.8 },
      glide: { trans: 'glide', title: ['fade', 'out'], body: ['rise', 'out'], pic: ['zoom', 'out'], step: 'after', dur: 0.6 },
    }[style] || null;
    if (!STY) return 0;
    let count = 0;
    for (const page of doc.pages) {
      page.transition = STY.trans;
      for (const n of page.items) n.anims = [];
      const items = page.items.filter((n) => !n.hidden && !n.locked && !n.paint && !(n.w >= page.w * 0.95 && n.h >= page.h * 0.95));
      const texts = items.filter((n) => n.kind === 'text').sort((a, b) => a.y - b.y || a.x - b.x);
      const title = texts.slice().sort((a, b) => b.size - a.size)[0];
      const order = [];
      if (title) order.push([title, STY.title, 'with']);
      for (const t of texts) if (t !== title) order.push([t, STY.body, STY.step]);
      for (const n of items) if (n.kind === 'image' || n.kind === 'chart' || n.kind === 'video') order.push([n, STY.pic, 'after']);
      let seq = 1;
      order.forEach(([n, [fx, ease], start], i) => {
        const a = M.newAnim('in', fx, seq++);
        a.ease = ease; a.dur = STY.dur; a.start = i === 0 ? 'with' : start; a.dir = 'left';
        if (fx === 'fly') a.dir = i % 2 ? 'right' : 'left';
        n.anims = (n.anims || []).concat(a); count++;
      });
    }
    return count;
  };

  // ---------- a little looping preview of an effect (for the effect picker) ----------
  M.chipPreview = (canvas, phase, fx) => {
    const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    const n = { id: 'demo', kind: 'shape', shape: 'rounded', x: W * 0.28, y: H * 0.22, w: W * 0.44, h: H * 0.56, rot: 0, opacity: 1, fill: { kind: 'linear', angle: 35, stops: [[0, '#ffb627'], [1, '#ff6a3d']] }, stroke: null, strokeW: 0, radius: 6 };
    if (phase === 'in' && (fx === 'type' || fx === 'words')) Object.assign(n, { kind: 'text', text: 'Hello there', font: 'Avenir Next', size: H * 0.26, weight: 700, color: '#ff6a3d', align: 'center', lh: 1.1, ls: 0, wrap: true, x: 2, w: W - 4, y: H * 0.3, list: 'none' });
    const a = M.newAnim(phase, fx, 1);
    a.start = 'with'; a.dx = W * 0.3; a.dy = 0; if (phase === 'path') n.x = W * 0.08;
    const rec = { a, n, t0: 0, t1: a.dur * (phase === 'emph' ? 1 : 1), step: 0 };
    let raf = 0, t0 = 0;
    const frame = (now) => {
      if (!t0) t0 = now;
      const total = rec.t1 + 0.7, t = ((now - t0) / 1000) % total;
      c.clearRect(0, 0, W, H);
      const s = M.nodeState(n, [rec], () => (phase === 'out' ? Math.min(t, rec.t1 - 0.001) : t), { pw: W, ph: H });
      if (!s.hide) M.paintWith(c, n, { assets: {}, fonts: {} }, 1, s);
      raf = requestAnimationFrame(frame);
    };
    const still = () => { c.clearRect(0, 0, W, H); CC.R.paintNode(c, n, { assets: {}, fonts: {} }, 1); };
    still();
    return { play: () => { cancelAnimationFrame(raf); t0 = 0; raf = requestAnimationFrame(frame); }, stop: () => { cancelAnimationFrame(raf); still(); } };
  };

  return M;
})();
