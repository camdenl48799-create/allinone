/*
 * Makes practice conversations for ONE-1 using Bob's own built-in brain
 * (Offline Lite). This way ONE-1 learns Bob's personality from ALLINONE's own
 * code, with no outside AI involved.
 *
 * The assistant's name is written as <|name|>, so ONE-1 uses whatever name the
 * person picks in the app.
 *
 * Usage: node one/make_chats.js [count] > one/data/chats.jsonl
 */
'use strict';

global.window = global;
global.localStorage = {
  _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; }, get length() { return Object.keys(this._d).length; },
  key(i) { return Object.keys(this._d)[i] ?? null; }
};
const path = require('path');
for (const f of ['config', 'engine-catalog', 'storage', 'safety', 'brain', 'modules', 'smalltalk']) {
  require(path.join(__dirname, '..', 'js', f + '.js'));
}
const { brain } = global.ALLINONE;

// Skills ONE-1 should learn from. Exact tools (math, time, dice, games with
// hidden answers) stay with the built-in brain, and "I don't know" replies
// are left out so ONE-1 doesn't learn to dodge questions.
const SKIP = /^(fallback|math|math\.|time|date|smalltalk\.(coin|dice|random|rps|riddle|pending|wyr|myname|whoami|rename))/;

const pick = (a) => a[Math.floor(Math.random() * a.length)];

const SINGLE = [
  'hi', 'hello', 'hey', 'yo', 'sup', 'good morning', 'good evening', "what's up", 'hiya', 'howdy',
  'how are you', 'how are you?', 'you good?', "how's it going",
  'how are u doing', 'how you doing?', 'hru', 'how r u', "how's your day?", 'how have you been?', 'u good?', 'wbu',
  "you could've said good or bad", 'just say good or bad', 'answer the question', 'i asked how you are',
  'thanks', 'thank you', 'thx', 'appreciate it', 'bye', 'goodbye', 'see ya', 'good night', 'later',
  'tell me a joke', 'make me laugh', 'say something funny', 'joke please', 'got any jokes?',
  'who are you?', 'what are you', "what's your name?", 'are you a robot?', 'are you human?', 'are you real?',
  'who is bob?', 'are you chatgpt?', 'who made you?', 'what can you do?', 'help', 'what are you good at?',
  "i'm bored", 'im so bored', 'entertain me', 'what should i do?', 'surprise me',
  "you're awesome", "you're so smart", 'good job', 'you rock', "you're funny", 'nice one', 'i like you',
  "you're dumb", 'you suck', 'bad bot', "you're annoying", "you're useless",
  'how old are you?', 'do you have feelings?', 'do you sleep?', 'do you eat?', 'are you happy?', 'do you dream?',
  "what's your favorite color?", "what's your favorite food?", "what's your favorite game?", "what's your favorite animal?",
  "what's your favorite number?", "what's your favorite movie?", "what's your favorite sport?", "what's your favorite shape?",
  'wyd', 'what are you doing?', 'what are you up to', 'hbu',
  'haha', 'lol', 'lmao', 'hahaha', 'hehe', 'xd', 'muhahaha', 'mwahahaha', 'bwahaha',
  'ok', 'cool', 'nice', 'wow', 'bruh', 'omg', 'hmm', 'oof', 'yay', 'i see', 'got it', 'interesting',
  "i'm sad", "i'm feeling stressed", 'i feel lonely', "i'm worried about a test", "i'm exhausted",
  'meh', "i'm good", "i'm fine thanks", "i'm doing great", 'not bad', 'pretty good wbu',
  'tell me about space', 'i love music', 'tips for studying', 'i like cooking', 'i have a dog', 'any movie ideas?',
  'i play basketball', 'what should i read?', 'i like to draw', 'tell me about planets', 'i have a cat',
  'what is html?', 'how does css work?', 'teach me javascript', 'how do i debug my code?', 'i need coding help',
  'roblox studio tips', 'how do i script in roblox?', 'give me a roblox game idea', 'how do i use luau?',
  'game dev tips', 'how do i make a game?', 'unity or godot?', 'what are game mechanics?',
  'give me a game idea', 'help me name my character', 'story ideas please', 'brainstorm a project with me',
  'what is allinone?', 'is allinone free?', 'how does allinone work?', "what's the weather?",
  'asdfghjkl', 'jkjkjkjk', 'qwerty',
  'i like minecraft', 'i love pizza', 'i hate homework', 'i want a puppy', 'i built a house in minecraft',
  'i made a game', 'i finished my project', 'i wanna learn to code', 'my dog is fluffy', 'my game is almost done',
  'tell me more', 'go on', '👍', '😂', '😢', '🔥', '🤔', '😈', '❤️', '👋'
];

// Little conversations so ONE-1 learns follow-ups.
const FLOWS = [
  ['tell me a joke', 'what?'], ['tell me a joke', 'haha', 'yes'], ['tell me a joke', 'lol'], ['joke please', 'i dont get it'],
  ['hi', 'what'], ['hi', 'how are you?', "i'm good wbu"], ['hey', 'wyd'], ['hello', 'who are you?', 'cool'],
  ['how are you', 'meh'], ['how are you', 'good'], ['how are u doing', 'you couldve just said good'], ['hru', 'nice'], ["i'm bored", 'tell me a joke', 'haha'],
  ['who are you?', 'who is bob?'], ['what can you do?', 'cool'], ['muhahaha', 'lol'], ['hi', 'muhahahaha'],
  ['tell me about space', 'tell me more'], ['i like music', 'go on'], ['roblox studio tips', 'thanks'],
  ["you're awesome", 'haha'], ['bruh', 'what?'], ['hi', 'tell me a joke', 'what?', 'haha']
];

function vary(t) {
  const r = Math.random();
  if (r < 0.15) return t.charAt(0).toUpperCase() + t.slice(1);
  if (r < 0.22) return t.replace(/[?!.]+$/, '');
  if (r < 0.27) return t + '!';
  return t;
}

function conversation(lines, id) {
  brain.resetMemory();
  const history = [];
  const messages = [];
  for (const raw of lines) {
    const text = vary(raw);
    const r = brain.respond(text, { assistantName: '<|name|>', personality: 'friendly', chatId: 'c' + id, history: history.slice() });
    history.push({ role: 'user', text }, { role: 'ai', text: r.text });
    if (SKIP.test(r.intent || '')) return messages.length ? messages : null;
    messages.push({ role: 'user', content: text }, { role: 'bob', content: r.text });
  }
  return messages;
}

const count = parseInt(process.argv[2] || '6000', 10);
let made = 0;
for (let i = 0; made < count && i < count * 4; i++) {
  const lines = Math.random() < 0.35 ? pick(FLOWS) : [pick(SINGLE)];
  const msgs = conversation(lines, i);
  if (!msgs) continue;
  process.stdout.write(JSON.stringify({ messages: msgs }) + '\n');
  made++;
}
process.stderr.write('made ' + made + ' practice conversations\n');
