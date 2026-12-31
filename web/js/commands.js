'use strict';
// Every action EPIC PDF can do, in one list: it feeds the command palette (⌘K / Ctrl+K),
// the Tools menu, the quick-actions bar and user-chosen keyboard shortcuts.

CC.Cmd = (() => {
  const C = { list: [], byId: new Map() };
  // add({ id, label, group, run, key, when })   key looks like "mod+shift+d"
  C.add = (...cmds) => { for (const c of cmds) { if (C.byId.has(c.id)) C.list.splice(C.list.indexOf(C.byId.get(c.id)), 1); C.list.push(c); C.byId.set(c.id, c); } };
  C.run = (id) => { const c = C.byId.get(id); if (!c) return; try { const r = c.run(); if (r && r.catch) r.catch((e) => CC.toast(e.message || String(e), 5000)); } catch (e) { console.error(e); CC.toast(e.message || String(e), 5000); } };

  // ---------- keyboard shortcuts (defaults + the user's own) ----------
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  C.custom = {}; // id -> combo, loaded from prefs
  C.comboOf = (e) => {
    // with ⌥/Alt held, macOS types special letters, so read the physical key instead
    const k = e.altKey && /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : e.altKey && /^Digit\d$/.test(e.code || '') ? e.code.slice(5) : e.key.toLowerCase();
    if (['meta', 'control', 'shift', 'alt'].includes(k)) return null;
    return [(e.metaKey || e.ctrlKey) && 'mod', e.altKey && 'alt', e.shiftKey && 'shift', k === ' ' ? 'space' : k].filter(Boolean).join('+');
  };
  C.keyOf = (c) => (C.custom[c.id] !== undefined ? C.custom[c.id] : c.key || '');
  C.pretty = (combo) => (combo || '').split(/\+(?!$)/).filter((p) => p).map((p) => (p === 'mod' ? (isMac ? '⌘' : 'Ctrl') : p === 'shift' ? (isMac ? '⇧' : 'Shift') : p === 'alt' ? (isMac ? '⌥' : 'Alt') : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join(isMac ? '' : '+');
  C.handleKey = (e) => {
    const combo = C.comboOf(e);
    if (!combo) return false;
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    for (const c of C.list) {
      const k = C.keyOf(c);
      if (!k || k !== combo) continue;
      if (typing && !k.startsWith('mod') && !/^f\d+$/.test(k)) continue;
      if (c.when && !c.when()) continue;
      e.preventDefault(); e.stopPropagation();
      C.run(c.id);
      return true;
    }
    return false;
  };

  // ---------- palette ----------
  let pal = null;
  const score = (q, s) => {
    s = s.toLowerCase();
    if (!q) return 1;
    if (s.includes(q)) return 100 - s.indexOf(q);
    let i = 0, hits = 0;
    for (const ch of q) { const j = s.indexOf(ch, i); if (j < 0) return 0; hits += j === i ? 2 : 1; i = j + 1; }
    return hits;
  };
  // With nothing typed the list opens on what was used last in this sitting, then on the everyday commands,
  // then the rest in their usual order. (Kept in memory only: nothing about it is saved.)
  const COMMON = ['page.add', 'mk.sign', 'mk.fill', 'tl.ocr', 'page.insert', 'tl.search', 'mk.hl', 'mk.note', 'tl.docx', 'tl.xlsx', 'mk.wm', 'tl.compress', 'page.crop', 'doc.hf', 'tl.qr', 'vw.night', 'vw.fs'];
  const lately = [];
  const first = (c) => { const u = lately.indexOf(c.id), i = COMMON.indexOf(c.id); return u >= 0 ? 2000 - u : i >= 0 ? 1000 - i : 0; };
  C.palette = () => {
    if (pal) { pal.remove(); pal = null; return; }
    const input = CC.el('input', { class: 'pal-in', placeholder: 'Type a command… (pages, export, OCR, sign, QR…)' });
    const list = CC.el('div', { class: 'pal-list' });
    let items = [], cur = 0;
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      items = C.list.filter((c) => !c.when || c.when()).map((c) => ({ c, s: score(q, c.label + ' ' + (c.group || '') + ' ' + (c.words || '')) })).filter((x) => x.s > 0).sort((a, b) => (q ? b.s - a.s : first(b.c) - first(a.c))).slice(0, 60).map((x) => x.c);
      cur = Math.min(cur, Math.max(0, items.length - 1));
      list.innerHTML = '';
      items.forEach((c, i) => list.appendChild(CC.el('button', { class: 'pal-item' + (i === cur ? ' on' : ''), onmousemove: () => { if (cur !== i) { cur = i; draw(); } }, onclick: () => go(c) },
        CC.el('span', {}, c.label), CC.el('small', {}, c.group || ''), C.keyOf(c) ? CC.el('kbd', {}, C.pretty(C.keyOf(c))) : null)));
      const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const close = () => { if (pal) { pal.remove(); pal = null; } };
    C.closePalette = close;
    const go = (c) => { close(); const k = lately.indexOf(c.id); if (k >= 0) lately.splice(k, 1); lately.unshift(c.id); lately.length = Math.min(lately.length, 12); setTimeout(() => C.run(c.id), 0); };
    input.oninput = () => { cur = 0; draw(); };
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown') { cur = Math.min(items.length - 1, cur + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { cur = Math.max(0, cur - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (items[cur]) go(items[cur]); }
      else if (e.key === 'Escape') close();
    };
    pal = CC.el('div', { class: 'pal-back', onclick: (e) => { if (e.target === pal) close(); } }, CC.el('div', { class: 'pal' }, input, list));
    (document.fullscreenElement || document.body).appendChild(pal);
    draw(); input.focus();
  };

  // ---------- shortcut editor ----------
  C.editShortcuts = () => {
    const box = CC.el('div', { class: 'keys' });
    // the one listener waiting for keys, if any: stopped when another shortcut is clicked and when the window closes
    // (it used to stay on after Done and quietly took the next key pressed anywhere as a new shortcut)
    let rec = null;
    const stopRec = () => { if (rec) document.removeEventListener('keydown', rec, true); rec = null; };
    const q = CC.el('input', { class: 'wide-in', placeholder: 'Find a command…' });
    const draw = () => {
      box.innerHTML = '';
      const f = q.value.toLowerCase();
      C.list.filter((c) => !f || (c.label + ' ' + (c.group || '')).toLowerCase().includes(f)).forEach((c) => {
        const b = CC.el('button', { class: 'btn small keybtn' }, C.pretty(C.keyOf(c)) || '—');
        b.onclick = () => {
          stopRec(); b.textContent = 'Press keys…'; b.classList.add('rec');
          const h = (e) => {
            e.preventDefault(); e.stopPropagation();
            if (e.key === 'Escape') { stopRec(); draw(); return; }
            const combo = e.key === 'Backspace' || e.key === 'Delete' ? '' : C.comboOf(e);
            if (combo === null) return;
            stopRec();
            const clash = combo && C.list.find((x) => x !== c && C.keyOf(x) === combo);
            if (clash) C.custom[clash.id] = '';
            C.custom[c.id] = combo;
            C.save(); draw();
            if (clash) CC.toast(`Removed it from "${clash.label}".`);
          };
          rec = h; document.addEventListener('keydown', h, true);
        };
        box.appendChild(CC.el('div', { class: 'keyrow' }, CC.el('span', {}, c.label, CC.el('small', {}, ' · ' + (c.group || ''))), b));
      });
    };
    q.oninput = draw; draw();
    CC.UI.modal('Keyboard shortcuts', CC.el('div', {}, CC.el('p', { class: 'hint' }, 'Click a shortcut, then press the keys you want. Backspace clears it, Esc cancels.'), q, box),
      [['Reset all to default', () => { C.custom = {}; C.save(); return null; }], ['Done', null, 'accent']]).then(stopRec, stopRec);
  };
  C.save = () => { CC.UI.prefs.keys = C.custom; CC.store.set('prefs', CC.UI.prefs); };
  C.load = () => {
    C.custom = Object.assign({}, CC.UI.prefs.keys || {});
    for (const [was, now] of [['tl.word', 'tl.docx'], ['tl.excel', 'tl.xlsx']]) if (C.custom[was] !== undefined) { if (C.custom[now] === undefined) C.custom[now] = C.custom[was]; delete C.custom[was]; }   // ids renamed in 2.11
  };

  // ---------- full screen (window) ----------
  C.toggleFullscreen = () => {
    if (CC.Host.kind) return CC.Host.call('fullscreen', {}).catch(() => {});
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {});
  };

  return C;
})();
