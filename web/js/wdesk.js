'use strict';
// Write's desk furniture (2.11): the things a word processor keeps around the page.
//   · a ruler above the page: inches from the left margin, the margins shaded, and three markers for the
//     paragraph the cursor is in (first line, left side, right side) that can be dragged;
//   · "Page 3 of 7" and a zoom slider at the right end of the status bar, with Cmd/Ctrl + − 0 for zoom.
// It only reads and sets what the Write mode already has (CC.W.x): the indents are the same margin-left,
// text-indent and margin-right the ribbon's indent buttons use, so DOCX and PDF export carry them as before.
// Nothing here runs on a timer. The ruler is redrawn when the page, the zoom, the look or the window changes.

CC.WDesk = (() => {
  const D = {}, el = CC.el, IN = 96, STEP = IN / 8;
  let wrap = null, ruler = null, cv = null, mFirst = null, mLeft = null, mRight = null, mgLeft = null, mgRight = null, box = null, pageLab = null, slider = null, pct = null;
  let raf = 0, drawnKey = '', obs = [], drag = null;

  const X = () => (CC.W && CC.W.x) || null;
  const live = () => !!(wrap && CC.UI && CC.UI.mode === 'write' && X() && X().doc && X().sheet);
  const zoomNow = () => { const x = X(); return (x && x.zoom) || parseFloat(wrap.style.getPropertyValue('--zoom')) || 1; };
  const shown = () => !(CC.UI && CC.UI.prefs && CC.UI.prefs.wruler === false);
  const css = (name, fb) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;

  // ---------- ruler ----------
  const geometry = () => {
    const x = X(), z = zoomNow(), [w] = x.paperSize(), { m, l, r } = x.sides();
    const sr = x.sheet.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    return { z, w, m, l, r, left: sr.left - wr.left + wrap.scrollLeft, width: sr.width };
  };
  const draw = () => {
    raf = 0;
    if (!ruler) return;
    const on = live() && shown();
    ruler.style.display = on ? '' : 'none';
    if (box) box.style.display = live() ? '' : 'none';
    if (!live()) return;
    fit(); pageNow(); zoomShow();
    if (!on) return;
    const g = geometry(), dpr = window.devicePixelRatio || 1, H = 22;
    const root = document.documentElement.classList;
    const key = [g.z, g.w, g.l, g.r, Math.round(g.left), Math.round(g.width), dpr, root.contains('dark'), root.contains('station'), root.contains('rock'), wrap.clientWidth].join('|');
    cv.style.left = Math.round(g.left - wrap.scrollLeft) + 'px';
    if (key !== drawnKey) {
      drawnKey = key;
      const W = Math.max(10, Math.round(g.width));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const paper = css('--ruler-paper', '#ffffff'), edge = css('--ruler-edge', '#dfe5ea'), ink = css('--ruler-ink', '#5b6470');
      c.fillStyle = paper; c.fillRect(0, 0, W, H);
      const lz = g.l * g.z, rz = g.r * g.z;
      c.fillStyle = edge; c.fillRect(0, 0, lz, H); c.fillRect(W - rz, 0, rz, H);   // the margins
      c.fillStyle = ink; c.strokeStyle = ink; c.lineWidth = 1;
      c.font = '10px "Avenir Next","Segoe UI","Noto Sans",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
      const span = g.w - g.l;   // ticks run from the left margin (0) to the right edge of the paper
      for (let i = -Math.floor(g.l / STEP); i * STEP <= span; i++) {
        const px = Math.round((g.l + i * STEP) * g.z) + 0.5;
        const k = ((i % 8) + 8) % 8, h = k === 0 ? 8 : k === 4 ? 6 : k % 2 === 0 ? 4 : 2;
        if (g.z < 0.75 && k % 2) continue;
        c.beginPath(); c.moveTo(px, H); c.lineTo(px, H - h); c.stroke();
        if (k === 0 && i > 0 && i * STEP < span - 4) c.fillText(String(i / 8), px, 2);
      }
    }
    markers();
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(draw); };

  // the paragraph the cursor is in, for the three markers
  const para = () => { const x = X(); if (!x) return []; try { return x.blocksHere().filter((b) => b && b.nodeType === 1 && b !== x.body); } catch (e) { return []; } };
  const read = (b) => { const cs = getComputedStyle(b); return { ml: parseFloat(cs.marginLeft) || 0, mr: parseFloat(cs.marginRight) || 0, ti: parseFloat(cs.textIndent) || 0 }; };
  const markers = () => {
    if (!ruler || drag) return;
    const bs = para(), g = geometry();
    edges(g);
    const inTable = bs[0] && bs[0].closest && bs[0].closest('td,th');
    const ok = bs.length && !inTable;
    [mFirst, mLeft, mRight].forEach((m) => (m.style.display = ok ? '' : 'none'));
    if (!ok) return;
    const v = read(bs[0]), x0 = g.left - wrap.scrollLeft;
    mLeft.style.left = Math.round(x0 + (g.l + v.ml) * g.z) + 'px';
    mFirst.style.left = Math.round(x0 + (g.l + v.ml + v.ti) * g.z) + 'px';
    mRight.style.left = Math.round(x0 + (g.w - g.r - v.mr) * g.z) + 'px';
  };
  const inches = (px) => (Math.abs(px) < 0.5 ? '' : +(px / IN).toFixed(3) + 'in');
  // The grey ends of the ruler are the page's own margins: drag one to set that side for the whole document. They lie
  // under the paragraph marks, so a mark standing on the edge is still the one that is picked up.
  const edges = (g) => {
    const x0 = g.left - wrap.scrollLeft, lw = Math.max(14, g.l * g.z), rw = Math.max(14, g.r * g.z);
    Object.assign(mgLeft.style, { left: Math.round(x0) + 'px', width: Math.round(lw) + 'px' });
    Object.assign(mgRight.style, { left: Math.round(x0 + g.w * g.z - rw) + 'px', width: Math.round(rw) + 'px' });
  };
  const dragSide = (which, e) => {
    const x = X(); if (!x || e.button) return;
    e.preventDefault();
    const g = geometry(), x0 = e.clientX, from = which === 'left' ? g.l : g.r, el0 = which === 'left' ? mgLeft : mgRight;
    let moved = false;
    el0.classList.add('drag');
    try { el0.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the window listeners below still follow */ }
    const move = (ev) => {
      const d = (ev.clientX - x0) / g.z * (which === 'left' ? 1 : -1);
      if (Math.abs(d) < 3 && !moved) return;
      if (x.setSide(which, Math.round((from + d) / STEP) * STEP)) { moved = true; ask(); }
    };
    const up = () => {
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      el0.classList.remove('drag');
      if (moved) { x.changed(); x.ribbon(); }
      ask();
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  };
  const startDrag = (which, e) => {
    const bs = para(); if (!bs.length) return;
    e.preventDefault();
    const g = geometry(), v0 = read(bs[0]), x0 = e.clientX, col = g.w - g.l - g.r;
    drag = { which };
    const el0 = which === 'first' ? mFirst : which === 'left' ? mLeft : mRight;
    el0.classList.add('drag');
    try { el0.setPointerCapture(e.pointerId); } catch (err) { /* no capture: the window listeners below still follow */ }
    const snap = (n) => Math.round(n / STEP) * STEP;
    const move = (ev) => {
      const d = (ev.clientX - x0) / g.z;
      for (const b of bs) {
        if (which === 'left') b.style.marginLeft = inches(Math.max(0, Math.min(col - 96, snap(v0.ml + d))));
        else if (which === 'first') b.style.textIndent = inches(Math.max(-v0.ml, Math.min(col - v0.ml - 96, snap(v0.ti + d))));
        else b.style.marginRight = inches(Math.max(0, Math.min(col - v0.ml - 96, snap(v0.mr - d))));
      }
      const v = read(bs[0]), gx = g.left - wrap.scrollLeft;
      mLeft.style.left = Math.round(gx + (g.l + v.ml) * g.z) + 'px';
      mFirst.style.left = Math.round(gx + (g.l + v.ml + v.ti) * g.z) + 'px';
      mRight.style.left = Math.round(gx + (g.w - g.r - v.mr) * g.z) + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      el0.classList.remove('drag'); drag = null;
      const x = X(); if (x) { x.changed(); if (x.ribbon && document.querySelector('.w-first,.w-hang')) { try { CC.W.markToggles && CC.W.markToggles(); } catch (err) { /* older build */ } } }
      ask();
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  };

  // ---------- page count and zoom ----------
  const pageNow = () => {
    if (!pageLab || !live()) return;
    const x = X(); let starts = [];
    try { starts = x.pageStarts(); } catch (e) { starts = []; }
    const z = zoomNow(), y = (wrap.scrollTop + wrap.clientHeight * 0.4) / z - x.sheet.offsetTop / z;
    let n = 1; for (let i = 0; i < starts.length; i++) if (starts[i].y <= y) n = i + 1;
    const txt = `Page ${n} of ${Math.max(1, starts.length)}`;
    if (pageLab.textContent !== txt) pageLab.textContent = txt;
  };
  const zoomShow = () => {
    if (!slider) return;
    const z = Math.round(zoomNow() * 100);
    if (document.activeElement !== slider) slider.value = z;
    pct.textContent = z + '%';
  };
  D.zoom = (z) => {
    const x = X(); if (!x || !x.setZoom) return;
    x.setZoom(Math.max(0.5, Math.min(2, Math.round(z * 20) / 20)));
    drawnKey = ''; ask();
  };
  // Where the paper is wider than the room for it (a small window, a phone, wide paper on its side) the page is
  // made to fit; a zoom the person picks is never changed, and a wide window gets its 100% back.
  let fitted = null, fitKey = '';
  const fit = () => {
    const x = X(), room = wrap.clientWidth, paper = x && x.paperSize ? x.paperSize()[0] : 0, narrow = paper + 20 > room, key = room + '/' + paper;
    if (!x || !x.setZoom || !room || !paper || key === fitKey) return;
    fitKey = key;
    const z = zoomNow();
    if (fitted === null ? z !== 1 : z !== fitted) return;
    const want = narrow ? Math.max(0.5, Math.min(1, Math.floor((room - 20) / paper * 20) / 20)) : 1;
    fitted = narrow ? want : null;
    if (want !== z) x.setZoom(want);
  };
  const keys = (e) => {
    if (!live() || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key;
    if (k !== '=' && k !== '+' && k !== '-' && k !== '_' && k !== '0') return;
    if (document.querySelector('.modal-back,.pal-back,.pv,.terms-back,.home-back')) return;
    e.preventDefault(); e.stopPropagation();
    D.zoom(k === '0' ? 1 : zoomNow() + (k === '-' || k === '_' ? -0.1 : 0.1));
  };

  // ---------- set up, once the Write screen exists ----------
  D.init = () => {
    const host = document.getElementById('writer');
    wrap = host && host.querySelector('.w-wrap');
    const main = host && host.querySelector('.w-main');
    if (!wrap || !main || ruler) return;
    const mk = (cls, title, which) => el('i', { class: 'w-rm ' + cls, title, onpointerdown: (e) => startDrag(which, e) });
    mFirst = mk('first', 'First line: drag to indent only the first line of the paragraph', 'first');
    mLeft = mk('left', 'Left side: drag to move the whole paragraph in', 'left');
    mRight = mk('right', 'Right side: drag to bring the right edge of the paragraph in', 'right');
    mgLeft = el('i', { class: 'w-mg l', title: 'Left margin of the page: drag to make it wider or narrower', onpointerdown: (e) => dragSide('left', e) });
    mgRight = el('i', { class: 'w-mg r', title: 'Right margin of the page: drag to make it wider or narrower', onpointerdown: (e) => dragSide('right', e) });
    // two fingers apart or together change the size of the page (the Mac's own gesture, and Ctrl + wheel elsewhere)
    let pinch = 1, raf = 0;
    const pinchTo = (z) => { pinch = Math.min(2, Math.max(0.5, z)); if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (Math.abs(pinch - zoomNow()) > 0.024) D.zoom(pinch); }); };
    let from = 1;
    wrap.addEventListener('gesturestart', (e) => { e.preventDefault(); from = zoomNow(); });
    wrap.addEventListener('gesturechange', (e) => { e.preventDefault(); pinchTo(from * e.scale); });
    let last = 0;
    wrap.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (e.timeStamp - last > 400) pinch = zoomNow(); last = e.timeStamp; pinchTo(pinch * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 120)); }, { passive: false });
    cv = el('canvas', { class: 'w-ruler-cv' });
    ruler = el('div', { class: 'w-ruler', 'aria-hidden': 'true' }, cv, mgLeft, mgRight, mFirst, mLeft, mRight);   // (not no-t: its markers' tips follow the language)
    host.insertBefore(ruler, main);

    pageLab = el('span', { class: 'w-pageof', title: 'The page in view, and how many pages this document prints on' }, 'Page 1 of 1');
    slider = el('input', { type: 'range', min: 50, max: 200, step: 5, value: 100, title: 'Zoom', 'aria-label': 'Zoom', oninput: (e) => D.zoom(+e.target.value / 100) });
    pct = el('button', { class: 'w-zpct', title: 'Back to 100%', onclick: () => D.zoom(1) }, '100%');
    box = el('div', { class: 'w-zoombox' }, pageLab,
      el('button', { class: 'w-zb', title: 'Zoom out', onclick: () => D.zoom(zoomNow() - 0.1) }, '−'), slider,
      el('button', { class: 'w-zb', title: 'Zoom in', onclick: () => D.zoom(zoomNow() + 0.1) }, '+'), pct);
    host.appendChild(box);
    if (!(X() && X().setZoom)) { slider.style.display = 'none'; box.querySelectorAll('.w-zb,.w-zpct').forEach((b) => (b.style.display = 'none')); }

    wrap.addEventListener('scroll', ask, { passive: true });
    document.addEventListener('selectionchange', () => { if (live() && !drag) ask(); });
    host.addEventListener('keydown', keys, true);
    window.addEventListener('resize', ask);
    const sheet = X() && X().sheet;
    if (window.ResizeObserver) { const ro = new ResizeObserver(ask); ro.observe(wrap); if (sheet) ro.observe(sheet); obs.push(ro); }
    // the page setup, the zoom and the look are all style or class changes: redraw after any of them
    const mo = new MutationObserver(() => { drawnKey = ''; ask(); });
    if (sheet) mo.observe(sheet, { attributes: true, attributeFilter: ['style'] });
    mo.observe(wrap, { attributes: true, attributeFilter: ['style'] });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const app = document.getElementById('app'); if (app) mo.observe(app, { attributes: true, attributeFilter: ['class'] });
    const st = host.querySelector('.w-status'); if (st) mo.observe(st, { childList: true });   // the word count changed: so may the page count
    obs.push(mo);

    // a switch for the ruler on the Page tab of the ribbon
    if (CC.W.extra && CC.W.extra.layout) CC.W.extra.layout.push((g, tb) => {
      const b = tb('Ruler', () => { CC.UI.prefs.wruler = !shown(); CC.store.set('prefs', CC.UI.prefs); drawnKey = ''; ask(); if (X().ribbon) X().ribbon(); }, 'Show or hide the ruler above the page');
      b.classList.toggle('on', shown());
      return g(b);
    });
    ask();
  };
  D.refresh = () => { drawnKey = ''; ask(); };
  D._ = { geometry, para, read, markers, pageNow };
  return D;
})();
