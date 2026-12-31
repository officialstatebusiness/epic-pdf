'use strict';
// Test page only: a small stand-in for the parts of the app's ui.js that the spreadsheet section calls
// (dialogs, pop-up menus, form helpers), built with the same class names so the app's stylesheets apply.
// It also gives the few names that save.js and import.js expect to find when they load outside the app.
CC.Media = CC.Media || { ACCEPT: '' };
CC.Docs = CC.Docs || { remember: async () => {} };
CC.UI = (() => {
  const el = CC.el, U = {};
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  U.closePop = closePop;
  const btn = (label, onclick, cls = '', title = '') => el('button', { class: 'btn ' + cls, onclick, title: title || (typeof label === 'string' ? label : '') }, label);
  const row = (label, ...c) => el('div', { class: 'row' }, label ? el('label', {}, label) : null, el('div', { class: 'ctl' }, ...c));
  const sel = (opts, cur, onPick) => { const s = el('select', { onchange: () => onPick(s.value) }, opts.map(([v, l]) => el('option', { value: v, selected: String(v) === String(cur) }, l))); return s; };
  const check = (label, on, onChange) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !!on, onchange: (e) => onChange(e.target.checked) }), label);
  const modal = (title, body, actions) => new Promise((res) => {
    let open = true;
    const close = (v) => { if (!open) return; open = false; document.removeEventListener('keydown', keys, true); m.remove(); res(v); };
    const m = el('div', { class: 'modal-back', onclick: (e) => { if (e.target === m) close(null); } }, el('div', { class: 'modal' }, el('h2', {}, title), body, el('div', { class: 'modal-actions' }, actions.map(([label, val, cls]) => btn(label, () => close(typeof val === 'function' ? val() : val), cls || '')))));
    const keys = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } else if (e.key === 'Enter' && !/TEXTAREA|BUTTON|SELECT/.test(e.target.tagName)) { const b = m.querySelector('.modal-actions .btn.accent'); if (b) { e.preventDefault(); e.stopPropagation(); b.click(); } } };
    document.addEventListener('keydown', keys, true);
    document.getElementById('modal-root').appendChild(m);
  });
  U.modal = modal;
  U.prompt = (title, value = '') => { const i = el('input', { type: 'text', value }); setTimeout(() => { i.focus(); i.select(); }, 30); return modal(title, el('div', {}, i), [['Cancel', null], ['OK', () => i.value, 'accent']]); };
  U.popMenu = (anchor, items) => {
    closePop();
    const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.clientX, bottom: anchor.clientY, top: anchor.clientY };
    const mine = (pop = el('div', { class: 'pop menu' }, items.map((it) => (it ? el('button', { onclick: () => { closePop(); it[1](); } }, el('span', {}, it[0]), it[2] ? el('kbd', {}, it[2]) : null) : el('hr')))));
    document.body.appendChild(mine);
    const h = mine.offsetHeight, w = mine.offsetWidth;
    mine.style.top = (r.bottom + 4 + h > innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4) + 'px';
    mine.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 6)) + 'px';
    setTimeout(() => { const off = (e) => { if (pop !== mine) return window.removeEventListener('pointerdown', off, true); if (!mine.contains(e.target)) { closePop(); window.removeEventListener('pointerdown', off, true); } }; window.addEventListener('pointerdown', off, true); }, 0);
  };
  U.busy = (msg) => { const b = document.getElementById('busy'); b.textContent = msg || ''; b.classList.toggle('on', !!msg); };
  U.h = { btn, row, sel, check, get modal() { return modal; }, get prompt() { return U.prompt; } };
  return U;
})();
