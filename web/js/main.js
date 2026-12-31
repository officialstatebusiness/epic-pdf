'use strict';
// Start EPIC PDF.
window.addEventListener('DOMContentLoaded', () => {
  CC.UI.init().catch((e) => {
    console.error(e);
    document.body.insertAdjacentHTML('beforeend', `<div class="fatal">EPIC PDF couldn't start: ${CC.esc(e.message || String(e))}</div>`);
  });
});
window.addEventListener('error', (e) => console.error('EPIC error:', e.message, e.filename, e.lineno));
