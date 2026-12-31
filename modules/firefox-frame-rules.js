/**
 * Firefox MV3 Quad-Locked Session DNR Frame Rules (Strategy 2B).
 *
 * Cleanly isolated so any future Mozilla AMO policy tweak (e.g., adjusting
 * OAuth guardrails or swapping header strategy) is a single-module change.
 *
 * Locks all 4 dimensions on every frame header rule:
 * 1. `resourceTypes: ['sub_frame']`
 * 2. Exact per-provider `requestDomains: [domain]`
 * 3. `initiatorDomains: [mozUuid, domain]` (allows Multi-Panel initial load AND
 *    same-origin subframe navigation while blocking third-party websites)
 * 4. `tabIds: activeMultiPanelTabIds` (active ONLY while a Multi-Panel tab is
 *    open, and cleared to `[]` automatically when the last Panelize tab closes)
 *
 * Priority-2 `allow` guardrails protect OAuth / sign-in endpoints so security
 * headers on authentication flows are never weakened.
 */

import {
  getExtensionInitiatorDomain,
  isFirefoxExtension,
  normalizePermissionOrigin
} from './browser-env.js';
import { loadCustomProviders } from './custom-providers.js';
import { isMultiPanelPageUrl } from './grok-websocket-cookies.js';
import { DEFAULT_PROVIDER_IDS } from './provider-defaults.js';
import { listProviderDescriptors } from './provider-registry.js';

export const FIREFOX_SESSION_FRAME_RULES_SYNC_ACTION = 'syncFirefoxFrameRules';

export const FIREFOX_FRAME_RULE_ID_MIN = 40000;
export const FIREFOX_FRAME_RULE_ID_MAX = 49999;
export const FIREFOX_OAUTH_ALLOW_RULE_ID_BASE = 45000;

export const FIREFOX_OAUTH_ALLOW_DOMAINS = Object.freeze([
  'accounts.google.com',
  'accounts.x.ai',
  'auth.openai.com',
  'auth0.openai.com',
  'login.microsoftonline.com',
  'appleid.apple.com',
  'auth.qwen.ai'
]);

export const FIREFOX_OAUTH_ALLOW_URL_FILTERS = Object.freeze([
  '/oauth/',
  '/oauth2/'
]);

export function isFirefoxManagedSessionRuleId(id) {
  return (
    Number.isInteger(id) &&
    id >= FIREFOX_FRAME_RULE_ID_MIN &&
    id <= FIREFOX_FRAME_RULE_ID_MAX
  );
}

function isValidTabId(tabId) {
  return Number.isInteger(tabId) && tabId >= 0;
}

function normalizeTabIds(tabIds) {
  return [...new Set(
    (Array.isArray(tabIds) ? tabIds : []).filter(isValidTabId)
  )].sort((a, b) => a - b);
}

function normalizeHostname(hostname) {
  if (typeof hostname !== 'string') {
    return null;
  }
  const trimmed = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!trimmed || trimmed.includes('/') || trimmed.includes('*')) {
    return null;
  }
  return trimmed;
}

/**
 * Pure builder for Firefox MV3 Quad-Locked Session DNR rules.
 *
 * @param {object} options
 * @param {string} options.mozUuid - Random moz-extension UUID hostname.
 * @param {number[]} options.tabIds - Active Multi-Panel tab IDs.
 * @param {string[]} options.providerDomains - Granted provider hostnames.
 * @returns {Array<chrome.declarativeNetRequest.Rule>}
 */
export function buildFirefoxQuadLockedSessionRules({
  mozUuid,
  tabIds = [],
  providerDomains = [],
  siblingInitiatorMap = null
} = {}) {
  const normalizedUuid = typeof mozUuid === 'string' ? mozUuid.trim().toLowerCase() : '';
  const normalizedTabIds = normalizeTabIds(tabIds);
  const normalizedDomains = [...new Set(
    (Array.isArray(providerDomains) ? providerDomains : [])
      .map(normalizeHostname)
      .filter(Boolean)
  )].sort();

  if (!normalizedUuid || normalizedTabIds.length === 0 || normalizedDomains.length === 0) {
    return [];
  }

  const rules = [];
  const maxProviderRules = FIREFOX_OAUTH_ALLOW_RULE_ID_BASE - FIREFOX_FRAME_RULE_ID_MIN - 1;

  normalizedDomains.slice(0, maxProviderRules).forEach((domain, index) => {
    const siblingDomains = siblingInitiatorMap instanceof Map
      ? (siblingInitiatorMap.get(domain) || [domain])
      : [domain];
    const initiatorDomains = [
      normalizedUuid,
      ...[...new Set([domain, ...siblingDomains].map(normalizeHostname).filter(Boolean))].sort()
    ];
    rules.push({
      id: FIREFOX_FRAME_RULE_ID_MIN + 1 + index,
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
        requestDomains: [domain],
        initiatorDomains,
        tabIds: [...normalizedTabIds]
      }
    });
  });

  // Priority-2 OAuth & sign-in guardrails: protect identity providers and /oauth/ paths
  // so login pages never have X-Frame-Options or CSP stripped.
  let allowRuleId = FIREFOX_OAUTH_ALLOW_RULE_ID_BASE + 1;

  if (FIREFOX_OAUTH_ALLOW_DOMAINS.length > 0) {
    rules.push({
      id: allowRuleId++,
      priority: 2,
      action: { type: 'allow' },
      condition: {
        resourceTypes: ['sub_frame'],
        requestDomains: [...FIREFOX_OAUTH_ALLOW_DOMAINS],
        tabIds: [...normalizedTabIds]
      }
    });
  }

  for (const urlFilter of FIREFOX_OAUTH_ALLOW_URL_FILTERS) {
    rules.push({
      id: allowRuleId++,
      priority: 2,
      action: { type: 'allow' },
      condition: {
        resourceTypes: ['sub_frame'],
        urlFilter,
        tabIds: [...normalizedTabIds]
      }
    });
  }

  return rules;
}

/**
 * Discover currently open Multi-Panel tab IDs without relying on in-memory
 * state (survives Firefox MV3 event page idle suspension).
 *
 * @param {object} [options]
 * @param {number[]} [options.excludeTabIds] - Tabs known to be closing/navigating away.
 * @param {number[]} [options.includeTabIds] - Trusted Multi-Panel tab IDs currently syncing.
 * @returns {Promise<number[]>}
 */
export async function getActiveFirefoxMultiPanelTabIds({
  excludeTabIds = [],
  includeTabIds = []
} = {}) {
  if (typeof chrome === 'undefined') {
    return [];
  }

  const excluded = new Set(normalizeTabIds(excludeTabIds));
  const discovered = new Set(
    normalizeTabIds(includeTabIds).filter((tabId) => !excluded.has(tabId))
  );

  if (typeof chrome.runtime?.getContexts === 'function') {
    try {
      const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
      for (const context of Array.isArray(contexts) ? contexts : []) {
        if (
          context?.frameId === 0 &&
          isValidTabId(context.tabId) &&
          !excluded.has(context.tabId) &&
          isMultiPanelPageUrl(context.documentUrl)
        ) {
          discovered.add(context.tabId);
        }
      }
    } catch {
      // Fall through to tabs.query fallback
    }
  }

  if (typeof chrome.tabs?.query === 'function') {
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of Array.isArray(tabs) ? tabs : []) {
        const candidateUrl = tab?.url || tab?.pendingUrl || '';
        if (
          isValidTabId(tab?.id) &&
          !excluded.has(tab.id) &&
          isMultiPanelPageUrl(candidateUrl)
        ) {
          discovered.add(tab.id);
        }
      }
    } catch {
      // Ignore tabs.query errors
    }
  }

  return normalizeTabIds([...discovered]);
}

function getDescriptorOriginDomainPairs(descriptor) {
  if (!descriptor || (descriptor.access === 'custom' && descriptor.customKind === 'api')) {
    return [];
  }

  const pairs = [];
  const seen = new Set();
  for (const frameOrigin of Array.isArray(descriptor.frameOrigins) ? descriptor.frameOrigins : []) {
    try {
      const parsed = new URL(frameOrigin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue;
      }
      const hostname = normalizeHostname(parsed.hostname);
      const permissionOrigin = normalizePermissionOrigin(`${parsed.origin}/*`, { isFirefox: true });
      const key = `${permissionOrigin}|${hostname}`;
      if (hostname && permissionOrigin && !seen.has(key)) {
        seen.add(key);
        pairs.push({ permissionOrigin, hostname });
      }
    } catch {
      // Skip non-HTTP origins
    }
  }
  return pairs;
}

/**
 * Collect provider hostnames whose host permissions are currently granted in Firefox.
 * Includes built-in, optional, and custom web providers that have granted access.
 *
 * @returns {Promise<string[]>}
 */
export async function collectGrantedFirefoxProviderDomains() {
  if (typeof chrome === 'undefined' || typeof chrome.permissions?.contains !== 'function') {
    return [];
  }

  await loadCustomProviders().catch(() => ({ ok: false }));

  let enabledSet = new Set(DEFAULT_PROVIDER_IDS);
  try {
    if (chrome.storage?.sync?.get) {
      const settings = await chrome.storage.sync.get({
        enabledProviders: DEFAULT_PROVIDER_IDS,
        multiPanelSlots: null
      });
      const enabled = Array.isArray(settings?.enabledProviders)
        ? settings.enabledProviders
        : DEFAULT_PROVIDER_IDS;
      enabledSet = new Set(enabled);
      if (Array.isArray(settings?.multiPanelSlots)) {
        for (const slot of settings.multiPanelSlots) {
          if (typeof slot?.providerId === 'string') {
            enabledSet.add(slot.providerId);
          }
        }
      }
    }
  } catch {
    // Keep default set when storage is unavailable
  }

  const descriptors = listProviderDescriptors();
  const candidatePairs = [];
  const seenPairKey = new Set();
  const descriptorDomains = [];

  for (const descriptor of descriptors) {
    // Include all enabled/slotted providers, plus all built-in providers (so
    // switching panels inside Multi-Panel works immediately once permitted).
    if (descriptor.access !== 'builtin' && !enabledSet.has(descriptor.id)) {
      continue;
    }
    const pairs = getDescriptorOriginDomainPairs(descriptor);
    if (pairs.length > 1) {
      descriptorDomains.push(pairs.map((p) => p.hostname));
    }
    for (const pair of pairs) {
      const key = `${pair.permissionOrigin}|${pair.hostname}`;
      if (!seenPairKey.has(key)) {
        seenPairKey.add(key);
        candidatePairs.push(pair);
      }
    }
  }

  const checks = await Promise.all(
    candidatePairs.map(async (pair) => {
      try {
        const granted = Boolean(
          await chrome.permissions.contains({ origins: [pair.permissionOrigin] })
        );
        return granted ? pair.hostname : null;
      } catch {
        return null;
      }
    })
  );

  const grantedDomains = [...new Set(checks.filter(Boolean))].sort();
  const grantedSet = new Set(grantedDomains);
  const siblingInitiatorMap = new Map();
  for (const group of descriptorDomains) {
    const grantedGroup = [...new Set(group.filter((d) => grantedSet.has(d)))].sort();
    if (grantedGroup.length > 1) {
      for (const domain of grantedGroup) {
        const existing = siblingInitiatorMap.get(domain) || [];
        siblingInitiatorMap.set(domain, [...new Set([...existing, ...grantedGroup])].sort());
      }
    }
  }

  return { providerDomains: grantedDomains, siblingInitiatorMap };
}

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])])
    );
  }
  return value;
}

function isSameSessionRule(left, right) {
  return (
    Boolean(left && right) &&
    left.id === right.id &&
    JSON.stringify(canonicalize({
      priority: left.priority ?? 1,
      action: left.action,
      condition: left.condition
    })) ===
      JSON.stringify(canonicalize({
        priority: right.priority ?? 1,
        action: right.action,
        condition: right.condition
      }))
  );
}

/**
 * Reconcile Firefox MV3 Quad-Locked Session DNR rules against live Multi-Panel
 * tabs and granted host permissions. Clears all managed session rules (`[]`)
 * when no Multi-Panel tab is open.
 *
 * @param {object} [options]
 * @param {number[]} [options.excludeTabIds]
 * @param {number[]} [options.includeTabIds]
 * @returns {Promise<{ activeTabIds: number[], installedRuleCount: number }>}
 */
export async function reconcileFirefoxFrameRules({
  excludeTabIds = [],
  includeTabIds = []
} = {}) {
  if (
    !isFirefoxExtension() ||
    typeof chrome === 'undefined' ||
    typeof chrome.declarativeNetRequest?.getSessionRules !== 'function' ||
    typeof chrome.declarativeNetRequest?.updateSessionRules !== 'function'
  ) {
    return { activeTabIds: [], installedRuleCount: 0 };
  }

  const activeTabIds = await getActiveFirefoxMultiPanelTabIds({
    excludeTabIds,
    includeTabIds
  });

  const mozUuid = getExtensionInitiatorDomain();
  const { providerDomains, siblingInitiatorMap } = activeTabIds.length > 0
    ? await collectGrantedFirefoxProviderDomains()
    : { providerDomains: [], siblingInitiatorMap: new Map() };

  const desiredRules = buildFirefoxQuadLockedSessionRules({
    mozUuid,
    tabIds: activeTabIds,
    providerDomains,
    siblingInitiatorMap
  });

  const desiredById = new Map(desiredRules.map((rule) => [rule.id, rule]));
  const existingManagedRules = (await chrome.declarativeNetRequest.getSessionRules())
    .filter(({ id }) => isFirefoxManagedSessionRuleId(id));

  const unchangedIds = new Set(
    existingManagedRules
      .filter((rule) => isSameSessionRule(rule, desiredById.get(rule.id)))
      .map(({ id }) => id)
  );

  const removeRuleIds = existingManagedRules
    .map(({ id }) => id)
    .filter((id) => !unchangedIds.has(id));
  const addRules = desiredRules.filter(({ id }) => !unchangedIds.has(id));

  if (removeRuleIds.length > 0 || addRules.length > 0) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds,
      addRules
    });
  }

  return {
    activeTabIds,
    installedRuleCount: desiredRules.length
  };
}

/**
 * Serializes Firefox session frame rule reconciles to prevent concurrent races.
 */
export function createFirefoxFrameRulesReconcileScheduler(
  reconcile = reconcileFirefoxFrameRules,
  onError = () => {}
) {
  let tail = Promise.resolve();

  return function scheduleReconcile(options = {}) {
    const run = tail
      .then(() => reconcile(options))
      .then(
        (result) => ({ success: true, ...result }),
        (error) => {
          onError(error);
          return { success: false, error: error?.message || String(error) };
        }
      );
    tail = run;
    return run;
  };
}
