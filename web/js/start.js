'use strict';
// Home (2.11): the one place everything starts from. EPIC PDF is several tools in one window (documents,
// spreadsheets, slides, designs, PDFs, photos, video), so Home does not ask you to know which tool you need:
//   · say what you want in the box ("letter", "budget", "poster", "merge", a file's name) and pick from the answers;
//   · or press one of the eight tiles;
//   · or carry on with what was open last time, or one of your files.
// Nothing is thrown away by showing it: what is open stays open underneath, and "Back to my work"
// (or Escape) simply lifts the screen. The EPIC PDF mark in the top bar, File ▸ Home and the + on the tab bar
// bring it back. Home runs nothing while it is closed: no timers, and its one key listener is removed on close.
// Its looks are in css/desk.css (every look) and css/station.css (the space office look).

CC.Start = (() => {
  const S = {};
  const el = CC.el;
  let box = null, ask = null, hits = null, shown = [], at = 0, things = [];

  const when = (t) => { const d = new Date(t); return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };
  const writeBody = () => (CC.W && CC.W.x && CC.W.x.body) || null;
  // real writing, not the two starter lines a new document comes with
  const writeHasText = () => { const b = writeBody(), t = b ? b.textContent.replace(/\s+/g, '') : ''; return !!t && t !== 'UntitleddocumentStartwritinghere…'; };

  // Own line drawings for the tiles (24 × 24, drawn with strokes).
  const ICON = {
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 14h6M9 17h4"/>',
    sheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 14.5h16M10 4v16"/>',
    slides: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M10.5 7.8l3.6 2.2-3.6 2.2z"/>',
    design: '<circle cx="8" cy="8" r="4"/><rect x="12.5" y="12.5" width="7.5" height="7.5" rx="1.5"/><path d="M3.5 20l4-7 4 7z"/>',
    pdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8.5 17c1.4-3.4 2.6-3.4 3.2-.6.5 2 1.6 1 3.8-1.2"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 17l5-5 4 4 2.5-2.5L20 17"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3z"/>',
    open: '<path d="M3 7.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    find: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4.5 4.5"/>',
  };
  const svg = (k, size) => el('span', { class: 'no-t', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" width="${size || 26}" height="${size || 26}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>` }).firstChild;

  S.open = () => !!box;
  // is there anything to go back to? (right after the start there is not)
  const working = () => !(CC.Tabs && CC.Tabs.ready) || CC.Tabs.list.length > 0 || !!(CC.Sheet && CC.Sheet.isOpen && CC.Sheet.isOpen());
  S.close = () => {
    if (!box) return;
    document.removeEventListener('keydown', keys, true);
    box.remove(); box = ask = hits = null; shown = []; things = [];
    if (CC.Tabs && CC.Tabs.ensure) CC.Tabs.ensure();
    if (CC.E && CC.E.doc) CC.E.req();
  };
  // While the screen is up the keys belong to it: nothing typed reaches the work underneath.
  const keys = (e) => {
    if (!box || document.querySelector('.modal-back,.terms-back,.pop,.pal-back')) return;
    if (box.contains(e.target) && e.key !== 'Escape') return;
    if ((e.metaKey || e.ctrlKey) && /^[no]$/i.test(e.key)) return;   // New and Open work from here too
    e.stopPropagation();
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (ask && ask.value) { ask.value = ''; answer(); ask.focus(); } else if (working()) S.close();   // first Escape empties the box
  };

  // ---------- the things Home can start ----------
  const newDesign = async () => {
    const U = CC.UI, E = CC.E, d0 = E.doc, m0 = U.mode, w0 = CC.W && CC.W.x.doc;
    await U.newDialog();
    if (E.doc !== d0 || U.mode !== m0 || (CC.W && CC.W.x.doc !== w0)) S.close();
  };
  // what is open stays on its own tab, so nothing is asked
  const newDocument = async (starter) => {
    if (!CC.W) return;
    S.close();
    if (!(starter && CC.W.startFrom && CC.W.startFrom(starter))) CC.W.newDoc();
    if (CC.UI.mode !== 'write') CC.UI.setMode('write');
  };
  const newSlides = async () => {
    const U = CC.UI;
    S.close();
    const d = CC.newDoc(1920, 1080);
    d.title = 'Slides';
    if (U.mode !== 'design') U.setMode('design');
    await U.openDoc(d, null);
  };
  const fromTemplate = async (t) => {
    const U = CC.UI;
    S.close();
    const d = CC.newDoc(t.w, t.h);
    const p = CC.templatePage(t);
    p.id = d.pages[0].id;
    d.pages = [p];
    d.title = t.name;
    if (U.mode !== 'design') U.setMode('design');
    await U.openDoc(d, null);
  };
  const openFile = async () => {
    const f = await CC.Save.pickToOpen();
    if (!f.length) return;
    S.close();
    await CC.I.files(f);
  };
  // The video editor works on the design that is open (its clips are saved inside it), so nothing is replaced.
  const editVideo = async () => { S.close(); await CC.Cut.open(); };
  // The photo editor and the spreadsheet are sections of their own, so nothing in the design is replaced either.
  const editPhoto = async () => { S.close(); await CC.Studio.open(); };
  const openSheet = async (starter) => {
    if (!CC.Sheet) return CC.toast('The spreadsheet is not part of this copy.');
    S.close();
    if (starter && CC.Sheet.startFrom) await CC.Sheet.startFrom(starter); else await CC.Sheet.open();
  };
  // work that was never put in a file and was open when the app was closed (CC.Tabs, "a fresh start")
  const openKept = async (k) => {
    if (!(await CC.Tabs.openKept(k.id))) return;
    S.close();
    if (k.kind === 'sheet') await CC.Sheet.open();
  };
  const openSaved = (r) => { S.close(); CC.Save.openPath(r.name, r.path); };

  // The eight tiles. `say` is what people call the job, for the box above them.
  const TOOLS = () => [
    ['doc', 'Document', 'Letters, essays, reports. Opens and saves DOCX.', () => newDocument(), 'write writing word processor text letter essay report page typing docx paper'],
    ['sheet', 'Spreadsheet', 'Budgets, lists, sums and charts. Opens and saves XLSX and CSV.', () => openSheet(), 'sheet table cells numbers sums formula budget workbook xlsx csv chart grid calculate'],
    ['slides', 'Slides', 'A slideshow to present, with notes and a timer.', newSlides, 'slideshow presentation deck present talk'],
    ['design', 'Design', 'Posters, cards, social posts, anything laid out freely.', newDesign, 'poster flyer card invitation social post banner logo layout art draw'],
    ['pdf', 'PDF', 'Open a PDF to change words, sign, fill in or rearrange.', openFile, 'pdf edit sign fill form merge pages scan'],
    ['photo', 'Photo', 'Layers, retouching, filters and effects for pictures.', editPhoto, 'picture image retouch filter crop background layers brush'],
    ['video', 'Video', 'Cut and join clips, add titles and music, save a video.', editVideo, 'movie clip film trim cut join music titles'],
    ['open', 'Open a file…', 'Any PDF, document, spreadsheet, picture or EPIC file.', openFile, 'open file browse import load'],
  ];
  // What people call each job in the other languages of the app (CC.T), so the box answers "hoja de cálculo", "lettre"
  // or "表格" too, not only English words. Accents do not matter (norm takes them off).
  const SAY = {
    es: { doc: 'documento escribir texto carta ensayo informe redaccion', sheet: 'hoja calculo tabla presupuesto numeros sumas formula grafico', slides: 'diapositivas presentacion exponer charla', design: 'diseno poster cartel folleto tarjeta invitacion publicacion logo dibujo', pdf: 'pdf editar firmar rellenar formulario unir paginas escanear', photo: 'foto imagen retocar filtro recortar fondo capas pincel', video: 'video pelicula clip cortar unir musica titulos', open: 'abrir archivo buscar importar cargar' },
    fr: { doc: 'document ecrire texte lettre essai rapport redaction', sheet: 'tableur tableau budget chiffres sommes formule graphique calcul', slides: 'diapos diaporama presentation expose', design: 'design affiche flyer carte invitation publication logo dessin', pdf: 'pdf modifier signer remplir formulaire fusionner pages scanner', photo: 'photo image retoucher filtre recadrer fond calques pinceau', video: 'video film clip couper monter musique titres', open: 'ouvrir fichier parcourir importer charger' },
    de: { doc: 'dokument schreiben text brief aufsatz bericht', sheet: 'tabelle tabellenkalkulation budget haushaltsplan zahlen summe formel diagramm', slides: 'folien prasentation vortrag', design: 'design plakat poster flyer karte einladung beitrag logo zeichnen', pdf: 'pdf bearbeiten unterschreiben ausfullen formular zusammenfugen seiten scannen', photo: 'foto bild retuschieren filter zuschneiden hintergrund ebenen pinsel', video: 'video film clip schneiden zusammenfugen musik titel', open: 'offnen datei durchsuchen importieren laden' },
    pt: { doc: 'documento escrever texto carta redacao relatorio', sheet: 'planilha tabela orcamento numeros somas formula grafico', slides: 'slides apresentacao palestra', design: 'design poster cartaz folheto cartao convite post logo desenho', pdf: 'pdf editar assinar preencher formulario juntar paginas digitalizar', photo: 'foto imagem retocar filtro recortar fundo camadas pincel', video: 'video filme clipe cortar juntar musica titulos', open: 'abrir arquivo procurar importar carregar' },
    it: { doc: 'documento scrivere testo lettera saggio relazione', sheet: 'foglio calcolo tabella budget numeri somme formula grafico', slides: 'diapositive presentazione', design: 'design poster manifesto volantino biglietto invito post logo disegno', pdf: 'pdf modificare firmare compilare modulo unire pagine scansione', photo: 'foto immagine ritoccare filtro ritagliare sfondo livelli pennello', video: 'video film clip tagliare unire musica titoli', open: 'aprire file sfoglia importare caricare' },
    zh: { doc: '文档 写作 文字 信 信件 报告 作文', sheet: '表格 电子表格 预算 数字 公式 图表 计算', slides: '幻灯片 演示 演讲', design: '设计 海报 传单 卡片 邀请函 标志 绘画', pdf: 'pdf 编辑 签名 填写 表单 合并 页面 扫描', photo: '照片 图片 修图 滤镜 裁剪 背景 图层 画笔', video: '视频 影片 剪辑 片段 音乐 字幕', open: '打开 文件 导入' },
    ja: { doc: '書類 文書 文章 手紙 レポート 作文', sheet: '表 表計算 予算 数字 数式 グラフ 計算', slides: 'スライド プレゼン 発表', design: 'デザイン ポスター チラシ カード 招待状 ロゴ 絵', pdf: 'pdf 編集 署名 記入 フォーム 結合 ページ スキャン', photo: '写真 画像 レタッチ フィルター 切り抜き 背景 レイヤー ブラシ', video: '動画 ビデオ 映像 クリップ 編集 音楽 タイトル', open: '開く ファイル 読み込み' },
    ko: { doc: '문서 글쓰기 편지 보고서 에세이', sheet: '표 예산 숫자 수식 차트 계산', slides: '슬라이드 프레젠테이션 발표', design: '디자인 포스터 전단지 카드 초대장 로고 그림', pdf: 'pdf 편집 서명 작성 양식 병합 페이지 스캔', photo: '사진 이미지 보정 필터 자르기 배경 레이어 브러시', video: '동영상 비디오 영상 클립 편집 음악 자막', open: '열기 파일 가져오기' },
  };
  // the "Try" words under the box, in the chosen language (only those that find something are shown)
  const TRIES = {
    en: ['letter', 'budget', 'poster', 'résumé', 'invitation', 'slideshow', 'merge', 'photo'],
    es: ['carta', 'presupuesto', 'póster', 'invitación', 'presentación', 'firmar', 'foto'], fr: ['lettre', 'budget', 'affiche', 'invitation', 'diaporama', 'signer', 'photo'],
    de: ['Brief', 'Budget', 'Plakat', 'Einladung', 'Präsentation', 'unterschreiben', 'Foto'], pt: ['carta', 'orçamento', 'cartaz', 'convite', 'apresentação', 'assinar', 'foto'],
    it: ['lettera', 'budget', 'manifesto', 'invito', 'presentazione', 'firmare', 'foto'], zh: ['信', '预算', '海报', '邀请函', '幻灯片', '签名', '照片'],
    ja: ['手紙', '予算', 'ポスター', '招待状', 'スライド', '署名', '写真'], ko: ['편지', '예산', '포스터', '초대장', '슬라이드', '서명', '사진'],
  };
  const lang = () => (CC.T && CC.T.lang) || 'en';
  const tr = (s) => (lang() !== 'en' && CC.T ? CC.T.t(s) : '');
  const HINT = { Letter: 'write mail', 'Business letter': 'formal company write mail', 'Project proposal': 'offer quote plan client bid', 'Résumé': 'resume cv job work', 'School essay': 'write homework paper class', Report: 'write business summary', 'Meeting notes': 'minutes agenda', 'Blog post': 'article web', 'Story chapter': 'book novel fiction', Screenplay: 'script film play' };

  // Everything the box can answer with: tools, starters, every command, the files. Built when Home opens.
  const gather = (files, kept) => {
    const out = [];
    // own: a name the person gave (a file), shown and matched as it is; everything else is matched in English and in
    // the chosen language, and shown in the chosen language
    const add = (label, kind, words, run, rank, own) => {
      const shown = own ? label : tr(label) || label;
      const shownKind = String(kind).split(' · ').map((k) => tr(k) || k).join(' · ');
      out.push({ label, shown, kind: shownKind, key: norm(`${label} ${kind} ${words || ''} ${own ? '' : shown} ${tr(kind)}`), lab: norm(label), lab2: norm(shown), run, rank: rank || 0 });
    };
    const say = SAY[lang()] || {};
    for (const [k, title, , run, words] of TOOLS()) add(title.replace('…', ''), 'Tool', `${words} ${say[k] || ''}`, run, 5);
    for (const s of (CC.W && CC.W.starters) || []) if (s.name !== 'Blank page') add(s.name, 'Document starter', `document ${s.sub} ${HINT[s.name] || ''}`, () => newDocument(s.name), 4);
    for (const s of (CC.Sheet && CC.Sheet.starters) || []) add(s.name, 'Spreadsheet starter', `spreadsheet sheet ${s.sub || ''} ${s.words || ''}`, () => openSheet(s.name), 4);
    for (const t of CC.TEMPLATES || []) add(t.name, `Design starter · ${t.cat}`, 'design template', () => fromTemplate(t), 2);
    for (const c of (CC.Cmd && CC.Cmd.list) || []) {
      if (c.when && !c.when()) continue;
      add(c.label, c.group || 'Command', c.words || '', () => { S.close(); CC.Cmd.run(c.id); }, 1);
    }
    for (const k of kept || []) add(k.title || 'Untitled', 'Not saved yet', `file open ${say.open || ''}`, () => openKept(k), 4, true);
    for (const r of files) add(r.name, `Your file · ${CC.Save.whereIs(r.path)}`, `file open ${say.open || ''}`, () => openSaved(r), 3, true);
    return out;
  };
  // lower case, accents off, so "resume" finds "Résumé"
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const FILLER = new Set(['a', 'an', 'the', 'to', 'i', 'want', 'need', 'make', 'create', 'start', 'new', 'my', 'me', 'please', 'some', 'how', 'do', 'can', 'would', 'like', 'for', 'of', 'in', 'on', 'with',
    // "quiero hacer una carta", "je veux faire une affiche", "ich möchte einen Brief schreiben" … (accents off, as norm does)
    'quiero', 'hacer', 'crear', 'nuevo', 'nueva', 'una', 'el', 'la', 'los', 'las', 'mi', 'por', 'favor', 'de', 'del', 'para', 'con', 'en',
    'je', 'veux', 'voudrais', 'faire', 'creer', 'nouveau', 'nouvelle', 'un', 'une', 'le', 'les', 'mon', 'ma', 'mes', 'du', 'des', 'pour', 'avec',
    'ich', 'will', 'mochte', 'machen', 'erstellen', 'neu', 'neue', 'neuen', 'ein', 'eine', 'einen', 'der', 'die', 'das', 'mein', 'meine', 'bitte', 'fur', 'mit', 'zu',
    'quero', 'fazer', 'criar', 'novo', 'nova', 'um', 'uma', 'o', 'os', 'as', 'meu', 'minha', 'do', 'da', 'em',
    'voglio', 'fare', 'creare', 'uno', 'il', 'lo', 'gli', 'mio', 'mia', 'per', 'di', 'della']);
  const find = (q) => {
    // letters and digits of any script: the old [a-z0-9] split threw away Chinese, Japanese and Korean words whole
    const all = norm(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), real = all.filter((w) => !FILLER.has(w)), words = real.length ? real : all;
    if (!words.length) return [];
    const res = [];
    for (const it of things) {
      let s = 0;
      for (const w0 of words) {
        let w = w0;
        if (!it.key.includes(w) && w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);   // "posters" finds "poster"
        if (!it.key.includes(w)) { s = 0; break; }
        s += it.lab.startsWith(w) || it.lab2.startsWith(w) ? 6 : (' ' + it.lab).includes(' ' + w) || (' ' + it.lab2).includes(' ' + w) ? 4 : it.lab.includes(w) || it.lab2.includes(w) ? 3 : 1;
      }
      if (s) res.push([s * 10 + it.rank, it]);
    }
    return res.sort((a, b) => b[0] - a[0]).slice(0, 8).map((x) => x[1]);
  };
  const mark = () => [...hits.children].forEach((b, i) => b.classList && b.classList.toggle('on', i === at));
  const answer = () => {
    if (!hits) return;
    const q = ask.value.trim();
    shown = q ? find(q) : []; at = 0;
    hits.replaceChildren(...(shown.length
      ? shown.map((it, i) => el('button', { class: 'home-hit', type: 'button', onmouseenter: () => { at = i; mark(); }, onclick: () => it.run() }, el('b', { class: 'no-t' }, it.shown), el('small', {}, it.kind)))
      : [el('div', { class: 'home-none' }, 'Nothing by that name yet. Try one plain word, such as "letter", "budget" or "poster", or pick a tile below.')]));
    hits.classList.toggle('on', !!q);
    mark();
  };
  const go = () => { const it = shown[at]; if (it) it.run(); else if (ask) ask.focus(); };
  const askKeys = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!shown.length) return;
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
      mark();
      const b = hits.children[at]; if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') { e.preventDefault(); go(); }
  };

  // ---------- your files ----------
  const KIND = [[/\.(epic|kristal)$/i, 'EPIC', 'k-design'], [/\.pdf$/i, 'PDF', 'k-pdf'], [/\.(docx?|rtf|txt|md|markdown|odt|epicdoc)$/i, 'DOC', 'k-doc'], [/\.(epicsheet|xlsx|csv|tsv)$/i, 'SHEET', 'k-sheet'], [/\.(png|jpe?g|gif|webp|svg|heic|bmp|tiff?)$/i, 'PIC', 'k-photo'], [/\.(mp4|mov|m4v|webm)$/i, 'VIDEO', 'k-video']];
  const badge = (name) => { const k = KIND.find((x) => x[0].test(name || '')); return el('i', { class: 'home-kind no-t ' + (k ? k[2] : '') }, k ? k[1] : 'FILE'); };
  const row = (kindEl, name, note, fn, title) => el('button', { class: 'home-row', type: 'button', title: title || null, onclick: fn }, kindEl, el('span', { class: 'no-t' }, name), el('small', note && /\d/.test(note) ? { class: 'no-t' } : {}, note));
  // What can be done with a file on this list, without opening it.
  const inUse = async (r) => { if (!(await window.EpicFileInUse(r.path))) return false; CC.toast('This file is open. Close it first.'); return true; };
  const said = (e) => CC.toast((e && e.message) || 'That did not work.');
  const rename = async (r, again) => {
    if (await inUse(r)) return;
    const old = r.name.replace(/\.[^.]+$/, ''), typed = await CC.UI.prompt('New name', old), name = (typed || '').trim();
    if (!name || name === old) return;
    try {
      if (await inUse(r)) return;
      const to = await CC.Host.call('renameFile', { path: r.path, name });
      await CC.Docs.moved(r.path, to.name, to.path);
    } catch (e) { said(e); }
    again();
  };
  const trash = async (r, again) => {
    if (await inUse(r)) return;
    CC.UI.modal('Move to Trash?', el('div', {}, el('p', { class: 'no-t' }, r.name), el('p', { class: 'hint' }, 'You can put it back from the Trash until the Trash is emptied.')), [['Cancel', true, 'accent'], ['Move to Trash', async () => {
      try { if (await inUse(r)) return; await CC.Host.call('trashFile', { path: r.path }); await CC.Docs.forget(r.path); CC.toast('Moved to the Trash.'); } catch (e) { said(e); }
      again();
    }]]);
  };
  const duplicate = async (r, again) => {
    if (await inUse(r)) return;   // what is open may be newer than its file
    try { const to = await CC.Host.call('copyFile', { path: r.path }); await CC.Docs.remember(to.name, to.path, r.kind); } catch (e) { if (!/cancelled/.test((e && e.message) || '')) said(e); }
    again();
  };
  const pin = async (r, again) => { try { await CC.Docs.pin(r, !r.pinned); } catch (e) { said(e); } again(); };
  const fileRow = (r, again) => {
    const more = el('button', { class: 'home-more', type: 'button', title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu', onclick: () => CC.UI.popMenu(more, [
      ['Open', () => openSaved(r)], [r.pinned ? 'Unpin' : 'Pin to the top', () => pin(r, again)], ['Rename…', () => rename(r, again)], ['Duplicate', () => duplicate(r, again)], ['Show in folder', () => CC.Host.call('reveal', { path: r.path }).catch(() => {})], ['Details…', () => CC.UI.details(r)], null, ['Move to Trash…', () => trash(r, again)]]) }, '…');
    return el('div', { class: 'home-file' + (r.pinned ? ' pinned' : '') }, row(badge(r.name), r.name.replace(/\.(epic|kristal)$/i, ''), `${CC.Save.whereIs(r.path)} · ${when(r.t)}`, () => openSaved(r), r.path), CC.Host.kind ? more : null);
  };
  const throwAway = (k, again) => CC.UI.modal('Throw this away?', el('div', {}, el('p', { class: 'no-t' }, k.title || 'Untitled'),
    el('p', { class: 'hint' }, k.path ? 'The changes that are not in the file yet are lost. The file itself stays.' : 'It was never saved as a file, so it cannot be brought back.')),
  [['Cancel', true, 'accent'], ['Throw away', async () => { try { await CC.Tabs.dropKept(k.id); } catch (e) { said(e); } again(); }]]);
  const keptRow = (k, again) => {
    const more = el('button', { class: 'home-more', type: 'button', title: 'More', 'aria-label': 'More', 'aria-haspopup': 'menu', onclick: () => CC.UI.popMenu(more, [['Open', () => openKept(k)], null, ['Throw away…', () => throwAway(k, again)]]) }, '…');
    const b = { design: ['k-design', 'EPIC'], write: ['k-doc', 'DOC'], sheet: ['k-sheet', 'SHEET'] }[k.kind];
    return el('div', { class: 'home-file home-kept', 'data-id': k.id }, row(el('i', { class: 'home-kind no-t ' + b[0] }, b[1]), k.title || 'Untitled', `${tr('Not saved yet') || 'Not saved yet'} · ${when(k.t)}`, () => openKept(k), k.path), more);
  };
  // The EPIC PDF folder and the files opened lately, newest first. No cont: only the list is written again.
  const fill = async (list, cont) => {
    let rows = [];
    try { if (CC.Host.kind) rows = (await CC.Host.call('listDesigns', {})) || []; } catch (e) { rows = []; }
    try { for (const r of ((await CC.store.get('recent')) || [])) if (r.path && !rows.some((x) => x.path === r.path)) rows.push(r); } catch (e) { /* none */ }
    let kept = [];
    try { if (CC.Tabs && CC.Tabs.kept) kept = await CC.Tabs.kept(); } catch (e) { kept = []; }
    let sheetName = '';
    try { if (CC.Sheet && CC.Sheet.lastName) sheetName = (await CC.Sheet.lastName()) || ''; } catch (e) { sheetName = ''; }
    if (!box) return;
    let pins = [];
    try { pins = await CC.Docs.pins(); } catch (e) { pins = []; }
    if (!box) return;
    if (CC.Host.kind) for (const p of pins) { const r = rows.find((x) => x.path === p.path); if (r) r.pinned = true; else rows.push({ ...p, pinned: true }); }
    rows.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.t || 0) - (a.t || 0));
    if (sheetName && cont) cont.appendChild(row(el('i', { class: 'home-kind no-t k-sheet' }, 'SHEET'), sheetName, 'Last spreadsheet', () => openSheet()));
    const at0 = box.querySelector('.home-cont');
    if (at0) {
      at0.querySelectorAll('.home-kept').forEach((e) => e.remove());
      at0.append(...kept.map((k) => keptRow(k, () => fill(list))));
      at0.hidden = at0.previousElementSibling.hidden = !at0.children.length;   // no heading over an empty list
    }
    things = gather(rows.slice(0, 60), kept);
    if (ask && ask.value) answer();
    list.replaceChildren();
    if (!rows.length) { list.appendChild(el('p', { class: 'hint' }, 'Nothing saved yet. What you save shows up here.')); return; }
    for (const r of rows.slice(0, Math.max(14, rows.filter((x) => x.pinned).length + 6))) list.appendChild(fileRow(r, () => fill(list)));
  };

  // force: asked for by hand (the mark in the top bar, File ▸ Home). Without it the screen is skipped in test runs
  // and when switched off.
  S.show = (force) => {
    const U = CC.UI, E = CC.E;
    if (box || !E || !E.doc) return;
    if (!force && (window.EPIC_TEST || U.prefs.startScreen === false)) return;
    const list = el('div', { class: 'home-list' });
    if (CC.Tabs && CC.Tabs.ready) CC.Tabs.sync();
    const live = CC.Tabs && CC.Tabs.ready ? CC.Tabs.live : null, real = (kind) => !live || !!(live[kind] && !CC.Tabs._.untouched(live[kind]));
    const cont = el('div', { class: 'home-list home-cont' },
      !real('design') ? null : row(el('i', { class: 'home-kind no-t k-design' }, 'EPIC'), E.doc.title || 'Untitled design', 'Last design', () => { S.close(); if (U.mode !== 'design') U.setMode('design'); }),
      writeHasText() && real('write') ? row(el('i', { class: 'home-kind no-t k-doc' }, 'DOC'), (CC.W.x.doc && CC.W.x.doc.title) || 'Document', 'Last document', () => { S.close(); if (U.mode !== 'write') U.setMode('write'); }) : null);
    // (the box is no-t so what is typed in it is left alone; its own words are put in the chosen language here)
    ask = el('input', { type: 'text', class: 'no-t', placeholder: tr('What do you want to do?  Try "letter", "budget", "poster" or a file name') || 'What do you want to do?  Try "letter", "budget", "poster" or a file name', 'aria-label': tr('What do you want to do?') || 'What do you want to do?', spellcheck: false, autocomplete: 'off', oninput: () => answer(), onkeydown: askKeys });
    hits = el('div', { class: 'home-hits', role: 'listbox' });
    things = gather([]);
    const tries = (TRIES[lang()] || TRIES.en).filter((w) => find(w).length).slice(0, 7);
    box = el('div', { class: 'home-back' },
      el('div', { class: 'home' },
        el('i', { class: 'home-cloud no-t', 'aria-hidden': 'true' }),
        !working() ? null : el('button', { class: 'home-x', type: 'button', title: 'Back to what was open (Esc)', onclick: () => S.close() }, 'Back to my work'),
        el('div', { class: 'home-head' },
          el('i', { class: 'home-gate no-t', 'aria-hidden': 'true' }),
          el('div', {}, el('h1', { class: 'home-title' }, 'What would you like to do?'), el('p', { class: 'home-sub' }, 'Documents, spreadsheets, slides, designs, PDFs, photos and video, all in one place.'))),
        el('div', { class: 'home-askwrap' },
          el('div', { class: 'home-ask' }, svg('find', 20), ask, el('button', { class: 'home-go', type: 'button', onclick: go }, 'Go')),
          hits),
        tries.length ? el('div', { class: 'home-chips' }, el('span', { class: 'home-try' }, 'Try'), tries.map((w) => el('button', { class: 'home-chip no-t', type: 'button', onclick: () => { ask.value = w; answer(); ask.focus(); } }, w))) : null,
        el('div', { class: 'home-tiles' }, TOOLS().map(([k, title, hint, fn]) => el('button', { class: 'home-tile', type: 'button', onclick: fn }, el('i', { class: 'home-ico k-' + k }, svg(k)), el('b', {}, title), el('small', {}, hint)))),
        el('h2', { hidden: !cont.children.length }, 'Continue where you left off'),
        cont,
        el('h2', {}, 'Your files'),
        list,
        CC.Lucky ? el('p', { class: 'home-tip' }, el('b', {}, 'Tip'), ' ', el('span', {}, CC.Lucky.tip())) : null,
        el('div', { class: 'home-foot' },
          el('span', {}, 'You can also drop a file anywhere on this window.'),
          !(CC.Tabs && CC.Tabs.windows()) ? null : el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: U.prefs.startScreen !== false, onchange: (e) => { U.prefs.startScreen = e.target.checked; CC.store.set('prefs', U.prefs); } }), 'Also show this screen in new windows'))));
    box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    box.addEventListener('dragover', (e) => e.preventDefault());
    box.addEventListener('drop', async (e) => { e.preventDefault(); const f = [...(e.dataTransfer.files || [])]; if (f.length) { S.close(); await CC.I.files(f); } });
    document.body.appendChild(box);
    document.addEventListener('keydown', keys, true);
    fill(list, cont);
    if (!window.EPIC_TEST) { try { ask.focus({ preventScroll: true }); } catch (e) { /* not focusable yet */ } }
  };

  // The EPIC PDF mark at the left of the top bar is the way home from anywhere.
  const brand = document.querySelector('#top .brand');
  if (brand) {
    brand.title = 'Home: every tool and your files';
    brand.setAttribute('role', 'button'); brand.tabIndex = 0;
    brand.addEventListener('click', () => S.show(true));
    brand.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.show(true); } });
  }
  const homeBtn = document.getElementById('homeBtn');
  if (homeBtn) homeBtn.addEventListener('click', () => S.show(true));
  return S;
})();
