'use strict';
// Checks the 2.11 word-list entries: eight non-empty translations each, no key defined twice.
const fs = require('fs'), path = require('path'), vm = require('vm');
const file = path.join(__dirname, '../../web/js/i18n-data.js');
const src = fs.readFileSync(file, 'utf8');
const CC = {}; vm.runInNewContext(src, { CC });
const words = CC.T_DATA.words, rules = CC.T_DATA.rules;
const ADDED = [
 "What would you like to do?",
 "Documents, spreadsheets, slides, designs, PDFs, photos and video, all in one place.",
 "Back to my work",
 "Back to what was open",
 "Letters, essays, reports. Opens and saves DOCX.",
 "Spreadsheet",
 "Budgets, lists, sums and charts. Opens and saves XLSX and CSV.",
 "A slideshow to present, with notes and a timer.",
 "Posters, cards, social posts, anything laid out freely.",
 "Open a PDF to change words, sign, fill in or rearrange.",
 "Layers, retouching, filters and effects for pictures.",
 "Cut and join clips, add titles and music, save a video.",
 "Open a file",
 "Any PDF, document, spreadsheet, picture or EPIC file.",
 "Your files",
 "Nothing by that name yet. Try one plain word, such as \"letter\", \"budget\" or \"poster\", or pick a tile below.",
 "Tool",
 "What do you want to do?  Try \"letter\", \"budget\", \"poster\" or a file name",
 "What do you want to do?",
 "Document starter",
 "Spreadsheet starter",
 "Command",
 "Mode",
 "Panels",
 "Last spreadsheet",
 "EPIC PDF folder",
 "Desktop",
 "Downloads",
 "Try",
 "Go",
 "The spreadsheet is not part of this copy.",
 "Home: every tool and your files",
 "Ruler",
 "Show or hide the ruler above the page",
 "The page in view, and how many pages this document prints on",
 "Back to 100%",
 "Open a photo to start",
 "Open a photo",
 "Paste from the clipboard",
 "Start with a blank picture",
 "or drop a picture anywhere here",
 "Press ⌘V or Ctrl+V to paste your picture.",
 "There is no picture on the clipboard. Copy one first.",
 "Move",
 "Lasso",
 "Magic",
 "Object",
 "Pick colour",
 "Stamp",
 "Lighten",
 "Sponge",
 "Home",
 "Glass sky look",
 "Classic look",
 "Show the right-hand panel",
 "Hide the right-hand panel",
 "Fold the right-hand panel away",
 "Previous page",
 "Next page",
 "Sheet",
 "Spreadsheet: tables, sums and charts",
 "Documents: letters, essays, reports",
 "First line: drag to indent only the first line of the paragraph",
 "Left side: drag to move the whole paragraph in",
 "Right side: drag to bring the right edge of the paragraph in",
];
const RULES = [
 "^Design starter · (.+)$",
 "^Your file · (.+)$"
];
let bad = 0;
const fail = (m) => { bad++; console.log('FAIL ' + m); };
const good = (v) => Array.isArray(v) && v.length === 8 && v.every((s) => typeof s === 'string' && s.trim());
for (const k of ADDED) if (!good(words[k])) fail(k);
for (const s of RULES) {
  const r = rules.find((x) => x[0].source === s);
  if (!r || !good(r[1]) || !r[1].every((t) => t.includes('$1'))) fail('rule ' + s);
}
// duplicate keys: read the source, since the loaded object silently keeps only the last one
const body = src.slice(src.indexOf('words: {'), src.indexOf('// patterns:'));
const seen = new Set();
for (const m of body.matchAll(/('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")\s*:\s*\[/g)) {
  const k = vm.runInNewContext(m[1]);
  if (seen.has(k)) fail('twice: ' + k);
  seen.add(k);
}
if (seen.size !== Object.keys(words).length) fail('parsed ' + seen.size + ' keys, loaded ' + Object.keys(words).length);
console.log(bad ? bad + ' problem(s)' : 'OK: ' + ADDED.length + ' words and ' + RULES.length + ' rules added, ' + seen.size + ' keys, none twice');
process.exit(bad ? 1 : 0);
