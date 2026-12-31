import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FIREFOX_FRAME_RULE_ID_MIN,
  FIREFOX_OAUTH_ALLOW_DOMAINS,
  FIREFOX_OAUTH_ALLOW_URL_FILTERS,
  buildFirefoxQuadLockedSessionRules,
  isFirefoxManagedSessionRuleId,
  reconcileFirefoxFrameRules
} from '../modules/firefox-frame-rules.js';
import {
  STATIC_FRAME_RULESET_ID,
  supportsScopedFrameRules,
  syncFrameHeaderRulesWithStatus
} from '../modules/frame-header-rules.js';
import { reconcileGrokWebSocketCookies } from '../modules/grok-websocket-cookies.js';
import {
  reconcileEmbeddedFrameCookies,
  requiresEmbeddedFrameCookieSync
} from '../modules/embedded-frame-cookies.js';

const MOZ_UUID = '11112222-3333-4444-5555-666677778888';
const GECKO_ADDON_ID = 'panelize@panelize.dev';

function mockFirefoxRuntime() {
  chrome.runtime.id = GECKO_ADDON_ID;
  chrome.runtime.getURL = vi.fn(
    (p = '') => `moz-extension://${MOZ_UUID}/${String(p).replace(/^\/+/, '')}`
  );
  chrome.runtime.getManifest = vi.fn(() => ({
    manifest_version: 3,
    version: '2.4.3',
    browser_specific_settings: {
      gecko: { id: GECKO_ADDON_ID }
    }
  }));
}

describe('Firefox MV3 Quad-Locked Session DNR & short-circuiting', () => {
  const originalRuntimeId = chrome.runtime.id;
  const originalGetURL = chrome.runtime.getURL;
  const originalGetManifest = chrome.runtime.getManifest;
  const originalDnr = chrome.declarativeNetRequest;
  const originalPermissions = chrome.permissions;
  const originalTabs = chrome.tabs;
  const originalGetContexts = chrome.runtime.getContexts;
  const originalCookies = chrome.cookies;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    chrome.runtime.id = originalRuntimeId;
    chrome.runtime.getURL = originalGetURL;
    chrome.runtime.getManifest = originalGetManifest;
    chrome.runtime.getContexts = originalGetContexts;
    chrome.declarativeNetRequest = originalDnr;
    chrome.permissions = originalPermissions;
    chrome.tabs = originalTabs;
    chrome.cookies = originalCookies;
    vi.restoreAllMocks();
  });

  it('builds quad-locked session rules with priority-2 OAuth allow guardrails', () => {
    const rules = buildFirefoxQuadLockedSessionRules({
      mozUuid: MOZ_UUID,
      tabIds: [12, 5, 12],
      providerDomains: ['gemini.google.com', 'chatgpt.com', 'CHATGPT.COM']
    });

    const modifyRules = rules.filter((r) => r.action.type === 'modifyHeaders');
    const allowRules = rules.filter((r) => r.action.type === 'allow');

    expect(modifyRules).toHaveLength(2);
    expect(modifyRules[0]).toEqual({
      id: FIREFOX_FRAME_RULE_ID_MIN + 1,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        responseHeaders: [
          { header: 'X-Frame-Options', operation: 'remove' },
          { header: 'Content-Security-Policy', operation: 'remove' }
        ]
      },
      condition: {
        resourceTypes: ['sub_frame'],
        requestDomains: ['chatgpt.com'],
        initiatorDomains: [MOZ_UUID, 'chatgpt.com'],
        tabIds: [5, 12]
      }
    });
    expect(modifyRules[1].condition.requestDomains).toEqual(['gemini.google.com']);
    expect(modifyRules[1].condition.initiatorDomains).toEqual([MOZ_UUID, 'gemini.google.com']);
    expect(modifyRules[1].condition.tabIds).toEqual([5, 12]);

    // Priority-2 OAuth guardrails
    expect(allowRules.length).toBe(1 + FIREFOX_OAUTH_ALLOW_URL_FILTERS.length);
    for (const rule of allowRules) {
      expect(rule.priority).toBe(2);
      expect(rule.action).toEqual({ type: 'allow' });
      expect(rule.condition.resourceTypes).toEqual(['sub_frame']);
      expect(rule.condition.tabIds).toEqual([5, 12]);
      expect(isFirefoxManagedSessionRuleId(rule.id)).toBe(true);
    }
    expect(allowRules[0].condition.requestDomains).toEqual([...FIREFOX_OAUTH_ALLOW_DOMAINS]);
    expect(allowRules.slice(1).map((r) => r.condition.urlFilter)).toEqual([
      ...FIREFOX_OAUTH_ALLOW_URL_FILTERS
    ]);
  });

  it('returns empty ruleset when tabIds, providerDomains, or mozUuid is empty', () => {
    expect(
      buildFirefoxQuadLockedSessionRules({ mozUuid: MOZ_UUID, tabIds: [], providerDomains: ['chatgpt.com'] })
    ).toEqual([]);
    expect(
      buildFirefoxQuadLockedSessionRules({ mozUuid: MOZ_UUID, tabIds: [1], providerDomains: [] })
    ).toEqual([]);
    expect(
      buildFirefoxQuadLockedSessionRules({ mozUuid: '', tabIds: [1], providerDomains: ['chatgpt.com'] })
    ).toEqual([]);
  });

  it('reconciles session rules on open and clears to [] after closing the last Panelize tab', async () => {
    mockFirefoxRuntime();

    let sessionRules = [{ id: 19950, priority: 2, action: { type: 'modifyHeaders' }, condition: {} }];
    let openTabs = [{ id: 42, url: `moz-extension://${MOZ_UUID}/multi-panel/multi-panel.html` }];

    chrome.runtime.getContexts = vi.fn(async () =>
      openTabs.map((t) => ({ frameId: 0, tabId: t.id, documentUrl: t.url }))
    );
    chrome.tabs = { query: vi.fn(async () => openTabs) };
    chrome.storage.sync.get.mockResolvedValue({
      enabledProviders: ['chatgpt', 'gemini', 'deepseek'],
      multiPanelSlots: null
    });
    chrome.storage.local.get.mockResolvedValue({ customProviders: [] });
    chrome.permissions = {
      contains: vi.fn(async ({ origins }) =>
        origins.every((o) => ['https://chatgpt.com/*', 'https://gemini.google.com/*'].includes(o))
      )
    };
    chrome.declarativeNetRequest = {
      getSessionRules: vi.fn(async () => structuredClone(sessionRules)),
      updateSessionRules: vi.fn(async ({ removeRuleIds = [], addRules = [] }) => {
        sessionRules = [
          ...sessionRules.filter((r) => !removeRuleIds.includes(r.id)),
          ...structuredClone(addRules)
        ];
      })
    };

    const opened = await reconcileFirefoxFrameRules();
    expect(opened.activeTabIds).toEqual([42]);
    expect(opened.installedRuleCount).toBeGreaterThan(0);

    const managedInstalled = sessionRules.filter((r) => isFirefoxManagedSessionRuleId(r.id));
    expect(managedInstalled.some((r) => r.condition.requestDomains?.includes('chatgpt.com'))).toBe(true);
    expect(managedInstalled.some((r) => r.condition.requestDomains?.includes('gemini.google.com'))).toBe(true);
    // Uses random moz-extension UUID, NEVER gecko addon ID panelize@panelize.dev
    for (const rule of managedInstalled.filter((r) => r.action.type === 'modifyHeaders')) {
      expect(rule.condition.initiatorDomains).toContain(MOZ_UUID);
      expect(rule.condition.initiatorDomains).not.toContain(GECKO_ADDON_ID);
      expect(rule.condition.tabIds).toEqual([42]);
    }
    // Unrelated session rule preserved
    expect(sessionRules.some((r) => r.id === 19950)).toBe(true);

    // Close tab 42 -> all managed session rules immediately cleared (even if tabs.query lags)
    const closed = await reconcileFirefoxFrameRules({ excludeTabIds: [42] });
    expect(closed.activeTabIds).toEqual([]);
    expect(closed.installedRuleCount).toBe(0);
    expect(sessionRules.filter((r) => isFirefoxManagedSessionRuleId(r.id))).toEqual([]);
    // Unrelated session rule still untouched
    expect(sessionRules).toHaveLength(1);
    expect(sessionRules[0].id).toBe(19950);
  });

  it('short-circuits installUnscopedFrameRules on Firefox and never enables bypass_headers', async () => {
    mockFirefoxRuntime();

    let staticEnabled = true;
    let dynamicRules = [{ id: 1001, priority: 1, action: { type: 'modifyHeaders' }, condition: {} }];
    const apiRule = {
      id: 10005,
      priority: 1,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Origin', operation: 'remove' }] },
      condition: { urlFilter: '|http://localhost:11434/', initiatorDomains: [MOZ_UUID], resourceTypes: ['xmlhttprequest'] }
    };

    chrome.declarativeNetRequest = {
      getDynamicRules: vi.fn(async () => structuredClone(dynamicRules)),
      updateDynamicRules: vi.fn(async ({ removeRuleIds = [], addRules = [] }) => {
        dynamicRules = [
          ...dynamicRules.filter((r) => !removeRuleIds.includes(r.id)),
          ...structuredClone(addRules)
        ];
      }),
      getEnabledRulesets: vi.fn(async () => (staticEnabled ? [STATIC_FRAME_RULESET_ID] : [])),
      updateEnabledRulesets: vi.fn(async ({ enableRulesetIds = [], disableRulesetIds = [] }) => {
        if (enableRulesetIds.includes(STATIC_FRAME_RULESET_ID)) staticEnabled = true;
        if (disableRulesetIds.includes(STATIC_FRAME_RULESET_ID)) staticEnabled = false;
      })
    };

    expect(supportsScopedFrameRules()).toBe(true);

    const status = await syncFrameHeaderRulesWithStatus({
      optionalRules: [{ id: 1001, priority: 1, action: { type: 'modifyHeaders' }, condition: {} }],
      optionalRuleIds: [1001],
      customRules: [{ id: 10001, priority: 1, action: { type: 'modifyHeaders' }, condition: {} }],
      customApiOriginRules: [apiRule],
      isManagedCustomRuleId: (id) => id >= 10000 && id <= 19999
    });

    expect(status).toEqual({ scopedInstalled: true });
    expect(staticEnabled).toBe(false);
    // Unscoped optional/custom frame rules removed; only customApiOriginRules kept
    expect(dynamicRules).toEqual([apiRule]);
  });

  it('skips Chromium-only Grok WebSocket and CHIPS embedded cookie shims on Firefox', async () => {
    mockFirefoxRuntime();

    chrome.declarativeNetRequest = {
      getSessionRules: vi.fn(),
      updateSessionRules: vi.fn()
    };
    chrome.cookies = {
      getAll: vi.fn(),
      set: vi.fn()
    };

    await reconcileGrokWebSocketCookies({ upgradeConsentCookies: true });
    expect(chrome.declarativeNetRequest.getSessionRules).not.toHaveBeenCalled();
    expect(chrome.cookies.getAll).not.toHaveBeenCalled();

    expect(requiresEmbeddedFrameCookieSync('chatglm')).toBe(false);
    const cookieResult = await reconcileEmbeddedFrameCookies();
    expect(cookieResult.ok).toBe(true);
    expect(chrome.cookies.getAll).not.toHaveBeenCalled();
  });

  it('covers zchat.z.ai regional redirect alongside chat.z.ai when zai-global is enabled and granted', async () => {
    mockFirefoxRuntime();

    let sessionRules = [];
    chrome.runtime.getContexts = vi.fn(async () => [
      { frameId: 0, tabId: 77, documentUrl: `moz-extension://${MOZ_UUID}/multi-panel/multi-panel.html` }
    ]);
    chrome.tabs = {
      query: vi.fn(async () => [
        { id: 77, url: `moz-extension://${MOZ_UUID}/multi-panel/multi-panel.html` }
      ])
    };
    chrome.storage.sync.get.mockResolvedValue({
      enabledProviders: ['zai-global'],
      multiPanelSlots: [{ providerId: 'zai-global' }]
    });
    chrome.storage.local.get.mockResolvedValue({ customProviders: [] });
    chrome.permissions = {
      contains: vi.fn(async ({ origins }) =>
        origins.every((o) => ['https://chat.z.ai/*', 'https://zchat.z.ai/*'].includes(o))
      )
    };
    chrome.declarativeNetRequest = {
      getSessionRules: vi.fn(async () => structuredClone(sessionRules)),
      updateSessionRules: vi.fn(async ({ removeRuleIds = [], addRules = [] }) => {
        sessionRules = [
          ...sessionRules.filter((r) => !removeRuleIds.includes(r.id)),
          ...structuredClone(addRules)
        ];
      })
    };

    await reconcileFirefoxFrameRules();

    const zchatRule = sessionRules.find((r) => r.condition.requestDomains?.includes('zchat.z.ai'));
    const chatZRule = sessionRules.find((r) => r.condition.requestDomains?.includes('chat.z.ai'));
    expect(chatZRule).toBeTruthy();
    expect(zchatRule).toBeTruthy();
    expect(zchatRule.condition.initiatorDomains).toEqual([MOZ_UUID, 'chat.z.ai', 'zchat.z.ai']);
    expect(zchatRule.condition.tabIds).toEqual([77]);
  });
});
