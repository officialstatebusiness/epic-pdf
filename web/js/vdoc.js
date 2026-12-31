'use strict';
// Video documents: a new file type (Name.vdoc.html). One file that looks like a PDF (pages you
// scroll, zoom and print) but with real video and sound that play on the page, in any web
// browser, with nothing to install. A video keeps playing while the reader scrolls: when it
// leaves the screen it shrinks into a corner player until the reader pauses or stops it.
// The file can also carry the editable design, so EPIC PDF can open it again.
// Everything in the file (viewer included) is written for this app; it loads nothing from outside.

CC.VDoc = (() => {
  const V = { MARK: 'epic-video-document', EXT: '.vdoc.html' };
  const esc = CC.esc, r3 = (v) => CC.round(v, 3);

  // ---------- the viewer that travels inside every video document ----------
  /* eslint-disable */
  function viewer() {
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var mk = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
    var IC = {
      play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z"/></svg>',
      stop: '<svg viewBox="0 0 24 24"><path d="M5.5 5.5h13v13h-13z"/></svg>', vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L13 5v14l-5.5-4.5H4zM16 8.5a5 5 0 010 7M18.3 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 9.5h3.5L13 5v14l-5.5-4.5H4z"/></svg>',
      mute: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L13 5v14l-5.5-4.5H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
      back: '<svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M4 12h11a5 5 0 015 5v1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };
    var fmt = function (s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); };

    // media is kept as text inside the file; turn it into something playable when first needed
    var urls = {};
    function mediaUrl(id) {
      if (urls[id]) return urls[id];
      var s = document.getElementById('m-' + id);
      if (!s) return null;
      var b64 = s.textContent, parts = [], CH = 1 << 20;
      for (var i = 0; i < b64.length; i += CH) {
        var bin = atob(b64.slice(i, i + CH)), u = new Uint8Array(bin.length);
        for (var j = 0; j < bin.length; j++) u[j] = bin.charCodeAt(j);
        parts.push(u);
      }
      return (urls[id] = URL.createObjectURL(new Blob(parts, { type: s.getAttribute('data-mime') || 'video/mp4' })));
    }

    var players = [];
    function setup(box) {
      if (box._p) return box._p;
      var o = JSON.parse(box.getAttribute('data-o')), audio = box.getAttribute('data-kind') === 'audio';
      var url = mediaUrl(box.getAttribute('data-m'));
      var hold = mk('div', 'vh'), v = document.createElement(audio ? 'audio' : 'video');
      var P = (box._p = { box: box, hold: hold, v: v, o: o, audio: audio, floating: false, seen: false });
      if (!url) { box.appendChild(mk('div', 'vmiss', 'This clip is missing from the file.')); return P; }
      v.preload = 'metadata'; v.playsInline = true; v.setAttribute('playsinline', '');
      v.muted = !!o.muted; v.volume = o.vol == null ? 1 : o.vol; v.src = url;
      if (!audio) {
        v.style.objectFit = o.fit === 'contain' ? 'contain' : 'cover';
        v.style.objectPosition = (o.fx * 100) + '% ' + (o.fy * 100) + '%';
        if (o.zoom > 1 && o.fit !== 'contain') { v.style.transform = 'scale(' + o.zoom + ')'; v.style.transformOrigin = (o.fx * 100) + '% ' + (o.fy * 100) + '%'; }
      }
      hold.style.transform = box.getAttribute('data-rot') ? 'rotate(' + box.getAttribute('data-rot') + 'deg)' : '';
      hold.style.borderRadius = box.getAttribute('data-rad') ? 'calc(var(--u) * ' + box.getAttribute('data-rad') + ')' : '';
      if (box.getAttribute('data-bd')) hold.style.boxShadow = 'inset 0 0 0 calc(var(--u) * ' + box.getAttribute('data-bw') + ') ' + box.getAttribute('data-bd');
      var start = o.a || 0, end = function () { return o.b || v.duration || 0; };
      var big = mk('button', 'vbig', IC.play); big.title = 'Play';
      var bar = mk('div', 'vbar');
      var bPlay = mk('button', '', IC.play), bStop = mk('button', '', IC.stop), bMute = mk('button', '', v.muted ? IC.mute : IC.vol), bBack = mk('button', 'vback', IC.back), bFull = mk('button', '', IC.full);
      bPlay.title = 'Play or pause'; bStop.title = 'Stop'; bMute.title = 'Sound on or off'; bBack.title = 'Go back to the page'; bFull.title = 'Full screen';
      var time = mk('span', 'vtime', '0:00'), seek = mk('input', 'vseek');
      seek.type = 'range'; seek.min = 0; seek.max = 1000; seek.value = 0; seek.setAttribute('aria-label', 'Position');
      if (audio) { var nm = mk('span', 'vname'); nm.textContent = box.getAttribute('data-name') || 'Sound'; bar.appendChild(bPlay); bar.appendChild(bStop); bar.appendChild(nm); bar.appendChild(seek); bar.appendChild(time); bar.appendChild(bMute); }
      else { bar.appendChild(bPlay); bar.appendChild(bStop); bar.appendChild(time); bar.appendChild(seek); bar.appendChild(bMute); bar.appendChild(bFull); bar.appendChild(bBack); }
      hold.appendChild(v); if (!audio) hold.appendChild(big); hold.appendChild(bar);
      box.appendChild(hold);

      var paint = function () {
        var playing = !v.paused && !v.ended;
        bPlay.innerHTML = playing ? IC.pause : IC.play; bMute.innerHTML = v.muted ? IC.mute : IC.vol;
        hold.classList.toggle('playing', playing);
        var len = Math.max(0.01, end() - start), at = Math.max(0, v.currentTime - start);
        time.textContent = fmt(at) + ' / ' + fmt(len);
        if (!seek._drag) seek.value = Math.round((at / len) * 1000);
      };
      P.play = function () {
        if (v.ended || v.currentTime >= end() - 0.05 || v.currentTime < start) v.currentTime = start;
        v.playbackRate = o.rate || 1;
        players.forEach(function (q) { if (q !== P && q.v && !q.v.paused && !(q.o.muted && q.o.loop)) q.v.pause(); });
        var pr = v.play(); if (pr && pr.catch) pr.catch(function () { v.muted = true; v.play().catch(function () {}); });
      };
      P.pause = function () { v.pause(); };
      P.stop = function () { v.pause(); try { v.currentTime = o.poster || start || 0.04; } catch (e) {} dock(P); paint(); };
      P.toggle = function () { (v.paused || v.ended) ? P.play() : P.pause(); };
      v.addEventListener('loadedmetadata', function () { try { v.currentTime = Math.min(o.poster || start || 0.04, (v.duration || 1) - 0.05); } catch (e) {} paint(); });
      v.addEventListener('timeupdate', function () {
        if (o.b && v.currentTime >= o.b) { if (o.loop) v.currentTime = start; else { v.pause(); dock(P); } }
        paint();
      });
      v.addEventListener('ended', function () { if (o.loop) { v.currentTime = start; v.play(); } else dock(P); paint(); });
      v.addEventListener('play', paint); v.addEventListener('pause', paint);
      v.addEventListener('volumechange', paint);
      big.onclick = bPlay.onclick = function (e) { e.stopPropagation(); P.toggle(); };
      if (!audio) v.onclick = function () { P.toggle(); };
      bStop.onclick = function (e) { e.stopPropagation(); P.stop(); };
      bMute.onclick = function (e) { e.stopPropagation(); v.muted = !v.muted; };
      bBack.onclick = function (e) { e.stopPropagation(); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      bFull.onclick = function (e) { e.stopPropagation(); var f = v.requestFullscreen || v.webkitRequestFullscreen || v.webkitEnterFullscreen; if (f) f.call(v); };
      seek.addEventListener('input', function () { seek._drag = true; var len = Math.max(0.01, end() - start); v.currentTime = start + (seek.value / 1000) * len; });
      seek.addEventListener('change', function () { seek._drag = false; });
      bar.onclick = function (e) { e.stopPropagation(); };
      players.push(P);
      return P;
    }
    // the corner player: keeps a playing video on screen while its page is scrolled away
    function floatIt(P) { if (P.audio || P.floating) return; P.floating = true; P.hold.classList.add('float'); P.hold.style.aspectRatio = P.box.getAttribute('data-ar'); }
    function dock(P) { if (!P.floating) return; P.floating = false; P.hold.classList.remove('float'); P.hold.style.aspectRatio = ''; }

    var near = new IntersectionObserver(function (list) { list.forEach(function (en) { if (en.isIntersecting) setup(en.target); }); }, { rootMargin: '1200px 0px' });
    var seen = new IntersectionObserver(function (list) {
      list.forEach(function (en) {
        var P = setup(en.target); if (!P.v) return;
        P.visible = en.isIntersecting;
        var playing = !P.v.paused && !P.v.ended;
        if (en.isIntersecting) { dock(P); if (!P.seen && P.o.auto && P.o.muted) P.play(); P.seen = true; }
        else if (playing) floatIt(P);
      });
    }, { threshold: 0.25 });
    $$('.vd').forEach(function (b) { near.observe(b); seen.observe(b); });

    // pages: size, zoom, page counter
    var pages = $$('.pg'), zoom = 0, maxW = Math.max.apply(null, pages.map(function (p) { return +p.getAttribute('data-w'); }));
    var label = document.getElementById('zl'), count = document.getElementById('pc');
    function layout() {
      var avail = Math.max(240, document.documentElement.clientWidth - 32), z = zoom || Math.min(1.5, avail / maxW);
      pages.forEach(function (p) { var w = +p.getAttribute('data-w') * z; p.style.width = w + 'px'; p.style.setProperty('--u', z + 'px'); });
      label.textContent = (zoom ? Math.round(z * 100) + '%' : 'Fit');
    }
    document.getElementById('zi').onclick = function () { zoom = Math.min(4, (zoom || pages[0].offsetWidth / +pages[0].getAttribute('data-w')) * 1.2); layout(); };
    document.getElementById('zo').onclick = function () { zoom = Math.max(0.15, (zoom || pages[0].offsetWidth / +pages[0].getAttribute('data-w')) / 1.2); layout(); };
    label.onclick = function () { zoom = 0; layout(); };
    document.getElementById('pr').onclick = function () { window.print(); };
    window.addEventListener('resize', layout);
    layout();
    var cur = new IntersectionObserver(function (list) {
      list.forEach(function (en) { en.target._r = en.intersectionRatio; });
      var best = pages[0]; pages.forEach(function (p) { if ((p._r || 0) > (best._r || 0)) best = p; });
      count.textContent = (pages.indexOf(best) + 1) + ' / ' + pages.length;
    }, { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] });
    pages.forEach(function (p) { cur.observe(p); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== ' ' || /INPUT|BUTTON/.test(e.target.tagName)) return;
      var P = players.filter(function (q) { return q.v && !q.v.paused; })[0] || players.filter(function (q) { return q.visible && q.v; })[0];
      if (P) { e.preventDefault(); P.toggle(); }
    });
  }
  /* eslint-enable */

  const CSS = `*{box-sizing:border-box}html{background:#16141a}body{margin:0;font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:#f1ece6}
#bar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:8px;padding:8px 14px;background:rgba(16,13,19,.94);border-bottom:1px solid #3a2a3c;backdrop-filter:blur(8px)}
#bar h1{font-size:14px;margin:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700}
#bar button{font:inherit;color:inherit;background:#2a2030;border:1px solid #47334c;border-radius:6px;padding:4px 10px;cursor:pointer;min-width:32px}
#bar button:hover{border-color:#ffb400}#pc{color:#b9a9b4;min-width:54px;text-align:center}#bar small{color:#8d7f89}
main{display:flex;flex-direction:column;align-items:center;gap:18px;padding:20px 16px 60px}
.pg{position:relative;background:#fff;box-shadow:0 6px 28px rgba(0,0,0,.55);--u:1px;max-width:none}
.pg .ly{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;user-select:none}
.pg .ly.base{position:relative}
.vd{position:absolute}.vh{position:absolute;inset:0;overflow:hidden;background:#000}
.vh video{width:100%;height:100%;display:block;background:#000}
.vbig{position:absolute;left:50%;top:50%;width:68px;height:68px;margin:-34px 0 0 -34px;border-radius:50%;border:0;background:rgba(14,10,16,.72);color:#fff;cursor:pointer;display:grid;place-items:center;transition:opacity .2s,transform .15s}
.vbig svg{width:34px;height:34px;fill:currentColor}.vbig:hover{background:#e11d2e;transform:scale(1.06)}.vh.playing .vbig{opacity:0;pointer-events:none}
.vbar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:6px;padding:16px 8px 6px;background:linear-gradient(transparent,rgba(0,0,0,.78));color:#fff;opacity:0;transition:opacity .2s}
.vh:hover .vbar,.vh:not(.playing) .vbar,.vh.float .vbar,.vd.audio .vbar{opacity:1}
.vbar button{border:0;background:none;color:#fff;cursor:pointer;padding:3px;border-radius:5px;display:grid;place-items:center;flex:none}.vbar button:hover{background:rgba(255,255,255,.2)}
.vbar svg{width:20px;height:20px;fill:currentColor}.vtime{font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap}
.vseek{flex:1;min-width:30px;accent-color:#ffb400;height:4px}.vback{display:none!important}
.vh.float{position:fixed;inset:auto 16px 16px auto;width:min(380px,46vw);z-index:1000;border-radius:12px!important;transform:none!important;box-shadow:0 12px 40px rgba(0,0,0,.6),0 0 0 2px #ffb400!important}
.vh.float .vback{display:grid!important}.vh.float .vbig{width:44px;height:44px;margin:-22px 0 0 -22px}.vh.float .vbig svg{width:22px;height:22px}
.vd.audio .vh{background:#1b161f;border-radius:999px;display:flex;align-items:center}.vd.audio .vbar{position:static;background:none;padding:0 10px;width:100%;height:100%}
.vname{font-size:12px;font-weight:600;max-width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vmiss{position:absolute;inset:0;display:grid;place-items:center;background:#222;color:#bbb;font-size:12px;text-align:center}
@media print{#bar{display:none}html{background:#fff}main{padding:0;gap:0}.pg{box-shadow:none;break-after:page;width:100%!important}.vbar,.vbig{display:none!important}}`;

  // ---------- writing the file ----------
  const dataParts = (src) => { const i = src.indexOf(','); return { mime: (/^data:([^;,]+)/.exec(src) || [])[1] || 'video/mp4', b64: src.slice(i + 1) }; };

  V.html = async (doc, pages, o = {}) => {
    await Promise.all([CC.R.preload(doc), CC.Media.preload(doc)]);
    const media = new Map();
    const pageHtml = [];
    for (const page of pages) {
      const scale = CC.clamp(2400 / Math.max(page.w, page.h), 1, 2);
      const items = page.items;
      const clips = items.filter((n) => n.kind === 'video' && !n.hidden && doc.assets[n.asset]);
      const out = [];
      let base = true, lo = 0;
      const layer = (hi) => {   // everything between two videos becomes one picture
        const any = items.slice(lo, hi).some((n) => !n.hidden && n.kind !== 'video');
        if (base || any) {
          const from = lo;
          const cv = CC.R.pageCanvas(page, doc, scale, { transparent: !base, skip: (n) => { const k = items.indexOf(n); return k < from || k >= hi || n.kind === 'video'; } });
          out.push(`<img class="ly${base ? ' base' : ''}" alt="" draggable="false" src="${base ? cv.toDataURL('image/jpeg', 0.9) : cv.toDataURL('image/png')}">`);
          base = false;
        }
        lo = hi + 1;
      };
      for (const n of clips) {
        layer(items.indexOf(n));
        const a = doc.assets[n.asset], audio = a.kind === 'audio';
        if (!media.has(n.asset)) media.set(n.asset, dataParts(a.src));
        const c = n.crop || { zoom: 1, fx: 0.5, fy: 0.5 };
        const opts = { loop: !!n.loop, muted: !!n.muted, vol: n.volume == null ? 1 : n.volume, rate: n.rate || 1, a: n.trimStart || 0, b: n.trimEnd || 0, auto: n.autoplay !== false, poster: n.poster || 0, fit: n.fit || 'cover', fx: c.fx, fy: c.fy, zoom: c.zoom || 1 };
        const st = `left:${r3((n.x / page.w) * 100)}%;top:${r3((n.y / page.h) * 100)}%;width:${r3((n.w / page.w) * 100)}%;height:${r3((n.h / page.h) * 100)}%${n.opacity != null && n.opacity < 1 ? ';opacity:' + n.opacity : ''}`;
        out.push(`<div class="vd${audio ? ' audio' : ''}" style="${st}" data-kind="${audio ? 'audio' : 'video'}" data-m="${esc(n.asset)}" data-name="${esc((n.name || '').replace(/^♪ /, ''))}" data-ar="${r3(n.w / n.h)}"${n.rot ? ` data-rot="${r3(n.rot)}"` : ''}${n.radius && !audio ? ` data-rad="${r3(n.radius)}"` : ''}${n.stroke && n.strokeW && !audio ? ` data-bd="${esc(n.stroke)}" data-bw="${r3(n.strokeW)}"` : ''} data-o="${esc(JSON.stringify(opts))}"></div>`);
      }
      layer(items.length);
      pageHtml.push(`<section class="pg" data-w="${r3(page.w)}" style="aspect-ratio:${r3(page.w)}/${r3(page.h)}">${out.join('')}</section>`);
    }
    // the editable copy (so EPIC PDF can open the file again); clips are stored once and shared
    let design = '';
    if (o.editable !== false) {
      const d = Object.assign({}, doc, { assets: {} });
      for (const [id, a] of Object.entries(CC.pruneAssets(doc))) {
        if (CC.Media.isMedia(a)) { if (!media.has(id)) media.set(id, dataParts(a.src)); d.assets[id] = Object.assign({}, a, { src: '@media' }); }
        else d.assets[id] = a;
      }
      design = `<script type="application/json" id="epic-design">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`;
    }
    const blocks = [...media].map(([id, m]) => `<script type="application/x-epic-media" id="m-${esc(id)}" data-mime="${esc(m.mime)}">${m.b64}</script>`).join('\n');
    const title = esc(doc.title || 'Video document');
    return `<!DOCTYPE html>
<html lang="${esc((doc.meta && doc.meta.lang) || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="EPIC PDF">
<meta name="${V.MARK}" content="1">
<title>${title}</title>
<style>${CSS}</style>
</head>
<body>
<div id="bar"><h1>${title}</h1><span id="pc">1 / ${pages.length}</span><button id="zo" title="Smaller">−</button><button id="zl" title="Fit the window">Fit</button><button id="zi" title="Bigger">+</button><button id="pr" title="Print">Print</button><small>EPIC video document</small></div>
<main>
${pageHtml.join('\n')}
</main>
${blocks}
${design}
<script>(${viewer.toString()})();</script>
</body>
</html>
`;
  };

  V.options = (o) => {
    const h = CC.UI.h, big = Object.values(CC.E.doc.assets).filter((a) => CC.Media.isMedia(a)).reduce((s, a) => s + (a.size || 0), 0);
    return CC.el('div', {},
      CC.el('p', { class: 'hint' }, 'A new kind of file: one file that looks like a PDF, but its videos and sound really play on the page. It opens in any web browser on a computer, tablet or phone. A video keeps playing while the reader scrolls (it moves to a corner player) until they pause or stop it.'),
      h.check('Keep it editable (EPIC PDF can open the file again)', o.editable !== false, (v) => (o.editable = v)),
      CC.el('p', { class: 'hint' + (big > 80e6 ? ' warn' : '') }, big ? `Clips in this design: ${Math.round(big / 1e6)} MB. The file will be about ${Math.round((big * 1.37) / 1e6)} MB.${big > 80e6 ? ' Files this large are slow to send and to open: shorter or smaller clips work better.' : ''}` : 'Tip: add a video from Media first. Without one this is simply a picture of each page.'),
      CC.el('p', { class: 'hint' }, 'An ordinary PDF cannot do this: almost no PDF reader plays video, which is why this is its own file type.'));
  };

  V.save = async (doc, pages, o = {}) => {
    const html = await V.html(doc, pages, o);
    const name = CC.safeName(doc.title) + V.EXT;
    if (CC.Host.kind) {
      try { return await CC.Host.call('saveFile', { name, text: html, path: null }); } catch (e) { if (/cancel/i.test(e.message)) return null; throw e; }
    }
    CC.download(name, new Blob([html], { type: 'text/html' }));
    return name;
  };

  // ---------- opening one again ----------
  V.isFile = async (file) => /\.html?$/i.test(file.name) && (await file.slice(0, 3000).text()).includes(`name="${V.MARK}"`);
  V.read = (text) => {
    const m = /<script type="application\/json" id="epic-design">([\s\S]*?)<\/script>/.exec(text);
    if (!m) return null;
    const doc = JSON.parse(m[1]);
    const re = /<script type="application\/x-epic-media" id="m-([^"]+)" data-mime="([^"]+)">([^<]*)<\/script>/g;
    for (let b = re.exec(text); b; b = re.exec(text)) { const a = doc.assets[b[1]]; if (a && a.src === '@media') a.src = `data:${b[2]};base64,${b[3]}`; }
    for (const [id, a] of Object.entries(doc.assets)) if (a.src === '@media') delete doc.assets[id];
    return doc;
  };
  V.openFile = async (file) => {
    const doc = V.read(await file.text());
    if (!doc) { CC.toast('This video document was saved without its editable copy. Open it in a web browser to view it.', 6000); return false; }
    await CC.UI.openDoc(doc, null);
    CC.toast('Video document opened for editing. Use Export → Video document to save it again.', 5000);
    return true;
  };

  return V;
})();
