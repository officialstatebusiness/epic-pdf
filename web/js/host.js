'use strict';
// Bridge to the desktop shell (Swift on Mac, C# on Windows, Python on Linux). In a plain browser
// everything still works; desktop-only extras (PDF import, vector PDF, system
// spell check, saving next to the original file) quietly fall back.

CC.Host = (() => {
  const mac = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.epic;
  const win = window.chrome && window.chrome.webview;
  // The Linux web engine has the same message channel as the Mac one, so the Linux app uses another name for its own.
  const linux = !mac && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.epicLinux;
  const pending = new Map();
  let seq = 0;
  const answer = (m) => {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    m.ok ? p.res(m.data) : p.rej(new Error(m.error || 'Desktop command failed'));
  };
  if (win) win.addEventListener('message', (e) => answer(typeof e.data === 'string' ? JSON.parse(e.data) : e.data));
  else if (linux) window.EpicHostReply = answer;   // the Linux app calls this with its answer
  const call = (cmd, args = {}) => {
    if (mac) {
      return mac.postMessage({ cmd, args }).then((r) => {
        if (r && r.error) throw new Error(r.error);
        return r ? r.data : null;
      });
    }
    if (win || linux) {
      return new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { res, rej });
        (win || linux).postMessage(win ? { id, cmd, args } : JSON.stringify({ id, cmd, args }));
      });
    }
    return Promise.reject(new Error('Needs the desktop app'));
  };
  return {
    kind: mac ? 'mac' : win ? 'win' : linux ? 'linux' : null,
    call,
    // The app itself draws headers, footers, page numbers, watermark and frame onto finished pages. (The Windows
    // engine can do that from the page's own print rules, so there it is left to them.)
    get stamps() { return this.kind === 'mac' || this.kind === 'linux'; },
    has: (feature) => {
      if (mac) return true;
      if (win || linux) return feature !== 'spell';
      return false;
    },
    // Runs `work` while telling the desktop app every `every` ms that this page is still at it. At Quit the app waits for
    // as long as these come (a big save takes as long as it takes) and only gives up on a page that has gone silent.
    whileBusy: (work, every = 2000) => {
      const t = mac || win || linux ? setInterval(() => { call('alive').catch(() => {}); }, every) : null;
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
