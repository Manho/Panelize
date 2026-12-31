import {
  extractGoogleAccountIndexFromUrl,
  getGeminiTopLevelFallbackUrl,
  normalizeGeminiAccountIndex,
  stripGoogleAccountPathPrefix
} from './gemini-account.js';
import { getGoogleProviderUrl, normalizeGoogleProviderMode } from './google-mode.js';
import { extractApiPanelExtensionOrigin } from './browser-env.js';
import { getProviderDescriptor } from './provider-registry.js';

const QWEN_CN_NON_CONVERSATION_IDS = new Set(['new', 'new-chat', 'guest']);
const QWEN_GLOBAL_NON_CONVERSATION_IDS = new Set(['new-chat', 'new-branch', 'guest']);
const AISTUDIO_NON_CONVERSATION_IDS = new Set(['new_chat', 'new_multiturn', 'new_chunk']);

function parseHttpUrl(url) {
  if (!url || typeof url !== 'string') {
    return null;
  }

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

function parseCustomHttpOrHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Query or fragment keys that carry credentials or an OAuth result. A custom
// web page on its own origin can land on such a URL (an OAuth callback, a
// magic sign-in link); it is never a chat link to copy or open again.
const SENSITIVE_URL_PARAM_KEYS = new Set([
  'access_token',
  'id_token',
  'refresh_token',
  'token',
  'code',
  'api_key',
  'apikey',
  'secret',
  'client_secret',
  'password',
  'username'
]);

function hasSensitiveParams(params) {
  for (const key of params.keys()) {
    if (SENSITIVE_URL_PARAM_KEYS.has(key.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function stripSensitiveParams(params) {
  const keysToDelete = [];
  for (const key of params.keys()) {
    if (SENSITIVE_URL_PARAM_KEYS.has(key.toLowerCase())) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    params.delete(key);
  }
}

/**
 * Strips credentials and sensitive query/fragment parameters from a URL so
 * fallback URLs (including configured Custom Web URLs carrying ?token=...)
 * never leak credentials into Copy, Copy All, or Open in new tab.
 * @param {URL} url
 * @returns {URL}
 */
function sanitizeSensitiveUrl(url) {
  if (!url || !hasSensitiveUrlCredentials(url)) {
    return url;
  }

  const sanitized = new URL(url.toString());
  sanitized.username = '';
  sanitized.password = '';
  stripSensitiveParams(sanitized.searchParams);

  const fragment = sanitized.hash.slice(1);
  if (fragment) {
    const routeQueryStart = fragment.indexOf('?');
    if (routeQueryStart !== -1) {
      const routePrefix = fragment.slice(0, routeQueryStart);
      const routeParams = new URLSearchParams(fragment.slice(routeQueryStart + 1));
      if (hasSensitiveParams(new URLSearchParams(routePrefix))) {
        sanitized.hash = '';
      } else {
        stripSensitiveParams(routeParams);
        const nextQuery = routeParams.toString();
        sanitized.hash = nextQuery
          ? `#${routePrefix}?${nextQuery}`
          : (routePrefix ? `#${routePrefix}` : '');
      }
    } else if (hasSensitiveParams(new URLSearchParams(fragment))) {
      sanitized.hash = '';
    }
  }

  if (hasSensitiveUrlCredentials(sanitized)) {
    sanitized.search = '';
    sanitized.hash = '';
  }

  return sanitized;
}

/**
 * Whether a URL carries credentials: userinfo, or a sensitive key in its
 * query, its fragment (`#access_token=...`) or a hash route's own query
 * (`#/callback?code=...`).
 * @param {URL} url
 * @returns {boolean}
 */
function hasSensitiveUrlCredentials(url) {
  if (url.username || url.password || hasSensitiveParams(url.searchParams)) {
    return true;
  }
  const fragment = url.hash.slice(1);
  if (!fragment) {
    return false;
  }
  const routeQueryStart = fragment.indexOf('?');
  return (
    hasSensitiveParams(new URLSearchParams(fragment)) ||
    (routeQueryStart !== -1 &&
      hasSensitiveParams(new URLSearchParams(fragment.slice(routeQueryStart + 1))))
  );
}

function hasExactCustomProviderOrigin(descriptor, url) {
  return Boolean(descriptor && url && descriptor.frameOrigins.includes(url.origin));
}

function hasAllowedProviderHost(providerId, url) {
  const descriptor = getProviderDescriptor(providerId);
  return Boolean(descriptor && descriptor.allowedHosts.includes(url.hostname));
}

/**
 * Origins a provider's panel can be on while its content script runs there.
 * The Multi-Panel page posts to each one instead of to '*': the browser
 * delivers to the one the frame is on, and to none when the frame has left
 * them, so prompts never reach another site.
 * @param {string} providerId
 * @returns {string[]}
 */
export function getProviderFrameOrigins(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  return descriptor ? [...descriptor.frameOrigins] : [];
}

/**
 * Whether a message origin is one the provider's panel frame can be on. A
 * frame may move between them (ChatGPT redirects between its two origins),
 * so any listed origin is accepted.
 * @param {string} providerId
 * @param {unknown} origin - `MessageEvent.origin`.
 * @returns {boolean}
 */
function isMatchingApiPanelUrl(descriptor, rawUrl) {
  if (!descriptor || typeof rawUrl !== 'string') {
    return false;
  }
  const extensionOrigin = extractApiPanelExtensionOrigin(rawUrl);
  if (!extensionOrigin) {
    return false;
  }
  return descriptor.frameOrigins.includes(extensionOrigin);
}

export function isProviderFrameOrigin(providerId, origin) {
  return (
    typeof origin === 'string' &&
    origin !== 'null' &&
    getProviderFrameOrigins(providerId).includes(origin)
  );
}

/**
 * Finds the panel a window message came from. It must come from a panel's
 * frame window and from an origin that panel's provider page can be on, so
 * a frame that navigated elsewhere is not trusted.
 * @param {Array<{providerId: string, iframe?: HTMLIFrameElement}>} panels
 * @param {MessageEvent} event
 * @returns {object | null} The sending panel, or null.
 */
export function findMessageSourcePanel(panels, event) {
  if (!event?.source || !Array.isArray(panels)) {
    return null;
  }
  const panel = panels.find((candidate) => candidate?.iframe?.contentWindow === event.source);
  return panel && isProviderFrameOrigin(panel.providerId, event.origin) ? panel : null;
}

export function isProviderAllowedUrl(providerId, rawUrl) {
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom') {
    if (descriptor.customKind === 'api') {
      return isMatchingApiPanelUrl(descriptor, rawUrl);
    }
    const url = parseCustomHttpOrHttpsUrl(rawUrl);
    return hasExactCustomProviderOrigin(descriptor, url);
  }

  const url = parseHttpUrl(rawUrl);
  return Boolean(url && hasAllowedProviderHost(providerId, url));
}

function isGenericPath(url, paths) {
  return paths.includes(url.pathname);
}

export function getProviderFallbackUrl(provider, providerMode = null, options = {}) {
  if (!provider) {
    return '';
  }

  if (provider.id === 'google') {
    return getGoogleProviderUrl(normalizeGoogleProviderMode(providerMode));
  }

  if (provider.id === 'gemini') {
    const accountIndex = normalizeGeminiAccountIndex(options?.geminiAccountIndex);
    if (accountIndex !== null) {
      return getGeminiTopLevelFallbackUrl(accountIndex);
    }
  }

  const descriptor = getProviderDescriptor(provider.id);
  if (descriptor?.access === 'custom') {
    if (descriptor.customKind === 'api') {
      return '';
    }
    const candidates = [
      provider.topLevelUrl,
      provider.url,
      descriptor.topLevelUrl,
      descriptor.url
    ];
    for (const candidate of candidates) {
      const parsed = parseCustomHttpOrHttpsUrl(candidate);
      if (hasExactCustomProviderOrigin(descriptor, parsed)) {
        return sanitizeSensitiveUrl(parsed).toString();
      }
    }
    return '';
  }

  // Fail closed when a custom provider descriptor has been deleted/unregistered.
  if (
    !descriptor &&
    (provider.access === 'custom' || /^custom-[0-9a-f]{10}$/.test(String(provider.id || '')))
  ) {
    return '';
  }

  const fallback = provider.topLevelUrl || provider.url || '';
  if (!fallback) {
    return '';
  }
  const parsedFallback = parseCustomHttpOrHttpsUrl(fallback);
  if (parsedFallback) {
    return hasSensitiveUrlCredentials(parsedFallback)
      ? sanitizeSensitiveUrl(parsedFallback).toString()
      : fallback;
  }
  return '';
}

export function isProviderCurrentUrl(providerId, rawUrl) {
  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom') {
    if (descriptor.customKind === 'api') {
      return false;
    }
    const url = parseCustomHttpOrHttpsUrl(rawUrl);
    return hasExactCustomProviderOrigin(descriptor, url) && !hasSensitiveUrlCredentials(url);
  }

  const url = parseHttpUrl(rawUrl);
  if (!url || !hasAllowedProviderHost(providerId, url) || hasSensitiveUrlCredentials(url)) {
    return false;
  }

  switch (providerId) {
    case 'chatgpt':
      return url.pathname.startsWith('/c/') && url.searchParams.get('temporary-chat') !== 'true';
    case 'claude':
      return url.pathname.startsWith('/chat/') && !url.searchParams.has('incognito');
    case 'gemini': {
      const geminiPath = stripGoogleAccountPathPrefix(url.pathname);
      return geminiPath.startsWith('/app/') && geminiPath !== '/app/';
    }
    case 'grok':
      return (url.pathname.startsWith('/c/') || url.pathname.startsWith('/chat/')) && url.hash !== '#private';
    case 'deepseek':
      return url.pathname.startsWith('/a/chat/s/') || url.pathname.startsWith('/chat/');
    case 'kimi':
      return url.pathname.startsWith('/chat/');
    case 'google':
      return isGenericPath(url, ['/', '/webhp', '/search']);
    case 'doubao':
      return url.pathname.startsWith('/chat/') && url.pathname !== '/chat/';
    case 'qwen-cn': {
      const conversationMatch = url.pathname.match(/^\/chat\/([^/]+)\/?$/);
      return Boolean(
        conversationMatch &&
        !QWEN_CN_NON_CONVERSATION_IDS.has(conversationMatch[1].toLowerCase())
      );
    }
    case 'qwen-global': {
      const conversationMatch = url.pathname.match(/^\/c\/([^/]+)\/?$/);
      return Boolean(
        conversationMatch &&
        !QWEN_GLOBAL_NON_CONVERSATION_IDS.has(conversationMatch[1])
      );
    }
    case 'chatglm':
      return (
        (url.pathname === '/main/alltoolsdetail' && Boolean(url.searchParams.get('cid'))) ||
        /^\/chat\/[^/]+\/[^/]+\/?$/.test(url.pathname)
      );
    case 'zai-global':
      return /^\/c\/[^/]+\/?$/.test(url.pathname);
    case 'yuanbao':
      return (
        /^\/chat\/[^/]+\/[^/]+\/?$/.test(url.pathname) &&
        url.searchParams.get('chatMode') !== 'temp'
      );
    case 'aistudio': {
      const promptMatch = url.pathname.match(/^\/prompts\/([^/]+)\/?$/);
      return Boolean(
        promptMatch &&
        !AISTUDIO_NON_CONVERSATION_IDS.has(promptMatch[1]) &&
        url.searchParams.get('temporary') !== 'true'
      );
    }
    default:
      return false;
  }
}

export function getProviderOpenUrl(provider, reportedUrl = null, providerMode = null, options = {}) {
  if (provider && isProviderCurrentUrl(provider.id, reportedUrl)) {
    return new URL(reportedUrl).toString();
  }

  if (provider?.id === 'gemini') {
    const parsedReported = parseHttpUrl(reportedUrl);
    const reportedAccountIndex =
      parsedReported && hasAllowedProviderHost('gemini', parsedReported)
        ? extractGoogleAccountIndexFromUrl(reportedUrl)
        : null;
    const effectiveAccountIndex =
      reportedAccountIndex ?? normalizeGeminiAccountIndex(options?.geminiAccountIndex);
    if (effectiveAccountIndex !== null) {
      return getGeminiTopLevelFallbackUrl(effectiveAccountIndex);
    }
  }

  return getProviderFallbackUrl(provider, providerMode, options);
}

/**
 * Plain-text list of panel links, one `Name: url` line per panel, so each
 * link stays clickable when pasted into notes, chat or email. Panels that
 * share a provider name are told apart by their account label when those
 * labels differ, otherwise by their order (`ChatGPT #2`).
 * @param {Array<{name: string, accountLabel?: string | null, url: string}>} entries
 * @returns {string}
 */
export function formatPanelLinksText(entries) {
  const groups = new Map();
  for (const entry of entries) {
    if (!groups.has(entry.name)) {
      groups.set(entry.name, []);
    }
    groups.get(entry.name).push(entry);
  }
  const labels = new Map();
  for (const [name, group] of groups) {
    const accountLabels = group.map((entry) => entry.accountLabel || '');
    const useAccounts = accountLabels.every(Boolean) && new Set(accountLabels).size === group.length;
    group.forEach((entry, index) => {
      if (group.length === 1) {
        labels.set(entry, name);
      } else if (useAccounts) {
        labels.set(entry, `${name} (${entry.accountLabel})`);
      } else {
        labels.set(entry, `${name} #${index + 1}`);
      }
    });
  }
  return entries.map((entry) => `${labels.get(entry)}: ${entry.url}`).join('\n');
}
