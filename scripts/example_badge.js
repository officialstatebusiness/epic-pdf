// Example EPIC PDF script: a 512 px badge, exported as PNG (transparent), SVG, PDF and an editable .epic file.
// Run:  "build/EPIC PDF.app/Contents/MacOS/EpicPDF" --script scripts/example_badge.js label=07
const doc = epic.newDoc(512, 512, 'Badge');
const page = doc.pages[0];
page.bg = '#0B1020';
epic.shape(page, { shape: 'ellipse', x: 56, y: 56, w: 400, h: 400, fill: '#17181d', stroke: '#ffb627', strokeW: 18 });
epic.shape(page, { shape: 'rect', x: 136, y: 300, w: 240, h: 26, fill: '#ff6a3d', radius: 13 });
epic.text(page, { x: 56, y: 150, w: 400, h: 140, text: args.label || 'E', size: 130, weight: 800, align: 'center', color: '#ffb627' });
await epic.png(doc, 0, 'badge.png', { transparent: true });
await epic.png(doc, 0, 'badge@2x.png', { scale: 2 });
await epic.svg(doc, 0, 'badge.svg');
await epic.pdf(doc, 'badge.pdf');
await epic.save(doc, 'badge');
epic.log('badge made with label', args.label || 'E');
return doc.pages.length + ' page';
