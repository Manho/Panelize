/**
 * Cross-browser runtime detection and normalization helpers for Chrome MV3 and
 * Firefox MV3. Keep this module lightweight and free of side effects.
 */

const EXTENSION_ORIGIN_PATTERN = /^(?:chrome|moz)-extension:\/\/[a-z0-9_-]+$/i;
export const EXTENSION_ORIGIN_URL_PREFIX = /^((?:chrome|moz)-extension:\/\/[a-z0-9_-]+)(?:\/|$)/i;
const API_PANEL_URL_PATTERN = /^((?:chrome|moz)-extension:\/\/[a-z0-9_-]+)\/api-panel\/api-panel\.html(?:\?[^#]*)?$/i;

/**
 * Extract the extension origin (`chrome-extension://<id>` or `moz-extension://<uuid>`)
 * from a URL string, or null if it is not an extension URL.
 *
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function extractExtensionOriginFromUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return null;
  }
  const match = EXTENSION_ORIGIN_URL_PREFIX.exec(rawUrl.trim());
  return match ? match[1] : null;
}

/**
 * Extract the extension origin from a Panelize `api-panel/api-panel.html` URL
 * (supporting both `chrome-extension://` and `moz-extension://`), or null.
 *
 * @param {unknown} rawUrl
 * @returns {string | null}
 */
export function extractApiPanelExtensionOrigin(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return null;
  }
  const match = API_PANEL_URL_PATTERN.exec(rawUrl);
  return match ? match[1] : null;
}

/**
 * Detect whether the extension is currently running inside Firefox/Gecko.
 * Checks runtime URL protocol first (most reliable across content scripts,
 * event pages, and extension pages), then manifest gecko metadata.
 *
 * @returns {boolean}
 */
export function isFirefoxExtension() {
  if (typeof chrome !== 'undefined') {
    try {
      if (typeof chrome.runtime?.getURL === 'function') {
        const baseUrl = chrome.runtime.getURL('');
        if (typeof baseUrl === 'string' && baseUrl.startsWith('moz-extension://')) {
          return true;
        }
      }
    } catch {
      // Ignore runtime.getURL failures in partial test environments
    }

    try {
      if (typeof chrome.runtime?.getManifest === 'function') {
        const manifest = chrome.runtime.getManifest();
        if (manifest?.browser_specific_settings?.gecko) {
          return true;
        }
      }
    } catch {
      // Ignore runtime.getManifest failures in partial test environments
    }
  }

  return false;
}

/**
 * Returns the extension's own origin (e.g. `chrome-extension://<id>` or
 * `moz-extension://<uuid>`), or null when unavailable.
 *
 * @returns {string | null}
 */
export function getExtensionOrigin() {
  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.getURL === 'function') {
    try {
      const baseUrl = chrome.runtime.getURL('');
      if (typeof baseUrl === 'string') {
        const origin = baseUrl.replace(/\/+$/, '');
        if (EXTENSION_ORIGIN_PATTERN.test(origin)) {
          return origin;
        }
      }
    } catch {
      // Fall through
    }
  }

  if (
    typeof chrome !== 'undefined' &&
    typeof chrome.runtime?.id === 'string' &&
    /^[a-z0-9_-]+$/i.test(chrome.runtime.id)
  ) {
    return `chrome-extension://${chrome.runtime.id}`;
  }

  return null;
}

/**
 * Returns the hostname to use in declarativeNetRequest `initiatorDomains`.
 *
 * On Firefox, `chrome.runtime.id` is the gecko addon ID (`panelize@panelize.dev`),
 * which DNR rejects or fails to match; `new URL(chrome.runtime.getURL('')).hostname`
 * yields the real random `moz-extension://` UUID.
 *
 * On Chromium, `chrome.runtime.id` equals the extension hostname and is
 * preserved directly for backward compatibility with existing unit test mocks.
 *
 * @returns {string}
 */
export function getExtensionInitiatorDomain() {
  if (typeof chrome === 'undefined') {
    return '';
  }

  if (isFirefoxExtension() && typeof chrome.runtime?.getURL === 'function') {
    try {
      const parsed = new URL(chrome.runtime.getURL(''));
      if (parsed.hostname) {
        return parsed.hostname;
      }
    } catch {
      // Fall through
    }
  }

  if (typeof chrome.runtime?.id === 'string' && chrome.runtime.id.length > 0) {
    return chrome.runtime.id;
  }

  if (typeof chrome.runtime?.getURL === 'function') {
    try {
      const parsed = new URL(chrome.runtime.getURL(''));
      if (parsed.hostname) {
        return parsed.hostname;
      }
    } catch {
      // Ignore invalid URL
    }
  }

  return '';
}

/**
 * Returns true if `origin` is a valid Chrome or Firefox extension origin.
 *
 * @param {unknown} origin
 * @returns {boolean}
 */
export function isExtensionOrigin(origin) {
  return typeof origin === 'string' && EXTENSION_ORIGIN_PATTERN.test(origin);
}

/**
 * Normalize an origin match pattern for `permissions.contains` / `permissions.request`.
 *
 * In Firefox, `permissions.contains({ origins: ['http://localhost:11434/*'] })`
 * always returns `false` even when `http://localhost/*` is granted, because
 * Firefox match patterns disallow explicit ports. Strip `:port` on Firefox so
 * `http://localhost:11434/*` becomes `http://localhost/*`.
 *
 * On Chrome/Chromium, the pattern is returned unchanged.
 *
 * @param {string} pattern
 * @param {{ isFirefox?: boolean }} [options]
 * @returns {string}
 */
export function normalizePermissionOrigin(pattern, { isFirefox = isFirefoxExtension() } = {}) {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    return pattern;
  }
  if (!isFirefox) {
    return pattern;
  }

  // Match scheme://host[:port]/path where host may be wildcard, hostname, IPv4, or [IPv6]
  const match = /^(https?|\*):\/\/(\*|\*\.[a-z0-9.-]+|\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d+)?(\/.*)?$/i.exec(
    pattern.trim()
  );
  if (!match) {
    return pattern;
  }

  const [, scheme, host, pathSuffix = '/*'] = match;
  return `${scheme.toLowerCase()}://${host.toLowerCase()}${pathSuffix}`;
}

/**
 * Deduplicate and normalize an array of origin match patterns for the current browser.
 *
 * @param {string[]} origins
 * @param {{ isFirefox?: boolean }} [options]
 * @returns {string[]}
 */
export function normalizePermissionOrigins(origins, options = {}) {
  if (!Array.isArray(origins)) {
    return [];
  }
  const result = [];
  for (const origin of origins) {
    if (typeof origin !== 'string' || origin.length === 0) {
      continue;
    }
    const normalized = normalizePermissionOrigin(origin, options);
    if (normalized && !result.includes(normalized)) {
      result.push(normalized);
    }
  }
  return result;
}
