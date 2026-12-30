/**
 * Firefox MV3 first-use `host_permissions` detection and user-gesture grant helpers.
 *
 * Unlike Chrome Web Store installs, Firefox MV3 add-ons installed from AMO do
 * not auto-grant `host_permissions`. Without granted `host_permissions`, Gecko
 * disables first-party cookie exemption for embedded frames and DNR header
 * rules cannot act on target origins.
 */

import { isFirefoxExtension, normalizePermissionOrigins } from './browser-env.js';
import { getProviderDescriptor } from './provider-registry.js';

/**
 * Derive deduplicated, port-stripped Firefox host permission patterns for a
 * list of provider IDs.
 *
 * @param {string[]} providerIds
 * @returns {string[]}
 */
export function getRequiredProviderHostOrigins(providerIds) {
  if (!Array.isArray(providerIds) || providerIds.length === 0) {
    return [];
  }

  const rawOrigins = [];
  for (const providerId of providerIds) {
    const descriptor = getProviderDescriptor(providerId);
    if (!descriptor) {
      continue;
    }
    if (descriptor.access === 'custom' && descriptor.customKind === 'api') {
      continue;
    }
    if (Array.isArray(descriptor.permissionOrigins) && descriptor.permissionOrigins.length > 0) {
      rawOrigins.push(...descriptor.permissionOrigins);
      continue;
    }
    for (const frameOrigin of Array.isArray(descriptor.frameOrigins) ? descriptor.frameOrigins : []) {
      if (typeof frameOrigin === 'string' && /^https?:\/\//i.test(frameOrigin)) {
        rawOrigins.push(`${frameOrigin}/*`);
      }
    }
  }

  return normalizePermissionOrigins(rawOrigins, { isFirefox: true });
}

/**
 * Inspect which of `providerIds` are missing Firefox `host_permissions`.
 * Returns empty lists immediately on non-Firefox browsers.
 *
 * @param {string[]} providerIds
 * @returns {Promise<{ missingOrigins: string[], missingProviderIds: string[] }>}
 */
export async function getMissingFirefoxHostPermissions(providerIds) {
  if (
    !isFirefoxExtension() ||
    !Array.isArray(providerIds) ||
    providerIds.length === 0 ||
    typeof chrome === 'undefined' ||
    typeof chrome.permissions?.contains !== 'function'
  ) {
    return { missingOrigins: [], missingProviderIds: [] };
  }

  const missingOriginSet = new Set();
  const missingProviderIds = [];

  const uniqueProviderIds = [...new Set(providerIds.filter((id) => typeof id === 'string' && id.length > 0))];

  await Promise.all(
    uniqueProviderIds.map(async (providerId) => {
      const origins = getRequiredProviderHostOrigins([providerId]);
      if (origins.length === 0) {
        return;
      }
      const perOriginChecks = await Promise.all(
        origins.map(async (origin) => {
          try {
            const granted = Boolean(await chrome.permissions.contains({ origins: [origin] }));
            return { origin, granted };
          } catch {
            return { origin, granted: false };
          }
        })
      );
      const missingForProvider = perOriginChecks.filter((item) => !item.granted);
      if (missingForProvider.length > 0) {
        missingProviderIds.push(providerId);
        for (const { origin } of missingForProvider) {
          missingOriginSet.add(origin);
        }
      }
    })
  );

  return {
    missingOrigins: [...missingOriginSet],
    missingProviderIds
  };
}

/**
 * Request Firefox `host_permissions` synchronously inside a user input handler.
 * Must be called directly from a click handler before any `await`.
 *
 * @param {string[]} origins
 * @returns {Promise<boolean>}
 */
export function requestFirefoxHostPermissions(origins) {
  const normalized = normalizePermissionOrigins(origins, { isFirefox: true });
  if (
    normalized.length === 0 ||
    typeof chrome === 'undefined' ||
    typeof chrome.permissions?.request !== 'function'
  ) {
    return Promise.resolve(false);
  }
  return Promise.resolve(chrome.permissions.request({ origins: normalized })).then(Boolean);
}
