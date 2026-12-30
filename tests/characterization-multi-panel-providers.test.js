import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROVIDERS } from '../modules/providers.js';
import { getProviderFrameOrigins } from '../modules/provider-open-url.js';

const MULTI_PANEL_HTML = readFileSync(
  resolve(process.cwd(), 'multi-panel/multi-panel.html'),
  'utf8'
);
const MULTI_PANEL_BODY_HTML = MULTI_PANEL_HTML
  .match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1]
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

const ALL_PROVIDER_IDS = PROVIDERS.map((p) => p.id);
const BUILT_IN_BATCH = ALL_PROVIDER_IDS.slice(0, 8); // 8 built-ins (includes chatgpt, claude, gemini, grok, google, ...)
const OPTIONAL_AND_ANCHOR_BATCH = [
  'qwen-cn',
  'qwen-global',
  'chatglm',
  'zai-global',
  'yuanbao',
  'aistudio',
];

const EXPECTED_INITIAL_FRAME_URLS = {
  chatgpt: 'https://chatgpt.com',
  claude: 'https://claude.ai',
  gemini: 'https://gemini.google.com',
  grok: 'https://grok.com',
  deepseek: 'https://chat.deepseek.com',
  kimi: 'https://www.kimi.com',
  google: 'https://www.google.com/search?udm=50',
  doubao: 'https://www.doubao.com/chat/',
  'qwen-cn': 'https://www.qianwen.com/',
  'qwen-global': 'https://chat.qwen.ai/',
  chatglm: 'https://chatglm.cn/',
  'zai-global': 'https://chat.z.ai/',
  yuanbao: 'https://yuanbao.tencent.com/chat/naQivTmsDa',
  aistudio: 'https://aistudio.google.com/prompts/new_chat?temporary=false',
};

const EXPECTED_TEMP_CHAT_SUPPORTED = {
  chatgpt: true,
  claude: true,
  gemini: true,
  grok: true,
  deepseek: false,
  kimi: false,
  google: false,
  doubao: false,
  'qwen-cn': false,
  'qwen-global': false,
  chatglm: false,
  'zai-global': false,
  yuanbao: true,
  aistudio: true,
};

const EXPECTED_TEMP_CHAT_RETRY = {
  chatgpt: false,
  claude: false,
  gemini: true,
  grok: true,
  deepseek: false,
  kimi: false,
  google: false,
  doubao: false,
  'qwen-cn': false,
  'qwen-global': false,
  chatglm: false,
  'zai-global': false,
  yuanbao: true,
  aistudio: false,
};

const EXPECTED_TEMP_CHAT_URLS = {
  chatgpt: 'https://chatgpt.com/?temporary-chat=true',
  claude: 'https://claude.ai/new?incognito',
  grok: 'https://grok.com/c#private',
  aistudio: 'https://aistudio.google.com/prompts/new_chat?temporary=true',
};

const EXPECTED_TEMP_CHAT_NORMAL_URLS = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/',
  grok: 'https://grok.com/',
  yuanbao: 'https://yuanbao.tencent.com/chat/naQivTmsDa',
  aistudio: 'https://aistudio.google.com/prompts/new_chat?temporary=false',
};

const EXPECTED_SEND_FOCUS_TRACKED = {
  chatgpt: true,
  claude: false,
  gemini: false,
  grok: false,
  deepseek: false,
  kimi: false,
  google: false,
  doubao: false,
  'qwen-cn': false,
  'qwen-global': false,
  chatglm: false,
  'zai-global': false,
  yuanbao: false,
  aistudio: true,
};

const EXPECTED_TARGET_ORIGINS = {
  chatgpt: ['https://chatgpt.com', 'https://chat.openai.com'],
  claude: ['https://claude.ai'],
  gemini: ['https://gemini.google.com'],
  grok: ['https://grok.com'],
  deepseek: ['https://chat.deepseek.com'],
  kimi: ['https://www.kimi.com', 'https://kimi.com'],
  google: ['https://www.google.com', 'https://google.com'],
  doubao: ['https://www.doubao.com', 'https://doubao.com'],
  'qwen-cn': ['https://www.qianwen.com'],
  'qwen-global': ['https://chat.qwen.ai'],
  chatglm: ['https://chatglm.cn'],
  'zai-global': ['https://chat.z.ai'],
  yuanbao: ['https://yuanbao.tencent.com'],
  aistudio: ['https://aistudio.google.com'],
};

describe('characterization: multi-panel provider predicates, special cases, and postMessage target origins', () => {
  let cleanupListeners = [];

  beforeEach(() => {
    vi.clearAllMocks();
    cleanupListeners = [];

    if (window.happyDOM?.settings?.navigation) {
      window.happyDOM.settings.navigation.disableChildFrameNavigation = true;
    }

    const origWinAdd = window.addEventListener.bind(window);
    const origWinRemove = window.removeEventListener.bind(window);
    const origDocAdd = document.addEventListener.bind(document);
    const origDocRemove = document.removeEventListener.bind(document);

    vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
      cleanupListeners.push(() => origWinRemove(type, listener, options));
      return origWinAdd(type, listener, options);
    });
    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      cleanupListeners.push(() => origDocRemove(type, listener, options));
      return origDocAdd(type, listener, options);
    });

    chrome.permissions = {
      contains: vi.fn(() => Promise.resolve(true)),
      request: vi.fn(() => Promise.resolve(true)),
    };
    chrome.windows = {
      getCurrent: vi.fn(() => Promise.resolve({ type: 'normal' })),
      create: vi.fn(() => Promise.resolve({ id: 1 })),
    };
    chrome.storage.session = {
      get: vi.fn(() => Promise.resolve({})),
      set: vi.fn(() => Promise.resolve()),
      remove: vi.fn(() => Promise.resolve()),
    };
    chrome.storage.local.get.mockImplementation((keys) =>
      Promise.resolve(
        typeof keys === 'object' && keys !== null && !Array.isArray(keys) ? { ...keys } : {}
      )
    );
    chrome.storage.local.set.mockResolvedValue();
    chrome.storage.local.remove.mockResolvedValue();
    chrome.storage.sync.set.mockResolvedValue();
    chrome.runtime.sendMessage.mockImplementation((_msg, callback) => {
      if (callback) callback({ success: true });
      return Promise.resolve({ success: true });
    });

    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({}),
      })
    );
  });

  afterEach(() => {
    for (const cleanup of cleanupListeners.splice(0)) {
      cleanup();
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete globalThis.fetch;
    document.body.innerHTML = '';
  });

  async function bootMultiPanel(providerIds, extraSyncSettings = {}, extraLocalSettings = {}) {
    for (const cleanup of cleanupListeners.splice(0)) {
      cleanup();
    }
    vi.resetModules();
    chrome.storage.session.get.mockClear();
    chrome.runtime.sendMessage.mockClear();
    document.body.innerHTML = MULTI_PANEL_BODY_HTML;

    if (Object.keys(extraLocalSettings).length > 0) {
      chrome.storage.local.get.mockImplementation((keys) => {
        const base =
          typeof keys === 'object' && keys !== null && !Array.isArray(keys) ? { ...keys } : {};
        return Promise.resolve({ ...base, ...extraLocalSettings });
      });
    }

    const layout = `1x${Math.max(1, Math.min(providerIds.length, 12))}`;
    chrome.storage.sync.get.mockImplementation((defaults) => {
      const base =
        typeof defaults === 'object' && defaults !== null && !Array.isArray(defaults)
          ? { ...defaults }
          : {};
      return Promise.resolve({
        ...base,
        theme: 'light',
        language: 'en',
        multiPanelLayout: layout,
        enabledProviders: [...providerIds],
        providerOrder: [...providerIds],
        multiPanelProviders: [...providerIds],
        ...extraSyncSettings,
      });
    });

    const mod = await import('../multi-panel/multi-panel.js');

    await vi.waitFor(() => {
      const calls = chrome.storage.session.get.mock.calls.map(([arg]) => arg);
      expect(calls).toContain('pendingMultiPanelAction');
    });

    const panelItems = Array.from(document.querySelectorAll('#panel-grid .panel-item'));
    expect(panelItems).toHaveLength(providerIds.length);

    const handleByProvider = {};
    panelItems.forEach((panelEl, index) => {
      const providerId = providerIds[index];
      const iframe = panelEl.querySelector('iframe');
      const fakeWindow = {
        marker: providerId,
        postMessage: vi.fn(),
      };
      Object.defineProperty(iframe, 'contentWindow', {
        configurable: true,
        value: fakeWindow,
      });
      iframe.focus = vi.fn();
      handleByProvider[providerId] = {
        providerId,
        panelId: panelEl.id,
        panelEl,
        iframe,
        fakeWindow,
        getSrc: () => iframe.getAttribute('src'),
        clearCalls: () => fakeWindow.postMessage.mockClear(),
        calls: () => fakeWindow.postMessage.mock.calls,
      };
    });

    return { mod, handleByProvider };
  }

  describe('direct exports: isSendFocusTrackedProvider and sendToPanel', () => {
    it('pins isSendFocusTrackedProvider across all 14 providers plus unknown ids', async () => {
      const { mod } = await bootMultiPanel(['chatgpt']);
      const actual = Object.fromEntries(
        ALL_PROVIDER_IDS.map((id) => [id, mod.isSendFocusTrackedProvider(id)])
      );
      expect(actual).toEqual(EXPECTED_SEND_FOCUS_TRACKED);
      expect(mod.isSendFocusTrackedProvider('unknown')).toBe(false);
      expect(mod.isSendFocusTrackedProvider('gemini')).toBe(false);
      expect(mod.isSendFocusTrackedProvider(undefined)).toBe(false);
    });

    it('pins sendToPanel postMessage target origins and exact payload for all 14 providers', async () => {
      const { mod } = await bootMultiPanel(['google'], { googleProviderMode: 'ai' });

      for (const providerId of ALL_PROVIDER_IDS) {
        const postMessage = vi.fn();
        const panel = {
          id: `panel-${providerId}`,
          providerId,
          iframe: { contentWindow: { postMessage } },
        };

        const result = await mod.sendToPanel(
          panel,
          'Hello world',
          [],
          true,
          'req-1',
          false,
          8000,
          { isFillAction: false, waitForActionResult: false }
        );

        expect(result).toEqual({
          ok: true,
          panelId: `panel-${providerId}`,
          provider: providerId,
          succeededImageIds: [],
        });

        const expectedPayload = {
          type: 'INJECT_TEXT',
          text: 'Hello world',
          images: [],
          autoSubmit: true,
          requestId: 'req-1',
          action: undefined,
          retry: undefined,
          providerMode: providerId === 'google' ? 'ai' : null,
          context: 'multi-panel',
        };

        expect(postMessage.mock.calls).toEqual(
          EXPECTED_TARGET_ORIGINS[providerId].map((origin) => [expectedPayload, origin])
        );
      }

      // Unknown provider has no frame origins, so postMessage is never called.
      const unknownPost = vi.fn();
      const unknownRes = await mod.sendToPanel(
        { id: 'panel-unknown', providerId: 'unknown', iframe: { contentWindow: { postMessage: unknownPost } } },
        'Ignored',
        [],
        true,
        'req-unknown',
        false,
        8000,
        { isFillAction: false, waitForActionResult: false }
      );
      expect(unknownRes).toEqual({
        ok: true,
        panelId: 'panel-unknown',
        provider: 'unknown',
        succeededImageIds: [],
      });
      expect(unknownPost).not.toHaveBeenCalled();
    });
  });

  describe('initial frame URLs, Google mode special case, and host->frame postMessage origins', () => {
    it('loads exact initial iframe URLs and renders .panel-google-mode-select only for google across all 14 providers', async () => {
      const initialUrls = {};
      const hasGoogleSelect = {};

      for (const batch of [BUILT_IN_BATCH, OPTIONAL_AND_ANCHOR_BATCH]) {
        const { handleByProvider } = await bootMultiPanel(batch);
        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          initialUrls[providerId] = handle.getSrc();
          hasGoogleSelect[providerId] = Boolean(
            handle.panelEl.querySelector('.panel-google-mode-select')
          );
        }
      }

      expect(initialUrls).toEqual(EXPECTED_INITIAL_FRAME_URLS);
      expect(hasGoogleSelect).toEqual({
        chatgpt: false,
        claude: false,
        gemini: false,
        grok: false,
        deepseek: false,
        kimi: false,
        google: true,
        doubao: false,
        'qwen-cn': false,
        'qwen-global': false,
        chatglm: false,
        'zai-global': false,
        yuanbao: false,
        aistudio: false,
      });
    });

    it('reloads only the google panel and updates providerMode when switching Google mode between ai and search', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'google', 'aistudio'], {
        googleProviderMode: 'ai',
      });

      expect(handleByProvider.google.getSrc()).toBe('https://www.google.com/search?udm=50');

      const select = handleByProvider.google.panelEl.querySelector('.panel-google-mode-select');
      select.value = 'search';
      select.dispatchEvent(new Event('change'));

      await vi.waitFor(() => {
        expect(handleByProvider.google.getSrc()).toBe('https://www.google.com/');
      });
      expect(handleByProvider.chatgpt.getSrc()).toBe('https://chatgpt.com');
      expect(handleByProvider.aistudio.getSrc()).toBe(
        'https://aistudio.google.com/prompts/new_chat?temporary=false'
      );

      // Clear All sends providerMode: 'search' to google and providerMode: null to non-google panels
      document.getElementById('clear-all-btn').click();

      expect(handleByProvider.google.calls()).toEqual([
        [
          {
            type: 'CLEAR_INPUT',
            clearImages: true,
            providerMode: 'search',
            context: 'multi-panel',
          },
          'https://www.google.com',
        ],
        [
          {
            type: 'CLEAR_INPUT',
            clearImages: true,
            providerMode: 'search',
            context: 'multi-panel',
          },
          'https://google.com',
        ],
      ]);

      expect(handleByProvider.chatgpt.calls()).toEqual([
        [
          {
            type: 'CLEAR_INPUT',
            clearImages: true,
            providerMode: null,
            context: 'multi-panel',
          },
          'https://chatgpt.com',
        ],
        [
          {
            type: 'CLEAR_INPUT',
            clearImages: true,
            providerMode: null,
            context: 'multi-panel',
          },
          'https://chat.openai.com',
        ],
      ]);
    });

    it('posts NEW_CHAT and TRIGGER_SEND to exact getProviderFrameOrigins for all 14 providers', async () => {
      for (const batch of [BUILT_IN_BATCH, OPTIONAL_AND_ANCHOR_BATCH]) {
        const { handleByProvider } = await bootMultiPanel(batch);

        // 1) Normal-mode New Chat
        document.getElementById('new-chat-btn').click();
        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          const expectedMsg = {
            type: 'NEW_CHAT',
            providerMode: providerId === 'google' ? 'ai' : null,
            context: 'multi-panel',
          };
          expect(handle.calls()).toEqual(
            getProviderFrameOrigins(providerId).map((origin) => [expectedMsg, origin])
          );
          handle.clearCalls();
        }

        // 2) Empty unified-input Send All -> TRIGGER_SEND
        document.getElementById('unified-input').value = '';
        document.getElementById('send-all-btn').click();
        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          const calls = handle.calls();
          expect(calls.map(([, origin]) => origin)).toEqual(getProviderFrameOrigins(providerId));
          for (const [payload] of calls) {
            expect(payload).toEqual({
              type: 'TRIGGER_SEND',
              requestId: expect.stringMatching(/^send-focus-/),
              providerMode: providerId === 'google' ? 'ai' : null,
              context: 'multi-panel',
            });
          }
        }
      }
    });
  });

  describe('Temporary Chat sets, URLs, retry providers, and Grok in-page new-chat special case', () => {
    it('pins TEMP_CHAT_SUPPORTED_PROVIDERS, TEMP_CHAT_URLS, TEMP_CHAT_RETRY_PROVIDERS, and TEMP_CHAT_NORMAL_URLS across all 14 providers', async () => {
      const observedEnableBehavior = {};
      const observedLoadRetry = {};
      const observedDisableBehavior = {};

      for (const batch of [BUILT_IN_BATCH, OPTIONAL_AND_ANCHOR_BATCH]) {
        vi.useRealTimers();
        const { handleByProvider } = await bootMultiPanel(batch);
        vi.useFakeTimers();

        // Step A: Click #temporary-chat-btn to ENABLE temporary chat mode
        document.getElementById('temporary-chat-btn').click();
        vi.advanceTimersByTime(4500);

        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          const msgTypes = handle.calls().map(([msg]) => msg.type);
          observedEnableBehavior[providerId] = {
            srcAfterEnable: handle.getSrc(),
            postedNewChat: msgTypes.includes('NEW_CHAT'),
            enableTempChatCount:
              msgTypes.filter((t) => t === 'ENABLE_TEMP_CHAT').length /
              EXPECTED_TARGET_ORIGINS[providerId].length,
          };
          handle.clearCalls();
        }

        // Advance past the 5000ms activation cleanup window so pending retries are cleared
        vi.advanceTimersByTime(1000);

        // Step B: Dispatch iframe 'load' while temporary chat mode is enabled -> pins TEMP_CHAT_RETRY_PROVIDERS
        for (const handle of Object.values(handleByProvider)) {
          handle.clearCalls();
          handle.iframe.dispatchEvent(new Event('load'));
        }
        vi.advanceTimersByTime(4500);

        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          const retryMsgCount =
            handle.calls().filter(([msg]) => msg.type === 'ENABLE_TEMP_CHAT').length /
            EXPECTED_TARGET_ORIGINS[providerId].length;
          observedLoadRetry[providerId] = retryMsgCount > 0;
          if (EXPECTED_TEMP_CHAT_RETRY[providerId]) {
            // Exact 3 retries at [1200, 2500, 4000]ms
            expect(retryMsgCount).toBe(3);
          } else {
            expect(retryMsgCount).toBe(0);
          }
          handle.clearCalls();
        }

        // Step C: Click #temporary-chat-btn again to DISABLE temporary chat mode -> pins TEMP_CHAT_SUPPORTED_PROVIDERS & TEMP_CHAT_NORMAL_URLS
        const tempBtn = document.getElementById('temporary-chat-btn');
        tempBtn.disabled = false;
        tempBtn.click();

        for (const [providerId, handle] of Object.entries(handleByProvider)) {
          const msgTypes = handle.calls().map(([msg]) => msg.type);
          observedDisableBehavior[providerId] = {
            srcAfterDisable: handle.getSrc(),
            postedNewChatOnDisable: msgTypes.includes('NEW_CHAT'),
          };
        }
      }

      // Verify exact enable behavior per provider
      for (const providerId of ALL_PROVIDER_IDS) {
        if (Object.prototype.hasOwnProperty.call(EXPECTED_TEMP_CHAT_URLS, providerId)) {
          expect(observedEnableBehavior[providerId]).toEqual({
            srcAfterEnable: EXPECTED_TEMP_CHAT_URLS[providerId],
            postedNewChat: false,
            enableTempChatCount: 0,
          });
        } else if (EXPECTED_TEMP_CHAT_RETRY[providerId]) {
          expect(observedEnableBehavior[providerId]).toEqual({
            srcAfterEnable: EXPECTED_INITIAL_FRAME_URLS[providerId],
            postedNewChat: true,
            enableTempChatCount: 3,
          });
        } else {
          expect(observedEnableBehavior[providerId]).toEqual({
            srcAfterEnable: EXPECTED_INITIAL_FRAME_URLS[providerId],
            postedNewChat: true,
            enableTempChatCount: 0,
          });
        }
      }

      // Verify exact retry set on iframe load
      expect(observedLoadRetry).toEqual(EXPECTED_TEMP_CHAT_RETRY);

      // Verify exact disable behavior (supported providers reload to TEMP_CHAT_NORMAL_URLS; unsupported post NEW_CHAT)
      const actualSupportedMap = Object.fromEntries(
        ALL_PROVIDER_IDS.map((id) => [id, !observedDisableBehavior[id].postedNewChatOnDisable])
      );
      expect(actualSupportedMap).toEqual(EXPECTED_TEMP_CHAT_SUPPORTED);

      for (const [providerId, expectedNormalUrl] of Object.entries(EXPECTED_TEMP_CHAT_NORMAL_URLS)) {
        expect(observedDisableBehavior[providerId]).toEqual({
          srcAfterDisable: expectedNormalUrl,
          postedNewChatOnDisable: false,
        });
      }
      for (const providerId of ALL_PROVIDER_IDS) {
        if (!EXPECTED_TEMP_CHAT_SUPPORTED[providerId]) {
          expect(observedDisableBehavior[providerId]).toEqual({
            srcAfterDisable: EXPECTED_INITIAL_FRAME_URLS[providerId],
            postedNewChatOnDisable: true,
          });
        }
      }
    });

    it('pins Grok preferInPageNewChat special case when clicking #new-chat-btn in temporary chat mode', async () => {
      const { handleByProvider } = await bootMultiPanel([
        'chatgpt',
        'claude',
        'grok',
        'aistudio',
        'gemini',
      ]);
      vi.useFakeTimers();

      // Enable temporary chat mode first
      document.getElementById('temporary-chat-btn').click();
      vi.advanceTimersByTime(5500);

      // Mutate iframe src attributes to sentinel values to observe which panels reload iframe vs post in-page NEW_CHAT
      for (const handle of Object.values(handleByProvider)) {
        handle.iframe.setAttribute('src', 'https://sentinel.example/current');
        handle.clearCalls();
      }

      // Click #new-chat-btn (calls startFreshChatForPanel with preferInPageNewChat: true)
      const newChatBtn = document.getElementById('new-chat-btn');
      newChatBtn.disabled = false;
      newChatBtn.click();
      vi.advanceTimersByTime(4500);

      // Grok does NOT reload iframe.src; it posts NEW_CHAT + 3 ENABLE_TEMP_CHAT retries!
      expect(handleByProvider.grok.getSrc()).toBe('https://sentinel.example/current');
      expect(handleByProvider.grok.calls()).toEqual([
        [{ type: 'NEW_CHAT', providerMode: null, context: 'multi-panel' }, 'https://grok.com'],
        [{ type: 'ENABLE_TEMP_CHAT', providerMode: null, context: 'multi-panel' }, 'https://grok.com'],
        [{ type: 'ENABLE_TEMP_CHAT', providerMode: null, context: 'multi-panel' }, 'https://grok.com'],
        [{ type: 'ENABLE_TEMP_CHAT', providerMode: null, context: 'multi-panel' }, 'https://grok.com'],
      ]);

      // Other URL-driven providers (chatgpt, claude, aistudio) reload their iframe to TEMP_CHAT_URLS without posting NEW_CHAT
      for (const urlDrivenId of ['chatgpt', 'claude', 'aistudio']) {
        expect(handleByProvider[urlDrivenId].getSrc()).toBe(EXPECTED_TEMP_CHAT_URLS[urlDrivenId]);
        expect(handleByProvider[urlDrivenId].calls()).toEqual([]);
      }

      // Non-URL retry provider (gemini) also posts NEW_CHAT + 3 ENABLE_TEMP_CHAT retries without reloading iframe
      expect(handleByProvider.gemini.getSrc()).toBe('https://sentinel.example/current');
      expect(handleByProvider.gemini.calls().map(([msg]) => msg.type)).toEqual([
        'NEW_CHAT',
        'ENABLE_TEMP_CHAT',
        'ENABLE_TEMP_CHAT',
        'ENABLE_TEMP_CHAT',
      ]);
    });
  });

  describe('Grok WebSocket cookie sync and frame->host status message handling', () => {
    it('requests syncGrokWebSocketCookies only when a grok panel is added or switched to', async () => {
      await bootMultiPanel(['chatgpt', 'claude']);
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith({
        action: 'syncGrokWebSocketCookies',
      });

      await bootMultiPanel(['chatgpt', 'grok']);
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
        action: 'syncGrokWebSocketCookies',
      });
    });

    it('accepts PANELIZE_PROVIDER_LOCATION only from matching panel window+origin+provider and opens current conversation URL in new tab', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'aistudio']);

      //Spoofed provider field is ignored
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_LOCATION',
            context: 'multi-panel-provider-status',
            provider: 'aistudio',
            url: 'https://aistudio.google.com/prompts/1SavedPromptId',
          },
          source: handleByProvider.chatgpt.fakeWindow,
          origin: 'https://chatgpt.com',
        })
      );

      // The silent fake frame never answers PANELIZE_GET_LOCATION, so the
      // click falls back to the cached location after the query times out.
      handleByProvider.aistudio.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenLastCalledWith({
        url: 'https://aistudio.google.com/prompts/new_chat',
      }));
      chrome.tabs.create.mockClear();

      // Valid location report from aistudio frame updates currentUrl
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_LOCATION',
            context: 'multi-panel-provider-status',
            provider: 'aistudio',
            url: 'https://aistudio.google.com/prompts/1SavedPromptId',
          },
          source: handleByProvider.aistudio.fakeWindow,
          origin: 'https://aistudio.google.com',
        })
      );

      handleByProvider.aistudio.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenLastCalledWith({
        url: 'https://aistudio.google.com/prompts/1SavedPromptId',
      }));
    });

    it('keeps send-focus tracking alive past 12s on PANELIZE_PROVIDER_BUSY only for chatgpt and aistudio, and posts PANELIZE_RESTORE_USER_FOCUS to exact origins', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'aistudio']);
      vi.useFakeTimers();

      // Trigger Send All on empty input -> sends TRIGGER_SEND with activeSendFocusRequestId
      const unifiedInput = document.getElementById('unified-input');
      unifiedInput.value = '';
      document.getElementById('send-all-btn').click();
      await Promise.resolve();

      const requestId = handleByProvider.chatgpt.calls()[0][0].requestId;
      expect(requestId).toMatch(/^send-focus-/);
      for (const handle of Object.values(handleByProvider)) {
        handle.clearCalls();
      }

      // Send PANELIZE_PROVIDER_BUSY from claude (untracked) and aistudio (tracked)
      for (const [providerId, origin] of [
        ['claude', 'https://claude.ai'],
        ['aistudio', 'https://aistudio.google.com'],
      ]) {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: {
              type: 'PANELIZE_PROVIDER_BUSY',
              context: 'multi-panel-provider-status',
              provider: providerId,
              requestId,
            },
            source: handleByProvider[providerId].fakeWindow,
            origin,
          })
        );
      }

      // Advance past the 12000ms SEND_FOCUS_RESTORE_DELAYS window:
      // Because aistudio is tracked and busy, activeSendFocusRequestId remains active!
      await vi.advanceTimersByTimeAsync(15000);
      unifiedInput.focus();

      // User interaction in aistudio cancels send focus restore and posts PANELIZE_RESTORE_USER_FOCUS
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_USER_INTERACTION',
            context: 'multi-panel-provider-status',
            provider: 'aistudio',
            requestId,
          },
          source: handleByProvider.aistudio.fakeWindow,
          origin: 'https://aistudio.google.com',
        })
      );

      const nonProgressCalls = (calls) => calls.filter(([message]) => message?.type !== 'PANELIZE_PROGRESS_POLL');
      expect(nonProgressCalls(handleByProvider.aistudio.calls())).toEqual([
        [
          { type: 'PANELIZE_RESTORE_USER_FOCUS', context: 'multi-panel' },
          'https://aistudio.google.com',
        ],
      ]);

      // Repeat with ONLY claude sending PANELIZE_PROVIDER_BUSY -> untracked, so session expires at 12000ms
      document.getElementById('send-all-btn').click();
      await Promise.resolve();
      const claudeReqId = handleByProvider.claude.calls()[0][0].requestId;
      for (const handle of Object.values(handleByProvider)) {
        handle.clearCalls();
      }

      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_BUSY',
            context: 'multi-panel-provider-status',
            provider: 'claude',
            requestId: claudeReqId,
          },
          source: handleByProvider.claude.fakeWindow,
          origin: 'https://claude.ai',
        })
      );

      vi.advanceTimersByTime(15000);
      unifiedInput.focus();

      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_USER_INTERACTION',
            context: 'multi-panel-provider-status',
            provider: 'claude',
            requestId: claudeReqId,
          },
          source: handleByProvider.claude.fakeWindow,
          origin: 'https://claude.ai',
        })
      );

      expect(nonProgressCalls(handleByProvider.claude.calls())).toEqual([]);
    });
  });

  describe('Issue #186: live panel location, copy chat link and copy all links', () => {
    const PROVIDER_ORIGIN = {
      chatgpt: 'https://chatgpt.com',
      claude: 'https://claude.ai',
      gemini: 'https://gemini.google.com',
    };

    /** Makes a fake panel frame answer PANELIZE_GET_LOCATION like the content script. */
    function answerLocationQueries(handle, getUrl) {
      handle.fakeWindow.postMessage.mockImplementation((message, targetOrigin) => {
        if (message?.type !== 'PANELIZE_GET_LOCATION' || targetOrigin !== PROVIDER_ORIGIN[handle.providerId]) {
          return;
        }
        window.dispatchEvent(new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_LOCATION',
            requestId: message.requestId,
            provider: handle.providerId,
            url: getUrl(),
            context: 'multi-panel-provider-status',
          },
          source: handle.fakeWindow,
          origin: targetOrigin,
        }));
      });
    }

    function reportLocation(handle, url) {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'PANELIZE_PROVIDER_LOCATION',
          provider: handle.providerId,
          url,
          context: 'multi-panel-provider-status',
        },
        source: handle.fakeWindow,
        origin: PROVIDER_ORIGIN[handle.providerId],
      }));
    }

    function stubClipboard() {
      const writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      return writeText;
    }

    function lastToastText() {
      return Array.from(document.querySelectorAll('.panelize-toast')).at(-1)?.textContent;
    }

    it('Open in new tab asks the frame for its live URL with PANELIZE_GET_LOCATION and opens it', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;
      // The passive report is stale: the page moved on through its own main-world pushState.
      reportLocation(chatgpt, 'https://chatgpt.com/');
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/live-123');

      chatgpt.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: 'https://chatgpt.com/c/live-123',
      }));

      const queries = chatgpt.calls().filter(([message]) => message?.type === 'PANELIZE_GET_LOCATION');
      expect(queries.map(([, origin]) => origin)).toEqual(['https://chatgpt.com', 'https://chat.openai.com']);
      expect(queries[0][0]).toEqual({
        type: 'PANELIZE_GET_LOCATION',
        requestId: expect.stringMatching(/^location-/),
        context: 'multi-panel',
      });
    });

    it('falls back to the cached URL when the frame does not answer, and ignores a reply from another panel', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const { chatgpt, claude } = handleByProvider;
      reportLocation(chatgpt, 'https://chatgpt.com/c/cached-1');
      // Claude's frame echoes ChatGPT's requestId from its own window: not trusted for ChatGPT.
      chatgpt.fakeWindow.postMessage.mockImplementation((message) => {
        if (message?.type !== 'PANELIZE_GET_LOCATION') return;
        window.dispatchEvent(new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_LOCATION',
            requestId: message.requestId,
            provider: 'chatgpt',
            url: 'https://chatgpt.com/c/spoofed',
            context: 'multi-panel-provider-status',
          },
          source: claude.fakeWindow,
          origin: 'https://claude.ai',
        }));
      });

      const startedAt = Date.now();
      chatgpt.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: 'https://chatgpt.com/c/cached-1',
      }));
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(200);
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    });

    it('Copy chat link writes the live conversation URL and says the link was copied', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;
      const button = chatgpt.panelEl.querySelector('.copy-panel-link-btn');
      expect(button).not.toBeNull();
      // Sits right before Open in new tab.
      expect(button.nextElementSibling?.classList.contains('open-provider-top-level-btn')).toBe(true);
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/abc-123');

      button.click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/c/abc-123'));
      await vi.waitFor(() => expect(lastToastText()).toBe('Link copied'));
    });

    it('Copy chat link copies the home page and says so for a new or temporary chat', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/?temporary-chat=true');

      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/'));
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
      ));
    });

    it('Copy chat link reports a clipboard failure instead of claiming success', async () => {
      const writeText = stubClipboard();
      writeText.mockImplementation(() => Promise.reject(new Error('Document is not focused.')));
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      answerLocationQueries(handleByProvider.chatgpt, () => 'https://chatgpt.com/c/abc-123');

      handleByProvider.chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(lastToastText()).toBe("Couldn't copy the link"));
    });

    it('Copy all links copies one "Name: url" line per unmuted panel and notes home-page fallbacks', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini']);
      const { chatgpt, claude, gemini } = handleByProvider;
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/live-1');
      answerLocationQueries(claude, () => 'https://claude.ai/new?incognito');
      answerLocationQueries(gemini, () => 'https://gemini.google.com/app/muted-chat');
      gemini.panelEl.querySelector('.mute-panel-btn').click();
      gemini.clearCalls();

      const button = document.getElementById('copy-all-links-btn');
      expect(button?.classList.contains('toolbar-btn')).toBe(true);
      button.click();

      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      expect(writeText.mock.calls[0][0]).toBe(
        'ChatGPT: https://chatgpt.com/c/live-1\nClaude: https://claude.ai/new'
      );
      // Muted panels are not queried at all.
      expect(gemini.calls().filter(([message]) => message?.type === 'PANELIZE_GET_LOCATION')).toHaveLength(0);
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'Panel links copied: 2 · 1 fell back to the home page'
      ));
    });

    it('drops a PANELIZE_PROVIDER_LOCATION reply that arrives after its query timed out', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;
      reportLocation(chatgpt, 'https://chatgpt.com/c/cached-1');
      let lateReplyDelivered = false;
      chatgpt.fakeWindow.postMessage.mockImplementation((message, targetOrigin) => {
        if (message?.type !== 'PANELIZE_GET_LOCATION' || targetOrigin !== 'https://chatgpt.com') return;
        setTimeout(() => {
          window.dispatchEvent(new MessageEvent('message', {
            data: {
              type: 'PANELIZE_PROVIDER_LOCATION',
              requestId: message.requestId,
              provider: 'chatgpt',
              url: 'https://chatgpt.com/c/late-reply',
              context: 'multi-panel-provider-status',
            },
            source: chatgpt.fakeWindow,
            origin: targetOrigin,
          }));
          lateReplyDelivered = true;
        }, 400);
      });

      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/c/cached-1'));
      await vi.waitFor(() => expect(lateReplyDelivered).toBe(true), { timeout: 1000 });

      // The frame goes silent: the next copy falls back to the cache, which
      // the late reply must not have overwritten.
      chatgpt.fakeWindow.postMessage.mockImplementation(() => {});
      writeText.mockClear();
      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/c/cached-1');
    });

    it('a slow Copy all links does not overwrite a later single-panel copy that finished first', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const { chatgpt, claude } = handleByProvider;
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/fast-1');
      // Claude's frame never answers, so Copy all links waits for its timeout.
      reportLocation(claude, 'https://claude.ai/chat/0f1e2d3c-aaaa-bbbb-cccc-111122223333');

      document.getElementById('copy-all-links-btn').click();
      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();

      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/c/fast-1'));
      await vi.waitFor(() => expect(lastToastText()).toBe('Link copied'));
      // Well past the 250ms location timeout the older copy-all has settled.
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(lastToastText()).toBe('Link copied');
    });

    it('Copy all links explains when no unmuted panel has a link', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      handleByProvider.chatgpt.panelEl.querySelector('.mute-panel-btn').click();

      document.getElementById('copy-all-links-btn').click();
      await vi.waitFor(() => expect(lastToastText()).toBe('No unmuted panel has a web link to copy'));
      expect(writeText).not.toHaveBeenCalled();
    });

    it('replaces any existing toast when consecutive copy actions trigger showToast', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'gemini']);
      const { chatgpt, gemini } = handleByProvider;
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/live-1');
      answerLocationQueries(gemini, () => 'https://gemini.google.com/app/live-2');

      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(document.querySelectorAll('.panelize-toast')).toHaveLength(1));
      expect(document.querySelector('.panelize-toast').textContent).toBe('Link copied');

      document.getElementById('copy-all-links-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => {
        const toasts = document.querySelectorAll('.panelize-toast');
        expect(toasts).toHaveLength(1);
        expect(toasts[0].textContent).toBe('Panel links copied: 2');
      });
    });

    it('never leaks configured Custom Web ?token= params into single copy, Copy All, or Open in new tab', async () => {
      const writeText = stubClipboard();
      const customRecord = {
        id: 'custom-f1f2f3f4f5',
        kind: 'web',
        name: 'Token WebUI',
        url: 'https://webui.example.com/chat?token=TEST_ONLY',
        frameRuleId: 10999,
        createdAt: 1700000000000,
      };
      const { handleByProvider } = await bootMultiPanel(
        [customRecord.id, 'chatgpt'],
        {},
        { customProviders: [customRecord] }
      );
      const custom = handleByProvider[customRecord.id];
      const chatgpt = handleByProvider.chatgpt;

      custom.fakeWindow.postMessage.mockImplementation((message, targetOrigin) => {
        if (message?.type !== 'PANELIZE_GET_LOCATION' || targetOrigin !== 'https://webui.example.com') {
          return;
        }
        window.dispatchEvent(new MessageEvent('message', {
          data: {
            type: 'PANELIZE_PROVIDER_LOCATION',
            requestId: message.requestId,
            provider: customRecord.id,
            url: 'https://webui.example.com/chat?token=TEST_ONLY',
            context: 'multi-panel-provider-status',
          },
          source: custom.fakeWindow,
          origin: targetOrigin,
        }));
      });
      answerLocationQueries(chatgpt, () => 'https://chatgpt.com/c/live-1');

      // 1. Single Copy must strip ?token=TEST_ONLY and show the fallback notice.
      custom.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://webui.example.com/chat'));
      expect(writeText.mock.calls[0][0]).not.toContain('TEST_ONLY');
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
      ));

      // 2. Copy All must strip ?token=TEST_ONLY and count it as a home-page fallback.
      writeText.mockClear();
      document.getElementById('copy-all-links-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      expect(writeText.mock.calls[0][0]).toBe(
        'Token WebUI: https://webui.example.com/chat\nChatGPT: https://chatgpt.com/c/live-1'
      );
      expect(writeText.mock.calls[0][0]).not.toContain('TEST_ONLY');
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'Panel links copied: 2 · 1 fell back to the home page'
      ));

      // 3. Open in new tab must also strip ?token=TEST_ONLY.
      custom.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: 'https://webui.example.com/chat',
      }));
    });

    it('invalidates cached live panel URL on iframe load so a silent navigated frame after 250ms falls back cleanly to home URL', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;

      // Panel previously had a live chat URL cached.
      reportLocation(chatgpt, 'https://chatgpt.com/c/stale-previous-chat');

      // Frame navigates / reloads to a silent document (e.g., cross-origin SSO or dead frame)
      // that no longer answers PANELIZE_GET_LOCATION.
      chatgpt.iframe.dispatchEvent(new Event('load'));

      // Single Copy waits 250ms and must fall back to the home URL with fallback notice,
      // NOT reuse stale-previous-chat and NOT claim "Link copied".
      const startedAt = Date.now();
      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/'));
      expect(Date.now() - startedAt).toBeGreaterThanOrEqual(200);
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
      ));

      // Copy All and Open in new tab must also fall back cleanly to the home URL.
      writeText.mockClear();
      document.getElementById('copy-all-links-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('ChatGPT: https://chatgpt.com/'));
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'Panel links copied: 1 · 1 fell back to the home page'
      ));

      chatgpt.panelEl.querySelector('.open-provider-top-level-btn').click();
      await vi.waitFor(() => expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: 'https://chatgpt.com/',
      }));
    });

    it('invalidates cached live panel URL and settles pending queries on iframe refresh (src reset)', async () => {
      const writeText = stubClipboard();
      const { handleByProvider } = await bootMultiPanel(['chatgpt']);
      const chatgpt = handleByProvider.chatgpt;

      reportLocation(chatgpt, 'https://chatgpt.com/c/before-refresh');

      // Trigger panel refresh (src reset) while frame stays silent.
      chatgpt.panelEl.querySelector('.refresh-panel-btn').click();

      chatgpt.panelEl.querySelector('.copy-panel-link-btn').click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('https://chatgpt.com/'));
      await vi.waitFor(() => expect(lastToastText()).toBe(
        'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
      ));
    });

    it('cancels Open in new tab cleanly if a silent HTTP loopback Custom Web provider with ?token=TEST_ONLY is deleted during await', async () => {
      const storageListeners = [];
      chrome.storage.onChanged = {
        addListener: vi.fn((fn) => storageListeners.push(fn)),
        removeListener: vi.fn((fn) => {
          const idx = storageListeners.indexOf(fn);
          if (idx !== -1) storageListeners.splice(idx, 1);
        }),
      };

      const localTokenRecord = {
        id: 'custom-a9b8c7d6e5',
        kind: 'web',
        name: 'Local HTTP Token WebUI',
        url: 'http://127.0.0.1:8080/chat?token=TEST_ONLY',
        frameRuleId: 10998,
        createdAt: 1700000000000,
      };
      const { handleByProvider } = await bootMultiPanel(
        [localTokenRecord.id, 'chatgpt'],
        {},
        { customProviders: [localTokenRecord] }
      );
      const custom = handleByProvider[localTokenRecord.id];

      // Silent frame: never responds to PANELIZE_GET_LOCATION so Open awaits the 250ms timeout.
      custom.panelEl.querySelector('.open-provider-top-level-btn').click();

      // While Open is awaiting location, the custom provider is deleted from local storage.
      chrome.storage.local.get.mockImplementation((keys) => {
        const base =
          typeof keys === 'object' && keys !== null && !Array.isArray(keys) ? { ...keys } : {};
        return Promise.resolve({ ...base, customProviders: [] });
      });
      for (const listener of [...storageListeners]) {
        listener({ customProviders: { oldValue: [localTokenRecord], newValue: [] } }, 'local');
      }

      // Wait past the 250ms location timeout: Open must cancel cleanly and never open ?token=TEST_ONLY.
      await new Promise((resolve) => setTimeout(resolve, 350));
      expect(chrome.tabs.create).not.toHaveBeenCalled();
    });
  });
});
