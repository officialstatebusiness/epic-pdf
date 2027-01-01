// What a desktop app must do for the editor, tried in the real app with nobody clicking:
//   EpicPDF.exe --script tests/shell/ci.js --out DIR host=win bystander=C:\...\Other.epic
//   xvfb-run epicpdf.py --script tests/shell/ci.js --out DIR host=linux bystander=/.../Other.epic
// In a Mac build, host=mac runs the same checks without the ones on saving.
// `bystander` is a file nobody chose: the app must not write into it (the caller looks at it again afterwards).
const host = args.host;
const need = (ok, what) => { if (!ok) throw new Error('FAIL ' + what); epic.log('ok   ' + what); };
const fails = async (cmd, a, re, what) => {
  let said = null;
  try { await CC.Host.call(cmd, a); } catch (e) { said = e.message; }
  need(said !== null && re.test(said), what + ': "' + said + '"');
};
const text = (b64) => new TextDecoder().decode(CC.b64ToBytes(b64));
const near = (a, b, d) => Math.abs(a - b) <= d;

// the page
need(CC.Host.kind === host, 'the editor knows it runs in the ' + host + ' app');
need(document.readyState === 'complete' && !!document.querySelector('button'), 'the page is loaded and drawn');
need((document.title || '').includes('EPIC PDF'), 'the page has its title');

// save, save again, open
const doc = epic.newDoc(800, 600, 'Round trip');
epic.text(doc.pages[0], { x: 60, y: 60, w: 600, text: 'Hello Grüße 茶', size: 48, color: '#102030' });
epic.addPage(doc, 400, 700, '#ffeecc');
epic.text(doc.pages[1], { x: 40, y: 40, w: 300, text: 'Second page', size: 32 });
const file = CC.X.designFile(doc);
const again = file.replace('Second page', 'Changed page');
let path;
if (host === 'mac') path = await epic.write('Round trip.epic', again);      // the Mac app would ask a person where
else {
  path = await CC.Host.call('saveFile', { name: 'Round trip.epic', text: file });
  need(/Round trip\.epic$/.test(path), 'a design is saved');
  need(text(await CC.Host.call('readFile', { path })) === file, 'it reads back the same, letter for letter');
  need((await CC.Host.call('saveFile', { path, text: again })) === path, 'saving again goes to the same file');
  const put = await CC.Host.call('saveFile', { path: args.bystander, text: 'overwritten' });
  need(put !== args.bystander, 'a file nobody chose is not written; the save went to ' + put.split(/[\\/]/).pop());
}
const back = await epic.open(path);
need(back.pages.length === 2 && JSON.stringify(back).includes('Changed page'), 'the saved design opens with both pages');
const info = await CC.Host.call('fileInfo', { path });
need(info.exists && info.size === new TextEncoder().encode(again).length, 'the app reports the file\'s size');

// PDFs: two page sizes in one file, made by the app and read by the app
const pdf = await CC.X.pdfData(doc, doc.pages, {});
await epic.write('two sizes.pdf', pdf);
need(String.fromCharCode(...pdf.slice(0, 5)) === '%PDF-', 'a PDF is made');
const read = (await CC.Host.call('pdfImport', { b64: CC.bytesToB64(pdf), scale: 1 })).pages;
need(read.length === 2, 'it has two pages (' + read.length + ')');
need(near(read[0].w, 800, 1.5) && near(read[0].h, 600, 1.5) && near(read[1].w, 400, 1.5) && near(read[1].h, 700, 1.5),
  'each page keeps its size: ' + read.map((p) => p.w.toFixed(1) + ' x ' + p.h.toFixed(1)).join(', '));
const dark = async (src) => {                          // how many dark dots the picture of a page has
  const im = new Image(); im.src = src; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n++;
  return n;
};
for (let i = 0; i < 2; i++) { const n = await dark(read[i].image); need(n > 100, 'page ' + (i + 1) + ' shows its words (' + n + ' dark dots)'); }
if (host !== 'win') need(read[0].lines.some((l) => l.text.includes('Hello')), 'the words in a PDF are read as words');

// a written document: several sheets, and its PDF file
const long = '<!doctype html><html><head><style>body{margin:0;font:16px serif}</style></head><body>' + '<p>A line of a long letter.</p>'.repeat(120) + '</body></html>';
const size = { w: 816, h: 1056, margin: 96 };
const view = (await CC.Host.call('docPreview', Object.assign({ html: long, scale: 1, pageNumbers: true, header: 'Top line' }, size))).pages;
need(view.length >= 3 && view.length <= 8, 'a long letter flows over ' + view.length + ' pages');
need(near(view[0].w, 816, 1.5) && near(view[0].h, 1056, 1.5), 'its pages are Letter size');
if (host === 'linux') need(view[1].lines.some((l) => l.text.includes('Top line')), 'the header is on page 2');
const letter = await CC.Host.call('htmlToPdf', Object.assign({ html: long, name: 'Letter.pdf' }, size));
need(text(await CC.Host.call('readFile', { path: letter })).startsWith('%PDF-'), 'it is saved as a PDF file');

// the smaller things
need((await CC.Host.call('fonts')).length > 0, 'the fonts are listed');
need(typeof (await CC.Host.call('systemDark', {})) === 'boolean', 'light or dark is known');
const shot = await CC.Host.call('snap', { x: 0, y: 0, w: 200, h: 100, vw: innerWidth });
need(/^data:image\/png/.test(shot.image) && shot.w >= 190, 'a part of the window is captured');
need((await CC.Host.call('openLink', { url: 'https://example.org/' })).opened === false, 'a test run opens no link');
await fails('openLink', { url: 'file:///etc/passwd' }, /not a web/i, 'a link to a file is refused');
if (host !== 'mac') {
  await fails('cutout', {}, /no built-in tool/, 'what this system cannot do is said in words');
  await fails('shareStart', {}, /Mac app/, 'sharing says where it starts');
}
return 'all shell checks passed on ' + host;
