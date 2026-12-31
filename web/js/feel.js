'use strict';
// The small things that make the window behave like a desktop app and not like a web page:
// no page menu on a right-click, nothing in the frame drags away as a ghost picture, menus work from the
// keyboard and follow the mouse along the menu bar, pop-ups stay on the screen, the window title carries the
// "unsaved" mark, and the window is only shown once it is fully drawn.

CC.Feel = (() => {
  const F = {};
  const $ = CC.$;
  const editable = (t) => !!(t && t.closest && t.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]'));
  let lastInput = 0;

  // ---------- right-click and dragging ----------
  // A right-click gives this app's own menu where it has one, the system's text menu in a text box, and
  // nothing anywhere else (a web page would offer "Reload" there, which would throw the open design away).
  const guard = () => {
    document.addEventListener('contextmenu', (e) => { if (!e.defaultPrevented && !editable(e.target)) e.preventDefault(); });
    document.addEventListener('dragstart', (e) => {
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      if (t && !t.closest('[draggable="true"]') && !editable(t)) e.preventDefault();
    });
    for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown']) window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });
  };

  // ---------- pop-ups stay on the screen ----------
  const keepOnScreen = (p) => {
    const r = p.getBoundingClientRect();
    if (!r.width) return;
    if (r.right > innerWidth - 6) p.style.left = Math.max(6, innerWidth - r.width - 6) + 'px';
    if (r.bottom > innerHeight - 6) p.style.top = Math.max(6, innerHeight - r.height - 6) + 'px';
  };
  const watchPops = () => {
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('pop')) keepOnScreen(n);
    }).observe(document.body, { childList: true });
  };

  // ---------- menus: keyboard, and sliding along the menu bar ----------
  const openMenuEl = () => document.querySelector('.pop.menu');
  const items = (m) => [...m.querySelectorAll('button:not(:disabled)')];
  const mark = (m, b) => { for (const x of m.querySelectorAll('.kb')) x.classList.remove('kb'); if (b) { b.classList.add('kb'); b.scrollIntoView({ block: 'nearest' }); } };
  const menuKeys = (e) => {
    const m = openMenuEl();
    // a colour or font pop-up: Escape closes it, and nothing under it (a dialog, the selection, an editor) hears the key
    if (!m && e.key === 'Escape' && document.querySelector('.pop')) { CC.UI.closePop(); for (const p of document.querySelectorAll('.pop')) p.remove(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!m || e.metaKey || e.ctrlKey || e.altKey) return;
    const list = items(m), cur = list.indexOf(m.querySelector('.kb'));
    const k = e.key;
    let done = true;
    if (k === 'ArrowDown') mark(m, list[(cur + 1) % list.length]);
    else if (k === 'ArrowUp') mark(m, list[(cur - 1 + list.length) % list.length]);
    else if (k === 'Home') mark(m, list[0]);
    else if (k === 'End') mark(m, list[list.length - 1]);
    else if (k === 'Enter' || k === ' ') { if (cur >= 0) list[cur].click(); else done = false; }
    else if (k === 'Escape') CC.UI.closePop();
    else if ((k === 'ArrowLeft' || k === 'ArrowRight') && m.dataset.menu) {
      const bar = CC.$$('#menus button').filter((b) => b.offsetParent !== null), at = bar.findIndex((b) => b.dataset.menu === m.dataset.menu);   // only the menus on show (Write hides the design-only ones)
      const next = bar[(at + (k === 'ArrowRight' ? 1 : -1) + bar.length) % bar.length];
      if (next) { next.click(); const n = openMenuEl(); if (n) mark(n, items(n)[0]); }
    } else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  };
  const menuBar = () => {
    document.addEventListener('keydown', menuKeys, true);
    // with one menu open, moving along the bar opens the next one, as a menu bar does
    $('#menus').addEventListener('pointerover', (e) => {
      const b = e.target.closest && e.target.closest('#menus button'), m = openMenuEl();
      if (b && m && m.dataset.menu && m.dataset.menu !== b.dataset.menu) b.click();
    });
    // the mouse takes over from the keyboard mark
    document.addEventListener('pointermove', (e) => { const m = openMenuEl(); if (m && m.querySelector('.kb') && e.target.closest && e.target.closest('.pop.menu button')) mark(m, null); }, { passive: true });
  };

  // ---------- the window title ----------
  // One place tells the desktop window its title, in both Design and Write, with the "unsaved" mark and
  // (for a design that has a file) where that file is.
  let sentTitle = '';
  const tellTitle = () => {
    if (!CC.Host.kind) return;
    const U = CC.UI, title = document.title, edited = / •/.test(title), path = U && U.mode === 'design' && U.path ? U.path : '';
    const key = title + '|' + edited + '|' + path;
    if (key === sentTitle) return;
    sentTitle = key;
    CC.Host.call('title', { title, edited, path }).catch(() => {});
  };
  const watchTitle = () => {
    const t = document.querySelector('title');
    if (t) new MutationObserver(tellTitle).observe(t, { childList: true, characterData: true, subtree: true });
    tellTitle();
  };
  F.tellTitle = tellTitle;

  // ---------- the look, for the window frame ----------
  // The desktop window takes the page's own background and night/day setting, so its frame matches and the
  // next start opens in the right colours from the first moment.
  F.look = () => {
    const root = document.documentElement, dark = root.classList.contains('dark');
    try { localStorage.setItem('epic-look', JSON.stringify({ gen: 2, dark, look: root.classList.contains('rock') ? 'rock' : root.classList.contains('station') ? 'station' : 'classic' })); } catch (e) { /* private window */ }
    if (!CC.Host.kind) return;
    const bg = getComputedStyle(document.body).backgroundColor;
    CC.Host.call('look', { bg, dark }).catch(() => {});
  };

  // Called once the editor is fully built and has drawn: the desktop window shows itself now.
  F.ready = () => {
    F.look();
    watchTitle();
    const show = () => { if (CC.Host.kind) CC.Host.call('ready', {}).catch(() => {}); };
    if (document.hidden) show(); else requestAnimationFrame(() => requestAnimationFrame(show));
  };

  // The top bar must always fit its window: Export sits at its right end, and a bar that is too long pushes it out
  // of sight (seen at 1440 wide once the Make menu was added, and sooner in languages with longer words). When it
  // does not fit, the bar tightens one step at a time (classes t1…t7 in app.css): the words on Grammar, Snip and Web
  // go first (their signs stay), then the name beside the seal, then Present, then spacing, and at the very smallest window
  // sizes the buttons that have a twin elsewhere (Fit, undo and redo, Snip and Web, the zoom steps). Runs only when the bar or one of
  // its buttons changes size; no timer.
  const TOP_STEPS = 7;
  let topLevel = 0;
  const topSet = (top, n) => { for (let i = 1; i <= TOP_STEPS; i++) top.classList.toggle('t' + i, i <= n); topLevel = n; };   // steps add up: t3 means t1, t2 and t3
  const topFit = () => {
    const top = document.querySelector('#top');
    if (!top || !top.clientWidth) return;
    const over = () => top.scrollWidth > top.clientWidth + 1;
    if (!topLevel && !over()) return;
    if (!over()) topSet(top, 0);                       // there may be room again: start from the full bar
    while (topLevel < TOP_STEPS && over()) topSet(top, topLevel + 1);
  };
  const watchTop = () => {
    const top = document.querySelector('#top');
    if (!top || !window.ResizeObserver) return;
    const ro = new ResizeObserver(topFit);
    ro.observe(top); for (const c of top.children) ro.observe(c);
    // buttons added to the bar later (Snip and Web arrive after start-up) are watched as well
    new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) ro.observe(n); topFit(); }).observe(top, { childList: true });
    topFit();
  };
  F.topFit = topFit;

  F.init = () => { guard(); watchPops(); menuBar(); watchTop(); };
  return F;
})();
