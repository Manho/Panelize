import {
  getExtensionInitiatorDomain,
  normalizePermissionOrigins
} from './browser-env.js';
import {
  CUSTOM_PROVIDER_COOKIE_CONSENT_SCRIPT,
  isCustomProviderId,
  loadCustomProviders
} from './custom-providers.js';
import { supportsScopedFrameRules, syncFrameHeaderRulesWithStatus } from './frame-header-rules.js';
import {
  BUILTIN_PROVIDER_DESCRIPTORS,
  CUSTOM_FRAME_RULE_ID_MAX,
  CUSTOM_FRAME_RULE_ID_MIN,
  getProviderCompanionCookieOrigins,
  getProviderDescriptor,
  getProviderRequestPermissionOrigins,
  listProviderDescriptors
} from './provider-registry.js';

export { supportsScopedFrameRules } from './frame-header-rules.js';

export const OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION = 'syncOptionalProviderAccess';

const optionalConfigCache = new WeakMap();
const CUSTOM_PROVIDER_SCRIPT_ID_PATTERN = /^custom-[0-9a-f]{10}-(?:cookie-)?scripts$/;
// Optional multi-origin providers whose primary origin works standalone
// (e.g. overseas Z.ai users on chat.z.ai whose traffic never redirects to
// zchat.z.ai). Existing users who only granted the primary origin keep their
// panel, framing rule, and content scripts active for granted origins while
// Options offers a 1-click prompt to add the missing mirror origin(s).
const PRIMARY_ORIGIN_FALLBACK_PROVIDER_IDS = new Set(['zai-global']);
const CHATGLM_COOKIE_CONTENT_SCRIPT = Object.freeze({
  id: 'chatglm-cookie-scripts',
  matches: Object.freeze(['https://chatglm.cn/*']),
  js: Object.freeze([CUSTOM_PROVIDER_COOKIE_CONSENT_SCRIPT]),
  allFrames: true,
  persistAcrossSessions: true,
  world: 'MAIN',
  runAt: 'document_start'
});

function createContentScriptFromSpec(id, contentScriptSpec) {
  return {
    id,
    matches: [...contentScriptSpec.matches],
    js: [...contentScriptSpec.js],
    runAt: 'document_start',
    allFrames: true,
    persistAcrossSessions: true
  };
}

function createFrameRule(id, urlFilter, requestDomains = null) {
  // Installed only for enabled providers and scoped to their embedded subframes;
  // see frame-header-rules.js for the top-level page restriction.
  const condition = {
    urlFilter,
    resourceTypes: ['sub_frame']
  };
  if (Array.isArray(requestDomains) && requestDomains.length > 0) {
    condition.requestDomains = [...requestDomains];
  }
  return {
    id,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'X-Frame-Options', operation: 'remove' },
        { header: 'Content-Security-Policy', operation: 'remove' }
      ]
    },
    condition
  };
}

function toOptionalProviderConfig(descriptor) {
  const cached = optionalConfigCache.get(descriptor);
  if (cached) {
    return cached;
  }

  const config = {
    origins: descriptor.permissionOrigins,
    contentScript: Object.freeze(
      createContentScriptFromSpec(`${descriptor.id}-scripts`, descriptor.contentScript)
    )
  };

  if (descriptor.frameRule) {
    config.frameRule = Object.freeze(
      createFrameRule(
        descriptor.frameRule.id,
        descriptor.frameRule.urlFilter,
        descriptor.frameRule.requestDomains
      )
    );
  }

  const frozen = Object.freeze(config);
  optionalConfigCache.set(descriptor, frozen);
  return frozen;
}

export const OPTIONAL_PROVIDER_CONFIGS = Object.freeze(
  Object.fromEntries(
    BUILTIN_PROVIDER_DESCRIPTORS
      .filter((descriptor) => descriptor.access === 'optional')
      .map((descriptor) => [descriptor.id, toOptionalProviderConfig(descriptor)])
  )
);

export function getOptionalProviderConfig(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  if (!descriptor || descriptor.access !== 'optional') {
    return null;
  }
  return toOptionalProviderConfig(descriptor);
}

function getMinimumOptionalPermissionOrigins(providerId, config) {
  if (
    PRIMARY_ORIGIN_FALLBACK_PROVIDER_IDS.has(providerId) &&
    Array.isArray(config?.origins) &&
    config.origins.length > 1
  ) {
    return [config.origins[0]];
  }
  return Array.isArray(config?.origins) ? [...config.origins] : [];
}

function originPatternToHostname(originPattern) {
  if (typeof originPattern !== 'string' || !originPattern.endsWith('/*')) {
    return null;
  }
  try {
    return new URL(originPattern.slice(0, -2)).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function hasFullOptionalProviderPermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom') {
    if (!chrome.permissions?.contains) {
      return false;
    }
    return Boolean(
      await chrome.permissions.contains({
        origins: normalizePermissionOrigins([...descriptor.permissionOrigins])
      })
    );
  }
  if (isCustomProviderId(providerId)) {
    return false;
  }

  const config = getOptionalProviderConfig(providerId);
  if (!config) {
    return true;
  }

  return Boolean(
    await chrome.permissions.contains({
      origins: normalizePermissionOrigins([...config.origins])
    })
  );
}

export async function hasOptionalProviderPermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom') {
    if (!chrome.permissions?.contains) {
      return false;
    }
    return Boolean(
      await chrome.permissions.contains({
        origins: normalizePermissionOrigins([...descriptor.permissionOrigins])
      })
    );
  }
  if (isCustomProviderId(providerId)) {
    return false;
  }

  const config = getOptionalProviderConfig(providerId);
  if (!config) {
    return true;
  }

  const normalizedOrigins = normalizePermissionOrigins([...config.origins]);
  const hasAll = Boolean(await chrome.permissions.contains({ origins: normalizedOrigins }));
  if (hasAll) {
    return true;
  }

  const minOrigins = normalizePermissionOrigins(getMinimumOptionalPermissionOrigins(providerId, config));
  if (minOrigins.length === normalizedOrigins.length) {
    return false;
  }

  return Boolean(await chrome.permissions.contains({ origins: minOrigins }));
}

export async function getMissingOptionalProviderOrigins(providerId) {
  const config = getOptionalProviderConfig(providerId);
  if (!config || !chrome.permissions?.contains) {
    return [];
  }
  const normalizedAll = normalizePermissionOrigins([...config.origins]);
  if (await chrome.permissions.contains({ origins: normalizedAll })) {
    return [];
  }
  const missing = [];
  for (const origin of config.origins) {
    const queryOrigin = normalizePermissionOrigins([origin]);
    const granted = Boolean(await chrome.permissions.contains({ origins: queryOrigin }));
    if (!granted) {
      missing.push(origin);
    }
  }
  return missing;
}

export function requestFullOptionalProviderPermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  const config = getOptionalProviderConfig(providerId);
  if (!config || !chrome.permissions?.request) {
    return Promise.resolve(false);
  }
  const requestOrigins = normalizePermissionOrigins(getProviderRequestPermissionOrigins(descriptor));
  return Promise.resolve(chrome.permissions.request({ origins: requestOrigins })).then(
    async (granted) => {
      if (granted) {
        return true;
      }
      return hasFullOptionalProviderPermission(providerId);
    }
  );
}

export async function hasOptionalProviderCompanionCookiePermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  const companionOrigins = normalizePermissionOrigins(getProviderCompanionCookieOrigins(descriptor));
  if (companionOrigins.length === 0) {
    return true;
  }
  if (!chrome.permissions?.contains) {
    return false;
  }
  try {
    return Boolean(await chrome.permissions.contains({ origins: companionOrigins }));
  } catch {
    return false;
  }
}

export function requestOptionalProviderCompanionCookiePermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  const companionOrigins = normalizePermissionOrigins(getProviderCompanionCookieOrigins(descriptor));
  if (companionOrigins.length === 0) {
    return Promise.resolve(true);
  }
  if (!chrome.permissions?.request) {
    return Promise.resolve(false);
  }
  return Promise.resolve(chrome.permissions.request({ origins: companionOrigins })).then(
    async (granted) => {
      if (granted) {
        return true;
      }
      return hasOptionalProviderCompanionCookiePermission(providerId);
    }
  );
}

export function requestOptionalProviderPermission(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom') {
    if (!chrome.permissions?.request) {
      return Promise.resolve(false);
    }
    const requestOrigins = normalizePermissionOrigins(getProviderRequestPermissionOrigins(descriptor));
    return Promise.resolve(chrome.permissions.request({ origins: requestOrigins })).then(
      async (granted) => {
        if (granted) {
          return true;
        }
        return hasOptionalProviderPermission(providerId);
      }
    );
  }
  if (isCustomProviderId(providerId)) {
    return Promise.resolve(false);
  }

  const config = getOptionalProviderConfig(providerId);
  if (!config) {
    return Promise.resolve(true);
  }

  const requestOrigins = normalizePermissionOrigins(getProviderRequestPermissionOrigins(descriptor));
  return Promise.resolve(chrome.permissions.request({ origins: requestOrigins })).then(
    async (granted) => {
      if (granted) {
        return true;
      }
      return hasOptionalProviderPermission(providerId);
    }
  );
}

export async function filterProvidersWithGrantedAccess(providerIds) {
  if (!Array.isArray(providerIds)) {
    return [];
  }

  const accessChecks = await Promise.all(providerIds.map(async (providerId) => ({
    providerId,
    granted: await hasOptionalProviderPermission(providerId)
  })));

  return accessChecks
    .filter(({ granted }) => granted)
    .map(({ providerId }) => providerId);
}

function isManagedCustomRuleId(id) {
  return (
    Number.isInteger(id) &&
    id >= CUSTOM_FRAME_RULE_ID_MIN &&
    id <= CUSTOM_FRAME_RULE_ID_MAX
  );
}

function isManagedCustomScriptId(id) {
  return typeof id === 'string' && CUSTOM_PROVIDER_SCRIPT_ID_PATTERN.test(id);
}

function createCustomApiOriginRule(id, urlFilter) {
  const extensionDomain = getExtensionInitiatorDomain();
  return {
    id,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'Origin', operation: 'remove' }
      ]
    },
    condition: {
      urlFilter,
      initiatorDomains: [extensionDomain],
      resourceTypes: ['xmlhttprequest']
    }
  };
}

function createCustomProviderConfig(descriptor) {
  if (descriptor.customKind === 'api') {
    return {
      origins: descriptor.permissionOrigins,
      contentScript: null,
      frameRule: null,
      apiOriginRule: createCustomApiOriginRule(
        descriptor.apiOriginRule.id,
        descriptor.apiOriginRule.urlFilter
      )
    };
  }

  const isHttpsCustomOrigin =
    Array.isArray(descriptor.contentScript?.matches) &&
    descriptor.contentScript.matches.some(
      (pattern) => typeof pattern === 'string' && pattern.startsWith('https://')
    );

  return {
    origins: descriptor.permissionOrigins,
    contentScript: {
      id: `${descriptor.id}-scripts`,
      matches: normalizePermissionOrigins([...descriptor.contentScript.matches]),
      js: [...descriptor.contentScript.js],
      allFrames: true,
      persistAcrossSessions: true,
      world: 'ISOLATED',
      runAt: 'document_start'
    },
    cookieContentScript: isHttpsCustomOrigin
      ? {
          id: `${descriptor.id}-cookie-scripts`,
          matches: normalizePermissionOrigins([...descriptor.contentScript.matches]),
          js: [CUSTOM_PROVIDER_COOKIE_CONSENT_SCRIPT],
          allFrames: true,
          persistAcrossSessions: true,
          world: 'MAIN',
          runAt: 'document_start'
        }
      : null,
    frameRule: createFrameRule(descriptor.frameRule.id, descriptor.frameRule.urlFilter),
    apiOriginRule: null
  };
}

async function resolveGrantedOptionalProviderConfig(providerId, config) {
  const normalizedAll = normalizePermissionOrigins([...config.origins]);
  const hasAll = Boolean(await chrome.permissions.contains({ origins: normalizedAll }));
  if (hasAll) {
    return config;
  }

  const minOrigins = normalizePermissionOrigins(getMinimumOptionalPermissionOrigins(providerId, config));
  if (minOrigins.length === normalizedAll.length) {
    return null;
  }
  const hasMinimum = Boolean(await chrome.permissions.contains({ origins: minOrigins }));
  if (!hasMinimum) {
    return null;
  }

  const grantedOrigins = [];
  for (const origin of config.origins) {
    if (
      minOrigins.includes(origin) ||
      Boolean(await chrome.permissions.contains({ origins: [origin] }))
    ) {
      grantedOrigins.push(origin);
    }
  }
  if (grantedOrigins.length === config.origins.length) {
    return config;
  }

  const grantedOriginSet = new Set(grantedOrigins);
  const grantedHostSet = new Set(
    grantedOrigins.map(originPatternToHostname).filter(Boolean)
  );
  const narrowedMatches = config.contentScript.matches.filter((match) =>
    grantedOriginSet.has(match)
  );
  const narrowedConfig = {
    origins: grantedOrigins,
    contentScript: {
      ...config.contentScript,
      matches: narrowedMatches.length > 0 ? narrowedMatches : [...grantedOrigins]
    }
  };

  if (config.frameRule) {
    const ruleCondition = config.frameRule.condition;
    if (Array.isArray(ruleCondition?.requestDomains) && ruleCondition.requestDomains.length > 0) {
      const narrowedDomains = ruleCondition.requestDomains.filter((domain) =>
        grantedHostSet.has(domain.toLowerCase())
      );
      narrowedConfig.frameRule = createFrameRule(
        config.frameRule.id,
        ruleCondition.urlFilter,
        narrowedDomains.length > 0 ? narrowedDomains : [...grantedHostSet]
      );
    } else {
      narrowedConfig.frameRule = config.frameRule;
    }
  }

  return narrowedConfig;
}

export async function syncOptionalProviderAccess(
  enabledProviderIds,
  { reconcileCustom = true } = {}
) {
  const enabledIds = new Set(Array.isArray(enabledProviderIds) ? enabledProviderIds : []);
  const allDescriptors = listProviderDescriptors();
  const configs = allDescriptors
    .filter((descriptor) => descriptor.access === 'optional')
    .map((descriptor) => [descriptor.id, toOptionalProviderConfig(descriptor)]);
  const desiredConfigs = [];

  for (const [providerId, config] of configs) {
    if (!enabledIds.has(providerId)) {
      continue;
    }
    const grantedConfig = await resolveGrantedOptionalProviderConfig(providerId, config);
    if (grantedConfig) {
      desiredConfigs.push(grantedConfig);
    }
  }

  const candidateCustomConfigs = [];
  if (reconcileCustom && supportsScopedFrameRules()) {
    const customDescriptors = allDescriptors.filter(
      (descriptor) => descriptor.access === 'custom'
    );
    for (const descriptor of customDescriptors) {
      if (enabledIds.has(descriptor.id) && await hasOptionalProviderPermission(descriptor.id)) {
        candidateCustomConfigs.push(createCustomProviderConfig(descriptor));
      }
    }
  }

  const { scopedInstalled } = await syncFrameRules(
    configs.map(([, config]) => config),
    desiredConfigs,
    {
      customConfigs: candidateCustomConfigs,
      reconcileCustom
    }
  );
  const activeCustomConfigs = reconcileCustom && scopedInstalled ? candidateCustomConfigs : [];

  await syncContentScripts(
    configs.map(([, config]) => config),
    desiredConfigs,
    {
      desiredCustomConfigs: activeCustomConfigs,
      reconcileCustom
    }
  );
}

/**
 * Reconcile device-local scripts and frame rules with the synced provider preference.
 * Missing device permissions must never overwrite the user's synced preference.
 */
export async function reconcileOptionalProviderAccess() {
  try {
    const hydration = await loadCustomProviders();
    const settings = await chrome.storage.sync.get({ enabledProviders: [] });
    const enabledProviderIds = Array.isArray(settings.enabledProviders)
      ? settings.enabledProviders
      : [];

    await syncOptionalProviderAccess(enabledProviderIds, {
      reconcileCustom: hydration.ok
    });
  } catch (error) {
    console.error('[Background] Failed to synchronize optional provider access:', error);
  }
}

function isSameStringArray(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }
  return left.every((item, index) => item === right[index]);
}

function matchesRegisteredScript(registeredScript, desiredScript) {
  if (!registeredScript || registeredScript.id !== desiredScript.id) {
    return false;
  }
  if (
    typeof desiredScript.world === 'string' &&
    typeof registeredScript.world === 'string' &&
    registeredScript.world !== desiredScript.world
  ) {
    return false;
  }
  if (
    Array.isArray(registeredScript.matches) &&
    !isSameStringArray(registeredScript.matches, desiredScript.matches)
  ) {
    return false;
  }
  if (
    Array.isArray(registeredScript.js) &&
    !isSameStringArray(registeredScript.js, desiredScript.js)
  ) {
    return false;
  }
  return true;
}

async function syncContentScripts(
  allConfigs,
  desiredConfigs,
  { desiredCustomConfigs = [], reconcileCustom = true } = {}
) {
  if (!chrome.scripting?.getRegisteredContentScripts) {
    return;
  }

  const managedOptionalScriptIds = new Set([
    ...allConfigs.map(({ contentScript }) => contentScript.id),
    CHATGLM_COOKIE_CONTENT_SCRIPT.id
  ]);
  const isManagedScriptId = (id) => (
    managedOptionalScriptIds.has(id) ||
    (reconcileCustom && isManagedCustomScriptId(id))
  );

  const desiredOptionalById = new Map(
    desiredConfigs.map(({ contentScript }) => [contentScript.id, contentScript])
  );
  const desiredOptionalCookieScripts = desiredOptionalById.has('chatglm-scripts')
    ? [CHATGLM_COOKIE_CONTENT_SCRIPT]
    : [];
  const desiredCustomScripts = [
    ...desiredOptionalCookieScripts,
    ...desiredCustomConfigs
      .flatMap(({ contentScript, cookieContentScript }) => [contentScript, cookieContentScript])
      .filter(Boolean)
  ];
  const desiredCustomById = new Map(
    desiredCustomScripts.map((contentScript) => [contentScript.id, contentScript])
  );

  const registeredScripts = await chrome.scripting.getRegisteredContentScripts();
  const registeredManagedScripts = registeredScripts.filter(({ id }) => isManagedScriptId(id));

  const unchangedIds = new Set();
  for (const script of registeredManagedScripts) {
    const desiredOptional = desiredOptionalById.get(script.id);
    if (desiredOptional && matchesRegisteredScript(script, desiredOptional)) {
      unchangedIds.add(script.id);
      continue;
    }
    const desiredCustom = desiredCustomById.get(script.id);
    if (desiredCustom && matchesRegisteredScript(script, desiredCustom)) {
      unchangedIds.add(script.id);
    }
  }

  const scriptIdsToRemove = registeredManagedScripts
    .map(({ id }) => id)
    .filter((id) => !unchangedIds.has(id));

  if (scriptIdsToRemove.length > 0) {
    await chrome.scripting.unregisterContentScripts({ ids: scriptIdsToRemove });
  }

  const scriptsToRegister = [
    ...desiredConfigs.map(({ contentScript }) => contentScript),
    ...desiredCustomScripts
  ].filter(({ id }) => !unchangedIds.has(id));

  if (scriptsToRegister.length > 0) {
    await chrome.scripting.registerContentScripts(scriptsToRegister);
  }
}

async function syncFrameRules(
  allConfigs,
  desiredConfigs,
  { customConfigs = [], reconcileCustom = true } = {}
) {
  return syncFrameHeaderRulesWithStatus({
    optionalRules: desiredConfigs.map(({ frameRule }) => frameRule).filter(Boolean),
    optionalRuleIds: allConfigs.map(({ frameRule }) => frameRule?.id).filter(Number.isInteger),
    customRules: customConfigs.map(({ frameRule }) => frameRule).filter(Boolean),
    customApiOriginRules: customConfigs.map(({ apiOriginRule }) => apiOriginRule).filter(Boolean),
    isManagedCustomRuleId: reconcileCustom ? isManagedCustomRuleId : () => false
  });
}
