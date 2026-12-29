# Panelize

<p align="center">
  <a href="README.md"><strong>English</strong></a> |
  <a href="README.zh-CN.md"><strong>简体中文</strong></a> |
  <a href="README.ja.md"><strong>日本語</strong></a>
</p>

<p align="center">
  <img src="assets/screenshots/promo-en.gif" alt="Panelize demo: ask ChatGPT, Claude, Gemini and DeepSeek at once and compare answers side by side" width="800">
  <br>
  <a href="https://youtu.be/kCRXBVeXbrA">▶ Watch the HD video</a> · <a href="https://panelize.dev">🌐 panelize.dev</a>
</p>

<p align="center">
  <strong>Stop switching tabs. Start comparing AI responses side by side.</strong>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/v/iokalaafkmjffolodkkgbbccmofbglii?label=Chrome%20Web%20Store&color=4285F4" alt="Chrome Web Store version"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/users/iokalaafkmjffolodkkgbbccmofbglii?color=brightgreen" alt="Chrome Web Store users"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/rating/iokalaafkmjffolodkkgbbccmofbglii" alt="Chrome Web Store rating"></a>
  <a href="https://github.com/Manho/Panelize"><img src="https://img.shields.io/github/stars/Manho/Panelize?style=flat" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License">
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/Microsoft%20Edge-Add--ons-0078D7.svg" alt="Microsoft Edge Add-ons"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/badge/Add%20to%20Chrome%20%E2%80%94%20it%27s%20free-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Add to Chrome — it's free"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/Add%20to%20Edge%20%E2%80%94%20it%27s%20free-0078D7?style=for-the-badge" alt="Add to Edge — it's free"></a>
</p>

<p align="center">
  <sub>2,000+ Chrome Web Store users · 4.9★ (14 ratings) · Free &amp; MIT-licensed · No API keys required</sub><br>
  <sub>If Panelize saves you time, a ⭐ on GitHub helps other people find it.</sub>
</p>

---

## Why Panelize?

Panelize is a free, open-source Chrome and Microsoft Edge extension that sends one prompt—along with images or documents—to ChatGPT, Claude, Gemini, Grok, DeepSeek, and other AI assistants at the same time and shows every answer side by side in one window. Built-in panels load each provider's real website with your existing login, so no API keys or extra subscriptions are required.

Need models outside the built-in list? You can also add almost any AI chat website (`Perplexity`, `Mistral Le Chat`, `Poe`, `HuggingChat`, `muse.ai`, `Open WebUI`) or connect local and cloud OpenAI-compatible APIs (`Ollama` with zero CORS setup, `LM Studio`, `vLLM`, `OpenRouter`, `DeepSeek API`) right alongside your built-in panels.

**One window. One prompt. Multiple AI responses—side by side.**

---

## Features at a Glance

### 🎯 Ask Once, Compare All (with Verified Delivery)

Send one prompt from the unified input bar to up to 12 selected panels at once—chosen from 14 built-in providers (13 AI chatbots plus Google AI Mode) and any custom AI websites or APIs. Plain-text **Send All** and **Fill** verify per-panel delivery before clearing the shared draft—if a panel fails, your draft stays intact and you can retry only the failed panels.

### 📎 Unified Document & Image Uploads

Attach **PDF, DOCX, TXT, Markdown, CSV, JSON, YAML, XML, TSV, LOG**, and images once in the shared input bar. Attachments use an explicit **Fill → Submit** verification step with one-click **Retry Failed** per panel, gracefully skip panels that don't support a file type, and automatically inline plain-text files for Custom API panels. Read the [PDF & Document Upload Guide](https://panelize.dev/guides/send-pdf-to-multiple-ai-models/).

### 📐 23 Layouts & In-Window Panel Controls

Choose from **23 layouts** supporting up to **20 panels** (`1×1`–`1×12`, `1×20`, `2×1`–`2×6`, `3×1`–`3×3`, `4×2`) with draggable resizable columns, plus full in-window workspace control:
- **Mute / Exclude (session-only):** Temporarily exclude any panel from `Send All`, `Fill`, and `Share` without closing its conversation.
- **Maximize & Restore:** Expand any single panel into a full-window overlay to read long answers comfortably, then restore in one click with zero reload.
- **Lossless Drag-and-Drop Reorder:** Drag panel headers to reorder panels using Chromium's native `Element.prototype.moveBefore()`—preserving live iframes and Custom API turns without reloading, automatically synced with Settings.
- **Live Tab / Popup Mode Switching & Multi-Account Gemini:** Switch between a browser tab and a standalone popup window without reloading active chats, and switch Gemini accounts (`/u/0`–`/u/9`) per panel.

<p align="center">
  <img src="assets/screenshots/select-layout.png" alt="Panelize layout selector showing 22 layouts up to 12 panels" width="600">
</p>

### 🧩 Custom AI Websites & OpenAI-Compatible APIs

Add new models and services without waiting for an extension update:
- **AI Websites & Self-Hosted Web UIs:** Paste URLs such as `Perplexity`, `Mistral Le Chat`, `Poe`, `HuggingChat`, `muse.ai`, `Open WebUI`, `LibreChat`, or `LobeChat` with per-site runtime permissions (including companion cookie-sync origins for HTTPS sites when needed to stay signed in) and generic composer support.
- **OpenAI-Compatible APIs:** Connect local servers (`Ollama` works out of the box with zero CORS setup, `LM Studio`, `vLLM`) or cloud endpoints (`OpenRouter`, `DeepSeek API`, `OpenAI`) with `/models` discovery in Settings (clicking **Load models** requests that origin's permission before saving and queries its same-origin `/models` endpoint, sending your API key if entered), streaming Markdown/code rendering, image and plain-text file attachments, and strictly device-local `IndexedDB` API key storage.
- Read the [Custom AI & API Setup Guide](https://panelize.dev/guides/add-custom-ai-and-api/) for step-by-step examples.

<p align="center">
  <img src="assets/screenshots/custom-hybrid.png" alt="Panelize hybrid comparison: ChatGPT web session, Perplexity custom website, and local Ollama API side by side" width="800">
</p>

### 📸 Share Comparison as Image

Turn any multi-model comparison into a clean, shareable image to copy to your clipboard or download as PNG, complete with an editable prompt header. Capture the **Current view** or stitch **Full answers** from your latest prompt down.

<p align="center">
  <img src="assets/screenshots/share-en.webp" alt="Example Panelize shared comparison image showing ChatGPT, Claude, and Gemini responses side by side" width="760">
</p>

### 📚 Prompt Library & Temporary Chat

- **Prompt Library:** Save reusable prompts with categories, tags, JSON import/export, and variables like `{topic}`.
- **Temporary Chat for All:** Toggle incognito/temporary mode in one click across supported built-in providers (ChatGPT, Claude, Gemini, Grok, Yuanbao, Google AI Studio) and Custom Web AI sites (such as Perplexity).

### 🔒 Privacy & Permissions

- **No Panelize server, no tracking, no analytics:** The extension has no backend relay and collects no telemetry. All source code is public under the MIT license.
- **Direct to your chosen providers:** Prompts and attached files go directly from your browser to the AI provider websites or API endpoints you select, under their own privacy policies and terms.
- **Browser-managed storage & local-only API keys:** Supported preferences use browser-managed storage (and may sync through Chrome Sync when enabled). Prompt Library and custom provider configs stay in local browser storage. Optional Custom API keys are stored **strictly on your local device in `IndexedDB`**—never synced via Chrome Sync, never included in JSON exports, and sent solely in `Authorization: Bearer` headers to your configured endpoint URL (and its same-origin `/models` discovery endpoint when loading models in Settings).
- **On-demand host permissions & transparent cookie handling:** Optional built-in providers and custom sites/APIs request runtime host permissions only when you enable, add, or click **Load models** for them (pre-save model discovery requests that API origin and queries its same-origin `/models` endpoint). Where needed for login or API access, optional providers also request companion origins (such as `auth.qwen.ai` for Qwen Global, `alkalimakersuite-pa.clients6.google.com` for Google AI Studio, companion `http://chatglm.cn/*` for ChatGLM, and companion `http://` or parent-domain wildcard `https://*.<domain>/*` / `http://*.<domain>/*` cookie-sync permissions for HTTPS custom sites on non-shared-hosting subdomains). `declarativeNetRequest` removes frame-blocking headers (scoped to Panelize's own pages on Chrome 145+) and omits the `chrome-extension://` `Origin` header on Custom API requests so local servers like Ollama work without manual CORS config. The `cookies` permission is used strictly locally to attach existing `grok.com` session cookies to Grok's own `wss://grok.com/*` WebSocket connections from top-level Multi-Panel tabs (session-only) and preserve your Grok cookie consent choices, and to mirror existing top-level non-`HttpOnly` cookies one-way into the extension's isolated CHIPS partition for ChatGLM and user-added HTTPS custom sites so embedded panels stay signed in; cookie values are not saved in Panelize's settings and are never sent to Panelize-operated servers or unrelated third parties. Store builds do not perform GitHub update checks. See [PRIVACY.md](PRIVACY.md) for the full breakdown.

---

## Supported AI Providers

### Built-in Providers (14 — 13 AI Chatbots + Google AI Mode)

Eight core providers work out of the box; six optional built-in providers (`Qwen`, `Zhipu`, `Z.ai`, `Yuanbao`, `Google AI Studio`) can be enabled in **Settings** with on-demand host permissions.

<table align="center">
  <tr>
    <td align="center"><strong>ChatGPT</strong></td>
    <td align="center"><strong>Claude</strong></td>
    <td align="center"><strong>Gemini</strong></td>
    <td align="center"><strong>Grok</strong></td>
  </tr>
  <tr>
    <td align="center"><strong>DeepSeek</strong></td>
    <td align="center"><strong>Kimi</strong></td>
    <td align="center"><strong>Doubao</strong></td>
    <td align="center"><strong>Google (AI Mode)</strong></td>
  </tr>
  <tr>
    <td align="center"><strong>Qwen (China)</strong><sup>*</sup></td>
    <td align="center"><strong>Qwen (Global)</strong><sup>*</sup></td>
    <td align="center"><strong>Zhipu (China)</strong><sup>*</sup></td>
    <td align="center"><strong>Z.ai (Global)</strong><sup>*</sup></td>
  </tr>
  <tr>
    <td align="center"><strong>Yuanbao</strong><sup>*</sup></td>
    <td align="center"><strong>Google AI Studio</strong><sup>*</sup></td>
    <td></td>
    <td></td>
  </tr>
</table>

<p align="center"><sub><sup>*</sup> Optional built-in provider — enable in Settings when needed (requests host access only for that provider's required origin(s), including companion auth/API/cookie origins where needed).</sub></p>

### 🔌 Custom AI Websites & OpenAI-Compatible APIs

Add in **Settings → Add custom AI** (or click **Add custom AI / More providers…** inside any `+` or `⇄` panel menu):
- **AI Websites:** `Perplexity`, `Mistral Le Chat`, `Poe`, `HuggingChat`, `muse.ai`, and other web chat apps
- **Local / Self-hosted Web UIs:** `Open WebUI`, `LibreChat`, `LobeChat`, `Dify`, LAN/team chat portals
- **OpenAI-Compatible APIs:** `Ollama` (zero CORS setup), `LM Studio`, `vLLM`, `OpenRouter`, `DeepSeek API`, `OpenAI`, and any `/v1/chat/completions` service — [Setup guide ↗](https://panelize.dev/guides/add-custom-ai-and-api/)

<p align="center">
  <img src="assets/screenshots/settings.png" alt="Settings and AI Providers management" width="700">
</p>

---

## Installation

### Chrome Web Store (Recommended)

1. Visit the [Chrome Web Store](https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii) page
2. Click **"Add to Chrome"**
3. Press `Cmd/Ctrl + Shift + E` to open Panelize

### Microsoft Edge Add-ons

1. Visit the [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak) page
2. Click **"Get"**
3. Press `Cmd/Ctrl + Shift + E` to open Panelize

> **Browser support:** Panelize officially supports Chrome and Microsoft Edge via the Chrome Web Store and Microsoft Edge Add-ons, and works in other Chromium-based browsers (such as Brave and Arc) via the Chrome Web Store. A Firefox build is not currently maintained.

<details>
<summary><strong>Manual Installation (for developers)</strong></summary>

1. Download the source code from this repository
2. Go to `chrome://extensions/` (or `edge://extensions/`)
3. Enable "Developer mode"
4. Click "Load unpacked" and select the extracted folder

</details>

---

## Quick Start

1. **Log into your AI accounts** — Visit ChatGPT, Claude, Gemini, etc. in normal browser tabs and sign in as usual
2. **Press `Cmd/Ctrl + Shift + E`** — Opens the Panelize workspace
3. **Pick a layout (or add custom AIs)** — Choose up to 12 panels, or click `+` → **Add custom AI / More providers…** to add Perplexity, Ollama, OpenRouter, and more
4. **Type, attach files if needed, and send** — Your prompt goes to all active (unmuted) panels at once

---

## Keyboard Shortcuts

| Action | Shortcut |
|--------|----------|
| Open Panelize | `Cmd/Ctrl + Shift + E` |
| Open Prompt Library | `Cmd/Ctrl + Shift + L` |

Customize shortcuts at `chrome://extensions/shortcuts` (or `edge://extensions/shortcuts`).

---

## FAQ

**How do I ask ChatGPT, Claude, and Gemini the same question at once?**
→ Install Panelize, open it with `Cmd/Ctrl + Shift + E`, pick your providers and layout, type your prompt, and click **Send All**. Each answer appears in its own panel.

**Is Panelize free? Do I need API keys?**
→ Yes, Panelize is free and MIT-licensed. No API keys are needed for built-in AI chatbots or custom AI websites: each panel loads the provider's official website with your normal account (paid plans such as ChatGPT Plus or Claude Pro work as usual). API keys are only needed if you optionally connect a cloud OpenAI-compatible API endpoint (such as OpenRouter or DeepSeek API), and local servers like Ollama need no key at all.

**Can I send PDFs and documents to multiple AI models at once?**
→ Yes. Attach PDF, DOCX, TXT, Markdown, CSV, JSON, YAML, XML, TSV, LOG, or images in the unified bar. Attachments follow an explicit **Fill → Submit** preview check with per-panel **Retry Failed**, unsupported panels are skipped gracefully, and plain-text files are inlined for Custom API panels. See the [PDF & Document Upload Guide](https://panelize.dev/guides/send-pdf-to-multiple-ai-models/).

**Can I mute, maximize, or reorder panels without losing my chats?**
→ Yes. Click **Mute** on a panel to exclude it from `Send All`, `Fill`, and `Share` for the current session without closing it; click **Maximize** for a zero-reload full-window view; or drag panel headers to reorder losslessly via Chromium's native `Element.prototype.moveBefore()`.

**Can I add Perplexity, local Ollama, or other AI sites?**
→ Yes. Open **Settings → Add custom AI** (or click **Add custom AI / More providers…** in the `+` or `⇄` panel menu) and choose **AI Website**, **Local / Self-hosted Web**, or **OpenAI-compatible API**. See the [Custom AI & API Setup Guide](https://panelize.dev/guides/add-custom-ai-and-api/).

**Why does Panelize request `cookies` and header permissions?**
→ Panelize uses `declarativeNetRequest` to strip frame-blocking headers (scoped to Panelize's own pages on Chrome 145+) so provider websites can load in panels, and to omit the extension `Origin` header for local APIs like Ollama. It uses the `cookies` API strictly locally in two narrow cases: attaching existing `grok.com` session cookies to Grok's own `wss://grok.com/*` WebSocket connections from top-level Multi-Panel tabs (session-only) plus preserving your Grok cookie consent choices, and mirroring existing top-level non-`HttpOnly` cookies one-way into the extension's isolated CHIPS partition for ChatGLM and user-added HTTPS custom sites. Cookie values are not saved in Panelize's settings and are never sent to Panelize-operated servers or unrelated third parties. Read [PRIVACY.md](PRIVACY.md) for the complete permission table.

**Does using Panelize violate AI providers' Terms of Service?**
→ Panelize is an independent open-source project and is not affiliated with or endorsed by any AI provider. It opens each provider's official website in your browser using your own login and submits prompts only when you trigger a send. Because Terms of Service vary by provider and can change, please review the terms of the services you rely on—we cannot guarantee how any third-party provider interprets them.

**How is Panelize different from ChatHub or ChatALL?**
→ ChatHub and ChatALL put many models behind one unified chat UI. Panelize shows each provider's real website so you keep your own plans, model pickers, and chat history—while also letting you mix in custom AI websites and OpenAI-compatible API panels side by side. See [Panelize vs ChatHub](https://panelize.dev/alternatives/chathub/).

## Troubleshooting

**AI provider shows login page?**
→ Log into that provider in a regular browser tab first, then refresh Panelize.

**Shortcuts not working?**
→ Check for conflicts at `chrome://extensions/shortcuts` (or `edge://extensions/shortcuts`).

**Qwen (Global) looks logged out after signing in?**
→ In Settings, enable Qwen (Global) and approve access to both `chat.qwen.ai` and `auth.qwen.ai`, then reload the panel. Existing users may need to approve the added authentication origin after updating Panelize. If Qwen has already invalidated the session, sign in again on its website first.

**Need more help?**
→ [Open an issue](https://github.com/Manho/Panelize/issues)

---

## Development and Testing

```bash
npm install
npx playwright install chromium   # browser used by the e2e and live suites
```

With Playwright 1.58, `npx playwright install` can hang while it extracts the download under Node 26. The install then stays incomplete. If that happens, stop it and run the install once with Node 24 (for example `nvm exec 24 npx playwright install chromium`). The e2e suite then uses the installed browser under any Node version.

| Command | What it runs |
| --- | --- |
| `npm test` | Unit and integration tests (Vitest + happy-dom) |
| `npm run test:e2e` | Extension e2e tests: the real extension against local fixture sites, headless and in parallel |
| `npm run test:e2e:headed` | Same, with visible windows for debugging (or set `PANELIZE_E2E_HEADED=1`) |
| `npm run test:live:login` | Opens the live-test profile in a normal browser window so you can log in to providers |
| `npm run test:live` | Smoke checks against the real provider sites (manual, not part of CI) |

### Live smoke tests

The live suite catches provider site changes that fixtures cannot. For each provider it opens the real multi-panel page, types into the unified input, and presses **Fill**. It then checks that the text reached the provider's composer and that the send and new-chat selectors still match. Without `PANELIZE_LIVE_SEND` it then clears the composer and reloads the panel to confirm that no test text stays behind as a saved draft. A provider whose composer already holds a draft of yours is skipped, so the test never touches your text.

1. Run `npm run test:live:login` and log in to each provider. If a panel still looks logged out, log in inside that panel on the multi-panel tab, because panel iframes use partitioned storage. Quit the browser when you are done (Cmd+Q on macOS); with more than 12 providers the next batch then opens. The logins are kept in the profile, so this is a one-time step.
2. Run `npm run test:live`, ideally before every release. By default it opens a visible window, because several sites block headless browsers.
3. Failures save a screenshot and the provider frame's HTML under `test-results/live/`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PANELIZE_LIVE_PROFILE` | `~/.panelize-live-profile` | Profile directory that keeps the logins |
| `PANELIZE_LIVE_PROVIDERS` | all providers | Comma-separated ids, e.g. `chatgpt,doubao` |
| `PANELIZE_LIVE_SEND` | off | `1` actually sends the prompt, which uses provider quota |
| `PANELIZE_LIVE_HEADLESS` | off | `1` runs headless; expect Cloudflare challenges on some sites |

---

## Contributing

Found a bug? Have an idea? Contributions are welcome:
- 🐛 Report bugs via [GitHub Issues](https://github.com/Manho/Panelize/issues)
- 💡 Suggest features
- 🌍 Help translate to more languages
- 🔧 Submit pull requests

---

## Support

Panelize is free and open source. If it saves you time, you can [buy me a coffee ↗](https://www.creem.io/product/prod_251L781OFoY218MIE84jx1) to support ongoing development.

---

## License

MIT License — see [LICENSE](LICENSE) for details.

---

<p align="center">
  <strong>Open source &amp; transparent by design</strong><br>
  Available in 10 languages
</p>

<p align="center">
  <sub>Made for everyone who's tired of tab-switching between AI assistants.</sub>
</p>
