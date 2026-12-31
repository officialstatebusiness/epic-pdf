'use strict';
// node tests/grammar/run.js [other grammar.js]   Checks EPIC's own grammar rules. No app, no page.
// Wrong sentences must be flagged with the expected first suggestion; correct ones must stay clean.
const fs = require('fs'), path = require('path'), vm = require('vm');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../web/js/grammar.js'));
const ctx = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });   // as strict as the app: no eval
vm.runInContext('var CC = {};\n' + fs.readFileSync(file, 'utf8'), ctx, { filename: file });
const G = ctx.CC.Grammar;

// [sentence, the sentence after taking the first suggestion of every grammar finding]
const WRONG = [
  ['Their going too the store.', "They're going to the store."],
  ['me and him was there.', 'he and I were there.'],
  ['She dont like it.', "She doesn't like it."],
  ['This are a test.', 'This is a test.'],
  ['Their late again.', "They're late again."],
  ['I think there trying to help.', "I think they're trying to help."],
  ['They lost there car keys.', 'They lost their car keys.'],
  ["They're is a problem.", 'There is a problem.'],
  ["Their isn't enough time.", "There isn't enough time."],
  ['Put it over their.', 'Put it over there.'],
  ["They forgot they're homework.", 'They forgot their homework.'],
  ['Your late for class.', "You're late for class."],
  ['I think your right.', "I think you're right."],
  ['Your making a mess.', "You're making a mess."],
  ["Is this you're phone?", 'Is this your phone?'],
  ['Its raining again.', "It's raining again."],
  ['We stayed in because its cold outside.', "We stayed in because it's cold outside."],
  ["The dog wagged it's tail.", 'The dog wagged its tail.'],
  ['I want too go home.', 'I want to go home.'],
  ['The soup is to hot.', 'The soup is too hot.'],
  ['There are to many cars here.', 'There are too many cars here.'],
  ['He went two the shop.', 'He went to the shop.'],
  ['I love you to.', 'I love you too.'],
  ['She is taller then me.', 'She is taller than me.'],
  ['It was more expensive then the other one.', 'It was more expensive than the other one.'],
  ['If it rains, than we will stay in.', 'If it rains, then we will stay in.'],
  ['I could of won.', 'I could have won.'],
  ['You should of called.', 'You should have called.'],
  ['He would of come.', 'He would have come.'],
  ['I dont know.', "I don't know."],
  ['We cant wait.', "We can't wait."],
  ['It wont work.', "It won't work."],
  ['That isnt fair.', "That isn't fair."],
  ['He doesnt care.', "He doesn't care."],
  ['They didnt come.', "They didn't come."],
  ['Im tired.', "I'm tired."],
  ['Ive finished.', "I've finished."],
  ["He don't know.", "He doesn't know."],
  ['She don’t know.', 'She doesn’t know.'],
  ['It dont matter.', "It doesn't matter."],
  ['We was late.', 'We were late.'],
  ['You was right.', 'You were right.'],
  ['They wasnt home.', "They weren't home."],
  ["I doesn't agree.", "I don't agree."],
  ["They doesn't agree.", "They don't agree."],
  ['Me and Tom went home.', 'Tom and I went home.'],
  ['Me and my friend was tired.', 'My friend and I were tired.'],
  ['My brother and me went home.', 'My brother and I went home.'],
  ['Him and her are married.', 'He and she are married.'],
  ['Them are mine.', 'They are mine.'],
  ['These is mine.', 'These are mine.'],
  ['Those was good.', 'Those were good.'],
  ['This are my best friend.', 'This is my best friend.'],
  ['This are the books.', 'These are the books.'],
  ['That are a problem.', 'That is a problem.'],
  ['She ate a apple.', 'She ate an apple.'],
  ['Its very cold.', "It's very cold."],
  ['Its time to go.', "It's time to go."],
  ['Your being silly.', "You're being silly."],
  ['There going to win.', "They're going to win."],
  ['It have a red door.', 'It has a red door.'],
  ['He is an good man.', 'He is a good man.'],
];
const RIGHT = `The constructor is a small part.
We found there friends for life.
Your late, great uncle sang.
I like your not saying a word.
Your going away party was fun.
Everyone I know has one.
Those has-beens left.
The files (see page two, etc.) that are here stay.
She came to many meetings.
Neither he nor she has it.
What does this have to do with that?
I demand that everyone have a vote.
Give him and her love.
Their dog is friendly.
They sold their very own house.
Their going home early was a surprise.
Their coming home late upset us.
Are there children in the park?
Is there homework tonight?
Is there going to be a party?
Are there going to be snacks?
There waiting for us was a small dog.
There is a cat over there.
There were too many people there.
It is vital that there not be a delay.
They're friends from school.
They're family.
They're going to their house over there.
The choice is his, hers or theirs.
I have too much to do.
She is too tired to go to work.
I want to go too.
Me too.
I spoke to many people about it.
Compared to many cities, ours is small.
It ranges from hot to cold.
The goal is to slow the spread.
The patient is to fast for twelve hours.
He had to fast before the test.
We have two dogs and two cats.
I like it too.
He came too the next day.
She is the person I introduced you to.
Where did he drive you to?
The cat licked its paw.
Its tail is long.
Its very long tail is white.
Its hard shell keeps it safe.
The team gave its all.
It was ahead of its time.
It's a good idea, and it's on its way.
It's been a long day.
It's color that matters most here.
Your dog is late for its dinner.
Raise your right hand.
Turn to your right.
Thank you for your warm welcome.
I read your welcome message.
Your amazing work made my day.
You have a right to your very own opinion.
Your being here means a lot.
Your late father was kind.
Defend your right to vote.
You're right about your car.
You're house hunting, so call me.
You're friends with her.
He was younger then.
Things were easier then.
We ate, and then we left.
She is older than he was then.
I would rather walk than drive.
If you want more, then ask.
Add more water, then stir.
If I were you, I would wait.
I wish I were taller.
If this were true, we would know.
If he were here, he would laugh.
My sister and I are twins.
You and I are late.
The man behind you was tall.
What I told you was true.
What I like about you is your smile.
Everyone who knows you doesn't worry.
People who use it don't complain.
Those who believe it don't need proof.
The parts of it are missing.
Does she have a car?
Did he have to go?
Does it have a name?
Does anyone have a pen?
I insist that he have a chair.
He and she are married.
Tom and she don't agree.
She doesn't mind, and they don't either.
He doesn't know, but I do.
We were there when it was dark.
She saw me and him.
He sat between me and him.
Between me and him was a wall.
Give it to him and her.
They invited me and my friend.
He told me and Tom to wait.
This is a test, and these are the answers.
People who do this are kind.
The people who did this were caught.
One of these is broken.
Each of those was sold.
The books that are here are mine.
We would of course be happy to help.
As he was wont to do, he slept.
World War I is over.
It took an hour to find a unicorn.
A university is an institution.
The dogs were hungry, weren't they?
Don't you like it?
You weren't there, were you?
I can't go, I won't go, and I don't care.`.split('\n');

const show = (l) => l.map((i) => `${i.msg} -> ${i.fix.join(' / ')}`).join(' | ');
let flagged = 0, clean = 0, missed = 0;
for (const [s, want] of WRONG) {
  const is = G.check(s, 'en').filter((i) => i.kind === 'grammar' && !/capital letter/.test(i.msg));
  const got = [...is].reverse().reduce((t, i) => (i.fix.length ? G.apply(t, i, i.fix[0]) : t), s);
  if (!is.length) missed++;
  if (got === want) flagged++; else console.log(`${is.length ? 'WRONG FIX' : 'MISSED   '}  ${s}\n           got: ${got}   ${show(is)}`);
}
for (const s of RIGHT) {
  const is = G.check(s, 'en');
  if (!is.length) clean++; else console.log(`FALSE ALARM ${s}\n           ${show(is)}`);
}
console.log(`\n${file}\nwrong sentences fixed as expected: ${flagged} of ${WRONG.length} (${missed} not flagged as grammar at all)\ncorrect sentences left alone: ${clean} of ${RIGHT.length}`);
process.exitCode = flagged === WRONG.length && clean === RIGHT.length ? 0 : 1;
