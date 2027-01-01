'use strict';
// Script mode: run a plain JavaScript file against the editor's own functions, with nobody clicking.
//
//   Mac, no window:   "EPIC PDF.app/Contents/MacOS/EpicPDF" --script make.js [--out folder] [key=value ...]
//   Mac, in the app:  File > Run Script…
//   Windows:          EpicPDF.exe --script make.js [--out folder] [key=value ...]
//   Linux:            epicpdf --script make.js [--out folder] [key=value ...]
//   Any, in the app:  the command list (Ctrl/⌘ K) > Run a script…
//
// A script is the body of an async function. It gets three names:
//   epic  the helpers below      CC  the whole editor      args  the key=value pairs from the command line
// Files a script writes go to one output folder (next to the script, in "out", unless --out says otherwise).

CC.Script = (() => {
  const S = {};
  const bridge = () => window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.epicScript;
  // Mac: its own message channel. Windows and Linux: one more desktop command.
  const asCommand = () => CC.Host.kind === 'win' || CC.Host.kind === 'linux';
  const desk = () => !!bridge() || asCommand();
  const call = async (cmd, a = {}) => {
    const b = bridge();
    if (b) {
      const r = await b.postMessage(Object.assign({ cmd }, a));
      if (r && r.error) throw new Error(r.error);
      return r ? r.data : null;
    }
    if (asCommand()) return CC.Host.call('script', Object.assign({ op: cmd }, a));
    throw new Error('Needs the desktop app');
  };
  const toBytes = async (d) => (typeof d === 'string' ? CC.utf8(d) : d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d);
  const mimeOf = (name) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' })[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

  S.make = (args, written, logs) => {
    const epic = { args: args || {}, CC };

    epic.log = (...parts) => {
      const line = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
      logs.push(line);
      if (desk()) call('log', { text: line }).catch(() => 0); else console.log('[script]', line);
    };

    // ---------- files ----------
    // Write text, bytes or a Blob into the output folder. `name` may contain sub-folders.
    epic.write = async (name, data) => {
      const bytes = await toBytes(data);
      if (desk()) { const p = await call('write', { name, b64: CC.bytesToB64(bytes) }); written.push(p); return p; }
      CC.download(name.split('/').pop(), new Blob([bytes], { type: mimeOf(name) }));
      written.push(name);
      return name;
    };
    epic.readBytes = async (path) => CC.b64ToBytes(await call('read', { path }));
    epic.read = async (path) => new TextDecoder().decode(await epic.readBytes(path));

    // ---------- documents ----------
    epic.newDoc = (w = 1080, h = 1080, title = 'Script design') => { const d = CC.newDoc(w, h); d.title = title; return d; };
    epic.addPage = (doc, w, h, bg) => {
      const first = doc.pages[0], p = CC.newPage(w || first.w, h || first.h);
      if (bg !== undefined) p.bg = bg;
      doc.pages.push(p);
      return p;
    };
    epic.open = async (path) => {
      const d = JSON.parse(await epic.read(path));
      if (!d || !Array.isArray(d.pages)) throw new Error('Not an EPIC design: ' + path);
      d.assets = d.assets || {}; d.fonts = d.fonts || {};
      return d;
    };
    // ---------- written documents (DOCX) ----------
    // Open a DOCX in Write mode. Returns how many tables it has.
    epic.openDocx = async (path) => {
      const f = new File([await epic.readBytes(path)], path.split('/').pop());
      f.path = path;
      CC.W.load(await CC.W.readDocx(f));
      return CC.W.x.body.querySelectorAll('table').length;
    };
    const cellAt = (table, row, col) => {
      const t = CC.W.x.body.querySelectorAll('table')[table], r = t && t.rows[row], c = r && r.cells[col];
      if (!c) throw new Error(`No cell at table ${table}, row ${row}, column ${col} (all counted from 0).`);
      return c;
    };
    // The words in a cell, and putting words into one (each line of `text` is a paragraph; the cell's own first
    // paragraph is reused, so its font and spacing stay).
    epic.cellText = (table, row, col) => cellAt(table, row, col).innerText.trim();
    epic.fillCell = (table, row, col, text) => {
      const c = cellAt(table, row, col), lines = String(text).split('\n');
      let first = [...c.querySelectorAll('p,li')].find((p) => p.closest('td,th') === c);
      if (!first) { first = document.createElement('p'); c.textContent = ''; c.appendChild(first); }
      for (const p of [...c.querySelectorAll('p,li')]) if (p !== first && p.closest('td,th') === c) p.remove();
      // the new words go where the first old words were, so they keep what was round them (size, colour, bold)
      const put = (p, line) => {
        const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
        if (!t) { p.textContent = line; return; }
        for (let n = t; n !== p; n = n.parentNode) for (const c of [...n.parentNode.childNodes]) if (c !== n) c.remove();
        t.data = line;
      };
      put(first, lines[0]);
      let at = first;
      for (const l of lines.slice(1)) { const p = first.cloneNode(true); put(p, l); at.after(p); at = p; }
      CC.W.x.changed();
    };
    // Replace words anywhere in the document's paragraphs; returns how many paragraphs changed.
    epic.replaceText = (find, put) => {
      let n = 0;
      for (const p of CC.W.x.body.querySelectorAll('p,li,h1,h2,h3,h4')) for (const t of [...p.childNodes].filter((c) => c.nodeType === 3 && c.data.includes(find))) { t.data = t.data.split(find).join(put); n++; }
      if (n) CC.W.x.changed();
      return n;
    };
    // Save the open document as a DOCX. One that came from a DOCX keeps that file's layout when it can:
    // returns { path, kept, changed, added, removed, why }.
    epic.saveDocx = async (name) => {
      const o = await CC.W.docxOut();
      return { path: await epic.write(/\.doc[xm]$/i.test(name) ? name : name + '.docx', o.data), kept: o.kept, changed: o.changed || 0, added: o.added || 0, removed: o.removed || 0, why: o.why || '' };
    };

    // The design open in the app window (File > Run Script…). null when there is no window.
    epic.current = () => (CC.E && CC.E.doc) || null;
    // After changing the open design: redraw and make it one undo step.
    epic.refresh = () => { if (CC.E && CC.E.doc) { CC.E.touch && CC.E.touch(); CC.E.commit && CC.E.commit(); } };

    // ---------- things on a page ----------
    const add = (kind) => (page, props) => { const n = CC.make[kind](props || {}); page.items.push(n); return n; };
    epic.text = add('text');
    epic.shape = add('shape');
    epic.line = add('line');
    epic.path = add('path');
    epic.chart = add('chart');
    // A picture from a file path or a data: address. Size defaults to the picture's own.
    epic.image = async (doc, page, source, props = {}) => {
      let src = source, name = 'Picture';
      if (!/^data:/.test(source)) {
        name = source.split('/').pop();
        src = `data:${mimeOf(name)};base64,${CC.bytesToB64(await epic.readBytes(source))}`;
      }
      const id = await CC.I.addAsset(src, name, null, doc), a = doc.assets[id];
      const n = CC.make.image(Object.assign({ asset: id, w: a.w, h: a.h }, props));
      page.items.push(n);
      return n;
    };

    // ---------- exports ----------
    const pageOf = (doc, i) => { const p = doc.pages[i || 0]; if (!p) throw new Error(`No page ${i} in "${doc.title}"`); return p; };
    epic.png = async (doc, pageIndex, name, o = {}) => epic.write(name, await CC.X.pageImage(doc, pageOf(doc, pageIndex), 'png', o.scale || 1, 1, !!o.transparent));
    epic.jpg = async (doc, pageIndex, name, o = {}) => epic.write(name, await CC.X.pageImage(doc, pageOf(doc, pageIndex), 'jpg', o.scale || 1, o.quality || 0.92));
    epic.svg = async (doc, pageIndex, name) => epic.write(name, await CC.X.svg(doc, pageOf(doc, pageIndex)));
    epic.pdf = async (doc, name, o = {}) => epic.write(name, await CC.X.pdfData(doc, o.pages ? o.pages.map((i) => pageOf(doc, i)) : doc.pages, o));
    epic.pptx = async (doc, name) => epic.write(name, await CC.X.pptx(doc, doc.pages));
    epic.save = async (doc, name) => epic.write(/\.epic$/i.test(name) ? name : name + '.epic', CC.X.designFile(doc));
    // One PNG per page: name_1.png, name_2.png, …
    epic.pngAll = async (doc, name, o = {}) => {
      const out = [];
      for (let i = 0; i < doc.pages.length; i++) out.push(await epic.png(doc, i, `${name}_${i + 1}.png`, o));
      return out;
    };
    return epic;
  };

  // The desktop app runs the script text itself (the page's own rules forbid turning text into code),
  // wrapped between begin() and end(). One script at a time.
  let cur = null;
  S.begin = (args) => { cur = { written: [], logs: [] }; return S.make(args, cur.written, cur.logs); };
  S.end = (ok, v) => {
    const c = cur || { written: [], logs: [] };
    cur = null;
    return ok ? { ok: true, written: c.written, logs: c.logs, result: v === undefined || v === null ? null : String(v) }
      : { ok: false, written: c.written, logs: c.logs, error: (v && v.message) || String(v), line: (v && v.line) || 0, stack: (v && v.stack) || '' };
  };
  // What the app shows after File > Run Script…
  S.report = (r, name) => {
    const n = r.written.length;
    if (CC.toast) CC.toast(r.ok ? `${name} finished${n ? ` \u2014 ${n} file${n === 1 ? '' : 's'} written` : ''}` : `${name} stopped: ${r.error}`, r.ok ? 2600 : 7000);
    return r;
  };
  return S;
})();
