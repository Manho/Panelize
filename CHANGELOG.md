# Changelog

## 2.4.4 - 2026-12-30
- Add opt-in per-layout **Panels per page** control (`1`–`N` for `1×2`–`1×12` row layouts) in the Layout modal and Settings while keeping `Auto` as the default, with narrow-viewport width floor, smooth manual-drag coexistence, and 10-locale localization (#149, #171; co-authored with `@silencesilme69`).
- Add drag-to-reorder for top provider chips with an accessible floating drag ghost and improve `#panel-grid` horizontal scrollbar visibility in light and dark themes (#163, #168; co-authored with `@silencesilme69`).
- Harden custom web provider send-button discovery to prevent misfiring upload/image buttons (e.g. Xiaohongshu Diandian) and load cookie-less, redirect-free same-origin `/favicon.ico` icons for enabled granted custom sites with bundled fallback (#148, #169).
- Fix `Z.ai (Global)` embedded panel loading when redirected to `https://zchat.z.ai/`, with zero install-time permission prompt changes and partial-grant upgrade grace plus 1-click mirror access in Settings (#147, #170).

## 2.4.3 - 2026-12-24
- Add per-panel Copy Chat Link button and top-toolbar Copy All Links button (skipping muted and Custom API panels, localized across all 10 languages, zero new permissions) (#146, #160).
- Fix Open in new tab to resolve live SPA conversation URLs instead of falling back to provider homepages, and update qwen-cn and chatglm conversation URL recognition rules (#146, #160).
- Add centered non-overlapping toast feedback and strip credentials and sensitive query parameters on custom web fallback URLs (#146, #160).

## 2.4.2 - 2026-12-23
- Fix silent first-turn Send All misses on zero-state Gemini panels by bounding cross-origin iframe `requestIdleCallback` starvation (including `timeout: 0` callbacks) during initial hydration (#154, #155).
- Scope Gemini send-button discovery to the active composer, exclude localized stop-generation controls across supported languages (including Italian and Russian), and verify actual submission landing before reporting success (#154, #155).
- Preserve full-failure plain-text retry state and prevent duplicate prompt text from being appended when retrying Send All on single-panel or all-failed sessions (#154, #155).

## 2.4.1 - 2026-12-23
- Require real per-panel acknowledgements and DOM readback verification for plain-text Fill and Send All across built-in, Custom Web, and Custom API panels instead of clearing drafts optimistically (#151, #152).
- Keep the shared draft intact on partial or full plain-text failure, scope retry actions strictly to failed panels, and preserve newly typed input if earlier acknowledgements settle concurrently (#151, #152).
- Harden ChatGPT desktop composer discovery with guarded ProseMirror and form-scoped fallbacks while removing the hidden-node fallback that could silently target detached inputs (#151, #152).
- Refine localized extension descriptions across all 10 locales (#145).

## 2.4.0 - 2026-12-08
- Add in-window panel management in Multi-Panel: lossless drag-and-drop panel reordering via Element.prototype.moveBefore() (preserving live iframes and Custom API turns), session-only panel Mute/Exclude from Send All/Fill/Share, and zero-reload single-panel Maximize overlay with one-click Restore (#133).
- Unify Multi-Panel slot persistence under multiPanelSlots in chrome.storage.sync (bidirectionally synced with providerOrder and Settings edits), refresh Multi-Panel toolbar/header tokens to match Settings Studio, extend Gemini multi-account options to /u/0-9 (#132), and route Microsoft Edge Add-ons rating links via runtime ID.
- Align PRIVACY.md maintainer attribution and CHIPS cookie/store-build network disclosures, and add Microsoft Edge Add-ons installation links across README.md, README.zh-CN.md, and README.ja.md (#143).

## 2.3.5 - 2026-12-07
- Make attachment Fill-to-Submit explicit and recoverable in Multi-Panel: switch the primary button to Submit / Submit (N/M) with a persistent upload-verification hint, allow submitting cleanly filled panels on partial failure, add two-step Clear and Retry Failed recovery, and use real per-panel submit acknowledgements without false Enter-key ACKs on disabled slow-upload send buttons (#134).
- Fix the rating prompt counter missing successful attachment submissions, make rating prompt copy store-neutral across all 10 locales, and route review links strictly by extension runtime ID for dual-store readiness.
- Clarify Chromium-only browser support in README.md, README.zh-CN.md, and README.ja.md.

## 2.3.4 - 2026-11-27
- Fix false upload failure (preview-timeout) on Gemini Hydrogen when sending files with text by confirming deferred preview uploads via ProcessFile completion with a rejection-free settle window and matching truncated attachment chip names.
- Eliminate Permissions policy violation: focus-without-user-activation extension errors by guarding programmatic focus calls in sandboxed cross-origin provider iframes when denied without user activation.

## 2.3.3 - 2026-11-25
- Harden ChatGPT attachment uploads by skipping the mobile camera-capture input, preferring the composer multi-file input, verifying staged attachment previews, and retrying once on hydration drops instead of blindly succeeding.
- Fix false preview-timeout / Retry Failed on Custom Web UI providers (such as Xiaomi MiMo) during mixed image + document uploads by tracking preview images, remove controls, and filename chips independently.
- Log transient GitHub release check errors (such as 403 rate limits) as warnings and format failed attachment panel warnings as readable provider:reason strings.

## 2.3.2 - 2026-11-25
- Support the updated Zhipu / ChatGLM GLM-5.4 composer, send button, and mixed document/image attachment cards while preserving legacy fallback behavior.
- Fix Gemini Hydrogen multi-document sequential uploads when a detaching attachment overlay swallows the initial Upload & tools click.
- Fix Tencent Yuanbao English UI (Local Files) document uploads, FileList preview confirmation, and sequential multi-file menu re-arming.

## 2.3.1 - 2026-11-24
- Fixed document and image uploads on Gemini new Hydrogen UI by scoping upload trigger discovery to the composer ("Upload & tools"), mounting accept-matched hidden file inputs, dismissing the overlay menu cleanly, and supporting extension-stripped attachment chips.
- Fixed Qwen Global (chat.qwen.ai) document uploads by prioritizing composer drop delivery, hardening preview confirmation per attachment kind, and preventing duplicate uploads on slow drops.
- Hardened Custom Web Service Worker CacheStorage recovery timeouts and E2E test sequencing.

## 2.3.0 - 2026-11-24
- Added PDF, DOCX, TXT, Markdown, CSV, and other document uploads in Multi-Panel Send All with a unified attach button, mixed image/document preview chips, tri-state unsupported-provider skipping, and Custom API plain-text inlining.
- Refined the Multi-Panel shared composer into a compact tray and modernized the Settings and Prompt Library UI in both light and dark themes.
- Added Gemini multi-account switching (/u/<n>) inside embedded panels and improved Kimi, DeepSeek, and Grok Send All and attachment reliability.
- Fixed Zhipu (ChatGLM) and HTTPS Custom Web UI login state syncing inside embedded panels, ChatGPT restoring sent drafts after reload, and top-level postMessage origin warnings.
- Added optional Creem support links in Settings and GitHub funding.

## 2.2.4 - 2026-11-19
- Fixed switching between Tab Mode and Popup Mode reloading the Multi-Panel page and clearing active chats; Panelize now moves the existing tab in place between browser windows and standalone popup windows while preserving ongoing provider conversations and drafts.

## 2.2.3 - 2026-11-13
- Fixed Full answers Share snapshots not scrolling and stitching long responses on Custom Web UI providers (such as Perplexity), while suppressing sticky composer halos and repeated side-rail overlays across stitched frames.

## 2.2.2 - 2026-11-13
- Added Temporary Chat toggling for Custom Web UI providers (such as Perplexity incognito mode and generic Temporary Chat switches), including clearing sticky cookie-persisted incognito states when disabled.
- Added single and multi-image uploads and attachment clearing for Custom Web UI providers via file inputs and paste/drop fallbacks, with graceful text-only fallback when a site has no upload control.

## 2.2.1 - 2026-11-13
- Added `+ Add custom AI / More providers…` action and empty-state guidance to Multi-Panel `+` and `⇄` dropdown menus, plus full keyboard navigation (`ArrowUp`/`ArrowDown`/`Home`/`End`/`Escape`).
- Added guided 3-mode Custom AI setup (`AI Website`, `Local / Self-hosted Web`, `OpenAI-compatible API`) in Settings with quick-fill presets (including Magpie), localized Chinese presets, setup guide link, and repeatable `#custom-provider-card` deep-link focus/highlighting.
- Fixed Custom Web UI providers (such as Perplexity) failing to load on subsequent visits when a site's Service Worker caches HTML responses containing `X-Frame-Options` or `Content-Security-Policy: frame-ancestors` headers.
- Fixed cookie consent choices (such as Perplexity's Cookie Policy banner) not being saved inside HTTPS Custom Web UI panels.
- Updated 10-locale store descriptions, READMEs, and GitHub provider-request issue template.
- Clarified documentation: optional custom API keys are stored locally in browser IndexedDB on your device (not encrypted, never synced).

## 2.2.0 - 2026-11-13
- Added Custom Web UI providers: embed any online or self-hosted chat web app with per-origin runtime permissions, origin badges and generic composer support.
- Added Custom API providers: connect OpenAI-compatible Chat Completions endpoints with streaming Markdown/code rendering, image attachments, model loading and local-only encrypted API key storage.
- Added inline editing for custom providers in Settings.
- Fixed New Chat skipping hidden controls and improved composer detection in narrow ChatGPT panels.

## 2.1.0 - 2026-11-11
- Added Google AI Studio as an optional provider with text fill, Enter to send, new chat, image upload and temporary chat.
- Fixed Temporary Chat for All on Gemini with its current header toggle.
- Fixed New Chat for All leaving persisted drafts in the ChatGPT composer.

## 2.0.3 - 2026-11-10
- Fixed the remove button on images attached in the Multi-Panel page.
- Icons are now bundled with the extension, so they display even when Google Fonts cannot be reached.
- Hardened how provider panels are framed and how messages from panels are checked.

## 2.0.2 - 2026-11-10
- Hardened messaging between the Multi-Panel page and provider panels.

## 2.0.1 - 2026-10-23
- The extension name and summary now describe what Panelize does, in all 10 supported languages.

## 2.0.0 - 2026-10-22
- Added Share: turn your comparison into an image to copy or download, with the prompt as an editable title. Choose Current view, or Full answers to stitch each answer from your latest prompt down.
- Provider pages wider than their panel (such as Kimi, Qwen and Zhipu in narrow layouts) are now scaled down to fit instead of being cut off.
- Resize panel columns by dragging their edges or with the arrow keys. Widths are remembered per layout, and a double-click resets them.
- Added a one-time prompt asking engaged users to rate Panelize on the Chrome Web Store, with Later and Never options.

## 1.3.3 - 2026-10-16
- Fixed Grok conversations failing to start in panels by forwarding your existing grok.com session to Grok inside the Multi-Panel page.
- Fixed Grok cookie consent choices not being saved inside panels.
- Fixed Qwen Global staying signed out in panels. Existing Qwen Global users need to approve the additional qwen.ai access once in Settings.

## 1.3.2 - 2026-10-02
- Fixed New Chat for All opening a citation link in Claude answers instead of starting a new chat.

## 1.3.1 - 2026-09-29
- Fixed Send All, Enter to send and focus toggle for the current ChatGPT composer.
- Fixed the next Enter after an image fill sending from only one panel instead of all of them.
- Fixed a click into a panel sometimes being pulled back to the unified input after Send All.

## 1.3.0 - 2026-09-24
- Added Tencent Yuanbao as an optional provider with text fill, Enter to send, new chat, image upload and temporary chat.
- Fixed Send All and New Chat for DeepSeek with its current site controls.
- Fixed New Chat for All on Doubao and Qwen with their current site controls.
- Fixed the first click into a panel being pulled back to the unified input right after Send All.
- Fixed image fill for Kimi and Google AI Mode with their current upload controls.

## 1.2.9 - 2026-09-22
- Fix Doubao text injection for the current TipTap/ProseMirror composer.

## 1.2.8 - 2026-07-19
- Fix Gemini Send All in localized interfaces without affecting image uploads.

## 1.2.7 - 2026-07-17
- Removed the experimental Claude model override now that Claude provides native model selection when embedded.
- Added upgrade cleanup and regression coverage for the retired Claude model preference.

## 1.2.6 - 2026-07-17
- Fixed update checks for GitHub-installed extensions using GitHub Releases.
- Added a guarded release workflow that publishes only after the release branch is merged into main.

## 1.1.1 - 2026-04-13
- Fixed: New Chat for All now preserves temporary chat mode for supported providers.
- Fixed: Gemini and Grok temporary or private chat activation no longer toggles off when already active.
- Fixed: Grok private new-chat detection now avoids offscreen controls in narrow layouts.

## 1.1.0 - 2026-04-07
- Added: One-click temporary chat toggle for supported providers in multi-panel. (#39)
- Added: Global Google mode sync with AI/Search mode switching and repeat send/fill fixes. (#37)
- Fixed: Unified input focus retention after `New Chat for All` and `Send All`. (#36, #38)
- Fixed: Focus trap caused by iframe loading state leaking during multi-panel interactions. (#39)

## 1.0.3 - 2026-03-05
- Fixed: Enter key on standalone Gemini page now works correctly (no longer triggers sidebar menu). (#35)
- Fixed: IME composition Enter key sending message prematurely in multi-panel. (#31)
- Docs: Added zh-CN and ja READMEs with updated store link. (#30)

## 1.0.0 - 2026-02-03
- Multi-panel workspace with flexible layouts up to 1x7.
- Unified input bar to send or fill prompts across all panels.
- Prompt library with import/export, tagging, and variable templates.
- Provider management and per-provider Enter key behavior.
- Context menu send with optional local page content extraction.
- Multilingual UI (10 languages).
- Update checks via GitHub.
