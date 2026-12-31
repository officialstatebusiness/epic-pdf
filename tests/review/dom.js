'use strict';
// A very small page tree for the tests beside it: elements, text, a few selectors, tables. It lays nothing out and it
// has no editing commands, so what depends on those (where the cursor lands, Undo, sizes on screen) is NOT tested here.
class Node {
  constructor() { this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get firstChild() { return this.childNodes[0] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === document.documentElement; }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  insertBefore(n, ref) { if (typeof n === 'string') n = new Text(n); n.remove(); this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n); n.parentNode = this; return n; }
  appendChild(n) { return this.insertBefore(n, null); }
  append(...l) { l.forEach((n) => this.appendChild(n)); }
  replaceChildren(...l) { [...this.childNodes].forEach((n) => n.remove()); this.append(...l); }
  before(...l) { l.forEach((n) => this.parentNode.insertBefore(n, this)); }
  after(...l) { const r = this.nextSibling; l.forEach((n) => this.parentNode.insertBefore(n, r)); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
}
class Text extends Node { constructor(d) { super(); this.nodeType = 3; this.data = String(d); } get textContent() { return this.data; } cloneNode() { return new Text(this.data); } }
const camel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
class Element extends Node {
  constructor(tag) {
    super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.on = {};
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.dataset = new Proxy({}, { get: (t, k) => this.attrs['data-' + String(k)], set: (t, k, v) => { this.attrs['data-' + k] = String(v); return true; }, deleteProperty: (t, k) => delete this.attrs['data-' + k] });
    for (const k of ['offsetTop', 'offsetHeight', 'offsetWidth', 'clientWidth', 'clientHeight', 'scrollHeight', 'scrollTop', 'scrollLeft']) this[k] = 0;
    const has = (c) => (this.attrs.class || '').split(/\s+/).includes(c);
    this.classList = { contains: has, add: (...c) => c.forEach((x) => { if (!has(x)) this.attrs.class = ((this.attrs.class || '') + ' ' + x).trim(); }), remove: (...c) => { this.attrs.class = (this.attrs.class || '').split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); }, toggle: (c, v) => { if (v === undefined ? !has(c) : v) this.classList.add(c); else this.classList.remove(c); } };
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'style') for (const d of String(v).split(';')) { const i = d.indexOf(':'); if (i > 0) this.style[camel(d.slice(0, i).trim())] = d.slice(i + 1).trim(); } if (k === 'value') this.value = v; }
  hasAttribute(k) { return k in this.attrs; } removeAttribute(k) { delete this.attrs[k]; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
  get colSpan() { return +this.attrs.colspan || 1; } set colSpan(v) { this.attrs.colspan = String(v); }
  get rowSpan() { return +this.attrs.rowspan || 1; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get nextElementSibling() { const c = this.parentNode ? this.parentNode.children : []; return c[c.indexOf(this) + 1] || null; }
  get rows() { return this.querySelectorAll('tr').filter((r) => r.closest('table') === this); }
  get cells() { return this.children.filter((c) => /^T[DH]$/.test(c.tagName)); }
  get cellIndex() { return this.parentNode.cells.indexOf(this); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(...(v ? [new Text(v)] : [])); }
  get innerText() { return this.textContent; }
  get innerHTML() { return this.childNodes.map(html).join(''); }
  set innerHTML(v) { this.replaceChildren(...parse(v)); }
  insertAdjacentHTML(where, v) { if (where === 'beforeend') this.append(...parse(v)); else parse(v).reverse().forEach((n) => this.insertBefore(n, this.firstChild)); }
  cloneNode(deep) { const e = new Element(this.tagName); for (const [k, v] of Object.entries(this.attrs)) e.setAttribute(k, v); if (deep) e.append(...this.childNodes.map((n) => n.cloneNode(true))); return e; }
  matches(sel) {
    if (/:last-child$/.test(sel)) return this.matches(sel.replace(/:last-child$/, '')) && !!this.parentNode && this.parentNode.children.slice(-1)[0] === this;
    return sel.split(',').some((s) => {
      const m = s.trim().split(/\s+/).pop().match(/^([a-z0-9]+)?(#[\w-]+)?((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i); if (!m) throw new Error('selector ' + s);
      return (!m[1] || m[1].toUpperCase() === this.tagName) && (!m[2] || this.id === m[2].slice(1)) && (m[3] || '').split('.').filter(Boolean).every((c) => this.classList.contains(c))
        && ((m[4] || '').match(/\[[^\]]+\]/g) || []).every((a) => { const q = a.slice(1, -1).match(/^([\w-]+)(?:(\^?=)"?([^"]*)"?)?$/), v = this.getAttribute(q[1]); return v !== null && (!q[2] || (q[2] === '=' ? v === q[3] : v.startsWith(q[3]))); });
    });
  }
  closest(sel) { let n = this; while (n && n.nodeType === 1) { if (n.matches(sel)) return n; n = n.parentNode; } return null; }
  querySelectorAll(sel) { const out = []; const go = (n) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); go(c); } }; go(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(k, f) { (this.on[k] = this.on[k] || []).push(f); } removeEventListener(k, f) { this.on[k] = (this.on[k] || []).filter((x) => x !== f); }
  click() { for (const f of this.on.click || []) f({ target: this, preventDefault() {}, stopPropagation() {} }); }
  focus() { document.activeElement = this; } blur() {} scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
}
const html = (n) => { if (n.nodeType === 3) return n.data.replace(/&/g, '&amp;').replace(/</g, '&lt;'); const t = n.tagName.toLowerCase(), a = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v}"`).join(''); return /^(br|hr|img|col)$/.test(t) ? `<${t}${a}>` : `<${t}${a}>${n.innerHTML}</${t}>`; };
const plain = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const parse = (s) => {
  const top = new Element('x'); let at = top;
  for (const m of String(s).matchAll(/<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/gi)) {
    if (m[1]) at = at.parentNode; else if (m[4]) at.appendChild(new Text(plain(m[4])));
    else { const e = new Element(m[2]); for (const a of m[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.setAttribute(a[1], plain(a[2] || '')); at.appendChild(e); if (!/^(br|hr|img|col)$/i.test(m[2])) at = e; }
  }
  const out = top.childNodes; out.forEach((n) => { n.parentNode = null; }); return [...out];
};
const document = {
  documentElement: new Element('html'), activeElement: null, title: '', on: {},
  createElement: (t) => new Element(t), createTextNode: (t) => new Text(t), querySelector: (s) => document.documentElement.querySelector(s), querySelectorAll: (s) => document.documentElement.querySelectorAll(s),
  getElementById: (i) => document.querySelector('#' + i), addEventListener() {}, removeEventListener() {}, execCommand: () => false, queryCommandState: () => false,
  createTreeWalker: (root) => { const l = []; const go = (n) => n.childNodes.forEach((c) => { if (c.nodeType === 3) l.push(c); else go(c); }); go(root); let i = 0; return { nextNode: () => l[i++] || null }; },
};
class DOMParser { parseFromString(s) { const b = new Element('body'); b.append(...parse(s)); return { body: b, querySelectorAll: (q) => (q === '*' ? [] : b.querySelectorAll(q)) }; } }
module.exports = { Node, Text, Element, document, DOMParser, parse };
