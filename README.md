# ALLINONE

A local-first AI desktop workspace by NOT USED INC.

## v0.1
- First-launch setup wizard
- Display name and Safe Mode
- Local settings and chat-history storage
- Chat, Projects, and Settings
- Electron security defaults
- Demo Mode while the local inference engine is being built
- Windows NSIS installer configuration

## Run
npm install
npm start

## Build Windows installer
npm run dist

Output: release/ALLINONE-Setup-0.1.0.exe

Never commit API keys or model weights.
## Chat layout
Modern AI chat design: a sidebar with your saved chats (grouped by day), a New chat button, a centered start screen with idea cards, replies written out word by word, Copy / Try again buttons, and a Stop button while a reply is being made. Chats are saved only in your browser.

Model picker in the message box (like Claude's): **Offline Lite** is the built-in brain that runs today. ALLINONE's own models (ONE-1, ONE-2, ONE-3.x, ONE-4) show as "Coming soon" until they are actually released.

## Conversation skills
`js/smalltalk.js` makes the built-in brain feel smarter in everyday chat: it explains its last answer when you say "what?" (even explaining its own jokes), reacts to laughs and evil laughs (muhahaha 😈), emojis and quick replies (ok, wow, bruh), remembers your name, follows up on "want another?", and plays riddles, rock paper scissors, would you rather, coin flips, dice and fun facts.

## Bob the Ball (mascot)
Bob is ALLINONE's squishy red clay mascot. He lives in the header, the setup screen, chat avatars, and the browser tab icon.
- Moods: idle, thinking, writing (turns into paper), math, happy, stop (stop sign), pause (pause sign)
- See every mood at `/bob.html`
- Code: `js/bob.js` (drawing + moods) and `css/bob.css` (animations)
