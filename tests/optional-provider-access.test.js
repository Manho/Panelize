import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  OPTIONAL_PROVIDER_CONFIGS,
  filterProvidersWithGrantedAccess,
  getMissingOptionalProviderOrigins,
  hasFullOptionalProviderPermission,
  hasOptionalProviderCompanionCookiePermission,
  hasOptionalProviderPermission,
  reconcileOptionalProviderAccess,
  requestFullOptionalProviderPermission,
  requestOptionalProviderCompanionCookiePermission,
  requestOptionalProviderPermission,
  syncOptionalProviderAccess,
} from '../modules/optional-provider-access.js';
import { toCustomProviderDescriptor } from '../modules/custom-providers.js';
import { setCustomProviderDescriptors } from '../modules/provider-registry.js';

function installedOptionalFrameRules() {
  return Object.values(OPTIONAL_PROVIDER_CONFIGS)
    .map(({ frameRule }) => frameRule)
    .filter(Boolean)
    .map((rule) => structuredClone(rule));
}

describe('optional provider access', () => {
  beforeEach(() => {
    chrome.permissions = {
      contains: vi.fn(() => Promise.resolve(false)),
      request: vi.fn(() => Promise.resolve(true)),
    };
    chrome.scripting = {
      getRegisteredContentScripts: vi.fn(() => Promise.resolve([])),
      registerContentScripts: vi.fn(() => Promise.resolve()),
      unregisterContentScripts: vi.fn(() => Promise.resolve()),
    };
    chrome.declarativeNetRequest = {
      getDynamicRules: vi.fn(() => Promise.resolve([])),
      updateDynamicRules: vi.fn(() => Promise.resolve()),
    };
    chrome.storage.sync.get.mockImplementation((defaults) => Promise.resolve(defaults));
    chrome.storage.sync.set.mockResolvedValue();
  });

  it('uses separate narrow origins and script registrations for optional providers', () => {
    expect(OPTIONAL_PROVIDER_CONFIGS['qwen-cn']).toMatchObject({
      origins: ['https://www.qianwen.com/*'],
      contentScript: {
        id: 'qwen-cn-scripts',
        matches: ['https://www.qianwen.com/*'],
      },
      frameRule: { id: 1001 },
    });
    expect(OPTIONAL_PROVIDER_CONFIGS['qwen-global']).toMatchObject({
      origins: ['https://chat.qwen.ai/*', 'https://auth.qwen.ai/*'],
      contentScript: {
        id: 'qwen-global-scripts',
        matches: ['https://chat.qwen.ai/*'],
      },
      frameRule: { id: 1002 },
    });
    expect(OPTIONAL_PROVIDER_CONFIGS.chatglm).toMatchObject({
      origins: ['https://chatglm.cn/*'],
      contentScript: {
        id: 'chatglm-scripts',
        matches: ['https://chatglm.cn/*'],
      },
      frameRule: { id: 1003 },
    });
    expect(OPTIONAL_PROVIDER_CONFIGS['zai-global']).toMatchObject({
      origins: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
      contentScript: {
        id: 'zai-global-scripts',
        matches: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
      },
      frameRule: {
        id: 1004,
        condition: {
          urlFilter: '|https://',
          requestDomains: ['chat.z.ai', 'zchat.z.ai'],
          resourceTypes: ['sub_frame'],
        },
      },
    });
    expect(OPTIONAL_PROVIDER_CONFIGS.yuanbao).toMatchObject({
      origins: ['https://yuanbao.tencent.com/*'],
      contentScript: {
        id: 'yuanbao-scripts',
        matches: ['https://yuanbao.tencent.com/*'],
      },
    });
    expect(OPTIONAL_PROVIDER_CONFIGS.yuanbao.frameRule).toBeUndefined();
    expect(OPTIONAL_PROVIDER_CONFIGS.aistudio).toMatchObject({
      origins: [
        'https://aistudio.google.com/*',
        'https://alkalimakersuite-pa.clients6.google.com/*',
      ],
      contentScript: {
        id: 'aistudio-scripts',
        matches: ['https://aistudio.google.com/*'],
      },
      frameRule: { id: 1005 },
    });
  });

  it('places each provider-specific Enter behavior script explicitly in registration order', () => {
    expect(OPTIONAL_PROVIDER_CONFIGS['qwen-cn'].contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-qwen-cn.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
    expect(OPTIONAL_PROVIDER_CONFIGS['qwen-global'].contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-qwen-global.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
    expect(OPTIONAL_PROVIDER_CONFIGS.chatglm.contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-chatglm.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
    expect(OPTIONAL_PROVIDER_CONFIGS['zai-global'].contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-zai-global.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
    expect(OPTIONAL_PROVIDER_CONFIGS.yuanbao.contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-yuanbao.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
    expect(OPTIONAL_PROVIDER_CONFIGS.aistudio.contentScript.js).toEqual([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      'content-scripts/enter-behavior-aistudio.js',
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js',
    ]);
  });

  it('requests only the selected provider origin', async () => {
    await expect(requestOptionalProviderPermission('qwen-cn')).resolves.toBe(true);

    expect(chrome.permissions.request).toHaveBeenCalledWith({
      origins: ['https://www.qianwen.com/*'],
    });
  });

  it('reports a denied permission request without enabling access', async () => {
    chrome.permissions.request.mockResolvedValue(false);

    await expect(requestOptionalProviderPermission('qwen-global')).resolves.toBe(false);

    expect(chrome.permissions.request).toHaveBeenCalledWith({
      origins: ['https://chat.qwen.ai/*', 'https://auth.qwen.ai/*'],
    });
  });

  it('requires the authentication origin when upgrading existing Qwen access', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(origins.every(origin => origin === 'https://chat.qwen.ai/*'))
    );
    chrome.storage.sync.get.mockResolvedValue({ enabledProviders: ['qwen-global'] });
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([{ id: 'qwen-global-scripts' }]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([{ id: 1002 }]);

    await expect(filterProvidersWithGrantedAccess(['qwen-global'])).resolves.toEqual([]);
    await reconcileOptionalProviderAccess();

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({ ids: ['qwen-global-scripts'] });
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [1002], addRules: [],
    });

    chrome.permissions.contains.mockResolvedValue(true);
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([]);
    await reconcileOptionalProviderAccess();

    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'qwen-global-scripts', matches: ['https://chat.qwen.ai/*'] }),
    ]);
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenLastCalledWith({
      removeRuleIds: [],
      addRules: [expect.objectContaining({ id: 1002, condition: {
        urlFilter: 'https://chat.qwen.ai/*', resourceTypes: ['sub_frame'],
      } })],
    });
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  it('keeps zai-global active with chat.z.ai-only partial grant grace and upgrades cleanly once zchat.z.ai is granted', async () => {
    // Legacy upgrading user who only granted https://chat.z.ai/* before zchat.z.ai was added
    const grantedSet = new Set(['https://chat.z.ai/*']);
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(origins.every((origin) => grantedSet.has(origin)))
    );
    chrome.storage.sync.get.mockResolvedValue({ enabledProviders: ['zai-global'] });
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'zai-global-scripts', matches: ['https://chat.z.ai/*'] },
    ]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([
      {
        id: 1004,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          responseHeaders: [
            { header: 'X-Frame-Options', operation: 'remove' },
            { header: 'Content-Security-Policy', operation: 'remove' },
          ],
        },
        condition: {
          urlFilter: 'https://chat.z.ai/*',
          resourceTypes: ['sub_frame'],
        },
      },
    ]);

    // Panel stays enabled and accessible via primary-origin grace
    await expect(hasOptionalProviderPermission('zai-global')).resolves.toBe(true);
    await expect(hasFullOptionalProviderPermission('zai-global')).resolves.toBe(false);
    await expect(getMissingOptionalProviderOrigins('zai-global')).resolves.toEqual([
      'https://zchat.z.ai/*',
    ]);
    await expect(filterProvidersWithGrantedAccess(['zai-global'])).resolves.toEqual(['zai-global']);

    await reconcileOptionalProviderAccess();

    // Synced preference untouched; script stays active for chat.z.ai/*; rule 1004 covers chat.z.ai
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenLastCalledWith({
      removeRuleIds: [1004],
      addRules: [
        expect.objectContaining({
          id: 1004,
          condition: {
            urlFilter: '|https://',
            requestDomains: ['chat.z.ai'],
            resourceTypes: ['sub_frame'],
          },
        }),
      ],
    });

    // Declining the mirror permission request reports false without revoking primary access
    chrome.permissions.request.mockResolvedValueOnce(false);
    await expect(requestFullOptionalProviderPermission('zai-global')).resolves.toBe(false);
    expect(chrome.permissions.request).toHaveBeenLastCalledWith({
      origins: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
    });
    await expect(hasOptionalProviderPermission('zai-global')).resolves.toBe(true);

    // Once user grants https://zchat.z.ai/* too, both scripts and rule 1004 seamlessly upgrade
    grantedSet.add('https://zchat.z.ai/*');
    chrome.permissions.request.mockResolvedValueOnce(true);
    await expect(requestFullOptionalProviderPermission('zai-global')).resolves.toBe(true);
    await expect(hasFullOptionalProviderPermission('zai-global')).resolves.toBe(true);
    await expect(getMissingOptionalProviderOrigins('zai-global')).resolves.toEqual([]);

    chrome.scripting.unregisterContentScripts.mockClear();
    chrome.scripting.registerContentScripts.mockClear();
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([
      {
        id: 1004,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          responseHeaders: [
            { header: 'X-Frame-Options', operation: 'remove' },
            { header: 'Content-Security-Policy', operation: 'remove' },
          ],
        },
        condition: {
          urlFilter: '|https://',
          requestDomains: ['chat.z.ai'],
          resourceTypes: ['sub_frame'],
        },
      },
    ]);
    await reconcileOptionalProviderAccess();

    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['zai-global-scripts'],
    });
    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'zai-global-scripts',
        matches: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
      }),
    ]);
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenLastCalledWith({
      removeRuleIds: [1004],
      addRules: [
        expect.objectContaining({
          id: 1004,
          condition: {
            urlFilter: '|https://',
            requestDomains: ['chat.z.ai', 'zchat.z.ai'],
            resourceTypes: ['sub_frame'],
          },
        }),
      ],
    });
  });

  it('drops zai-global scripts and rule 1004 when primary chat.z.ai origin is not granted', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(origins.every((origin) => origin === 'https://zchat.z.ai/*'))
    );
    chrome.storage.sync.get.mockResolvedValue({ enabledProviders: ['zai-global'] });
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'zai-global-scripts', matches: ['https://chat.z.ai/*'] },
    ]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([{ id: 1004 }]);

    await expect(hasOptionalProviderPermission('zai-global')).resolves.toBe(false);
    await expect(filterProvidersWithGrantedAccess(['zai-global'])).resolves.toEqual([]);
    await reconcileOptionalProviderAccess();

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['zai-global-scripts'],
    });
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [1004],
      addRules: [],
    });
  });

  it('keeps non-optional providers and removes optional providers without access', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(origins.includes('https://chat.qwen.ai/*'))
    );

    await expect(filterProvidersWithGrantedAccess([
      'chatgpt',
      'qwen-cn',
      'qwen-global',
      'chatglm',
      'zai-global',
      'yuanbao',
      'aistudio',
    ])).resolves.toEqual(['chatgpt', 'qwen-global']);
  });

  it('never overwrites synced provider preferences when this device lacks permission', async () => {
    chrome.storage.sync.get.mockResolvedValue({
      enabledProviders: ['chatgpt', 'qwen-cn'],
    });
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'qwen-cn-scripts' },
    ]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([
      { id: 1001 },
    ]);

    await reconcileOptionalProviderAccess();

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['qwen-cn-scripts'],
    });
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [1001],
      addRules: [],
    });
  });

  it('registers scripts and frame rules only for enabled providers with access', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(origins.includes('https://chat.qwen.ai/*'))
    );

    await syncOptionalProviderAccess(['qwen-cn', 'qwen-global', 'chatglm']);

    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
    expect(chrome.scripting.registerContentScripts.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: 'qwen-global-scripts' }),
    ]);
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [],
      addRules: [expect.objectContaining({ id: 1002 })],
    });
  });

  it('registers providers without installing an unproven frame rule', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(
        origins.includes('https://yuanbao.tencent.com/*')
      )
    );

    await syncOptionalProviderAccess(['yuanbao']);

    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'yuanbao-scripts' }),
    ]);
    expect(chrome.declarativeNetRequest.updateDynamicRules).not.toHaveBeenCalled();
  });

  it('removes managed scripts and rules when providers are disabled', async () => {
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'qwen-cn-scripts' },
      { id: 'qwen-global-scripts' },
      { id: 'chatglm-scripts' },
      { id: 'zai-global-scripts' },
      { id: 'yuanbao-scripts' },
      { id: 'aistudio-scripts' },
      { id: 'unrelated-script' },
    ]);
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue([
      { id: 1001 },
      { id: 1002 },
      { id: 1003 },
      { id: 1004 },
      { id: 1005 },
      { id: 9999 },
    ]);

    await syncOptionalProviderAccess([]);

    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: [
        'qwen-cn-scripts',
        'qwen-global-scripts',
        'chatglm-scripts',
        'zai-global-scripts',
        'yuanbao-scripts',
        'aistudio-scripts',
      ],
    });
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [1001, 1002, 1003, 1004, 1005],
      addRules: [],
    });
  });

  it('removes only the provider whose permission was manually revoked', async () => {
    chrome.permissions.contains.mockImplementation(({ origins }) =>
      Promise.resolve(!origins.includes('https://www.qianwen.com/*'))
    );
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'qwen-cn-scripts' },
      { id: 'qwen-global-scripts' },
      { id: 'chatglm-scripts' },
      { id: 'chatglm-cookie-scripts' },
      { id: 'zai-global-scripts' },
      { id: 'yuanbao-scripts' },
      { id: 'aistudio-scripts' },
    ]);
    // getDynamicRules returns each installed rule in full.
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue(installedOptionalFrameRules());

    await syncOptionalProviderAccess([
      'qwen-cn',
      'qwen-global',
      'chatglm',
      'zai-global',
      'yuanbao',
      'aistudio',
    ]);

    expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: ['qwen-cn-scripts'],
    });
    expect(chrome.scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith({
      removeRuleIds: [1001],
      addRules: [],
    });
  });

  it('does not duplicate already registered access', async () => {
    chrome.permissions.contains.mockResolvedValue(true);
    chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: 'qwen-cn-scripts' },
      { id: 'qwen-global-scripts' },
      { id: 'chatglm-scripts' },
      { id: 'chatglm-cookie-scripts' },
      { id: 'zai-global-scripts' },
      { id: 'yuanbao-scripts' },
      { id: 'aistudio-scripts' },
    ]);
    // getDynamicRules returns each installed rule in full.
    chrome.declarativeNetRequest.getDynamicRules.mockResolvedValue(installedOptionalFrameRules());

    await syncOptionalProviderAccess([
      'qwen-cn',
      'qwen-global',
      'chatglm',
      'zai-global',
      'yuanbao',
      'aistudio',
    ]);

    expect(chrome.scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(chrome.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    expect(chrome.declarativeNetRequest.updateDynamicRules).not.toHaveBeenCalled();
  });

  it('preserves legacy HTTPS-only grants for chatglm and HTTPS custom web providers on upgrade even when companion http:// is absent or declined', async () => {
    const legacyCustomRecord = {
      id: 'custom-1122334455',
      name: 'Legacy MiMo',
      url: 'https://aistudio.xiaomimimo.com/',
      frameRuleId: 10000,
      createdAt: 1700000000000,
    };
    const grantedOrigins = new Set([
      'https://chatglm.cn/*',
      'https://aistudio.xiaomimimo.com/*',
    ]);

    let dynamicRules = [];
    chrome.runtime.id = 'panelizeupgradetestid';
    chrome.runtime.getURL = vi.fn(
      (path = '') => `chrome-extension://panelizeupgradetestid/${String(path).replace(/^\/+/, '')}`
    );
    chrome.declarativeNetRequest = {
      RuleConditionKeys: { TOP_DOMAINS: 'topDomains' },
      getDynamicRules: vi.fn(() => Promise.resolve(structuredClone(dynamicRules))),
      updateDynamicRules: vi.fn(({ removeRuleIds = [], addRules = [] } = {}) => {
        const removeSet = new Set(removeRuleIds);
        dynamicRules = [
          ...dynamicRules.filter(({ id }) => !removeSet.has(id)),
          ...structuredClone(addRules),
        ];
        return Promise.resolve();
      }),
      getEnabledRulesets: vi.fn(() => Promise.resolve(['bypass_headers'])),
      updateEnabledRulesets: vi.fn(() => Promise.resolve()),
    };
    chrome.permissions = {
      contains: vi.fn(({ origins = [] } = {}) =>
        Promise.resolve(origins.length > 0 && origins.every((origin) => grantedOrigins.has(origin)))
      ),
      request: vi.fn(() => Promise.resolve(false)),
    };
    chrome.storage.sync.get.mockResolvedValue({
      enabledProviders: ['chatgpt', 'chatglm', legacyCustomRecord.id],
    });
    chrome.storage.local.get.mockResolvedValue({
      customProviders: [legacyCustomRecord],
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve([
            {
              id: 1,
              priority: 1,
              action: { type: 'modifyHeaders', responseHeaders: [] },
              condition: { urlFilter: 'https://chatgpt.com/*', resourceTypes: ['sub_frame'] },
            },
          ]),
      })
    );

    try {
      setCustomProviderDescriptors([toCustomProviderDescriptor(legacyCustomRecord)]);

      // Core HTTPS-only grants remain valid for framing, scripts, and Multi-Panel eligibility.
      await expect(hasOptionalProviderPermission('chatglm')).resolves.toBe(true);
      await expect(hasOptionalProviderPermission(legacyCustomRecord.id)).resolves.toBe(true);
      await expect(
        filterProvidersWithGrantedAccess(['chatgpt', 'chatglm', legacyCustomRecord.id])
      ).resolves.toEqual(['chatgpt', 'chatglm', legacyCustomRecord.id]);

      // Companion http:// permission is reported separately as not yet granted.
      await expect(hasOptionalProviderCompanionCookiePermission('chatglm')).resolves.toBe(false);
      await expect(
        hasOptionalProviderCompanionCookiePermission(legacyCustomRecord.id)
      ).resolves.toBe(false);

      // Reconcile preserves both providers' framing rules and content scripts.
      await reconcileOptionalProviderAccess();
      expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'chatglm-scripts' }),
          expect.objectContaining({ id: 'chatglm-cookie-scripts' }),
          expect.objectContaining({ id: `${legacyCustomRecord.id}-scripts` }),
          expect.objectContaining({ id: `${legacyCustomRecord.id}-cookie-scripts` }),
        ])
      );
      expect(chrome.declarativeNetRequest.updateDynamicRules).toHaveBeenCalledWith(
        expect.objectContaining({
          addRules: expect.arrayContaining([
            expect.objectContaining({ id: 1003 }),
            expect.objectContaining({ id: 10000 }),
          ]),
        })
      );

      // Requesting permission asks for core + companion origins, and declining companion
      // origins does not fail access when the legacy https:// grant is already held.
      await expect(requestOptionalProviderPermission('chatglm')).resolves.toBe(true);
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        origins: ['https://chatglm.cn/*', 'http://chatglm.cn/*'],
      });
      await expect(requestOptionalProviderPermission(legacyCustomRecord.id)).resolves.toBe(true);
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        origins: [
          'https://aistudio.xiaomimimo.com/*',
          'https://*.xiaomimimo.com/*',
          'http://*.xiaomimimo.com/*',
        ],
      });

      // Companion-only opt-in requests only the companion cookie-sync origins and preserves
      // false when declined, or true once granted.
      await expect(requestOptionalProviderCompanionCookiePermission('chatglm')).resolves.toBe(false);
      expect(chrome.permissions.request).toHaveBeenLastCalledWith({
        origins: ['http://chatglm.cn/*'],
      });
      await expect(
        requestOptionalProviderCompanionCookiePermission(legacyCustomRecord.id)
      ).resolves.toBe(false);
      expect(chrome.permissions.request).toHaveBeenLastCalledWith({
        origins: ['https://*.xiaomimimo.com/*', 'http://*.xiaomimimo.com/*'],
      });

      // Having only legacy http://aistudio.xiaomimimo.com/* is NOT enough for subdomain
      // parent-domain companion access.
      grantedOrigins.add('http://aistudio.xiaomimimo.com/*');
      await expect(
        hasOptionalProviderCompanionCookiePermission(legacyCustomRecord.id)
      ).resolves.toBe(false);

      // Once companion origins are granted, companion checks flip to true.
      grantedOrigins.add('http://chatglm.cn/*');
      grantedOrigins.add('https://*.xiaomimimo.com/*');
      grantedOrigins.add('http://*.xiaomimimo.com/*');
      await expect(hasOptionalProviderCompanionCookiePermission('chatglm')).resolves.toBe(true);
      await expect(
        hasOptionalProviderCompanionCookiePermission(legacyCustomRecord.id)
      ).resolves.toBe(true);
      await expect(requestOptionalProviderCompanionCookiePermission('chatglm')).resolves.toBe(true);
    } finally {
      setCustomProviderDescriptors([]);
      globalThis.fetch = originalFetch;
    }
  });
});
