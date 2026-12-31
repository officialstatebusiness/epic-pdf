'use strict';
// EPIC PDF — small shared helpers. Everything here is written for this app.
const CC = (window.CC = window.CC || {});

CC.uid = (p = 'n') => p + Math.random().toString(36).slice(2, 8) + (Date.now() % 1e7).toString(36);
CC.clone = (o) => JSON.parse(JSON.stringify(o));
CC.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
CC.round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
CC.$ = (s, r = document) => r.querySelector(s);
CC.$$ = (s, r = document) => [...r.querySelectorAll(s)];

// el('div', {class:'x', onclick: fn}, child, 'text', [more])
CC.el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return e;
};

CC.debounce = (fn, ms) => {
  let t = 0;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

// "1-3, 5, 8-" → the 0-based page indexes, in order, each once. "8-" runs to the last page, "-3" from the first.
// Numbers past the end are cut to the last page (so "1-999999999" is quick, not a billion steps).
CC.pageRange = (s, max) => {
  const out = new Set();
  for (const part of String(s || '').split(/[,;]/)) {
    const m = part.trim().match(/^(\d*)\s*(?:([-–])\s*(\d*))?$/);
    if (!m || (!m[1] && !m[3])) continue;
    let a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : max) : a;
    if (a > b) [a, b] = [b, a];
    for (let i = Math.max(1, a), end = Math.min(max, b); i <= end; i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
};

CC.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// ---------- bytes / base64 ----------
CC.bytesToB64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
CC.b64ToBytes = (b64) => {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
};
CC.dataUrlToBytes = (d) => CC.b64ToBytes(d.slice(d.indexOf(',') + 1));
CC.utf8 = (s) => new TextEncoder().encode(s);
CC.blobToDataUrl = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = rej;
  r.readAsDataURL(blob);
});
CC.canvasToBlob = (cv, type, q) => new Promise((res) => cv.toBlob(res, type, q));

// ---------- CRC32 + a "stored" ZIP writer (enough for .pptx and bundles) ----------
CC.crc32 = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return (u8) => {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) c = t[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
})();

CC.zip = (files) => {
  const parts = [], central = [];
  let offset = 0;
  const w16 = (a, v) => a.push(v & 255, (v >>> 8) & 255);
  const w32 = (a, v) => a.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  for (const f of files) {
    const name = CC.utf8(f.name);
    const data = typeof f.data === 'string' ? CC.utf8(f.data) : f.data;
    const crc = CC.crc32(data);
    const h = [];
    w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, 0); w16(h, 0x21);
    w32(h, crc); w32(h, data.length); w32(h, data.length); w16(h, name.length); w16(h, 0);
    parts.push(new Uint8Array(h), name, data);
    const c = [];
    w32(c, 0x02014b50); w16(c, 20); w16(c, 20); w16(c, 0x0800); w16(c, 0); w16(c, 0); w16(c, 0x21);
    w32(c, crc); w32(c, data.length); w32(c, data.length); w16(c, name.length); w16(c, 0); w16(c, 0);
    w16(c, 0); w16(c, 0); w32(c, 0); w32(c, offset);
    central.push(new Uint8Array(c), name);
    offset += h.length + name.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const e = [];
  w32(e, 0x06054b50); w16(e, 0); w16(e, 0); w16(e, files.length); w16(e, files.length);
  w32(e, cdSize); w32(e, offset); w16(e, 0);
  const all = [...parts, ...central, new Uint8Array(e)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of all) { out.set(p, o); o += p.length; }
  return out;
};

// ---------- colour ----------
CC.parseColor = (c) => {
  if (!c || typeof c !== 'string') return { r: 0, g: 0, b: 0, a: 0 };
  c = c.trim();
  if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
};
CC.hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => CC.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
CC.toHex6 = (c) => CC.hex(CC.parseColor(c));
CC.alphaOf = (c) => CC.parseColor(c).a;
CC.withAlpha = (c, a) => {
  const p = CC.parseColor(c);
  return a >= 1 ? CC.hex(p) : `rgba(${p.r},${p.g},${p.b},${CC.round(a, 3)})`;
};
CC.luma = (c) => { const p = CC.parseColor(c); return (0.299 * p.r + 0.587 * p.g + 0.114 * p.b) / 255; };

// ---------- files ----------
CC.download = (name, blob) => {
  const a = CC.el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
};
CC.pickFiles = (accept, multiple = false) => new Promise((res) => {
  const i = CC.el('input', { type: 'file', accept, style: { display: 'none' } });
  i.multiple = multiple;
  i.onchange = () => { res([...i.files]); i.remove(); };
  document.body.appendChild(i);
  i.click();
});
CC.safeName = (s) => (s || 'design').replace(/[\\/:*?"<>|]+/g, '').trim() || 'design';

// ---------- tiny key/value store (IndexedDB) ----------
// The name of this window ("" for the first one). The desktop app sets it before the page loads.
CC.WIN = typeof window.EPIC_WIN === 'string' && /^w[0-9a-z]{1,12}$/.test(window.EPIC_WIN) ? window.EPIC_WIN : '';
CC.store = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('epic-pdf', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', mode);
      const req = fn(t.objectStore('kv'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  // 2.10: the app can have several windows, and they all share this one storage. What belongs to a window (its open
  // projects and their safety copies) is kept under the window's name: "tabs" is the first window's list, "w3/tabs"
  // the list of the window named w3. Everything else (settings, uploads, fonts, recent files) is shared.
  const OWN = /^(tabs|autosave|autosave-assets|autosave-write|sheet-open)$|^(tab|asset|sheet):/;   // (sheet…: the spreadsheet's open workbooks, 2.11)
  const keyFor = (win, k) => (win && OWN.test(k) ? win + '/' + k : k);
  const mine = (k) => keyFor(CC.WIN, k);
  // Shared things that a window also holds in memory: when one window saves them, the others read them again, so a
  // later save from another window never puts an older copy back.
  const TOLD = new Set(['prefs', 'library', 'styles', 'brands', 'signs', 'lang', 'docx-origins']);
  let bc = null, dead = false;
  const S = {
    get: (k) => tx('readonly', (s) => s.get(mine(k))).catch(() => undefined),
    set: (k, v) => {
      if (dead && OWN.test(k)) return Promise.resolve();
      return tx('readwrite', (s) => s.put(v, mine(k))).then((r) => { if (bc && TOLD.has(k)) bc.postMessage(k); return r; }).catch((e) => console.warn('store', e));
    },
    del: (k) => (dead && OWN.test(k) ? Promise.resolve() : tx('readwrite', (s) => s.delete(mine(k))).catch(() => {})),
    // exact keys, for putting a project under another window's name
    raw: {
      get: (k) => tx('readonly', (s) => s.get(k)).catch(() => undefined),
      set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
      del: (k) => tx('readwrite', (s) => s.delete(k)).catch(() => {}),
      keys: (from, to) => tx('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(from, to))).catch(() => []),
    },
    keyFor,
    // everything a window keeps for itself is taken out of the storage (the window is closing for good)
    wipe: (win) => tx('readwrite', (s) => {
      if (win) return s.delete(IDBKeyRange.bound(win + '/', win + '/\uffff'));
      for (const k of ['tabs', 'autosave', 'autosave-assets', 'autosave-write']) s.delete(k);
      s.delete(IDBKeyRange.bound('tab:', 'tab:\uffff'));
      return s.delete(IDBKeyRange.bound('asset:', 'asset:\uffff'));
    }).catch((e) => console.warn('store', e)),
    // from here on this window writes nothing of its own any more (a late safety copy must not come back after a wipe)
    retire: () => { dead = true; },
    get retired() { return dead; },
    onChange: {},   // shared key -> what to do when another window has saved it
  };
  try {
    bc = new BroadcastChannel('epic-store');
    bc.onmessage = (e) => { const f = S.onChange[e.data]; if (f) { try { f(); } catch (err) { console.warn(err); } } };
  } catch (e) { bc = null; }
  return S;
})();

// ---------- toast ----------
CC.toast = (msg, ms = 2600) => {
  let box = CC.$('#toasts');
  if (!box) return console.log(msg);
  const t = CC.el('div', { class: 'toast' }, msg);
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
};
