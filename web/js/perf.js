'use strict';
// The speed log. EPIC PDF watches itself: when the window freezes, or frames come late while you are moving
// something, it writes one line saying how long and what it was busy with. Timings and counts only, never
// anything that is in a design. Mac: ~/Library/Logs/EPIC PDF/speed.log. View ▸ Speed meter shows it live.

CC.VERSION = '2.12';
CC.Perf = (() => {
  const P = { show: false, lines: [] };
  const work = [];   // recent pieces of work that took a while: { label, ms, at }
  let hud = null, lastLog = 0, logged = 0;
  let active = false, lastFrame = 0, lastRaf = 0, burst = null, shownFps = 0, lastSlow = '', lastInput = 0;
  let tot = { bursts: 0, n: 0, sum: 0, late: 0, worst: 0, at: performance.now() - 45000 };
  for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown']) window.addEventListener(t, () => { lastInput = performance.now(); beatStart(); }, { capture: true, passive: true });

  P.note = (label, ms) => { if (ms >= 1) { work.push({ label, ms, at: performance.now() }); if (work.length > 300) work.shift(); } };
  P.wrap = (obj, name, label) => {
    const f = obj && obj[name]; if (typeof f !== 'function') return;
    obj[name] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { P.note(label, performance.now() - t); } };
  };
  const busyWith = (since) => {
    const sum = {};
    for (const w of work) if (w.at >= since) sum[w.label] = (sum[w.label] || 0) + w.ms;
    return Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round(v)}ms`).join(', ') || 'nothing of its own';
  };
  const where = () => {
    const E = CC.E, U = CC.UI || {};
    if (!E || !E.doc) return '';
    const p = E.activePage(), cv = E.canvas;
    return `doing=${E.drag ? E.drag.type : E.editing ? 'typing' : 'looking'} tool=${E.tool} mode=${U.mode || '?'} panel=${(U.curPanel && U.curPanel()) || 'none'} pages=${E.doc.pages.length} things=${p ? p.items.length : 0} zoom=${Math.round(E.view.z * 100)}% screen=${cv ? cv.width + 'x' + cv.height : '?'}`;
  };
  const log = (what) => {
    const now = performance.now();
    lastSlow = what.replace(/ \|.*/, '');
    if (now - lastLog < 2000 || logged > 200) return draw();
    lastLog = now; logged++;
    write(what);
  };
  const write = (what) => {
    const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`;
    const line = `${stamp} v${CC.VERSION || '?'} ${what} | ${where()}`;
    P.lines.push(line); if (P.lines.length > 100) P.lines.shift();
    if (CC.Host.kind) CC.Host.call('log', { line }).catch(() => {});
    draw();
  };

  // frames: the editor tells us each time it draws. While it keeps drawing we time the screen's own frames.
  const tick = (now) => {
    if (!active) return;
    if (lastRaf) {
      const gap = now - lastRaf;
      burst.n++; burst.sum += gap; if (gap > 50) burst.late++; if (gap > burst.worst) burst.worst = gap;
    }
    lastRaf = now;
    if (now - lastFrame > 400) {   // the hand stopped: sum the burst up
      active = false;
      const b = burst; burst = null;
      if (b.n >= 8) {
        shownFps = Math.round(1000 / (b.sum / b.n));
        tot.bursts++; tot.n += b.n; tot.sum += b.sum; tot.late += b.late; if (b.worst > tot.worst) tot.worst = b.worst;
        if (now - tot.at > 60000) {   // once a minute of use: how it has been running, slow or not
          write(`summary: ${Math.round(1000 / (tot.sum / tot.n))} frames/s over ${tot.bursts} moves, ${Math.round(tot.late * 100 / tot.n)}% of frames late, worst ${Math.round(tot.worst)}ms`);
          tot = { bursts: 0, n: 0, sum: 0, late: 0, worst: 0, at: now };
        }
        if (b.late / b.n > 0.08 || b.worst > 140) log(`slow ${b.what}: ${shownFps} frames/s, ${b.late} of ${b.n} late, worst ${Math.round(b.worst)}ms, drawing ${(b.draw / b.frames).toFixed(1)}ms each; busy with: ${busyWith(b.at)}`);
      }
      draw();
      return;
    }
    requestAnimationFrame(tick);
  };
  P.frame = (ms) => {
    const now = performance.now();
    lastFrame = now;
    if (!active) {
      active = true; lastRaf = 0;
      const E = CC.E;
      burst = { n: 0, sum: 0, late: 0, worst: 0, draw: 0, frames: 0, at: now, what: E && E.drag ? E.drag.type : E && E.editing ? 'typing' : 'scroll/zoom' };
      requestAnimationFrame(tick);
    }
    burst.draw += ms; burst.frames++;
    if (CC.E && CC.E.drag) burst.what = CC.E.drag.type;
  };

  // freezes: a clock that should tick every 100 ms; a late tick means the window was stuck.
  // The clock only runs while the app is being used. It starts with the first touch of the mouse or keyboard and
  // stops itself after five quiet seconds, so an app left open in the background costs nothing here.
  let beat = 0, beatT = 0;
  const beatStart = () => {
    if (beatT) return;
    beat = performance.now();
    beatT = setInterval(() => {
      const now = performance.now(), late = now - beat - 100;
      if (late > 180 && !document.hidden && now - lastInput < late + 1500) log(`freeze ${Math.round(late)}ms; busy with: ${busyWith(beat)}`);
      beat = now;
      if (now - lastInput > 5000 || document.hidden) { clearInterval(beatT); beatT = 0; }
    }, 100);
  };
  document.addEventListener('visibilitychange', () => { beat = performance.now(); });

  const draw = () => {
    if (!P.show) { if (hud) { hud.remove(); hud = null; } return; }
    if (!hud) { hud = CC.el('div', { class: 'speedhud' }); document.body.appendChild(hud); }
    hud.textContent = `${shownFps || '–'} frames/s${lastSlow ? ' · last slow: ' + lastSlow : ' · nothing slow yet'}`;
  };
  P.toggle = () => { P.show = !P.show; draw(); if (P.show) CC.toast('Speed meter on. Slow moments are also written to the speed log.', 4000); };

  P.init = () => {
    P.wrap(CC.History.prototype, 'snap', 'undo step');
    P.wrap(CC.X, 'designFile', 'making the file');
    P.wrap(CC.Docs, 'render', 'page strip');
    P.wrap(CC.R, 'thumb', 'small page picture');
    P.wrap(CC.UI, 'saveAuto', 'safety copy');
    P.wrap(CC.UI, 'renderInspector', 'side panel');
  };
  return P;
})();
