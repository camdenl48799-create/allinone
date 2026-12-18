# ALLINONE

A local-first AI desktop workspace by NOT USED INC.

## v0.1
- First-launch setup wizard
- Display name and Safe Mode
- Local settings and chat-history storage
- Chat, Projects, and Settings
- Electron security defaults
- Demo Mode while the local inference engine is being built
- Windows single-file publishing configuration
- Windows CI build and Safe Mode regression checks

## Run
npm install
npm start

## Build Windows installer
npm run dist

Output: release/ALLINONE-Setup-0.1.0.exe

Never commit API keys or model weights.
## Landing page
`/welcome` is the ALLINONE landing page: a live Bob who watches your cursor, "One AI. Every project.", Bob's moods, features, privacy, what's next (Offline Lite → ONE-1 → launch), and a countdown to the March 27, 2027 launch. Works in dark and light mode, on phone and PC.

## ALLINONE's own AI only
ALLINONE only uses its own AI. No AI models or services from other companies (no Llama, Qwen, Phi, ChatGPT, and so on).

- **Offline Lite** (`js/brain.js` + `js/smalltalk.js`) is the brain that runs today. It's built in, instant, and works with no internet.
- **ONE-1** is ALLINONE's own AI, made from scratch. Train it for free with the Colab notebook in [`one/`](one/README.md) (about an hour), then upload the `models` folder. It turns on in the model picker by itself and runs on people's devices with our own code (`js/one-runtime.js`).
- **ONE-2, ONE-3.x and ONE-4** are planned bigger versions, shown as "Coming soon".
- **The on-device engine is ready for ONE models.** When a ONE model exists, it can run on each person's phone or computer (WebGPU, `js/ai-engine.js` + `js/llm-worker.js`), only while ALLINONE is open, with no servers and no API keys. Set the model to `available: true` and `source: 'WebLLM'` in `js/engine-catalog.js`. Until then the engine stays off and downloads nothing.
- Older versions briefly offered outside models. If one was downloaded, ALLINONE deletes it automatically to free up space.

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
