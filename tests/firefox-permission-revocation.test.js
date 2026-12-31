import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadCustomProviders } from '../modules/custom-providers.js';
import { setCustomProviderDescriptors } from '../modules/provider-registry.js';

const MOZ_UUID = '7a9e2b1c-4d5e-6f7a-8b9c-0d1e2f3a4b5c';
const GECKO_ID = 'panelize@panelize.dev';
const OPTIONS_HTML = readFileSync(resolve(process.cwd(), 'options/options.html'), 'utf8');

describe('P1-2: Firefox port-stripped permission revocation with shared localhost host', () => {
  const originalRuntimeId = chrome.runtime.id;
  const originalGetURL = chrome.runtime.getURL;
  const originalGetManifest = chrome.runtime.getManifest;
  const originalPermissions = chrome.permissions;
  const originalManagement = chrome.management;
  const originalI18n = chrome.i18n;
  const originalDnr = chrome.declarativeNetRequest;

  let localStore;
  let syncStore;
  let grantedOrigins;
  let removeMock;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    localStore = {
      customProviders: [
        {
          id: 'custom-1111111111',
          name: 'Ollama 11434',
          url: 'http://localhost:11434/',
          frameRuleId: 10001,
          createdAt: 1700000001000
        },
        {
          id: 'custom-2222222222',
          name: 'LM Studio 1234',
          url: 'http://localhost:1234/',
          frameRuleId: 10002,
          createdAt: 1700000002000
        }
      ]
    };
    syncStore = {
      enabledProviders: ['chatgpt', 'custom-1111111111', 'custom-2222222222'],
      providerOrder: ['chatgpt', 'custom-1111111111', 'custom-2222222222']
    };
    grantedOrigins = new Set(['http://localhost/*']);

    chrome.runtime.id = GECKO_ID;
    chrome.runtime.getURL = vi.fn(
      (p = '') => `moz-extension://${MOZ_UUID}/${String(p).replace(/^\/+/, '')}`
    );
    chrome.runtime.getManifest = vi.fn(() => ({
      manifest_version: 3,
      version: '2.4.3',
      browser_specific_settings: { gecko: { id: GECKO_ID } }
    }));

    removeMock = vi.fn(async ({ origins }) => {
      for (const o of origins) grantedOrigins.delete(o);
      return true;
    });
    chrome.permissions = {
      contains: vi.fn(async ({ origins }) => origins.every((o) => grantedOrigins.has(o))),
      request: vi.fn(async ({ origins }) => {
        for (const o of origins) grantedOrigins.add(o);
        return true;
      }),
      remove: removeMock,
      onAdded: { addListener: vi.fn(), removeListener: vi.fn() },
      onRemoved: { addListener: vi.fn(), removeListener: vi.fn() }
    };
    chrome.management = {
      getSelf: vi.fn(async () => ({ installType: 'normal' }))
    };
    chrome.i18n = {
      getUILanguage: vi.fn(() => 'en'),
      getMessage: vi.fn((key) => key)
    };
    chrome.declarativeNetRequest = {
      updateSessionRules: vi.fn(async () => {})
    };
    chrome.storage.local.get.mockImplementation(async (keys) => {
      if (typeof keys === 'string') return { [keys]: localStore[keys] };
      if (keys && typeof keys === 'object') {
        const out = {};
        for (const [k, def] of Object.entries(keys)) {
          out[k] = k in localStore ? structuredClone(localStore[k]) : def;
        }
        return out;
      }
      return structuredClone(localStore);
    });
    chrome.storage.local.set.mockImplementation(async (obj) => {
      Object.assign(localStore, structuredClone(obj));
    });
    chrome.storage.sync.get.mockImplementation(async (keys) => {
      if (typeof keys === 'string') return { [keys]: syncStore[keys] };
      if (keys && typeof keys === 'object') {
        const out = {};
        for (const [k, def] of Object.entries(keys)) {
          out[k] = k in syncStore ? structuredClone(syncStore[k]) : def;
        }
        return out;
      }
      return structuredClone(syncStore);
    });
    chrome.storage.sync.set.mockImplementation(async (obj) => {
      Object.assign(syncStore, structuredClone(obj));
    });

    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({})
    }));

    document.documentElement.innerHTML = OPTIONS_HTML;
  });

  afterEach(() => {
    chrome.runtime.id = originalRuntimeId;
    chrome.runtime.getURL = originalGetURL;
    chrome.runtime.getManifest = originalGetManifest;
    chrome.permissions = originalPermissions;
    chrome.management = originalManagement;
    chrome.i18n = originalI18n;
    chrome.declarativeNetRequest = originalDnr;
    setCustomProviderDescriptors([]);
    delete globalThis.fetch;
    vi.restoreAllMocks();
  });

  it('keeps http://localhost/* granted when deleting one of two localhost providers, and revokes normalized http://localhost/* when deleting the last one', async () => {
    const optionsModule = await import('../options/options.js');
    await optionsModule.initPromise;
    await loadCustomProviders();

    // Another port on localhost is treated as sharing the same Firefox host grant
    expect(optionsModule.isOriginUsedByAnyProvider('http://localhost:8080')).toBe(true);
    expect(
      optionsModule.isOriginUsedByAnyProvider('http://localhost:1234', {
        excludeProviderId: 'custom-2222222222'
      })
    ).toBe(true);

    // 1. Delete port 1234 while port 11434 is still saved -> must NOT revoke http://localhost/*
    const deletedFirst = await optionsModule.deleteCustomProviderEntry('custom-2222222222');
    expect(deletedFirst).toBe(true);
    expect(removeMock).not.toHaveBeenCalled();
    expect(grantedOrigins.has('http://localhost/*')).toBe(true);

    // 2. Delete the LAST localhost provider (port 11434) -> must revoke normalized http://localhost/*
    const deletedLast = await optionsModule.deleteCustomProviderEntry('custom-1111111111');
    expect(deletedLast).toBe(true);
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(removeMock).toHaveBeenCalledWith({ origins: ['http://localhost/*'] });
    expect(grantedOrigins.has('http://localhost/*')).toBe(false);
  });
});
