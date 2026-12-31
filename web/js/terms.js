'use strict';
// First start: choose a language, read the User Agreement and Privacy Policy, and agree before
// using the app. Shown again when CC.LEGAL.version goes up. Also opens from File > User agreement.

CC.Terms = (() => {
  const el = CC.el;
  const render = (text) => {
    const out = el('div', { class: 'legal-text' });
    let ul = null, first = true;
    for (const block of text.split(/\n{2,}/)) {
      const lines = block.split('\n');
      let para = [];
      const flush = () => { if (para.length) { out.appendChild(el(first ? 'h2' : 'p', {}, para.join(' '))); first = false; para = []; } };
      for (const l of lines) {
        if (l.startsWith('## ')) { flush(); ul = null; out.appendChild(el('h3', {}, l.slice(3))); }
        else if (l.startsWith('- ')) { flush(); if (!ul) { ul = el('ul'); out.appendChild(ul); } ul.appendChild(el('li', {}, l.slice(2))); }
        else { ul = null; if (first) { para.push(l); flush(); } else para.push(l); }
      }
      flush(); ul = null;
    }
    return out;
  };

  const accepted = async () => {
    if (window.EPIC_TERMS_OK >= CC.LEGAL.version) return true;   // accepted in the Windows installer
    const a = await CC.store.get('terms');
    return !!(a && a.v >= CC.LEGAL.version);
  };

  // gate = true: must agree to go on. gate = false: just reading.
  const show = (gate) => new Promise((res) => {
    let tab = 'agreement', ok = false;
    const body = el('div', { class: 'terms-body' });
    const agreeBtn = el('button', { class: 'btn accent big', disabled: true, onclick: async () => {
      await CC.store.set('terms', { v: CC.LEGAL.version, at: new Date().toISOString() });
      back.remove(); res(true);
    } }, 'Agree and continue');
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(el('div', { class: 'seg terms-tabs' },
        el('button', { class: tab === 'agreement' ? 'on' : '', onclick: () => { tab = 'agreement'; draw(); } }, 'User Agreement'),
        el('button', { class: tab === 'privacy' ? 'on' : '', onclick: () => { tab = 'privacy'; draw(); } }, 'Privacy Policy')));
      body.appendChild(render(CC.LEGAL[tab]));
    };
    draw();
    const back = el('div', { class: 'terms-back' }, el('div', { class: 'terms' },
      el('div', { class: 'terms-head' },
        el('span', { class: 'seal no-t', 'aria-hidden': 'true' }, 'E'),
        el('div', {}, el('h1', {}, gate ? 'Welcome to EPIC PDF' : 'User agreement & privacy'),
          el('p', { class: 'hint' }, 'EPIC PDF is free and works on your computer. It has no accounts, ads or tracking. It only uses the internet if you open its web search window.')),
        el('div', { class: 'terms-lang' }, el('label', {}, 'Language'), CC.T.picker())),
      body,
      el('p', { class: 'hint terms-note' }, 'The agreement is shown in English, which is the binding text.'),
      gate ? el('label', { class: 'chk terms-chk' }, el('input', { type: 'checkbox', onchange: (e) => { ok = e.target.checked; agreeBtn.disabled = !ok; } }), el('span', {}, 'I have read and agree to the User Agreement and the Privacy Policy')) : null,
      el('div', { class: 'modal-actions' },
        gate ? el('button', { class: 'btn', onclick: () => { if (CC.Host.kind) CC.Host.call('quit', { force: true }).catch(() => {}); else CC.toast('Close this window to leave.'); } }, 'Do not agree — quit') : null,
        gate ? agreeBtn : el('button', { class: 'btn accent', onclick: () => shut() }, 'Close'))));
    const esc = (e) => { if (e.key === 'Escape' && back.isConnected) { e.preventDefault(); e.stopPropagation(); shut(); } };
    const shut = () => { document.removeEventListener('keydown', esc, true); back.remove(); res(true); };
    if (!gate) document.addEventListener('keydown', esc, true);
    document.body.appendChild(back);
  });

  return {
    accepted, show,
    gate: async () => { if (window.EPIC_TEST || (await accepted())) return true; return show(true); },
  };
})();
