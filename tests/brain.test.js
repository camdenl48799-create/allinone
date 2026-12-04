'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
global.localStorage = global.localStorage || {
  _data: {},
  getItem(k) { return this._data[k] ?? null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; },
  get length() { return Object.keys(this._data).length; },
  key(i) { return Object.keys(this._data)[i] ?? null; }
};

require('../js/config.js');
require('../js/engine-catalog.js');
require('../js/storage.js');
require('../js/safety.js');
require('../js/brain.js');
require('../js/modules.js');
require('../js/smalltalk.js');

const { brain } = global.ALLINONE;

// A pretend chat: keeps history the way the app does.
function chat(id) {
  const history = [];
  return {
    say(text) {
      const result = brain.respond(text, { assistantName: 'Bob', personality: 'friendly', chatId: id, history: history.slice() });
      history.push({ role: 'user', text });
      history.push({ role: 'ai', text: result.text });
      return result;
    }
  };
}

const GENERIC = /tell me more about that|what else is going on|noted\. what would you like/i;

describe('Bob understands everyday chat', () => {
  beforeEach(() => brain.resetMemory());

  it('"what" no longer gets a generic "tell me more" reply', () => {
    const c = chat('a');
    c.say('hi');
    const r = c.say('what');
    assert.doesNotMatch(r.text, GENERIC);
    assert.match(r.text, /saying hi|help/i);
  });

  it('"what" on its own in a new chat gets a helpful nudge', () => {
    const r = chat('a0').say('what');
    assert.doesNotMatch(r.text, GENERIC);
    assert.match(r.text, /joke|riddle|math/i);
  });

  it('"muhahahahahaha" is an evil laugh', () => {
    const r = chat('b').say('muhahahahahaha');
    assert.doesNotMatch(r.text, GENERIC);
    assert.match(r.text, /evil|plot|villain|plan/i);
  });

  it('knows other evil laughs and normal laughs', () => {
    for (const t of ['mwahaha', 'bwahahaha', 'MUAHAHAHA!!', '😈']) {
      assert.match(chat('e' + t).say(t).text, /evil|plot|villain|plan/i, t);
    }
    for (const t of ['haha', 'hahaha', 'lol', 'LMAO', 'hehe', 'xD', '😂', 'lollll']) {
      assert.match(chat('l' + t).say(t).text, /funny|laugh|haha|hehe|landed|another/i, t);
    }
  });

  it('explains a joke when you say "what?"', () => {
    const c = chat('c');
    const joke = c.say('tell me a joke');
    const r = c.say('what?');
    assert.notEqual(r.text, joke.text);
    assert.match(r.text, /pun|sounds like|means|slogan|binary|literally|levels|tires/i);
  });

  it('laughing at a joke offers another, and "yes" tells one', () => {
    const c = chat('d');
    c.say('tell me a joke');
    const laugh = c.say('hahaha');
    assert.match(laugh.text, /another|one more/i);
    const next = c.say('yes');
    assert.equal(next.intent, 'joke', 'should be a joke');
  });

  it('plays a riddle: hint, wrong guess, then the right answer', () => {
    const c = chat('r');
    const riddle = c.say('give me a riddle');
    assert.match(riddle.text, /riddle/i);
    assert.match(c.say('hint').text, /hint/i);
    assert.match(c.say('a banana').text, /not quite|good guess|not that one/i);
    const answer = c.say('i give up');
    assert.match(answer.text, /answer is/i);
    assert.match(c.say('yes').text, /riddle/i, '"yes" gives another riddle');
  });

  it('a new request right after a riddle is not treated as a guess', () => {
    const c = chat('r2');
    c.say('riddle');
    assert.equal(c.say('tell me a joke').intent, 'joke');
  });

  it('saying your name during a riddle still saves your name', () => {
    const c = chat('r3');
    c.say('riddle');
    const r = c.say('my name is camden');
    assert.deepEqual(r.action, { type: 'setUserName', value: 'Camden' });
  });

  it('"would you rather" lets you move on to something else', () => {
    const c = chat('wy');
    c.say('would you rather');
    assert.match(c.say('why is the sky blue?').text, /don't know|can't answer|wish i knew/i);
  });

  it('a plain "ok" is not treated as "I\'m ok"', () => {
    assert.doesNotMatch(chat('ok1').say('ok').text, /glad to hear/i);
    const c = chat('ok2');
    c.say('how are you');
    assert.match(c.say('good').text, /glad to hear|great too/i);
  });

  it('laughing after a joke explanation offers another joke', () => {
    const c = chat('je');
    c.say('tell me a joke');
    c.say('what?');
    assert.match(c.say('haha').text, /another|one more/i);
  });

  it('keeps your capital letters when repeating you', () => {
    assert.match(chat('cap').say('I like Minecraft').text, /you like Minecraft/);
  });

  it('remembers your name and can be renamed', () => {
    const c = chat('n');
    const r = c.say('my name is camden');
    assert.deepEqual(r.action, { type: 'setUserName', value: 'Camden' });
    brain.setUserName('Camden');
    assert.match(c.say("what's my name?").text, /Camden/);
    assert.equal(c.say('call me later').action, undefined, '"call me later" is not a name');
    const rn = c.say('your name is sparky');
    assert.deepEqual(rn.action, { type: 'rename', value: 'Sparky' });
  });

  it('plays rock paper scissors', () => {
    const c = chat('g');
    assert.match(c.say('rock paper scissors').text, /rock.*paper.*scissors/i);
    assert.match(c.say('paper').text, /I pick \*\*(rock|paper|scissors)\*\*/);
    assert.match(chat('g2').say('scissors').text, /I pick/);
  });

  it('flips coins, rolls dice, picks numbers', () => {
    assert.match(chat('x1').say('flip a coin').text, /heads|tails/);
    assert.match(chat('x2').say('roll a d20').text, /rolled a \*\*\d+\*\* \(out of 20\)/);
    const n = chat('x3').say('random number between 5 and 7').text.match(/\*\*(\d+)\*\*/)[1];
    assert.ok(+n >= 5 && +n <= 7);
  });

  it('handles quick replies and emoji', () => {
    for (const t of ['ok', 'cool', 'wow', 'bruh', 'nice', 'hmm', '👍', '🔥', '😢', '🤔']) {
      const r = chat('q' + t).say(t);
      assert.doesNotMatch(r.text, GENERIC, t);
    }
    assert.match(chat('qq').say('bruh').text, /bruh/i);
  });

  it('answers who it is and what it can do', () => {
    assert.match(chat('i1').say('who are you?').text, /Bob/);
    assert.match(chat('i2').say('are you human').text, /not a human/i);
    assert.match(chat('i3').say('what can you do?').text, /jokes.*riddles/is);
    assert.match(chat('i4').say('who is bob').text, /mascot/i);
  });

  it('handles "how are you" answers', () => {
    assert.match(chat('h1').say("i'm good wbu").text, /great too/i);
    assert.match(chat('h2').say('meh').text, /sorry to hear/i);
  });

  it('spots keyboard smashes', () => {
    assert.match(chat('k').say('asdfghjkl').text, /keyboard|letters/i);
    assert.match(chat('k2').say('jkjkjkjk').text, /keyboard|letters/i);
  });

  it('reflects simple statements', () => {
    assert.match(chat('s1').say('i like pizza').text, /you like pizza/i);
    assert.match(chat('s2').say('i wanna get a puppy').text, /why do you want to get a puppy/i);
    assert.match(chat('s2b').say('i wanna make a game').text, /game/i, 'game help still wins');
    assert.match(chat('s3').say('i built a tycoon').text, /you built a tycoon/i);
    assert.match(chat('s4').say('my brother is annoying').text, /your brother is annoying/i);
  });

  it('stretched words still work ("heyyyy", "whattt")', () => {
    assert.match(chat('w1').say('heyyyyy').text, /hey|hi|hello/i);
    assert.doesNotMatch(chat('w2').say('whattt').text, GENERIC);
  });

  it('never gives the old generic reply for unknown stuff', () => {
    for (const t of ['banana', 'the quick brown fox jumps', 'purple elephants dancing at noon today']) {
      assert.doesNotMatch(chat('u' + t).say(t).text, GENERIC, t);
    }
  });

  it('follow-ups stay inside their own chat', () => {
    const one = chat('chat-1');
    one.say('tell me a joke');
    const two = chat('chat-2');
    const r = two.say('yes');
    assert.match(r.text, /yes to what|what should we do/i, 'no joke leaks into another chat');
  });

  it('math still works', () => {
    assert.match(chat('m').say('What is (12 * 4) + 7?').text, /\*\*55\*\*/);
    assert.match(chat('m2').say('15% of 80').text, /\*\*12\*\*/);
    assert.match(chat('m3').say('1000 + 1').text, /\*\*1001\*\*/);
  });
});

describe('Bob hears the rest of a message that starts with hi', () => {
  beforeEach(() => brain.resetMemory());

  it('"hi! tell me a joke" gets a joke, not just hello', () => {
    const r = chat('h1').say('hi! tell me a joke');
    assert.equal(r.intent, 'joke');
    assert.match(r.text, /^Hi! /);
  });

  it('"hello, what is 5+5" does the math', () => {
    const r = chat('h2').say('hello, what is 5+5');
    assert.match(r.text, /10/);
  });

  it('a plain "hi" or "hey Bob" is still just a hello', () => {
    assert.equal(chat('h3').say('hi').intent, 'greeting');
    assert.equal(chat('h4').say('hey Bob!').intent, 'greeting');
  });
});


describe('Blocked names', () => {
  const { safety } = global.ALLINONE;
  it('blocks Adolf, even spaced out or with numbers', () => {
    for (const n of ['Adolf', 'ADOLF', 'A d o l f', 'a.d.o.l.f', 'Ad0lf', '4dolf']) {
      assert.equal(safety.checkName(n).ok, false, n);
    }
  });
  it('still allows normal names', () => {
    for (const n of ['Bob', 'Nova', 'Adolfo', 'Luna']) assert.equal(safety.checkName(n).ok, true, n);
  });
});
