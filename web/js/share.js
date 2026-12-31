'use strict';
// EPIC PDF: editing together. One person's Mac holds the document; other people open it in a web browser on the same
// Wi-Fi. This file is used on both sides: in the owner's window (the "host") and in each visitor's browser (a "guest").
//
// How two people can type at once: every window remembers the last version it agreed on with the host. When something
// changes it sends only its own changes, and the host works them into its copy with a three-way merge (what we agreed
// on, what the document is now, what this person made of it). Nobody's copy ever simply replaces someone else's.
//
// A document is { meta: {…}, list: ["…", …] }:
//   Write:  one entry per paragraph (its HTML)
//   Design: one entry per page and per thing on it, in order, each "id\n{json}"
// Pictures travel once and are named by their contents afterwards ("epicpic:…").

(function (root) {
  const M = {};

  // ---------- comparing two lists ----------
  // Returns the differences as [[a0, a1, b0, b1], …]: a[a0..a1) became b[b0..b1).
  M.diff = (a, b) => {
    let s = 0, ea = a.length, eb = b.length;
    while (s < ea && s < eb && a[s] === b[s]) s++;
    while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    if (s === ea && s === eb) return [];
    if (s === ea || s === eb) return [[s, ea, s, eb]];
    const n = ea - s, m = eb - s, max = Math.min(n + m, 1500), off = max + 1;
    let v = new Int32Array(2 * max + 3), found = -1;
    const trace = [];
    outer: for (let d = 0; d <= max; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        while (x < n && x - k < m && a[s + x] === b[s + x - k]) x++;
        v[off + k] = x;
        if (x >= n && x - k >= m) { found = d; break outer; }
      }
    }
    if (found < 0) return [[s, ea, s, eb]];   // too different to be worth lining up
    const out = [];
    let x = n, y = m;
    for (let d = found; d > 0; d--) {
      const t = trace[d], at = (k) => t[k + d + 1], k = x - y;
      const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
      const px = at(pk), py = px - pk;
      const cx = pk === k + 1 ? px : px + 1, cy = pk === k + 1 ? py + 1 : py;   // where the matching run after this step begins
      const h = [s + px, s + cx, s + py, s + cy], last = out[out.length - 1];
      if (last && last[0] === h[1] && last[2] === h[3]) { last[0] = h[0]; last[2] = h[2]; } else out.push(h);
      x = px; y = py;
    }
    return out.reverse();
  };

  // ---------- merging a run of letters and tags ----------
  // A piece of the old version stays unless somebody removed it; what each person added is kept, `a` before `b`.
  const weave = (base, a, b) => {
    const da = M.diff(base, a), db = M.diff(base, b), gone = new Uint8Array(base.length), add = new Map();
    const put = (h, src) => { for (let i = h[0]; i < h[1]; i++) gone[i] = 1; if (h[3] > h[2]) add.set(h[0], (add.get(h[0]) || []).concat(src.slice(h[2], h[3]))); };
    const same = new Set();
    for (const h of da) put(h, a);
    for (const h of db) {
      // the very same replacement made by both is one change
      const t = h[1] > h[0] && da.find((x) => x[0] === h[0] && x[1] === h[1] && x[3] - x[2] === h[3] - h[2]);
      if (t && b.slice(h[2], h[3]).every((v, i) => v === a[t[2] + i])) { same.add(h); continue; }
      put(h, b);
    }
    const out = [];
    for (let i = 0; i <= base.length; i++) { if (add.has(i)) for (const v of add.get(i)) out.push(v); if (i < base.length && !gone[i]) out.push(base[i]); }
    return out;
  };
  M.text = (base, a, b) => (a === b || b === base ? a : a === base ? b : weave([...base], [...a], [...b]).join(''));

  // tags and entities count as one piece, everything else letter by letter
  const pieces = (html) => html.match(/<[^>]*>|&[a-zA-Z0-9#]+;|[\s\S]/gu) || [];
  const VOID = /^(br|hr|img|wbr|col|input|source|area|embed|track)$/;
  // is every tag closed, in the right order?
  M.balanced = (toks) => {
    const st = [];
    for (const t of toks) {
      if (t.length < 3 || t[0] !== '<') continue;
      const m = /^<(\/?)([a-zA-Z][\w-]*)/.exec(t);
      if (!m) continue;
      const n = m[2].toLowerCase();
      if (VOID.test(n)) continue;
      if (!m[1]) st.push(n); else if (st.pop() !== n) return false;
    }
    return !st.length;
  };
  // cut a run of HTML back into its paragraphs (the outermost elements)
  M.cut = (toks) => {
    const out = []; let cur = '', depth = 0;
    for (const t of toks) {
      const m = t.length > 2 && t[0] === '<' ? /^<(\/?)([a-zA-Z][\w-]*)/.exec(t) : null, v = m && VOID.test(m[2].toLowerCase());
      if (!depth && cur && m && !m[1]) { out.push(cur); cur = ''; }   // loose words between two paragraphs
      cur += t;
      if (m && !v) depth += m[1] ? -1 : 1;
      if (!depth && m) { out.push(cur); cur = ''; }
    }
    if (cur) out.push(cur);
    return out;
  };

  // ---------- merging a list of paragraphs ----------
  M.blocks = (base, a, b) => {
    const da = M.diff(base, a), db = M.diff(base, b);
    if (!db.length) return a;
    if (!da.length) return b;
    const out = []; let i = 0, x = 0, y = 0;
    const ins = (h) => h[0] === h[1];
    while (x < da.length || y < db.length) {
      const A = da[x], B = db[y];
      const s = Math.min(A ? A[0] : Infinity, B ? B[0] : Infinity);
      while (i < s) out.push(base[i++]);
      // new paragraphs only: nothing of the old version is touched, so both people's go in
      if (A && A[0] === s && ins(A)) { out.push(...a.slice(A[2], A[3])); x++; continue; }
      if (B && B[0] === s && ins(B)) { out.push(...b.slice(B[2], B[3])); y++; continue; }
      // gather every change that touches the same paragraphs
      let e = s; const ga = [], gb = [];
      for (let more = true; more;) {
        more = false;
        while (x < da.length && (da[x][0] < e || (da[x][0] === s && e === s))) { e = Math.max(e, da[x][1]); ga.push(da[x++]); more = true; }
        while (y < db.length && (db[y][0] < e || (db[y][0] === s && e === s))) { e = Math.max(e, db[y][1]); gb.push(db[y++]); more = true; }
      }
      const side = (hs, src) => { const r = []; let p = s; for (const h of hs) { while (p < h[0]) r.push(base[p++]); r.push(...src.slice(h[2], h[3])); p = h[1]; } while (p < e) r.push(base[p++]); return r; };
      i = e;
      if (!gb.length) { out.push(...side(ga, a)); continue; }
      if (!ga.length) { out.push(...side(gb, b)); continue; }
      const va = side(ga, a), vb = side(gb, b);
      if (va.join('') === vb.join('')) { out.push(...va); continue; }
      const old = base.slice(s, e).join(''), toks = weave(pieces(old), pieces(va.join('')), pieces(vb.join('')));
      if (M.balanced(toks)) { out.push(...M.cut(toks)); continue; }
      // the two changes cannot be woven together (both re-formatted the same words): keep both versions rather than lose one
      out.push(...va, ...vb);
    }
    while (i < base.length) out.push(base[i++]);
    return out;
  };

  // ---------- merging plain data ----------
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const eq = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const hasIds = (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');
  const BAD = new Set(['__proto__', 'constructor', 'prototype']);
  M.json = (base, a, b, key) => {
    if (eq(a, b) || eq(b, base)) return a;
    if (eq(a, base)) return b;
    if (isObj(a) && isObj(b)) {
      const o = {}, z = isObj(base) ? base : {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (BAD.has(k)) continue; const v = M.json(z[k], a[k], b[k], k); if (v !== undefined) o[k] = v; }
      return o;
    }
    if (hasIds(a) && hasIds(b)) {
      const pack = (l) => (hasIds(l) ? l : []).map((x) => x.id + '\n' + JSON.stringify(x));
      return M.keyed(pack(base), pack(a), pack(b)).map((s) => JSON.parse(s.slice(s.indexOf('\n') + 1)));
    }
    if (typeof a === 'string' && typeof b === 'string' && typeof base === 'string' && key === 'text') return M.text(base, a, b);
    return b === undefined ? a : b;   // both set the same thing to something else: the later one counts, a change beats a removal
  };

  // ---------- merging a list of things with names (Design: pages and what is on them) ----------
  const keyOf = (s) => s.slice(0, s.indexOf('\n'));
  M.keyed = (base, a, b) => {
    const map = (l) => new Map(l.map((s) => [keyOf(s), s]));
    const mb = map(base), ma = map(a), mc = map(b), val = new Map();
    for (const k of new Set([...ma.keys(), ...mc.keys()])) {
      const o = mb.get(k), x = ma.get(k), y = mc.get(k);
      if (x === undefined) { if (o === undefined || y !== o) val.set(k, y); continue; }   // removed by one: gone, unless the other was working on it
      if (y === undefined) { if (o === undefined || x !== o) val.set(k, x); continue; }
      if (x === y || y === o) { val.set(k, x); continue; }
      if (x === o) { val.set(k, y); continue; }
      const p = (s) => (s === undefined ? undefined : JSON.parse(s.slice(k.length + 1)));
      val.set(k, k + '\n' + JSON.stringify(M.json(p(o), p(x), p(y))));
    }
    const order = weave([...mb.keys()], [...ma.keys()], [...mc.keys()]), out = [], done = new Set();
    // a thing both people moved shows up twice in the order: its last place counts
    const lastAt = new Map(order.map((k, i) => [k, i]));
    order.forEach((k, i) => { if (val.has(k) && lastAt.get(k) === i) { out.push(val.get(k)); done.add(k); } });
    // still worked on by one while the other took it away: back after the thing it used to follow
    for (const src of [[...ma.keys()], [...mc.keys()]]) src.forEach((k, i) => {
      if (!val.has(k) || done.has(k)) return;
      let j = -1;
      for (let q = i - 1; q >= 0 && j < 0; q--) j = out.findIndex((s) => keyOf(s) === src[q]);
      out.splice(j + 1, 0, val.get(k)); done.add(k);
    });
    return out;
  };

  // ---------- whole documents ----------
  M.merge = (kind, base, a, b) => ({ meta: M.json(base.meta, a.meta, b.meta), list: (kind === 'design' ? M.keyed : M.blocks)(base.list, a.list, b.list) });
  M.same = (a, b) => a.list.length === b.list.length && a.list.every((v, i) => v === b.list[i]) && eq(a.meta, b.meta);
  // a change as it travels: [[from, how many go, [what comes]], …]
  M.patch = (a, b) => ({ l: M.diff(a.list, b.list).map((h) => [h[0], h[1] - h[0], b.list.slice(h[2], h[3])]), m: eq(a.meta, b.meta) ? undefined : b.meta });
  M.apply = (a, p) => {
    const list = a.list.slice();
    if (!p || !Array.isArray(p.l)) throw new Error('bad change');
    let floor = Infinity;
    for (const h of [...p.l].reverse()) {
      if (!Array.isArray(h) || !Number.isInteger(h[0]) || !Number.isInteger(h[1]) || h[0] < 0 || h[1] < 0 || h[0] + h[1] > Math.min(a.list.length, floor) || !Array.isArray(h[2]) || !h[2].every((s) => typeof s === 'string')) throw new Error('bad change');
      floor = h[0];
      list.splice(h[0], h[1], ...h[2]);
    }
    if (p.m !== undefined && !isObj(p.m)) throw new Error('bad change');
    return { meta: p.m === undefined ? a.meta : p.m, list };
  };

  // ---------- the host's copy ----------
  M.Hub = class {
    constructor(kind, state) { this.kind = kind; this.state = state; this.rev = 1; this.old = new Map([[1, state]]); }
    at(rev) { return this.old.get(rev); }
    // `next` was made from version `rev`. Returns what everybody has to change, or null when nothing did.
    take(rev, next) {
      const base = this.old.get(rev);
      if (!base) return undefined;
      const now = rev === this.rev ? next : M.merge(this.kind, base, this.state, next);
      if (M.same(now, this.state)) return null;
      const p = M.patch(this.state, now);
      this.state = now; this.rev++;
      this.old.set(this.rev, now);
      if (this.old.size > 400) this.old.delete(this.old.keys().next().value);
      return { rev: this.rev, p };
    }
  };

  // ---------- a guest's copy ----------
  // `server`: the last version from the host. `sent`: what we sent and have no answer to yet.
  M.Client = class {
    constructor(kind, rev, state) { this.kind = kind; this.rev = rev; this.server = state; this.sent = null; }
    // our document now is `local`: what to send, or null (nothing new, or still waiting for an answer)
    out(local) {
      if (this.sent || M.same(local, this.server)) return null;
      this.sent = local;
      return { rev: this.rev, p: M.patch(this.server, local) };
    }
    // the host's version moved on; returns what our document has to look like now
    in(rev, p, mine, local) {
      if (rev !== this.rev + 1) return null;   // missed one: ask for everything again
      return this.step(rev, M.apply(this.server, p), mine, local);
    }
    step(rev, next, mine, local) {
      const from = mine && this.sent ? this.sent : this.server;
      const now = M.merge(this.kind, from, next, local);
      if (mine) this.sent = null; else if (this.sent) this.sent = M.merge(this.kind, this.server, next, this.sent);
      this.server = next; this.rev = rev;
      return now;
    }
  };

  // where a place in a text (counted in letters) ends up after the text changed
  M.moved = (from, to, at) => { let d = 0; for (const h of M.diff([...from], [...to])) { if (h[1] <= at && !(h[0] === h[1] && h[0] === at)) d += (h[3] - h[2]) - (h[1] - h[0]); else if (h[0] < at) return h[2] + Math.min(at - h[0], h[3] - h[2]); } return at + d; };

  root.EpicMerge = M;
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : globalThis);

// ===================================================================================================================
// The page's side: the shared document, the people in it, and the two ends of the line.
//   The owner's window (host) holds the master copy (EpicMerge.Hub) and lets people in; the Mac app only passes
//   messages on (Share.swift). A guest is this same page, opened in a web browser from the owner's Mac by its link.
// ===================================================================================================================
if (typeof document !== 'undefined' && typeof CC !== 'undefined') CC.Share = (() => {
  const M = window.EpicMerge, S = {}, el = CC.el, $ = CC.$;
  const ui = () => CC.UI, ed = () => CC.E, wr = () => CC.W.x;
  const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#65a30d', '#c026d3', '#475569', '#ea580c', '#0d9488', '#4f46e5'];
  const BIGGEST = 4e7;   // a picture larger than this (about 40 MB) does not travel

  // ---------- pictures ----------
  // A picture travels once to each person and is named by its contents after that. Works on the text of a whole
  // message: neither a picture's address nor its name has a quote or a backslash in it.
  const LONG = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+[^"')\s<>\\]{300,}/gi, NAME = /epicpic:([0-9a-z]+_[0-9a-z]+)/g;
  const byName = new Map(), byData = new Map();
  const nameOf = (d) => {
    let n = byData.get(d);
    if (n) return n;
    let a = 0x811c9dc5, b = 0x1b873593;
    for (let i = 0; i < d.length; i++) { const c = d.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
    n = (a >>> 0).toString(36) + (b >>> 0).toString(36) + '_' + d.length.toString(36);
    byData.set(d, n); byName.set(n, d);
    return n;
  };
  const pack = (msg) => { const pics = new Set(); const text = JSON.stringify(msg).replace(LONG, (d) => { const n = nameOf(d); pics.add(n); return 'epicpic:' + n; }); return { text, pics }; };
  const unpack = (text) => JSON.parse(text.replace(NAME, (all, n) => byName.get(n) || all));
  // a picture that came in: kept only under the name its contents give it
  const keepPic = (m) => { if (typeof m.d === 'string' && /^data:[^"\\\s<>]*$/.test(m.d)) nameOf(m.d); };
  let toldBig = false;
  const picsFor = (pics, had, send) => {
    for (const n of pics) {
      if (had.has(n)) continue;
      const d = byName.get(n);
      if (d.length > BIGGEST) { if (!toldBig) { toldBig = true; CC.toast('A picture is too large to share. The others see an empty frame in its place.', 6000); } continue; }
      had.add(n); send(JSON.stringify({ k: 'pic', n, d }));
    }
  };

  // ---------- the shared document on this page ----------
  let kind = '', docId = '', tab = null;      // which document it is
  let page = null, want = null;               // what this page shows (as last read), and what it should show
  let busy = false, can = 'edit', me = 'host', on = false;
  const tabOk = () => !tab || !CC.Tabs || CC.Tabs.live[kind] === tab;

  // --- Write: one entry for each paragraph, list, table… directly in the page
  const memo = new WeakMap();   // a paragraph → { src: how this browser writes it, ser: how everybody writes it }
  const ser = (n) => {
    if (n.nodeType === 3) return n.data.trim() ? '<p>' + CC.esc(n.data) + '</p>' : null;
    if (n.nodeType !== 1) return null;
    const src = n.outerHTML.replace(/ data-wcur=""/g, ''), m = memo.get(n);
    return m && m.src === src ? m.ser : src;
  };
  const kids = () => { const r = []; for (const n of wr().body.childNodes) { const s = ser(n); if (s !== null) r.push({ n, s }); } return r; };
  const node = (s) => {
    const t = document.createElement('div'); t.innerHTML = wr().sanitize(s);
    const real = [...t.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
    let n = real[0];
    if (real.length !== 1 || n.nodeType !== 1) { n = document.createElement(real.length ? 'div' : 'p'); if (real.length) n.append(...real); else n.innerHTML = '<br>'; }
    memo.set(n, { src: n.outerHTML, ser: s });
    return n;
  };
  const textOf = (ns) => ns.map((n) => n.textContent).join('');
  // a place in a paragraph counted in letters, and back
  const offsetIn = (n, node0, off) => { const r = document.createRange(); r.setStart(n, 0); try { r.setEnd(node0, off); } catch (e) { return 0; } return r.toString().length; };
  const placeIn = (n, at) => {
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let t, last = null;
    while ((t = w.nextNode())) { last = t; if (at <= t.length) return [t, at]; at -= t.length; }
    return last ? [last, last.length] : [n, 0];
  };
  const kidOf = (n) => { const b = wr().body; while (n && n.parentNode !== b) n = n.parentNode; return n; };
  const Write = {
    here: () => !!(CC.W && CC.W.x && wr().doc && wr().doc.id === docId) && tabOk(),
    free: () => !composing,
    id: () => wr().doc.id,
    read: () => { const m = copy(wr().doc); delete m.html; delete m.id; return { meta: m, list: kids().map((k) => k.s) }; },
    put: (s) => {
      const x = wr(), body = x.body, cur = kids(), hunks = M.diff(cur.map((k) => k.s), s.list);
      const sel = getSelection(), mine = document.activeElement === body && sel.rangeCount && body.contains(sel.anchorNode);
      const ends = mine ? [[sel.anchorNode, sel.anchorOffset], [sel.focusNode, sel.focusOffset]] : [];
      // what is on screen stays where it is when something above it changes
      let box = x.sheet; while (box && box !== document.documentElement && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      const gone = new Set(); for (const h of hunks) for (let i = h[0]; i < h[1]; i++) gone.add(cur[i].n);
      const top = box ? box.getBoundingClientRect().top : 0, still = box && hunks.length ? cur.find((k) => k.n.nodeType === 1 && !gone.has(k.n) && k.n.getBoundingClientRect().bottom > top) : null;
      const was = still ? still.n.getBoundingClientRect().top : 0;
      for (const h of hunks.reverse()) {
        const old = cur.slice(h[0], h[1]).map((k) => k.n), neu = s.list.slice(h[2], h[3]).map(node);
        const next = h[1] < cur.length ? cur[h[1]].n : null;
        // the cursor stood in a paragraph that is being replaced: the same letter in the new one
        const marks = ends.map((e) => { const k = kidOf(e[0]), i = k ? old.indexOf(k) : -1; return i < 0 ? null : textOf(old.slice(0, i)).length + offsetIn(k, e[0], e[1]); });
        const before = marks.some((v) => v !== null) ? textOf(old) : '';
        for (const n of old) n.remove();
        for (const n of neu) body.insertBefore(n, next);
        if (marks.some((v) => v !== null)) {
          const after = textOf(neu);
          marks.forEach((v, i) => {
            if (v === null) return;
            const at = [...before.slice(0, v)].length;
            let to = [...after].slice(0, M.moved(before, after, at)).join('').length;
            if (!neu.length) { const p = next || body.lastElementChild; ends[i] = p ? placeIn(p, next ? 0 : p.textContent.length) : [body, 0]; return; }
            let j = 0; while (j < neu.length - 1 && to > neu[j].textContent.length) to -= neu[j++].textContent.length;
            ends[i] = placeIn(neu[j], to);
          });
        }
      }
      if (hunks.length && mine) { try { sel.setBaseAndExtent(ends[0][0], ends[0][1], ends[1][0], ends[1][1]); } catch (e) { /* that place is gone */ } }
      if (still && still.n.isConnected) box.scrollTop += still.n.getBoundingClientRect().top - was;
      const now = copy(x.doc); delete now.html; delete now.id;
      const other = JSON.stringify(now) !== JSON.stringify(s.meta);
      if (other) {
        for (const k of Object.keys(now)) if (!(k in s.meta)) delete x.doc[k];
        Object.assign(x.doc, copy(s.meta));
        if (ui().mode === 'write' && document.activeElement !== $('#title')) $('#title').value = x.doc.title || '';
        x.applyPage(); x.ribbon();
      }
      if (hunks.length || other) x.changed();
    },
    load: (s) => { CC.W.load(Object.assign(copy(s.meta), { html: '' }), null, { same: true }); wr().body.textContent = ''; docId = wr().doc.id; Write.put(s); },
    lock: (yes) => wr().body.setAttribute('contenteditable', yes ? 'false' : 'true'),
    where: () => {
      const sel = getSelection(), b = wr().body;
      if (!sel.rangeCount || !b.contains(sel.anchorNode) || !b.contains(sel.focusNode)) return null;
      const ks = kids().map((k) => k.n), f = (n, o) => { if (n === b) { const c = ks[Math.min(o, ks.length - 1)]; return c ? [ks.indexOf(c), 0] : null; } const k = kidOf(n), i = ks.indexOf(k); return i < 0 ? null : [i, offsetIn(k, n, o)]; };
      const a = f(sel.anchorNode, sel.anchorOffset), z = f(sel.focusNode, sel.focusOffset);
      return a && z ? [...a, ...z] : null;
    },
  };
  let composing = false;

  // --- Design: one entry for each page, each thing on a page and each picture in use
  const dmemo = new WeakMap(); let amemo = new Map(), mmemo = null, dkeys = new Map();
  const entry = (o, key, make) => { const m = dmemo.get(o), src = make(); if (m && m.key === key && m.src === src) return m.ser; return key + '\n' + src; };
  const itemSrc = (n, pg) => JSON.stringify({ pg, n });
  const pageSrc = (p) => { const o = Object.assign({}, p); delete o.items; return JSON.stringify(o); };
  const designMeta = (d) => { const o = Object.assign({}, d); delete o.pages; delete o.assets; delete o.id; return o; };
  const part = (s) => { const i = s.indexOf('\n'); return [s.slice(0, i), JSON.parse(s.slice(i + 1))]; };
  const refill = (o, from, keep) => { for (const k of Object.keys(o)) if (!(k in from) && k !== keep) delete o[k]; return Object.assign(o, from); };
  let dragging = false;
  const Design = {
    here: () => !!(ed() && ed().doc && ed().doc.id === docId) && tabOk(),
    free: () => !dragging,
    step: () => ed().commits + (ed().hist.snap() !== ed().hist.last ? 1 : 0),   // what is not finished yet belongs to the step to come
    id: () => ed().doc.id || (ed().doc.id = CC.uid('d')),
    read: () => {
      const d = ed().doc, list = [], keys = new Map();
      const name = (k) => { let q = k, i = 2; while (keys.has(q)) q = k + '#' + i++; return q; };
      for (const p of d.pages) {
        const kp = name('p:' + p.id); keys.set(kp, p);
        const pg = kp.slice(2); list.push(entry(p, kp, () => pageSrc(p)));
        for (const n of p.items) { const k = name('i:' + n.id); keys.set(k, n); list.push(entry(n, k, () => itemSrc(n, pg))); }
      }
      for (const [id, v] of Object.entries(CC.pruneAssets(d))) {
        const m = amemo.get(id);
        if (m && m.v === v && typeof v === 'string') { list.push(m.ser); continue; }
        const s = 'a:' + id + '\n' + JSON.stringify(v), same = m && m.ser === s ? m.ser : s;
        amemo.set(id, { v, ser: same }); list.push(same);
      }
      dkeys = keys;
      const src = JSON.stringify(designMeta(d));
      return { meta: mmemo && mmemo.src === src ? mmemo.val : JSON.parse(src), list };
    },
    put: (s) => {
      const E = ed(), d = E.doc;
      Design.read();   // which object goes with which entry
      const pages = [], at = new Map(), items = [], fresh = [];
      for (const line of s.list) {
        const key = line.slice(0, line.indexOf('\n')), o = dkeys.get(key), t = key[0];
        if (t === 'a') { const id = key.slice(2), m = amemo.get(id); if (!m || m.ser !== line || !(id in d.assets)) { const v = part(line)[1]; d.assets[id] = v; amemo.set(id, { v, ser: line }); } continue; }
        const m = o && dmemo.get(o);
        if (t === 'p') {
          let p = o;
          if (!p || !(m && m.key === key && m.ser === line && m.src === pageSrc(p))) { const v = part(line)[1]; p = p ? refill(p, v, 'items') : Object.assign(v, { items: [] }); fresh.push([p, key, line, null]); }
          pages.push(p); at.set(key.slice(2), p); items.push([p, []]);
        } else {
          let n = o, pg;
          const v = part(line)[1]; pg = v.pg;
          if (!n) { n = v.n; fresh.push([n, key, line, pg]); }
          else if (!(m && m.key === key && m.ser === line && m.src === itemSrc(n, pg))) {
            const text = n.text;
            refill(n, v.n); fresh.push([n, key, line, pg]);
            if (E.editing === n.id && E.editor && n.text !== text) {
              const ta = E.editor, mv = (i) => [...n.text].slice(0, M.moved(text, n.text, [...text.slice(0, i)].length)).join('').length, a = mv(ta.selectionStart), z = mv(ta.selectionEnd);
              ta.value = n.text; ta.setSelectionRange(a, z);
            }
          }
          items.push([null, n, pg]);
        }
      }
      if (!pages.length) return;   // the owner's copy puts a page back (see `whole`)
      const lists = new Map(pages.map((p) => [p, []]));
      let last = pages[0];
      for (const it of items) { if (it[0]) { last = it[0]; continue; } lists.get(at.get(it[2]) || last).push(it[1]); }   // its page is gone, the thing is not: it goes on the page before
      for (const [p, l] of lists) p.items = l;
      d.pages = pages;
      const src0 = JSON.stringify(designMeta(d));
      if (JSON.stringify(s.meta) !== src0 && !(mmemo && mmemo.src === src0 && JSON.stringify(mmemo.val) === JSON.stringify(s.meta))) {
        const v = copy(s.meta), fonts = JSON.stringify(d.fonts || {});
        for (const k of Object.keys(designMeta(d))) if (!(k in v)) delete d[k];
        Object.assign(d, v);
        if (JSON.stringify(d.fonts || {}) !== fonts) CC.I.loadDocFonts(d).then(() => E.req()).catch(() => {});
        if (ui().mode === 'design' && document.activeElement !== $('#title')) $('#title').value = d.title || '';
      }
      for (const p of pages) CC.wakePdf(p, E.editing || undefined);
      for (const [o, key, line, pg] of fresh) dmemo.set(o, { key, ser: line, src: pg === null ? pageSrc(o) : itemSrc(o, pg) });
      mmemo = { src: JSON.stringify(designMeta(d)), val: s.meta };
      if (E.editing && !E.findNode(E.editing)) E.stopEdit();
      let lost = false; for (const id of [...E.sel]) if (!E.findNode(id)) { E.sel.delete(id); lost = true; }
      if (!pages.some((p) => p.id === E.page)) E.page = pages[0].id;
      E.pos(); E.hist.last = E.hist.snap();
      E.emit('change'); if (lost) E.emit('select'); E.req();
    },
    load: async (s) => {
      const d = Object.assign(copy(s.meta), { id: CC.uid('d'), pages: [CC.newPage(800, 600)], assets: {} });
      await ui().openDoc(d, null, { same: true });
      docId = ed().doc.id; amemo = new Map(); mmemo = null;
      Design.put(s); ed().page = ed().doc.pages[0].id; ed().zoomFit(true);
    },
    lock: () => {},
    where: () => (spot || ed().sel.size ? { p: spot ? spot.p : ed().page, x: spot ? spot.x : null, y: spot ? spot.y : null, s: [...ed().sel].slice(0, 50) } : null),
  };
  let spot = null, A = Write;

  // ---------- keeping page and document together ----------
  let steps = [], undone = [], undoing = false, split = false, toldLook = 0;
  const record = (before, after) => {
    if (undoing) return;
    const t = Date.now(), l = steps[steps.length - 1], of = A.step ? A.step() : null;
    // In a design a step ends where the design says so (a slow drag is one, two quick moves are two); in a text, at a pause.
    if (l && !split && (of !== null ? l.of === of : t - l.t < 1200 && t - l.t0 < 8000)) {
      if (l.after !== before) l.before = M.merge(kind, l.after, l.before, before);   // somebody else changed something in between: that is not part of this step
      l.after = after; l.t = t;
    } else steps.push({ before, after, t, t0: t, of });
    if (steps.length > 200) steps.shift();
    undone = []; split = false;
  };
  // what was changed on this page since the last look goes into `want`
  const gather = () => {
    if (!A.here()) return;
    const now = A.read();
    if (M.same(now, page)) return;
    if (can === 'note' && !fair(page, now, myName())) {
      page = now;
      if (Date.now() - toldLook > 5000) { toldLook = Date.now(); CC.toast('You can comment and suggest changes here. Other changes are put back.', 4000); }
      return;
    }
    if (can === 'look') {
      page = now;   // only looking: `want` stays as it was and is put back
      if (Date.now() - toldLook > 5000) { toldLook = Date.now(); CC.toast('You can only look at this document. Ask its owner if you want to change it.', 4000); }
      return;
    }
    record(page, now);
    want = want === page ? now : M.merge(kind, page, want, now);
    page = now;
  };
  const settle = () => {
    if (want === page) return;
    if (M.same(want, page)) { want = page; return; }
    if (!A.here() || !A.free()) return;   // in the middle of a letter or a drag, or on another tab: a moment later
    busy = true;
    try { A.put(want); page = want; } catch (e) { console.error('sharing', e); } finally { busy = false; }
  };
  S.sync = () => {
    if (!on || busy) return;
    gather();
    if (me === 'host') hostTake(); else guestPush();
    settle(); tellWhere(); drawSoon();
  };
  let soonT = 0, slowT = 0;
  S.touched = () => { if (on && !busy && !soonT) soonT = setTimeout(() => { soonT = 0; S.sync(); }, 120); };

  // Undo takes back what was done here, never what somebody else did.
  const walk = (from, to, back) => {
    if (!on || !A.here()) return false;
    S.sync();
    if (can === 'look') return true;
    for (let s; (s = from.pop());) {
      const now = back ? M.merge(kind, s.after, page, s.before) : M.merge(kind, s.before, page, s.after);
      if (M.same(now, page)) continue;
      to.push(s); undoing = split = true;   // what comes after an undo or a redo is a step of its own
      try { want = now; settle(); if (me === 'host') hostTake(); else guestPush(); settle(); } finally { undoing = false; }
      drawSoon(); return true;
    }
    return true;
  };
  S.undo = () => walk(steps, undone, true);
  S.redo = () => walk(undone, steps, false);
  // asked by an editor: only the one that holds the shared document
  S.undoIn = (k) => on && k === kind && S.undo();
  S.redoIn = (k) => on && k === kind && S.redo();

  // ---------- other people's cursors ----------
  let people = [], marks = new Map(), lastWhere = '', whereT = 0, frame = 0, layer = null;
  const tellWhere = () => {
    if (!on || whereT) return;
    whereT = setTimeout(() => {
      whereT = 0; if (!on) return;
      const c = A.here() && ui().mode === kind ? A.where() : null, s = JSON.stringify(c);
      if (s === lastWhere) return;
      lastWhere = s;
      if (me === 'host') toAll({ k: 'cur', id: 'host', c }); else up({ k: 'cur', c });
    }, 100);
  };
  const drawSoon = () => { if (on && !frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  const flag = (p, x, y, cls) => el('div', { class: 'share-flag no-t ' + cls, style: { left: x + 'px', top: y + 'px', background: p.color } }, p.name);
  const draw = () => {
    if (!on || !A.here()) { if (layer) layer.remove(); return; }
    const home = kind === 'write' ? wr().sheet : $('#stage');
    if (!layer) layer = el('div', { class: 'share-layer no-t', 'aria-hidden': 'true' });
    if (layer.parentNode !== home) home.append(layer);
    layer.textContent = '';
    const ks = kind === 'write' ? kids().map((k) => k.n) : null, z = ks ? wr().zoom || 1 : 1, o = ks ? home.getBoundingClientRect() : null;
    for (const h of holds.values()) {
      const tag = Object.assign({}, h, { name: '🔒 ' + h.name });
      if (ks) {
        const a = ks[h.i], f = ks[Math.min(ks.length, h.i + h.n) - 1]; if (!a || !f) continue;
        const q = a.getBoundingClientRect(), e = f.getBoundingClientRect(), x = (q.left - o.left) / z - 8, y = (q.top - o.top) / z - 3;
        layer.append(el('div', { class: 'share-hold', style: { left: x + 'px', top: y + 'px', width: q.width / z + 16 + 'px', height: (e.bottom - q.top) / z + 6 + 'px', borderColor: h.color } }), flag(tag, x, y, 'on-text'));
      } else {
        const E = ed(), pos = E.pos(); let first = true;
        for (const id of h.ids) {
          const f = E.findNode(id), w = f && pos[f.page.id]; if (!w) continue;
          const n = f.node, q = E.toScreen(w.x + n.x, w.y + n.y);
          layer.append(el('div', { class: 'share-hold', style: { left: q[0] + 'px', top: q[1] + 'px', width: n.w * E.view.z + 'px', height: n.h * E.view.z + 'px', borderColor: h.color, transform: n.rot ? `rotate(${+n.rot}deg)` : '' } }));
          if (first) layer.append(flag(tag, q[0], q[1], 'on-text')); first = false;
        }
      }
    }
    for (const p of people) {
      const c = marks.get(p.id);
      if (!c || p.id === me) continue;
      try {
        if (ks) {
          const a = ks[c[0]], f = ks[c[2]];
          if (!a || !f) continue;
          const r = document.createRange(), pa = placeIn(a, c[1]), pf = placeIn(f, c[3]);
          r.setStart(...pa); r.setEnd(...pf);
          if (r.collapsed && (pa[0] !== pf[0] || pa[1] !== pf[1])) { r.setStart(...pf); r.setEnd(...pa); }
          if (!r.collapsed) for (const q of [...r.getClientRects()].slice(0, 80)) layer.append(el('div', { class: 'share-sel', style: { left: (q.left - o.left) / z + 'px', top: (q.top - o.top) / z + 'px', width: q.width / z + 'px', height: q.height / z + 'px', background: p.color } }));
          const t = document.createRange(); t.setStart(...pf); t.collapse(true);
          const q = t.getClientRects()[0] || (pf[0].nodeType === 1 ? pf[0] : pf[0].parentNode).getBoundingClientRect(), x = (q.left - o.left) / z, y = (q.top - o.top) / z;
          layer.append(el('div', { class: 'share-caret', style: { left: x + 'px', top: y + 'px', height: Math.min(q.height || 18, 60) / z + 'px', background: p.color } }), flag(p, x, y, 'on-text'));
        } else {
          const E = ed(), pos = E.pos(), at = (pg, x, y) => { const w = pos[pg]; return w ? E.toScreen(w.x + x, w.y + y) : null; };
          for (const id of Array.isArray(c.s) ? c.s : []) {
            const f = E.findNode(id); if (!f) continue;
            const n = f.node, q = at(f.page.id, n.x, n.y); if (!q) continue;
            layer.append(el('div', { class: 'share-box', style: { left: q[0] + 'px', top: q[1] + 'px', width: n.w * E.view.z + 'px', height: n.h * E.view.z + 'px', borderColor: p.color, transform: n.rot ? `rotate(${+n.rot}deg)` : '' } }));
          }
          const q = Number.isFinite(c.x) && Number.isFinite(c.y) ? at(c.p, c.x, c.y) : null;
          if (q) layer.append(el('div', { class: 'share-dot', style: { left: q[0] + 'px', top: q[1] + 'px', background: p.color } }), flag(p, q[0] + 10, q[1] + 10, 'on-page'));
        }
      } catch (e) { /* that place is gone: the next message says where they are now */ }
    }
  };

  // listeners that live only while something is shared
  let offs = [];
  const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
  let hooked = false;
  const start = () => {
    on = true; steps = []; undone = []; split = false; lastWhere = ''; marks.clear(); dragging = composing = false; spot = null; toldBig = false;
    fresh();
    slowT = setInterval(tick, 1000);   // what gives no sign of its own (a name typed in the title box…)
    const stopLead = (e) => { if (following && !(e.target && e.target.closest && e.target.closest('#shareBar,#sharePills,.share-chat,.modal-back'))) S.follow(''); };
    for (const ev of ['wheel', 'pointerdown', 'keydown', 'touchstart']) listen(document, ev, stopLead, { capture: true, passive: true });
    if (kind === 'write') {
      const b = wr().body;
      listen(document, 'scroll', see, true);
      listen(b, 'compositionstart', () => { composing = true; });
      listen(b, 'compositionend', () => { composing = false; S.touched(); });
      listen(b, 'beforeinput', (e) => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); e.inputType === 'historyUndo' ? S.undo() : S.redo(); } }, true);
      listen(b, 'keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); e.shiftKey || /y/i.test(e.key) ? S.redo() : S.undo(); } }, true);
      listen(document, 'selectionchange', tellWhere);
      listen(window, 'resize', drawSoon);
    } else {
      const st = $('#stage'), cv = $('#canvas');
      listen(cv, 'pointerdown', () => { dragging = true; }, true);
      for (const ev of ['pointerup', 'pointercancel', 'blur']) listen(window, ev, () => { if (dragging) { dragging = false; S.touched(); } }, true);
      listen(st, 'pointermove', (e) => {
        const E = ed(), r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
        const p = E.pageAtScreen(sx, sy); const q = p ? E.screenToPage(p, sx, sy) : null;
        spot = q ? { p: p.id, x: Math.round(q[0]), y: Math.round(q[1]) } : null; tellWhere();
      });
      listen(st, 'pointerleave', () => { spot = null; tellWhere(); });
      if (!hooked) { hooked = true; ed().on('view', drawSoon); ed().on('view', see); ed().on('select', tellWhere); }   // both do nothing while nothing is shared
    }
    button();
  };
  const finish = () => {
    on = false; clearInterval(slowT); clearTimeout(soonT); clearTimeout(whereT); cancelAnimationFrame(frame); slowT = soonT = whereT = frame = 0;
    for (const f of offs) f(); offs = [];
    if (layer) layer.remove(); layer = null;
    steps = []; undone = []; people = []; marks.clear(); byName.clear(); byData.clear(); amemo = new Map(); mmemo = null; dkeys = new Map();
    page = want = null; can = 'edit'; fresh(); unpill();
    document.documentElement.classList.remove('share-look', 'share-note'); if (me === 'host') rules.save = false;
    if (kind === 'write' && CC.WSuggest) CC.WSuggest.refresh();
    button(); if (redraw) redraw();
  };

  // ===== more ways to work together ===================================================================================
  // Nothing of this is written into the document: it lives in the open windows and is gone when sharing ends.
  let rules = { save: false }, endAt = 0, endMins = 0, warned = false;
  let talk = [], unread = 0, chatBox = null, bar = null, pills = null;
  let following = '', lastSee = '', seeT = 0, views = new Map();
  let log = [], logN = 0, dirty = new Set(), cutOut = [], seenN = 0, away = false;
  let holds = new Map(), heldBy = '';
  const myName = () => (people.find((p) => p.id === me) || {}).name || '';
  const mine = (e) => e.by === me;
  const lockUp = () => {
    A.lock(can === 'look');
    document.documentElement.classList.toggle('share-look', can === 'look'); document.documentElement.classList.toggle('share-note', can === 'note');
    if (kind === 'write' && CC.WSuggest) { CC.WSuggest.refresh(); if (wr().ribbon) wr().ribbon(); }
  };

  // --- "Can comment": what such a person sends may only be comments and suggestions in their own name ---
  const LEAVES = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre';
  const without = (list, name) => {   // these paragraphs as they were before this person's suggestions
    const b = new DOMParser().parseFromString(list.join(''), 'text/html').body, open = (e) => e.replaceWith(...e.childNodes);
    b.querySelectorAll('mark.comment').forEach(open);
    b.querySelectorAll('ins.sg,del.sg').forEach((e) => { if (e.dataset.by === name) { if (e.tagName === 'INS') e.remove(); else open(e); } });
    const by = (v) => String(v || '').split('|').slice(3).join('|');
    b.querySelectorAll('[data-sj]').forEach((e) => { if (by(e.dataset.sj) === name) e.removeAttribute('data-sj'); });
    for (const e of [...b.querySelectorAll('[data-sp]')]) {
      if (by(e.dataset.sp) !== name) continue;
      const all = [...b.querySelectorAll(LEAVES)], up = all[all.indexOf(e) - 1];
      if (up) { up.append(...e.childNodes); e.remove(); } else if (!e.textContent.trim()) e.remove();
    }
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' ');
    b.normalize();
    const INL = 'b,strong,i,em,u,s,span,a,font,sub,sup,code,ins,del,small,big';
    for (const e of [...b.querySelectorAll(INL)].reverse()) if (!e.childNodes.length) e.remove();
    for (const e of [...b.querySelectorAll(INL)]) {
      let n; while (e.isConnected && (n = e.nextSibling) && n.nodeType === 1 && n.cloneNode(false).isEqualNode(e.cloneNode(false))) { e.append(...n.childNodes); n.remove(); }
    }
    b.querySelectorAll('[class=""],[style=""]').forEach((e) => { if (!e.getAttribute('class')) e.removeAttribute('class'); if (!e.getAttribute('style')) e.removeAttribute('style'); });
    b.querySelectorAll(LEAVES).forEach((e) => { while (e.lastChild && e.lastChild.nodeName === 'BR') e.lastChild.remove(); });
    b.normalize();
    return b.innerHTML;
  };
  const fairNotes = (a, b, name) => {
    a = a || []; b = b || []; if (!Array.isArray(a) || !Array.isArray(b)) return false;
    const said = (x) => JSON.stringify([x.by, x.at, x.text]), old = new Map(a.map((c) => [c.id, c])), now = new Map(b.map((c) => [c.id, c]));
    for (const c of a) {
      const d = now.get(c.id);
      if (!d) { if (c.by !== name) return false; continue; }
      if (c.by !== name ? said(c) !== said(d) : d.by !== name) return false;
    }
    for (const d of b) {
      const c = old.get(d.id), was = ((c && c.replies) || []).map(said), is = (d.replies || []).map(said);
      if (!c && d.by !== name) return false;
      if (c && (c.replies || []).some((r) => r.by !== name && !is.includes(said(r)))) return false;
      if ((d.replies || []).some((r) => r.by !== name && !was.includes(said(r)))) return false;
    }
    return true;
  };
  const fair = (before, after, name) => {
    try {
      if (!name || !after.list.length) return false;
      const a = before.meta || {}, b = after.meta || {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== 'comments' && JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
      if (!fairNotes(a.comments, b.comments, name)) return false;
      return M.diff(before.list, after.list).every(([a0, a1, b0, b1]) => {
        const one = a0 > 0 && b0 > 0 ? 1 : 0;
        return without(before.list.slice(a0 - one, a1), name) === without(after.list.slice(b0 - one, b1), name);
      });
    } catch (e) { return false; }
  };

  // --- holding a part, so nobody else changes it meanwhile ---
  const tellHolds = () => { toAll({ k: 'holds', list: [...holds.values()] }); bars(); drawSoon(); if (redraw) redraw(); };
  const heldToast = (name) => CC.toast(name + ' · ' + CC.T.t('is holding this part. Your change there was put back.'), 4000);
  const letGo = (id) => { if (holds.delete(id)) tellHolds(); };
  const hold = (by, h) => {
    const p = who().find((x) => x.id === by);
    if (!hub || !p || p.can !== 'edit') return '';
    if (!h) { letGo(by); return ''; }
    const others = [...holds.values()].filter((x) => x.id !== by), o = { id: p.id, name: p.name, color: p.color };
    if (kind === 'write') {
      const s = h.s, l = hub.state.list; let best = -1;
      if (!Array.isArray(s) || !s.length || s.length > 40 || !Number.isFinite(h.i)) return 'again';
      for (let i = 0; i + s.length <= l.length; i++) if (s.every((v, j) => l[i + j] === v) && (best < 0 || Math.abs(i - h.i) < Math.abs(best - h.i))) best = i;
      if (best < 0) return 'again';
      const x = others.find((q) => q.i < best + s.length && q.i + q.n > best); if (x) return { name: x.name };
      o.i = best; o.n = s.length;
    } else {
      const have = new Set(hub.state.list.map((s) => s.slice(0, s.indexOf('\n'))));
      o.ids = (Array.isArray(h.ids) ? h.ids : []).filter((x) => typeof x === 'string' && have.has('i:' + x)).slice(0, 200);
      if (!o.ids.length) return 'again';
      const x = others.find((q) => q.ids.some((v) => o.ids.includes(v))); if (x) return { name: x.name };
    }
    holds.set(by, o); tellHolds();
    return '';
  };
  // `trial` without what touches somebody else's part
  const guard = (by, before, trial) => {
    const theirs = [...holds.values()].filter((h) => h.id !== by); heldBy = '';
    if (!theirs.length) return trial;
    if (kind === 'write') {
      const list = []; let at = 0;
      for (const [a0, a1, b0, b1] of M.diff(before.list, trial.list)) {
        const h = theirs.find((x) => (a0 === a1 ? a0 > x.i && a0 < x.i + x.n : a0 < x.i + x.n && a1 > x.i));
        list.push(...before.list.slice(at, a0)); at = a1;
        if (h) { heldBy = h.name; list.push(...before.list.slice(a0, a1)); } else list.push(...trial.list.slice(b0, b1));
      }
      if (!heldBy) return trial;
      list.push(...before.list.slice(at));
      return { meta: trial.meta, list };
    }
    const map = (l) => new Map(l.map((s) => [s.slice(0, s.indexOf('\n')), s])), was = map(before.list), now = map(trial.list), list = trial.list.slice();
    for (const h of theirs) for (const id of h.ids) {
      const k = 'i:' + id, a = was.get(k), b = now.get(k); if (!a) continue;
      const q = JSON.stringify(id), pg = part(a)[1].pg;
      // taken away, put into a group, or its page is gone: the whole step is refused, so that nothing is lost halfway
      if (b === undefined || !now.has('p:' + pg) || trial.list.some((s) => s !== b && s[0] === 'i' && !before.list.includes(s) && s.includes('"id":' + q))) { heldBy = h.name; return { meta: before.meta, list: before.list }; }
      if (a !== b) { heldBy = h.name; list[list.indexOf(b)] = a; }
    }
    return heldBy ? { meta: trial.meta, list } : trial;
  };
  const slide = (by, a, b) => {
    if (!holds.size) return;
    let moved = false;
    if (kind !== 'write') {
      const have = new Set(b.list.map((s) => s.slice(0, s.indexOf('\n'))));
      for (const h of [...holds.values()]) { const l = h.ids.filter((x) => have.has('i:' + x)); if (l.length !== h.ids.length) { moved = true; h.ids = l; if (!l.length) holds.delete(h.id); } }
    } else {
      const hunks = M.diff(a.list, b.list);
      for (const h of [...holds.values()]) {
        const s = h.i, e = h.i + h.n; let s2 = s, e2 = e;
        for (const [a0, a1, b0, b1] of hunks) {
          const d = b1 - b0 - (a1 - a0);
          if (a1 <= s) { s2 += d; e2 += d; } else if (a0 < e) { e2 += d; if (a0 < s) s2 = b0; } else if (a0 === e && a1 === e && by === h.id) e2 += d;
        }
        if (s2 === s && e2 === e) continue;
        moved = true; if (e2 <= s2) holds.delete(h.id); else { h.i = s2; h.n = e2 - s2; }
      }
    }
    if (moved) tellHolds();
  };
  // every change of the document goes through here
  const takeIn = (by, rev, next) => {
    const before = hub.state; heldBy = '';
    let r;
    if (holds.size) {
      const trial = rev === hub.rev ? next : M.merge(kind, hub.at(rev), before, next), ok = guard(by, before, trial);
      r = ok === trial ? hub.take(rev, next) : hub.take(hub.rev, ok);
    } else r = hub.take(rev, next);
    if (r) { const h = heldBy; slide(by, before, hub.state); jot(by, before, hub.state); heldBy = h; }
    return r;
  };
  const holdHere = () => {
    if (holds.has(me)) { if (me === 'host') letGo(me); else up({ k: 'hold', h: null }); return; }
    if (!A.here()) return;
    S.sync();
    const w = A.where(); let h = null;
    if (kind === 'write' && w) { const i = Math.min(w[0], w[2]), n = Math.abs(w[2] - w[0]) + 1; if (n > 40) return CC.toast('That is too much to hold. Select 40 paragraphs at most.'); h = { i, s: page.list.slice(i, i + n) }; }
    if (kind !== 'write' && w && w.s && w.s.length) h = { ids: w.s };
    if (!h) return CC.toast(kind === 'write' ? 'Click in a paragraph first.' : 'Select something first.');
    if (me === 'host') holdAnswer(hold(me, h)); else up({ k: 'hold', h });
  };
  const holdAnswer = (r) => { if (r === 'again') CC.toast('That did not work just now. Try again.'); else if (r) CC.toast(r.name + ' · ' + CC.T.t('is holding this part already.')); };

  // --- who changed what (the owner keeps the list, everybody gets it) ---
  const words = (s) => (new DOMParser().parseFromString(s || '', 'text/html').body.textContent || '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const jot = (by, a, b) => {
    const p = who().find((x) => x.id === by); if (!p) return;
    const now = Date.now();
    const add = (what, t, at) => {
      const l = [...log].reverse().find((e) => e.by === by && now - e.at < 120000 && e.kind !== 'gone' && (at.key !== undefined ? e.key === at.key : at.i !== undefined ? e.i === at.i && e.key === undefined : e.kind === what && e.i === undefined && e.key === undefined));
      if (l && l.kind === 'new' && what === 'gone') { log.splice(log.indexOf(l), 1); dirty.delete(l); cutOut.push(l.e); return; }
      if (l) { Object.assign(l, { n: ++logN, at: now, t: what === 'gone' && !t ? l.t : t, kind: l.kind === 'new' ? 'new' : what }); dirty.add(l); return; }
      const e = Object.assign({ e: ++logN, n: logN, by, name: p.name, color: p.color, at: now, kind: what, t }, at);
      log.push(e); dirty.add(e); if (log.length > 400) { const x = log.shift(); dirty.delete(x); cutOut.push(x.e); }
    };
    if (kind === 'write') {
      const hunks = M.diff(a.list, b.list);
      for (const e of log) if (e.i !== undefined) {
        let i = e.i; for (const [a0, a1, b0, b1] of hunks) { if (a1 <= e.i) i += b1 - b0 - (a1 - a0); else if (a0 <= e.i) i = b0 + Math.min(e.i - a0, Math.max(0, b1 - b0 - 1)); }
        e.i = i;
      }
      let left = 40;
      for (const [a0, a1, b0, b1] of hunks) for (let j = 0; j < Math.max(a1 - a0, b1 - b0) && left; j++, left--) {
        const x = a0 + j < a1 ? words(a.list[a0 + j]) : null, y = b0 + j < b1 ? words(b.list[b0 + j]) : null;
        if (y === null) { if (x) add('gone', x, { i: b1 }); } else if (x !== null || y) add(x === null ? 'new' : 'changed', y, { i: b0 + j });
      }
      const c = JSON.stringify((a.meta || {}).comments || []), d = (b.meta || {}).comments || [];
      if (c !== JSON.stringify(d)) { const l = d.flatMap((t) => [t, ...(t.replies || [])]).filter((t) => t.by === p.name).sort((s, t) => (+new Date(t.at) || 0) - (+new Date(s.at) || 0))[0]; add('note', l ? String(l.text || '').slice(0, 160) : '', {}); }
      const rest = (m) => { const o = Object.assign({}, m); delete o.comments; return JSON.stringify(o); };
      if (rest(a.meta) !== rest(b.meta)) add('set', '', {});
    } else {
      const map = (l) => new Map(l.filter((s) => s[0] !== 'a').map((s) => [s.slice(0, s.indexOf('\n')), s])), x = map(a.list), y = map(b.list); let left = 40;
      const say = (s) => { const v = part(s)[1]; return String(s[0] === 'p' ? v.name || '' : v.n.text || v.n.name || '').replace(/\s+/g, ' ').slice(0, 160); };
      for (const [k, s] of y) if (x.get(k) !== s && left) { left--; add(x.has(k) ? 'changed' : 'new', say(s), { key: k }); }
      for (const [k, s] of x) if (!y.has(k) && left) { left--; add('gone', say(s), { key: k }); }
      if (JSON.stringify(a.meta) !== JSON.stringify(b.meta)) add('set', '', {});
    }
  };
  const sendLog = () => { if (dirty.size || cutOut.length) toAll({ k: 'log', l: [...dirty], off: cutOut }); dirty = new Set(); cutOut = []; };
  const newest = () => log.reduce((n, e) => Math.max(n, e.n), 0);
  const look = () => {
    const here = !document.hidden && document.hasFocus() && A.here() && (me === 'host' || alive);
    if (!here) { away = true; return; }
    if (away) {
      away = false;
      const l = log.filter((e) => e.n > seenN && !mine(e)), from = seenN;
      if (l.length) pill('news', [el('span', { class: 'no-t' }, [...new Set(l.map((e) => e.name))].join(', ')), ' ', el('span', {}, 'changed this document while you were away.')], 'Show', () => S.changes(from));
    }
    const n = newest(); if (n === seenN) return;
    seenN = n; if (me !== 'host') try { sessionStorage.setItem('epic-share-seen', String(n)); } catch (e) { /* only for this page */ }
  };
  const goTo = async (e) => {
    CC.shutModal();
    if (!A.here()) { if (me === 'host' && tab && CC.Tabs.list.includes(tab)) await CC.Tabs.show(tab); else return; }
    let n = null;
    if (kind === 'write') {
      if (e.i === undefined) return;
      const l = kids(); let best = -1;
      if (e.t) l.forEach((k, i) => { if (words(k.s) === e.t && (best < 0 || Math.abs(i - e.i) < Math.abs(best - e.i))) best = i; });
      n = (l[best < 0 ? Math.min(e.i, l.length - 1) : best] || {}).n;
      if (n) { n.scrollIntoView({ block: 'center' }); n.animate([{ backgroundColor: e.color + '55' }, { backgroundColor: 'transparent' }], 1600); }
    } else if (e.key && e.key[0] === 'i' && ed().findNode(e.key.slice(2))) {
      const E = ed(), f = E.findNode(e.key.slice(2)), pos = E.pos()[f.page.id], r = $('#canvas').getBoundingClientRect(), z = E.view.z;
      if (pos) E.setView({ ox: r.width / 2 - (pos.x + f.node.x + f.node.w / 2) * z, oy: r.height / 2 - (pos.y + f.node.y + f.node.h / 2) * z, fit: false });
      E.select([f.node.id]);
    }
  };
  S.changes = (from) => {
    const since = from === undefined ? Infinity : from, KIND = { new: 'Added', changed: 'Changed', gone: 'Taken out', set: 'Changed the settings', note: 'Comments' };
    const l = [...log].sort((a, b) => b.n - a.n), box = el('div', { class: 'share-log' });
    if (!l.length) box.append(el('p', { class: 'hint' }, 'Nothing has changed since sharing began.'));
    for (const e of l) box.append(el('button', { class: 'share-log-row' + (e.n > since && !mine(e) ? ' new' : ''), type: 'button', onclick: () => goTo(e) },
      el('i', { class: 'share-chip', style: { background: e.color } }), el('b', { class: 'no-t' }, e.name), el('small', {}, KIND[e.kind] || 'Changed'), el('small', { class: 'no-t' }, new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), el('span', { class: 'no-t share-log-t' }, e.t || '')));
    unpill('news');
    return ui().modal('What changed', box, [['Close', null, 'accent']]);
  };

  // --- following somebody's view ---
  const scroller = () => { let box = wr().sheet; while (box && box !== document.documentElement && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement; return box || document.documentElement; };
  const topOf = (box) => (box === document.documentElement ? 0 : box.getBoundingClientRect().top);
  const myView = () => {
    if (!A.here()) return null;
    if (kind === 'write') {
      const top = topOf(scroller()), l = kids();
      for (let i = 0; i < l.length; i++) { const r = l[i].n.getBoundingClientRect(); if (r.bottom > top + 1) return { i, f: Math.round(((top - r.top) / (r.height || 1)) * 1000) / 1000 }; }
      return null;
    }
    const E = ed(), r = $('#canvas').getBoundingClientRect(), pos = E.pos(), p = E.pageAtScreen(r.width / 2, r.height / 2), id = p ? p.id : Object.keys(pos)[0], c = E.toWorld(r.width / 2, r.height / 2);
    return id && pos[id] ? { p: id, x: Math.round(c[0] - pos[id].x), y: Math.round(c[1] - pos[id].y), w: Math.round(r.width / E.view.z) } : null;
  };
  const see = () => {
    if (!on || busy || following || seeT || people.length < 2) return;
    seeT = setTimeout(() => {
      seeT = 0; if (!on || following) return;
      const v = myView(), k = JSON.stringify(v); if (!v || k === lastSee) return;
      lastSee = k; if (me === 'host') { views.set('host', v); toAll({ k: 'see', id: 'host', v }); } else up({ k: 'see', v });
    }, 150);
  };
  const lead = () => {   // this page goes where the followed person is
    const v = views.get(following); if (!v || !A.here()) return;
    if (kind === 'write') {
      const l = kids(), k = l[Math.min(l.length - 1, Math.max(0, v.i | 0))]; if (!k || !Number.isFinite(v.f)) return;
      const box = scroller(), r = k.n.getBoundingClientRect(); box.scrollTop += r.top + v.f * r.height - topOf(box);
    } else {
      const E = ed(), pos = E.pos()[v.p], r = $('#canvas').getBoundingClientRect(); if (!pos || ![v.x, v.y, v.w].every(Number.isFinite) || v.w <= 0) return;
      const z = Math.min(16, Math.max(0.02, r.width / v.w)); E.setView({ z, ox: r.width / 2 - (pos.x + v.x) * z, oy: r.height / 2 - (pos.y + v.y) * z, fit: false });
    }
  };
  S.follow = (id) => {
    const p = people.find((x) => x.id === id);
    following = p && id !== me ? id : '';
    if (!following) { unpill('follow'); lastSee = ''; see(); return; }
    CC.shutModal();
    pill('follow', [el('span', {}, 'Following'), ' ', el('b', { class: 'no-t' }, p.name)], 'Stop', () => S.follow(''));
    lead();
  };

  // --- the small bar, the chat and the notices ---
  const pill = (id, text, label, fn) => {
    unpill(id);
    if (!pills) { pills = el('div', { id: 'sharePills' }); document.body.append(pills); }
    pills.append(el('div', { class: 'share-pill', 'data-pill': id, role: 'status' }, el('span', {}, ...text), el('button', { class: 'btn small', type: 'button', onclick: () => { unpill(id); fn(); } }, label), id === 'follow' ? null : el('button', { class: 'btn small', type: 'button', 'aria-label': 'Close', onclick: () => unpill(id) }, '✕')));
  };
  const unpill = (id) => { if (!pills) return; for (const p of [...pills.children]) if (!id || p.dataset.pill === id) p.remove(); if (!pills.children.length) { pills.remove(); pills = null; } };
  const bars = () => {
    if (!on) { if (bar) bar.remove(); if (chatBox) chatBox.remove(); bar = chatBox = null; return; }
    if (following && !people.some((p) => p.id === following)) S.follow('');
    if (!bar) { bar = el('div', { id: 'shareBar', role: 'toolbar', 'aria-label': 'Working together' }); document.body.append(bar); }
    const b = (id, label, fn, cls, more) => el('button', { class: 'btn small ' + (cls || ''), type: 'button', 'data-b': id, onmousedown: (e) => e.preventDefault(), onclick: fn }, el('span', {}, label), more || null);
    bar.replaceChildren(
      b('chat', 'Chat', () => S.chat(), chatBox ? 'on' : '', unread ? el('b', { class: 'share-count no-t' }, String(unread)) : null),
      ...(can === 'edit' ? [b('hold', holds.has(me) ? 'Let go' : 'Hold this part', holdHere, holds.has(me) ? 'on' : '')] : []),
      b('log', 'What changed', () => S.changes()));
  };
  const chatRows = () => {
    if (!chatBox) return;
    const box = chatBox.querySelector('.share-chat-list');
    box.replaceChildren(...(talk.length ? talk.map((m) => el('div', { class: 'share-say no-t' + (m.id === me ? ' me' : '') }, el('small', {}, el('i', { class: 'share-chip', style: { background: m.color } }), ' ' + m.name + ' · ' + new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), el('p', {}, m.t))) : [el('p', { class: 'hint' }, 'Say something to everyone in this document. The chat is not saved: it is gone when sharing ends.')]));
    box.scrollTop = box.scrollHeight;
  };
  S.chat = (v) => {
    if (!on) return;
    if (chatBox && v !== true) { chatBox.remove(); chatBox = null; bars(); return; }
    if (!chatBox) {
      const i = el('input', { class: 'wide-in', maxlength: '1000', placeholder: 'Write a message', 'aria-label': 'Write a message', autocomplete: 'off' });
      chatBox = el('div', { class: 'share-chat', role: 'dialog', 'aria-label': 'Chat', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Escape') S.chat(); } },
        el('div', { class: 'share-chat-head' }, el('b', {}, 'Chat'), el('button', { class: 'btn small', type: 'button', 'aria-label': 'Close', onclick: () => S.chat() }, '✕')),
        el('div', { class: 'share-chat-list', 'aria-live': 'polite' }),
        el('form', { onsubmit: (e) => { e.preventDefault(); const t = i.value.trim(); if (!t) return; if (me !== 'host' && !alive) return CC.toast('There is no connection right now.'); i.value = ''; if (me === 'host') heard(who()[0], t); else up({ k: 'say', t }); } }, i, el('button', { class: 'btn accent', type: 'submit' }, 'Send')));
      document.body.append(chatBox); i.focus();
    }
    unread = 0; chatRows(); bars();
  };
  const spoken = (m) => { talk.push(m); if (talk.length > 200) talk.shift(); if (!chatBox && m.id !== me) unread++; chatRows(); bars(); };
  const heard = (p, t) => { const m = { id: p.id, name: p.name, color: p.color, t: String(t).slice(0, 1000), at: Date.now() }; toAll({ k: 'say', m }); spoken(m); };

  // --- the owner's rules: may guests save a copy, and when does it end ---
  const left = () => (endAt ? Math.max(1, endAt - Date.now()) : 0);
  const tellRules = () => toAll({ k: 'rule', save: rules.save, left: left() });
  const rule = (m) => { rules.save = !!m.save; endAt = m.left > 0 ? Date.now() + m.left : 0; document.documentElement.classList.toggle('share-nosave', !rules.save); if (redraw) redraw(); };
  const endsIn = (mins) => { endMins = mins; endAt = mins ? Date.now() + mins * 60000 : 0; warned = false; };
  const LASTS = [[0, 'When I stop it'], [30, 'After 30 minutes'], [60, 'After 1 hour'], [120, 'After 2 hours'], [240, 'After 4 hours'], [480, 'After 8 hours']];
  const lasts = (v, fn) => { const s = el('select', { 'data-lasts': '', 'aria-label': 'Sharing ends', onchange: (e) => fn(+e.target.value) }, ...LASTS.map(([n, t]) => el('option', { value: String(n) }, t))); s.value = String(v); return el('label', { class: 'share-row' }, el('span', {}, 'Sharing ends'), s); };
  const endLine = () => (endAt ? el('p', { class: 'hint share-end' }, el('span', {}, 'Sharing ends at'), ' ', el('b', { class: 'no-t' }, new Date(endAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))) : null);
  const square = (links) => {
    const l = links.filter((u) => !/\/\/localhost/.test(u)); if (!l.length || !CC.R || !CC.R.kinds.qr) return null;
    const c = el('canvas', { width: '320', height: '320', class: 'share-qr', role: 'img', 'aria-label': 'Square code for the link' });
    const show = (u) => { CC.R.kinds.qr(c.getContext('2d'), { text: u, level: 'M', fg: '#17181d', bg: '#ffffff', w: 320, h: 320, quiet: 2, round: false }); c.dataset.link = u; };
    show(l[0]);
    return el('div', { class: 'share-square' }, c, el('div', {}, el('p', { class: 'hint' }, 'Or point the camera of a phone or tablet on the same Wi-Fi at this square.'), l.length > 1 ? el('div', { class: 'share-card-row' }, ...l.map((u, i) => el('button', { class: 'btn small', type: 'button', onclick: () => show(u) }, el('span', {}, 'Address'), ' ' + (i + 1)))) : null));
  };
  const tick = () => {
    S.sync(); if (!on) return;
    if (me === 'host') {
      sendLog();
      if (endAt) {
        const ms = endAt - Date.now();
        if (ms <= 0) { endAt = 0; S.stop('Sharing has ended: the time you picked is up.'); return; }
        if (ms <= 300000 && !warned && endMins) { warned = true; CC.toast('Sharing ends in less than 5 minutes.', 5000); toAll({ k: 'soon' }); }
      }
    }
    look(); see();
  };
  const extras = () => ({ save: rules.save, left: left(), talk, log, holds: [...holds.values()], views: [...views] });
  const fresh = () => {
    clearTimeout(seeT); seeT = 0; endAt = endMins = 0; warned = false; talk = []; unread = 0; following = ''; lastSee = ''; views = new Map();
    log = []; logN = seenN = 0; dirty = new Set(); cutOut = []; away = false; holds = new Map(); heldBy = '';
  };

  // ===== the owner's side =============================================================================================
  let hub = null, guests = new Map(), info = null, line = Promise.resolve(), oldSteps = null, cards = new Map(), redraw = null;
  const host = (cmd, args) => { const q = line.then(() => (hub || cmd === 'shareStop' ? CC.Host.call(cmd, args) : null)); line = q.catch((e) => { if (hub) console.warn('sharing', e.message); }); return q; };   // one after the other: pictures before what shows them
  const inside = () => [...guests.values()].filter((g) => g.can && g.live);
  const toAll = (msg, but) => {
    const to = inside().filter((g) => g !== but);
    if (!to.length) return;
    const { text, pics } = pack(msg);
    for (const g of to) picsFor(pics, g.had, (t) => host('shareSend', { text: t, to: [g.id] }).catch(() => {}));
    host('shareSend', { text, to: to.map((g) => g.id) }).catch(() => {});
  };
  const toOne = (g, msg) => { if (!g.live) return; const { text, pics } = pack(msg); picsFor(pics, g.had, (t) => host('shareSend', { text: t, to: [g.id] }).catch(() => {})); host('shareSend', { text, to: [g.id] }).catch(() => {}); };
  const who = () => [{ id: 'host', name: hostName(), color: COLORS[0], can: 'edit' }, ...inside().map((g) => ({ id: g.id, name: g.name, color: g.color, can: g.can }))];
  const hostName = () => ((ui().prefs && ui().prefs.author) || '').trim() || 'Owner';
  const sendAll = (g, more) => toOne(g, Object.assign({ k: 'all', kind, rev: hub.rev, state: hub.state, can: g.can, you: g.id, who: who(), n: g.n }, extras(), more));
  const tellWho = () => { people = who(); toAll({ k: 'who', list: people }); for (const id of [...marks.keys()]) if (!people.some((p) => p.id === id)) marks.delete(id); button(); drawSoon(); if (redraw) redraw(); };
  // two people each took away one of the last two pages: a design keeps at least one
  const whole = (by, r) => {
    if (kind !== 'design' || hub.state.list.some((s) => s[0] === 'p')) return;
    const p = CC.newPage(1080, 1080), k = 'p:' + p.id, o = Object.assign({}, p); delete o.items;
    const r2 = hub.take(hub.rev, { meta: hub.state.meta, list: [k + '\n' + JSON.stringify(o), ...hub.state.list] });
    if (r2) toAll({ k: 'ch', rev: r2.rev, p: r2.p, by: 'host' });
  };
  const hostTake = () => {
    if (!hub || want === hub.state) return;
    const r = takeIn('host', hub.rev, want), held = heldBy;
    if (held) heldToast(held);
    if (!r) { if (held) want = hub.state; return; }
    toAll({ k: 'ch', rev: r.rev, p: r.p, by: 'host' });
    whole(); want = hub.state;
  };
  // every entry a guest sends has to be what it says it is before it gets near the document
  const sound = (p) => !!p && Array.isArray(p.l) && p.l.every((h) => Array.isArray(h) && Array.isArray(h[2]) && h[2].every((s) => {
    if (typeof s !== 'string') return false;
    if (kind === 'write') return true;
    try {
      if (!/^[pia]:[^\n]{1,80}\n/.test(s)) return false;
      const [k, v] = part(s);
      if (k[0] === 'a') return !/^a:(__proto__|constructor|prototype)$/.test(k) && v !== null;
      if (k[0] === 'p') return v && typeof v.id === 'string' && Number.isFinite(v.w) && Number.isFinite(v.h);
      return v && typeof v.pg === 'string' && v.n && typeof v.n.id === 'string' && typeof v.n.kind === 'string' && (v.n.kind !== 'text' || typeof v.n.text === 'string');
    } catch (e) { return false; }
  })) && (p.m === undefined || (p.m && typeof p.m === 'object' && !Array.isArray(p.m)));
  const fromGuest = (g, text) => {
    let m; try { m = unpack(text); } catch (e) { return; }
    if (!g.can || !m || typeof m !== 'object') return;
    if (m.k === 'pic') { if (g.can === 'edit') { keepPic(m); if (typeof m.d === 'string' && byData.has(m.d)) g.had.add(byData.get(m.d)); } return; }
    if (m.k === 'cur') { marks.set(g.id, m.c || null); toAll({ k: 'cur', id: g.id, c: m.c || null }, g); drawSoon(); return; }
    if (m.k === 'all?') return sendAll(g);
    if (m.k === 'bye') return drop(g, true);
    if (m.k === 'say') {
      const now = Date.now(); g.said = (g.said || []).filter((x) => now - x < 3000);
      if (typeof m.t !== 'string' || !m.t.trim() || g.said.length >= 5) return;
      g.said.push(now); heard(g, m.t.trim()); return;
    }
    if (m.k === 'see') { if (!m.v || typeof m.v !== 'object') return; views.set(g.id, m.v); toAll({ k: 'see', id: g.id, v: m.v }, g); if (following === g.id) lead(); return; }
    if (m.k === 'hold') { S.sync(); const r = hold(g.id, m.h); if (r) toOne(g, { k: 'nohold', r }); return; }
    if (m.k !== 'ch') return;
    if (g.can === 'look') return sendAll(g);
    S.sync();   // first what was done on this page
    const base = hub.at(m.rev);
    if (!base || !sound(m.p)) return sendAll(g);
    let r; try {
      const next = M.apply(base, m.p);
      if (g.can === 'note' && !fair(base, next, g.name)) return sendAll(g, { no: true });
      r = takeIn(g.id, m.rev, next);
    } catch (e) { return sendAll(g); }
    if (heldBy) toOne(g, { k: 'held', name: heldBy });
    g.n = m.n;
    if (!r) return toOne(g, { k: 'ok', rev: hub.rev });
    toAll({ k: 'ch', rev: r.rev, p: r.p, by: g.id }, g); toOne(g, { k: 'ch', rev: r.rev, p: r.p, by: g.id, mine: true });
    whole(); want = hub.state; settle(); drawSoon();
  };
  const drop = (g, kick) => {
    guests.delete(g.id); marks.delete(g.id); views.delete(g.id); shut(g.id); letGo(g.id);
    if (kick) host('shareKick', { id: g.id, text: '{"k":"out"}' }).catch(() => {});
    if (g.can) { CC.toast(el('span', {}, el('b', { class: 'no-t' }, g.name), ' ', el('span', {}, 'left the document.')).textContent); tellWho(); } else if (redraw) redraw();
  };
  const allow = (g, how) => {
    shut(g.id);
    if (!hub || !guests.has(g.id)) return;
    if (how === 'note' && kind !== 'write') how = 'look';
    const first = !g.can; g.can = how; if (how !== 'edit') letGo(g.id);
    if (first) { S.sync(); host('shareAdmit', { id: g.id }).catch(() => {}); if (g.live) sendAll(g); } else toOne(g, { k: 'can', can: how });
    tellWho();
  };
  const shut = (id) => { const c = cards.get(id); if (c) { c.remove(); cards.delete(id); } };
  const knock = (g) => {
    const b = (t, fn, cls) => el('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: fn }, t);
    const c = el('div', { class: 'share-card', role: 'alertdialog', 'aria-label': 'Someone wants to join' },
      el('p', {}, el('b', { class: 'no-t' }, g.name), ' ', el('span', {}, 'wants to join your document.')),
      el('div', { class: 'share-card-row' }, b('Can edit', () => allow(g, 'edit'), 'accent'), kind === 'write' ? b('Can comment', () => allow(g, 'note')) : null, b('Only look', () => allow(g, 'look')), b('No', () => drop(g, true))));
    cards.set(g.id, c);
    let box = $('#shareCards'); if (!box) { box = el('div', { id: 'shareCards' }); document.body.append(box); }
    box.append(c);
  };
  window.EpicShareEvent = (what, id, text) => {
    if (!hub) return;
    const g = guests.get(id);
    if (what === 'join') {
      const base = String(text || '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40) || 'Guest';
      let name = base, i = 2; while ([hostName(), ...[...guests.values()].map((x) => x.name)].includes(name)) name = base + ' ' + i++;
      const used = new Set([...guests.values()].map((x) => x.color));
      const n = { id, name, color: COLORS.slice(1).find((c) => !used.has(c)) || COLORS[1], can: null, live: false, had: new Set(), n: 0 };
      guests.set(id, n); knock(n); if (redraw) redraw();
    } else if (what === 'stopped') { over('Sharing stopped.'); }
    else if (!g) { /* not here any more */ }
    else if (what === 'live') { g.live = true; g.had = new Set(); if (g.can) { S.sync(); sendAll(g); tellWho(); } }
    else if (what === 'gone') { g.live = false; marks.delete(id); if (g.can) tellWho(); }
    else if (what === 'left') drop(g);
    else if (what === 'msg') fromGuest(g, text);
  };

  S.start = async (mins) => {
    if (hub) return;
    kind = ui().mode === 'write' ? 'write' : 'design'; A = kind === 'write' ? Write : Design;
    me = 'host'; can = 'edit'; tab = CC.Tabs && CC.Tabs.live ? CC.Tabs.live[kind] || null : null; docId = A.id();
    info = await CC.Host.call('shareStart', {});
    if (kind === 'design') { if (ed().editing) ed().stopEdit(); else ed().commit(); oldSteps = { h: ed().hist, u: ed().hist.undoStack.slice(), t: (ed().hist.times || []).slice(), last: ed().hist.last }; }
    page = want = A.read(); hub = new M.Hub(kind, page); line = Promise.resolve();
    guests = new Map(); start(); people = who(); endsIn(+mins || 0); bars();
  };
  const over = (msg) => {
    if (!hub) return;
    hub = null; info = null;
    for (const id of [...cards.keys()]) shut(id);
    guests = new Map();
    // everything done while sharing is one step back from here
    if (kind === 'design' && oldSteps && ed().hist === oldSteps.h) { const h = oldSteps.h; h.undoStack = oldSteps.u; h.times = oldSteps.t; h.redoStack = []; h.last = oldSteps.last; h.commit(); }
    oldSteps = null; finish();
    if (msg) CC.toast(msg);
  };
  S.stop = async (msg) => { if (!hub) return; S.sync(); await line; const p = CC.Host.call('shareStop', {}).catch(() => {}); sendLog(); over(typeof msg === 'string' ? msg : 'Sharing stopped.'); await p; };
  S.links = () => (info ? (info.places.length ? info.places : ['localhost']).map((p) => `http://${typeof p === 'string' ? p : p.address}:${info.port}/#join-${info.key}`) : []);

  // the shared tab is being closed
  S.mayClose = async (t) => {
    if (!hub || t !== tab) return true;
    const ok = await ui().modal('Stop sharing?', el('p', {}, 'Other people are connected to this document. Closing it stops the sharing.'), [['Cancel', null], ['Stop sharing', 'yes', 'accent']]);
    if (ok !== 'yes') return false;
    await S.catchUp(); await S.stop();
    return true;
  };
  // changes that came in while the document was on a hidden tab are put into it (before closing, before quitting)
  S.catchUp = async () => { if (!on || me !== 'host') return; if (!A.here() && tab && CC.Tabs.list.includes(tab)) await CC.Tabs.show(tab); dragging = composing = false; S.sync(); };
  // another document is about to take this one's place in the editor
  S.leaving = (k, o) => { if (!on) return; if (me === 'host') { if (A.here()) S.sync(); } else if (!(o && o.same)) leave('You left the shared document.'); };

  // ---------- the button and its dialog ----------
  const button = () => {
    const b = $('#shareBtn'); if (!b) return;
    const n = me === 'host' ? inside().length : people.length - 1;
    b.classList.toggle('on', on); b.textContent = on && n > 0 ? `Share · ${n}` : 'Share';
    bars();
  };
  const peopleRows = () => {
    const box = el('div', { class: 'share-people' });
    const row = (p, ...more) => el('div', { class: 'share-row' }, el('i', { class: 'share-chip', style: { background: p.color } }), el('b', { class: 'no-t' }, p.name), ...more);
    const trail = (p) => el('button', { class: 'btn', onclick: () => S.follow(following === p.id ? '' : p.id) }, following === p.id ? 'Stop following' : 'Follow');
    if (me !== 'host') { for (const p of people) box.append(row(p, el('small', {}, p.id === me ? 'You' : p.id === 'host' ? 'Owner' : p.can === 'edit' ? 'Can edit' : p.can === 'note' ? 'Can comment' : 'Only look'), p.id === me ? null : trail(p))); return box; }
    if (!guests.size) box.append(el('p', { class: 'hint' }, 'Nobody has joined yet. Send the link to someone on the same Wi-Fi.'));
    for (const g of guests.values()) {
      if (!g.can) { box.append(row(g, el('small', {}, 'Waiting'), el('button', { class: 'btn', onclick: () => allow(g, 'edit') }, 'Can edit'), kind === 'write' ? el('button', { class: 'btn', onclick: () => allow(g, 'note') }, 'Can comment') : null, el('button', { class: 'btn', onclick: () => allow(g, 'look') }, 'Only look'), el('button', { class: 'btn', onclick: () => drop(g, true) }, 'No'))); continue; }
      const s = el('select', { 'aria-label': 'What this person may do', onchange: (e) => allow(g, e.target.value) }, el('option', { value: 'edit' }, 'Can edit'), kind === 'write' ? el('option', { value: 'note' }, 'Can comment') : null, el('option', { value: 'look' }, 'Only look'));
      s.value = g.can;
      box.append(row(g, g.live ? trail(g) : el('small', {}, 'Away'), holds.has(g.id) ? el('button', { class: 'btn', onclick: () => letGo(g.id) }, 'End their hold') : null, s, el('button', { class: 'btn', onclick: () => drop(g, true) }, 'Remove')));
    }
    return box;
  };
  S.dialog = async () => {
    const list = el('div', {}), fill = () => { if (list.isConnected || !list.firstChild) list.replaceChildren(peopleRows()); };
    if (me !== 'host') {
      const say = el('div', {}), both = () => { fill(); say.replaceChildren(...[el('p', { class: 'hint' }, rules.save ? 'You may save a copy of this document.' : 'The owner has not allowed saving a copy.'), endLine()].filter(Boolean)); };
      redraw = both; both();
      const r = await ui().modal('In this document', el('div', {}, list, say), [['Close', null], ['Leave', 'leave']]); redraw = null;
      if (r === 'leave') { up({ k: 'bye' }); leave('You left the shared document.'); }
      return;
    }
    if (!hub) {
      if (CC.Host.kind !== 'mac') return CC.toast('Sharing is started from the Mac app. Other people need only a web browser.', 5000);
      if (ui().mode === 'sheet') return CC.toast('Spreadsheets cannot be shared yet. Open a design or a document first.', 5000);
      let mins = 0;
      const go = await ui().modal('Work on this together', el('div', {},
        el('p', {}, 'People on the same Wi-Fi open a link in their web browser, on a Mac or a PC. They install nothing. You let each person in and choose who may edit.'),
        el('p', { class: 'hint' }, 'This Mac has to stay on with this document open. What is shared is not encrypted, so use it only on a Wi-Fi you trust.'), lasts(0, (n) => { mins = n; })),
      [['Cancel', null], ['Start sharing', 'go', 'accent']]);
      if (go !== 'go') return;
      ui().busy('Starting…');
      try { await S.start(mins); } catch (e) { on = false; return CC.toast(e.message, 6000); } finally { ui().busy(''); }
    }
    const links = S.links();
    const linkRow = (u) => { const i = el('input', { class: 'wide-in no-t', readonly: '', value: u, onfocus: (e) => e.target.select() }); return el('div', { class: 'share-link' }, i, el('button', { class: 'btn accent', onclick: async () => { i.select(); try { await navigator.clipboard.writeText(u); } catch (e) { document.execCommand('copy'); } CC.toast('Link copied.'); } }, 'Copy')); };
    const end = el('div', {}), ends = () => end.replaceChildren(...[endLine()].filter(Boolean)); ends();
    const save = el('input', { type: 'checkbox', 'data-save': '', onchange: (e) => { rules.save = e.target.checked; tellRules(); } }); save.checked = rules.save;
    redraw = fill; fill();
    const r = await ui().modal('Sharing is on', el('div', {}, el('p', {}, 'Send this link to someone on the same Wi-Fi:'), linkRow(links[0]),
      links.length > 1 ? el('details', {}, el('summary', {}, 'It does not open for them?'), el('p', { class: 'hint' }, 'This Mac is on more than one network. Try one of these:'), ...links.slice(1).map(linkRow)) : null, square(links), list,
      lasts(endMins, (n) => { endsIn(n); tellRules(); ends(); }), end, el('label', { class: 'share-row' }, save, el('span', {}, 'People who join may save a copy'))),
    [['Stop sharing', 'stop'], ['Done', null, 'accent']]);
    redraw = null;
    if (r === 'stop') await S.stop();
  };

  // ===== a guest's side ===============================================================================================
  const key = (/^#join-([\w-]{8,})$/.exec(location.hash) || [])[1] || '';
  S.guest = !!key && !CC.Host.kind;
  let client = null, token = '', abort = null, sendQ = Promise.resolve(), had = new Set(), sentN = 0, tries = 0, gate = null, alive = false, retryT = 0, watchT = 0, era = 0;
  if (S.guest) {
    // nothing of the owner's document stays in this browser: only "terms accepted" and the settings are written down
    const real = Object.assign({}, CC.store), mem = new Map(), KEEP = new Set(['terms', 'prefs', 'lang']);
    CC.store.get = (k) => (KEEP.has(k) ? real.get(k) : Promise.resolve(mem.get(k)));
    CC.store.set = (k, v) => { if (KEEP.has(k)) return real.set(k, v); mem.set(k, v); return Promise.resolve(); };
    CC.store.del = (k) => { if (KEEP.has(k)) return real.del(k); mem.delete(k); return Promise.resolve(); };
    if (real.raw) CC.store.raw = { get: async (k) => mem.get(k), set: async (k, v) => { mem.set(k, v); }, del: async (k) => { mem.delete(k); }, keys: async () => [...mem.keys()] };
    document.documentElement.classList.add('guest', 'share-nosave');
    const no = () => CC.toast('The owner has not allowed saving a copy.');
    const keep = CC.download; CC.download = (...a) => (rules.save ? keep(...a) : no());
    S.noPrint = () => { for (const o of [CC.UI, CC.W]) if (o && o.print) { const f = o.print; o.print = (...a) => (rules.save ? f(...a) : no()); } };
  }
  const post = (path, text, head) => fetch(path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'text/plain' }, head), body: text, cache: 'no-store' });
  const sendUp = (text) => { const n = era; sendQ = sendQ.then(async () => { if (n !== era) return; let r; try { r = await post('/up', text, { 'X-Epic-Guest': token }); } catch (e) { r = null; } if (n === era && (!r || !r.ok)) cut(); }); };
  const up = (msg) => { if (!alive) return; const { text, pics } = pack(msg); picsFor(pics, had, sendUp); sendUp(text); };
  const guestPush = () => { if (!client || !alive || can === 'look') return; const o = client.out(want); if (o) up({ k: 'ch', rev: o.rev, p: o.p, n: ++sentN }); };
  const cut = () => { if (abort) abort.abort(); };
  const wall = (title, text, ...more) => {
    if (gate) gate.remove();
    gate = el('div', { class: 'share-gate' }, el('div', { class: 'share-gate-box', role: 'dialog', 'aria-label': title }, el('h1', {}, title), text ? el('p', {}, text) : null, ...more));
    document.body.append(gate);
  };
  const leave = (msg) => {
    alive = false; clearTimeout(retryT); era++; cut(); client = null; token = ''; sessionStorage.removeItem('epic-share'); sessionStorage.removeItem('epic-share-seen');
    if (kind) A.lock(false);
    if (on) finish();
    if (msg) CC.toast(msg);
  };
  const outside = (title, text, again) => { leave(); wall(title, text, again ? el('button', { class: 'btn accent', onclick: () => S.begin(true) }, 'Ask again') : null); };
  const took = async (m) => {
    if (m.k === 'ping') return;
    if (m.k === 'pic') return keepPic(m);
    if (m.k === 'over') return outside('Sharing has ended', 'The owner stopped sharing this document.');
    if (m.k === 'out') return outside('You are no longer in this document', 'The owner closed it for you.', true);
    if (m.k === 'all') {
      const first = !client;
      me = m.you; people = m.who || []; can = m.can;
      if (!client) {
        kind = m.kind === 'design' ? 'design' : 'write'; A = kind === 'design' ? Design : Write; tab = null;
        busy = true;
        try { await A.load(m.state); } finally { busy = false; }
        page = want = m.state; client = new M.Client(kind, m.rev, m.state); start();
        if (gate) { gate.remove(); gate = null; }
        CC.Start.close();
      } else {
        // back after a break: what was done here meanwhile goes on top of what the others did
        gather();
        const news = client.sent ? M.patch(client.server, client.sent).l.flatMap((h) => h[2]) : [];
        const base = client.sent && ((m.n && m.n >= sentN) || (news.length && news.every((s) => m.state.list.includes(s)))) ? client.sent : client.server;
        const both = can === 'look' || m.no ? m.state : M.merge(kind, base, m.state, want);
        want = can === 'note' && !fair(m.state, both, myName()) ? m.state : both;
        client = new M.Client(kind, m.rev, m.state);
        settle();
        if (gate) { gate.remove(); gate = null; }
      }
      if (ui().prefs && myName()) ui().prefs.author = myName();   // two people called Ana: the second one signs as "Ana 2"
      if (!first) unread += Math.max(0, (m.talk || []).length - talk.length);
      talk = m.talk || []; log = m.log || []; holds = new Map((m.holds || []).map((h) => [h.id, h])); views = new Map(m.views || []); rule(m); chatRows();
      if (first) { const s = sessionStorage.getItem('epic-share-seen'); away = s !== null; seenN = s === null ? newest() : +s || 0; }
      lockUp(); lastSee = '';
      lastWhere = ''; guestPush(); tellWhere(); button(); drawSoon(); if (redraw) redraw();
      return;
    }
    if (!client) return;
    if (m.k === 'ch') {
      gather();
      const n = client.in(m.rev, m.p, !!m.mine, want);
      if (!n) { if (m.rev > client.rev) up({ k: 'all?' }); return; }
      want = n; settle(); guestPush(); drawSoon();
    } else if (m.k === 'ok') { gather(); want = client.step(client.rev, client.server, true, want); settle(); guestPush(); }
    else if (m.k === 'cur') { marks.set(m.id, m.c || null); drawSoon(); }
    else if (m.k === 'who') { people = m.list || []; button(); drawSoon(); if (redraw) redraw(); }
    else if (m.k === 'can') { S.sync(); can = m.can; if (can !== 'edit') up({ k: 'all?' }); lockUp(); bars(); CC.toast(can === 'edit' ? 'You can edit this document now.' : can === 'note' ? 'You can comment and suggest changes in this document now.' : 'You can only look at this document now.'); }
    else if (m.k === 'say') spoken(m.m);
    else if (m.k === 'see') { views.set(m.id, m.v); if (following === m.id) lead(); }
    else if (m.k === 'holds') { holds = new Map(m.list.map((h) => [h.id, h])); bars(); drawSoon(); }
    else if (m.k === 'held') heldToast(m.name);
    else if (m.k === 'nohold') holdAnswer(m.r);
    else if (m.k === 'rule') rule(m);
    else if (m.k === 'soon') CC.toast('Sharing ends in less than 5 minutes.', 5000);
    else if (m.k === 'log') { const off = new Set([...m.off, ...m.l.map((e) => e.e)]); log = log.filter((e) => !off.has(e.e)).concat(m.l); }
  };
  const live = async () => {
    const n = ++era; abort = new AbortController(); had = new Set(); sendQ = Promise.resolve();
    let seen = Date.now(), over = 0;
    clearInterval(watchT); watchT = setInterval(() => { if (Date.now() - seen > 25000) cut(); }, 5000);
    try {
      const r = await fetch('/live', { headers: { 'X-Epic-Guest': token }, cache: 'no-store', signal: abort.signal });
      if (r.status === 403) over = 403; else if (!r.ok) throw new Error('live ' + r.status);
      else {
        alive = true; tries = 0;
        const rd = r.body.getReader(), dec = new TextDecoder(); let parts = [];
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          seen = Date.now();
          const lines = dec.decode(value, { stream: true }).split('\n');
          parts.push(lines[0]);
          for (let i = 1; i < lines.length; i++) { const t = parts.join('').trim(); parts = [lines[i]]; if (t && n === era) { let m = null; try { m = unpack(t); } catch (e) { console.warn('sharing', e); } if (m) await took(m); } }
        }
      }
    } catch (e) { /* the line broke: again below */ }
    if (n !== era) return;
    clearInterval(watchT); alive = false;
    if (over) return outside('You are not connected', 'The owner did not let you in, or you were away too long.', true);
    if (!token) return;
    if (++tries > 40) return outside('You are not connected', 'The owner’s Mac cannot be reached. It may be asleep or on another network.', true);
    if (client && tries === 2) CC.toast('The connection is gone. Trying again… What you change is kept here and sent when it is back.', 6000);
    retryT = setTimeout(live, Math.min(8000, 500 * 2 ** Math.min(tries, 5)));
  };
  S.begin = async (fresh) => {
    if (!fresh) { try { const t = JSON.parse(sessionStorage.getItem('epic-share') || 'null'); if (t && t.key === key) { token = t.token; wall('Connecting…', ''); return live(); } } catch (e) { /* starts anew */ } }
    let last = ''; try { last = localStorage.getItem('epic-share-name') || ''; } catch (e) { /* not kept */ }
    const name = el('input', { class: 'wide-in', maxlength: '40', value: last, placeholder: 'Your name', 'aria-label': 'Your name', autocomplete: 'off' });
    const go = el('button', { class: 'btn accent', type: 'submit' }, 'Ask to join'), err = el('p', { class: 'share-err', role: 'alert' });
    wall('Join the document', 'Someone shared a document with you. Your name is shown to everyone in it.', el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const n = name.value.trim(); if (!n) return name.focus();
      go.disabled = true; err.textContent = '';
      try { localStorage.setItem('epic-share-name', n); } catch (x) { /* not kept */ }
      let r = null; try { r = await post('/join', JSON.stringify({ key, name: n })); } catch (x) { /* below */ }
      if (!r || !r.ok) { go.disabled = false; err.textContent = r && r.status === 503 ? 'The document is full. Try again later.' : r && r.status === 429 ? 'Too many tries. Wait a minute.' : r && r.status === 403 ? 'This link no longer works. Ask for a new one.' : 'The owner’s Mac cannot be reached.'; return; }
      token = (await r.json()).token;
      try { sessionStorage.setItem('epic-share', JSON.stringify({ key, token })); } catch (x) { /* only until the page is loaded again */ }
      if (ui().prefs) ui().prefs.author = n;
      wall('Waiting for the owner', 'They see your name and let you in.'); tries = 0; live();
    } }, name, go, err));
    if (!$('.terms-back')) name.focus();
  };

  Object.defineProperty(S, 'on', { get: () => on });
  Object.defineProperty(S, 'can', { get: () => can });
  Object.defineProperty(S, 'people', { get: () => people });
  S.init = () => { if (S.noPrint) S.noPrint(); const b = $('#shareBtn'); if (b) b.onclick = () => S.dialog(); };
  return S;
})();
