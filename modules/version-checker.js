// T073: Version Check Module
// Checks for updates by comparing manifest version with GitHub

import { t } from './i18n.js';
import { compareVersions } from './version-utils.js';

const GITHUB_LATEST_RELEASE_URL = 'https://api.github.com/repos/Manho/Panelize/releases/latest';
const GITHUB_RELEASES_URL = 'https://github.com/Manho/Panelize/releases/latest';
const RELEASE_TARGET_FIREFOX = 'firefox';
const RELEASE_TARGET_DEFAULT = 'default';

/**
 * @typedef {Object} LatestReleaseInfo
 * @property {string} version
 * @property {string} releaseUrl
 * @property {string} downloadUrl
 */

/**
 * @typedef {Object} UpdateCheckResult
 * @property {boolean} updateAvailable
 * @property {string|null} currentVersion
 * @property {string|null} latestVersion
 * @property {string} releaseUrl
 * @property {string} downloadUrl
 * @property {string|null} error
 */

/**
 * Load local manifest version
 * @returns {Promise<Object>} {version, manifest}
 */
export async function loadVersionInfo() {
  try {
    const manifest = chrome.runtime.getManifest();
    return {
      version: manifest.version,
      manifest: manifest
    };
  } catch (error) {
    console.error('Error loading manifest:', error);
    return null;
  }
}

/**
 * Fetch the latest published release from GitHub.
 *
 * @returns {Promise<LatestReleaseInfo|null>} Latest release or null on error.
 */
export async function fetchLatestRelease(releaseTarget = RELEASE_TARGET_DEFAULT) {
  // Network failures and non-2xx responses (including the unauthenticated API's
  // 403 rate limit) are expected and transient. Log them as warnings, since
  // console.error from extension pages shows up on chrome://extensions as an error.
  let isTransientFailure = true;
  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });

    if (!response.ok) {
      throw new Error(`GitHub fetch error: ${response.status}`);
    }
    isTransientFailure = false;

    const release = await response.json();
    const versionMatch = /^v?(\d+\.\d+\.\d+)$/.exec(release.tag_name ?? '');

    if (!versionMatch || typeof release.html_url !== 'string') {
      throw new Error('GitHub release metadata is invalid');
    }

    const version = versionMatch[1];
    const expectedAssetName = getReleaseAssetName(version, releaseTarget);
    const releaseAsset = Array.isArray(release.assets)
      ? release.assets.find(asset => asset?.name === expectedAssetName)
      : null;

    return {
      version,
      releaseUrl: release.html_url,
      downloadUrl: releaseAsset?.browser_download_url || release.html_url
    };
  } catch (error) {
    if (isTransientFailure) {
      console.warn('Error fetching latest GitHub release:', error);
    } else {
      console.error('Error fetching latest GitHub release:', error);
    }
    return null;
  }
}

/**
 * Check if an update is available
 * @returns {Promise<UpdateCheckResult>} Update status.
 */
export async function checkForUpdates() {
  const localInfo = await loadVersionInfo();
  if (!localInfo) {
    return {
      updateAvailable: false,
      currentVersion: null,
      latestVersion: null,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: GITHUB_RELEASES_URL,
      error: t('errVersionInfoFailed')
    };
  }

  const releaseTarget = getReleaseTarget(localInfo.manifest);
  const latestRelease = await fetchLatestRelease(releaseTarget);
  if (!latestRelease) {
    return {
      updateAvailable: false,
      currentVersion: localInfo.version,
      latestVersion: null,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: GITHUB_RELEASES_URL,
      error: t('msgCheckUpdatesFailed')
    };
  }

  const comparison = compareVersions(localInfo.version, latestRelease.version);
  const updateAvailable = comparison < 0;

  return {
    updateAvailable,
    currentVersion: localInfo.version,
    latestVersion: latestRelease.version,
    releaseUrl: latestRelease.releaseUrl,
    downloadUrl: latestRelease.downloadUrl,
    error: null
  };
}

/**
 * Get the latest releases page URL.
 *
 * @returns {string} GitHub releases URL.
 */
export function getReleasesUrl() {
  return GITHUB_RELEASES_URL;
}

/**
 * Detect which published package is compatible with the installed manifest.
 *
 * @param {Object} manifest Installed extension manifest.
 * @returns {'firefox'|'default'} Release target.
 */
export function getReleaseTarget(manifest) {
  return manifest?.browser_specific_settings?.gecko
    ? RELEASE_TARGET_FIREFOX
    : RELEASE_TARGET_DEFAULT;
}

/**
 * Build the expected GitHub Release asset name for a browser target.
 *
 * @param {string} version Release version.
 * @param {'firefox'|'default'} [releaseTarget] Release target.
 * @returns {string} Expected asset filename.
 */
export function getReleaseAssetName(version, releaseTarget = RELEASE_TARGET_DEFAULT) {
  if (releaseTarget === RELEASE_TARGET_FIREFOX) {
    return `panelize-${version}-firefox.xpi`;
  }
  return `panelize-${version}-release.zip`;
}
