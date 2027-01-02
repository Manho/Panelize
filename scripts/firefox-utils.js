import { REQUIRED_EXTENSION_ASSET_PATHS } from './release-utils.js';

export const FIREFOX_GECKO_ID = 'panelize@panelize.dev';
export const FIREFOX_MIN_VERSION = '148.0';
export const FIREFOX_DATA_COLLECTION_PERMISSIONS = Object.freeze({
  required: Object.freeze(['personalCommunications', 'websiteContent'])
});

const FIREFOX_REMOVED_PERMISSIONS = new Set(['cookies']);
const FIREFOX_REMOVED_HOST_PERMISSIONS = new Set([
  '*://api.github.com/*',
  '*://raw.githubusercontent.com/*'
]);

/**
 * Transform Panelize's Chrome MV3 manifest into a Firefox MV3 manifest
 * without mutating the source object or root manifest.json.
 *
 * Key Firefox MV3 adaptations:
 * - background.service_worker -> background.scripts (module event page)
 * - options_page -> options_ui ({ page, open_in_tab: true })
 * - browser_specific_settings.gecko with required data_collection_permissions
 * - removes unused `cookies` permission (Gecko first-party cookie exemption handles
 *   embedded-frame cookies natively) and unused GitHub update-checker host origins
 * - removes unscoped static declarative_net_request ruleset (`bypass_headers`);
 *   Firefox uses MV3 Quad-Locked Session DNR scoped to active Multi-Panel tabs.
 *
 * @param {object} baseManifest
 * @param {object} [options]
 * @param {string} [options.geckoId]
 * @param {string} [options.strictMinVersion]
 * @returns {object}
 */
export function createFirefoxManifest(baseManifest, options = {}) {
  const serviceWorker = baseManifest?.background?.service_worker;
  if (typeof serviceWorker !== 'string' || serviceWorker.trim().length === 0) {
    throw new Error('Firefox manifest transform requires background.service_worker');
  }

  const geckoId = options.geckoId || FIREFOX_GECKO_ID;
  const strictMinVersion = options.strictMinVersion || FIREFOX_MIN_VERSION;

  const manifest = structuredClone(baseManifest);

  manifest.background = {
    scripts: [serviceWorker],
    type: baseManifest.background.type || 'module'
  };

  const optionsPage =
    (typeof manifest.options_page === 'string' && manifest.options_page.trim().length > 0
      ? manifest.options_page
      : manifest.options_ui?.page) || 'options/options.html';
  delete manifest.options_page;
  manifest.options_ui = {
    page: optionsPage,
    open_in_tab: true
  };

  if (Array.isArray(manifest.permissions)) {
    manifest.permissions = manifest.permissions.filter(
      (permission) => !FIREFOX_REMOVED_PERMISSIONS.has(permission)
    );
  }

  if (Array.isArray(manifest.host_permissions)) {
    manifest.host_permissions = manifest.host_permissions.filter(
      (origin) => !FIREFOX_REMOVED_HOST_PERMISSIONS.has(origin)
    );
  }

  manifest.browser_specific_settings = {
    ...(manifest.browser_specific_settings || {}),
    gecko: {
      ...(manifest.browser_specific_settings?.gecko || {}),
      id: geckoId,
      strict_min_version: strictMinVersion,
      data_collection_permissions: {
        required: [...FIREFOX_DATA_COLLECTION_PERMISSIONS.required]
      }
    }
  };

  // Firefox uses runtime MV3 Quad-Locked Session DNR scoped to open Multi-Panel tabs
  // instead of an unscoped global static bypass_headers ruleset.
  delete manifest.declarative_net_request;

  return manifest;
}

/**
 * Collect all relative file paths referenced by a Firefox MV3 manifest.
 *
 * @param {object} manifest
 * @returns {string[]}
 */
export function readFirefoxManifestReferencedPaths(manifest) {
  const requiredPaths = new Set();

  for (const scriptPath of manifest?.background?.scripts ?? []) {
    if (typeof scriptPath === 'string' && scriptPath.length > 0) {
      requiredPaths.add(scriptPath);
    }
  }

  if (typeof manifest?.options_ui?.page === 'string' && manifest.options_ui.page.length > 0) {
    requiredPaths.add(manifest.options_ui.page);
  }

  for (const iconPath of Object.values(manifest?.icons ?? {})) {
    if (typeof iconPath === 'string' && iconPath.length > 0) {
      requiredPaths.add(iconPath);
    }
  }

  for (const iconPath of Object.values(manifest?.action?.default_icon ?? {})) {
    if (typeof iconPath === 'string' && iconPath.length > 0) {
      requiredPaths.add(iconPath);
    }
  }

  for (const contentScript of manifest?.content_scripts ?? []) {
    for (const scriptPath of contentScript.js ?? []) {
      requiredPaths.add(scriptPath);
    }
    for (const cssPath of contentScript.css ?? []) {
      requiredPaths.add(cssPath);
    }
  }

  for (const resourceGroup of manifest?.web_accessible_resources ?? []) {
    for (const resourcePath of resourceGroup.resources ?? []) {
      requiredPaths.add(resourcePath);
    }
  }

  return Array.from(requiredPaths).sort();
}

/**
 * Collect all relative file paths required in a packaged Firefox MV3 build,
 * combining manifest-referenced paths with extension pages and assets that
 * are intentionally not web-accessible (such as multi-panel/multi-panel.html).
 *
 * @param {object} manifest
 * @returns {string[]}
 */
export function readFirefoxRequiredPackagePaths(manifest) {
  const requiredPaths = new Set([
    ...readFirefoxManifestReferencedPaths(manifest),
    ...REQUIRED_EXTENSION_ASSET_PATHS
  ]);

  return Array.from(requiredPaths).sort();
}
