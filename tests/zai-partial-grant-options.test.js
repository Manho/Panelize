import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOptionsPageLoader } from './helpers/options-page-loader.js';

const ROOT = process.cwd();
const LOCALES_DIR = resolve(ROOT, '_locales');
const ALL_LOCALES = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'ru', 'zh_CN', 'zh_TW'];
const EN_MESSAGES = JSON.parse(readFileSync(resolve(LOCALES_DIR, 'en/messages.json'), 'utf8'));

function extractBodyInnerHtml(filePath) {
  const html = readFileSync(filePath, 'utf8');
  const match = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (!match) {
    throw new Error(`Could not extract <body> from ${filePath}`);
  }
  return match[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

const OPTIONS_BODY_HTML = extractBodyInnerHtml(resolve(ROOT, 'options/options.html'));

function flushMicrotasks() {
  return new Promise((r) => setTimeout(r, 20));
}

describe('Z.ai partial-grant inline mirror access control in Options (issue #147)', () => {
  const { loadOptionsPage, cleanupOptionsPages } = createOptionsPageLoader();

  afterEach(async () => {
    await cleanupOptionsPages();
    vi.restoreAllMocks();
  });

  it('defines btnProviderGrantMirrorAccess and titleProviderGrantMirrorAccess in all 10 locales', () => {
    for (const locale of ALL_LOCALES) {
      const messages = JSON.parse(
        readFileSync(resolve(LOCALES_DIR, `${locale}/messages.json`), 'utf8')
      );
      expect(messages.btnProviderGrantMirrorAccess?.message, locale).toContain('$HOST$');
      expect(messages.btnProviderGrantMirrorAccess?.placeholders?.host?.content, locale).toBe('$1');
      expect(messages.titleProviderGrantMirrorAccess?.message, locale).toContain('$HOST$');
      expect(messages.titleProviderGrantMirrorAccess?.placeholders?.host?.content, locale).toBe('$1');
    }
  });

  it('shows 1-click Allow zchat.z.ai button when only chat.z.ai is granted, handles denial safely, and upgrades on grant', async () => {
    const grantedSet = new Set(['https://chat.z.ai/*']);
    const syncStore = {
      enabledProviders: ['chatgpt', 'zai-global'],
      providerOrder: ['chatgpt', 'zai-global'],
      language: 'en',
    };
    const localStore = {};

    const makeStorageArea = (store) => ({
      get: vi.fn((keys) => {
        if (keys === null || keys === undefined) return Promise.resolve({ ...store });
        if (typeof keys === 'string') return Promise.resolve(keys in store ? { [keys]: store[keys] } : {});
        if (Array.isArray(keys)) {
          const out = {};
          for (const k of keys) if (k in store) out[k] = store[k];
          return Promise.resolve(out);
        }
        const out = {};
        for (const [k, fallback] of Object.entries(keys)) {
          out[k] = k in store ? store[k] : fallback;
        }
        return Promise.resolve(out);
      }),
      set: vi.fn((items) => {
        Object.assign(store, items);
        return Promise.resolve();
      }),
      remove: vi.fn(() => Promise.resolve()),
    });

    chrome.storage = {
      sync: makeStorageArea(syncStore),
      local: makeStorageArea(localStore),
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    };
    chrome.permissions = {
      contains: vi.fn(({ origins = [] }) =>
        Promise.resolve(origins.every((origin) => grantedSet.has(origin)))
      ),
      request: vi.fn(),
      remove: vi.fn(() => Promise.resolve(true)),
      onAdded: { addListener: vi.fn(), removeListener: vi.fn() },
      onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
    };
    chrome.runtime = {
      id: 'panelize-options-test-id',
      getURL: vi.fn((p = '') => `chrome-extension://panelize-options-test-id/${String(p).replace(/^\/+/, '')}`),
      sendMessage: vi.fn(() => Promise.resolve({ success: true })),
      getManifest: vi.fn(() => ({ version: '2.4.3' })),
    };
    chrome.declarativeNetRequest = {
      RuleConditionKeys: { TOP_DOMAINS: 'topDomains' },
    };
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes('_locales/en/messages.json')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(EN_MESSAGES) });
      }
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
    });

    document.body.innerHTML = OPTIONS_BODY_HTML;
    await loadOptionsPage();
    await flushMicrotasks();

    const zaiRow = document.querySelector('[data-provider-id="zai-global"].provider-item');
    expect(zaiRow).not.toBeNull();
    expect(zaiRow.dataset.enabledPreference).toBe('true');
    expect(zaiRow.dataset.hasAccess).toBe('true');
    expect(zaiRow.dataset.hasFullAccess).toBe('false');
    expect(zaiRow.querySelector('.toggle-switch').classList.contains('active')).toBe(true);

    const grantBtn = zaiRow.querySelector('.provider-grant-mirror-btn[data-action="grant-optional-origins"]');
    expect(grantBtn).not.toBeNull();
    expect(grantBtn.textContent).toBe('Allow zchat.z.ai');

    // Case 1: User declines the prompt -> Z.ai stays active with button still visible
    chrome.permissions.request.mockResolvedValueOnce(false);
    grantBtn.click();
    await flushMicrotasks();

    expect(chrome.permissions.request).toHaveBeenCalledWith({
      origins: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
    });
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalledWith({
      action: 'syncOptionalProviderAccess',
    });
    expect(
      document.querySelector('[data-provider-id="zai-global"] .provider-grant-mirror-btn')
    ).not.toBeNull();

    // Case 2: User grants the prompt -> syncs access, re-renders with full access, removes button
    chrome.permissions.request.mockImplementationOnce(async ({ origins }) => {
      for (const origin of origins) grantedSet.add(origin);
      return true;
    });
    document.querySelector('[data-provider-id="zai-global"] .provider-grant-mirror-btn').click();
    await flushMicrotasks();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      action: 'syncOptionalProviderAccess',
    });
    const updatedRow = document.querySelector('[data-provider-id="zai-global"].provider-item');
    expect(updatedRow.dataset.hasAccess).toBe('true');
    expect(updatedRow.dataset.hasFullAccess).toBe('true');
    expect(updatedRow.querySelector('.toggle-switch').classList.contains('active')).toBe(true);
    expect(updatedRow.querySelector('.provider-grant-mirror-btn')).toBeNull();
  });
});
