import { test, expect } from '@playwright/test';
import { launchExtension, startFixtureServer } from './extension-harness.js';

const HARDCODED_PRECONNECT_HOSTS = [
  'chatgpt.com',
  'claude.ai',
  'gemini.google.com',
  'grok.com',
  'chat.deepseek.com',
  'www.doubao.com',
];

test.describe('Security embedding exposure and static preconnect regressions (E2E)', () => {
  test.setTimeout(60000);

  let extension;
  let thirdPartyServer;

  test.beforeAll(async () => {
    extension = await launchExtension({ viewport: { width: 1280, height: 800 } });

    // Never include claude in any panel or default config during E2E checks.
    await extension.serviceWorker.evaluate(async () => {
      await chrome.storage.sync.set({
        enabledProviders: ['gemini'],
        providerOrder: ['gemini'],
        multiPanelSlots: [{ providerId: 'gemini' }],
        multiPanelLayout: '1x1',
      });
    });

    thirdPartyServer = await startFixtureServer((req, res) => {
      const url = new URL(req.url || '/', `http://${req.headers.host}`);
      const frameSrc = url.searchParams.get('frame') || '';
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        Connection: 'close',
      });
      res.end(`<!doctype html>
        <html>
          <head><title>Third-Party Attacker Fixture</title></head>
          <body>
            <h1>Third-party site</h1>
            <iframe id="framed-mp" src="${frameSrc.replaceAll('"', '&quot;')}"></iframe>
          </body>
        </html>`);
    });
  });

  test.afterAll(async () => {
    try {
      await extension?.close();
    } finally {
      await thirdPartyServer?.close();
    }
  });

  test('blocks third-party framing of multi-panel.html and blocks fingerprinting fetches', async ({}, testInfo) => {
    const multiPanelUrl = extension.extensionUrl('multi-panel/multi-panel.html');
    const versionInfoUrl = extension.extensionUrl('data/version-info.json');
    const localeUrl = extension.extensionUrl('_locales/en/messages.json');

    const page = await extension.context.newPage();

    await page.goto(
      `http://127.0.0.1:${thirdPartyServer.port}/?frame=${encodeURIComponent(multiPanelUrl)}`
    );

    // Chromium blocks non-web-accessible chrome-extension:// subframes to chrome-error://.
    await expect
      .poll(async () => {
        const handle = await page.locator('#framed-mp').elementHandle();
        const frame = await handle?.contentFrame();
        return frame?.url() || '';
      })
      .toMatch(/^chrome-error:/);

    // No workspace controls or provider iframes are rendered inside the blocked iframe.
    const framed = page.frameLocator('#framed-mp');
    await expect(framed.locator('#app')).toHaveCount(0);
    await expect(framed.locator('#panel-grid')).toHaveCount(0);
    await expect(framed.locator('#unified-input')).toHaveCount(0);

    // Third-party websites must also fail when probing extension files for fingerprinting.
    const probeResults = await page.evaluate(async (urls) => {
      const results = [];
      for (const targetUrl of urls) {
        try {
          const response = await fetch(targetUrl);
          results.push({ url: targetUrl, ok: response.ok, status: response.status });
        } catch (error) {
          results.push({ url: targetUrl, ok: false, error: String(error?.message || error) });
        }
      }
      return results;
    }, [multiPanelUrl, versionInfoUrl, localeUrl]);

    for (const probe of probeResults) {
      expect(probe.ok, `${probe.url} should not be fetchable from third-party origin`).toBe(false);
    }

    await page.screenshot({
      path: testInfo.outputPath('third-party-framing-blocked.png'),
      fullPage: true,
    });
    await page.close();
  });

  test('defense-in-depth top-frame guard stops multi-panel.js from booting inside a same-origin iframe', async () => {
    const pageErrors = [];
    const optionsPage = await extension.context.newPage();
    optionsPage.on('pageerror', (error) => pageErrors.push(error.message));

    await optionsPage.goto(extension.extensionUrl('options/options.html'));
    await optionsPage.waitForSelector('body');

    const multiPanelUrl = extension.extensionUrl('multi-panel/multi-panel.html');
    await optionsPage.evaluate((url) => {
      const iframe = document.createElement('iframe');
      iframe.id = 'same-origin-framed-mp';
      iframe.src = url;
      document.body.appendChild(iframe);
    }, multiPanelUrl);

    const frameLocator = optionsPage.frameLocator('#same-origin-framed-mp');
    await expect
      .poll(async () => {
        const frameHandle = await optionsPage.locator('#same-origin-framed-mp').elementHandle();
        const frame = await frameHandle?.contentFrame();
        if (!frame) return null;
        return frame
          .evaluate(() => ({
            blocked: document.documentElement.getAttribute('data-panelize-framed-blocked'),
            hasApp: Boolean(document.getElementById('app')),
            panelIframes: document.querySelectorAll('#panel-grid iframe').length,
          }))
          .catch(() => null);
      })
      .toEqual({
        blocked: 'true',
        hasApp: false,
        panelIframes: 0,
      });

    await expect(frameLocator.locator('#app')).toHaveCount(0);
    await expect(frameLocator.locator('#unified-input')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
    await optionsPage.close();
  });

  test('top-level multi-panel and options work cleanly with zero static preconnect or dns-prefetch hints', async ({}, testInfo) => {
    const pageErrors = [];
    const consoleErrors = [];
    const seenExternalHosts = new Set();

    // Stub only the enabled safe provider (gemini) and the options page's
    // non-store GitHub release check; never touch claude.ai.
    await extension.context.route('https://gemini.google.com/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>Gemini Stub</title><body><p id="stub">Gemini Stub</p></body>',
      })
    );
    await extension.context.route('https://api.github.com/repos/Manho/Panelize/releases/latest', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          tag_name: 'v2.4.4',
          html_url: 'https://github.com/Manho/Panelize/releases/tag/v2.4.4',
          assets: [],
        }),
      })
    );

    const mpPage = await extension.context.newPage();
    mpPage.on('pageerror', (error) => pageErrors.push(error.message));
    mpPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    mpPage.on('request', (request) => {
      try {
        const parsed = new URL(request.url());
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          seenExternalHosts.add(parsed.hostname);
        }
      } catch {
        // Ignore malformed URLs
      }
    });

    await mpPage.goto(extension.extensionUrl('multi-panel/multi-panel.html'));
    await expect(mpPage.locator('#app')).toBeVisible();
    await expect(mpPage.locator('#unified-input')).toBeVisible();
    await expect(mpPage.locator('#panel-grid iframe')).toHaveCount(1);

    const workspaceState = await mpPage.evaluate(() => ({
      blockedAttr: document.documentElement.getAttribute('data-panelize-framed-blocked'),
      preconnectCount: document.querySelectorAll('link[rel="preconnect"]').length,
      dnsPrefetchCount: document.querySelectorAll('link[rel="dns-prefetch"]').length,
    }));

    expect(workspaceState).toEqual({
      blockedAttr: null,
      preconnectCount: 0,
      dnsPrefetchCount: 0,
    });

    for (const disabledHost of HARDCODED_PRECONNECT_HOSTS.filter((h) => h !== 'gemini.google.com')) {
      expect(seenExternalHosts.has(disabledHost), `unexpected request to ${disabledHost}`).toBe(false);
    }

    await mpPage.screenshot({
      path: testInfo.outputPath('multi-panel-top-level-desktop.png'),
      fullPage: true,
    });

    // Verify reload + mobile viewport keep top-level workspace healthy
    await mpPage.setViewportSize({ width: 390, height: 844 });
    await mpPage.reload();
    await expect(mpPage.locator('#app')).toBeVisible();
    await expect(mpPage.locator('#panel-grid iframe')).toHaveCount(1);
    await mpPage.screenshot({
      path: testInfo.outputPath('multi-panel-top-level-mobile.png'),
      fullPage: true,
    });

    // Verify options page internal extension fetches (locales, version-info, prompt libraries)
    // still succeed with zero web_accessible_resources entries.
    const optionsPage = await extension.context.newPage();
    optionsPage.on('pageerror', (error) => pageErrors.push(error.message));
    optionsPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    await optionsPage.goto(extension.extensionUrl('options/options.html'));
    await expect(optionsPage.locator('#version')).toBeVisible();

    const internalFetches = await optionsPage.evaluate(async () => {
      const paths = [
        '_locales/en/messages.json',
        'data/version-info.json',
        'data/prompt-libraries/default-prompts.json',
        'data/prompt-libraries/custom-prompt-template.json',
        'data/prompt-libraries/guide.en.html',
      ];
      const out = [];
      for (const relPath of paths) {
        const res = await fetch(chrome.runtime.getURL(relPath));
        out.push({ relPath, ok: res.ok, status: res.status });
      }
      return out;
    });
    for (const item of internalFetches) {
      expect(item.ok, `extension page must still load ${item.relPath}`).toBe(true);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await optionsPage.close();
    await mpPage.close();
  });
});
