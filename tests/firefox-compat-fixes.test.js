import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getExtensionInitiatorDomain,
  isExtensionOrigin,
  isFirefoxExtension,
  normalizePermissionOrigin,
  normalizePermissionOrigins
} from '../modules/browser-env.js';
import { getExtensionPartitionKey } from '../modules/embedded-frame-cookies.js';
import {
  getMissingFirefoxHostPermissions,
  getRequiredProviderHostOrigins,
  requestFirefoxHostPermissions
} from '../modules/firefox-permissions.js';
import { renderSafeLocalizedHtml } from '../modules/i18n.js';
import {
  hasOptionalProviderPermission,
  requestOptionalProviderPermission,
  syncOptionalProviderAccess
} from '../modules/optional-provider-access.js';
import {
  setCustomProviderDescriptors,
  validateProviderDescriptor
} from '../modules/provider-registry.js';
import { openBrowserShortcutSettings } from '../modules/shortcut-settings.js';
import {
  TAB_CAPTURE_ERRORS,
  TabCaptureError,
  createVisibleTabSource,
  isCapturePermissionError
} from '../modules/tab-capture.js';
import {
  getReleaseAssetName,
  getReleaseTarget
} from '../modules/version-checker.js';

const MOZ_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const GECKO_ID = 'panelize@panelize.dev';

describe('Firefox verified Gecko defects & cross-browser compatibility', () => {
  const originalRuntimeId = chrome.runtime.id;
  const originalGetURL = chrome.runtime.getURL;
  const originalGetManifest = chrome.runtime.getManifest;
  const originalPermissions = chrome.permissions;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    chrome.runtime.id = originalRuntimeId;
    chrome.runtime.getURL = originalGetURL;
    chrome.runtime.getManifest = originalGetManifest;
    chrome.permissions = originalPermissions;
    setCustomProviderDescriptors([]);
    vi.restoreAllMocks();
  });

  describe('Defect #2: Firefox captureVisibleTab Missing activeTab permission', () => {
    it('classifies Firefox Missing activeTab permission error as permission error', async () => {
      expect(isCapturePermissionError(new Error('Missing activeTab permission'))).toBe(true);

      const source = createVisibleTabSource({
        tabs: {
          captureVisibleTab: vi.fn(async () => {
            throw new Error('Missing activeTab permission');
          })
        },
        throttle: { wait: vi.fn(async () => {}), defer: vi.fn() },
        decode: vi.fn()
      });

      const caught = await source.grab().catch((err) => err);
      expect(caught).toBeInstanceOf(TabCaptureError);
      expect(caught.code).toBe(TAB_CAPTURE_ERRORS.PERMISSION);
    });
  });

  describe('Defect #3: Port-included localhost/LAN permission normalization on Firefox', () => {
    it('strips explicit ports on Firefox while preserving exact ports on Chrome', () => {
      expect(normalizePermissionOrigin('http://localhost:11434/*', { isFirefox: true })).toBe(
        'http://localhost/*'
      );
      expect(normalizePermissionOrigin('http://127.0.0.1:8080/*', { isFirefox: true })).toBe(
        'http://127.0.0.1/*'
      );
      expect(normalizePermissionOrigin('https://[::1]:8443/*', { isFirefox: true })).toBe(
        'https://[::1]/*'
      );
      expect(
        normalizePermissionOrigins(
          ['http://localhost:11434/*', 'http://localhost:3000/*', 'https://example.com/*'],
          { isFirefox: true }
        )
      ).toEqual(['http://localhost/*', 'https://example.com/*']);

      // Chrome keeps ports unchanged
      expect(normalizePermissionOrigin('http://localhost:11434/*', { isFirefox: false })).toBe(
        'http://localhost:11434/*'
      );
    });

    it('normalizes custom localhost provider origins before permissions.contains/request on Firefox', async () => {
      chrome.runtime.id = GECKO_ID;
      chrome.runtime.getURL = vi.fn((p = '') => `moz-extension://${MOZ_UUID}/${p}`);
      chrome.permissions = {
        contains: vi.fn(async ({ origins }) => origins.includes('http://localhost/*')),
        request: vi.fn(async () => true)
      };

      setCustomProviderDescriptors([
        {
          id: 'custom-1234567890',
          name: 'Local Ollama UI',
          url: 'http://localhost:11434/',
          topLevelUrl: 'http://localhost:11434/',
          icon: '/icons/providers/custom.svg',
          iconDark: '/icons/providers/dark/custom.svg',
          enabled: true,
          access: 'custom',
          frameOrigins: ['http://localhost:11434'],
          allowedHosts: [],
          permissionOrigins: ['http://localhost:11434/*'],
          contentScript: {
            matches: ['http://localhost:11434/*'],
            js: ['content-scripts/custom-provider-driver.js']
          },
          frameRule: {
            id: 10001,
            urlFilter: '|http://localhost:11434/'
          },
          tempChat: null,
          capabilities: {
            imageUpload: true,
            inPageNewChat: false,
            snapshotStitch: true
          }
        }
      ]);

      await expect(hasOptionalProviderPermission('custom-1234567890')).resolves.toBe(true);
      expect(chrome.permissions.contains).toHaveBeenCalledWith({
        origins: ['http://localhost/*']
      });

      await expect(requestOptionalProviderPermission('custom-1234567890')).resolves.toBe(true);
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        origins: ['http://localhost/*']
      });

      // Also verify scripting.registerContentScripts strips :port from custom match patterns on Firefox
      const origScripting = chrome.scripting;
      const origDnr = chrome.declarativeNetRequest;
      try {
        chrome.scripting = {
          getRegisteredContentScripts: vi.fn(async () => []),
          registerContentScripts: vi.fn(async () => {}),
          unregisterContentScripts: vi.fn(async () => {})
        };
        chrome.declarativeNetRequest = {
          getDynamicRules: vi.fn(async () => []),
          updateDynamicRules: vi.fn(async () => {}),
          getEnabledRulesets: vi.fn(async () => []),
          updateEnabledRulesets: vi.fn(async () => {})
        };
        await syncOptionalProviderAccess(['custom-1234567890']);
        expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
          expect.objectContaining({
            id: 'custom-1234567890-scripts',
            matches: ['http://localhost/*']
          })
        ]);
      } finally {
        chrome.scripting = origScripting;
        chrome.declarativeNetRequest = origDnr;
      }
    });
  });

  describe('Defect #4: Firefox shortcut settings & release asset detection', () => {
    it('calls browser.commands.openShortcutSettings on Firefox without chrome://extensions/shortcuts', async () => {
      const openShortcutSettings = vi.fn(async () => {});
      const tabsCreate = vi.fn();

      await openBrowserShortcutSettings({
        extensionApi: { tabs: { create: tabsCreate } },
        browserApi: { commands: { openShortcutSettings } },
        navigatorLike: { userAgent: 'Mozilla/5.0 Gecko/20100101 Firefox/153.0' }
      });

      expect(openShortcutSettings).toHaveBeenCalledTimes(1);
      expect(tabsCreate).not.toHaveBeenCalled();
    });

    it('falls back to chrome:// or edge:// shortcuts URL on Chromium', async () => {
      const tabsCreate = vi.fn(async () => ({ id: 1 }));

      await openBrowserShortcutSettings({
        extensionApi: { tabs: { create: tabsCreate } },
        browserApi: undefined,
        navigatorLike: { userAgent: 'Mozilla/5.0 Chrome/145.0.0.0' }
      });
      expect(tabsCreate).toHaveBeenLastCalledWith({ url: 'chrome://extensions/shortcuts' });

      await openBrowserShortcutSettings({
        extensionApi: { tabs: { create: tabsCreate } },
        browserApi: undefined,
        navigatorLike: { userAgent: 'Mozilla/5.0 Edg/145.0.0.0' }
      });
      expect(tabsCreate).toHaveBeenLastCalledWith({ url: 'edge://extensions/shortcuts' });
    });

    it('selects Firefox .xpi or default .zip release assets from manifest', () => {
      expect(getReleaseTarget({ browser_specific_settings: { gecko: { id: GECKO_ID } } })).toBe(
        'firefox'
      );
      expect(getReleaseTarget({})).toBe('default');
      expect(getReleaseAssetName('2.5.0', 'firefox')).toBe('panelize-2.5.0-firefox.xpi');
      expect(getReleaseAssetName('2.5.0', 'default')).toBe('panelize-2.5.0-release.zip');
    });
  });

  describe('Defect #5: moz-extension:// origins & random UUID initiatorDomains', () => {
    it('returns random moz-extension UUID hostname rather than gecko addon ID', () => {
      chrome.runtime.id = GECKO_ID;
      chrome.runtime.getURL = vi.fn((p = '') => `moz-extension://${MOZ_UUID}/${p}`);

      expect(isFirefoxExtension()).toBe(true);
      expect(getExtensionInitiatorDomain()).toBe(MOZ_UUID);
      expect(getExtensionPartitionKey()).toEqual({ topLevelSite: `moz-extension://${MOZ_UUID}` });
      expect(isExtensionOrigin(`moz-extension://${MOZ_UUID}`)).toBe(true);
      expect(isExtensionOrigin('chrome-extension://abcdefghijklmnop')).toBe(true);
      expect(isExtensionOrigin('https://evil.example')).toBe(false);
    });

    it('accepts moz-extension:// origins in custom API provider descriptor validation', () => {
      const mozOrigin = `moz-extension://${MOZ_UUID}`;
      const errors = validateProviderDescriptor({
        id: 'custom-abcdef1234',
        name: 'Local API',
        url: `${mozOrigin}/api-panel/api-panel.html?providerId=custom-abcdef1234`,
        topLevelUrl: null,
        icon: '/icons/providers/custom.svg',
        iconDark: '/icons/providers/dark/custom.svg',
        enabled: true,
        access: 'custom',
        customKind: 'api',
        frameOrigins: [mozOrigin],
        allowedHosts: [],
        permissionOrigins: ['http://localhost:11434/*'],
        contentScript: null,
        frameRule: null,
        apiOriginRule: { id: 10002, urlFilter: '|http://localhost:11434/' },
        apiConfig: {
          endpointUrl: 'http://localhost:11434/v1/chat/completions',
          apiOrigin: 'http://localhost:11434',
          model: 'llama3',
          hasApiKey: false
        },
        tempChat: null,
        capabilities: {
          imageUpload: true,
          inPageNewChat: true,
          snapshotStitch: true
        }
      });
      expect(errors).toEqual([]);
    });

    it('accepts moz-extension:// top ancestor in grok-cookie-consent and custom-provider-cookie-consent', () => {
      const grokScript = fs.readFileSync(
        path.join(process.cwd(), 'content-scripts/grok-cookie-consent.js'),
        'utf8'
      );
      const customScript = fs.readFileSync(
        path.join(process.cwd(), 'content-scripts/custom-provider-cookie-consent.js'),
        'utf8'
      );

      for (const scriptSource of [grokScript, customScript]) {
        const written = [];
        const docProto = {};
        Object.defineProperty(docProto, 'cookie', {
          configurable: true,
          enumerable: true,
          get() {
            return '';
          },
          set(val) {
            written.push(val);
          }
        });
        const fakeDocument = Object.create(docProto);
        const topObj = {};
        const selfObj = {};
        const sandbox = {
          window: { top: topObj, parent: topObj, self: selfObj },
          document: fakeDocument,
          location: {
            protocol: 'https:',
            ancestorOrigins: [`moz-extension://${MOZ_UUID}`]
          },
          Symbol,
          Object
        };
        vm.runInNewContext(scriptSource, sandbox);
        fakeDocument.cookie = 'OptanonConsent=isGpcEnabled=0; path=/; SameSite=Lax';
        expect(written).toHaveLength(1);
        expect(written[0]).toMatch(/SameSite=None/i);
        expect(written[0]).toMatch(/Secure/i);
      }
    });

    it('falls back cleanly to document.referrer when location.ancestorOrigins is absent (Firefox 140-147) and fails closed otherwise', () => {
      const grokScript = fs.readFileSync(
        path.join(process.cwd(), 'content-scripts/grok-cookie-consent.js'),
        'utf8'
      );
      const customScript = fs.readFileSync(
        path.join(process.cwd(), 'content-scripts/custom-provider-cookie-consent.js'),
        'utf8'
      );

      for (const scriptSource of [grokScript, customScript]) {
        // 1. Firefox 140-147 (no ancestorOrigins) with moz-extension:// referrer -> patches
        const runCase = (referrer) => {
          const written = [];
          const docProto = {};
          Object.defineProperty(docProto, 'cookie', {
            configurable: true,
            enumerable: true,
            get() { return ''; },
            set(val) { written.push(val); }
          });
          const fakeDocument = Object.create(docProto);
          fakeDocument.referrer = referrer;
          const topObj = {};
          const selfObj = {};
          vm.runInNewContext(scriptSource, {
            window: { top: topObj, parent: topObj, self: selfObj },
            document: fakeDocument,
            location: { protocol: 'https:' }, // ancestorOrigins intentionally undefined
            Symbol,
            Object
          });
          fakeDocument.cookie = 'OptanonConsent=isGpcEnabled=0; path=/; SameSite=Lax';
          return written;
        };

        const withExtReferrer = runCase(`moz-extension://${MOZ_UUID}/multi-panel/multi-panel.html`);
        expect(withExtReferrer[0]).toMatch(/SameSite=None/i);

        const withEmptyReferrer = runCase('');
        expect(withEmptyReferrer[0]).toBe('OptanonConsent=isGpcEnabled=0; path=/; SameSite=Lax');

        const withWebReferrer = runCase('https://evil.example/');
        expect(withWebReferrer[0]).toBe('OptanonConsent=isGpcEnabled=0; path=/; SameSite=Lax');
      }
    });
  });

  describe('Firefox first-use host_permissions UX & 10-locale completeness', () => {
    it('detects missing Firefox host permissions and requests them cleanly', async () => {
      chrome.runtime.id = GECKO_ID;
      chrome.runtime.getURL = vi.fn((p = '') => `moz-extension://${MOZ_UUID}/${p}`);
      chrome.permissions = {
        contains: vi.fn(async ({ origins }) => origins.includes('https://chatgpt.com/*')),
        request: vi.fn(async () => true)
      };

      const origins = getRequiredProviderHostOrigins(['chatgpt', 'gemini']);
      expect(origins).toContain('https://chatgpt.com/*');
      expect(origins).toContain('https://gemini.google.com/*');

      const missing = await getMissingFirefoxHostPermissions(['chatgpt', 'gemini']);
      expect(missing.missingProviderIds).toContain('gemini');
      expect(missing.missingOrigins).toContain('https://gemini.google.com/*');
      expect(missing.missingOrigins).not.toContain('https://chatgpt.com/*');

      await expect(requestFirefoxHostPermissions(missing.missingOrigins)).resolves.toBe(true);
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        origins: missing.missingOrigins
      });
    });

    it('provides all 5 Firefox permission banner keys across all 10 locales', () => {
      const locales = ['en', 'zh_CN', 'zh_TW', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'ru'];
      const keys = [
        'firefoxPermissionsBannerTitle',
        'firefoxPermissionsBannerDesc',
        'firefoxPermissionsGrantBtn',
        'firefoxPermissionsDismissBtn',
        'firefoxPermissionsGrantedMsg'
      ];

      for (const locale of locales) {
        const messages = JSON.parse(
          fs.readFileSync(path.join(process.cwd(), '_locales', locale, 'messages.json'), 'utf8')
        );
        for (const key of keys) {
          expect(typeof messages[key]?.message, `${locale}.${key}`).toBe('string');
          expect(messages[key].message.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('Safe DOM localized HTML rendering (zero innerHTML lint warnings)', () => {
    it('preserves allowlisted tags and strips scripts/attributes', () => {
      const el = document.createElement('div');
      renderSafeLocalizedHtml(
        el,
        '<strong>Update!</strong><br><small>v2.5.0</small><img src=x onerror=alert(1)><script>alert(2)</script>'
      );
      expect(el.querySelector('strong')?.textContent).toBe('Update!');
      expect(el.querySelector('br')).not.toBeNull();
      expect(el.querySelector('small')?.textContent).toBe('v2.5.0');
      expect(el.querySelector('img')).toBeNull();
      expect(el.querySelector('script')).toBeNull();
    });
  });
});
