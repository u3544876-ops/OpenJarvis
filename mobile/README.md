# OpenJarvis Mobile

A standalone, phone-first PWA in `/mobile`. It can be hosted as a static GitHub Pages site and installed from Android Chrome.

## Features
- Responsive Android-first chat UI
- OpenRouter API connection (default model: `anthropic/claude-sonnet-4.5`)
- Multiple saved conversations with a chat-history drawer and per-chat delete
- Bottom navigation for Chat, Chats and Settings
- Local chat history and on-device settings
- Browser speech-to-text when supported
- Optional spoken assistant replies using the phone's built-in speech synthesis (Urdu/Hindi/English language selection is automatic where possible)
- Live voice conversation mode: speak, hear Jarvis reply, and continue hands-free while the page remains open
- PWA manifest and offline app shell

## API key setup
1. Open [OpenRouter API keys](https://openrouter.ai/keys).
2. Create an OpenRouter key and ensure your account has access/credits for the Claude model you choose.
3. Open Jarvis Mobile → Settings and paste the key beginning with `sk-or-`.
4. Keep the model ID as `anthropic/claude-sonnet-4.5` or enter another Claude model ID available to your OpenRouter account.
5. Save, then send a message.

Model access, pricing, free availability and rate limits depend on OpenRouter and the selected provider. A single OpenRouter key can be used with supported models, but the model ID must be selected in Settings.

The key is saved in this browser's local storage and sent directly from the phone's browser to OpenRouter. This is convenient for a personal phone but is not secure for a public/shared app or shared device. Never commit the key to GitHub. A private backend proxy is recommended before making this app public.

## GitHub Pages
The workflow at `.github/workflows/mobile-pages.yml` publishes only this folder to GitHub Pages when changes are pushed to `main`. In repository Settings → Pages, set the source to **GitHub Actions**. After the workflow succeeds, the app URL is:

`https://u3544876-ops.github.io/OpenJarvis/`

The workflow deploys the mobile app from the `mobile/` directory as the site root.

## Voice mode notes

Live voice and wake-phrase recognition use the browser Web Speech API. Support and Urdu/Hindi recognition quality depend on the Android browser and installed speech services. Keep the app open, the screen awake, and microphone permission granted. A GitHub Pages PWA cannot continuously listen after it is closed or reliably run a wake word in the background; native Android integration would be needed for that.
