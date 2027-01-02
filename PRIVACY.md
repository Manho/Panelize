# Privacy Policy for Panelize

**Last Updated: January 2, 2027**

## Overview

Panelize is committed to protecting your privacy. This privacy policy explains what data the extension collects, how it's used, and your control over it.

**In short:** Panelize stores extension data in browser-managed storage. Chrome may synchronize supported preferences across your signed-in browsers when browser sync is enabled. We do not collect, transmit, or sell your personal information through Panelize-operated servers.

---

## What Data We Collect and Store

### 1. Data Stored in Your Browser

The following data is stored in browser-managed storage. Prompt library data remains local to the browser profile. Supported preferences may use Chrome's sync storage and therefore may be synchronized by Chrome according to your browser account and sync settings:

#### Prompt Library Data
- Prompt titles, content, categories, and tags you create
- Favorites and usage statistics for prompts
- Imported prompt libraries

**Purpose:** To provide prompt management functionality across browser sessions.

#### User Preferences and Settings
- Selected theme (Light/Dark/Auto)
- Enabled AI providers
- Default AI provider
- Keyboard shortcut preferences
- Enter key behavior preferences
- Source URL placement preferences
- Language preferences

**Purpose:** To maintain your personalized extension configuration.

#### Usage Metadata
- Last opened provider
- Prompt usage counts
- Recently used prompts

**Purpose:** To improve user experience with relevant suggestions and quick access.

#### Custom AI Providers and Optional Local API Keys
- Custom AI site URLs, names, and OpenAI-compatible API endpoint URLs / model IDs you add in Settings (stored in device-local `chrome.storage.local`)
- Optional API keys you enter for Custom API providers (stored **strictly on your local device** in extension-origin `IndexedDB`, never stored in `chrome.storage.sync`, never included in exported JSON backups, and deleted from local `IndexedDB` when you remove that Custom API provider)

**Purpose:** To let you compare self-hosted or OpenAI-compatible models side by side. Optional API keys are transmitted solely in `Authorization: Bearer` headers to the user-configured endpoint URL (and its same-origin `/models` discovery endpoint when loading models in Settings), and conversations in the built-in API comparison panel remain in memory only for the active session without persistent chat history.

### 2. Data We Do NOT Collect

Panelize does **NOT** collect, store on Panelize servers, or transmit to Panelize developers:

- ❌ Personal identification information
- ❌ Browsing history
- ❌ IP addresses
- ❌ Analytics or telemetry data
- ❌ Usage statistics sent to external servers
- ❌ Persistent AI conversation history
- ❌ Website login credentials, or any collection/syncing of optional Custom API keys by Panelize (optional API keys remain on your device only and are sent solely in `Authorization: Bearer` headers to your configured endpoint and its same-origin `/models` discovery endpoint)
- ❌ Any data to Panelize-operated servers or unrelated third parties

---

## How We Use Your Data

All data collected by Panelize is used solely for providing extension functionality on your local device:

1. **Prompt Library:** Store and organize your saved prompts for reuse
2. **Settings:** Remember your preferences between sessions
3. **Quick Access:** Show recently used prompts and maintain provider state
4. **Context Menu Send:** When you use the right-click menu without selecting text, Panelize temporarily extracts page content locally to format the prompt you send. This content is not stored and is only sent to the AI provider you choose.

**No data is transmitted to Panelize developers or any third-party servers.**

---

## Third-Party Services

### AI Provider Websites and User-Configured Endpoints

Panelize loads AI provider websites (ChatGPT, Claude, Gemini, Grok, DeepSeek, Kimi, Doubao, Qwen, ChatGLM, Z.ai, Yuanbao, Google AI Studio, Google AI Mode, and any Custom Web AI sites you explicitly add) inside embedded panels, and sends chat completion requests directly from your browser to any OpenAI-compatible API endpoints you explicitly configure. These services and endpoints operate under their own privacy policies.

When you interact with these AI providers or endpoints through Panelize, you are subject to their respective privacy policies. Panelize does not collect or store on disk the content of your conversations with these services.

### Cookie Access

Provider websites use your existing browser session cookies when they load inside panels. Because Chromium omits `SameSite=Lax` and `SameSite=Strict` cookies on WebSocket handshakes initiated from embedded extension panels, Panelize uses the `cookies` API locally in your browser to forward existing `grok.com` session cookies to Grok's own `wss://grok.com/*` WebSocket requests made from Panelize's Multi-Panel tabs. The forwarding applies only while the Multi-Panel page is the top-level page of a tab; it does not apply when another website embeds a Panelize page. The forwarding rule lasts only for the browser session; cookie values are not saved in Panelize's settings or sent to Panelize-operated servers or unrelated third parties.

Panelize also preserves your existing Grok cookie consent choices by setting the `OptanonAlertBoxClosed` and `OptanonConsent` cookies to `SameSite=None; Secure`, allowing Grok to read and save those choices inside its embedded panel. This happens only when you open Grok in the Multi-Panel page. This preserves the choice you make in Grok's cookie controls and does not automatically accept cookies on your behalf.

For ChatGLM (`https://chatglm.cn`, when enabled) and user-added HTTPS Custom Web AI sites, Panelize also uses the `cookies` API locally to mirror existing unpartitioned top-level non-HttpOnly cookies one-way into the extension's isolated CHIPS partition (`chrome-extension://<extension-id>`) so embedded panels remain signed in under Chromium's storage partitioning. Mirroring is strictly one-way (partitioned panel cookie events and `HttpOnly` cookies are ignored), mirrored cookies are cleaned up when you remove or revoke a site, and cookie values are never sent to Panelize-operated servers or unrelated third parties.

### Update Checks

Chrome Web Store and Microsoft Edge Add-ons installs do not perform GitHub update checks. On non-store (unpacked or manually installed) builds, opening Settings checks `api.github.com` for newer releases on GitHub. These requests are made only to GitHub and do not include your prompts, settings, or any content you send to AI providers.

### UI Assets

Panelize ships the Material Symbols icon font inside the extension. Showing its icons makes no network request. For enabled Custom Web AI providers with granted host permission, Panelize fetches only that site's same-origin `/favicon.ico` without cookies, referrer, or redirects (never third-party favicon services) to display its icon.

---

## Data Storage and Security

### Browser-Managed Storage

All extension data is stored in your browser using:
- **Chrome Storage API:** For settings and preferences
- **IndexedDB:** For prompts

This data:
- Is managed by your browser; supported preferences may sync through Chrome when browser sync is enabled
- Is not accessible to websites you visit
- Is not transmitted to Panelize-operated servers
- Is protected by browser security mechanisms

### Data Retention

Data is retained locally until you:
- Manually delete it using extension features (e.g., delete prompts)
- Use the "Reset All Data" feature in Settings
- Clear browser data (which removes all extension data)
- Uninstall the extension

---

## Your Data Control Rights

You have full control over your data:

### Export Your Data
Go to Settings → Data Management → Export to download all your prompts and settings as a JSON file.

### Delete Your Data
- **Individual Items:** Delete specific prompts
- **Category/Provider:** Clear all data from a specific category or provider
- **Complete Reset:** Settings → Data Management → Reset All Data

### No Account Required
Panelize does not require creating an account. All functionality works without registration, login, or providing any personal information.

---

## Children's Privacy

Panelize does not knowingly collect any information from children under 13. The extension is designed for general use and does not target children. If you are under 13, please do not use this extension without parental supervision.

---

## Changes to This Privacy Policy

We may update this privacy policy from time to time. Changes will be reflected in the "Last Updated" date at the top of this document. Continued use of Panelize after changes constitutes acceptance of the updated policy.

Significant changes will be announced via:
- GitHub repository changelog
- Extension update notes (if applicable)

---

## Permissions Explained

Panelize requests the following Chrome extension permissions:

| Permission | Purpose |
|------------|---------|
| `storage` | Store your prompts and settings locally |
| `cookies` | Attach existing `grok.com` session cookies to Grok's embedded WebSocket connections, preserve your Grok cookie consent choices inside Panelize, and mirror top-level non-HttpOnly cookies one-way into the extension's isolated CHIPS partition for ChatGLM and user-added HTTPS Custom Web AI sites |
| `contextMenus` | Add "Send to Panelize" option when right-clicking |
| `activeTab` | Capture the active Panelize tab locally when you click Share to stitch a comparison image, and access current tab context when triggered via the context menu |
| `scripting` | Run on-demand context-menu text extraction and inject prompt-sending scripts into user-approved Custom Web AI origins |
| `declarativeNetRequest` | Allow AI provider websites to load in embedded panels (remove frame-blocking headers, scoped to Panelize's own pages via `topDomains` on Chrome 145+) and omit the `chrome-extension://` `Origin` header on extension-initiated Custom API requests so strict local servers (such as Ollama) accept authorized requests |
| `declarativeNetRequestWithHostAccess` | Apply header modifications only for authorized AI provider domains and user-approved custom origins |
| Host permissions | Access the built-in AI provider websites and check for updates on GitHub (non-store builds only) |
| Optional host permissions | Access optional built-in providers, Custom Web AI sites, and Custom API endpoints only after you add/enable them and approve the browser's origin-specific permission prompt |

**None of these permissions are used to collect, transmit, or share your data with external parties.**

Panelize does not expose any extension pages or bundled resources as web-accessible to websites (`web_accessible_resources` is not declared), and its Multi-Panel workspace refuses to initialize if framed. Opening Panelize also emits no static `preconnect` or `dns-prefetch` hints to disabled or unopened AI provider domains.

---

## Open Source Transparency

Panelize is fully open source. You can review the complete source code at:

**GitHub Repository:** https://github.com/Manho/Panelize

This allows you to:
- Verify our privacy claims
- Audit the code for security
- Understand exactly what the extension does
- Contribute improvements or report issues

---

## Contact Information

If you have questions or concerns about this privacy policy or how Panelize handles data:

- **GitHub Issues:** https://github.com/Manho/Panelize/issues
- **Project Maintainer:** [Wenhao](https://github.com/Manho)

---

## Compliance

### GDPR (European Users)

If you are in the European Economic Area (EEA):
- You have the right to access, correct, or delete your data (all stored locally and under your control)
- You have the right to data portability (use the Export feature)
- You can withdraw consent at any time (uninstall the extension or reset data)

### CCPA (California Users)

If you are a California resident:
- We do not sell your personal information
- We do not share personal information with third parties for marketing
- You have the right to request deletion of your data (use Reset All Data feature)

---

## Summary

✅ **What we do:**
- Store your prompts and settings locally on your device
- Use local browser storage to remember your preferences
- Temporarily process selected text or page content on-device when you use the context menu
- Load AI provider websites inside embedded panels
- Check for updates on GitHub (non-store builds only)

❌ **What we don't do:**
- Send your prompts or settings to Panelize servers
- Track your usage or behavior
- Sell or share your data with third parties
- Collect, store on disk, or upload your AI conversations
- Require account creation or personal information

**Your privacy is protected because all data stays on your device, under your control.**

---

*This privacy policy is effective as of February 3, 2026 and applies to Panelize version 1.0.0 and later.*
