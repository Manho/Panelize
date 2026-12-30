import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MULTI_PANEL_MUTED_SLOTS_KEY,
  matchRestoredMutedPanelIds,
  reorderPanelElementWithMoveBefore,
  resolvePanelDropTargetIndex,
  serializeMutedPanelSlots,
  supportsMoveBefore,
} from '../modules/panel-reorder.js';
import {
  getActiveTargetPanels,
  getFillTargetPanels,
  getSubmitTargetPanels,
} from '../modules/panel-action-results.js';
import { layoutStitchedGrid } from '../modules/snapshot-stitch.js';
import { RATING_PROMPT_STORAGE_KEY } from '../modules/rating-prompt.js';

const MULTI_PANEL_HTML = readFileSync(
  resolve(process.cwd(), 'multi-panel/multi-panel.html'),
  'utf8'
);
const MULTI_PANEL_BODY_HTML = MULTI_PANEL_HTML
  .match(/<body[^>]*>([\s\S]*?)<\/body>/i)[1]
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2Z2ioAAAAASUVORK5CYII=';

const PROVIDER_ORIGINS = {
  chatgpt: 'https://chatgpt.com',
  claude: 'https://claude.ai',
  gemini: 'https://gemini.google.com',
  deepseek: 'https://chat.deepseek.com',
  kimi: 'https://www.kimi.com',
};

const ALL_LOCALES = ['en', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'ru', 'zh_CN', 'zh_TW'];
const NEW_I18N_KEYS = [
  'panelMuteTitle',
  'panelUnmuteTitle',
  'panelMuteChipTitle',
  'panelUnmuteChipTitle',
  'panelMutedBadge',
  'panelMaximizeTitle',
  'panelRestoreTitle',
  'panelDragHandleTitle',
  'msgAllPanelsMutedStatus',
  'msgAllPanelsMuted',
  'msgAllPanelsMutedShare',
];

describe('Issue #133 pure helpers: moveBefore, drop hit-testing, session mute serialization, compact snapshot layout', () => {
  it('feature-detects Element.prototype.moveBefore without any fallback', () => {
    expect(supportsMoveBefore({ moveBefore() {} })).toBe(true);
    expect(supportsMoveBefore({})).toBe(false);
    expect(supportsMoveBefore(null)).toBe(false);

    const insertBeforeSpy = vi.fn();
    const appendChildSpy = vi.fn();
    const gridWithoutMoveBefore = {
      insertBefore: insertBeforeSpy,
      appendChild: appendChildSpy,
    };
    const fakeEls = [{ id: 'a' }, { id: 'b' }];
    expect(reorderPanelElementWithMoveBefore(gridWithoutMoveBefore, fakeEls, 0, 1)).toBe(false);
    expect(insertBeforeSpy).not.toHaveBeenCalled();
    expect(appendChildSpy).not.toHaveBeenCalled();
  });

  it('calls grid.moveBefore with exact reference nodes for forward, backward, and tail moves', () => {
    const moveBefore = vi.fn();
    const grid = { moveBefore };
    const els = [{ id: 'p0' }, { id: 'p1' }, { id: 'p2' }];

    // Move p0 -> index 2 (end): referenceNode must be null
    expect(reorderPanelElementWithMoveBefore(grid, els, 0, 2)).toBe(true);
    expect(moveBefore).toHaveBeenLastCalledWith(els[0], null);

    // Move p0 -> index 1: referenceNode must be els[2]
    expect(reorderPanelElementWithMoveBefore(grid, els, 0, 1)).toBe(true);
    expect(moveBefore).toHaveBeenLastCalledWith(els[0], els[2]);

    // Move p2 -> index 0: referenceNode must be els[0]
    expect(reorderPanelElementWithMoveBefore(grid, els, 2, 0)).toBe(true);
    expect(moveBefore).toHaveBeenLastCalledWith(els[2], els[0]);

    // No-op when indices match or out of range
    moveBefore.mockClear();
    expect(reorderPanelElementWithMoveBefore(grid, els, 1, 1)).toBe(false);
    expect(reorderPanelElementWithMoveBefore(grid, els, -1, 1)).toBe(false);
    expect(reorderPanelElementWithMoveBefore(grid, els, 0, 3)).toBe(false);
    expect(moveBefore).not.toHaveBeenCalled();
  });

  it('resolves drop target indices across 1xN rows and 2x2 grids', () => {
    const rowRects = [
      { left: 0, top: 0, right: 300, bottom: 600 },
      { left: 304, top: 0, right: 604, bottom: 600 },
      { left: 608, top: 0, right: 908, bottom: 600 },
    ];
    expect(resolvePanelDropTargetIndex(rowRects, 0, 700, 120)).toBe(2);
    expect(resolvePanelDropTargetIndex(rowRects, 2, 100, 120)).toBe(0);
    // Gap between panel 0 and panel 1 resolves to nearest panel center
    expect(resolvePanelDropTargetIndex(rowRects, 0, 302, 120)).toBe(0);

    const grid2x2 = [
      { left: 0, top: 0, right: 400, bottom: 300 },
      { left: 404, top: 0, right: 804, bottom: 300 },
      { left: 0, top: 304, right: 400, bottom: 604 },
      { left: 404, top: 304, right: 804, bottom: 604 },
    ];
    expect(resolvePanelDropTargetIndex(grid2x2, 0, 600, 450)).toBe(3);
    expect(resolvePanelDropTargetIndex(grid2x2, 3, 150, 450)).toBe(2);
  });

  it('serializes and restores session muted slots including per-panel Gemini accountIndex', () => {
    const panels = [
      { id: 'old-0', providerId: 'chatgpt', geminiAccountIndex: null },
      { id: 'old-1', providerId: 'gemini', geminiAccountIndex: 2 },
      { id: 'old-2', providerId: 'gemini', geminiAccountIndex: 6 },
    ];
    const serialized = serializeMutedPanelSlots(
      panels,
      new Set(['old-1']),
      (p) => p.geminiAccountIndex
    );
    expect(serialized).toEqual([{ index: 1, providerId: 'gemini', accountIndex: 2 }]);

    const reloadedPanels = [
      { id: 'new-0', providerId: 'chatgpt', geminiAccountIndex: null },
      { id: 'new-1', providerId: 'gemini', geminiAccountIndex: 2 },
      { id: 'new-2', providerId: 'gemini', geminiAccountIndex: 6 },
    ];
    const restored = matchRestoredMutedPanelIds(
      reloadedPanels,
      serialized,
      (p) => p.geminiAccountIndex
    );
    expect([...restored]).toEqual(['new-1']);
  });

  it('filters muted panels cleanly in getActiveTargetPanels, getFillTargetPanels, and getSubmitTargetPanels', () => {
    const panels = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const muted = new Set(['b']);
    expect(getActiveTargetPanels(panels, muted).map((p) => p.id)).toEqual(['a', 'c']);
    expect(getFillTargetPanels(panels, new Set(['b', 'c']), muted).map((p) => p.id)).toEqual(['c']);
    expect(getSubmitTargetPanels(panels, new Set(['a', 'b']), muted).map((p) => p.id)).toEqual(['a']);
  });

  it('packs surviving panels cleanly with compact layoutStitchedGrid when a middle panel is muted', () => {
    const layout = layoutStitchedGrid({
      rows: [[
        { rect: { left: 4, top: 4, width: 300 }, height: 400 },
        { rect: { left: 612, top: 4, width: 300 }, height: 400 },
      ]],
      gridLeft: 0,
      gridWidth: 916,
      gap: 4,
      padding: 4,
      compact: true,
    });
    expect(layout.width).toBe(4 + 300 + 4 + 300 + 4);
    expect(layout.rows[0].cells.map((c) => c.x)).toEqual([4, 308]);
  });

  it('provides all 11 new localization keys across all 10 locales with zero forbidden store or brand names', () => {
    for (const locale of ALL_LOCALES) {
      const messages = JSON.parse(
        readFileSync(resolve(process.cwd(), `_locales/${locale}/messages.json`), 'utf8')
      );
      for (const key of NEW_I18N_KEYS) {
        expect(typeof messages[key]?.message, `${locale}:${key}`).toBe('string');
        expect(messages[key].message.trim().length, `${locale}:${key}`).toBeGreaterThan(0);
        expect(messages[key].message, `${locale}:${key}`).not.toMatch(/Chrome Web Store/i);
      }
      // P2-2: Restore panel tooltip must not promise Esc when iframe focus cannot bubble Escape
      expect(messages.panelRestoreTitle.message, `${locale}:panelRestoreTitle`).not.toMatch(/\((?:Esc|Échap)\)/i);
    }
  });
});

describe('Issue #133 Multi-Panel integration: Mute, Maximize overlay, Escape guard, and moveBefore feature detection', () => {
  let cleanupListeners = [];
  let storageChangeListeners = [];
  let sessionStore = {};
  let syncStore = {};
  let localStore = {};

  beforeEach(() => {
    vi.clearAllMocks();
    cleanupListeners = [];
    storageChangeListeners = [];
    sessionStore = {};
    syncStore = {};
    localStore = {};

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
    chrome.tabs = {
      create: vi.fn(() => Promise.resolve({ id: 99 })),
    };
    chrome.storage.session = {
      get: vi.fn((key) => {
        if (typeof key === 'string') {
          return Promise.resolve(key in sessionStore ? { [key]: structuredClone(sessionStore[key]) } : {});
        }
        return Promise.resolve(structuredClone(sessionStore));
      }),
      set: vi.fn((items) => {
        Object.assign(sessionStore, structuredClone(items));
        return Promise.resolve();
      }),
      remove: vi.fn((key) => {
        delete sessionStore[key];
        return Promise.resolve();
      }),
    };
    chrome.storage.local.get.mockImplementation((keys) => {
      if (typeof keys === 'string') {
        return Promise.resolve(keys in localStore ? { [keys]: structuredClone(localStore[keys]) } : {});
      }
      if (typeof keys === 'object' && keys !== null && !Array.isArray(keys)) {
        const res = { ...keys };
        for (const k of Object.keys(keys)) {
          if (k in localStore) res[k] = structuredClone(localStore[k]);
        }
        return Promise.resolve(res);
      }
      return Promise.resolve({});
    });
    chrome.storage.local.set.mockImplementation((items) => {
      Object.assign(localStore, structuredClone(items));
      return Promise.resolve();
    });
    chrome.storage.sync.set.mockImplementation((items) => {
      Object.assign(syncStore, structuredClone(items));
      return Promise.resolve();
    });
    chrome.storage.onChanged.addListener.mockImplementation((listener) => {
      storageChangeListeners.push(listener);
    });
    chrome.runtime.sendMessage.mockImplementation((_msg, callback) => {
      if (callback) callback({ success: true });
      return Promise.resolve({ success: true });
    });
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) })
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

  async function bootMultiPanel(
    providerIds,
    { initialSession = {}, extraSync = {}, extraLocal = {}, expectedPanelCount = providerIds.length } = {}
  ) {
    for (const cleanup of cleanupListeners.splice(0)) {
      cleanup();
    }
    storageChangeListeners = [];
    vi.resetModules();
    Object.assign(sessionStore, structuredClone(initialSession));
    Object.assign(localStore, structuredClone(extraLocal));
    document.body.innerHTML = MULTI_PANEL_BODY_HTML;

    const layout = `1x${Math.max(1, Math.min(expectedPanelCount, 12))}`;
    syncStore = {
      theme: 'light',
      language: 'en',
      multiPanelLayout: layout,
      enabledProviders: [...providerIds],
      providerOrder: [...providerIds],
      ...extraSync,
    };

    chrome.storage.sync.get.mockImplementation((defaults) => {
      const base =
        typeof defaults === 'object' && defaults !== null && !Array.isArray(defaults)
          ? { ...defaults }
          : {};
      return Promise.resolve({ ...base, ...structuredClone(syncStore) });
    });

    const mod = await import('../multi-panel/multi-panel.js');
    await vi.waitFor(() => {
      expect(document.querySelectorAll('#panel-grid .panel-item')).toHaveLength(expectedPanelCount);
    });
    await vi.waitFor(() => {
      const calls = chrome.storage.session.get.mock.calls.map(([arg]) => arg);
      expect(calls).toContain('pendingMultiPanelAction');
    });

    const panelItems = Array.from(document.querySelectorAll('#panel-grid .panel-item'));
    const handleByProvider = {};
    panelItems.forEach((panelEl, index) => {
      const providerId =
        panelEl.querySelector('.panel-header-left img')?.dataset.providerId || providerIds[index];
      const iframe = panelEl.querySelector('iframe');
      const fakeWindow = {
        marker: providerId,
        postMessage: vi.fn((message, targetOrigin) => {
          if (
            message?.type === 'INJECT_TEXT' &&
            message?.context === 'multi-panel' &&
            message?.requestId &&
            typeof targetOrigin === 'string' &&
            targetOrigin.startsWith('https://')
          ) {
            queueMicrotask(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  source: fakeWindow,
                  origin: targetOrigin,
                  data: {
                    type: 'PANELIZE_ACTION_RESULT',
                    context: 'multi-panel-action-result',
                    requestId: message.requestId,
                    provider: providerId,
                    action: message.action || (message.autoSubmit ? 'submit' : 'fill'),
                    status: 'succeeded',
                  },
                })
              );
            });
          }
        }),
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
      };
    });

    return { mod, handleByProvider, panelItems };
  }

  it('mutes via header or toolbar chip, persists ONLY in chrome.storage.session, skips Send All / New Chat / Temp Chat, and guards all-muted sends', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
    const { chatgpt, claude } = handleByProvider;

    // Mute ChatGPT via panel header toggle
    const headerMuteBtn = chatgpt.panelEl.querySelector('.mute-panel-btn');
    headerMuteBtn.click();

    expect(headerMuteBtn.getAttribute('aria-pressed')).toBe('true');
    expect(chatgpt.panelEl.classList.contains('is-muted')).toBe(true);
    expect(chatgpt.panelEl.querySelector('.panel-muted-badge').hidden).toBe(false);

    const chatgptChip = document.querySelector(`.panel-selector[data-panel-id="${chatgpt.panelId}"]`);
    expect(chatgptChip.classList.contains('is-muted')).toBe(true);
    expect(chatgptChip.querySelector('.panel-selector-toggle').getAttribute('aria-pressed')).toBe('true');

    // Persisted ONLY to chrome.storage.session, NEVER chrome.storage.sync
    expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
      { index: 0, providerId: 'chatgpt' },
    ]);
    expect(syncStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toBeUndefined();

    // Send All skips muted ChatGPT and sends only to Claude
    await mod.broadcastMessage('Hello active panel', true);
    expect(chatgpt.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(claude.fakeWindow.postMessage).toHaveBeenCalled();
    expect(document.getElementById('send-status').textContent).toBe('Sent to 1 AI');
    await vi.waitFor(() => {
      expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);
    });

    // New Chat for All skips muted ChatGPT
    chatgpt.fakeWindow.postMessage.mockClear();
    claude.fakeWindow.postMessage.mockClear();
    document.getElementById('new-chat-btn').click();
    expect(chatgpt.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(claude.fakeWindow.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'NEW_CHAT' }),
      'https://claude.ai'
    );

    // Individual controls (manual reload) still work on muted ChatGPT
    const initialSrc = chatgpt.iframe.getAttribute('src');
    chatgpt.iframe.setAttribute('src', 'https://chatgpt.com/c/old');
    chatgpt.panelEl.querySelector('.refresh-panel-btn').click();
    expect(chatgpt.iframe.getAttribute('src')).toBe(initialSrc);

    // Now mute Claude via toolbar chip -> ALL panels muted
    const claudeChipToggle = document.querySelector(
      `.panel-selector[data-panel-id="${claude.panelId}"] .panel-selector-toggle`
    );
    claudeChipToggle.click();
    expect(claude.panelEl.classList.contains('is-muted')).toBe(true);

    chatgpt.fakeWindow.postMessage.mockClear();
    claude.fakeWindow.postMessage.mockClear();

    await mod.broadcastMessage('Should not send', true);
    expect(chatgpt.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(claude.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(document.getElementById('send-status').textContent).toBe('All panels are muted');
    // Must not increment rating sendCount when all panels are muted
    await Promise.resolve();
    expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);

    // Unmute ChatGPT via toolbar chip
    document.querySelector(
      `.panel-selector[data-panel-id="${chatgpt.panelId}"] .panel-selector-toggle`
    ).click();
    expect(chatgpt.panelEl.classList.contains('is-muted')).toBe(false);
    expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
      { index: 1, providerId: 'claude' },
    ]);
  });

  it('clears a panel from Submit (N/M) counts cleanly when muted mid-pending-submit cycle', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    const { deepseek, kimi } = handleByProvider;
    let kimiShouldSucceed = false;

    for (const handle of [deepseek, kimi]) {
      const acked = new Set();
      handle.fakeWindow.postMessage.mockImplementation((msg) => {
        if (msg?.type === 'INJECT_TEXT_WITH_IMAGES' && !acked.has(msg.requestId)) {
          acked.add(msg.requestId);
          const ok = handle === deepseek ? true : kimiShouldSucceed;
          queueMicrotask(() => {
            window.dispatchEvent(
              new MessageEvent('message', {
                data: {
                  type: 'PANELIZE_ACTION_RESULT',
                  context: 'multi-panel-action-result',
                  requestId: msg.requestId,
                  provider: handle.providerId,
                  action: 'fill',
                  status: ok ? 'succeeded' : 'failed',
                  ...(ok ? {} : { reason: 'preview-timeout' }),
                  succeededImageIds: ok ? (msg.fallbackImages || msg.images).map((i) => i.id) : [],
                },
                source: handle.fakeWindow,
                origin: PROVIDER_ORIGINS[handle.providerId],
              })
            );
          });
        }
      });
    }

    const fileInput = document.getElementById('image-file-input');
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' });
    const origFileReader = globalThis.FileReader;
    globalThis.FileReader = class MockFileReader {
      readAsDataURL() {
        this.result = SAMPLE_PNG_DATA_URL;
        if (this.onload) this.onload({ target: { result: SAMPLE_PNG_DATA_URL } });
      }
    };
    try {
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      globalThis.FileReader = origFileReader;
    }
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.image-preview-item')).toHaveLength(1);
    });

    await mod.broadcastMessage('Check mute mid-submit', true);
    const sendBtn = document.getElementById('send-all-btn');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/2)');

    // Mute failed Kimi -> active count becomes 1, DeepSeek is 1/1 ready so label updates cleanly to "Submit"
    kimi.panelEl.querySelector('.mute-panel-btn').click();
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit');

    // Now mute ready DeepSeek too -> pending-submit clears cleanly to "Send All"
    deepseek.panelEl.querySelector('.mute-panel-btn').click();
    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Send All');
  });

  it('maximizes a panel via zero-reload overlay with inert siblings, respects modal Escape precedence, and restores on layout change or removal', async () => {
    const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini']);
    const { chatgpt, claude, gemini } = handleByProvider;
    const grid = document.getElementById('panel-grid');

    // Maximize Claude
    const maxBtn = claude.panelEl.querySelector('.maximize-panel-btn');
    maxBtn.click();

    expect(grid.classList.contains('has-maximized-panel')).toBe(true);
    expect(claude.panelEl.classList.contains('is-maximized')).toBe(true);
    expect(maxBtn.getAttribute('aria-pressed')).toBe('true');
    expect(maxBtn.title).toBe('Restore panel');
    expect(maxBtn.getAttribute('aria-label')).toBe('Restore panel');
    expect(chatgpt.panelEl.classList.contains('is-maximize-sibling')).toBe(true);
    expect(chatgpt.panelEl.inert).toBe(true);
    expect(gemini.panelEl.classList.contains('is-maximize-sibling')).toBe(true);
    expect(gemini.panelEl.inert).toBe(true);
    // Siblings stay connected in DOM (zero reload!)
    expect(chatgpt.iframe.isConnected).toBe(true);
    expect(gemini.iframe.isConnected).toBe(true);

    // While Layout modal is open, Escape must NOT restore maximize
    document.getElementById('layout-btn').click();
    expect(document.getElementById('layout-modal').style.display).toBe('flex');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(grid.classList.contains('has-maximized-panel')).toBe(true);
    expect(claude.panelEl.classList.contains('is-maximized')).toBe(true);

    // Close Layout modal, then Escape restores maximize cleanly
    document.getElementById('close-layout-modal').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(grid.classList.contains('has-maximized-panel')).toBe(false);
    expect(claude.panelEl.classList.contains('is-maximized')).toBe(false);
    expect(chatgpt.panelEl.inert).toBe(false);
    expect(gemini.panelEl.inert).toBe(false);

    // Maximize again, then remove the maximized panel -> must exit maximize cleanly
    maxBtn.click();
    expect(grid.classList.contains('has-maximized-panel')).toBe(true);
    document.querySelector(`.panel-selector[data-panel-id="${claude.panelId}"] .remove-panel`).click();
    expect(grid.classList.contains('has-maximized-panel')).toBe(false);
    expect(chatgpt.panelEl.inert).toBe(false);
    expect(gemini.panelEl.inert).toBe(false);
  });

  it('hides drag handles cleanly when Element.prototype.moveBefore is unavailable', async () => {
    const origMoveBefore = Element.prototype.moveBefore;
    delete Element.prototype.moveBefore;
    try {
      await bootMultiPanel(['chatgpt', 'claude']);
      const handles = Array.from(document.querySelectorAll('.panel-drag-handle'));
      expect(handles).toHaveLength(2);
      for (const handle of handles) {
        expect(handle.hidden).toBe(true);
        expect(handle.disabled).toBe(true);
      }
    } finally {
      if (origMoveBefore !== undefined) {
        Element.prototype.moveBefore = origMoveBefore;
      }
    }
  });

  it('preserves unauthorized optional built-in and custom slots on Device B while removing explicitly closed openable panels (P1-1)', async () => {
    const customId = 'custom-aa11bb22cc';
    chrome.permissions.contains.mockImplementation(({ origins = [] } = {}) => {
      const denied = origins.some(
        (origin) => origin.includes('qianwen.com') || origin.includes('unauth.example.com')
      );
      return Promise.resolve(!denied);
    });

    const { handleByProvider } = await bootMultiPanel(
      ['qwen-cn', 'chatgpt', customId, 'claude'],
      {
        expectedPanelCount: 2,
        extraLocal: {
          customProviders: [
            {
              id: customId,
              kind: 'web',
              name: 'Unauth Custom',
              url: 'https://unauth.example.com/chat',
              frameRuleId: 10055,
              createdAt: 1,
            },
          ],
        },
        extraSync: {
          multiPanelLayout: '1x4',
          multiPanelSlots: [
            { providerId: 'qwen-cn' },
            { providerId: 'chatgpt' },
            { providerId: customId },
            { providerId: 'claude' },
          ],
        },
      }
    );

    // Boot on Device B opened only chatgpt & claude while keeping qwen-cn + customId in sync
    expect(syncStore.multiPanelSlots).toEqual([
      { providerId: 'qwen-cn' },
      { providerId: 'chatgpt' },
      { providerId: customId },
      { providerId: 'claude' },
    ]);

    // Explicitly closing locally openable Claude removes Claude while still keeping unauthorized slots
    document
      .querySelector(`.panel-selector[data-panel-id="${handleByProvider.claude.panelId}"] .remove-panel`)
      .click();
    await vi.waitFor(() => {
      expect(syncStore.multiPanelSlots).toEqual([
        { providerId: 'qwen-cn' },
        { providerId: 'chatgpt' },
        { providerId: customId },
      ]);
    });
  });

  it('preserves explicit Default (null) + /u/1 Gemini slots on reopen even when global geminiAccountIndex is 1 (P1-2)', async () => {
    const { panelItems } = await bootMultiPanel(['gemini'], {
      expectedPanelCount: 2,
      extraSync: {
        geminiAccountIndex: 1,
        multiPanelLayout: '1x2',
        multiPanelSlots: [
          { providerId: 'gemini' },
          { providerId: 'gemini', accountIndex: 1 },
        ],
      },
    });

    const select0 = panelItems[0].querySelector('.panel-gemini-account-select');
    const select1 = panelItems[1].querySelector('.panel-gemini-account-select');
    expect(select0.value).toBe('');
    expect(select1.value).toBe('1');
    expect(panelItems[0].querySelector('iframe').getAttribute('src')).toBe('https://gemini.google.com');
    expect(panelItems[1].querySelector('iframe').getAttribute('src')).toBe('https://gemini.google.com/u/1/app');
    expect(syncStore.multiPanelSlots).toEqual([
      { providerId: 'gemini' },
      { providerId: 'gemini', accountIndex: 1 },
    ]);
  });

  it('updates session mute accountIndex when a muted Gemini panel switches accounts so it stays muted across reload (P2-4)', async () => {
    const { panelItems } = await bootMultiPanel(['gemini', 'chatgpt'], {
      extraSync: {
        multiPanelSlots: [
          { providerId: 'gemini', accountIndex: 0 },
          { providerId: 'chatgpt' },
        ],
      },
    });

    // Mute Gemini /u/0
    panelItems[0].querySelector('.mute-panel-btn').click();
    expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
      { index: 0, providerId: 'gemini', accountIndex: 0 },
    ]);

    // Switch muted Gemini panel to /u/2
    const accountSelect = panelItems[0].querySelector('.panel-gemini-account-select');
    accountSelect.value = '2';
    accountSelect.dispatchEvent(new Event('change', { bubbles: true }));

    await vi.waitFor(() => {
      expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
        { index: 0, providerId: 'gemini', accountIndex: 2 },
      ]);
    });

    // Reboot Multi-Panel with persisted sync + session state -> Gemini /u/2 stays muted
    const rebooted = await bootMultiPanel(['gemini', 'chatgpt'], {
      initialSession: structuredClone(sessionStore),
      extraSync: {
        multiPanelSlots: structuredClone(syncStore.multiPanelSlots),
      },
    });
    expect(rebooted.panelItems[0].classList.contains('is-muted')).toBe(true);
    expect(rebooted.panelItems[1].classList.contains('is-muted')).toBe(false);
  });

  it('live-applies external Settings multiPanelSlots reorder via moveBefore and never reverts external order on unrelated saves (P2-5)', async () => {
    const origMoveBefore = Element.prototype.moveBefore;
    const moveBeforeSpy = vi.fn(function mockMoveBefore(node, refNode) {
      this.insertBefore(node, refNode);
    });
    Element.prototype.moveBefore = moveBeforeSpy;

    try {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini'], {
        extraSync: {
          multiPanelSlots: [
            { providerId: 'chatgpt' },
            { providerId: 'claude' },
            { providerId: 'gemini', accountIndex: 0 },
          ],
        },
      });

      const grid = document.getElementById('panel-grid');
      const getDomOrder = () =>
        Array.from(grid.querySelectorAll(':scope > .panel-item')).map(
          (el) => el.querySelector('.panel-header-left img')?.dataset.providerId
        );

      // Part A: External Settings reorder arrives while Multi-Panel is open -> live moveBefore reorder
      const externalSlotsA = [
        { providerId: 'gemini', accountIndex: 0 },
        { providerId: 'chatgpt' },
        { providerId: 'claude' },
      ];
      syncStore.providerOrder = ['gemini', 'chatgpt', 'claude'];
      syncStore.multiPanelSlots = structuredClone(externalSlotsA);
      storageChangeListeners.forEach((fn) =>
        fn({ multiPanelSlots: { newValue: structuredClone(externalSlotsA) } }, 'sync')
      );

      expect(moveBeforeSpy).toHaveBeenCalled();
      expect(getDomOrder()).toEqual(['gemini', 'chatgpt', 'claude']);
      expect(handleByProvider.chatgpt.iframe.isConnected).toBe(true);
      expect(handleByProvider.claude.iframe.isConnected).toBe(true);
      expect(handleByProvider.gemini.iframe.isConnected).toBe(true);

      // Part B: Maximize a panel so live moveBefore cannot run, then Settings reorders again
      handleByProvider.chatgpt.panelEl.querySelector('.maximize-panel-btn').click();
      const externalOrderB = ['claude', 'gemini', 'chatgpt'];
      const externalSlotsB = [
        { providerId: 'claude' },
        { providerId: 'gemini', accountIndex: 0 },
        { providerId: 'chatgpt' },
      ];
      syncStore.providerOrder = [...externalOrderB];
      syncStore.multiPanelSlots = structuredClone(externalSlotsB);
      storageChangeListeners.forEach((fn) =>
        fn(
          {
            providerOrder: { newValue: [...externalOrderB] },
            multiPanelSlots: { newValue: structuredClone(externalSlotsB) },
          },
          'sync'
        )
      );

      // Trigger an unrelated Gemini account switch -> must NOT revert Settings order!
      const geminiSelect = handleByProvider.gemini.panelEl.querySelector('.panel-gemini-account-select');
      geminiSelect.value = '3';
      geminiSelect.dispatchEvent(new Event('change', { bubbles: true }));

      await vi.waitFor(() => {
        expect(syncStore.multiPanelSlots).toEqual([
          { providerId: 'claude' },
          { providerId: 'gemini', accountIndex: 3 },
          { providerId: 'chatgpt' },
        ]);
      });
      expect(syncStore.providerOrder).toEqual(externalOrderB);
    } finally {
      if (origMoveBefore !== undefined) {
        Element.prototype.moveBefore = origMoveBefore;
      } else {
        delete Element.prototype.moveBefore;
      }
    }
  });

  it('keeps external Settings order across multiple consecutive unrelated saves even when chrome.storage.sync.set emits Chrome-like onChanged echoes', async () => {
    const origMoveBefore = Element.prototype.moveBefore;
    Element.prototype.moveBefore = vi.fn(function mockMoveBefore(node, refNode) {
      this.insertBefore(node, refNode);
    });

    // Simulate real Chrome behavior: every chrome.storage.sync.set emits storage.onChanged for changed keys.
    chrome.storage.sync.set.mockImplementation((items) => {
      const changes = {};
      for (const [key, nextVal] of Object.entries(items)) {
        const oldValue = key in syncStore ? structuredClone(syncStore[key]) : undefined;
        const newValue = structuredClone(nextVal);
        if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
          changes[key] = { oldValue, newValue };
        }
        syncStore[key] = newValue;
      }
      if (Object.keys(changes).length > 0) {
        storageChangeListeners.forEach((fn) => fn(structuredClone(changes), 'sync'));
      }
      return Promise.resolve();
    });

    try {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini'], {
        extraSync: {
          multiPanelSlots: [
            { providerId: 'chatgpt' },
            { providerId: 'claude' },
            { providerId: 'gemini', accountIndex: 0 },
          ],
        },
      });

      // Maximize ChatGPT so external Settings reorder cannot live-apply via moveBefore
      handleByProvider.chatgpt.panelEl.querySelector('.maximize-panel-btn').click();

      const externalOrder = ['claude', 'gemini', 'chatgpt'];
      const externalSlots = [
        { providerId: 'claude' },
        { providerId: 'gemini', accountIndex: 0 },
        { providerId: 'chatgpt' },
      ];
      await chrome.storage.sync.set({
        providerOrder: [...externalOrder],
        multiPanelSlots: structuredClone(externalSlots),
      });

      const geminiSelect = handleByProvider.gemini.panelEl.querySelector('.panel-gemini-account-select');

      // Save #1: Gemini -> /u/3 (emits storage.onChanged echo for multiPanelSlots matching lastWrittenSlotsSignature)
      geminiSelect.value = '3';
      geminiSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        expect(syncStore.multiPanelSlots).toEqual([
          { providerId: 'claude' },
          { providerId: 'gemini', accountIndex: 3 },
          { providerId: 'chatgpt' },
        ]);
      });
      expect(syncStore.providerOrder).toEqual(externalOrder);

      // Save #2: Gemini -> /u/4 (must STILL keep Settings order, never reverting to stale in-memory panels[])
      geminiSelect.value = '4';
      geminiSelect.dispatchEvent(new Event('change', { bubbles: true }));
      await vi.waitFor(() => {
        expect(syncStore.multiPanelSlots).toEqual([
          { providerId: 'claude' },
          { providerId: 'gemini', accountIndex: 4 },
          { providerId: 'chatgpt' },
        ]);
      });
      expect(syncStore.providerOrder).toEqual(externalOrder);
    } finally {
      if (origMoveBefore !== undefined) {
        Element.prototype.moveBefore = origMoveBefore;
      } else {
        delete Element.prototype.moveBefore;
      }
    }
  });

  it('focuses the drag handle on pointerdown so keyboard ArrowLeft/ArrowRight works immediately after clicking the handle', async () => {
    const origMoveBefore = Element.prototype.moveBefore;
    Element.prototype.moveBefore = vi.fn(function mockMoveBefore(node, refNode) {
      this.insertBefore(node, refNode);
    });

    try {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'gemini']);
      const geminiHandle = handleByProvider.gemini.panelEl.querySelector('.panel-drag-handle');
      expect(document.activeElement).not.toBe(geminiHandle);

      geminiHandle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 1 }));
      geminiHandle.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
      expect(document.activeElement).toBe(geminiHandle);

      geminiHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));

      const domIds = Array.from(document.querySelectorAll('#panel-grid > .panel-item'))
        .map((el) => el.querySelector('.panel-header-left img')?.dataset.providerId);
      expect(domIds).toEqual(['gemini', 'chatgpt']);
    } finally {
      if (origMoveBefore !== undefined) {
        Element.prototype.moveBefore = origMoveBefore;
      } else {
        delete Element.prototype.moveBefore;
      }
    }
  });

  describe('PR #163 toolbar provider chip drag-to-reorder', () => {
    let origMoveBefore;
    let moveBeforeSpy;

    beforeEach(() => {
      origMoveBefore = Element.prototype.moveBefore;
      moveBeforeSpy = vi.fn(function mockMoveBefore(node, refNode) {
        this.insertBefore(node, refNode);
      });
      Element.prototype.moveBefore = moveBeforeSpy;
    });

    afterEach(() => {
      if (origMoveBefore !== undefined) {
        Element.prototype.moveBefore = origMoveBefore;
      } else {
        delete Element.prototype.moveBefore;
      }
    });

    function mockChipRects() {
      const chips = Array.from(document.querySelectorAll('#panel-selectors .panel-selector'));
      chips.forEach((chip, idx) => {
        const left = 10 + idx * 106;
        chip.getBoundingClientRect = () => ({
          left,
          top: 8,
          right: left + 100,
          bottom: 36,
          width: 100,
          height: 28,
          x: left,
          y: 8,
          toJSON() {
            return {};
          },
        });
      });
      return chips;
    }

    function getGridProviderOrder() {
      return Array.from(document.querySelectorAll('#panel-grid > .panel-item')).map(
        (el) => el.querySelector('.panel-header-left img')?.dataset.providerId
      );
    }

    function getChipProviderOrder() {
      return Array.from(document.querySelectorAll('#panel-selectors .panel-selector')).map(
        (el) => el.querySelector('.provider-icon')?.dataset.providerId
      );
    }

    function dispatchPointer(
      target,
      type,
      {
        pointerId = 1,
        button = 0,
        buttons = type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
        ctrlKey = false,
        clientX = 0,
        clientY = 0,
      } = {}
    ) {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId,
          button,
          buttons,
          ctrlKey,
          clientX,
          clientY,
        })
      );
    }

    it('disables native img dragging on chip icons, prevents dragstart, reorders via moveBefore, and persists multiPanelSlots + multiPanelMutedSlots', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini']);

      // Mute ChatGPT (slot 0) before dragging it by its icon to the last slot (index 2)
      handleByProvider.chatgpt.panelEl.querySelector('.mute-panel-btn').click();
      expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
        { index: 0, providerId: 'chatgpt' },
      ]);

      const selectorsContainer = document.getElementById('panel-selectors');
      expect(selectorsContainer.classList.contains('is-reorderable')).toBe(true);

      const chips = mockChipRects();
      const chatgptIcon = chips[0].querySelector('.provider-icon');
      expect(chatgptIcon.draggable).toBe(false);
      expect(chatgptIcon.getAttribute('draggable')).toBe('false');

      // Native dragstart on the icon must be prevented so browsers never fire pointercancel
      const dragStartEvent = new Event('dragstart', { bubbles: true, cancelable: true });
      chatgptIcon.dispatchEvent(dragStartEvent);
      expect(dragStartEvent.defaultPrevented).toBe(true);

      // Drag chip 0 by its icon >= 6px to chip 2 (last slot)
      dispatchPointer(chatgptIcon, 'pointerdown', { pointerId: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 272, clientY: 22 });

      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      expect(chips[0].classList.contains('is-dragging')).toBe(true);
      expect(chips[2].classList.contains('is-selector-drop-after')).toBe(true);

      dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 272, clientY: 22 });

      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(moveBeforeSpy).toHaveBeenCalledTimes(1);
      expect(getGridProviderOrder()).toEqual(['claude', 'gemini', 'chatgpt']);
      expect(getChipProviderOrder()).toEqual(['claude', 'gemini', 'chatgpt']);

      // Iframes stay connected (zero reload) and muted slot index follows moved panel
      expect(handleByProvider.chatgpt.iframe.isConnected).toBe(true);
      expect(handleByProvider.claude.iframe.isConnected).toBe(true);
      expect(handleByProvider.gemini.iframe.isConnected).toBe(true);
      await vi.waitFor(() => {
        expect(syncStore.multiPanelSlots).toEqual([
          { providerId: 'claude' },
          { providerId: 'gemini' },
          { providerId: 'chatgpt' },
        ]);
      });
      expect(sessionStore[MULTI_PANEL_MUTED_SLOTS_KEY]).toEqual([
        { index: 2, providerId: 'chatgpt' },
      ]);
    });

    it('reorders cleanly when dragging by chip label/name to first slot (index 0) and last slot (index N-1)', async () => {
      await bootMultiPanel(['chatgpt', 'claude', 'gemini']);

      // Drag last chip (gemini, index 2) by its name span to first slot (index 0)
      let chips = mockChipRects();
      const geminiName = chips[2].querySelector('.panel-selector-name');
      dispatchPointer(geminiName, 'pointerdown', { pointerId: 2, clientX: 272, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 2, clientX: 60, clientY: 22 });
      expect(chips[0].classList.contains('is-selector-drop-before')).toBe(true);
      expect(chips[0].classList.contains('is-selector-drop-after')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 2, clientX: 60, clientY: 22 });

      expect(getGridProviderOrder()).toEqual(['gemini', 'chatgpt', 'claude']);
      expect(getChipProviderOrder()).toEqual(['gemini', 'chatgpt', 'claude']);

      // Now drag first chip (gemini, index 0) by its name span to last slot (index 2)
      chips = mockChipRects();
      const movedGeminiName = chips[0].querySelector('.panel-selector-name');
      dispatchPointer(movedGeminiName, 'pointerdown', { pointerId: 3, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 3, clientX: 272, clientY: 22 });
      expect(chips[2].classList.contains('is-selector-drop-after')).toBe(true);
      expect(chips[2].classList.contains('is-selector-drop-before')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 3, clientX: 272, clientY: 22 });

      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude', 'gemini']);
      expect(getChipProviderOrder()).toEqual(['chatgpt', 'claude', 'gemini']);
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
    });

    it('preserves normal click (< 6px movement) to toggle mute cleanly', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const chips = mockChipRects();
      const toggleBtn = chips[0].querySelector('.panel-selector-toggle');

      // Micro-jitter (< 6px) must NOT enter drag mode or suppress the click
      dispatchPointer(toggleBtn, 'pointerdown', { pointerId: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 63, clientY: 24 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 63, clientY: 24 });
      toggleBtn.click();

      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(true);
      expect(moveBeforeSpy).not.toHaveBeenCalled();
    });

    it('aborted drag (>= 6px out and back onto same chip) neither reorders nor toggles mute even when setPointerCapture fails', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const chips = mockChipRects();
      const chip0 = chips[0];
      const toggleBtn = chip0.querySelector('.panel-selector-toggle');

      // Force setPointerCapture to fail so browser click would normally land on toggleBtn
      chip0.setPointerCapture = vi.fn(() => {
        throw new Error('capture unavailable');
      });

      dispatchPointer(toggleBtn, 'pointerdown', { pointerId: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      // Drag back onto original chip 0 and release
      dispatchPointer(window, 'pointermove', { pointerId: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointerup', { pointerId: 1, clientX: 60, clientY: 22 });

      // Simulate synthetic click emitted immediately after pointerup on toggleBtn
      toggleBtn.click();

      expect(moveBeforeSpy).not.toHaveBeenCalled();
      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude']);
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(false);
      expect(document.body.classList.contains('panel-reordering')).toBe(false);

      // Wait for fallback cleanup timer -> a subsequent real click MUST toggle mute normally
      await new Promise((resolveTimer) => setTimeout(resolveTimer, 5));
      toggleBtn.click();
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(true);
    });

    it('cleans up body.panel-reordering and performs zero reorder on Escape, lostpointercapture, window.blur, cancelActivePanelDrag (maximize/remove), mismatched pointerId, and guards external sync order', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini']);

      const startDragChip0ToChip2 = (pointerId) => {
        const chips = mockChipRects();
        const toggleBtn = chips[0].querySelector('.panel-selector-toggle');
        dispatchPointer(toggleBtn, 'pointerdown', { pointerId, clientX: 60, clientY: 22 });
        dispatchPointer(window, 'pointermove', { pointerId, clientX: 272, clientY: 22 });
        expect(document.body.classList.contains('panel-reordering')).toBe(true);
        expect(chips[0].classList.contains('is-dragging')).toBe(true);
        expect(chips[2].classList.contains('is-selector-drop-after')).toBe(true);
        return chips;
      };

      // 1) Mismatched pointerId on pointerup/pointercancel must NOT commit or cancel active drag
      let chips = startDragChip0ToChip2(10);
      dispatchPointer(window, 'pointerup', { pointerId: 99, clientX: 272, clientY: 22 });
      dispatchPointer(window, 'pointercancel', { pointerId: 99, clientX: 272, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // External sync order change mid-drag must be deferred (must not rip DOM out under drag)
      const externalSlots = [
        { providerId: 'gemini' },
        { providerId: 'chatgpt' },
        { providerId: 'claude' },
      ];
      storageChangeListeners.forEach((fn) =>
        fn({ multiPanelSlots: { newValue: structuredClone(externalSlots) } }, 'sync')
      );
      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude', 'gemini']);
      expect(chips[0].isConnected).toBe(true);

      // 2) Escape cancels without reordering and prevents default/propagation
      const escEvent = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(escEvent);
      expect(escEvent.defaultPrevented).toBe(true);
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      expect(chips[2].classList.contains('is-selector-drop-after')).toBe(false);
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 3) lostpointercapture cancels cleanly
      chips = startDragChip0ToChip2(11);
      chips[0].dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 11, bubbles: true }));
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 4) window.blur cancels cleanly
      chips = startDragChip0ToChip2(12);
      window.dispatchEvent(new Event('blur'));
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 5) cancelActivePanelDrag via maximizePanel mid-drag cancels cleanly
      chips = startDragChip0ToChip2(13);
      handleByProvider.claude.panelEl.querySelector('.maximize-panel-btn').click();
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 13, clientX: 272, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();
      // Restore maximize before testing removePanel
      handleByProvider.claude.panelEl.querySelector('.maximize-panel-btn').click();

      // 6) cancelActivePanelDrag via removePanel mid-drag cancels cleanly
      chips = startDragChip0ToChip2(14);
      document
        .querySelector(`.panel-selector[data-panel-id="${handleByProvider.gemini.panelId}"] .remove-panel`)
        .click();
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 14, clientX: 272, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();
      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude']);

      // 7) Detaching the dragged chip before pointerup aborts commit cleanly via isConnected guard
      const remainingChips = mockChipRects();
      const chip0Toggle = remainingChips[0].querySelector('.panel-selector-toggle');
      dispatchPointer(chip0Toggle, 'pointerdown', { pointerId: 15, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 15, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      remainingChips[0].remove();
      dispatchPointer(window, 'pointerup', { pointerId: 15, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(moveBeforeSpy).not.toHaveBeenCalled();
      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude']);
    });

    it('guards non-reorderable states: clicking .remove-panel, single panel, maximized state, and missing moveBefore', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const selectorsContainer = document.getElementById('panel-selectors');
      expect(selectorsContainer.classList.contains('is-reorderable')).toBe(true);

      // 1) Pointerdown on .remove-panel must NOT start drag
      let chips = mockChipRects();
      const removeBtn = chips[0].querySelector('.remove-panel');
      dispatchPointer(removeBtn, 'pointerdown', { pointerId: 20, clientX: 98, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 20, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 20, clientX: 166, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 2) Maximized state clears .is-reorderable and blocks drag
      handleByProvider.chatgpt.panelEl.querySelector('.maximize-panel-btn').click();
      expect(selectorsContainer.classList.contains('is-reorderable')).toBe(false);
      chips = mockChipRects();
      dispatchPointer(chips[0].querySelector('.panel-selector-toggle'), 'pointerdown', {
        pointerId: 21,
        clientX: 60,
        clientY: 22,
      });
      dispatchPointer(window, 'pointermove', { pointerId: 21, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 21, clientX: 166, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // Restore maximize -> .is-reorderable returns
      handleByProvider.chatgpt.panelEl.querySelector('.maximize-panel-btn').click();
      expect(selectorsContainer.classList.contains('is-reorderable')).toBe(true);

      // 3) Single panel clears .is-reorderable and blocks drag
      await bootMultiPanel(['chatgpt']);
      const singleSelectors = document.getElementById('panel-selectors');
      expect(singleSelectors.classList.contains('is-reorderable')).toBe(false);
      chips = mockChipRects();
      dispatchPointer(chips[0].querySelector('.panel-selector-toggle'), 'pointerdown', {
        pointerId: 22,
        clientX: 60,
        clientY: 22,
      });
      dispatchPointer(window, 'pointermove', { pointerId: 22, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 22, clientX: 166, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 4) Missing Element.prototype.moveBefore clears .is-reorderable and blocks drag
      delete Element.prototype.moveBefore;
      await bootMultiPanel(['chatgpt', 'claude']);
      const noMoveBeforeSelectors = document.getElementById('panel-selectors');
      expect(noMoveBeforeSelectors.classList.contains('is-reorderable')).toBe(false);
      chips = mockChipRects();
      dispatchPointer(chips[0].querySelector('.panel-selector-toggle'), 'pointerdown', {
        pointerId: 23,
        clientX: 60,
        clientY: 22,
      });
      dispatchPointer(window, 'pointermove', { pointerId: 23, clientX: 166, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 23, clientX: 166, clientY: 22 });
    });

    it('prevents phantom drags on Ctrl+click and on missed pointerup when pointermove reports buttons=0 (Opus R1 P1)', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude', 'gemini']);
      const chips = mockChipRects();
      const chip0Toggle = chips[0].querySelector('.panel-selector-toggle');
      const chip2Toggle = chips[2].querySelector('.panel-selector-toggle');

      // 1) macOS Ctrl+click (button 0 + ctrlKey: true) must never initiate drag state
      dispatchPointer(chip0Toggle, 'pointerdown', {
        pointerId: 30,
        ctrlKey: true,
        clientX: 60,
        clientY: 22,
      });
      dispatchPointer(window, 'pointermove', {
        pointerId: 30,
        buttons: 1,
        clientX: 272,
        clientY: 22,
      });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);
      dispatchPointer(window, 'pointerup', { pointerId: 30, clientX: 272, clientY: 22 });
      expect(moveBeforeSpy).not.toHaveBeenCalled();

      // 2) pointerdown -> missed pointerup -> subsequent pointermove with buttons: 0 (> 6px away)
      //    must cancel immediately without entering panel-reordering or committing on next click
      dispatchPointer(chip0Toggle, 'pointerdown', {
        pointerId: 31,
        buttons: 1,
        clientX: 60,
        clientY: 22,
      });
      dispatchPointer(window, 'pointermove', {
        pointerId: 31,
        buttons: 0,
        clientX: 272,
        clientY: 22,
      });
      expect(document.body.classList.contains('panel-reordering')).toBe(false);
      expect(chips[0].classList.contains('is-dragging')).toBe(false);

      // Next plain click on chip 2 must toggle mute normally and NOT commit a phantom reorder
      dispatchPointer(chip2Toggle, 'pointerdown', { pointerId: 31, buttons: 1, clientX: 272, clientY: 22 });
      dispatchPointer(window, 'pointerup', { pointerId: 31, buttons: 0, clientX: 272, clientY: 22 });
      chip2Toggle.click();

      expect(moveBeforeSpy).not.toHaveBeenCalled();
      expect(getGridProviderOrder()).toEqual(['chatgpt', 'claude', 'gemini']);
      expect(handleByProvider.gemini.panelEl.classList.contains('is-muted')).toBe(true);
    });

    it('suppresses click-to-mute when Escape or window.blur cancels mid-drag and pointerup arrives later on the same chip, while keeping the next normal click working (Opus R1 P2)', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'claude']);
      const chips = mockChipRects();
      const chip0Toggle = chips[0].querySelector('.panel-selector-toggle');

      // 1) Drag >= 6px within chip 0 -> press Escape -> wait past setTimeout(0) -> release pointerup + click
      dispatchPointer(chip0Toggle, 'pointerdown', { pointerId: 40, buttons: 1, clientX: 50, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 40, buttons: 1, clientX: 60, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);

      const escEvent = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(escEvent);
      expect(escEvent.defaultPrevented).toBe(true);
      expect(document.body.classList.contains('panel-reordering')).toBe(false);

      // Wait past setTimeout(0) before user lifts the mouse button
      await new Promise((resolveTimer) => setTimeout(resolveTimer, 20));

      dispatchPointer(window, 'pointerup', { pointerId: 40, buttons: 0, clientX: 60, clientY: 22 });
      chip0Toggle.click();

      expect(moveBeforeSpy).not.toHaveBeenCalled();
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(false);

      // 2) Subsequent normal < 6px click on the same chip MUST toggle mute cleanly
      dispatchPointer(chip0Toggle, 'pointerdown', { pointerId: 41, buttons: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 41, buttons: 1, clientX: 62, clientY: 22 });
      dispatchPointer(window, 'pointerup', { pointerId: 41, buttons: 0, clientX: 62, clientY: 22 });
      chip0Toggle.click();
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(true);

      // 3) window.blur mid-drag followed by delayed pointerup + click also suppresses mute,
      //    and a fresh pointerdown after releasing outside the window clears any stale suppressor
      const refreshedChip0Toggle = mockChipRects()[0].querySelector('.panel-selector-toggle');
      dispatchPointer(refreshedChip0Toggle, 'pointerdown', { pointerId: 42, buttons: 1, clientX: 50, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 42, buttons: 1, clientX: 60, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      window.dispatchEvent(new Event('blur'));
      expect(document.body.classList.contains('panel-reordering')).toBe(false);

      await new Promise((resolveTimer) => setTimeout(resolveTimer, 20));
      dispatchPointer(window, 'pointerup', { pointerId: 42, buttons: 0, clientX: 60, clientY: 22 });
      refreshedChip0Toggle.click();
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(true);

      // Simulate blur where pointerup never arrives in window -> next normal pointerdown/up/click unmutes cleanly
      dispatchPointer(refreshedChip0Toggle, 'pointerdown', { pointerId: 43, buttons: 1, clientX: 50, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 43, buttons: 1, clientX: 60, clientY: 22 });
      expect(document.body.classList.contains('panel-reordering')).toBe(true);
      window.dispatchEvent(new Event('blur'));
      expect(document.body.classList.contains('panel-reordering')).toBe(false);

      dispatchPointer(refreshedChip0Toggle, 'pointerdown', { pointerId: 44, buttons: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointerup', { pointerId: 44, buttons: 0, clientX: 60, clientY: 22 });
      refreshedChip0Toggle.click();
      expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(false);
    });

    it('renders an inert, aria-hidden, non-interactive floating ghost pill on drag >= 6px, preserves focus on source chip, recomputes shifted drop rects, and leaves 0 ghosts across all exit paths', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'gemini', 'deepseek']);

      const getGhosts = () => Array.from(document.querySelectorAll('.panel-selector-drag-ghost'));

      // Mute chip 0 briefly to also verify muted ghost visuals carry over cleanly
      handleByProvider.chatgpt.panelEl.querySelector('.mute-panel-btn').click();
      let chips = mockChipRects();
      const chip0Toggle = chips[0].querySelector('.panel-selector-toggle');

      // Focus the source chip toggle before dragging
      chip0Toggle.focus();
      expect(document.activeElement).toBe(chip0Toggle);

      // 1) Below 6px threshold: zero ghost created
      dispatchPointer(chip0Toggle, 'pointerdown', { pointerId: 50, buttons: 1, clientX: 60, clientY: 22 });
      dispatchPointer(window, 'pointermove', { pointerId: 50, buttons: 1, clientX: 63, clientY: 24 });
      expect(getGhosts()).toHaveLength(0);

      // 2) Crossing >= 6px creates exactly 1 decorative, inert, non-interactive ghost pill
      dispatchPointer(window, 'pointermove', { pointerId: 50, buttons: 1, clientX: 170, clientY: 30 });
      const ghosts = getGhosts();
      expect(ghosts).toHaveLength(1);
      const ghost = ghosts[0];

      // Accessibility & DOM hygiene assertions
      expect(ghost.getAttribute('aria-hidden')).toBe('true');
      expect(ghost.inert).toBe(true);
      expect(ghost.hasAttribute('inert')).toBe(true);
      expect(ghost.tabIndex).toBe(-1);
      expect(ghost.hasAttribute('id')).toBe(false);
      expect(ghost.hasAttribute('data-panel-id')).toBe(false);
      expect(ghost.hasAttribute('data-drag-bound')).toBe(false);
      expect(ghost.classList.contains('is-muted')).toBe(true);
      expect(ghost.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]')).toHaveLength(0);
      expect(ghost.querySelectorAll('[id], [data-panel-id], [data-drag-bound], [data-provider-id]')).toHaveLength(0);
      expect(ghost.querySelector('.panel-selector-name')?.textContent).toBe('ChatGPT');
      expect(ghost.querySelector('.panel-selector-mute-svg')).not.toBeNull();
      expect(ghost.style.left).toBe('10px');
      expect(ghost.style.top).toBe('8px');
      expect(ghost.style.width).toBe('100px');
      expect(ghost.style.height).toBe('28px');
      expect(ghost.style.getPropertyValue('--ghost-dx')).toBe('110px');
      expect(ghost.style.getPropertyValue('--ghost-dy')).toBe('8px');

      // Keyboard focus stays cleanly preserved on the source chip (never drops to document.body)
      expect(document.activeElement).toBe(chip0Toggle);
      expect(chips[0].classList.contains('is-dragging')).toBe(true);

      // 3) Recompute drop target rects safely when #panel-selectors scrolls / layout shifts mid-drag
      chips.forEach((chip, idx) => {
        const shiftedLeft = 10 + idx * 106 - 106; // Simulates 106px horizontal scroll left
        chip.getBoundingClientRect = () => ({
          left: shiftedLeft,
          top: 8,
          right: shiftedLeft + 100,
          bottom: 36,
          width: 100,
          height: 28,
          x: shiftedLeft,
          y: 8,
          toJSON() {
            return {};
          },
        });
      });
      // ClientX 160 now lands over chip 2 (shiftedLeft=116..216) instead of chip 1
      dispatchPointer(window, 'pointermove', { pointerId: 50, buttons: 1, clientX: 160, clientY: 22 });
      expect(ghost.style.getPropertyValue('--ghost-dx')).toBe('100px');
      expect(ghost.style.getPropertyValue('--ghost-dy')).toBe('0px');
      expect(chips[2].classList.contains('is-selector-drop-after')).toBe(true);
      expect(chips[1].classList.contains('is-selector-drop-after')).toBe(false);

      // Normal drop removes ghost and commits reorder to shifted target (index 2)
      dispatchPointer(window, 'pointerup', { pointerId: 50, buttons: 0, clientX: 160, clientY: 22 });
      expect(getGhosts()).toHaveLength(0);
      expect(getGridProviderOrder()).toEqual(['gemini', 'deepseek', 'chatgpt']);

      // 4) Zero orphan ghosts across Escape, window.blur, pointercancel, lostpointercapture,
      //    cancelActivePanelDrag (maximize), external slot sync + updatePanelSelectors, and rapid repeated drags
      const startActiveDrag = (pointerId) => {
        const liveChips = mockChipRects();
        const toggle = liveChips[0].querySelector('.panel-selector-toggle');
        dispatchPointer(toggle, 'pointerdown', { pointerId, buttons: 1, clientX: 60, clientY: 22 });
        dispatchPointer(window, 'pointermove', { pointerId, buttons: 1, clientX: 180, clientY: 22 });
        expect(getGhosts()).toHaveLength(1);
        return liveChips;
      };

      // Escape
      startActiveDrag(51);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(getGhosts()).toHaveLength(0);

      // window.blur
      startActiveDrag(52);
      window.dispatchEvent(new Event('blur'));
      expect(getGhosts()).toHaveLength(0);

      // pointercancel
      startActiveDrag(53);
      dispatchPointer(window, 'pointercancel', { pointerId: 53, buttons: 0, clientX: 180, clientY: 22 });
      expect(getGhosts()).toHaveLength(0);

      // lostpointercapture
      const captureChips = startActiveDrag(54);
      captureChips[0].dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 54, bubbles: true }));
      expect(getGhosts()).toHaveLength(0);

      // cancelActivePanelDrag() via maximizePanel
      startActiveDrag(55);
      handleByProvider.gemini.panelEl.querySelector('.maximize-panel-btn').click();
      expect(getGhosts()).toHaveLength(0);
      // Restore maximize
      handleByProvider.gemini.panelEl.querySelector('.maximize-panel-btn').click();

      // Rapid repeated drags (back-to-back drags never stack multiple ghosts)
      for (let i = 0; i < 4; i += 1) {
        startActiveDrag(60 + i);
        dispatchPointer(window, 'pointerup', { pointerId: 60 + i, buttons: 0, clientX: 180, clientY: 22 });
        expect(getGhosts()).toHaveLength(0);
      }

      // External slot order sync after drag ends leaves 0 ghosts
      const externalSlots = [
        { providerId: 'deepseek' },
        { providerId: 'gemini' },
        { providerId: 'chatgpt' },
      ];
      storageChangeListeners.forEach((fn) =>
        fn({ multiPanelSlots: { newValue: structuredClone(externalSlots) } }, 'sync')
      );
      expect(getGhosts()).toHaveLength(0);
      expect(getGridProviderOrder()).toEqual(['deepseek', 'gemini', 'chatgpt']);
    });

    it('cancels active chip drag and removes ghost on visibilitychange when document.hidden becomes true', async () => {
      const { handleByProvider } = await bootMultiPanel(['chatgpt', 'gemini', 'deepseek']);
      const getGhosts = () => Array.from(document.querySelectorAll('.panel-selector-drag-ghost'));

      const origHiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
      let hiddenValue = false;
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => hiddenValue,
      });

      try {
        const chips = mockChipRects();
        const chip0Toggle = chips[0].querySelector('.panel-selector-toggle');
        dispatchPointer(chip0Toggle, 'pointerdown', { pointerId: 70, buttons: 1, clientX: 60, clientY: 22 });
        dispatchPointer(window, 'pointermove', { pointerId: 70, buttons: 1, clientX: 272, clientY: 22 });

        expect(document.body.classList.contains('panel-reordering')).toBe(true);
        expect(getGhosts()).toHaveLength(1);

        // visibilitychange while still visible (document.hidden === false) keeps drag alive
        document.dispatchEvent(new Event('visibilitychange'));
        expect(document.body.classList.contains('panel-reordering')).toBe(true);
        expect(getGhosts()).toHaveLength(1);

        // visibilitychange when hidden (document.hidden === true) cancels drag & removes ghost
        hiddenValue = true;
        document.dispatchEvent(new Event('visibilitychange'));
        expect(document.body.classList.contains('panel-reordering')).toBe(false);
        expect(chips[0].classList.contains('is-dragging')).toBe(false);
        expect(getGhosts()).toHaveLength(0);

        // Late pointerup + click after cancel neither reorders nor toggles mute
        dispatchPointer(window, 'pointerup', { pointerId: 70, buttons: 0, clientX: 272, clientY: 22 });
        chip0Toggle.click();
        expect(moveBeforeSpy).not.toHaveBeenCalled();
        expect(getGridProviderOrder()).toEqual(['chatgpt', 'gemini', 'deepseek']);
        expect(handleByProvider.chatgpt.panelEl.classList.contains('is-muted')).toBe(false);
      } finally {
        if (origHiddenDescriptor) {
          Object.defineProperty(document, 'hidden', origHiddenDescriptor);
        } else {
          delete document.hidden;
        }
      }
    });
  });
});
