import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CWS_EXTENSION_ID,
  RATING_PROMPT_STORAGE_KEY,
} from '../modules/rating-prompt.js';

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
  deepseek: 'https://chat.deepseek.com',
  kimi: 'https://www.kimi.com',
  chatgpt: 'https://chatgpt.com',
};

describe('Issue #134 attachment Fill -> Submit state, partial recovery, per-panel submit ACK, and rating funnel', () => {
  let cleanupListeners = [];
  let localStore = {};

  beforeEach(() => {
    vi.clearAllMocks();
    cleanupListeners = [];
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

    chrome.runtime.id = CWS_EXTENSION_ID;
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
      get: vi.fn(() => Promise.resolve({})),
      set: vi.fn(() => Promise.resolve()),
      remove: vi.fn(() => Promise.resolve()),
    };
    chrome.storage.local.get.mockImplementation((keys) => {
      if (typeof keys === 'string') {
        return Promise.resolve(keys in localStore ? { [keys]: structuredClone(localStore[keys]) } : {});
      }
      if (typeof keys === 'object' && keys !== null && !Array.isArray(keys)) {
        const result = { ...keys };
        for (const key of Object.keys(keys)) {
          if (key in localStore) {
            result[key] = structuredClone(localStore[key]);
          }
        }
        return Promise.resolve(result);
      }
      return Promise.resolve({});
    });
    chrome.storage.local.set.mockImplementation((items) => {
      Object.assign(localStore, structuredClone(items));
      return Promise.resolve();
    });
    chrome.storage.local.remove.mockImplementation((keys) => {
      const list = Array.isArray(keys) ? keys : [keys];
      list.forEach((key) => { delete localStore[key]; });
      return Promise.resolve();
    });
    chrome.storage.sync.set.mockResolvedValue();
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
    delete chrome.runtime.id;
    document.body.innerHTML = '';
  });

  async function bootMultiPanel(providerIds) {
    for (const cleanup of cleanupListeners.splice(0)) {
      cleanup();
    }
    vi.resetModules();
    chrome.storage.session.get.mockClear();
    document.body.innerHTML = MULTI_PANEL_BODY_HTML;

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
      });
    });

    const mod = await import('../multi-panel/multi-panel.js');
    await vi.waitFor(() => {
      const calls = chrome.storage.session.get.mock.calls.map(([arg]) => arg);
      expect(calls).toContain('pendingMultiPanelAction');
    });

    const panelItems = Array.from(document.querySelectorAll('#panel-grid .panel-item'));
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
      };
    });

    return { mod, handleByProvider };
  }

  async function attachSampleImage(name = 'diagram.png') {
    const fileInput = document.getElementById('image-file-input');
    const file = new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' });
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
      expect(document.querySelectorAll('.image-preview-item').length).toBeGreaterThan(0);
    });
  }

  function wirePanelResponder(handle, { getFillOutcome, getSubmitOutcome }) {
    const ackedFillIds = new Set();
    const ackedSubmitIds = new Set();

    handle.fakeWindow.postMessage.mockImplementation((msg) => {
      if (msg?.type === 'INJECT_TEXT_WITH_IMAGES') {
        if (ackedFillIds.has(msg.requestId)) return;
        ackedFillIds.add(msg.requestId);
        const outcome = getFillOutcome(msg);
        queueMicrotask(() => {
          window.dispatchEvent(
            new MessageEvent('message', {
              data: {
                type: 'PANELIZE_ACTION_RESULT',
                context: 'multi-panel-action-result',
                requestId: msg.requestId,
                provider: handle.providerId,
                action: 'fill',
                status: outcome.ok ? 'succeeded' : 'failed',
                ...(outcome.ok ? {} : { reason: outcome.reason || 'preview-timeout' }),
                succeededImageIds: outcome.ok
                  ? (msg.fallbackImages || msg.images).map((item) => item.id)
                  : [],
              },
              source: handle.fakeWindow,
              origin: PROVIDER_ORIGINS[handle.providerId],
            })
          );
        });
      }

      if (msg?.type === 'TRIGGER_SEND' && getSubmitOutcome) {
        if (ackedSubmitIds.has(msg.requestId)) return;
        ackedSubmitIds.add(msg.requestId);
        const outcome = getSubmitOutcome(msg);
        queueMicrotask(() => {
          window.dispatchEvent(
            new MessageEvent('message', {
              data: {
                type: 'PANELIZE_ACTION_RESULT',
                context: 'multi-panel-action-result',
                requestId: msg.requestId,
                provider: handle.providerId,
                action: 'submit',
                status: outcome.ok ? 'succeeded' : 'failed',
                ...(outcome.ok ? {} : { reason: outcome.reason || 'control-not-found' }),
              },
              source: handle.fakeWindow,
              origin: PROVIDER_ORIGINS[handle.providerId],
            })
          );
        });
      }
    });
  }

  it('enters explicit pending-submit state on partial fill failure and submits ONLY succeeded panels on Send All without re-filling', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi', 'chatgpt']);
    const { deepseek, kimi, chatgpt } = handleByProvider;
    let kimiFillOk = false;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(kimi, {
      getFillOutcome: () => ({ ok: kimiFillOk, reason: 'preview-timeout' }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(chatgpt, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await attachSampleImage();
    const input = document.getElementById('unified-input');
    input.value = 'Summarize this diagram';

    // Pass 1: DeepSeek + ChatGPT fill cleanly; Kimi fails
    await mod.broadcastMessage(input.value, true);

    const sendBtn = document.getElementById('send-all-btn');
    const fillBtn = document.getElementById('fill-input-btn');
    const hintEl = document.getElementById('pending-submit-hint');

    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (2/3)');
    expect(fillBtn.dataset.retryFailed).toBe('true');
    expect(hintEl).not.toBeNull();
    expect(hintEl.hidden).toBe(false);

    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    chatgpt.fakeWindow.postMessage.mockClear();

    // Pass 2: Clicking Send All in pending-submit state must submit ONLY DeepSeek & ChatGPT
    await mod.broadcastMessage(input.value, true);

    expect(deepseek.fakeWindow.postMessage.mock.calls.map(([m]) => m.type)).toEqual(['TRIGGER_SEND']);
    expect(chatgpt.fakeWindow.postMessage.mock.calls.map(([m]) => m.type)).toEqual([
      'TRIGGER_SEND',
      'TRIGGER_SEND',
    ]);
    expect(kimi.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(document.getElementById('send-status').textContent).toBe('Sent to 2 AIs');
    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(hintEl.hidden).toBe(true);
    // Rating prompt sendCount incremented!
    await vi.waitFor(() => {
      expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);
    });

    // Pass 3: Retry Failed targets ONLY Kimi, and once Kimi succeeds it becomes Submit (1/3)
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    chatgpt.fakeWindow.postMessage.mockClear();
    kimiFillOk = true;

    await mod.broadcastMessage(input.value, false);

    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(chatgpt.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'INJECT_TEXT_WITH_IMAGES')).toBe(true);
    expect(fillBtn.dataset.retryFailed).toBe('false');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/3)');

    // Pass 4: Clicking Submit now submits ONLY Kimi (not already-submitted DeepSeek/ChatGPT)
    // and does NOT double-count rating for the same fill cycle!
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    chatgpt.fakeWindow.postMessage.mockClear();

    await mod.broadcastMessage(input.value, true);
    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(chatgpt.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'TRIGGER_SEND')).toBe(true);
    expect(document.getElementById('send-status').textContent).toBe('Sent to 1 AI');
    expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);
  });

  it('reports real per-panel submit failures instead of unconditionally claiming Sent to N AIs, and skips rating count when 0 succeed', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    const { deepseek, kimi } = handleByProvider;
    let deepseekSubmitOk = true;
    let kimiSubmitOk = false;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: deepseekSubmitOk, reason: 'control-not-found' }),
    });
    wirePanelResponder(kimi, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: kimiSubmitOk, reason: 'control-not-found' }),
    });

    await attachSampleImage();
    await mod.broadcastMessage('Check real submit receipts', true);

    const sendBtn = document.getElementById('send-all-btn');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit');

    // Submit pass 1: DeepSeek succeeds, Kimi fails -> reports 1/2 + keeps Kimi ready to submit!
    await mod.broadcastMessage('', true);
    expect(document.getElementById('send-status').textContent).toBe('Sent to 1/2; 1 failed');
    expect(document.getElementById('send-status').className).toContain('partial');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/2)');
    await vi.waitFor(() => {
      expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);
    });

    // Submit pass 2: Kimi fails again -> 0/1 succeeded -> rating count must NOT increment!
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    await mod.broadcastMessage('', true);
    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(document.getElementById('send-status').textContent).toBe('Submit failed: 1/1 panels failed');
    expect(document.getElementById('send-status').className).toContain('error');
    expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);

    // Submit pass 3: Kimi now succeeds -> exits pending-submit state, still counted ONCE for this fill cycle
    kimiSubmitOk = true;
    await mod.broadcastMessage('', true);
    expect(document.getElementById('send-status').textContent).toBe('Sent to 1 AI');
    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(1);

    // A fresh fill + submit cycle increments sendCount to 2
    await attachSampleImage('next-cycle.png');
    await mod.broadcastMessage('Second prompt cycle', true);
    await mod.broadcastMessage('', true);
    await vi.waitFor(() => {
      expect(localStore[RATING_PROMPT_STORAGE_KEY]?.sendCount).toBe(2);
    });
  });

  it('preserves cleanly filled panels when clicking Clear after a partial failure, and clears everything on second Clear', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    const { deepseek, kimi } = handleByProvider;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(kimi, {
      getFillOutcome: () => ({ ok: false, reason: 'preview-timeout' }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await attachSampleImage();
    const input = document.getElementById('unified-input');
    input.value = 'Partial fill clear safety';
    await mod.broadcastMessage(input.value, true);

    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();

    // First Clear: clears composer + failed Kimi ONLY, keeps DeepSeek ready to submit!
    document.getElementById('clear-all-btn').click();
    expect(input.value).toBe('');
    expect(document.querySelectorAll('.image-preview-item')).toHaveLength(0);
    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'CLEAR_INPUT')).toBe(true);
    expect(document.getElementById('send-all-btn').dataset.pendingSubmit).toBe('true');
    expect(document.getElementById('send-all-btn').querySelector('.btn-text').textContent).toBe('Submit (1/2)');
    expect(document.getElementById('fill-input-btn').dataset.retryFailed).toBe('false');

    // Second Clear: now clears ALL panels and exits pending-submit state
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    document.getElementById('clear-all-btn').click();
    expect(deepseek.fakeWindow.postMessage.mock.calls.map(([m]) => m.type)).toEqual(['CLEAR_INPUT']);
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'CLEAR_INPUT')).toBe(true);
    expect(document.getElementById('send-all-btn').dataset.pendingSubmit).toBe('false');
    expect(document.getElementById('send-all-btn').querySelector('.btn-text').textContent).toBe('Send All');
  });

  it('invalidates pending-submit state cleanly when editing unified input text or modifying attachments', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek']);
    const { deepseek } = handleByProvider;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await attachSampleImage();
    await mod.broadcastMessage('First prompt', true);

    const sendBtn = document.getElementById('send-all-btn');
    const hintEl = document.getElementById('pending-submit-hint');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(hintEl.hidden).toBe(false);

    // Editing composer text exits pending-submit state immediately
    const input = document.getElementById('unified-input');
    input.value = 'New unrelated message';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Send All');
    expect(hintEl.hidden).toBe(true);

    // Re-enter pending-submit state, then add another attachment -> must invalidate
    await attachSampleImage('second.png');
    await mod.broadcastMessage('Second prompt', true);
    expect(sendBtn.dataset.pendingSubmit).toBe('true');

    await attachSampleImage('third.png');
    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Send All');
    expect(hintEl.hidden).toBe(true);
  });

  it('does not increment rating sendCount on empty unified-input Send All / Enter', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    wirePanelResponder(handleByProvider.deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(handleByProvider.kimi, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await mod.broadcastMessage('', true);
    expect(document.getElementById('send-status').textContent).toBe('Sent to 2 AIs');
    expect(localStore[RATING_PROMPT_STORAGE_KEY]).toBeUndefined();
  });

  it('removes a reloaded panel from readyToSubmitPanelIds so Submit skips its freshly reloaded empty composer', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    const { deepseek, kimi } = handleByProvider;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(kimi, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await attachSampleImage();
    await mod.broadcastMessage('Reload safety check', true);

    const sendBtn = document.getElementById('send-all-btn');
    const hintEl = document.getElementById('pending-submit-hint');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit');

    // Reload DeepSeek panel -> must drop ONLY DeepSeek from readyToSubmitPanelIds
    deepseek.panelEl.querySelector('.refresh-panel-btn').click();
    await vi.waitFor(() => {
      expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/2)');
    });
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(hintEl.hidden).toBe(false);

    // Clicking Submit now sends ONLY to Kimi, never into reloaded DeepSeek
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    await mod.broadcastMessage('', true);
    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'TRIGGER_SEND')).toBe(true);
    expect(sendBtn.dataset.pendingSubmit).toBe('false');
    expect(hintEl.hidden).toBe(true);

    // Reloading the sole ready panel exits pending-submit state completely
    await attachSampleImage('single.png');
    await mod.broadcastMessage('Reload all ready panels', true);
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    deepseek.panelEl.querySelector('.refresh-panel-btn').click();
    kimi.panelEl.querySelector('.refresh-panel-btn').click();
    await vi.waitFor(() => {
      expect(sendBtn.dataset.pendingSubmit).toBe('false');
    });
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Send All');
    expect(hintEl.hidden).toBe(true);
  });

  it('does not resurrect a reloaded panel into readyToSubmitPanelIds when Retry Failed succeeds for another panel (P2-R1)', async () => {
    const { mod, handleByProvider } = await bootMultiPanel(['deepseek', 'kimi']);
    const { deepseek, kimi } = handleByProvider;
    let kimiFillOk = false;

    wirePanelResponder(deepseek, {
      getFillOutcome: () => ({ ok: true }),
      getSubmitOutcome: () => ({ ok: true }),
    });
    wirePanelResponder(kimi, {
      getFillOutcome: () => ({ ok: kimiFillOk, reason: 'preview-timeout' }),
      getSubmitOutcome: () => ({ ok: true }),
    });

    await attachSampleImage('p2-r1.png');
    const input = document.getElementById('unified-input');
    input.value = 'Check reload plus retry failed';

    // Step 1: DeepSeek succeeds (ready), Kimi fails (failed)
    await mod.broadcastMessage(input.value, true);

    const sendBtn = document.getElementById('send-all-btn');
    const fillBtn = document.getElementById('fill-input-btn');
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/2)');
    expect(fillBtn.dataset.retryFailed).toBe('true');

    // Step 2: Reload DeepSeek -> drops DeepSeek from readyToSubmitPanelIds & fillOutcomeState
    deepseek.panelEl.querySelector('.refresh-panel-btn').click();
    await vi.waitFor(() => {
      expect(sendBtn.dataset.pendingSubmit).toBe('false');
    });
    expect(fillBtn.dataset.retryFailed).toBe('true');

    // Step 3: Kimi recovers and user clicks Retry Failed -> ONLY Kimi should be ready to submit
    kimiFillOk = true;
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    await mod.broadcastMessage(input.value, false);

    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(sendBtn.dataset.pendingSubmit).toBe('true');
    expect(sendBtn.dataset.readyCount).toBe('1');
    expect(sendBtn.querySelector('.btn-text').textContent).toBe('Submit (1/2)');
    // P2-3: Reloaded panel has no outcome, so status must show clean partial fill
    // without wiping draft/attachments and with retry state cleared.
    expect(document.getElementById('send-status').textContent).toBe('Filled 1/2');
    expect(fillBtn.dataset.retryFailed).toBe('false');
    expect(input.value).toBe('Check reload plus retry failed');
    expect(document.querySelectorAll('.image-preview-item')).toHaveLength(1);

    // Step 4: Clicking Submit must send TRIGGER_SEND ONLY to Kimi, never to reloaded DeepSeek
    deepseek.fakeWindow.postMessage.mockClear();
    kimi.fakeWindow.postMessage.mockClear();
    await mod.broadcastMessage('', true);

    expect(deepseek.fakeWindow.postMessage).not.toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage).toHaveBeenCalled();
    expect(kimi.fakeWindow.postMessage.mock.calls.every(([m]) => m.type === 'TRIGGER_SEND')).toBe(true);
    expect(document.getElementById('send-status').textContent).toBe('Sent to 1 AI');
  });
});
