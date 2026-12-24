/**
 * Leaf registry of provider descriptors for the Multi-Panel host side.
 *
 * Must remain import-free and free of `chrome.*` calls at module evaluation
 * time so other host modules can query built-in descriptors synchronously
 * without circular dependencies.
 */

const YUANBAO_DEFAULT_URL = 'https://yuanbao.tencent.com/chat/naQivTmsDa';

export const CUSTOM_PROVIDER_ID_PATTERN = /^custom-[0-9a-f]{10}$/;
export const CUSTOM_FRAME_RULE_ID_MIN = 10000;
export const CUSTOM_FRAME_RULE_ID_MAX = 19999;

const DEFAULT_BUILTIN_CAPABILITIES = Object.freeze({
  imageUpload: true,
  inPageNewChat: true,
  snapshotStitch: true
});

const DEFAULT_CUSTOM_CAPABILITIES = Object.freeze({
  imageUpload: true,
  inPageNewChat: false,
  snapshotStitch: true
});

const frozenDescriptors = new WeakSet();

function createOptionalContentScriptSpec(matchPattern, enterBehaviorScript) {
  return Object.freeze({
    matches: Object.freeze([matchPattern]),
    js: Object.freeze([
      'content-scripts/button-finder-utils.js',
      'content-scripts/enter-behavior-utils.js',
      enterBehaviorScript,
      'content-scripts/text-injection-all-providers.js',
      'content-scripts/focus-toggle.js'
    ])
  });
}

function freezeDescriptor(descriptor) {
  const isCustomApi = descriptor.access === 'custom' && descriptor.customKind === 'api';
  const frozenFrameOrigins = Object.freeze([...descriptor.frameOrigins]);
  const frozenAllowedHosts = Object.freeze([...descriptor.allowedHosts]);
  const frozenPermissionOrigins = descriptor.permissionOrigins
    ? Object.freeze([...descriptor.permissionOrigins])
    : null;
  const frozenContentScript = descriptor.contentScript
    ? Object.freeze({
        matches: Object.freeze([...descriptor.contentScript.matches]),
        js: Object.freeze([...descriptor.contentScript.js])
      })
    : null;
  const frozenFrameRule = descriptor.frameRule
    ? Object.freeze({
        id: descriptor.frameRule.id,
        urlFilter: descriptor.frameRule.urlFilter
      })
    : null;
  const frozenApiOriginRule = isCustomApi && descriptor.apiOriginRule
    ? Object.freeze({
        id: descriptor.apiOriginRule.id,
        urlFilter: descriptor.apiOriginRule.urlFilter
      })
    : null;
  const frozenApiConfig = isCustomApi && descriptor.apiConfig
    ? Object.freeze({
        endpointUrl: descriptor.apiConfig.endpointUrl,
        apiOrigin: descriptor.apiConfig.apiOrigin,
        model: descriptor.apiConfig.model,
        hasApiKey: Boolean(descriptor.apiConfig.hasApiKey)
      })
    : null;
  const frozenTempChat = descriptor.tempChat
    ? Object.freeze({
        url: descriptor.tempChat.url ?? null,
        normalUrl: descriptor.tempChat.normalUrl,
        retry: Boolean(descriptor.tempChat.retry)
      })
    : null;
  const rawCapabilities = descriptor.capabilities
    ?? (isCustomApi
      ? DEFAULT_BUILTIN_CAPABILITIES
      : (descriptor.access === 'custom' ? DEFAULT_CUSTOM_CAPABILITIES : DEFAULT_BUILTIN_CAPABILITIES));
  const frozenCapabilities = Object.freeze({
    imageUpload: Boolean(rawCapabilities.imageUpload),
    inPageNewChat: Boolean(rawCapabilities.inPageNewChat),
    snapshotStitch: Boolean(rawCapabilities.snapshotStitch)
  });

  const base = {
    id: descriptor.id,
    name: descriptor.name,
    url: descriptor.url,
    topLevelUrl: descriptor.topLevelUrl,
    icon: descriptor.icon,
    iconDark: descriptor.iconDark,
    enabled: descriptor.enabled,
    access: descriptor.access,
    frameOrigins: frozenFrameOrigins,
    allowedHosts: frozenAllowedHosts,
    permissionOrigins: frozenPermissionOrigins,
    contentScript: frozenContentScript,
    frameRule: frozenFrameRule,
    tempChat: frozenTempChat,
    capabilities: frozenCapabilities
  };

  if (isCustomApi) {
    base.customKind = 'api';
    base.apiOriginRule = frozenApiOriginRule;
    base.apiConfig = frozenApiConfig;
  }

  const frozen = Object.freeze(base);
  frozenDescriptors.add(frozen);
  return frozen;
}

const EXTENSION_ORIGIN_PATTERN = /^chrome-extension:\/\/[a-z0-9_-]+$/i;

function isExactExtensionOrigin(origin) {
  return typeof origin === 'string' && EXTENSION_ORIGIN_PATTERN.test(origin);
}

function isApiPanelExtensionUrl(rawUrl, expectedExtensionOrigin = null) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return false;
  }
  const match = /^(chrome-extension:\/\/[a-z0-9_-]+)\/api-panel\/api-panel\.html(?:\?[^#]*)?$/i.exec(
    rawUrl
  );
  if (!match) {
    return false;
  }
  if (expectedExtensionOrigin && match[1] !== expectedExtensionOrigin) {
    return false;
  }
  return true;
}

function isValidHttpHostname(hostname) {
  if (typeof hostname !== 'string' || hostname.length === 0) {
    return false;
  }
  if (/^\[[0-9a-f:]+\]$/i.test(hostname)) {
    return true;
  }
  if (!/^[a-z0-9.-]+$/i.test(hostname)) {
    return false;
  }
  if (
    hostname.startsWith('.') ||
    hostname.endsWith('.') ||
    hostname.includes('..')
  ) {
    return false;
  }
  return true;
}

function isHttpOrHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    return isValidHttpHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function isExactHttpOrigin(origin) {
  if (typeof origin !== 'string' || origin.length === 0) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (!isValidHttpHostname(parsed.hostname)) {
      return false;
    }
    return origin === parsed.origin;
  } catch {
    return false;
  }
}

function isBareHostname(hostname) {
  if (
    typeof hostname !== 'string' ||
    hostname.length === 0 ||
    hostname !== hostname.trim() ||
    hostname.includes('://') ||
    hostname.includes(':') ||
    hostname.includes('*') ||
    /[/\\?#\s]/.test(hostname)
  ) {
    return false;
  }
  try {
    const parsed = new URL(`https://${hostname}`);
    return (
      parsed.hostname === hostname &&
      parsed.port === '' &&
      parsed.origin === `https://${hostname}`
    );
  } catch {
    return false;
  }
}

function isOriginMatchPattern(pattern) {
  if (typeof pattern !== 'string' || !pattern.endsWith('/*')) {
    return false;
  }
  const originPart = pattern.slice(0, -2);
  return isExactHttpOrigin(originPart);
}

const LOCAL_OR_INTERNAL_TLDS = new Set([
  'localhost',
  'local',
  'localdomain',
  'internal',
  'lan',
  'arpa',
  'invalid'
]);

// Generic second-level labels under any 2-letter ccTLD (e.g. com.co, com.cn,
// co.uk, ne.jp, org.tw, com.br, com.mx) where eTLD+1 requires 3 labels.
const GENERIC_CCTLD_SECOND_LEVEL_PATTERN =
  /^(?:com|co|org|or|net|ne|gov|go|edu|ed|ac|ad|mil|nom|sch|gen|ind|web|id|biz|info|gob|nic|ltd|plc|me)\.[a-z]{2}$/;

// Additional non-generic 2-label ccTLD public suffixes where eTLD+1 requires 3 labels.
const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  'gr.jp', 'lg.jp',
  'asn.au',
  'idv.hk',
  'idv.tw',
  're.kr',
  'res.in',
  'govt.nz'
]);

// Multi-tenant shared hosting and private public suffixes that must never be
// broadened to a parent wildcard cookie scope.
const SHARED_HOSTING_PUBLIC_SUFFIXES = [
  'blogspot.com',
  'eu.org',
  'myshopify.com',
  'wordpress.com',
  'substack.com',
  'tumblr.com',
  'webflow.io',
  'github.io',
  'gitlab.io',
  'bitbucket.io',
  'pages.dev',
  'vercel.app',
  'netlify.app',
  'workers.dev',
  'web.app',
  'firebaseapp.com',
  'onrender.com',
  'hf.space',
  'herokuapp.com',
  'azurewebsites.net',
  'azurestaticapps.net',
  'cloudfront.net',
  'amazonaws.com',
  'appspot.com',
  'storage.googleapis.com',
  'fly.dev',
  'railway.app',
  'replit.app',
  'repl.co',
  'glitch.me',
  'deno.dev',
  'streamlit.app',
  'gradio.live',
  'run.app',
  'r2.dev',
  'ngrok.io',
  'ngrok-free.app',
  'trycloudflare.com',
  'surge.sh',
  'now.sh'
];

/**
 * Returns the safe parent registrable domain for a subdomain hostname (e.g.
 * `aistudio.xiaomimimo.com` -> `xiaomimimo.com`, `app.example.co.uk` ->
 * `example.co.uk`), or `null` when the hostname is already an apex domain,
 * an IP literal, `localhost`/local, or under a shared-hosting public suffix.
 *
 * @param {string} hostname
 * @returns {string | null}
 */
export function getSafeParentCookieDomain(hostname) {
  if (typeof hostname !== 'string' || hostname.length === 0) {
    return null;
  }
  const normalized = hostname.toLowerCase();
  if (!isValidHttpHostname(normalized) || normalized.startsWith('[') || normalized.includes(':')) {
    return null;
  }
  const labels = normalized.split('.');
  if (labels.length < 3 || labels.some((label) => label.length === 0)) {
    return null;
  }
  const tld = labels[labels.length - 1];
  // Reject IPv4 literals (all-numeric final label) and local/internal TLDs.
  if (/^\d+$/.test(tld) || LOCAL_OR_INTERNAL_TLDS.has(tld)) {
    return null;
  }
  for (const suffix of SHARED_HOSTING_PUBLIC_SUFFIXES) {
    if (normalized === suffix || normalized.endsWith(`.${suffix}`)) {
      return null;
    }
  }
  const lastTwo = labels.slice(-2).join('.');
  const isMultiPartSuffix =
    MULTI_PART_PUBLIC_SUFFIXES.has(lastTwo) || GENERIC_CCTLD_SECOND_LEVEL_PATTERN.test(lastTwo);
  let candidateParent;
  if (isMultiPartSuffix) {
    if (labels.length <= 3) {
      return null;
    }
    candidateParent = labels.slice(-3).join('.');
  } else {
    candidateParent = lastTwo;
  }
  // Fail closed for country-specific Blogger/Blogspot public suffixes (blogspot.*).
  if (candidateParent.startsWith('blogspot.')) {
    return null;
  }
  return candidateParent;
}

/**
 * Returns additional optional host permission patterns needed alongside a
 * provider's core HTTPS embedding permission so `chrome.cookies` can read
 * non-Secure first-party cookies (including parent-domain cookies such as
 * `.xiaomimimo.com` on subdomain HTTPS providers) and mirror/expire them in
 * the extension's CHIPS partition.
 *
 * Keeping these separate from `descriptor.permissionOrigins` ensures existing
 * users with legacy HTTPS-only grants never lose framing rules, content
 * scripts, or Multi-Panel eligibility on upgrade.
 *
 * @param {string} origin
 * @returns {string[]}
 */
export function getCompanionCookiePermissionOrigins(origin) {
  if (!isExactHttpOrigin(origin)) {
    return [];
  }
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:') {
    return [];
  }
  const parentDomain = getSafeParentCookieDomain(parsed.hostname);
  if (parentDomain) {
    return [
      `https://*.${parentDomain}/*`,
      `http://*.${parentDomain}/*`
    ];
  }
  const patterns = [];
  if (parsed.port !== '') {
    patterns.push(`https://${parsed.hostname}/*`);
  }
  patterns.push(`http://${parsed.hostname}/*`);
  return patterns;
}

/**
 * Returns companion optional cookie-sync permission origins for a provider
 * descriptor (Zhipu and HTTPS custom web providers), or an empty array for
 * providers that do not use embedded-frame cookie mirroring.
 *
 * @param {object | null | undefined} descriptor
 * @returns {string[]}
 */
export function getProviderCompanionCookieOrigins(descriptor) {
  if (!descriptor || typeof descriptor !== 'object') {
    return [];
  }
  if (
    descriptor.id === 'chatglm' ||
    descriptor.id === 'xiaohongshu' ||
    (descriptor.access === 'custom' && descriptor.customKind !== 'api')
  ) {
    return getCompanionCookiePermissionOrigins(descriptor.frameOrigins?.[0]);
  }
  return [];
}

/**
 * Returns the full deduplicated list of optional host permission origins to
 * request when enabling/adding a provider (core required `permissionOrigins`
 * plus any companion cookie-sync origins).
 *
 * @param {object | null | undefined} descriptor
 * @returns {string[]}
 */
export function getProviderRequestPermissionOrigins(descriptor) {
  const origins = [];
  for (const pattern of [
    ...(Array.isArray(descriptor?.permissionOrigins) ? descriptor.permissionOrigins : []),
    ...getProviderCompanionCookieOrigins(descriptor)
  ]) {
    if (typeof pattern === 'string' && pattern.length > 0 && !origins.includes(pattern)) {
      origins.push(pattern);
    }
  }
  return origins;
}

/**
 * Validates one provider descriptor and returns a list of human-readable errors.
 * An empty array means the descriptor is valid.
 *
 * @param {unknown} descriptor
 * @param {{ seenIds?: Set<string> | null, seenFrameRuleIds?: Set<number> | null }} [options]
 * @returns {string[]}
 */
export function validateProviderDescriptor(
  descriptor,
  { seenIds = null, seenFrameRuleIds = null } = {}
) {
  const errors = [];

  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) {
    return ['Descriptor must be a non-null object'];
  }

  const { id } = descriptor;
  const isCustom = descriptor.access === 'custom';
  const isCustomApi = isCustom && descriptor.customKind === 'api';

  if (
    'apiKey' in descriptor ||
    (descriptor.apiConfig &&
      typeof descriptor.apiConfig === 'object' &&
      'apiKey' in descriptor.apiConfig)
  ) {
    errors.push(
      `Provider "${id || '<unnamed>'}": raw apiKey must never appear on a provider descriptor`
    );
  }

  if (descriptor.customKind !== undefined && !isCustomApi) {
    errors.push(
      `Provider "${id || '<unnamed>'}": customKind is only allowed as "api" on access === "custom"`
    );
  }

  if (typeof id !== 'string' || id.trim().length === 0 || id !== id.trim()) {
    errors.push('Descriptor id must be a non-empty trimmed string');
  } else {
    if (isCustom && !CUSTOM_PROVIDER_ID_PATTERN.test(id)) {
      errors.push(`Provider "${id}": custom provider id must match /^custom-[0-9a-f]{10}$/`);
    } else if (!isCustom && id.startsWith('custom-')) {
      errors.push(`Provider "${id}": non-custom provider id must not start with "custom-"`);
    }
    if (seenIds instanceof Set) {
      if (seenIds.has(id)) {
        errors.push(`Duplicate provider id: "${id}"`);
      } else {
        seenIds.add(id);
      }
    }
  }

  if (typeof descriptor.name !== 'string' || descriptor.name.trim().length === 0) {
    errors.push(`Provider "${id || '<unnamed>'}": name must be a non-empty string`);
  }

  if (isCustomApi) {
    if (!isApiPanelExtensionUrl(descriptor.url)) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom API provider url must be an extension api-panel URL`
      );
    }
    if (descriptor.topLevelUrl !== null) {
      errors.push(`Provider "${id || '<unnamed>'}": custom API provider topLevelUrl must be null`);
    }
  } else {
    if (!isHttpOrHttpsUrl(descriptor.url)) {
      errors.push(`Provider "${id || '<unnamed>'}": url must be a valid http(s) URL`);
    }

    if (!isHttpOrHttpsUrl(descriptor.topLevelUrl)) {
      errors.push(`Provider "${id || '<unnamed>'}": topLevelUrl must be a valid http(s) URL`);
    }
  }

  if (typeof descriptor.icon !== 'string' || descriptor.icon.trim().length === 0) {
    errors.push(`Provider "${id || '<unnamed>'}": icon must be a non-empty string`);
  }

  if (typeof descriptor.iconDark !== 'string' || descriptor.iconDark.trim().length === 0) {
    errors.push(`Provider "${id || '<unnamed>'}": iconDark must be a non-empty string`);
  }

  if (typeof descriptor.enabled !== 'boolean') {
    errors.push(`Provider "${id || '<unnamed>'}": enabled must be a boolean`);
  }

  if (
    descriptor.access !== 'builtin' &&
    descriptor.access !== 'optional' &&
    descriptor.access !== 'custom'
  ) {
    errors.push(
      `Provider "${id || '<unnamed>'}": access must be "builtin", "optional", or "custom"`
    );
  }

  let customOrigin = null;
  let customApiOrigin = null;
  if (!Array.isArray(descriptor.frameOrigins) || descriptor.frameOrigins.length === 0) {
    errors.push(`Provider "${id || '<unnamed>'}": frameOrigins must be a non-empty array`);
  } else if (isCustomApi) {
    if (descriptor.frameOrigins.length !== 1) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom API provider frameOrigins must contain exactly one extension origin`
      );
    } else if (!isExactExtensionOrigin(descriptor.frameOrigins[0])) {
      errors.push(
        `Provider "${id || '<unnamed>'}": invalid extension frame origin "${String(descriptor.frameOrigins[0])}"`
      );
    } else if (!isApiPanelExtensionUrl(descriptor.url, descriptor.frameOrigins[0])) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom API provider url origin must match frameOrigins[0]`
      );
    }
  } else {
    if (isCustom && descriptor.frameOrigins.length !== 1) {
      errors.push(`Provider "${id || '<unnamed>'}": custom provider frameOrigins must contain exactly one origin`);
    }
    for (const origin of descriptor.frameOrigins) {
      if (!isExactHttpOrigin(origin)) {
        errors.push(
          `Provider "${id || '<unnamed>'}": invalid frame origin "${String(origin)}" (expected exact http(s) origin without path, query, or hash)`
        );
      }
    }
    if (isCustom && isExactHttpOrigin(descriptor.frameOrigins[0])) {
      customOrigin = descriptor.frameOrigins[0];
      if (isHttpOrHttpsUrl(descriptor.url) && new URL(descriptor.url).origin !== customOrigin) {
        errors.push(`Provider "${id || '<unnamed>'}": custom provider url origin must match frameOrigins[0]`);
      }
      if (
        isHttpOrHttpsUrl(descriptor.topLevelUrl) &&
        new URL(descriptor.topLevelUrl).origin !== customOrigin
      ) {
        errors.push(`Provider "${id || '<unnamed>'}": custom provider topLevelUrl origin must match frameOrigins[0]`);
      }
    }
  }

  if (isCustomApi) {
    const cfg = descriptor.apiConfig;
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      errors.push(`Provider "${id || '<unnamed>'}": custom API provider apiConfig is required`);
    } else {
      if (!isHttpOrHttpsUrl(cfg.endpointUrl)) {
        errors.push(
          `Provider "${id || '<unnamed>'}": apiConfig.endpointUrl must be a valid http(s) URL`
        );
      }
      if (!isExactHttpOrigin(cfg.apiOrigin)) {
        errors.push(
          `Provider "${id || '<unnamed>'}": apiConfig.apiOrigin must be an exact http(s) origin`
        );
      } else {
        customApiOrigin = cfg.apiOrigin;
      }
      if (
        isHttpOrHttpsUrl(cfg.endpointUrl) &&
        customApiOrigin !== null &&
        new URL(cfg.endpointUrl).origin !== customApiOrigin
      ) {
        errors.push(
          `Provider "${id || '<unnamed>'}": apiConfig.endpointUrl origin must match apiConfig.apiOrigin`
        );
      }
      if (
        typeof cfg.model !== 'string' ||
        cfg.model.trim().length === 0 ||
        cfg.model !== cfg.model.trim() ||
        cfg.model.length > 200
      ) {
        errors.push(
          `Provider "${id || '<unnamed>'}": apiConfig.model must be a non-empty trimmed string up to 200 chars`
        );
      }
      if (typeof cfg.hasApiKey !== 'boolean') {
        errors.push(
          `Provider "${id || '<unnamed>'}": apiConfig.hasApiKey must be a boolean`
        );
      }
    }
  } else if (descriptor.apiConfig !== undefined && descriptor.apiConfig !== null) {
    errors.push(`Provider "${id || '<unnamed>'}": non-API provider apiConfig must be omitted`);
  }

  if (isCustom) {
    if (!Array.isArray(descriptor.allowedHosts) || descriptor.allowedHosts.length !== 0) {
      errors.push(`Provider "${id || '<unnamed>'}": custom provider allowedHosts must be an empty array`);
    }
  } else if (!Array.isArray(descriptor.allowedHosts) || descriptor.allowedHosts.length === 0) {
    errors.push(`Provider "${id || '<unnamed>'}": allowedHosts must be a non-empty array`);
  } else {
    for (const host of descriptor.allowedHosts) {
      if (!isBareHostname(host)) {
        errors.push(
          `Provider "${id || '<unnamed>'}": invalid allowedHosts entry "${String(host)}" (expected bare hostname)`
        );
      }
    }
  }

  if (descriptor.access === 'optional') {
    if (
      !Array.isArray(descriptor.permissionOrigins) ||
      descriptor.permissionOrigins.length === 0 ||
      !descriptor.permissionOrigins.every(isOriginMatchPattern)
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": optional provider permissionOrigins must be a non-empty array of http(s) origin/* patterns`
      );
    }
  } else if (isCustomApi) {
    if (
      !Array.isArray(descriptor.permissionOrigins) ||
      descriptor.permissionOrigins.length !== 1 ||
      !isOriginMatchPattern(descriptor.permissionOrigins[0]) ||
      (customApiOrigin !== null && descriptor.permissionOrigins[0] !== `${customApiOrigin}/*`)
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom API provider permissionOrigins must be ["<apiOrigin>/*"]`
      );
    }
  } else if (isCustom) {
    if (
      !Array.isArray(descriptor.permissionOrigins) ||
      descriptor.permissionOrigins.length !== 1 ||
      !isOriginMatchPattern(descriptor.permissionOrigins[0]) ||
      (customOrigin !== null && descriptor.permissionOrigins[0] !== `${customOrigin}/*`)
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom provider permissionOrigins must be ["<origin>/*"]`
      );
    }
  } else if (descriptor.permissionOrigins !== null && descriptor.permissionOrigins !== undefined) {
    errors.push(
      `Provider "${id || '<unnamed>'}": builtin provider permissionOrigins must be null`
    );
  }

  if (isCustomApi) {
    if (descriptor.contentScript !== null) {
      errors.push(`Provider "${id || '<unnamed>'}": custom API provider contentScript must be null`);
    }
  } else {
    if (isCustom && (descriptor.contentScript === null || descriptor.contentScript === undefined)) {
      errors.push(`Provider "${id || '<unnamed>'}": custom provider contentScript is required`);
    }

    if (descriptor.contentScript !== null && descriptor.contentScript !== undefined) {
      const cs = descriptor.contentScript;
      if (
        typeof cs !== 'object' ||
        !Array.isArray(cs.matches) ||
        cs.matches.length === 0 ||
        !cs.matches.every((pattern) => typeof pattern === 'string' && pattern.trim().length > 0) ||
        !Array.isArray(cs.js) ||
        cs.js.length === 0 ||
        !cs.js.every((file) => typeof file === 'string' && file.trim().length > 0)
      ) {
        errors.push(
          `Provider "${id || '<unnamed>'}": contentScript must specify non-empty matches and js arrays`
        );
      } else if (
        isCustom &&
        customOrigin !== null &&
        (cs.matches.length !== 1 || cs.matches[0] !== `${customOrigin}/*`)
      ) {
        errors.push(
          `Provider "${id || '<unnamed>'}": custom provider contentScript.matches must be ["<origin>/*"]`
        );
      }
    }
  }

  if (isCustomApi) {
    if (descriptor.frameRule !== null) {
      errors.push(`Provider "${id || '<unnamed>'}": custom API provider frameRule must be null`);
    }
    const apiRule = descriptor.apiOriginRule;
    if (
      !apiRule ||
      typeof apiRule !== 'object' ||
      !Number.isInteger(apiRule.id) ||
      apiRule.id < CUSTOM_FRAME_RULE_ID_MIN ||
      apiRule.id > CUSTOM_FRAME_RULE_ID_MAX ||
      typeof apiRule.urlFilter !== 'string' ||
      apiRule.urlFilter.trim().length === 0 ||
      (customApiOrigin !== null && apiRule.urlFilter !== `|${customApiOrigin}/`)
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": custom API provider apiOriginRule must specify id in ${CUSTOM_FRAME_RULE_ID_MIN}..${CUSTOM_FRAME_RULE_ID_MAX} and urlFilter "|<apiOrigin>/"`
      );
    } else if (seenFrameRuleIds instanceof Set) {
      if (seenFrameRuleIds.has(apiRule.id)) {
        errors.push(`Duplicate frameRule id: ${apiRule.id}`);
      } else {
        seenFrameRuleIds.add(apiRule.id);
      }
    }
  } else {
    if (descriptor.apiOriginRule !== undefined && descriptor.apiOriginRule !== null) {
      errors.push(`Provider "${id || '<unnamed>'}": non-API provider apiOriginRule must be omitted`);
    }
    if (isCustom && (descriptor.frameRule === null || descriptor.frameRule === undefined)) {
      errors.push(`Provider "${id || '<unnamed>'}": custom provider frameRule is required`);
    }

    if (descriptor.frameRule !== null && descriptor.frameRule !== undefined) {
      const rule = descriptor.frameRule;
      if (
        typeof rule !== 'object' ||
        !Number.isInteger(rule.id) ||
        rule.id <= 0 ||
        typeof rule.urlFilter !== 'string' ||
        rule.urlFilter.trim().length === 0
      ) {
        errors.push(
          `Provider "${id || '<unnamed>'}": frameRule must have a positive integer id and non-empty urlFilter`
        );
      } else {
        if (isCustom) {
          if (rule.id < CUSTOM_FRAME_RULE_ID_MIN || rule.id > CUSTOM_FRAME_RULE_ID_MAX) {
            errors.push(
              `Provider "${id || '<unnamed>'}": custom provider frameRule.id must be in ${CUSTOM_FRAME_RULE_ID_MIN}..${CUSTOM_FRAME_RULE_ID_MAX}`
            );
          }
          if (customOrigin !== null && rule.urlFilter !== `|${customOrigin}/`) {
            errors.push(
              `Provider "${id || '<unnamed>'}": custom provider frameRule.urlFilter must be "|${customOrigin}/"`
            );
          }
        } else if (rule.id >= CUSTOM_FRAME_RULE_ID_MIN && rule.id <= CUSTOM_FRAME_RULE_ID_MAX) {
          errors.push(
            `Provider "${id || '<unnamed>'}": non-custom frameRule.id must not fall in reserved custom range ${CUSTOM_FRAME_RULE_ID_MIN}..${CUSTOM_FRAME_RULE_ID_MAX}`
          );
        }
        if (seenFrameRuleIds instanceof Set) {
          if (seenFrameRuleIds.has(rule.id)) {
            errors.push(`Duplicate frameRule id: ${rule.id}`);
          } else {
            seenFrameRuleIds.add(rule.id);
          }
        }
      }
    }
  }

  if (isCustomApi && descriptor.tempChat !== null) {
    errors.push(`Provider "${id || '<unnamed>'}": custom API provider tempChat must be null`);
  } else if (descriptor.tempChat !== null && descriptor.tempChat !== undefined) {
    const tc = descriptor.tempChat;
    if (
      typeof tc !== 'object' ||
      Array.isArray(tc) ||
      (tc.url !== null && tc.url !== undefined && !isHttpOrHttpsUrl(tc.url)) ||
      !isHttpOrHttpsUrl(tc.normalUrl) ||
      typeof tc.retry !== 'boolean'
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": tempChat must have nullable http(s) url, http(s) normalUrl, and boolean retry`
      );
    } else if (isCustom) {
      if ((tc.url === null || tc.url === undefined) && tc.retry !== true) {
        errors.push(
          `Provider "${id || '<unnamed>'}": custom provider non-URL tempChat must specify retry: true`
        );
      }
      if (customOrigin !== null) {
        if (new URL(tc.normalUrl).origin !== customOrigin) {
          errors.push(
            `Provider "${id || '<unnamed>'}": custom provider tempChat.normalUrl origin must match frameOrigins[0]`
          );
        }
        if (tc.url && new URL(tc.url).origin !== customOrigin) {
          errors.push(
            `Provider "${id || '<unnamed>'}": custom provider tempChat.url origin must match frameOrigins[0]`
          );
        }
      }
    }
  }

  if (isCustom && (descriptor.capabilities === null || descriptor.capabilities === undefined)) {
    errors.push(`Provider "${id || '<unnamed>'}": custom provider capabilities is required`);
  }

  if (descriptor.capabilities !== null && descriptor.capabilities !== undefined) {
    const cap = descriptor.capabilities;
    if (
      typeof cap !== 'object' ||
      Array.isArray(cap) ||
      typeof cap.imageUpload !== 'boolean' ||
      typeof cap.inPageNewChat !== 'boolean' ||
      typeof cap.snapshotStitch !== 'boolean'
    ) {
      errors.push(
        `Provider "${id || '<unnamed>'}": capabilities must specify boolean imageUpload, inPageNewChat, and snapshotStitch`
      );
    }
  }

  return errors;
}

/**
 * Validates a collection of descriptors, enforcing unique provider IDs and
 * unique frameRule IDs across the collection.
 *
 * @param {unknown[]} descriptors
 * @returns {string[]}
 */
export function validateProviderDescriptors(descriptors) {
  if (!Array.isArray(descriptors)) {
    return ['Descriptors must be an array'];
  }
  const seenIds = new Set();
  const seenFrameRuleIds = new Set();
  const errors = [];

  for (const descriptor of descriptors) {
    errors.push(
      ...validateProviderDescriptor(descriptor, { seenIds, seenFrameRuleIds })
    );
  }

  return errors;
}

/**
 * Pure factory that builds an immutable, Map-backed provider registry.
 * Throws if any descriptor is invalid or if provider IDs / frameRule IDs collide.
 *
 * @param {object[]} descriptors
 * @returns {{ list: () => object[], get: (id: unknown) => object | undefined, has: (id: unknown) => boolean }}
 */
export function createProviderRegistry(descriptors) {
  const errors = validateProviderDescriptors(descriptors);
  if (errors.length > 0) {
    throw new Error(`Invalid provider descriptors: ${errors.join('; ')}`);
  }

  const byId = new Map();
  for (const rawDescriptor of descriptors) {
    const frozen = frozenDescriptors.has(rawDescriptor)
      ? rawDescriptor
      : freezeDescriptor(rawDescriptor);
    byId.set(frozen.id, frozen);
  }

  const ordered = Object.freeze([...byId.values()]);

  return Object.freeze({
    list() {
      return [...ordered];
    },
    get(id) {
      return typeof id === 'string' ? byId.get(id) : undefined;
    },
    has(id) {
      return typeof id === 'string' && byId.has(id);
    }
  });
}

export const BUILTIN_PROVIDER_DESCRIPTORS = Object.freeze([
  freezeDescriptor({
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    topLevelUrl: 'https://chatgpt.com/',
    icon: '/icons/providers/chatgpt.png',
    iconDark: '/icons/providers/dark/chatgpt.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://chatgpt.com', 'https://chat.openai.com'],
    allowedHosts: ['chatgpt.com', 'chat.openai.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: {
      url: 'https://chatgpt.com/?temporary-chat=true',
      normalUrl: 'https://chatgpt.com/',
      retry: false
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'claude',
    name: 'Claude',
    url: 'https://claude.ai',
    topLevelUrl: 'https://claude.ai/new',
    icon: '/icons/providers/claude.png',
    iconDark: '/icons/providers/dark/claude.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://claude.ai'],
    allowedHosts: ['claude.ai'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: {
      url: 'https://claude.ai/new?incognito',
      normalUrl: 'https://claude.ai/new',
      retry: false
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com',
    topLevelUrl: 'https://gemini.google.com/app',
    icon: '/icons/providers/gemini.png',
    iconDark: '/icons/providers/dark/gemini.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://gemini.google.com'],
    allowedHosts: ['gemini.google.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: {
      url: null,
      normalUrl: 'https://gemini.google.com/',
      retry: true
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'grok',
    name: 'Grok',
    url: 'https://grok.com',
    topLevelUrl: 'https://grok.com/',
    icon: '/icons/providers/grok.png',
    iconDark: '/icons/providers/dark/grok.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://grok.com'],
    allowedHosts: ['grok.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: {
      url: 'https://grok.com/c#private',
      normalUrl: 'https://grok.com/',
      retry: true
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com',
    topLevelUrl: 'https://chat.deepseek.com/',
    icon: '/icons/providers/deepseek.png',
    iconDark: '/icons/providers/dark/deepseek.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://chat.deepseek.com'],
    allowedHosts: ['chat.deepseek.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'kimi',
    name: 'Kimi',
    url: 'https://www.kimi.com',
    topLevelUrl: 'https://www.kimi.com/',
    icon: '/icons/providers/kimi.png',
    iconDark: '/icons/providers/dark/kimi.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://www.kimi.com', 'https://kimi.com'],
    allowedHosts: ['www.kimi.com', 'kimi.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com/search?udm=50',
    topLevelUrl: 'https://www.google.com/search?udm=50',
    icon: '/icons/providers/google.png',
    iconDark: '/icons/providers/dark/google.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://www.google.com', 'https://google.com'],
    allowedHosts: ['www.google.com', 'google.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'doubao',
    name: '豆包',
    url: 'https://www.doubao.com/chat/',
    topLevelUrl: 'https://www.doubao.com/chat/',
    icon: '/icons/providers/doubao.png',
    iconDark: '/icons/providers/dark/doubao.png',
    enabled: true,
    access: 'builtin',
    frameOrigins: ['https://www.doubao.com', 'https://doubao.com'],
    allowedHosts: ['www.doubao.com', 'doubao.com'],
    permissionOrigins: null,
    contentScript: null,
    frameRule: null,
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'qwen-cn',
    name: 'Qwen (China)',
    url: 'https://www.qianwen.com/',
    topLevelUrl: 'https://www.qianwen.com/',
    icon: '/icons/providers/qwen.png',
    iconDark: '/icons/providers/dark/qwen.png',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://www.qianwen.com'],
    allowedHosts: ['www.qianwen.com'],
    permissionOrigins: ['https://www.qianwen.com/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://www.qianwen.com/*',
      'content-scripts/enter-behavior-qwen-cn.js'
    ),
    frameRule: {
      id: 1001,
      urlFilter: 'https://www.qianwen.com/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'qwen-global',
    name: 'Qwen (Global)',
    url: 'https://chat.qwen.ai/',
    topLevelUrl: 'https://chat.qwen.ai/',
    icon: '/icons/providers/qwen.png',
    iconDark: '/icons/providers/dark/qwen.png',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://chat.qwen.ai'],
    allowedHosts: ['chat.qwen.ai'],
    permissionOrigins: ['https://chat.qwen.ai/*', 'https://auth.qwen.ai/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://chat.qwen.ai/*',
      'content-scripts/enter-behavior-qwen-global.js'
    ),
    frameRule: {
      id: 1002,
      urlFilter: 'https://chat.qwen.ai/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'chatglm',
    name: 'Zhipu (China)',
    url: 'https://chatglm.cn/',
    topLevelUrl: 'https://chatglm.cn/',
    icon: '/icons/providers/zhipu.svg',
    iconDark: '/icons/providers/dark/zhipu.svg',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://chatglm.cn'],
    allowedHosts: ['chatglm.cn'],
    permissionOrigins: ['https://chatglm.cn/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://chatglm.cn/*',
      'content-scripts/enter-behavior-chatglm.js'
    ),
    frameRule: {
      id: 1003,
      urlFilter: 'https://chatglm.cn/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'zai-global',
    name: 'Z.ai (Global)',
    url: 'https://chat.z.ai/',
    topLevelUrl: 'https://chat.z.ai/',
    icon: '/icons/providers/zhipu.svg',
    iconDark: '/icons/providers/dark/zhipu.svg',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://chat.z.ai'],
    allowedHosts: ['chat.z.ai'],
    permissionOrigins: ['https://chat.z.ai/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://chat.z.ai/*',
      'content-scripts/enter-behavior-zai-global.js'
    ),
    frameRule: {
      id: 1004,
      urlFilter: 'https://chat.z.ai/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'yuanbao',
    name: '元宝',
    url: YUANBAO_DEFAULT_URL,
    topLevelUrl: YUANBAO_DEFAULT_URL,
    icon: '/icons/providers/yuanbao.png',
    iconDark: '/icons/providers/dark/yuanbao.png',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://yuanbao.tencent.com'],
    allowedHosts: ['yuanbao.tencent.com'],
    permissionOrigins: ['https://yuanbao.tencent.com/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://yuanbao.tencent.com/*',
      'content-scripts/enter-behavior-yuanbao.js'
    ),
    frameRule: null,
    tempChat: {
      url: null,
      normalUrl: YUANBAO_DEFAULT_URL,
      retry: true
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'aistudio',
    name: 'Google AI Studio',
    // Explicit opt-out: AI Studio keeps temporary mode sticky after ?temporary=true.
    url: 'https://aistudio.google.com/prompts/new_chat?temporary=false',
    topLevelUrl: 'https://aistudio.google.com/prompts/new_chat',
    icon: '/icons/providers/aistudio.svg',
    iconDark: '/icons/providers/dark/aistudio.svg',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://aistudio.google.com'],
    allowedHosts: ['aistudio.google.com'],
    permissionOrigins: [
      'https://aistudio.google.com/*',
      'https://alkalimakersuite-pa.clients6.google.com/*'
    ],
    contentScript: createOptionalContentScriptSpec(
      'https://aistudio.google.com/*',
      'content-scripts/enter-behavior-aistudio.js'
    ),
    frameRule: {
      id: 1005,
      urlFilter: 'https://aistudio.google.com/*'
    },
    tempChat: {
      url: 'https://aistudio.google.com/prompts/new_chat?temporary=true',
      normalUrl: 'https://aistudio.google.com/prompts/new_chat?temporary=false',
      retry: false
    },
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'xiaohongshu',
    name: '小红书',
    url: 'https://www.xiaohongshu.com/ai_chat',
    topLevelUrl: 'https://www.xiaohongshu.com/ai_chat',
    icon: '/icons/providers/xiaohongshu.png',
    iconDark: '/icons/providers/dark/xiaohongshu.png',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://www.xiaohongshu.com'],
    allowedHosts: ['www.xiaohongshu.com', 'xiaohongshu.com'],
    permissionOrigins: ['https://www.xiaohongshu.com/*', 'https://xiaohongshu.com/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://www.xiaohongshu.com/*',
      'content-scripts/enter-behavior-xiaohongshu.js'
    ),
    frameRule: {
      id: 1006,
      urlFilter: 'https://www.xiaohongshu.com/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  }),
  freezeDescriptor({
    id: 'muse',
    name: 'Muse',
    url: 'https://muse.ai/',
    topLevelUrl: 'https://muse.ai/',
    icon: '/icons/providers/muse.png',
    iconDark: '/icons/providers/dark/muse.png',
    enabled: true,
    access: 'optional',
    frameOrigins: ['https://muse.ai'],
    allowedHosts: ['muse.ai'],
    permissionOrigins: ['https://muse.ai/*'],
    contentScript: createOptionalContentScriptSpec(
      'https://muse.ai/*',
      'content-scripts/enter-behavior-muse.js'
    ),
    frameRule: {
      id: 1007,
      urlFilter: 'https://muse.ai/*'
    },
    tempChat: null,
    capabilities: DEFAULT_BUILTIN_CAPABILITIES
  })
]);

const builtinRegistry = createProviderRegistry(BUILTIN_PROVIDER_DESCRIPTORS);
let customDescriptors = [];
let extraDescriptors = [];
let activeRegistry = builtinRegistry;

function rebuildActiveRegistry(nextCustom, nextExtra) {
  if (nextCustom.length === 0 && nextExtra.length === 0) {
    return builtinRegistry;
  }
  return createProviderRegistry([
    ...BUILTIN_PROVIDER_DESCRIPTORS,
    ...nextCustom,
    ...nextExtra
  ]);
}

export const defaultProviderRegistry = Object.freeze({
  list() {
    return activeRegistry.list();
  },
  get(id) {
    return activeRegistry.get(id);
  },
  has(id) {
    return activeRegistry.has(id);
  }
});

export function listProviderDescriptors() {
  return activeRegistry.list();
}

export function getProviderDescriptor(id) {
  return activeRegistry.get(id);
}

export function hasProviderDescriptor(id) {
  return activeRegistry.has(id);
}

export function isTemporaryChatSupportedProvider(providerId) {
  return Boolean(getProviderDescriptor(providerId)?.tempChat);
}

export function requiresTemporaryChatActivationRetry(providerId) {
  return Boolean(getProviderDescriptor(providerId)?.tempChat?.retry);
}

export function isUrlDrivenTemporaryChatProvider(providerId) {
  return Boolean(getProviderDescriptor(providerId)?.tempChat?.url);
}

export function getTemporaryChatUrl(providerId) {
  return getProviderDescriptor(providerId)?.tempChat?.url || null;
}

export function getTemporaryChatNormalUrl(providerId) {
  return getProviderDescriptor(providerId)?.tempChat?.normalUrl || null;
}

/**
 * Atomically replaces the custom provider descriptor set in the module-level
 * default registry.
 *
 * @param {object[]} descriptors
 */
export function setCustomProviderDescriptors(descriptors) {
  if (!Array.isArray(descriptors)) {
    throw new Error('Custom provider descriptors must be an array');
  }
  for (const descriptor of descriptors) {
    if (!descriptor || typeof descriptor !== 'object' || descriptor.access !== 'custom') {
      throw new Error(
        'setCustomProviderDescriptors only accepts descriptors with access: "custom"'
      );
    }
  }
  const nextRegistry = rebuildActiveRegistry(descriptors, extraDescriptors);
  const allDescriptors = nextRegistry.list();
  customDescriptors = allDescriptors.slice(
    BUILTIN_PROVIDER_DESCRIPTORS.length,
    BUILTIN_PROVIDER_DESCRIPTORS.length + descriptors.length
  );
  activeRegistry = nextRegistry;
}

/**
 * Merges extra provider descriptors after the built-in and custom descriptors
 * in the module-level default registry.
 *
 * Test-only hook: no shipped product code path may call this function.
 *
 * @param {object[]} descriptors
 */
export function registerExtraProviderDescriptors(descriptors) {
  if (!Array.isArray(descriptors)) {
    throw new Error('Extra provider descriptors must be an array');
  }
  const mergedExtra = [...extraDescriptors, ...descriptors];
  const nextRegistry = rebuildActiveRegistry(customDescriptors, mergedExtra);
  const allDescriptors = nextRegistry.list();
  extraDescriptors = allDescriptors.slice(
    BUILTIN_PROVIDER_DESCRIPTORS.length + customDescriptors.length
  );
  activeRegistry = nextRegistry;
}

/**
 * Removes test-only extra provider descriptors while preserving built-in and
 * hydrated custom descriptors.
 *
 * Test-only hook: no shipped product code path may call this function.
 */
export function resetExtraProviderDescriptors() {
  extraDescriptors = [];
  activeRegistry = rebuildActiveRegistry(customDescriptors, []);
}
