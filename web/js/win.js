'use strict';
// The tools that take over the screen (spreadsheet, video editor, photo editor) open as windows inside EPIC PDF:
// a title bar with Home on the left and ✕ on the right, over the app's own desktop. Both lead back to Home.
// It only watches for those three being added to or taken off the page, so it costs nothing while they are closed.
CC.Win = (() => {
  const W = {};
  const el = CC.el;
  const KINDS = [
    { cls: 'sh', title: 'Spreadsheet', ico: 'sheet', close: () => CC.Sheet.close() },
    { cls: 'cut', title: 'Video editor', ico: 'video', close: () => CC.Cut.close() },
    { cls: 'pe', title: 'Photo editor', ico: 'photo', close: () => CC.Studio.close() },
  ];
  let desk = null, bar = null, shown = null, busy = false;
  // the one in front: the last of them on the page (the spreadsheet's own header also carries the others' classes)
  const current = () => {
    let found = null;
    for (const n of document.body.children) { const k = KINDS.find((x) => n.classList.contains(x.cls)); if (k) found = k; }
    return found;
  };
  W.isOpen = () => !!current();

  // Close the window in front and show Home. False when the person chose to stay (unsaved picture).
  W.home = async () => {
    if (busy || document.querySelector('.modal-back')) return false;   // a question is on screen: answer it first
    busy = true;
    try {
      for (let k = current(), i = 0; k && i < 4; k = current(), i++) if ((await k.close()) === false) return false;
      if (CC.Start) CC.Start.show(true);
      return true;
    } finally { busy = false; }
  };

  const sync = () => {
    const k = current();
    if (k === shown) return;
    shown = k;
    if (desk) { desk.remove(); bar.remove(); desk = bar = null; }
    document.documentElement.classList.toggle('epic-win', !!k);
    if (!k) return;
    desk = el('div', { class: 'win-desk', 'aria-hidden': 'true' });
    bar = el('div', { class: 'win-bar' },
      el('button', { class: 'win-home', type: 'button', title: 'Back to the EPIC PDF home screen', onclick: () => W.home() }, '⌂ Home'),
      el('div', { class: 'win-name' }, el('i', { class: 'win-ico k-' + k.ico, 'aria-hidden': 'true' }), el('span', {}, k.title)),
      el('button', { class: 'win-x', type: 'button', title: 'Close this window', 'aria-label': 'Close this window', onclick: () => W.home() }, '✕'));
    document.body.append(desk, bar);
  };
  new MutationObserver(sync).observe(document.body, { childList: true });

  // The Mac window's own red button (and ⌘W): from inside a tool it goes back to Home instead of closing the app.
  window.EpicWindowClose = () => { if (!current()) return false; W.home(); return true; };
  return W;
})();
