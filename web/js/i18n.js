'use strict';
// Languages. The app is written in English; this layer swaps the words on screen for the chosen
// language as they appear (menus, buttons, panels, tooltips). Words inside the user's own pages
// and documents are never touched. English costs nothing: the watcher only runs for other languages.
// The word lists are in i18n-data.js (CC.T_DATA).

CC.T = (() => {
  const T = {
    lang: 'en',
    LANGS: [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'], ['it', 'Italiano'], ['zh', '简体中文'], ['ja', '日本語'], ['ko', '한국어']],
  };
  const ORDER = ['es', 'fr', 'de', 'pt', 'it', 'zh', 'ja', 'ko'];
  let map = null, rules = [];
  const orig = new WeakMap();   // text node → its English
  const mine = new WeakMap();   // text node → what this layer wrote
  const attrs = new WeakMap();  // element → { title, placeholder } in English
  const missing = new Map();
  const ATTR = ['title', 'placeholder', 'aria-label'];
  // places that hold the user's own words, or decoration
  const SKIP = '.wbody,[contenteditable],textarea,script,style,canvas,svg,.no-t,#title,.w-sheet,.cut-name,.text-editor,kbd,.legal-text';

  const build = () => {
    map = null; rules = [];
    const i = ORDER.indexOf(T.lang);
    if (i < 0 || !CC.T_DATA) return;
    map = new Map();
    for (const [k, v] of Object.entries(CC.T_DATA.words)) if (v[i]) map.set(k, v[i]);
    rules = (CC.T_DATA.rules || []).map(([re, v]) => [re, typeof v === 'string' ? v : v[i]]).filter((r) => r[1]);
  };

  // one string: keeps leading marks (✓ ▶ +) and a trailing … or :
  const one = (s) => {
    if (!map || !s) return s;
    const m = /^(\s*(?:[✓▶❚+♪⏮⏭✂↩⤓]+\s*|[^\p{L}\p{N}\s(\[{"'#]+\s+)?)([\s\S]*?)(\s*[▾▸›]?\s*(?:…|\.\.\.|:)?\s*)$/u.exec(s);
    if (!m || !m[2]) return s;
    const core = m[2];
    let t = map.get(core);
    if (t == null) t = map.get(s.trim());
    if (t == null) {
      for (const [re, tpl] of rules) { const r = re.exec(core); if (r) { t = tpl.replace(/\$(\d)/g, (x, d) => one(r[+d]) || r[+d]); break; } }
    }
    if (t == null) { if (/[A-Za-z]{3}/.test(core) && core.length < 70) missing.set(core, (missing.get(core) || 0) + 1); return s; }
    return m[1] + t + m[3];
  };
  T.t = (s) => (T.lang === 'en' ? s : one(String(s)));

  const skipped = (node) => { const e = node.nodeType === 1 ? node : node.parentElement; return !e || !!e.closest(SKIP); };
  const doText = (n) => {
    const v = n.nodeValue;
    if (!v || !v.trim() || mine.get(n) === v) return;
    orig.set(n, v);
    const t = one(v);
    if (t !== v) { mine.set(n, t); n.nodeValue = t; } else mine.delete(n);
  };
  const doAttrs = (e) => {
    for (const a of ATTR) {
      const v = e.getAttribute(a);
      if (!v) continue;
      let o = attrs.get(e);
      if (o && o['t:' + a] === v) continue;
      if (!o) attrs.set(e, (o = {}));
      o[a] = v;
      const t = one(v);
      o['t:' + a] = t;
      if (t !== v) e.setAttribute(a, t);
    }
  };
  const walk = (root) => {
    if (root.nodeType === 3) { if (!skipped(root)) doText(root); return; }
    if (root.nodeType !== 1 || skipped(root)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = w.nextNode(); n; n = w.nextNode()) (n.nodeType === 3 ? doText(n) : doAttrs(n));
  };
  // put the English back (before switching language)
  const restore = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 3) { if (mine.has(n) && mine.get(n) === n.nodeValue) n.nodeValue = orig.get(n); mine.delete(n); }
      else { const o = attrs.get(n); if (o) { for (const a of ATTR) if (o[a] && n.getAttribute(a) === o['t:' + a]) n.setAttribute(a, o[a]); attrs.delete(n); } }
    }
  };

  let obs = null;
  const watch = () => {
    if (obs) return;
    obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') { if (!skipped(m.target)) doText(m.target); }
        else if (m.type === 'attributes' && !skipped(m.target)) doAttrs(m.target);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  };

  T.set = (lang, save = true) => {
    if (!T.LANGS.some((l) => l[0] === lang)) lang = 'en';
    if (obs) { obs.disconnect(); obs = null; }
    if (T.lang !== 'en') restore(document.body);
    T.lang = lang;
    document.documentElement.lang = lang;
    build();
    if (lang !== 'en') { walk(document.body); watch(); }
    if (save) CC.store.set('lang', lang);
    if (T.onChange) T.onChange(lang);
  };
  T.load = async () => { const l = await CC.store.get('lang'); if (l && l !== 'en') T.set(l, false); };
  T.name = (code) => (T.LANGS.find((l) => l[0] === code) || [])[1] || code;
  T.missing = () => [...missing.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  // a language picker for dialogs
  T.picker = (onPick) => {
    const s = CC.el('select', { class: 'no-t langpick', onchange: (e) => { T.set(e.target.value); if (onPick) onPick(e.target.value); } },
      T.LANGS.map(([k, n]) => CC.el('option', { value: k }, n)));
    s.value = T.lang;
    return s;
  };
  T.dialog = () => CC.UI.modal('Language', CC.el('div', {},
    CC.el('div', { class: 'row' }, CC.el('label', {}, 'Language'), CC.el('div', { class: 'ctl' }, T.picker())),
    CC.el('p', { class: 'hint' }, 'Menus, buttons and panels change straight away. Your own pages and documents are never translated. Some smaller messages stay in English.')),
  [['Done', 'ok', 'accent']]);
  return T;
})();
