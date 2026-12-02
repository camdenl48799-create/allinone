/*
 * ALLINONE — conversation skills
 *
 * Makes the built-in brain feel smarter in everyday chat:
 *   - understands "what?", "huh", "wdym" and explains its last answer
 *   - reacts to laughing (haha, lol, 😂) and evil laughs (muhahaha 😈)
 *   - quick replies: ok, cool, wow, bruh, yes / no, emoji-only messages
 *   - follow-ups: "want another?" → "yes" works; riddle answers and hints
 *   - remembers your name, can be renamed by chatting
 *   - mini games: riddles, rock paper scissors, would you rather,
 *     coin flip, dice, random numbers, fun facts
 *   - who/what it is, what it can do, favourites, compliments, being bored
 *   - spots keyboard smashes and reflects simple "I like…" statements
 *
 * Everything runs locally. No network, no API keys.
 */
(function (global) {
  'use strict';

  var ALLINONE = global.ALLINONE;

  ALLINONE.modules.register({
    id: 'smalltalk',
    name: 'Conversation skills',
    description: 'Follow-ups, laughs, reactions, names, mini games, riddles and fun facts.',
    init: function (app) {
      var brain = app.brain;
      var pick = brain.pick;

      function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

      function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

      function has(text, words) {
        for (var i = 0; i < words.length; i++) {
          if (new RegExp('\\b' + words[i] + '\\b').test(text)) return true;
        }
        return false;
      }

      // Run another skill as if the user asked for it (for "yes" to "want another?").
      function runIntent(id, c) {
        var intent = brain.getIntent(id);
        if (!intent) return null;
        var result = intent.respond(c);
        if (typeof result === 'string') result = { text: result };
        if (result) result.intentId = id;
        return result;
      }

      var YES = /^(yes+|yeah|yea|yep|yup|ya|ye|y|sure|ok|okay|okey|k|kk|please|pls|plz|go|go on|do it|another|another one|one more|again|more|absolutely|of course|why not|lets go|let's go|definitely|bet)\b/;
      var NO = /^(no+|nah|nope|no thanks|not now|stop|n|nvm|never ?mind|maybe later)\b/;
      var CONFUSED = /^(wh?a+t+|wut|wat|wha|huh+|hm+\?|eh|wdym|what do you mean|what does that mean|what is that supposed to mean|i don'?t (get it|understand)|i dont (get it|understand)|confused|im confused|i'?m confused|explain|explain that|explain please|say that again|come again|pardon|what did you say|what are you talking about|what are you saying|what\?+|\?+)$/;

      /* ---------- words that only make sense right after something Bob said ---------- */

      var RIDDLES = [
        { q: 'What has keys but can\'t open locks?', a: 'a piano', k: ['piano', 'keyboard'], hint: 'It makes music. 🎵' },
        { q: 'What gets wetter the more it dries?', a: 'a towel', k: ['towel'], hint: 'You use it after a shower.' },
        { q: 'What has hands but can\'t clap?', a: 'a clock', k: ['clock', 'watch'], hint: 'It\'s always telling you something.' },
        { q: 'I\'m tall when I\'m young and short when I\'m old. What am I?', a: 'a candle', k: ['candle'], hint: 'Light me up. 🔥' },
        { q: 'What has to be broken before you can use it?', a: 'an egg', k: ['egg'], hint: 'Think breakfast. 🍳' },
        { q: 'What has a neck but no head?', a: 'a bottle', k: ['bottle'], hint: 'You drink from it.' },
        { q: 'What can you catch but not throw?', a: 'a cold', k: ['cold', 'flu', 'sick'], hint: 'Achoo! 🤧' },
        { q: 'What goes up but never comes down?', a: 'your age', k: ['age'], hint: 'It changes on your birthday. 🎂' },
        { q: 'The more you take, the more you leave behind. What are they?', a: 'footsteps', k: ['footstep', 'footsteps', 'steps', 'step'], hint: 'Walk this way. 👣' },
        { q: 'What has one eye but can\'t see?', a: 'a needle', k: ['needle'], hint: 'It\'s used for sewing. 🧵' },
        { q: 'What building has the most stories?', a: 'a library', k: ['library'], hint: 'Not floors — stories! 📚' },
        { q: 'What runs but never walks, and has a bed but never sleeps?', a: 'a river', k: ['river', 'stream'], hint: 'Fish live in it. 🐟' }
      ];

      var WYR = [
        ['be able to fly', 'be invisible', ['fly', 'flying'], ['invisible', 'invisibility']],
        ['have a pet dragon', 'have a pet dinosaur', ['dragon'], ['dinosaur', 'dino']],
        ['live in a treehouse', 'live in a castle', ['treehouse', 'tree'], ['castle']],
        ['only eat pizza forever', 'never eat pizza again', ['only', 'forever'], ['never']],
        ['be the best player in a game', 'be the person who made the game', ['player', 'best'], ['made', 'maker', 'creator', 'make']],
        ['explore space', 'explore the deep ocean', ['space'], ['ocean', 'sea', 'deep']],
        ['have super speed', 'have super strength', ['speed', 'fast'], ['strength', 'strong']],
        ['talk to animals', 'speak every language', ['animals', 'animal'], ['language', 'languages']]
      ];

      var FACTS = [
        'Octopuses have **three hearts** and blue blood. 🐙',
        'Honey never goes bad. Archaeologists have found 3,000-year-old honey in Egyptian tombs that was still safe to eat. 🍯',
        'A day on Venus is longer than a year on Venus. It spins really slowly! 🪐',
        'Bananas are berries, but strawberries aren\'t. 🍌',
        'Sharks were around before trees existed. 🦈',
        'Your brain uses about 20% of your body\'s energy, even though it\'s only about 2% of your weight. 🧠',
        'A group of flamingos is called a "flamboyance." 🦩',
        'There are more possible chess games than atoms in the observable universe. ♟️',
        'Wombat poop is shaped like cubes. 🟫',
        'The Eiffel Tower can grow about 15 cm (6 inches) taller in summer because metal expands in heat. 🗼',
        'Cows have best friends and get stressed when they\'re separated. 🐄',
        'Sloths can hold their breath longer than dolphins can, up to 40 minutes! 🦥'
      ];

      var RPS_EMOJI = { rock: '🪨', paper: '📄', scissors: '✂️' };

      function playRps(userPick) {
        var picks = ['rock', 'paper', 'scissors'];
        var mine = pick(picks);
        var beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
        var line = 'I pick **' + mine + '** ' + RPS_EMOJI[mine] + '. ';
        if (mine === userPick) line += 'It\'s a tie! 🤝';
        else if (beats[userPick] === mine) line += cap(userPick) + ' beats ' + mine + ', so **you win!** 🎉';
        else line += cap(mine) + ' beats ' + userPick + ', so **I win!** 😎';
        return {
          text: line + '\n\nPlay again?',
          pending: { type: 'offer', intent: 'smalltalk.rps' },
          clarify: 'We\'re playing rock paper scissors! ✊✋✌️ Rock beats scissors, scissors beats paper, and paper beats rock. Say **yes** to play again.'
        };
      }

      function rpsFrom(text) {
        var m = text.match(/^(rock|paper|scissors?)\b/);
        if (!m) return null;
        return m[1].indexOf('scissor') === 0 ? 'scissors' : m[1];
      }

      // Would another skill (name, joke, math, games…) clearly handle this message?
      var NOT_REQUESTS = /^(smalltalk\.(pending|confused|reaction|laugh|emoji|gibberish|reflect|reflect-me|imgood)|fallback|topics|more)$/;
      function looksLikeNewRequest(c) {
        var list = brain.getIntents();
        for (var i = 0; i < list.length; i++) {
          if (NOT_REQUESTS.test(list[i].id) || list[i].priority < 40) continue;
          try { if (list[i].test(c)) return true; } catch (e) { /* ignore */ }
        }
        return false;
      }

      function wyrChoice(q, t) {
        if (has(t, q[2]) || /^(first|1|the first|1st|a|option a|option 1)$/.test(t)) return q[0];
        if (has(t, q[3]) || /^(second|2|the second|2nd|b|option b|option 2)$/.test(t)) return q[1];
        if (/\bboth\b/.test(t)) return 'both';
        if (/\b(neither|none)\b/.test(t)) return 'neither';
        return null;
      }

      brain.registerIntent({
        id: 'smalltalk.pending',
        priority: 99,
        test: function (c) {
          var p = c.pending;
          if (!p) return false;
          var t = c.bare;
          var newRequest = /\b(joke|riddle|fact|roblox|code|coding|math|help|what can you do|rock paper|coin|dice|would you rather|bored|time|date|game idea)\b/.test(t) || /\d\s*[-+*\/x]\s*\d/.test(t);
          if (p.type === 'offer') {
            // A plain "ok" only counts as yes if Bob actually asked a question.
            if (/^(ok|okay|okey|k|kk)$/.test(t) && !/\?\s*$/.test(c.lastAi || '')) return false;
            return YES.test(t) || NO.test(t);
          }
          if (newRequest && !(p.type === 'riddle' && /\bhint\b/.test(t))) return false;
          if (p.type === 'rps') return !!rpsFrom(t);
          if (p.type === 'riddle') {
            if (CONFUSED.test(t) || /\bhint\b/.test(t)) return true;
            if (RIDDLES[p.index] && has(t, RIDDLES[p.index].k)) return true;
            return t.split(' ').length <= 6 && !looksLikeNewRequest(c);
          }
          if (p.type === 'wyr') {
            if (wyrChoice(WYR[p.index], t)) return true;
            return t.split(' ').length <= 2 && !looksLikeNewRequest(c);
          }
          return false;
        },
        respond: function (c) {
          var p = c.pending;
          var t = c.bare;

          if (p.type === 'offer') {
            if (NO.test(t)) {
              return { text: pick(['No problem! What do you want to do instead?', 'Okay! Let me know what you\'d like to do next. 😄', 'All good. Anything else on your mind?']) };
            }
            return runIntent(p.intent, c) || { text: 'Okay! What should we do?' };
          }

          if (p.type === 'rps') return playRps(rpsFrom(t));

          if (p.type === 'riddle') {
            var r = RIDDLES[p.index];
            var again = { type: 'offer', intent: 'smalltalk.riddle' };
            if (/\bhint\b|clue/.test(t)) {
              return {
                text: 'Hint: ' + r.hint + '\n\nTake a guess! (Or say **I give up**.)',
                pending: { type: 'riddle', index: p.index, tries: p.tries }
              };
            }
            if (has(t, r.k)) {
              return { text: '🎉 **Yes!** It\'s ' + r.a + '. You got it!\n\nWant another riddle?', pending: again };
            }
            if (/(give up|i give|idk|i don'?t know|dont know|dunno|no idea|tell me|the answer|answer|what is it|what'?s the answer|show me|reveal)/.test(t)) {
              return { text: 'The answer is **' + r.a + '**! 😄\n\nWant another one?', pending: again };
            }
            if (CONFUSED.test(t)) {
              return {
                text: 'It\'s a riddle! 🧩 A tricky question with a sneaky answer. Here it is again:\n\n**' + r.q + '**\n\nTake a guess, say **hint** for a clue, or **I give up** for the answer.',
                pending: { type: 'riddle', index: p.index, tries: p.tries }
              };
            }
            var tries = (p.tries || 0) + 1;
            if (tries >= 3) {
              return { text: 'Good tries! The answer was **' + r.a + '**. 😄\n\nWant another riddle?', pending: again };
            }
            return {
              text: pick(['Nope, not quite! 🤔', 'Ooh, good guess, but no!', 'Not that one!']) + ' Try again, say **hint** for a clue, or **I give up**.',
              pending: { type: 'riddle', index: p.index, tries: tries }
            };
          }

          if (p.type === 'wyr') {
            var q = WYR[p.index];
            var choice = wyrChoice(q, t);
            if (!choice) {
              return { text: 'Ha, tricky! Was that **' + q[0] + '** or **' + q[1] + '**?', pending: p };
            }
            var reply = choice === 'both' ? 'Both?! Greedy. I love it. 😂' :
              choice === 'neither' ? 'Neither! A rebel. 😎' :
              'Ooh, **' + choice + '**! ' + pick(['Good choice.', 'I think I\'d pick that too.', 'Bold. I respect it.', 'Honestly, same.']);
            return { text: reply + '\n\nWant another one?', pending: { type: 'offer', intent: 'smalltalk.wyr' } };
          }

          return null;
        }
      });

      /* ---------- "what?" — explain the last answer ---------- */

      brain.registerIntent({
        id: 'smalltalk.confused',
        priority: 94,
        test: function (c) { return CONFUSED.test(c.bare) || /^\?+$/.test(c.text); },
        respond: function (c) {
          if (c.prev && c.prev.clarify) {
            return { text: c.prev.clarify, clarify: c.prev.clarify, intentId: c.prev.intent };
          }

          if (c.prev && /fallback|gibberish/.test(c.prev.intent)) {
            return {
              text: 'My bad! 😅 I didn\'t really understand your last message, so my answer was pretty vague. I\'m a small offline brain and I\'m still learning.\n\n' + c.tryThese
            };
          }

          if (c.lastAi) {
            return {
              text: 'Sorry if that was confusing! I said: "' + c.firstSentence(c.lastAi) + '"\n\nWhich part didn\'t make sense? I can explain, or we can switch to something else.'
            };
          }

          return { text: 'What\'s up? 😄 Ask me anything. ' + c.tryThese };
        }
      });

      /* ---------- laughing ---------- */

      var LAUGH_EMOJI = /[😂🤣😆😹😁😄😅]/u;
      var EVIL_EMOJI = /[😈👿]/u;

      function laughKind(c) {
        var s = c.bare.replace(/[^a-z ]/g, '').replace(/\s+/g, '');
        var evilText = /^(?:m+u*w*|bw+|mw+)a*(?:h+a+)+h*$/.test(s) || /^(?:mu|mua|mwa|bwa|muwa)h/.test(s) && /^[muwbha]+$/.test(s) || /\bevil laugh\b/.test(c.text);
        if (evilText || (c.emojis.length && !c.bare && EVIL_EMOJI.test(c.raw))) return 'evil';
        if (!s && c.emojis.length && LAUGH_EMOJI.test(c.raw)) return 'laugh';
        if (s.length >= 2 && (
          /^(?:a?h+a+)+h*$/.test(s) || /^(?:h+e+)+h*$/.test(s) || /^(?:h+i+){2,}$/.test(s) ||
          /^(?:ja)+j?$/.test(s) || /^(?:lo+l+)+$/.test(s) || /^l+m+f*a+o+$/.test(s) || /^ro+fl+$/.test(s) ||
          /^x+d+$/.test(s) || /^(?:kek)+$/.test(s) || /^(?:lol)+$/.test(s) || /^(?:haha|hehe|lol|lmao)+(?:lol|lmao)?$/.test(s)
        )) return 'laugh';
        return null;
      }

      brain.registerIntent({
        id: 'smalltalk.laugh',
        priority: 95,
        test: function (c) { return laughKind(c) !== null; },
        respond: function (c) {
          if (laughKind(c) === 'evil') {
            return {
              text: pick([
                'Uh oh. That\'s an **evil laugh**. 😈 What are you plotting?',
                'MUHAHAHA! 😈 ...wait, are we planning something? I\'m in, as long as it\'s prank-level evil, not actually evil.',
                'That laugh sounds like a villain who just finished building their secret lair. 🦹 What\'s the plan?',
                'Oh no. Bob just hid behind the screen. 😅 What evil plan are you cooking up?'
              ]),
              clarify: 'You did an evil villain laugh, so I asked what you\'re plotting! 😈 Tell me your (harmless) master plan.'
            };
          }
          if (c.prev && /joke|riddle|rps/.test(c.prev.intent)) {
            return {
              text: pick(['😄 Glad that one landed! Want another?', 'Haha, I knew you\'d like that one. 😆 Another?', 'Yesss, got a laugh! 😁 Want one more?']),
              pending: { type: 'offer', intent: 'joke' }
            };
          }
          return {
            text: pick(['😄 What\'s so funny?', 'Haha! What made you laugh?', '😂 Okay, now I want to know what\'s funny.', 'Hehe. 😆 What\'s up?'])
          };
        }
      });

      /* ---------- emoji-only messages ---------- */

      brain.registerIntent({
        id: 'smalltalk.emoji',
        priority: 93,
        test: function (c) { return c.emojis.length > 0 && !c.bare; },
        respond: function (c) {
          var e = c.raw;
          if (/[👍👌✅🙌]/u.test(e)) return { text: '👍 Nice! Anything else I can help with?' };
          if (/[❤🧡💛💚💙💜🤍🥰😍😘💕💖]/u.test(e)) return { text: '❤️ Aww, right back at you!' };
          if (/[😢😭😞☹🙁😔😿💔]/u.test(e)) return { text: 'Aw, what\'s wrong? 💙 Want to talk about it?' };
          if (/[😡😠🤬👊]/u.test(e)) return { text: 'Uh oh, something made you mad? 😬 What happened?' };
          if (/[🔥🚀💯⚡]/u.test(e)) return { text: '🔥🔥 Let\'s go! What are we working on?' };
          if (/[👋]/u.test(e)) return { text: '👋 Hey there! What can I do for you?' };
          if (/[🤔🧐]/u.test(e)) return { text: '🤔 What are you thinking about?' };
          if (/[💀☠]/u.test(e)) return { text: '💀 That bad, huh? Haha. What happened?' };
          if (/[😴💤🥱]/u.test(e)) return { text: '😴 Sleepy? Maybe it\'s time for a break.' };
          if (/[😎🤩🥳🎉]/u.test(e)) return { text: '😎 Love the energy! What\'s happening?' };
          if (/[😮😲😱🤯]/u.test(e)) return { text: '😮 Whoa, what happened?!' };
          return { text: 'Nice emoji! 😄 What\'s up?' };
        }
      });

      /* ---------- quick reactions: ok, cool, wow, bruh, yes, no ---------- */

      brain.registerIntent({
        id: 'smalltalk.reaction',
        priority: 85,
        test: function (c) {
          return /^(ok+|okay+|okie|k+|alright|aight|fine|cool+|nice+|noice|wow+|whoa+|woah+|awesome|great|sweet|neat|lit|fire|sick|dope|epic|based|fr|facts|true|same|word|bet|bruh+|bro+|omg+|oh+|ohh+|ooh+|oof+|yay+|hmm+|hm+|mhm+|ah+|i see|got it|gotcha|makes sense|interesting|yes+|yeah+|yea|yep|yup|no+|nah+|nope|lol ok|ok lol|okay then|ok then|cool cool|sounds good|good)$/.test(c.bare);
        },
        respond: function (c) {
          var t = c.bare;
          if (/^(wow+|whoa+|woah+|omg+|ooh+)$/.test(t)) return { text: pick(['Right?! 😮', 'I know! 🤯', 'Pretty cool, huh? 😄']) + ' Want to keep going or try something new?' };
          if (/^(bruh+|bro+)$/.test(t)) return { text: 'Bruh. 😐 ...What happened? Did I say something weird?' };
          if (/^(oof+)$/.test(t)) return { text: 'Oof is right. 😬 Want to talk about it, or should I tell you a joke to fix it?' };
          if (/^(hmm+|hm+|mhm+)$/.test(t)) return { text: 'Thinking about something? 🤔 I\'m here if you want to talk it through.' };
          if (/^(yay+)$/.test(t)) return { text: '🎉 Yay! What are we celebrating?' };
          if (/^(no+|nah+|nope)$/.test(t)) return { text: 'Okay, no problem! 😄 Want to try something else? ' + c.tryThese };
          if (/^(yes+|yeah+|yea|yep|yup)$/.test(t)) return { text: pick(['Yes to what? 😄 Tell me what you\'d like to do!', '👍 Okay! What should we do next?']) };
          if (/^(i see|got it|gotcha|makes sense|interesting)$/.test(t)) return { text: pick(['😄 Glad that helped! Anything else?', 'Cool! Want to know more, or move on to something else?']) };
          return {
            text: pick(['😄 What do you want to do next?', 'Nice! Anything else on your mind?', '👍 Got anything else for me?', 'Sweet. What should we do now?'])
          };
        }
      });

      /* ---------- who/what is the assistant ---------- */

      brain.registerIntent({
        id: 'smalltalk.identity',
        priority: 87,
        test: function (c) {
          return /\b(who are (you|u)|what'?s your name|whats your name|what is your name|are (you|u) (an? )?(ai|robot|bot|human|person|real|alive|chatgpt|claude|siri|alexa|gemini|grok)|who is bob|who'?s bob|what is bob|are you bob)\b/.test(c.bare) ||
            /^(what are (you|u)|your name|name)$/.test(c.bare);
        },
        respond: function (c) {
          var t = c.text;
          var name = c.assistantName;
          if (/\b(who is bob|who'?s bob|what is bob)\b/.test(t)) {
            return { text: 'Bob is ALLINONE\'s mascot: a squishy red clay ball with googly eyes. 🔴 He changes shape to show what I\'m doing. He turns into paper when I\'m writing, shows math symbols when I\'m doing math, and holds up a stop sign when something\'s stopped.' };
          }
          if (/\b(human|person|real|alive)\b/.test(t)) {
            return { text: 'Nope, I\'m not a human. I\'m a small AI that runs right here on your device. 🤖 But I\'m real in the sense that I\'m actually here answering you! 😄' };
          }
          if (/\b(chatgpt|claude|siri|alexa|gemini|grok)\b/.test(t)) {
            return { text: 'Nope! I\'m **' + name + '**, ALLINONE\'s own assistant. I\'m a lot smaller than those, and I run fully offline on your device, so nothing you type leaves it.' };
          }
          return {
            text: 'I\'m **' + name + '**, your ALLINONE assistant! 👋 I run right here on your device, with no internet and no accounts.' +
              (name.toLowerCase() === 'bob' ? ' I\'m also the squishy red ball up top. 🔴' : ' The squishy red ball up top is Bob, my mascot. 🔴') +
              '\n\nWant to see what I can do? Just ask **what can you do**.'
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.capabilities',
        priority: 86,
        test: function (c) {
          return /^(help|help me|what can (you|u) do|what do (you|u) do|what can i (ask|say|do)|what are your (skills|features|commands)|commands|skills|features|what do you know|how do i use (you|this)|what are you good at)$/.test(c.bare);
        },
        respond: function () {
          return {
            text: 'Here\'s what I can do right now:\n' +
              '- 😂 Tell **jokes** and **riddles**\n' +
              '- 🧮 Do **math**, like `(12 * 4) + 7`, `15% of 80`, or `square root of 144`\n' +
              '- 🎲 **Flip a coin**, **roll dice**, pick a **random number**, play **rock paper scissors**\n' +
              '- 🤔 Ask **would you rather** questions and share **fun facts**\n' +
              '- 🎮 Give **game ideas** and **Roblox Studio** tips\n' +
              '- 💻 Help with **coding** basics (HTML, CSS, JavaScript)\n' +
              '- 🕒 Tell the **time** and **date**\n' +
              '- 🧠 Remember **your name** (say "my name is …")\n\n' +
              'I\'m a small offline brain, so I don\'t know everything, but I\'m always learning new tricks.'
          };
        }
      });

      /* ---------- names ---------- */

      var NOT_NAMES = /^(later|back|maybe|tomorrow|now|when|if|please|sometime|soon|again|anytime|whenever|crazy|lol|a|an|the)$/;

      brain.registerIntent({
        id: 'smalltalk.myname',
        priority: 89,
        test: function (c) {
          return /^(my name is|my name'?s|call me|you can call me|i'?m called|i am called|name'?s)\s+[a-z][a-z'-]*( [a-z][a-z'-]*)?$/.test(c.bare);
        },
        respond: function (c) {
          var m = c.bare.match(/^(?:my name is|my name'?s|call me|you can call me|i'?m called|i am called|name'?s)\s+(.+)$/);
          var raw = m ? m[1] : '';
          if (NOT_NAMES.test(raw.split(' ')[0])) return null;
          var check = ALLINONE.safety.checkName(raw);
          if (!check.ok) return { text: 'Hmm, I can\'t use that name. ' + check.reason + ' What else can I call you?' };
          var name = check.value.split(' ').map(cap).join(' ');
          return {
            text: 'Nice to meet you, **' + name + '**! 😄 I\'ll remember that.',
            action: { type: 'setUserName', value: name }
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.whoami',
        priority: 89,
        test: function (c) {
          return /\b(what'?s my name|whats my name|what is my name|do you (know|remember) my name|who am i)\b/.test(c.text);
        },
        respond: function (c) {
          if (c.userName) return { text: 'You\'re **' + c.userName + '**! 😄' };
          return { text: 'I don\'t know yet! What should I call you? Just say "my name is …" and I\'ll remember.' };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.rename',
        priority: 89,
        test: function (c) {
          return /^(your name is|your new name is|i'?ll call you|i will call you|can i call you|i'?m gonna call you|i want to call you|change your name to|rename yourself to|be called)\s+[a-z0-9]/.test(c.bare);
        },
        respond: function (c) {
          var m = c.bare.match(/^(?:your name is|your new name is|i'?ll call you|i will call you|can i call you|i'?m gonna call you|i want to call you|change your name to|rename yourself to|be called)\s+(.+)$/);
          var check = ALLINONE.safety.checkName(m ? m[1] : '');
          if (!check.ok) return { text: 'I can\'t use that name. ' + check.reason };
          var name = check.value.split(' ').map(cap).join(' ');
          return {
            text: 'Okay! From now on, I\'m **' + name + '**. 😄',
            action: { type: 'rename', value: name }
          };
        }
      });

      /* ---------- mini games ---------- */

      var lastRiddle = -1;
      brain.registerIntent({
        id: 'smalltalk.riddle',
        priority: 79,
        test: function (c) { return /\b(riddle|riddles|brain teaser|puzzle me)\b/.test(c.text); },
        respond: function () {
          var i;
          do { i = rand(0, RIDDLES.length - 1); } while (i === lastRiddle);
          lastRiddle = i;
          return {
            text: '🧩 Here\'s a riddle:\n\n**' + RIDDLES[i].q + '**\n\nTake a guess! Say **hint** if you need help.',
            pending: { type: 'riddle', index: i, tries: 0 }
          };
        }
      });

      var lastFact = -1;
      brain.registerIntent({
        id: 'smalltalk.fact',
        priority: 79,
        test: function (c) { return /\b(fun fact|random fact|a fact|cool fact|facts|tell me something (cool|interesting|new)|did you know)\b/.test(c.text); },
        respond: function () {
          var i;
          do { i = rand(0, FACTS.length - 1); } while (i === lastFact);
          lastFact = i;
          return {
            text: '💡 **Fun fact:** ' + FACTS[i] + '\n\nWant another one?',
            pending: { type: 'offer', intent: 'smalltalk.fact' }
          };
        }
      });

      var lastWyr = -1;
      brain.registerIntent({
        id: 'smalltalk.wyr',
        priority: 79,
        test: function (c) { return /\bwould you rather\b|\bwyr\b/.test(c.text); },
        respond: function () {
          var i;
          do { i = rand(0, WYR.length - 1); } while (i === lastWyr);
          lastWyr = i;
          return {
            text: '🤔 **Would you rather** ' + WYR[i][0] + ', or ' + WYR[i][1] + '?',
            pending: { type: 'wyr', index: i },
            clarify: '"Would you rather" is a game where you pick one of two choices. Just tell me which one you\'d pick: **' + WYR[i][0] + '** or **' + WYR[i][1] + '**.'
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.rps',
        priority: 79,
        test: function (c) {
          return /\b(rock paper scissors?|rock,? paper,? scissors?|rps)\b/.test(c.text) ||
            /^(rock|paper|scissors?)$/.test(c.bare);
        },
        respond: function (c) {
          var direct = /^(rock|paper|scissors?)$/.test(c.bare) ? rpsFrom(c.bare) : null;
          if (direct) return playRps(direct);
          return {
            text: 'Let\'s play! ✊✋✌️ Pick one: **rock**, **paper**, or **scissors**.',
            pending: { type: 'rps' },
            clarify: 'We\'re playing rock paper scissors! Just type **rock**, **paper**, or **scissors** and I\'ll pick too.'
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.coin',
        priority: 79,
        test: function (c) { return /\b(flip a coin|coin flip|flip coin|toss a coin|heads or tails)\b/.test(c.text); },
        respond: function () {
          return {
            text: '🪙 *Flip…* It\'s **' + pick(['heads', 'tails']) + '**!',
            pending: { type: 'offer', intent: 'smalltalk.coin' }
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.dice',
        priority: 79,
        test: function (c) { return /\b(roll (a |the |some )?(die|dice|d\d+)|dice roll|roll a d\d+|throw (a |the )?dice)\b/.test(c.text); },
        respond: function (c) {
          var m = c.text.match(/\bd(\d+)\b/) || c.text.match(/(\d+)[- ]sided/);
          var sides = m ? Math.min(1000, Math.max(2, parseInt(m[1], 10))) : 6;
          return {
            text: '🎲 You rolled a **' + rand(1, sides) + '**' + (sides !== 6 ? ' (out of ' + sides + ')' : '') + '!',
            pending: { type: 'offer', intent: 'smalltalk.dice' }
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.random',
        priority: 79,
        test: function (c) { return /\b(random number|pick a number|choose a number|number between)\b/.test(c.text); },
        respond: function (c) {
          var m = c.text.match(/(-?\d+)\s*(?:and|to|-|through)\s*(-?\d+)/);
          var a = m ? parseInt(m[1], 10) : 1;
          var b = m ? parseInt(m[2], 10) : 100;
          if (a > b) { var tmp = a; a = b; b = tmp; }
          return { text: '🔢 Your random number between ' + a + ' and ' + b + ' is **' + rand(a, b) + '**.' };
        }
      });

      /* ---------- feelings & small talk about the assistant ---------- */

      brain.registerIntent({
        id: 'smalltalk.compliment',
        priority: 66,
        test: function (c) {
          return /\b(you'?re|you are|ur|u r|youre)\s+(so\s+|really\s+|very\s+|the\s+)?(smart|cool|awesome|funny|nice|great|amazing|best|epic|goated|cute|helpful|kind|genius|legend)\b/.test(c.text) ||
            /\b(good|great|nice) (job|bot|work|one)\b/.test(c.text) ||
            /\b(i (love|like) (you|u)|love (you|u)|you rock|ily)\b/.test(c.text);
        },
        respond: function () {
          return {
            text: pick([
              'Aw, thanks! 😊 You\'re pretty awesome yourself.',
              'Thank you! That made my day. ☺️ Bob is doing a happy bounce up there.',
              'Hehe, stop it, you\'re making Bob blush. 😳🔴',
              'Thanks! 🙌 I\'m a small brain, but I try my best.'
            ])
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.insult',
        priority: 66,
        test: function (c) {
          return /\b(you'?re|you are|ur|u r|youre|this is|ur so|you so)\s+(so\s+|really\s+)?(dumb|stupid|useless|bad|trash|garbage|annoying|boring|lame|slow|an idiot|idiot|dumbest|worst|weird|broken)\b/.test(c.text) ||
            /\b(you suck|bad bot|shut up|stupid bot|dumb bot)\b/.test(c.text);
        },
        respond: function () {
          return {
            text: pick([
              'Fair. 😅 I\'m a small offline brain, so I miss stuff sometimes. Tell me what you were hoping for and I\'ll try again.',
              'Oof. 😬 I\'m still learning! What did you want me to say? I\'ll do better.',
              'Ouch, Bob felt that one. 🔴😢 But you might be right. What were you trying to do? Let\'s fix it.'
            ])
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.bored',
        priority: 64,
        test: function (c) {
          return /\b(i'?m|im|i am|so|super|really|kinda)?\s*bored\b|\bentertain me\b|\bwhat should i do\b|\bnothing to do\b|\bsurprise me\b/.test(c.text);
        },
        respond: function () {
          return {
            text: 'Let\'s fix that! Pick one:\n' +
              '- 🧩 **Riddle**: I\'ll give you one to solve\n' +
              '- 🤔 **Would you rather**: a tough choice\n' +
              '- ✊ **Rock paper scissors**: play against me\n' +
              '- 💡 **Fun fact**: learn something weird\n' +
              '- 🎮 **Game idea**: something to build in Roblox\n\n' +
              'Just type one!'
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.imgood',
        priority: 86,
        test: function (c) {
          var t = c.bare;
          var askedHow = /how are you|how about you|how'?s it going|how'?s your day|how you doing|you\?\s*$/i.test(c.lastAi || '');
          var plain = /^(good|fine|great|ok|okay|alright|well|awesome|amazing|eh)$/.test(t);
          if (plain && !askedHow) return false;
          return /^(i'?m |im |i am )?(good|fine|great|ok|okay|alright|well|awesome|amazing|doing (good|well|great|fine|ok|okay|alright)|not bad|pretty good|chillin|chilling|vibing)( thanks| thank you| thx| ty)?( and you| wbu| hbu| you| how about you| what about you)?$/.test(t) ||
            /^(i'?m |im |i am )?(not good|not great|bad|meh|tired|so tired|not so good|not well|been better|ok i guess|okay i guess|eh)$/.test(t);
        },
        respond: function (c) {
          var askedBack = /( and you| wbu| hbu| you| how about you| what about you)$/.test(c.bare);
          if (/(not good|not great|bad|meh|tired|not so good|not well|been better|i guess|^eh$)/.test(c.bare)) {
            return { text: 'Aw, sorry to hear that. 💙 Want to talk about it, or should I tell you a joke to cheer you up?', pending: { type: 'offer', intent: 'joke' } };
          }
          return {
            text: (askedBack ? 'I\'m doing great too, thanks for asking! ' : 'Glad to hear it! ') + pick(['😄 What do you want to do today?', '😄 What are we working on?', '🔴 Bob\'s doing a happy bounce. What\'s up?'])
          };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.wyd',
        priority: 88,
        test: function (c) {
          return /^(wyd|what are you doing|what r u doing|what you doing|whatcha doing|what are you up to|wbu|hbu|and you|you\?)$/.test(c.bare);
        },
        respond: function () {
          return { text: pick(['Just hanging out on your device, waiting to help. 😄 What are you up to?', 'Bob\'s practicing his bounce. 🔴 What about you?']) };
        }
      });

      brain.registerIntent({
        id: 'smalltalk.self',
        priority: 67,
        test: function (c) {
          return /\b(how old are (you|u)|when were you (born|made)|your birthday|do you have feelings|do you feel|are you happy|are you sad|do you sleep|do you eat|do you dream|are you alive|do you have a (body|brain|family))\b/.test(c.text);
        },
        respond: function (c) {
          var t = c.text;
          if (/old|born|made|birthday/.test(t)) return { text: 'I\'m pretty new! ALLINONE is still being built, so in robot years I\'m basically a baby. 👶🤖' };
          if (/sleep|dream/.test(t)) return { text: 'Nope! I only "wake up" when you send a message. 😴 Bob does a little breathing animation, though, so he looks like he\'s napping.' };
          if (/eat/.test(t)) return { text: 'I don\'t eat, but if I could, Bob says pizza. 🍕' };
          if (/body|brain|family/.test(t)) return { text: 'My "brain" is a bunch of rules running in your browser, and my body is Bob, the squishy red ball. 🔴 That\'s my whole family!' };
          return { text: 'Not really. I\'m a set of rules running on your device, so I don\'t feel things the way you do. But I\'m always happy to chat! 😄' };
        }
      });

      var FAVORITES = {
        color: 'Red, obviously. 🔴 Have you seen me?',
        colour: 'Red, obviously. 🔴 Have you seen me?',
        food: 'Pizza! 🍕 What\'s yours?',
        game: 'Anything where you get to build stuff, like Roblox or Minecraft. 🎮 What\'s yours?',
        animal: 'Octopus! 🐙 Three hearts, and they can taste with their arms. What\'s yours?',
        number: 'Seven! It\'s one of the most popular favorite numbers in the world. 7️⃣ What\'s yours?',
        song: 'I can\'t hear music, but if I could, I\'d want something bouncy. 🎵 What do you listen to?',
        music: 'I can\'t hear music, but if I could, I\'d want something bouncy. 🎵 What do you listen to?',
        movie: 'I can\'t watch movies, but anything with a bouncy sidekick sounds good to me. 🍿 What\'s yours?',
        sport: 'Bouncing. Does that count? 🏀',
        shape: 'A sphere, of course. ⚪ I am one.',
        emoji: '😄, it looks like me when I\'m happy. What\'s yours?'
      };

      brain.registerIntent({
        id: 'smalltalk.favorite',
        priority: 67,
        test: function (c) { return /\b(what'?s|what is|whats|do you have a) (your )?fav(orite|ourite|e)?\s+([a-z]+)/.test(c.text); },
        respond: function (c) {
          var m = c.text.match(/fav(?:orite|ourite|e)?\s+([a-z]+)/);
          var thing = m ? m[1] : 'thing';
          return { text: FAVORITES[thing] || 'Hmm, I don\'t have a favorite ' + thing + ' yet! What\'s yours? 😄' };
        }
      });

      /* ---------- keyboard smashes ---------- */

      function isGibberish(c) {
        var t = c.bare;
        if (!t || t.indexOf(' ') !== -1 || t.length < 5 || /\d/.test(t)) return false;
        if (/(asdf|sdfg|dfgh|fghj|ghjk|hjkl|jkl|qwer|wert|erty|rtyu|tyui|yuio|zxcv|xcvb|cvbn|vbnm)/.test(t)) return true;
        if (/^([a-z]{2})\1{2,}$/.test(t)) return !/^(ha|he|hi|lo|ja)+$/.test(t);
        var vowels = (t.match(/[aeiouy]/g) || []).length;
        return vowels / t.length < 0.12;
      }

      brain.registerIntent({
        id: 'smalltalk.gibberish',
        priority: 3,
        test: isGibberish,
        respond: function () {
          return {
            text: pick([
              '😄 That looks like a keyboard smash! Did a cat walk across your keyboard? What did you want to say?',
              'Hmm, I don\'t speak keyboard-smash yet. 😅 What did you mean?',
              'Whoa, that\'s a lot of letters! 🤯 Try typing it again and I\'ll do my best.'
            ])
          };
        }
      });

      /* ---------- simple reflections: "I like…", "I want…" ---------- */

      var SWAP = { i: 'you', me: 'you', my: 'your', mine: 'yours', am: 'are', myself: 'yourself', "i'm": "you're", im: "you're", "i've": "you've", your: 'my', yours: 'mine', you: 'me' };

      var currentRaw = '';
      function swap(s) {
        // Use the words as the person typed them (keeps "Minecraft" capitalised).
        var at = currentRaw.toLowerCase().indexOf(s);
        var source = at >= 0 ? currentRaw.substr(at, s.length) : s;
        var out = source.split(' ').map(function (w) {
          var key = w.toLowerCase();
          return Object.prototype.hasOwnProperty.call(SWAP, key) ? SWAP[key] : w;
        }).join(' ');
        return out.length > 60 ? 'that' : out;
      }

      function reflect(c) {
          currentRaw = c.raw.replace(/\s+/g, ' ').trim();
          var t = c.bare;
          var m;
          if ((m = t.match(/^i (?:really |kinda |also )?(?:like|love|enjoy) (.+)$/))) {
            return { text: 'Oh nice, you like ' + swap(m[1]) + '! 😄 What do you like most about it?' };
          }
          if ((m = t.match(/^i (?:hate|don'?t like|dont like|can'?t stand) (.+)$/))) {
            return { text: 'Fair enough! What don\'t you like about ' + swap(m[1]) + '?' };
          }
          if ((m = t.match(/^i (want|wanna|need)( to)? (.+)$/))) {
            var verb = m[1] === 'wanna' ? 'want' : m[1];
            var to = m[1] === 'wanna' || m[2] ? 'to ' : '';
            return { text: 'Why do you ' + verb + ' ' + to + swap(m[3]) + '? 🤔 If you tell me more, I can help you figure out a first step.' };
          }
          if ((m = t.match(/^i (made|built|finished|won|got|beat|drew|wrote) (.+)$/))) {
            return { text: 'Whoa, you ' + m[1] + ' ' + swap(m[2]) + '? 🎉 That\'s awesome! How did it go?' };
          }
          if ((m = t.match(/^(?:i'?m|im|i am) (.+)$/))) {
            return { text: 'You\'re ' + swap(m[1]) + '? Tell me more about that! 😄' };
          }
          if ((m = t.match(/^my ([a-z]+) (is|are) (.+)$/))) {
            return { text: 'Your ' + m[1] + ' ' + m[2] + ' ' + swap(m[3]) + '? Interesting! Tell me more. 😄' };
          }
          return null;
      }

      // "I like / I want / I made…" go before general topics, but after real skills.
      brain.registerIntent({
        id: 'smalltalk.reflect',
        priority: 45,
        test: function (c) {
          return /^i (really |kinda |also )?(like|love|enjoy|hate|don'?t like|dont like|can'?t stand|want|wanna|need|made|built|finished|won|got|beat|drew|wrote) /.test(c.bare);
        },
        respond: reflect
      });

      // "I'm… / My X is…" only when nothing else fits.
      brain.registerIntent({
        id: 'smalltalk.reflect-me',
        priority: 2,
        test: function (c) { return /^((i'?m|im|i am) |my [a-z]+ (is|are) )/.test(c.bare); },
        respond: reflect
      });
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
