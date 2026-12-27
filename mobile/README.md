# OpenJarvis Mobile

A standalone, phone-first PWA in `/mobile`. It can be hosted as a static GitHub Pages site and installed from Android Chrome.

## Features
- Responsive Android-first chat UI
- Gemini API connection (default model: `gemini-3.5-flash-lite`)
- Multiple saved conversations with a chat-history drawer and per-chat delete
- Bottom navigation for Chat, Chats and Settings
- Local chat history and on-device settings
- Browser speech-to-text when supported
- Optional spoken assistant replies using the phone's built-in speech synthesis (Urdu/Hindi/English language selection is automatic where possible)
- PWA manifest and offline app shell

## API key setup
1. Open [Google AI Studio API keys](https://aistudio.google.com/apikey).
2. Create a Gemini API key and check that the project has Free Tier access.
3. Open Jarvis Mobile → Settings and paste the key.
4. Save, then send a message.

Free access is subject to Google's project eligibility, model availability and rate limits. Do not attach billing if you want to avoid paid API usage. If Google shows "Free tier unavailable", the API may reject requests; this app cannot bypass that restriction.

The key is saved in this browser's local storage. This is convenient for a personal phone but not suitable for shared devices. The key is never written to this repository.

## GitHub Pages
The workflow at `.github/workflows/mobile-pages.yml` publishes only this folder to GitHub Pages when changes are pushed to `main`. In repository Settings → Pages, set the source to **GitHub Actions**. After the workflow succeeds, the app URL is:

`https://u3544876-ops.github.io/OpenJarvis/`

The workflow deploys the mobile app from the `mobile/` directory as the site root.