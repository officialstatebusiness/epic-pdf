'use strict';
// Runs before anything is drawn. It puts back the look the app had last time (night or day; space office, pop-rock
// or classic), so the window never shows a frame in the wrong colours while the saved settings are still being read.
// A look saved before 2.11 (no "gen") starts as the space office by day, which is what ui.js then sets for good.
(() => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem('epic-look') || 'null'); } catch (e) { s = null; }
  const c = document.documentElement.classList;
  const now = !!(s && s.gen === 2);
  const look = now && (s.look === 'rock' || s.look === 'classic') ? s.look : 'station';
  c.toggle('dark', now ? !!s.dark : false);
  c.toggle('rock', look === 'rock');
  c.toggle('station', look === 'station');
})();
// A file opened from the file manager while the app is still starting (double-clicked with the app closed) waits
// here. The editor takes the waiting files as soon as it can open them (ui.js); before 2.8.1 they were dropped.
window.EpicWaiting = [];
window.EpicOpenFile = (name, b64, path) => new Promise((done) => { window.EpicWaiting.push([name, b64, path, done]); });
