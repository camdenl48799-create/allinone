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
## Bob the Ball (mascot)
Bob is ALLINONE's squishy red clay mascot. He lives in the header, the setup screen, chat avatars, and the browser tab icon.
- Moods: idle, thinking, writing (turns into paper), math, happy, stop (stop sign), pause (pause sign)
- See every mood at `/bob.html`
- Code: `js/bob.js` (drawing + moods) and `css/bob.css` (animations)
