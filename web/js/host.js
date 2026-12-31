'use strict';
// Bridge to the desktop shell (Swift on Mac, C# on Windows). In a plain browser
// everything still works; desktop-only extras (PDF import, vector PDF, system
// spell check, saving next to the original file) quietly fall back.

CC.Host = (() => {
  const mac = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.epic;
  const win = window.chrome && window.chrome.webview;
  const pending = new Map();
  let seq = 0;
  if (win) {
    win.addEventListener('message', (e) => {
      const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      m.ok ? p.res(m.data) : p.rej(new Error(m.error || 'Desktop command failed'));
    });
  }
  const call = (cmd, args = {}) => {
    if (mac) {
      return mac.postMessage({ cmd, args }).then((r) => {
        if (r && r.error) throw new Error(r.error);
        return r ? r.data : null;
      });
    }
    if (win) {
      return new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { res, rej });
        win.postMessage({ id, cmd, args });
      });
    }
    return Promise.reject(new Error('Needs the desktop app'));
  };
  return {
    kind: mac ? 'mac' : win ? 'win' : null,
    call,
    has: (feature) => {
      if (mac) return true;
      if (win) return feature !== 'spell';
      return false;
    },
    // Runs `work` while telling the Mac app every `every` ms that this page is still at it. At Quit the app waits for
    // as long as these come (a big save takes as long as it takes) and only gives up on a page that has gone silent.
    whileBusy: (work, every = 2000) => {
      const t = mac ? setInterval(() => { call('alive').catch(() => {}); }, every) : null;
      return Promise.resolve().then(work).finally(() => { if (t) clearInterval(t); });
    },
  };
})();

// Save bytes or text. Desktop: a real Save dialog (or straight to `path`). Browser: download.
CC.saveOut = async (name, data, mime, path) => {
  const bytes = typeof data === 'string' ? CC.utf8(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
  if (CC.Host.kind) {
    try {
      return await CC.Host.call('saveFile', { name, b64: CC.bytesToB64(bytes), path: path || null });
    } catch (e) { if (/cancel/i.test(e.message)) return null; throw e; }
  }
  CC.download(name, new Blob([bytes], { type: mime }));
  return name;
};

// Several files at once (e.g. one PNG per page): a folder on desktop, a .zip in the browser.
CC.saveMany = async (zipName, files) => {
  if (files.length === 1) return CC.saveOut(files[0].name, files[0].data, files[0].mime);
  if (CC.Host.kind) {
    return CC.Host.call('saveFiles', { files: await Promise.all(files.map(async (f) => ({ name: f.name, b64: CC.bytesToB64(f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data) }))) });
  }
  const parts = await Promise.all(files.map(async (f) => ({ name: f.name, data: f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data })));
  CC.download(zipName, new Blob([CC.zip(parts)], { type: 'application/zip' }));
  return zipName;
};
