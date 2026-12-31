'use strict';
// The pop-rock look's stage backdrop, painted behind the pages: halftone dots, two soft stage
// lights, ink-wash hills along the foot, cloud scrolls, 
// in the top corners and a column of decorative characters. It is painted once into a picture
// (again only when the size or the look changes) and copied each frame, so it costs about the
// same as the plain colour it replaces.

CC.Look = (() => {
  let pic = null, key = '';
  const spiral = (x, cx, cy, r, dir, turns = 1.6) => {
    x.beginPath();
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2 * turns, rr = r * (1 - (i / n) * 0.82);
      const px = cx + Math.cos(Math.PI - a * dir) * rr * dir * -1, py = cy - Math.sin(a) * rr;
      i ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.stroke();
  };
  // a cloud scroll: three curls riding a sweeping tail
  const cloud = (x, ox, oy, s, dir) => {
    x.save(); x.translate(ox, oy); x.scale(s * dir, s);
    x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
    spiral(x, 60, 40, 30, 1); spiral(x, 122, 58, 24, 1); spiral(x, 172, 76, 17, 1);
    x.beginPath(); x.moveTo(30, 40); x.bezierCurveTo(30, 84, 80, 88, 98, 58); x.stroke();
    x.beginPath(); x.moveTo(98, 60); x.bezierCurveTo(100, 98, 140, 100, 155, 78); x.stroke();
    x.beginPath(); x.moveTo(155, 78); x.bezierCurveTo(160, 104, 215, 98, 250, 96); x.stroke();
    x.restore();
  };
  // ink-wash hills: a soft ridge line from a few fixed waves, filled downwards and fading to mist
  const ridge = (x, W, H, top, amp, seed, col, alpha) => {
    const y = (t) => top + amp * (0.55 * Math.sin(t * 5.1 + seed) + 0.3 * Math.sin(t * 11.7 + seed * 2.3) + 0.15 * Math.sin(t * 23.9 + seed * 4.1));
    x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= 96; i++) { const t = i / 96; x.lineTo(t * W, y(t)); }
    x.lineTo(W, H); x.closePath();
    const g = x.createLinearGradient(0, top - amp, 0, H);
    g.addColorStop(0, `rgba(${col},${alpha})`); g.addColorStop(0.55, `rgba(${col},${alpha * 0.55})`); g.addColorStop(1, `rgba(${col},${alpha * 0.2})`);
    x.fillStyle = g; x.fill();
  };
  const build = (W, H, dpr, base, dark) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = base; x.fillRect(0, 0, W, H);
    // stage lights
    const light = (cx, cy, r, col) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    light(W * 0.12, 0, Math.max(W, H) * 0.6, dark ? 'rgba(216,30,44,.20)' : 'rgba(216,30,44,.10)');
    light(W * 0.95, H, Math.max(W, H) * 0.55, dark ? 'rgba(39,224,230,.11)' : 'rgba(255,60,172,.09)');
    // halftone dots
    const t = document.createElement('canvas'), s = Math.round(15 * dpr); t.width = t.height = s;
    const tx = t.getContext('2d'); tx.fillStyle = dark ? 'rgba(255,90,140,.13)' : 'rgba(120,20,40,.10)';
    tx.beginPath(); tx.arc(s / 2, s / 2, 1.05 * dpr, 0, Math.PI * 2); tx.fill();
    x.fillStyle = x.createPattern(t, 'repeat'); x.fillRect(0, 0, W, H);
    // ink-wash hills, far to near
    const ink = dark ? '120,20,40' : '96,70,50';
    ridge(x, W, H, H * 0.74, H * 0.07, 1.3, ink, dark ? 0.2 : 0.11);
    ridge(x, W, H, H * 0.83, H * 0.05, 4.2, ink, dark ? 0.3 : 0.15);
    ridge(x, W, H, H * 0.91, H * 0.035, 2.7, dark ? '40,6,16' : '70,48,34', dark ? 0.55 : 0.18);
    // cloud scrolls
    x.strokeStyle = dark ? 'rgba(216,30,44,.34)' : 'rgba(216,30,44,.22)';
    cloud(x, W - 300 * dpr, H - 150 * dpr, dpr * 1.05, 1);
    x.strokeStyle = dark ? 'rgba(255,197,49,.22)' : 'rgba(190,130,10,.22)';
    cloud(x, 290 * dpr, 26 * dpr, dpr * 0.8, -1);
    x.strokeStyle = dark ? 'rgba(255,197,49,.16)' : 'rgba(190,130,10,.18)';
    cloud(x, 90 * dpr, H * 0.6, dpr * 0.6, 1);
    return c;
  };
  // The glass sky look (the default): the rendered backdrop (tools/art3d.py), cropped to fill the stage.
  const skies = {};
  const sky = (dark) => {
    const k = dark ? 'dusk' : 'day';
    if (!skies[k]) { skies[k] = new Image(); skies[k].onload = () => { key = ''; if (CC.E && CC.E.doc) CC.E.req(); }; skies[k].src = `img/sky-${k}.jpg`; }
    return skies[k].complete && skies[k].naturalWidth ? skies[k] : null;
  };
  const buildStation = (W, H, dpr, dark) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), img = sky(dark);
    x.fillStyle = dark ? '#0a3766' : '#55c2f4'; x.fillRect(0, 0, W, H);
    if (img) { const z = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * z, h = img.naturalHeight * z; x.drawImage(img, (W - w) / 2, H - h, w, h); }
    return c;
  };
  return {
    // returns true when it painted the backdrop (space office or pop-rock look), false to let the editor fill a plain colour
    backdrop: (ctx, W, H, dpr, base) => {
      const cl = document.documentElement.classList, station = cl.contains('station');
      if ((!station && !cl.contains('rock')) || cl.contains('view-night') || cl.contains('view-sepia')) return false;
      if (!(W > 0 && H > 0)) return false; // window not laid out yet: nothing to paint
      const k = `${station ? 'st' : 'rk'}|${W}x${H}@${dpr}|${base}|${cl.contains('dark')}`;
      if (k !== key) { pic = station ? buildStation(W, H, dpr, cl.contains('dark')) : build(W, H, dpr, base, cl.contains('dark')); key = k; }
      ctx.drawImage(pic, 0, 0);
      return true;
    },
  };
})();
