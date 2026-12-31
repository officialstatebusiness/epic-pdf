'use strict';
// EPIC's own writing checker: a rule engine for grammar, word choice and common typos.
// On a Mac the app also asks the system's spelling and grammar checker (see host.js);
// both sets of findings are merged and shown with squiggles on the canvas.

CC.Grammar = (() => {
  const TYPOS = {
    teh: 'the', adn: 'and', hte: 'the', taht: 'that', recieve: 'receive', recieved: 'received', beleive: 'believe',
    belive: 'believe', seperate: 'separate', definately: 'definitely', definatly: 'definitely', occured: 'occurred',
    occurence: 'occurrence', untill: 'until', wich: 'which', becuase: 'because', becasue: 'because', thier: 'their',
    freind: 'friend', freinds: 'friends', goverment: 'government', enviroment: 'environment', tommorow: 'tomorrow',
    tomorow: 'tomorrow', accomodate: 'accommodate', acheive: 'achieve', arguement: 'argument', calender: 'calendar',
    collegue: 'colleague', comming: 'coming', commited: 'committed', concious: 'conscious', embarass: 'embarrass',
    existance: 'existence', foriegn: 'foreign', fourty: 'forty', gaurd: 'guard', happend: 'happened', harrass: 'harass',
    independant: 'independent', knowlege: 'knowledge', liason: 'liaison', libary: 'library', lisence: 'licence',
    maintainance: 'maintenance', millenium: 'millennium', mischevious: 'mischievous', neccessary: 'necessary',
    necesary: 'necessary', noticable: 'noticeable', ocassion: 'occasion', occassion: 'occasion', persue: 'pursue',
    posession: 'possession', prefered: 'preferred', publically: 'publicly', realy: 'really', reccomend: 'recommend',
    recomend: 'recommend', refered: 'referred', relevent: 'relevant', religous: 'religious', remeber: 'remember',
    resistence: 'resistance', responsability: 'responsibility', rythm: 'rhythm', sieze: 'seize', succesful: 'successful',
    sucessful: 'successful', supercede: 'supersede', suprise: 'surprise', temperture: 'temperature', truely: 'truly',
    tounge: 'tongue', wierd: 'weird', whereever: 'wherever', writting: 'writing', youre: "you're", dont: "don't",
    doesnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't", isnt: "isn't", wasnt: "wasn't", shouldnt: "shouldn't",
    couldnt: "couldn't", wouldnt: "wouldn't", im: "I'm", ive: "I've", alot: 'a lot', aswell: 'as well', infact: 'in fact',
    everytime: 'every time', eachother: 'each other', thankyou: 'thank you', bussiness: 'business', buisness: 'business',
    begining: 'beginning', beautifull: 'beautiful', beutiful: 'beautiful', birthay: 'birthday', brithday: 'birthday',
    celebrtion: 'celebration', congradulations: 'congratulations', congrats: null, delicous: 'delicious', excercise: 'exercise',
    exellent: 'excellent', expierence: 'experience', experiance: 'experience', familar: 'familiar', finaly: 'finally',
    gratefull: 'grateful', grammer: 'grammar', guarentee: 'guarantee', hapy: 'happy', immediatly: 'immediately',
    intrested: 'interested', invitaion: 'invitation', jewelery: 'jewellery', minuite: 'minute', oppurtunity: 'opportunity',
    paticipate: 'participate', peice: 'piece', presense: 'presence', privelege: 'privilege', probaly: 'probably',
    restaraunt: 'restaurant', resturant: 'restaurant', scedule: 'schedule', shedule: 'schedule', sincerly: 'sincerely',
    speach: 'speech', strenght: 'strength', togehter: 'together', welcom: 'welcome', wensday: 'Wednesday',
    wendsday: 'Wednesday', febuary: 'February', feburary: 'February', saterday: 'Saturday',
    abscence: 'absence', accross: 'across', adress: 'address', agressive: 'aggressive', amatuer: 'amateur', apparantly: 'apparently',
    appearence: 'appearance', basicly: 'basically', beggining: 'beginning', cemetary: 'cemetery', collegues: 'colleagues',
    completly: 'completely', concensus: 'consensus', curiousity: 'curiosity', desparate: 'desperate', dissapear: 'disappear',
    dissapoint: 'disappoint', disapoint: 'disappoint', enterance: 'entrance', exagerate: 'exaggerate', finnaly: 'finally',
    flourescent: 'fluorescent', foward: 'forward', freindly: 'friendly', garantee: 'guarantee', glamourous: 'glamorous',
    greatful: 'grateful', hieght: 'height', humourous: 'humorous', idealy: 'ideally', imediately: 'immediately',
    incidently: 'incidentally', intresting: 'interesting', interupt: 'interrupt', irresistable: 'irresistible', knowlegeable: 'knowledgeable',
    lenght: 'length', lightening: null, medeval: 'medieval', momento: 'memento', neice: 'niece', nieghbor: 'neighbor',
    occuring: 'occurring', oppertunity: 'opportunity', orignal: 'original', parralel: 'parallel', pavillion: 'pavilion',
    peculure: 'peculiar', percieve: 'perceive', persistant: 'persistent', personel: 'personnel', pharoah: 'pharaoh',
    playwrite: 'playwright', politican: 'politician', portugese: 'Portuguese', prescence: 'presence', pronounciation: 'pronunciation',
    proffesional: 'professional', profesional: 'professional', questionaire: 'questionnaire', recieving: 'receiving', refering: 'referring',
    rember: 'remember', repitition: 'repetition', saftey: 'safety', secratary: 'secretary', sentance: 'sentence',
    seperately: 'separately', similer: 'similar', sincerley: 'sincerely', sucess: 'success', succes: 'success', suprised: 'surprised',
    tendancy: 'tendency', therefor: 'therefore', threshhold: 'threshold', tommorrow: 'tomorrow', tryed: 'tried', unfortunatly: 'unfortunately',
    unneccessary: 'unnecessary', untill: 'until', usefull: 'useful', vaccum: 'vacuum', vegatable: 'vegetable', visable: 'visible',
    wether: null, wich: 'which', wonderfull: 'wonderful', writen: 'written', yeild: 'yield', thats: "that's", whats: "what's",
    heres: "here's", theres: "there's", hasnt: "hasn't", havent: "haven't", arent: "aren't", werent: "weren't", theyre: "they're",
    weve: "we've", youve: "you've", theyve: "they've", youll: "you'll", theyll: "they'll", itll: "it'll", shouldve: "should've",
    couldve: "could've", wouldve: "would've", lets: null,
  };

  // words that start with a vowel letter but a consonant sound, and vice versa
  const AN_EXCEPT = /^(uni(?!nt|mp|nd|nh|ns|nv|nl|nr|ndo)|use|usu|uti|ure|uro|eu|ewe|one|once|ubiq|ufo|uk\b|us\b)/i;
  const A_EXCEPT = /^(hour|honest|honou?r|heir|herb\b|fbi|faq|mba|mvp|nba|nfl|rsvp|sms|x-?ray|lcd|led\b|mri|html|hr\b|svg|mp\d|f\d)/i;
  const vowelSound = (w) => {
    if (/^[0-9]/.test(w)) return /^(8|11|18|80)/.test(w);
    if (A_EXCEPT.test(w)) return true;
    if (AN_EXCEPT.test(w)) return false;
    if (/^[A-Z]{2,}$/.test(w)) return /^[AEFHILMNORSX]/.test(w);
    return /^[aeiou]/i.test(w);
  };

  const ABBR = /\b(e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|no|jr|sr|inc|ltd|approx|dept|est|fig|p\.m|a\.m)\.$/i;

  const keepCase = (orig, fix) => {
    if (!fix) return fix;
    if (orig === orig.toUpperCase() && orig.length > 1) return fix.toUpperCase();
    if (orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()) return fix[0].toUpperCase() + fix.slice(1);
    return fix;
  };

  // [pattern, replacement (string or fn), message, kind]
  const PHRASES = [
    [/\b(could|should|would|must|might)(n't| not)? of\b(?! course)/gi, (m, a, b) => `${a}${b || ''} have`, 'Use "have" after could/should/would, not "of".'],
    [/\birregardless\b/gi, 'regardless', '"Irregardless" is widely seen as an error.'],
    [/\bfor all intensive purposes\b/gi, 'for all intents and purposes', 'The phrase is "for all intents and purposes".'],
    [/\bit's (own|self)\b/gi, (m, w) => (w.toLowerCase() === 'self' ? 'itself' : 'its own'), 'Use "its" (no apostrophe) for possession.'],
    [/\btheir (is|are|was|were|will be)\b/gi, (m, w) => `there ${w}`, 'Did you mean "there"?'],
    [/\b(to|will|might|could|don't|dont|never) loose\b/gi, (m, w) => `${w} lose`, '"Loose" means not tight; did you mean "lose"?'],
    [/\bwhose (going|coming|there|that|ready|in)\b/gi, (m, w) => `who's ${w}`, 'Did you mean "who\'s" (who is)?'],
    [/\bsuppose to\b/gi, 'supposed to', 'The phrase is "supposed to".'],
    [/\b(I|we|they|you) use to\b/gi, (m, w) => `${w} used to`, 'The phrase is "used to".'],
    [/\beach others\b/gi, "each other's", 'Use "each other\'s".'],
    [/\b(would|could|should|must|might) (have|of) went\b/gi, (m, a) => `${a} have gone`, 'After "have", use "gone".'],
    [/\b(have|has|had|having) (went|ran|came|did|saw|ate|took|wrote|gave|drank|sang|began|broke|chose|drove|forgot|spoke|fell|flew|grew|knew|rode|rang|swam|threw|wore)\b/gi, (m, a, b) => `${a} ${({ went: 'gone', ran: 'run', came: 'come', did: 'done', saw: 'seen', ate: 'eaten', took: 'taken', wrote: 'written', gave: 'given', drank: 'drunk', sang: 'sung', began: 'begun', broke: 'broken', chose: 'chosen', drove: 'driven', forgot: 'forgotten', spoke: 'spoken', fell: 'fallen', flew: 'flown', grew: 'grown', knew: 'known', rode: 'ridden', rang: 'rung', swam: 'swum', threw: 'thrown', wore: 'worn' })[b.toLowerCase()]}`, 'Use the past participle after "have".'],
    [/\b(I|we|they|you|he|she) (seen|done|gone|been)\b(?! by)/g, (m, a, b) => `${a} ${({ seen: 'saw', done: 'did', gone: 'went', been: 'have been' })[b]}`, 'This verb form needs "have", or use the simple past.'],
    [/\b(didn't|did not|doesn't|does not|don't|do not|didnt) (went|saw|came|ate|took|made|got|knew|had|said|told|gave|found|thought|bought|did|ran|wrote|left|felt|kept|heard|brought)\b/gi, (m, a, b) => `${a} ${({ went: 'go', saw: 'see', came: 'come', ate: 'eat', took: 'take', made: 'make', got: 'get', knew: 'know', had: 'have', said: 'say', told: 'tell', gave: 'give', found: 'find', thought: 'think', bought: 'buy', did: 'do', ran: 'run', wrote: 'write', left: 'leave', felt: 'feel', kept: 'keep', heard: 'hear', brought: 'bring' })[b.toLowerCase()]}`, 'Use the plain verb after "did not".'],
    [/\b(don't|doesn't|didn't|can't|won't|couldn't|wouldn't|isn't|aren't|haven't|hasn't|ain't) ((?:\w+ ){0,2})(nothing|nobody|nowhere|none)\b/gi, (m, a, mid, n) => `${a} ${mid}${({ nothing: 'anything', nobody: 'anybody', nowhere: 'anywhere', none: 'any' })[n.toLowerCase()]}`, 'Two negatives in one sentence cancel out.'],
    [/\bmore (better|worse|bigger|smaller|faster|slower|easier|harder|taller|shorter|older|younger|cheaper|stronger|weaker|happier|nicer|safer|louder|quieter|smarter|prettier)\b/gi, (m, w) => w, 'Use one comparative, not two.'],
    [/\bmost (best|worst|biggest|smallest|fastest|easiest|hardest|tallest|nicest|greatest)\b/gi, (m, w) => w, 'Use one superlative, not two.'],
    [/\bbetween you and I\b/gi, 'between you and me', 'After "between", use "me".'],
    [/\bthere (is|was|'s) (many|several|two|three|four|five|six|seven|eight|nine|ten|a lot of people|lots of|some people|few)\b/gi, (m, a, b) => `there ${a.toLowerCase() === 'was' ? 'were' : 'are'} ${b}`, 'Use "are" (or "were") with more than one thing.'],
    [/\b(much) (people|things|friends|books|cars|students|children|problems|ideas|pages|pictures|times|days|years|options|questions|mistakes)\b/gi, (m, a, b) => `many ${b}`, 'Use "many" with things you can count.'],
    [/\b(less) (people|things|friends|books|cars|students|children|problems|ideas|pages|pictures|options|questions|mistakes|items|words)\b/gi, (m, a, b) => `fewer ${b}`, 'Use "fewer" with things you can count.', 'style'],
    [/\b(the|an|no|any|side|positive|negative|big|huge|great|little) affect\b/gi, (m, w) => `${w} effect`, 'The noun is usually "effect"; "affect" is the verb.'],
    [/\b(will|would|can|could|may|might|not|doesn't|didn't|don't) effect\b/gi, (m, w) => `${w} affect`, 'The verb is usually "affect"; "effect" is the noun.'],
    [/\blets (go|see|get|do|make|try|start|talk|have|be|take|meet|eat|play|say|hope|just)\b/gi, (m, w) => `let's ${w}`, 'Did you mean "let\'s" (let us)?'],
    [/\b(a) lot's\b/gi, 'a lot', 'No apostrophe here.'],
    [/\b(advice) (me|you|him|her|us|them)\b/gi, (m, a, b) => `advise ${b}`, '"Advise" is the verb; "advice" is the noun.'],
    [/\b(a|an|the|some|my|your|good|great) advise\b/gi, (m, w) => `${w} advice`, '"Advice" is the noun; "advise" is the verb.'],
    [/\b(different) than\b/gi, 'different from', '"Different from" is the safer choice.', 'style'],
    [/\btry and\b/gi, 'try to', '"Try to" is the standard form.', 'style'],
    [/\b(i)('m|'ve|'ll|'d)\b/g, (m, a, b) => `I${b}`, 'The word "I" is always a capital letter.'],
    [/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|april|june|july|september|october|november|december)\b/g, (m, w) => w[0].toUpperCase() + w.slice(1), 'Days and months start with a capital letter.'],
    [/\bdue to the fact that\b/gi, 'because', 'Shorter: "because".', 'style'],
    [/\bin the event that\b/gi, 'if', 'Shorter: "if".', 'style'],
    [/\ba large number of\b/gi, 'many', 'Shorter: "many".', 'style'],
    [/\bat the present time\b/gi, 'now', 'Shorter: "now".', 'style'],
    [/\b(has|have|had) the ability to\b/gi, 'can', 'Shorter: "can".', 'style'],
    [/\bin spite of the fact that\b/gi, 'although', 'Shorter: "although".', 'style'],
    [/\bfor the purpose of\b/gi, 'for', 'Shorter: "for" or "to".', 'style'],
    [/\bwith regard to\b/gi, 'about', 'Shorter: "about".', 'style'],
    [/\beach and every\b/gi, 'every', 'One of the two is enough.', 'style'],
    [/\bfirst and foremost\b/gi, 'first', 'Shorter: "first".', 'style'],
    [/\b(end result|final outcome|past history|advance planning|added bonus|close proximity|absolutely essential|basic fundamentals|unexpected surprise|future plans)\b/gi, (m) => m.split(' ').pop(), 'One word already says it.', 'style'],
    [/\b(revert|return|reply|repeat|refer) back\b/gi, (m, w) => w, '"Back" is already part of the word\'s meaning.', 'style'],
    [/\b(join|combine|merge|gather) together\b/gi, (m, w) => w, '"Together" is already part of the word\'s meaning.', 'style'],
    [/\b(really|very) (really|very)\b/gi, (m, w) => w, 'Once is enough.', 'style'],
    [/\bcould care less\b/gi, "couldn't care less", 'The usual phrase is "couldn\'t care less".', 'style'],
    [/\bin regards to\b/gi, 'regarding', 'Shorter and clearer: "regarding".', 'style'],
    [/\bvery unique\b/gi, 'unique', '"Unique" already means one of a kind.', 'style'],
    [/\bat this point in time\b/gi, 'now', 'Shorter: "now".', 'style'],
    [/\bin order to\b/gi, 'to', 'Usually "to" is enough.', 'style'],
    [/\b(PIN|ATM|LCD) (number|machine|display)\b/g, (m, a) => a, 'Repeats a word the abbreviation already contains.', 'style'],
    [/\bfree gift\b/gi, 'gift', 'A gift is already free.', 'style'],
    [/!{2,}/g, '!', 'One exclamation mark is plenty.', 'style'],
    [/\?{2,}/g, '?', 'One question mark is plenty.', 'style'],
  ];


  // ---- more of the same, added in 2.4 ----
  Object.assign(TYPOS, {
    absense: 'absence', acceptible: 'acceptable', accidently: 'accidentally', accomodation: 'accommodation', acknowlege: 'acknowledge',
    aquire: 'acquire', aquaintance: 'acquaintance', adviseable: 'advisable', allready: 'already', amoung: 'among', anual: 'annual',
    apparant: 'apparent', assesment: 'assessment', awfull: 'awful', becomming: 'becoming', benifit: 'benefit', benifits: 'benefits',
    breif: 'brief', catagory: 'category', cheif: 'chief', choosen: 'chosen', comittee: 'committee', commitee: 'committee',
    comparision: 'comparison', competance: 'competence', concieve: 'conceive', consistant: 'consistent', contraversy: 'controversy',
    convienient: 'convenient', critisism: 'criticism', critisize: 'criticize', decieve: 'deceive', definate: 'definite', develope: 'develop',
    developement: 'development', diffrent: 'different', dilemna: 'dilemma', disasterous: 'disastrous', dicipline: 'discipline',
    eigth: 'eighth', embarassed: 'embarrassed', embarassing: 'embarrassing', enviromental: 'environmental', equiptment: 'equipment',
    especialy: 'especially', explaination: 'explanation', extreem: 'extreme', facinating: 'fascinating', firey: 'fiery', formaly: 'formally',
    futher: 'further', gramatical: 'grammatical', harrassment: 'harassment', heighth: 'height', heirarchy: 'hierarchy', hygeine: 'hygiene',
    hypocracy: 'hypocrisy', ignorence: 'ignorance', immitate: 'imitate', inteligence: 'intelligence', intelligance: 'intelligence',
    labratory: 'laboratory', langauge: 'language', languge: 'language', langauges: 'languages', leasure: 'leisure', liesure: 'leisure',
    litrature: 'literature', lonelyness: 'loneliness', managment: 'management', mathmatics: 'mathematics', mispell: 'misspell',
    misspel: 'misspell', morgage: 'mortgage', naturaly: 'naturally', nessecary: 'necessary', nowdays: 'nowadays', obediance: 'obedience',
    occurance: 'occurrence', oportunity: 'opportunity', orginal: 'original', outragous: 'outrageous', paralell: 'parallel',
    parliment: 'parliament', particulary: 'particularly', pasttime: 'pastime', percieved: 'perceived', performence: 'performance',
    permanant: 'permanent', perserverance: 'perseverance', phenomenom: 'phenomenon', posible: 'possible', potatos: 'potatoes',
    preceed: 'precede', predjudice: 'prejudice', privledge: 'privilege', proceedure: 'procedure', profesor: 'professor',
    proffessor: 'professor', psycology: 'psychology', pyschology: 'psychology', quater: 'quarter', readible: 'readable',
    reccommend: 'recommend', refrence: 'reference', referance: 'reference', relevence: 'relevance', resevoir: 'reservoir',
    rythym: 'rhythm', sacrafice: 'sacrifice', scenary: 'scenery', sciense: 'science', seige: 'siege', sentense: 'sentence',
    sergent: 'sergeant', shcool: 'school', shoud: 'should', signiture: 'signature', similiar: 'similar', sophmore: 'sophomore',
    speciman: 'specimen', stategy: 'strategy', stuborn: 'stubborn', studing: 'studying', studyed: 'studied', succesfully: 'successfully',
    sufficent: 'sufficient', sugest: 'suggest', suposed: 'supposed', surley: 'surely', sylabus: 'syllabus', techer: 'teacher',
    tomatos: 'tomatoes', transfered: 'transferred', tyrany: 'tyranny', unecessary: 'unnecessary', vacum: 'vacuum', vehical: 'vehicle',
    vocabulery: 'vocabulary', vocabularly: 'vocabulary', wendnesday: 'Wednesday', withold: 'withhold', woud: 'would', woudl: 'would',
    writeing: 'writing', yaer: 'year', yaers: 'years', becuse: 'because', beacuse: 'because', bcause: 'because', diferent: 'different',
    dificult: 'difficult', importent: 'important', informtion: 'information', intersting: 'interesting', knowlegde: 'knowledge',
    lerning: 'learning', leraning: 'learning', studnet: 'student', studnets: 'students', stuent: 'student', teachng: 'teaching',
    waht: 'what', whta: 'what', wiht: 'with', wtih: 'with', yuo: 'you', yoru: 'your', thsi: 'this', tihs: 'this', thna: 'than',
    tehn: 'then', htis: 'this', htey: 'they', tehy: 'they', hwo: 'how', nad: 'and', anbd: 'and', cna: 'can', coudl: 'could',
    shoudl: 'should', abotu: 'about', baout: 'about', agian: 'again', alwasy: 'always', aslo: 'also', befroe: 'before', bieng: 'being',
    chnage: 'change', comapny: 'company', compnay: 'company', differnt: 'different', eveyr: 'every', frist: 'first', firts: 'first',
    fomr: 'from', frmo: 'from', gonig: 'going', haev: 'have', hvae: 'have', jsut: 'just', knwo: 'know', konw: 'know', liek: 'like',
    littel: 'little', mkae: 'make', maek: 'make', mroe: 'more', msut: 'must', olny: 'only', onyl: 'only', otehr: 'other',
    peopel: 'people', poeple: 'people', pepole: 'people', rigth: 'right', smoe: 'some', soem: 'some', somethign: 'something',
    stiil: 'still', sitll: 'still', sutdent: 'student', taek: 'take', tiem: 'time', tkae: 'take', todya: 'today', udnerstand: 'understand',
    undestand: 'understand', understnad: 'understand', veyr: 'very', wnat: 'want', watn: 'want', wehn: 'when', whne: 'when',
    whcih: 'which', whihc: 'which', wokr: 'work', wrok: 'work', wolrd: 'world', wrold: 'world', wirte: 'write', wriet: 'write',
    hear: null, form: null,
  });
  const map = (table) => (w) => { const f = table[w.toLowerCase()]; return f == null ? w : f; };
  const S3 = map({ go: 'goes', do: 'does', have: 'has', study: 'studies', teach: 'teaches', say: 'says', try: 'tries' });
  const BASE = map({ goes: 'go', does: 'do', has: 'have', makes: 'make', gets: 'get', sees: 'see', says: 'say', takes: 'take', comes: 'come', uses: 'use', speaks: 'speak', writes: 'write', reads: 'read', learns: 'learn', helps: 'help', works: 'work', studies: 'study', understands: 'understand', knows: 'know', finds: 'find', gives: 'give', tells: 'tell', thinks: 'think', plays: 'play', tries: 'try', asks: 'ask', needs: 'need', feels: 'feel', becomes: 'become', is: 'be', was: 'be', went: 'go', did: 'do', had: 'have', made: 'make', got: 'get', saw: 'see', said: 'say', took: 'take', came: 'come', wrote: 'write', spoke: 'speak', studied: 'study', learned: 'learn', helped: 'help' });
  const ING = map({ see: 'seeing', hear: 'hearing', meet: 'meeting', work: 'working', talk: 'talking', speak: 'speaking', visit: 'visiting', learn: 'learning', receive: 'receiving', get: 'getting' });
  const PLURAL = map({ person: 'people', child: 'children', country: 'countries', class: 'classes', sentence: 'sentences' });
  const PAST = { goed: 'went', eated: 'ate', runned: 'ran', taked: 'took', writed: 'wrote', wroted: 'wrote', buyed: 'bought', thinked: 'thought', teached: 'taught', catched: 'caught', bringed: 'brought', speaked: 'spoke', drinked: 'drank', drived: 'drove', gived: 'gave', knowed: 'knew', maked: 'made', sayed: 'said', telled: 'told', comed: 'came', finded: 'found', feeled: 'felt', keeped: 'kept', leaved: 'left', meeted: 'met', selled: 'sold', sended: 'sent', sleeped: 'slept', spended: 'spent', standed: 'stood', understanded: 'understood', winned: 'won', breaked: 'broke', choosed: 'chose', falled: 'fell', forgetted: 'forgot', growed: 'grew', hurted: 'hurt', losed: 'lost', putted: 'put', readed: 'read', rided: 'rode', singed: 'sang', sitted: 'sat', swimmed: 'swam', throwed: 'threw', weared: 'wore', becomed: 'became', beginned: 'began', builded: 'built', cutted: 'cut', drawed: 'drew', flyed: 'flew', heared: 'heard', holded: 'held', letted: 'let', meaned: 'meant', shutted: 'shut', childs: 'children', mans: 'men', womans: 'women', foots: 'feet', tooths: 'teeth', mouses: 'mice', sheeps: 'sheep' };
  PHRASES.push(
    [new RegExp('\\b(' + Object.keys(PAST).join('|') + ')\\b', 'gi'), (m) => PAST[m.toLowerCase()], 'This word has an irregular form.'],
    [/\b(informations|advices|furnitures|homeworks|equipments|knowledges|luggages|feedbacks)\b/gi, (m) => m.slice(0, -1), 'This word has no plural in English.'],
    [/\b(an?) (advice|information|homework|furniture|equipment|luggage|knowledge|evidence|feedback)\b(?=\s*(?:[.,;:!?]|$)|\s(?:is|was|about|on|that|which|from|to|and|or|in)\b)/gi, (m, a, w) => `some ${w}`, 'This word cannot be counted, so it takes no "a" or "an".'],
    [/\bdepend(s|ed|ing)? of\b/gi, (m, e) => `depend${e || ''} on`, 'The phrase is "depend on".'],
    [/\bdiscuss(es|ed|ing)? about\b/gi, (m, e) => `discuss${e || ''}`, '"Discuss" takes no "about".'],
    [/\bexplain(s|ed)? (me|him|her|us|them)\b/gi, (m, e, w) => `explain${e || ''} to ${w}`, 'Use "explain to" someone.'],
    [/\bmarried with\b/gi, 'married to', 'The phrase is "married to".'],
    [/\binterested (on|about|for)\b/gi, 'interested in', 'The phrase is "interested in".'],
    [/\bgood in (math|maths|english|sports|writing|reading|speaking|cooking|drawing|languages|grammar)\b/gi, (m, w) => `good at ${w}`, 'The phrase is "good at".'],
    [/\bdespite of\b/gi, 'despite', '"Despite" takes no "of".'],
    [/\bin the other hand\b/gi, 'on the other hand', 'The phrase is "on the other hand".'],
    [/\b(do|does|did|doing|done) (a|the|my|your|his|her|their|our|many|some|an) (mistakes?|decisions?|effort|progress)\b/gi, (m, v, d, n) => `${({ do: 'make', does: 'makes', did: 'made', doing: 'making', done: 'made' })[v.toLowerCase()]} ${d} ${n}`, 'English says "make" a mistake, a decision, an effort or progress.'],
    [/\bsaid (me|him|her|us|them)\b/gi, (m, w) => `told ${w}`, 'Use "told" with a person.'],
    [/\blisten(s|ed|ing)? (music|songs|the radio|the teacher|him|her|me|them|us)\b/gi, (m, e, w) => `listen${e || ''} to ${w}`, 'The phrase is "listen to".'],
    [/\b(look(?:ing|s|ed)? forward to) (see|hear|meet|work|talk|speak|visit|learn|receive|get)\b/gi, (m, a, v) => `${a} ${ING(v)}`, 'After "look forward to", use the -ing form.'],
    [/\b(is|are|was|were) consist(?:s|ed)? of\b/gi, (m, a) => (/^(was|were)$/i.test(a) ? 'consisted of' : /^is$/i.test(a) ? 'consists of' : 'consist of'), '"Consist of" needs no "is" or "are".'],
    [/\b(people|children|men|women|students|teachers|learners) (is|was|has|does)\b/gi, (m, a, b) => `${a} ${({ is: 'are', was: 'were', has: 'have', does: 'do' })[b.toLowerCase()]}`, 'Use a plural verb with a plural word.'],
    [/(^|[.!?;,]\s+(?:(?:and|but|so|then)\s+)?|\b(?:because|when|while|although)\s+)(he|she) (go|want|need|like|know|think|live|work|have|do|say|make|take|come|study|speak|teach|learn|use|write|read|play|feel|try)\b(?!\s*\?)/gi, (m, lead, p, v) => `${lead}${p} ${S3(v) === v ? v + 's' : S3(v)}`, 'With he or she, the verb takes -s.'],
    [/\b(and|but|since|back|until|by|just|and|right) than\b/gi, (m, w) => `${w} then`, 'Use "then" for time; "than" is for comparing.'],
    [/\bevery day (life|use|routine|activities|clothes|tasks|objects|items|language)\b/gi, (m, w) => `everyday ${w}`, 'As a describing word it is one word: "everyday".'],
    [/\beveryday (I|we|he|she|they|you)\b/g, (m, w) => `every day ${w}`, 'Meaning "each day", it is two words: "every day".'],
    [/\ba part from\b/gi, 'apart from', 'The phrase is "apart from".'],
    [/\bwho's (car|house|book|idea|fault|turn|name|job|phone|responsibility|work)\b/gi, (m, w) => `whose ${w}`, 'Use "whose" for belonging.'],
    [/\bits'/g, 'its', '"Its" never ends in an apostrophe.'],
    [/\b(can|could|will|would|should|must|may|might) to (go|be|do|have|make|get|see|say|take|come|use|speak|write|read|learn|help|work|study|understand|know|find|give|tell|think|play|try|ask|feel|become|leave|improve|teach)\b/gi, (m, a, v) => `${a} ${v}`, 'No "to" after can, could, will, would, should, must, may or might.'],
    [/\b(could|should|would|must) (goes|does|has|makes|gets|sees|says|takes|comes|uses|speaks|writes|reads|learns|helps|works|studies|understands|knows|finds|gives|tells|thinks|plays|tries|asks|needs|feels|becomes|is|was|went|did|had|made|got|saw|said|took|came)\b/gi, (m, a, v) => `${a} ${BASE(v)}`, 'Use the plain verb after could, should, would or must.'],
    [/\b(can|will|may|might) (goes|does|makes|gets|sees|says|takes|comes|uses|speaks|writes|reads|learns|helps|works|studies|understands|knows|finds|gives|tells|thinks|plays|tries|asks|needs|feels|becomes|went|did|made|got|saw|said|took|came)\b/g, (m, a, v) => `${a} ${BASE(v)}`, 'Use the plain verb after can, will, may or might.'],
    [/\b(want|wants|wanted|need|needs|needed|like|likes|liked|try|tries|tried|going|able|decided|hope|hopes|plan|plans|began|started) to (went|goes|did|does|has|had|made|makes|took|takes|saw|sees|came|comes|said|says|got|gets|wrote|writes|spoke|speaks|studied|studies|learned|learns|helped|helps)\b/gi, (m, a, v) => `${a} to ${BASE(v)}`, 'After "to", use the plain verb.'],
    [/\b(many|several|few|two|three|four|five|six|seven|eight|nine|ten|these|those) (student|teacher|book|word|sentence|question|mistake|problem|example|language|country|year|day|thing|person|child|friend|class|lesson|page|way|reason|idea|rule)\b(?=\s*(?:[.,;:!?]|$)|\s(?:are|were|have|in|on|at|of|who|and|or|but|for|from|with|can|will)\b)/gi, (m, a, n) => `${a} ${PLURAL(n) === n ? n + 's' : PLURAL(n)}`, 'After a number or "many", "these", "those", use the plural.'],
    [/(^|[.!?]\s+)(However|Therefore|Moreover|Furthermore|In addition|For example|For instance|In conclusion|On the other hand|As a result|In fact|Nevertheless|Consequently|Additionally|In contrast) (?!to\b|of\b)(?=[A-Za-z])/g, (m, lead, w) => `${lead}${w}, `, 'Add a comma after an opening word or phrase.', 'style'],
    [/\b(english|spanish|french|german|chinese|japanese|korean|arabic|italian|portuguese|russian|vietnamese|tagalog|american|mexican|european|asian|african|british|canadian)\b/g, (m) => m[0].toUpperCase() + m.slice(1), 'Languages and nationalities start with a capital letter.'],
  );
  // 2.4: more mix-ups heard from learners
  const YPAST = { go: 'went', come: 'came', see: 'saw', eat: 'ate', take: 'took', make: 'made', get: 'got', have: 'had', buy: 'bought', write: 'wrote', say: 'said', tell: 'told', give: 'gave', find: 'found', think: 'thought', leave: 'left', feel: 'felt', meet: 'met', do: 'did', is: 'was', are: 'were', am: 'was', goes: 'went', has: 'had', does: 'did', study: 'studied', visit: 'visited', watch: 'watched', play: 'played', talk: 'talked', call: 'called', finish: 'finished', start: 'started', learn: 'learned', work: 'worked', want: 'wanted', need: 'needed' };
  const cap = (m, w) => (m[0] === m[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w);
  PHRASES.push(
    [/\btheir (going to|trying to|not|gonna|still|always|never|really|very(?! (?:own|first|last|best|worst)\b)|here)\b(?!-)/gi, (m, w) => cap(m, `they're ${w}`), 'Did you mean "they\'re" (they are)?'],
    [/\b(am|is|are|was|were) agree\b/gi, (m, b) => ({ am: 'agree', is: 'agrees', are: 'agree', was: 'agreed', were: 'agreed' })[b.toLowerCase()], '"Agree" is already a verb: "I agree", not "I am agree".'],
    [/(^|[.!?]\s+)It (depend|seem|look|mean|need|make|take|work|help|show|give|sound|feel|happen|exist|remain|appear|become)\b(?!s)/g, (m, lead, v) => `${lead}It ${v}s`, 'With "it", the verb takes -s.'],
    [/\b(childrens|mens|womens|feets|teeths|mices|sheeps|moneys|researchs|vocabularys|evidences)\b(?!')/gi, (m) => cap(m, ({ childrens: 'children', mens: 'men', womens: 'women', peoples: 'people', feets: 'feet', teeths: 'teeth', mices: 'mice', sheeps: 'sheep', stuffs: 'stuff', moneys: 'money', researchs: 'research', vocabularys: 'vocabulary', evidences: 'evidence', staffs: 'staff' })[m.toLowerCase()]), 'This word is already plural, or has no plural.'],
    [/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|\d+) (cat|dog|car|house|hour|minute|week|month|time|test|paper|source|article|study|point|part|step|kind|type|group|member|brother|sister|kid|girl|boy|apple|cup|dollar|mile|job|game|movie|song|photo|picture|course|grade|teacher|student|book|friend|year|day|class|page|word)\b(?=\s*(?:[.,;:!?]|$)|\s(?:are|were|have|in|on|at|of|who|and|or|but|for|from|with|can|will|ago|later|old)\b)/gi, (m, a, n) => (/^(one|1)$/i.test(a) ? m : `${a} ${n === 'study' ? 'studies' : /(s|x|ch|sh)$/.test(n) ? n + 'es' : n + 's'}`), 'After a number bigger than one, use the plural.'],
    [/\b(I|he|she|we|they|you) (go|goes|come|see|eat|take|make|get|have|has|buy|write|say|tell|give|find|think|leave|feel|meet|do|does|study|visit|watch|play|talk|call|finish|start|learn|work|want|need) ((?:(?!(?:to|what|that|who|which|if|when|because|and|but|or|will|would|can|could|did|I|you|he|she|we|they|it)\b)[\w'’-]+ ){0,4}?)(?<!\b(?:from|since|until|before|after|of|about|than|as|like|by|for) )(yesterday|last (?:night|week|month|year|summer|semester|weekend)|(?:two|three|four|five|a few|many|\d+) (?:days|weeks|months|years|hours|minutes) ago)\b/gi, (m, s, v, mid, when) => `${s} ${YPAST[v.toLowerCase()] || v} ${mid}${when}`, 'This already happened ("yesterday", "last…", "…ago"), so use the past form.', 'style'],
    [/\b(more|most) (better|worse|easier|harder|bigger|smaller|faster|slower|older|younger|happier|cheaper|nicer|best|worst|easiest|biggest)\b/gi, (m, a, w) => w, 'One comparing word is enough.'],
    [/\b(explain|suggest|recommend|describe) (me|him|her|us|them) (the|a|an|that|how|what|why|to)\b/gi, (m, v, p, n) => (/^(that|how|what|why|to)$/i.test(n) ? `${v} to ${p} ${n}` : `${v} ${n}`), 'After this verb the person needs "to" (explain to me), or is left out.'],
    [/\b(a|an) (informations?|advices?|homeworks?|furnitures?|equipments?|research|evidence|luggage|feedback)\b(?=\s*(?:[.,;:!?]|$)|\s(?:is|was|on|about|in|for|that|which|to|from|and|of|he|she|they|we|I)\b)/gi, (m, a, n) => `some ${n.replace(/s$/, '')}`, 'This word cannot take "a/an". Use "some", or "a piece of".'],
    [/\b(enjoy|finish|avoid|keep|mind|practice|practise|consider|suggest|miss) to (\w+)\b/gi, (m, v, w) => `${v} ${/e$/.test(w) && !/ee$/.test(w) ? w.slice(0, -1) : w}ing`, 'After this verb, use the -ing form.'],
    [/\b(want|wants|wanted|decide|decided|hope|hoped|refuse|refused|promise|promised) (going|doing|making|taking|getting|seeing|being|having|coming|writing|reading|studying|working|learning|speaking)\b/gi, (m, v, w) => `${v} to ${({ going: 'go', doing: 'do', making: 'make', taking: 'take', getting: 'get', seeing: 'see', being: 'be', having: 'have', coming: 'come', writing: 'write', reading: 'read', studying: 'study', working: 'work', learning: 'learn', speaking: 'speak' })[w.toLowerCase()]}`, 'After this verb, use "to" + the plain verb.'],
  );
  // ---- 2.11: words that sound alike, and which verb goes with which subject ----
  // Most of these need to know that a new clause starts here ("you was" is wrong, "the man behind you was" is not),
  // so they share a few look-behind pieces. They run before the typo list, so "she dont" gets "doesn't", not "don't".
  const START = String.raw`^\s*|[.!?]["')”]*\s+|\n\s*|["“(]|(?:^|[.!?]\s+)and\s+`;
  const JOIN = String.raw`\b(?:but|so|because|if|when|while|although|though|whether|where|why|how|that|unless|until|once|maybe|yesterday|sometimes|and then)\s+`;
  const SAYS = String.raw`\b(?:think|thinks|thought|guess|hope|hopes|said|says|say|sure|glad)\s+`;
  const COMMA = String.raw`[,;:]\s+(?:(?:and|but|so|then)\s+)?`;
  const re = (s) => new RegExp(s, 'gi');
  const first = (s) => re(`(?<=${START})${s}`);                               // the sentence starts here
  const lead = (s) => re(`(?<=${START}|${JOIN}|${SAYS})${s}`);                // … or a joining word or "I think" comes first
  const clause = (s) => re(`(?<=${START}|${JOIN}|${COMMA})${s}`);             // … or a comma
  const clauseSay = (s) => re(`(?<=${START}|${JOIN}|${COMMA}|${SAYS})${s}`);  // … or either
  const END = String.raw`(?=\s*(?:[.,;:!?]|$))`;
  // "Their going home early was a surprise" is correct, so a later main verb calls the -ing rules off
  const NO_MAIN = String.raw`(?![^.!?\n]*\b(?:is|was|were|surprised|upset|made|makes|means|meant|helped|caused)\b)`;
  const ADJ = 'late|early|wrong|crazy|funny|beautiful|sick|tired|hungry|busy|happy|sad|ready|lucky|lost|bored|angry|afraid|nice|mean|smart|silly|rude|kind|welcome|invited|amazing|awesome|correct|sure|done';
  const AFTER_ADJ = String.raw`(?=\s*(?:[.;!?]|$)|\s(?:to|for|about|with|that|if|when|because|today|tonight|now|again|than)\b)`;
  const DOING = String.raw`(?:trying to|gonna|supposed to|about to|going(?! rate)|(?:coming|getting|making|doing|looking|talking|leaving|taking|playing|having|asking|being) (?:to|too|the|a|an|my|his|her|our|it|this|that|me|us|him|them|home|back|out|over|away|with|for|at|about|forward|better|worse|old|late|closer|well|great|good|fine|fun|so|very|silly|rude|mean|nice|here|there|now|soon|tomorrow|tonight|today)\b)`;
  const WHOLE = String.raw`(?!-|'|\s+\w+ing\b|\s+smart\b)`;                   // not "you're house hunting"
  const DO = 'go|be|do|see|get|make|eat|buy|play|say|tell|know|help|learn|read|write|leave|come|take|use|find|work|sleep|talk|meet|give|try|stay|win|watch|visit|think|ask|keep|finish|start|stop|call|run|walk|pay|have';
  const NOM = { me: 'I', him: 'he', her: 'she', us: 'we', them: 'they' };
  const MANY = { was: 'were', is: 'are', am: 'are', has: 'have', goes: 'go', does: 'do', likes: 'like', wants: 'want', needs: 'need', loves: 'love', "doesn't": "don't", doesnt: "don't", dont: "don't", "wasn't": "weren't", wasnt: "weren't", "isn't": "aren't", isnt: "aren't", "hasn't": "haven't", hasnt: "haven't" };
  const VERB = Object.keys(MANY).join('|') + "|were|are|have|had|went|go|did|do|don't|didn't|aren't|weren't|haven't|will|can|can't|could|would|should|like|love|want|wanted|need|needed|saw|got|get|ran|came|used|played|made|met|watched|talked|live|lived|work|worked";
  const many = (v) => MANY[v.toLowerCase()] || v;
  const pair = (m, a, b, v) => {
    const A = NOM[a.toLowerCase()] || a, B = NOM[b.toLowerCase()] || b;
    return (A === 'I' ? `${B} and I` : `${A} and ${B}`) + ' ' + many(v);
  };
  const DOESNT = 'Use "doesn\'t" with he, she and it.', YOURE = 'Did you mean "you\'re" (you are)?', ITS = 'Did you mean "it\'s" (it is / it has)?', THEYRE = 'Did you mean "they\'re" (they are)?', THERE = 'Did you mean "there"?';
  const THAN = 'Use "than" for comparisons.', TOO = 'Did you mean "too" (more than enough)?', TO = 'Did you mean "to"? "Too" means "also" or "more than enough".', SUBJ = 'As the subject, use I, he, she, we or they.';
  const ONE = String.raw`(?=\s+(?:(?:not|really|just|only|such|still)\s+)?(?:a|an|one|another)\b|\s+(?:the|my|our|your|his|her|their)\s+(?:\w+\s+)?(?!people|children|men|women)\w*[^s\W]\s*(?:[.,!?]|$))`;
  const CLEAR = [
    // their / there / they're
    [clauseSay(String.raw`their (${DOING})${NO_MAIN}`), (m, w) => `they're ${w}`, THEYRE],
    [clauseSay(String.raw`there (${DOING})${NO_MAIN}`), (m, w) => `they're ${w}`, THEYRE],
    [clauseSay(String.raw`(?:their|there) (${ADJ})${AFTER_ADJ}`), (m, w) => `they're ${w}`, THEYRE],
    [clauseSay(String.raw`there (so (?!many|much|few|little)\w+|not (?!be\b|being\b|a\b|an\b|any\b|enough\b|much\b|many\b)\w+)${END}`), (m, w) => `they're ${w}`, THEYRE],
    [re(String.raw`\bthey're (is|are|was|were|isn't|aren't|wasn't|weren't)\b`), (m, w) => `there ${w}`, THERE],
    [re(String.raw`\btheir (isn't|aren't|wasn't|weren't|has been|have been|seems to)\b`), (m, w) => `there ${w}`, THERE],
    [re(String.raw`\btheir's (?=(?:a|an|no|nothing|some|something|always|only)\b)`), "there's ", 'Did you mean "there\'s" (there is)?'],
    [re(String.raw`\btheir's\b`), 'theirs', '"Theirs" has no apostrophe.'],
    [re(String.raw`\b(over|out|up|down|go|goes|went|been|get|got|live|lives|lived|is|are|was|were) their${END}`), (m, w) => `${w} there`, 'Did you mean "there" (that place)?'],
    [re(String.raw`(?<!\b(?:is|are|was|were|will|be|been|being|has|have|had|isn't|aren't|wasn't|weren't|seem|seems|go|went|live|lives|lived|out|over|up|down|from|put|found|saw|met|made) )\bthere (house|car|own|names?|friends?|parents?|children|kids?|homework|books?|ideas?|opinions?|family|teachers?|phones?|rooms?|mother|father|country|language|culture)\b${WHOLE}`), (m, w) => `their ${w}`, 'Did you mean "their" (belonging to them)?'],
    [re(String.raw`\bthey're (house|car|own|name|homework|opinion|phone|room|mother|father|country|culture)\b${WHOLE}`), (m, w) => `their ${w}`, 'Did you mean "their" (belonging to them)?'],
    // your / you're
    [clauseSay(String.raw`your (${DOING})${NO_MAIN}`), (m, w) => `you're ${w}`, YOURE],
    [clauseSay(String.raw`your (${ADJ})${AFTER_ADJ}`), (m, w) => `you're ${w}`, YOURE],
    [clauseSay(String.raw`your (right)(?=\s*(?:[.,!?]|$)|\s(?:about|that|when|if)\b)`), (m, w) => `you're ${w}`, YOURE],
    [re(String.raw`(?<!\b(?:for|of|from|with|by|like|mind|appreciate) )\byour (welcome(?=\s*(?:[.,!?]|$)|\s(?:to|any)\b)|the (?:best|one|only|worst)|(?:so|not)(?!-| being\b)|very(?= \w+\s*(?:[.,;!?]|$))(?! (?:own|first|last|best|worst|heart|soul|eyes|core)\b)|going to(?! rate)|invited to)\b`), (m, w) => `you're ${w}`, YOURE],
    [re(String.raw`\byou're (own|house|car|name|phone|homework|job|room|email|address|opinion|idea|fault|turn|essay|computer|hair|mom|brother|sister|dog|cat|book)\b${WHOLE}`), (m, w) => `your ${w}`, 'Did you mean "your" (belonging to you)?'],
    // its / it's
    [re(String.raw`\bits (a|an|the|been|not(?!-)|so(?!-)|okay|ok|my|your|our|raining|snowing|too|gonna|going(?! rate))\b`), (m, w) => `it's ${w}`, ITS],
    [re(String.raw`(?<!\b(?:gave|give|gives|giving|given) )\bits (all)\b`), (m, w) => `it's ${w}`, ITS],
    [re(String.raw`(?<!\b(?:in|of|for|by|at|before|with|spent|spends|had) )\bits (time)(?=\s(?:to|for|we|you|I|that)\b|\s*[.!?])`), (m, w) => `it's ${w}`, ITS],
    [clauseSay(String.raw`its (just|like|because|supposed to|about (?:to|time))\b(?! deserts)`), (m, w) => `it's ${w}`, ITS],
    [clauseSay(String.raw`its (very(?! (?:own|first|last|best|worst|nature|existence|core|heart|essence|name|end)\b) \w+|(?:really )?(?:cold|hot|warm|dark|important|easy|hard|difficult|possible|impossible|true|great|good|bad|nice|better|fun|funny|late|early|clear|sad|over|broken|ready))(?=\s*(?:[.,;!?]|$)|\s(?:to|that|for|outside|today|tonight|here|there|when|if|because|now)\b)`), (m, w) => `it's ${w}`, ITS],
    [re(String.raw`\b(of|with|in|on|from|into|under|by|at|for|through|around|inside|wagged|wagging|lost|has|shook|opened|broke|hurt|licked|licking|changed|like|likes|know|knows) it's (tail|wings?|paws?|nest|fur|beak|roots|leaves|leaf|lid|surface|name|colou?r|size|shape|value|purpose|owner|cage|tongue|mouth|eyes?|ears?|head|legs?|feet|way|place|history|beauty|price|users|contents)\b(?! that\b)`), (m, a, w) => `${a} its ${w}`, 'Use "its" (no apostrophe) for possession.'],
    // to / too / two
    [re(String.raw`(?<=\b(?:go|goes|going|went|gone|come|comes|coming|came|drive|drove|driving|walk|walked|walking|run|ran|running|moved|moving|back|over|listen|listened|listening|talk|talked|talking|spoke|speaking|according|next|close|closer|belongs?|due|similar|attention|access|sent|return|returned|returning) )too (the|a|my|your|his|her|our|their|this|that|school|work|bed|church|town|college|me|him|them|us)\b(?! (?:next|other|last|first|same|day|night|week|year|morning)\b)`), (m, w) => `to ${w}`, TO],
    [re(String.raw`(?<=\b(?:want|wants|wanted|need|needs|needed|have|has|had|try|tries|tried|trying|going|able|used|ought|got|supposed|like|likes|love|loves|decided|hope|hoping|how|ready) )too (${DO})\b`), (m, w) => `to ${w}`, TO],
    [re(String.raw`\b(go|goes|going|went|came|coming) two (the|school|bed|church|my|your|his|her|our|their)\b`), (m, a, w) => `${a} to ${w}`, 'Did you mean "to"? "Two" is the number.'],
    [first(String.raw`(I|we|they|you|he|she) (have|has|had) too? (brothers|sisters|cats|dogs|kids|children|sons|daughters|cars)\b`), (m, a, v, w) => `${a} ${v} two ${w}`, 'Did you mean the number "two"?'],
    [re(String.raw`\b(have|has|had|there's|there is|there are|there was|there were|ate|eat|eating|drank|spent|spend|is|was|way|far|not|took|takes|cost|costs) to (much|many)\b(?! (?:a|an|of)\b)`), (m, a, w) => `${a} too ${w}`, TOO],
    [re(String.raw`\b(am|is|are|was|were|been|it's|that's|he's|she's|I'm|you're|we're|they're|way|far|got|gets|getting|became|feels?|felt|seems?|looks?) to (late|early|big|small|long|short|hard|easy|hot|cold|loud|expensive|tired|busy|young|old|heavy|difficult|dangerous|sick)(?=\s*(?:[.,;!?]|$)|\s(?:to|for|now|today|here|outside)\b)`), (m, a, w) => `${a} too ${w}`, TOO],
    [re(String.raw`\b(it's|that's|he's|she's|you're|way|far) to (fast|slow)\b`), (m, a, w) => `${a} too ${w}`, TOO],
    [re(String.raw`\b(wait|waited|waiting|stayed|took|takes|arrived|came) to (long|late|early)\b${END}`), (m, a, w) => `${a} too ${w}`, TOO],
    [re(String.raw`\bto good to be true\b`), 'too good to be true', TOO],
    [first(String.raw`me to${END}`), 'me too', 'Did you mean "too" (as well)?'],
    [re(String.raw`\b(love|loves|miss|misses|with|for) (me|you|us|him|her|them) to(?=\s*(?:[.!?,]|$))`), (m, a, b) => `${a} ${b} too`, 'Did you mean "too" (as well)?'],
    // then / than
    [re(String.raw`\brather then\b`), 'rather than', THAN],
    [re(String.raw`\b(more|less|better|worse|bigger|smaller|greater|other|faster|slower|higher|lower|older|younger|easier|harder|larger|stronger|weaker|cheaper|nicer|taller|shorter|longer|smarter|happier|richer|hotter|colder|warmer|heavier|lighter|sooner|later|fewer|(?:more|less) (?:expensive|important|interesting|likely|difficult|beautiful|useful|popular|often)) then(?=\s+(?:me|you|him|her|us|them|the|a|an|my|your|his|our|their|this|that|these|those|any|anything|anyone|ever|before|expected|usual|most|all|one|two|three|\d+)\b|\s+(?:I|he|she|it|we|they) (?:am|is|are|was|were|do|does|did|can|could|had|have|has|thought|expected|used|would|ever)\b)`), (m, w) => `${w} than`, THAN],
    [re(String.raw`\bdifferent then(?=\s+(?:the|a|an|my|your|his|her|our|their|what|me|you|him|us|them|mine|yours|others?)\b)`), 'different from', 'The phrase is "different from".'],
    [re(String.raw`(?<=\bif [^.!?,\n]{3,80}, )than(?=\s(?:I|you|he|she|it|we|they|the)\b)`), 'then', 'Use "then" for what happens next; "than" is for comparing.'],
    // me and him was …
    [lead(String.raw`(me|him|her|us|them|you) and (?!(?:his|hers|mine|theirs|yours|that|this|it|then|now|all)\b)((?:my )?[a-z]+) (${VERB})\b(?!')`), pair, SUBJ],
    [new RegExp(`(?<=${START})([A-Z][a-z]+|[Mm]y [a-z]+) and (me|him|her|us|them) (${VERB})\\b(?!')`, 'g'), (m, a, b, v) => `${a} and ${NOM[b]} ${many(v)}`, SUBJ],
    [first(String.raw`(him|her) (is|was|has|doesn't|isn't|wasn't)\b`), (m, a, v) => `${NOM[a.toLowerCase()]} ${v}`, SUBJ],
    [first(String.raw`(them|us) (is|was|has|are|were|have|don't|aren't|weren't)\b`), (m, a, v) => `${NOM[a.toLowerCase()]} ${many(v)}`, SUBJ],
    // he don't, we was …
    [re(String.raw`(?<!(?<![,;.!?])\s(?:and|or|nor) )\b(he|she) don'?t\b`), (m, w) => `${w} doesn't`, DOESNT],
    [clause(String.raw`(it) don'?t\b`), (m, w) => `${w} doesn't`, DOESNT],
    [re(String.raw`(?<!(?<![,;.!?])\s(?:and|or|nor) )\b(he|she) (are|aren'?t)\b`), (m, w, v) => `${w} ${/t$/i.test(v) ? "isn't" : 'is'}`, 'Use "is" with he, she and it.'],
    [clause(String.raw`(it) (are|aren'?t)\b`), (m, w, v) => `${w} ${/t$/i.test(v) ? "isn't" : 'is'}`, 'Use "is" with he, she and it.'],
    [clause(String.raw`(?<!\bthat )(he|she|it) have\b`), (m, w) => `${w} has`, 'Use "has" with he, she and it.'],
    [first(String.raw`(he|she|it) (were|weren'?t)\b(?! (?:it|not for|to)\b)`), (m, w, v) => `${w} ${/t$/i.test(v) ? "wasn't" : 'was'}`, 'Use "was" with he, she and it.'],
    [re(String.raw`\b(we|they) (doesn'?t|wasn'?t|was|is|has)\b`), (m, w, v) => `${w} ${many(v)}`, 'Use a plural verb with we and they: were, are, have, don\'t.'],
    [clauseSay(String.raw`(you) (doesn'?t|wasn'?t|was|is|has)\b`), (m, w, v) => `${w} ${many(v)}`, 'With "you", use were, are, have or don\'t.'],
    [clauseSay(String.raw`(I|we|they|you) does(?= not\b)`), (m, w) => `${w} do`, 'Use "do" here.'],
    [/(?<![A-Z]\w+ )\bI doesn'?t\b/g, "I don't", 'Use "don\'t" with "I".'],
    [new RegExp(`(?<=${START}|${JOIN}|${COMMA}|${SAYS})I (is|are|has)\\b`, 'g'), (m, v) => `I ${v === 'has' ? 'have' : 'am'}`, 'Check the verb after "I".'],
    [new RegExp(`(?<=${START}|[,;]\\s+|\\b(?:when|because|while|where|but|so)\\s+)I were\\b`, 'g'), 'I was', 'Check the verb after "I".'],
    [clause(String.raw`(?<!\b(?:that|if|though) )(everyone|everybody|someone|somebody|nobody|each of them|anyone|anybody) (are|were|have)\b`), (m, a, b) => `${a} ${({ are: 'is', were: 'was', have: 'has' })[b.toLowerCase()]}`, 'These words take a singular verb.'],
    // this are, these is
    [clause(String.raw`(?<!\b(?:if|though|that) )(this|that) (are|were)${ONE}`), (m, a, b) => `${a} ${b.toLowerCase() === 'are' ? 'is' : 'was'}`, 'One thing follows, so use "is" (or "was").'],
    [clause(String.raw`(?<!\b(?:if|though|that) )(this) (are|were)\b`), (m, a, b) => [`these ${b}`, `this ${b.toLowerCase() === 'are' ? 'is' : 'was'}`], '"This" is for one thing; use "these" for more than one.'],
    [new RegExp(`(?<=${START})That are\\b`, 'g'), () => ['those are', 'that is'], '"That" is for one thing; use "those" for more than one.'],
    [clause(String.raw`(these|those) (is|was|isn'?t|wasn'?t|has|doesn'?t)\b(?!-)`), (m, a, b) => `${a} ${many(b)}`, 'Use a plural verb with "these" and "those".'],
  ];
  Object.assign(TYPOS, { hes: "he's", shes: "she's", hadnt: "hadn't", mustnt: "mustn't", wheres: "where's", whos: "who's" });
  // tips for essays and papers; only shown when "Formal writing tips" is ticked
  const FORMAL = [
    [/\b(do|does|did|is|are|was|were|have|has|had|would|should|could|must)n't\b/gi, (m, a) => `${a} not`, 'Formal writing usually spells this out.'],
    [/\bcan't\b/gi, 'cannot', 'Formal writing usually spells this out.'], [/\bwon't\b/gi, 'will not', 'Formal writing usually spells this out.'],
    [/\b(it|that|there|he|she|what|who)'s\b/gi, null, 'Formal writing usually spells this out ("is" or "has").'],
    [/\b(I)'m\b/g, 'I am', 'Formal writing usually spells this out.'], [/\b(we|they|you)'re\b/gi, (m, a) => `${a} are`, 'Formal writing usually spells this out.'],
    [/\b(I|we|they|you)'ve\b/gi, (m, a) => `${a} have`, 'Formal writing usually spells this out.'], [/\b(I|we|they|you|he|she|it)'ll\b/gi, (m, a) => `${a} will`, 'Formal writing usually spells this out.'],
    [/\ba lot of\b/gi, ['many', 'much'], 'A more exact word reads better in formal writing.'], [/\blots of\b/gi, ['many', 'much'], 'A more exact word reads better in formal writing.'],
    [/\b(gonna|wanna|gotta|kinda|sorta)\b/gi, (m) => ({ gonna: 'going to', wanna: 'want to', gotta: 'have to', kinda: 'somewhat', sorta: 'somewhat' })[m.toLowerCase()], 'This is spoken English; write it out.'],
    [/\bkids\b/gi, 'children', '"Children" is the formal word.'],
    [/(^|[.!?]\s+)(And|But|So) (?=[A-Za-z])/g, null, 'Formal writing rarely starts a sentence with "And", "But" or "So".'],
    [/\b(stuff|things)\b/gi, null, 'Vague word: say what it is.'],
    [/\betc\.?(?=\s|$)/gi, null, 'In formal writing, finish the list or write "and so on".'],
  ];

  // lang: the document's language. The English rules only run for English (or when no language is set).
  function check(text, lang, opts) {
    const out = [];
    const english = !lang || /^en\b/i.test(lang);
    const add = (start, end, msg, fix, kind = 'grammar') => {
      if (out.some((o) => start < o.end && end > o.start)) return;
      out.push({ start, end, msg, fix: fix == null ? [] : [].concat(fix), kind });
    };
    if (!text || !text.trim()) return out;

    // curly apostrophes count as straight ones while the word rules look (same length, so positions still fit)
    const plain = text.replace(/’/g, "'"), curl = (f) => (plain !== text && f ? f.replace(/'/g, '’') : f);
    const run = (rules) => {
      for (const [re, rep, msg, kind] of rules) {
        re.lastIndex = 0;
        for (const m of plain.matchAll(re)) {
          const fix = typeof rep === 'function' ? rep(...m) : rep;
          if (fix === m[0]) continue;
          add(m.index, m.index + m[0].length, msg, Array.isArray(fix) ? fix.map((f) => curl(keepCase(m[0], f))) : curl(keepCase(m[0], fix)), kind || 'grammar');
        }
      }
    };
    if (english) {
    run(CLEAR);
    // common typos, and short forms that lost their apostrophe
    for (const m of text.matchAll(/[A-Za-z]+/g)) {
      const w = m[0], k = w.toLowerCase(), fix = Object.hasOwn(TYPOS, k) ? TYPOS[k] : null;   // (own entries only: "constructor" is a word too)
      if (!fix) continue;
      if (!fix.includes("'")) { add(m.index, m.index + w.length, `Possible spelling mistake: "${w}".`, keepCase(w, fix), 'spelling'); continue; }
      if (w === 'IM' || (/^(wont|cant)$/i.test(w) && /\b(is|are|was|were|as|a|the|of|his|her|their|its)\s+$/i.test(text.slice(Math.max(0, m.index - 8), m.index)))) continue;   // "as he was wont to do"
      add(m.index, m.index + w.length, `"${w}" needs an apostrophe: "${keepCase(w, fix)}".`, curl(keepCase(w, fix)));
    }
    }
    // repeated words
    for (const m of text.matchAll(/\b([A-Za-z']+)(\s+)\1\b/gi)) {
      const w = m[1].toLowerCase();
      if (['had', 'that', 'is', 'bye', 'no', 'ha', 'so', 'very', 'really', 'knock', 'go', 'yeah'].includes(w)) continue;
      add(m.index, m.index + m[0].length, `"${m[1]}" is repeated.`, m[1]);
    }
    // phrases
    if (english) run(PHRASES);
    // formal-writing tips, when asked for
    if (english && opts && opts.formal) for (const [re, rep, msg] of FORMAL) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const lead = (re.source.startsWith('(^|') && m[1]) ? m[1].length : 0;
        let fix = typeof rep === 'function' ? rep(...m) : rep;
        if (Array.isArray(fix)) fix = fix.map((f) => keepCase(m[0], f)); else if (fix != null) fix = keepCase(m[0], fix);
        const end = rep == null && lead ? m.index + lead + m[2].length : m.index + m[0].length;
        add(m.index + (rep == null ? lead : 0), end, msg, fix, 'style');
      }
    }
    // a / an
    if (english) for (const m of text.matchAll(/\b(a|an)\s+([A-Za-z0-9][\w'-]*)/gi)) {
      const art = m[1], word = m[2], wantsAn = vowelSound(word);
      if (art.toLowerCase() === 'a' && wantsAn) add(m.index, m.index + art.length, `Use "an" before "${word}".`, keepCase(art, 'an'));
      if (art.toLowerCase() === 'an' && !wantsAn) add(m.index, m.index + art.length, `Use "a" before "${word}".`, keepCase(art, 'a'));
    }
    // lone lowercase "i"
    if (english) for (const m of text.matchAll(/(^|[\s"(])(i)(?=$|[\s'’,.!?;:])/g)) {
      const at = m.index + m[1].length;
      add(at, at + 1, 'The word "I" is always a capital letter.', 'I');
    }
    // capital letter after a full stop / ? / !
    for (const m of text.matchAll(/([.!?])(\s+)([a-z])/g)) {
      const before = text.slice(Math.max(0, m.index - 8), m.index + 1);
      if (ABBR.test(before) || /\.\.$/.test(before) || /\d\.$/.test(before) || /[a-z0-9-]+\.[a-z]{2,}$/i.test(before + m[3])) continue;
      const at = m.index + 1 + m[2].length;
      add(at, at + 1, 'Start a new sentence with a capital letter.', m[3].toUpperCase());
    }
    // first letter of a paragraph that reads like a sentence (has a full stop)
    for (const m of text.matchAll(/(^|\n)([a-z])(?=[^\n]*[a-z][.!?](\s|$))/g)) {
      const at = m.index + m[1].length;
      if (/^(i\.e|e\.g|www|http)/.test(text.slice(at, at + 4))) continue;
      add(at, at + 1, 'Start a sentence with a capital letter.', m[2].toUpperCase());
    }
    // spacing
    for (const m of text.matchAll(/(\S)( {2,})(?=\S)/g)) add(m.index + 1, m.index + 1 + m[2].length, 'Extra spaces.', ' ', 'style');
    for (const m of text.matchAll(/(\w)(\s+)([,.;:!?])(?=\s|$)/g)) add(m.index + 1, m.index + 1 + m[2].length, 'No space before punctuation.', '', 'style');
    for (const m of text.matchAll(/([a-z]{2,})([,;])([A-Za-z])/g)) add(m.index + m[1].length, m.index + m[1].length + 1, 'Add a space after the punctuation.', m[2] + ' ', 'style');
    for (const m of text.matchAll(/([a-z]{3,})([.!?])([A-Z][a-z])/g)) add(m.index + m[1].length, m.index + m[1].length + 1, 'Add a space after the full stop.', m[2] + ' ', 'style');

    for (const m of text.matchAll(/([,;:])\1+/g)) add(m.index, m.index + m[0].length, 'Doubled punctuation.', m[1], 'style');
    // brackets and double quotes that never close (or never opened)
    {
      const stack = [];
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '(' || c === '[' || c === '“') stack.push(i);
        else if (c === ')' || c === ']' || c === '”') { const o = stack.length ? text[stack[stack.length - 1]] : ''; if ((c === ')' && o === '(') || (c === ']' && o === '[') || (c === '”' && o === '“')) stack.pop(); else add(i, i + 1, 'This closing mark has no opening partner.', null, 'style'); }
      }
      for (const i of stack) add(i, i + 1, 'This opening mark is never closed.', null, 'style');
    }
    // a paragraph of several sentences that stops without a full stop
    {
      const t = text.replace(/\s+$/, '');
      if (t.length > 60 && /[.!?]\s+\S/.test(t) && /[A-Za-z0-9]$/.test(t) && !/\n/.test(t)) add(t.length - 1, t.length, 'This paragraph ends without a full stop.', t[t.length - 1] + '.', 'style');
    }

    // very long sentences are hard to read
    for (const m of text.matchAll(/[^.!?\n]+[.!?]?/g)) {
      const words = m[0].trim().split(/\s+/).length;
      if (words > 45) { const lead = m[0].length - m[0].trimStart().length; add(m.index + lead, m.index + lead + m[0].trim().split(/\s+/).slice(0, 3).join(' ').length, `This sentence has ${words} words. Two shorter ones would be easier to read.`, null, 'style'); }
    }

    return out.sort((a, b) => a.start - b.start);
  }

  // Fix everything that has exactly one clear answer; returns the new text and how many were fixed.
  const fixAll = (text, issues) => {
    let n = 0;
    for (const i of issues.filter((x) => x.fix.length === 1 && x.kind !== 'style').sort((a, b) => b.start - a.start)) { text = text.slice(0, i.start) + i.fix[0] + text.slice(i.end); n++; }
    return { text, n };
  };

  // Simple facts about a piece of writing.
  const stats = (text) => {
    const words = (text.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
    const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) || []).length);
    const syll = (text.toLowerCase().match(/[aeiouy]+/g) || []).length;
    const ease = words ? Math.max(0, Math.min(100, Math.round(206.835 - 1.015 * (words / sentences) - 84.6 * (syll / words)))) : 0;
    return { words, sentences, perSentence: words ? Math.round(words / sentences) : 0, minutes: Math.max(1, Math.round(words / 220)), ease, level: !words ? '' : ease >= 80 ? 'Very easy to read' : ease >= 60 ? 'Easy to read' : ease >= 40 ? 'Fairly hard to read' : 'Hard to read' };
  };

  // apply one fix to a string
  const apply = (text, issue, fix) => text.slice(0, issue.start) + fix + text.slice(issue.end);

  return { check, apply, fixAll, stats, TYPOS };
})();
