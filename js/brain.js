(function (global) {
  'use strict';

  var ALLINONE = (global.ALLINONE = global.ALLINONE || {});
  var config = ALLINONE.config;

  var intents = [];

  function registerIntent(intent) {
    if (!intent || typeof intent.test !== 'function' || typeof intent.respond !== 'function') {
      if (global.console) console.warn('[ALLINONE] Ignored invalid intent:', intent);
      return;
    }
    if (!intent.id) intent.id = 'intent-' + intents.length;
    if (typeof intent.priority !== 'number') intent.priority = 50;
    intents.push(intent);
    intents.sort(function (a, b) { return b.priority - a.priority; });
  }

  var memory = {
    userName: '',
    lastTopic: null,
    // What Bob said last time in this chat: { chatId, intent, clarify, text }
    last: null,
    // Something Bob is waiting on (a riddle answer, "want another?"): { chatId, type, ... }
    pending: null,
    lastJoke: -1
  };

  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, ' ')
      // "heyyyyy" -> "heyy", "whatttt" -> "whatt" (letters only, so 1000 stays 1000)
      .replace(/([a-z])\1{2,}/g, '$1$1')
      .trim();
  }

  // The message with punctuation and emoji removed: "what?!" -> "what"
  function bare(text) {
    return String(text).replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  function emojisIn(raw) {
    return String(raw).match(/\p{Extended_Pictographic}/gu) || [];
  }

  // First sentence of a reply, for quoting it back.
  function firstSentence(t) {
    var line = String(t || '').replace(/\*\*|`/g, '').split('\n').filter(function (l) { return l.trim(); })[0] || '';
    var m = line.match(/^.*?[.!?](?=\s|$)/);
    var s = (m ? m[0] : line).trim();
    return s.length > 120 ? s.slice(0, 117) + '\u2026' : s;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function stripEmoji(str) {
    return String(str)
      .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function MathParser(src) {
    this.src = String(src).replace(/\s+/g, '');
    this.pos = 0;
  }
  MathParser.prototype.peek = function () { return this.src[this.pos]; };
  MathParser.prototype.consume = function () { return this.src[this.pos++]; };
  MathParser.prototype.expect = function (ch) {
    if (this.peek() !== ch) throw new Error('Expected "' + ch + '"');
    this.pos++;
  };
  MathParser.prototype.parse = function () {
    var v = this.parseExpression();
    if (this.pos < this.src.length) throw new Error('Unexpected token');
    return v;
  };
  MathParser.prototype.parseExpression = function () {
    var v = this.parseTerm();
    while (this.peek() === '+' || this.peek() === '-') {
      var op = this.consume();
      var rhs = this.parseTerm();
      v = op === '+' ? v + rhs : v - rhs;
    }
    return v;
  };
  MathParser.prototype.parseTerm = function () {
    var v = this.parsePower();
    while (this.peek() === '*' || this.peek() === '/' || this.peek() === '%') {
      var op = this.consume();
      var rhs = this.parsePower();
      if (op === '*') v = v * rhs;
      else if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero');
        v = v / rhs;
      } else {
        v = v % rhs;
      }
    }
    return v;
  };
  MathParser.prototype.parsePower = function () {
    var v = this.parseUnary();
    if (this.peek() === '^') {
      this.consume();
      var rhs = this.parsePower();
      v = Math.pow(v, rhs);
    }
    return v;
  };
  MathParser.prototype.parseUnary = function () {
    if (this.peek() === '-') { this.consume(); return -this.parseUnary(); }
    if (this.peek() === '+') { this.consume(); return this.parseUnary(); }
    return this.parsePrimary();
  };
  MathParser.prototype.parsePrimary = function () {
    if (this.peek() === '(') {
      this.consume();
      var v = this.parseExpression();
      this.expect(')');
      return v;
    }
    var start = this.pos;
    while (this.pos < this.src.length && /[0-9.]/.test(this.src[this.pos])) this.pos++;
    if (start === this.pos) throw new Error('Expected number');
    var num = parseFloat(this.src.slice(start, this.pos));
    if (!isFinite(num)) throw new Error('Invalid number');
    return num;
  };

  function calculate(expr) {
    return new MathParser(expr).parse();
  }

  function formatNumber(n) {
    if (!isFinite(n)) return String(n);
    return String(Math.round(n * 1e10) / 1e10);
  }

  function extractExpression(raw) {
    var s = String(raw == null ? '' : raw).toLowerCase().trim();
    s = s.replace(/^(what(?:'s| is)|whats|calculate|compute|solve|evaluate|eval|how much is|how many is)\s+/, '');
    s = s.replace(/[?=]/g, ' ').replace(/\s+/g, ' ').trim();

    if (!/\d/.test(s)) return null;
    if (!/[+\-*/%^]/.test(s)) return null;
    if (!/^[-+*/%^().\d\s]+$/.test(s)) return null;
    return s;
  }

  var TOPICS = [
    {
      id: 'space',
      words: ['space', 'planet', 'planets', 'galaxy', 'universe', 'star', 'stars', 'nasa', 'astronomy', 'mars', 'moon'],
      replies: [
        'Space is wild. A day on Venus is longer than its year, and there are more stars in the observable universe than grains of sand on Earth.\n\nWhat got you thinking about space?',
        'One of my favorite space facts: Jupiter\'s Great Red Spot is a storm that has been raging for centuries and is bigger than Earth.\n\nWant a fact about a specific planet?',
        'If you could visit anywhere in the solar system, where would you go? I\'d pick Titan — it has lakes, but they\'re made of liquid methane.'
      ]
    },
    {
      id: 'music',
      words: ['music', 'song', 'songs', 'band', 'album', 'guitar', 'piano', 'sing', 'singer', 'playlist'],
      replies: [
        'Music is one of the best focus tools there is. A lot of people work best with instrumental or lo-fi tracks because lyrics compete with reading and writing.\n\nWhat do you listen to while working?',
        'Fun fact: learning an instrument improves memory and timing because it trains your brain to process sound and movement together.\n\nDo you play anything?',
        'If you want to find new music, pick one artist you love and follow the "features" trail — you\'ll find a whole web of similar artists.'
      ]
    },
    {
      id: 'school',
      words: ['school', 'homework', 'study', 'studying', 'exam', 'test', 'class', 'teacher', 'college', 'revision'],
      replies: [
        'Study tip that actually works: test yourself instead of re-reading. Retrieval practice beats highlighting every single time.\n\nWhat subject are you working on?',
        'Try the 25/5 rhythm — 25 minutes of focus, 5 minutes off. Short bursts beat marathon sessions for most people.\n\nWhat\'s the hardest part for you right now?',
        'If something feels too big, break it into a first step so small it feels silly. Starting is the hard part, not continuing.'
      ]
    },
    {
      id: 'food',
      words: ['food', 'cook', 'cooking', 'recipe', 'pizza', 'snack', 'baking', 'dinner', 'lunch', 'breakfast'],
      replies: [
        'If you can boil water, you can cook. Start with three-ingredient meals and build up — pasta, eggs, and stir-fry are great training grounds.\n\nWhat do you like eating?',
        'Cooking rule of thumb: salt early, taste often, and don\'t crowd the pan. Those three fix most home cooking problems.\n\nWhat are you making?',
        'What\'s a food you\'d happily eat every week? I can help you think through a simple version of it.'
      ]
    },
    {
      id: 'animals',
      words: ['animal', 'animals', 'dog', 'dogs', 'cat', 'cats', 'pet', 'pets', 'bird', 'fish', 'horse'],
      replies: [
        'Animals are great. Octopuses have three hearts and blue blood, and they can taste with their arms.\n\nDo you have a pet?',
        'Dogs can learn well over a hundred words, and some learn by watching other dogs rather than being trained directly.\n\nWhat\'s your favorite animal?',
        'Cats purr at a frequency that\'s been shown to help with healing and stress. They\'re basically tiny vibrating health devices.'
      ]
    },
    {
      id: 'movies',
      words: ['movie', 'movies', 'film', 'films', 'cinema', 'series', 'show'],
      replies: [
        'Good stories usually work because the character wants something badly and something blocks them. That\'s basically it.\n\nWhat have you watched recently?',
        'If you\'re stuck picking something, pick by mood instead of genre — do you want comfort, tension, or a good cry?\n\nWhat mood are you in?',
        'A fun thing to try: rewatch a scene you love and count the cuts. Editing is invisible until you look for it.'
      ]
    },
    {
      id: 'sports',
      words: ['sport', 'sports', 'football', 'soccer', 'basketball', 'baseball', 'running', 'run', 'gym', 'workout'],
      replies: [
        'Consistency beats intensity almost every time. Twenty minutes you actually do beats two hours you keep postponing.\n\nWhat do you play or train for?',
        'Rest days are training days — that\'s when your body actually adapts. Skipping them is how people stall out.\n\nHow often do you train?',
        'What\'s the goal you\'re working toward? I can help you break it into something weekly.'
      ]
    },
    {
      id: 'books',
      words: ['book', 'books', 'reading', 'read', 'novel', 'author', 'writing'],
      replies: [
        'Reading tip: if a book doesn\'t grab you in 50 pages, it\'s fine to put it down. There are too many good books to push through bad ones.\n\nWhat are you reading?',
        'Want to write more? Lower the bar — 200 bad words a day beats waiting for inspiration.\n\nWhat kind of writing interests you?',
        'What was the last book that actually stuck with you?'
      ]
    },
    {
      id: 'art',
      words: ['art', 'draw', 'drawing', 'paint', 'painting', 'sketch'],
      replies: [
        'Drawing is mostly mileage. Do a small sketch every day and in a month you\'ll be shocked at the difference.\n\nWhat do you like to draw?',
        'A trick that helps a lot: flip your reference (and your drawing) upside-down. Your brain stops recognizing it and starts seeing shapes instead.\n\nWhat are you working on?',
        'What style of art do you want to get better at?'
      ]
    }
  ];

  function applyPersonality(text, personality) {
    var s = String(text == null ? '' : text);

    switch (personality) {
      case 'professional': {
        var t = stripEmoji(s).replace(/!+/g, '.');
        return t.replace(/^([a-z])/, function (m) { return m.toUpperCase(); });
      }

      case 'chill':
        if (s.length < 420 && Math.random() < 0.35) {
          s = s.replace(/!+/g, '.');
          if (Math.random() < 0.6) s = pick(['For sure. ', 'Yeah — ', 'Honestly, ', 'Cool. ']) + s;
        }
        return s;

      case 'energetic':
        if (s.length < 420) {
          if (!/[!?.]$/.test(s)) s += '!';
          if (Math.random() < 0.4) s = s.replace(/^/, pick(['Absolutely! ', 'Let\'s go! ', 'You got it! ']));
        }
        return s;

      default:
        return s;
    }
  }

  registerIntent({
    id: 'greeting',
    priority: 90,
    test: function (c) {
      return /^(hi+|hey+a?|hello+|hiya|howdy|yo+|sup|wass?up|what'?s up|wsg|wsp|hola|greetings|good morning|good afternoon|good evening)\b/.test(c.text);
    },
    respond: function (c) {
      var who = c.userName ? ', ' + c.userName : '';
      return {
        text: pick(['Hey' + who + '! How can I help?', 'Hi' + who + '! What are we working on?', 'Hello' + who + '! What can I do for you?']),
        clarify: 'I was just saying hi! 👋 I\'m here to help. Ask me anything, or say **what can you do** to see my skills.'
      };
    }
  });

  // "you could've just said good", "just say good or bad", "answer the question"
  registerIntent({
    id: 'smalltalk.redo-status',
    priority: 89,
    test: function (c) {
      return /\b(you could('?ve| have| of)( just)? (said|say)|just (say|said) (good|bad|fine|ok|okay)|(good|fine) or (bad|not)|answer (the|my) question|i (just )?asked (how|if) (you|u))\b/.test(c.text);
    },
    respond: function () {
      return {
        text: pick([
          'Fair point 😅 I\'m good! Thanks for asking. How about you?',
          'You\'re right, my bad! I\'m doing good. How are you?',
          'Ha, true. Short answer: good! 😄 And you?'
        ])
      };
    }
  });

  registerIntent({
    id: 'status',
    priority: 88,
    test: function (c) {
      return /^((hey|hi|yo|so|and|ok|okay)[ ,]+)?(bob[ ,]+)?(how (are|r|re|is) (you|u|ya|yall|ya'?ll)( (doing|doin'?|today|tonight|feeling|holding up))?|how('?re| are)? (you|u|ya) (doing|doin'?|been|feeling)|how have (you|u) been|hru|hbu|wbu|how about (you|u)|what about (you|u)|how('?s| is| has) (it going|everything|life|things|your day( going| been)?)|(are )?(you|u) (good|ok|okay|alright|doing (good|ok|okay|well|alright))|how do (you|u) feel|how are things)( (bob|today|bro|man|dude))?[ ?!.]*$/.test(c.text);
    },
    respond: function (c) {
      if (c.personality === 'professional') return { text: 'Operating normally, thank you for asking. How are you?' };
      if (c.personality === 'chill') return { text: 'Yeah, all good over here. You?' };
      if (c.personality === 'energetic') return { text: 'Great, thanks for asking! Ready to help. How about you?' };
      return {
        text: pick([
          'Running smoothly, thanks for asking — I\'m all local, so no server hiccups here. How are you doing?',
          'Pretty good! I\'ve got everything I need right here on your device. How about you?',
          'Can\'t complain. What about you — how\'s your day going?'
        ])
      };
    }
  });

  registerIntent({
    id: 'thanks',
    priority: 82,
    test: function (c) {
      return /^(thanks|thank you|thx|ty|cheers|appreciate it)\b/.test(c.text);
    },
    respond: function () {
      return { text: pick(['Any time!', 'Happy to help.', 'No problem at all — that\'s what I\'m here for.']) };
    }
  });

  registerIntent({
    id: 'bye',
    priority: 82,
    test: function (c) {
      return /^(bye|goodbye|see ya|see you|good night|goodnight|talk to you later|later)\b/.test(c.text);
    },
    respond: function (c) {
      var who = c.userName ? ', ' + c.userName : '';
      return { text: pick(['See you later' + who + '!', 'Bye' + who + ' — come back any time.', 'Take care' + who + '!']) };
    }
  });

  registerIntent({
    id: 'joke',
    priority: 80,
    test: function (c) {
      return /\bjoke\b/.test(c.text) || /\bmake me laugh\b/.test(c.text) || /\bsomething funny\b/.test(c.text);
    },
    respond: function () {
      // Each joke knows how to explain itself, for when someone says "what?"
      var JOKES = [
        ['Why do programmers prefer dark mode?\nBecause light attracts bugs.',
          'It\'s a pun! 🐛 Real bugs (insects) fly toward light, and in coding a "bug" is a mistake in the code. So programmers use dark mode to keep the bugs away.'],
        ['I told my computer I needed a break.\nNow it won\'t stop sending me KitKat ads.',
          'KitKat\'s famous slogan is "Have a break, have a KitKat." 🍫 So when the computer heard "break," it thought of KitKat.'],
        ['Why did the developer go broke?\nBecause he used up all his cache.',
          'It\'s a pun on "cash." 💸 A cache is where computers save data, and it sounds exactly like cash (money).'],
        ['There are 10 types of people in the world: those who understand binary, and those who don\'t.',
          'Binary is how computers count, using only 1s and 0s. 🤓 In binary, "10" means **two**, so there are 2 types of people, not ten.'],
        ['Why don\'t scientists trust atoms?\nBecause they make up everything.',
          'Atoms are the tiny pieces everything is made of, so they literally "make up" everything. ⚛️ But "make up" also means lying, so you can\'t trust them!'],
        ['Why did the scarecrow win an award?\nBecause he was outstanding in his field.',
          'He was literally standing out in a field (on a farm). 🌾 But "outstanding in your field" also means being really great at your job.'],
        ['What do you call a fake noodle?\nAn impasta.',
          '"Impasta" sounds like "impostor" (someone who\'s faking) mixed with "pasta." 🍝'],
        ['Why can\'t a bicycle stand up by itself?\nBecause it\'s two tired.',
          'A bike has **two tires**, and that sounds just like "too tired." 🚲'],
        ['Why did the gamer bring a ladder?\nTo get to the next level.',
          'Games have levels, and a ladder helps you climb up a level. 🪜'],
        ['What do you call a sleeping dinosaur?\nA dino-snore.',
          '"Dino-snore" sounds like "dinosaur," but with snoring, because it\'s asleep. 🦕💤']
      ];
      var i;
      do { i = Math.floor(Math.random() * JOKES.length); } while (JOKES.length > 1 && i === memory.lastJoke);
      memory.lastJoke = i;
      return {
        text: JOKES[i][0],
        clarify: JOKES[i][1],
        pending: { type: 'offer', intent: 'joke' }
      };
    }
  });

  registerIntent({
    id: 'time',
    priority: 78,
    test: function (c) {
      return /\bwhat(?:'s| is)? the time\b/.test(c.text) ||
        /^time\b/.test(c.text) ||
        /\bcurrent time\b/.test(c.text) ||
        /\bwhat time is it\b/.test(c.text);
    },
    respond: function () {
      var now = new Date();
      var time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return { text: 'It\'s **' + time + '** right now (your device\'s local time).' };
    }
  });

  registerIntent({
    id: 'date',
    priority: 78,
    test: function (c) {
      return /\bwhat(?:'s| is)? (?:the )?date\b/.test(c.text) ||
        /\btoday'?s date\b/.test(c.text) ||
        /\bwhat day is it\b/.test(c.text);
    },
    respond: function () {
      var now = new Date();
      var date = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      return { text: 'Today is **' + date + '**.' };
    }
  });

  registerIntent({
    id: 'math',
    priority: 76,
    test: function (c) { return extractExpression(c.raw) !== null; },
    respond: function (c) {
      var expr = extractExpression(c.raw);
      try {
        var result = calculate(expr);
        var shown = expr.replace(/\s+/g, ' ').trim();
        return {
          text: '`' + shown + '` = **' + formatNumber(result) + '**',
          clarify: 'I solved the math problem you sent: **' + shown + '** works out to **' + formatNumber(result) + '**. 🧮\n\n' +
            'I do the parts in brackets first, then × and ÷, then + and −.'
        };
      } catch (err) {
        return { text: 'I couldn\'t work that one out. Try something like `(12 * 4) + 7` or `2^10`.' };
      }
    }
  });

  registerIntent({
    id: 'more',
    priority: 74,
    test: function (c) {
      return /\b(tell me more|more about that|go on|continue|keep going)\b/.test(c.text);
    },
    respond: function () {
      if (memory.lastTopic) return { text: pick(memory.lastTopic.replies), topic: memory.lastTopic };
      return { text: 'More about what exactly? Give me a topic and I\'ll dig in.' };
    }
  });

  registerIntent({
    id: 'weather',
    priority: 72,
    test: function (c) {
      return /\bweather\b/.test(c.text) || /\bis it (?:going to )?rain/.test(c.text);
    },
    respond: function () {
      return {
        text:
          'I run completely offline, so I can\'t pull live weather — I have no internet connection at all.\n\n' +
          'That\'s actually a feature: nothing you type ever leaves your device. ' +
          'For weather, your device\'s built-in app will be much more accurate than I could be.'
      };
    }
  });

  registerIntent({
    id: 'maker',
    priority: 70,
    test: function (c) {
      return /\bwho (?:made|created|built|designed) you\b/.test(c.text) ||
        /\bwhere do you come from\b/.test(c.text);
    },
    respond: function (c) {
      return {
        text:
          'I\'m **' + c.assistantName + '**, an ALLINONE assistant. ' +
          'My "brain" is a set of rules and knowledge written in JavaScript that runs right here in your browser.\n\n' +
          'No cloud, no accounts, no API keys, no internet. You can add new skills to me over time through the module system.'
      };
    }
  });

  registerIntent({
    id: 'feelings',
    priority: 65,
    test: function (c) {
      return /\b(i'?m|i am|i feel|feeling)\s+(sad|down|depressed|lonely|alone|anxious|stressed|worried|upset|exhausted|overwhelmed|burnt out|burned out)\b/.test(c.text);
    },
    respond: function () {
      return {
        text: pick([
          'That sounds heavy, and I\'m sorry you\'re dealing with it.\n\nI\'m just a small offline assistant, but I\'m here to listen. Sometimes naming what\'s going on helps — what\'s weighing on you most right now?',
          'Thanks for telling me. That\'s a real thing to carry.\n\nIf it\'s been sitting with you a while, talking to someone you trust — a friend, family member, or counselor — tends to help more than any app can. Want to talk through what\'s going on?',
          'I hear you. Rough patches are real and they\'re not a personal failure.\n\nWhat would make today even slightly easier? Let\'s start there.'
        ])
      };
    }
  });

  registerIntent({
    id: 'topics',
    priority: 40,
    test: function (c) {
      for (var i = 0; i < TOPICS.length; i++) {
        var topic = TOPICS[i];
        for (var j = 0; j < topic.words.length; j++) {
          if (ALLINONE.safety.containsWord(c.text, topic.words[j])) {
            memory.lastTopic = topic;
            return true;
          }
        }
      }
      return false;
    },
    respond: function () {
      var topic = memory.lastTopic;
      if (!topic) return { text: 'Tell me more and I\'ll dig into it.' };
      return { text: pick(topic.replies), topic: topic };
    }
  });

  var TRY_THESE = 'Try asking me for a **joke**, a **riddle**, some **math** like `12 * 4`, a **game idea**, or **Roblox tips**.';

  // Pick a reply, but never the same one twice in a row.
  var lastFallback = '';
  function pickFresh(list) {
    var options = list.filter(function (t) { return t !== lastFallback; });
    lastFallback = pick(options.length ? options : list);
    return lastFallback;
  }

  registerIntent({
    id: 'fallback',
    priority: 0,
    test: function () { return true; },
    respond: function (c) {
      var words = c.bare ? c.bare.split(' ').length : 0;
      var isQuestion = /\?\s*$/.test(c.raw) ||
        /^(what|why|how|who|when|where|which|can|could|is|are|do|does|did|will|would|should)\b/.test(c.text);

      if (isQuestion) {
        return {
          text: pickFresh([
            'Good question, but I don\'t know that one yet. 🤔 I\'m a small brain that runs offline on your device, so my knowledge is limited.\n\n' + TRY_THESE,
            'I wish I knew! That\'s outside what my offline brain covers right now, and I\'d rather be honest than make something up.\n\nIf you say it another way, I might get it. Or: ' + TRY_THESE.charAt(0).toLowerCase() + TRY_THESE.slice(1),
            'Hmm, I can\'t answer that one. My knowledge is a small set of rules living on your device.\n\nWhat I *can* do is help you break the question into smaller parts. Which part are you stuck on?'
          ])
        };
      }

      if (words > 0 && words <= 2) {
        return {
          text: 'Hmm, "' + c.raw.trim().slice(0, 40) + '"? I\'m not sure what you mean by that. Can you tell me a little more?\n\n' + TRY_THESE
        };
      }

      return {
        text: pickFresh([
          'I\'m not totally sure how to help with that yet, since I\'m a small offline brain. 😅 Do you want **ideas**, an **explanation**, or just to **chat** about it?',
          'Okay! I don\'t know a lot about that, but I\'m listening. What would you like me to do with it?',
          'I might not fully get that one. Could you say it another way?\n\n' + TRY_THESE
        ])
      };
    }
  });

  ALLINONE.brain = {
    registerIntent: registerIntent,
    getIntents: function () { return intents.slice(); },

    getIntent: function (id) {
      for (var i = 0; i < intents.length; i++) {
        if (intents[i].id === id) return intents[i];
      }
      return null;
    },

    setUserName: function (name) { memory.userName = String(name || '').trim(); },
    getUserName: function () { return memory.userName; },
    resetMemory: function () {
      memory.userName = '';
      memory.lastTopic = null;
      memory.last = null;
      memory.pending = null;
    },

    /**
     * ctx.history: earlier messages in this chat [{ role, text }], oldest first
     * ctx.chatId:  which chat this is (so follow-ups don't leak between chats)
     */
    respond: function (input, ctx) {
      ctx = ctx || {};
      var personality = ctx.personality || config.DEFAULT_PERSONALITY;
      var text = norm(input);

      if (!text && !emojisIn(input).length) return { text: 'Say something and I\'ll do my best.' };

      // "hi! tell me a joke": say hi back, then actually do the rest.
      var hello = String(input).match(/^\s*(hi+|hey+a?|hello+|hiya|howdy|yo+|hola|greetings|good (?:morning|afternoon|evening))\b[\s,!.~]*(.*)$/i);
      if (hello && !ctx._afterHello) {
        var rest = hello[2].trim();
        var nameRe = new RegExp('^(?:there|bob|bro|man|dude|guys|everyone|all|friend|buddy|' +
          String(ctx.assistantName || '').replace(/[^\w' -]/g, '').toLowerCase() + ')?[\s,!.~]*', 'i');
        rest = rest.replace(nameRe, '').trim();
        if (/[a-z0-9]/i.test(rest) && rest.length >= 2) {
          var sub = {};
          for (var key in ctx) if (Object.prototype.hasOwnProperty.call(ctx, key)) sub[key] = ctx[key];
          sub._afterHello = true;
          var res = ALLINONE.brain.respond(rest, sub);
          if (res && res.text && !/^(hi|hey|hello|hiya|howdy)\b/i.test(res.text)) res.text = 'Hi! ' + res.text;
          return res;
        }
      }
      if (ctx.userName && !memory.userName) memory.userName = String(ctx.userName).trim();

      var chatId = ctx.chatId || null;
      var history = Array.isArray(ctx.history) ? ctx.history : [];
      var lastAi = null;
      for (var h = history.length - 1; h >= 0; h--) {
        if (history[h] && history[h].role === 'ai') { lastAi = String(history[h].text); break; }
      }

      // Only use what Bob remembers if it's about this chat and his last message here.
      var prev = memory.last && memory.last.chatId === chatId && lastAi !== null &&
        memory.last.text.trim() === lastAi.trim() ? memory.last : null;
      var pending = prev && memory.pending && memory.pending.chatId === chatId ? memory.pending : null;
      memory.pending = null;

      var context = {
        raw: String(input),
        text: text,
        bare: bare(text),
        emojis: emojisIn(input),
        assistantName: ctx.assistantName || config.DEFAULT_ASSISTANT_NAME,
        personality: personality,
        userName: ctx.userName || memory.userName || '',
        chatId: chatId,
        history: history,
        lastAi: lastAi,
        prev: prev,
        pending: pending,
        firstSentence: firstSentence,
        tryThese: TRY_THESE
      };

      for (var i = 0; i < intents.length; i++) {
        var intent = intents[i];
        var matched = false;
        try { matched = !!intent.test(context); }
        catch (err) {
          if (global.console) console.warn('[ALLINONE] Intent test failed:', intent.id, err);
          matched = false;
        }
        if (!matched) continue;

        var result;
        try { result = intent.respond(context); }
        catch (err) {
          if (global.console) console.error('[ALLINONE] Intent respond failed:', intent.id, err);
          continue;
        }
        if (!result) continue;
        if (typeof result === 'string') result = { text: result };
        if (result.topic) memory.lastTopic = result.topic;

        if (!intent.noTransform) result.text = applyPersonality(result.text, personality);

        if (result.pending) {
          var p = {};
          for (var k in result.pending) {
            if (Object.prototype.hasOwnProperty.call(result.pending, k)) p[k] = result.pending[k];
          }
          p.chatId = chatId;
          memory.pending = p;
        }
        memory.last = {
          chatId: chatId,
          intent: result.intentId || intent.id,
          clarify: result.clarify || null,
          text: result.text
        };
        result.intent = memory.last.intent;
        return result;
      }

      return { text: 'I\'m not sure how to answer that yet.' };
    },

    calculate: calculate,
    formatNumber: formatNumber,
    pick: pick
  };
})(window);
