'use strict';
// Saving, the way a writing or design app does it. "Save" writes to the design's own file. "Save as" (and the
// first Save) asks for a name and a place: EPIC PDF's own folder, the Desktop, Documents, or anywhere else.
// Once a design has a file it is kept up to date by itself (File ▸ Save automatically).

// Closes the question on top from inside one of its own buttons, the way Cancel does. (Taking its box off the page
// by hand left its key listener behind and its answer never came.)
CC.shutModal = () => {
  const m = document.querySelector('#modal-root .modal-back:last-child');
  if (!m) return;
  if (m.closeModal) m.closeModal(null); else m.click();   // a click beside the box is a Cancel
  if (m.isConnected) m.remove();
};

CC.Save = (() => {
  const S = {};
  const el = CC.el;
  let places = null;

  S.places = async () => {
    if (places || !CC.Host.kind) return places;
    try { places = await CC.Host.call('places'); } catch (e) { places = null; }
    return places;
  };
  S.places();

  const LABEL = { epic: 'EPIC PDF folder', desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' };
  const folderOf = (path) => String(path || '').replace(/[\\/][^\\/]*$/, '');
  // "Desktop", "EPIC PDF folder" … or the name of whatever folder the file is in
  S.whereIs = (path) => {
    if (!path) return '';
    const dir = folderOf(path);
    if (places) for (const k of ['epic', 'desktop', 'documents', 'downloads']) if (places[k] === dir) return LABEL[k];
    return dir.split(/[\\/]/).pop() || dir;
  };
  S.fileName = (path) => String(path || '').split(/[\\/]/).pop();

  const toBytes = async (data) => (typeof data === 'string' ? CC.utf8(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data);

  // The Save window. formats: [{ key, label, ext, hint }]. Resolves to { name, fmt, place } or null.
  S.ask = async ({ heading, name, formats }) => {
    const pl = await S.places();
    let fmt = formats[0].key, place = (await CC.store.get('save-place')) || 'epic';
    if (place !== 'choose' && !(pl && pl[place])) place = 'epic';
    const nameIn = el('input', { class: 'wide-in', value: name || 'Untitled', spellcheck: 'false' });
    const body = el('div', {}, el('label', { class: 'lbl' }, 'Name'), nameIn);
    if (!CC.Host.kind) {
      body.append(el('p', { class: 'hint' }, 'In the browser the file goes to your Downloads folder.'));
    } else {
      const spots = [
        ['epic', '📁 EPIC PDF folder', 'Your designs, all in one place (Documents ▸ EPIC PDF)'],
        ['desktop', '🖥 Desktop', 'Right on the Desktop'],
        ['documents', '📄 Documents', 'Your Documents folder'],
        ['choose', '… Somewhere else', 'Pick any folder or drive'],
      ];
      const grid = el('div', { class: 'fmt-grid' });
      const draw = () => {
        grid.innerHTML = '';
        for (const [k, label, hint] of spots) grid.appendChild(el('button', { class: 'fmt' + (place === k ? ' on' : ''), onclick: () => { place = k; draw(); } }, el('b', {}, label), el('small', {}, hint)));
      };
      draw();
      body.append(el('label', { class: 'lbl' }, 'Where'), grid);
    }
    if (formats.length > 1) {
      const fg = el('div', { class: 'fmt-grid' });
      const drawF = () => {
        fg.innerHTML = '';
        for (const f of formats) fg.appendChild(el('button', { class: 'fmt' + (fmt === f.key ? ' on' : ''), onclick: () => { fmt = f.key; drawF(); } }, el('b', {}, f.label), el('small', {}, f.hint)));
      };
      drawF();
      body.append(el('label', { class: 'lbl' }, 'Save as'), fg);
    }
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.closest('.modal').querySelector('.accent').click(); } });
    setTimeout(() => nameIn.select(), 30);
    const r = await CC.UI.modal(heading, body, [['Cancel', null], ['Save', 'go', 'accent']]);
    if (r !== 'go') return null;
    CC.store.set('save-place', place);
    return { name: CC.safeName(nameIn.value), fmt, place };
  };

  // Write a file to one of the places. Resolves to the full path (browser: the name), or null if cancelled.
  S.put = async (o) => {
    const bytes = await toBytes(o.data), path = await putFile(o, bytes);
    // like a plain Save: what the new file looks like is noted for the tab that is about to call it its own
    if (path && CC.Host.kind) { try { if (CC.Tabs && CC.Tabs.wrote) CC.Tabs.wrote(path, bytes, true); } catch (e) { /* only a memo */ } }
    return path;
  };
  const putFile = async ({ name, place, mime }, bytes) => {
    if (!CC.Host.kind) { CC.download(name, new Blob([bytes], { type: mime || 'application/octet-stream' })); return name; }
    const b64 = CC.bytesToB64(bytes), pl = await S.places();
    const viaDialog = async (dir) => {
      try { return await CC.Host.call('saveFile', { name, b64, dir: dir || (pl && pl.epic) || null }); } catch (e) { if (/cancel/i.test(e.message)) return null; throw e; }
    };
    if (place === 'choose' || !pl || !pl[place]) return viaDialog();
    let r;
    try { r = await CC.Host.call('saveTo', { dir: pl[place], name, b64, mode: 'ask' }); }
    catch (e) { return viaDialog(pl[place]); }   // not allowed to write there directly: the ordinary dialog, opened at that folder
    if (r && r.exists) {
      const a = await CC.UI.modal(`“${name}” is already in ${LABEL[place] || 'that folder'}`, el('p', { class: 'hint' }, 'Replace it with this one, or keep both? (Keep both adds a number to the new name.)'),
        [['Cancel', null], ['Keep both', 'both'], ['Replace', 'replace', 'accent']]);
      if (!a) return null;
      r = await CC.Host.call('saveTo', { dir: pl[place], name, b64, mode: a });
    }
    return r && r.path ? r.path : null;
  };

  // Straight to a file that already exists (plain Save, and saving automatically).
  // A design file is text already, so it is handed over as it is (turning 40 MB into another form and back froze the window).
  S.toPath = async (path, data) => {
    const bytes = typeof data === 'string' ? null : await toBytes(data);
    const r = await CC.Host.call('saveFile', Object.assign({ name: S.fileName(path), path }, bytes ? { b64: CC.bytesToB64(bytes) } : { text: data }));
    // the project's tab remembers what its file looks like now, so that a file built again elsewhere can be told apart (2.10.1)
    try { if (CC.Tabs && CC.Tabs.wrote) CC.Tabs.wrote(path, bytes || new TextEncoder().encode(data)); } catch (e) { /* only a memo */ }
    return r;
  };

  // Open… on the desktop: files come back with their full path, so Save can write to the same file later.
  S.pickToOpen = async () => {
    if (!CC.Host.kind) return CC.pickFiles(CC.ACCEPT_ALL, true);
    let list;
    try { list = await CC.Host.call('openFiles', {}); } catch (e) { if (/cancel/i.test(e.message)) return []; return CC.pickFiles(CC.ACCEPT_ALL, true); }
    return (list || []).map((x) => S.asFile(x.name, CC.b64ToBytes(x.b64), x.path));
  };
  S.asFile = (name, bytes, path) => {
    const type = /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.gif$/i.test(name) ? 'image/gif' : /\.webp$/i.test(name) ? 'image/webp' : /\.svg$/i.test(name) ? 'image/svg+xml' : /\.pdf$/i.test(name) ? 'application/pdf' : '';
    const f = new File([bytes], name, { type });
    if (path) f.path = path;
    return f;
  };
  S.openPath = async (name, path) => {
    try {
      const b64 = await CC.Host.call('readFile', { path });
      CC.Docs.remember(name, path, /\.(epic|kristal|json)$/i.test(name) ? 'design' : 'file');
      await CC.I.files([S.asFile(name, CC.b64ToBytes(b64), path)]);
    } catch (e) { CC.toast('Could not open it: ' + e.message, 5000); }
  };

  // "My designs": everything in the EPIC PDF folder, newest first.
  S.browse = async () => {
    if (!CC.Host.kind) return CC.UI.open();
    const pl = await S.places();
    let list = [];
    try { list = await CC.Host.call('listDesigns', {}); } catch (e) { /* empty list */ }
    const size = (n) => (n > 1048576 ? Math.round(n / 104857.6) / 10 + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    const close = () => CC.shutModal();
    const body = el('div', {},
      el('p', { class: 'hint' }, 'Designs saved in your EPIC PDF folder (Documents ▸ EPIC PDF). Click one to open it.'),
      el('div', { class: 'formview' }, list.length ? list.map((f) => el('button', { class: 'palette-row', onclick: () => { close(); S.openPath(f.name, f.path); } },
        el('span', {}, f.name.replace(/\.(epic|kristal)$/i, '')), el('small', {}, `${new Date(f.t).toLocaleDateString()} ${new Date(f.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${size(f.size)}`)))
        : el('p', { class: 'hint' }, 'Nothing here yet. Use File ▸ Save and pick “EPIC PDF folder”.')));
    CC.UI.modal('My designs', body, [['Show the folder', () => { if (pl) CC.Host.call('reveal', { path: pl.epic }).catch(() => {}); return null; }], ['Open another file…', () => { setTimeout(() => CC.UI.open(), 50); return null; }], ['Close', null, 'accent']]);
  };

  return S;
})();
