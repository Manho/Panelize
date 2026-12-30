/**
 * Detect Microsoft Edge from User-Agent Client Hints or the legacy user agent.
 *
 * @param {Navigator} navigatorLike - Navigator-compatible object.
 * @returns {boolean}
 */
export function isEdgeBrowser(navigatorLike) {
  const uaData = navigatorLike?.userAgentData;
  const isEdgeByBrand = Array.isArray(uaData?.brands) &&
    uaData.brands.some((brand) => /Edge/i.test(brand.brand));
  const isEdgeByAgent = navigatorLike?.userAgent?.includes('Edg/') === true;
  return isEdgeByBrand || isEdgeByAgent;
}

/**
 * Open the browser-native extension shortcut settings UI.
 *
 * Firefox exposes commands.openShortcutSettings() (on `browser.commands` and/or
 * `chrome.commands`), while Chromium browsers require opening their internal
 * shortcuts page in a new tab.
 *
 * @param {object} options
 * @param {object} [options.extensionApi] - WebExtensions API namespace (defaults to chrome).
 * @param {object} [options.browserApi] - Optional Firefox `browser` namespace.
 * @param {Navigator} [options.navigatorLike] - Navigator used for Edge detection.
 * @param {'chrome'|'edge'|undefined} [options.browserOverride] - Optional Chromium target override.
 * @param {(url: string) => unknown} [options.openWindow] - Fallback when tabs.create is unavailable.
 * @returns {Promise<unknown>}
 */
export async function openBrowserShortcutSettings({
  extensionApi = globalThis.chrome,
  browserApi = globalThis.browser,
  navigatorLike = globalThis.navigator,
  browserOverride,
  openWindow
} = {}) {
  const nativeOpenShortcutSettings =
    browserApi?.commands?.openShortcutSettings ||
    extensionApi?.commands?.openShortcutSettings;

  if (
    browserOverride !== 'edge' &&
    browserOverride !== 'chrome' &&
    typeof nativeOpenShortcutSettings === 'function'
  ) {
    const owner =
      typeof browserApi?.commands?.openShortcutSettings === 'function'
        ? browserApi.commands
        : extensionApi.commands;
    return nativeOpenShortcutSettings.call(owner);
  }

  const isEdge = browserOverride === 'edge' ||
    (browserOverride !== 'chrome' && isEdgeBrowser(navigatorLike));
  const url = isEdge ? 'edge://extensions/shortcuts' : 'chrome://extensions/shortcuts';

  try {
    return await extensionApi.tabs.create({ url });
  } catch (error) {
    if (typeof openWindow === 'function') {
      return openWindow(url);
    }
    throw error;
  }
}
