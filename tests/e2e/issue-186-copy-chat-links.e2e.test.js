import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import {
  createPatchedExtensionCopy,
  getTabUrls,
  launchExtension,
  openMultiPanel,
  startFixtureServer,
} from './extension-harness.js';

const PROVIDER_HOSTS = {
  chatgpt: 'chatgpt.com',
  claude: 'claude.ai',
  gemini: 'gemini.google.com',
};

const CUSTOM_API_RECORD = {
  id: 'custom-e186e186e1',
  kind: 'api',
  name: 'Local Llama',
  endpointUrl: 'http://127.0.0.1:9/v1/chat/completions',
  model: 'llama3.3',
  hasApiKey: false,
  frameRuleId: 10186,
  createdAt: 1700000000000,
};

const PANELS = ['chatgpt', 'claude', 'gemini', CUSTOM_API_RECORD.id];
const CHATGPT_CHAT_URL = 'https://chatgpt.com/c/e2e-live-chat-186';
const CLAUDE_CHAT_URL = 'https://claude.ai/chat/0f1e2d3c-4b5a-4c6d-8e7f-a0b1c2d3e4f5';
const GEMINI_CHAT_URL = 'https://gemini.google.com/app/e2e0186muted';

// Mirrors LOAD_GRACE_PERIOD in multi-panel.js: panels keep focus protection
// for this long after their iframe fires `load`.
const LOAD_GRACE_PERIOD_MS = 3000;

const SCREENSHOT_DIR = process.env.PANELIZE_ITEM_186_SCREENSHOT_DIR || '';

function renderProviderPage(providerId) {
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${providerId} fixture</title></head>
<body style="margin:0;font:14px sans-serif;background:#fff">
  <main style="padding:16px">${providerId} home</main>
</body></html>`;
}

/**
 * Issue #186: copy one panel's chat link, copy all panels' links, and open
 * the live chat in a new tab. Provider pages change their URL with their own
 * main-world history.pushState, which the isolated-world content script can
 * only learn about through the Navigation API or by being asked.
 */
test.describe('Issue #186 copy chat links E2E', () => {
  test.setTimeout(60000);

  let extension;
  let extensionCopy;
  let customWebFixture;
  let customWebRecord;
  let page;
  const runtimeErrors = [];

  test.beforeAll(async () => {
    customWebFixture = await startFixtureServer((_request, response) => {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(renderProviderPage('custom-web'));
    });
    const customWebOrigin = `http://127.0.0.1:${customWebFixture.port}`;
    customWebRecord = {
      id: 'custom-e186e186e2',
      kind: 'web',
      name: 'My Very Long Self-Hosted Custom WebUI AI',
      url: `${customWebOrigin}/chat`,
      frameRuleId: 10187,
      createdAt: 1700000000000,
    };
    // Test-only copy: grants the Custom API and Custom Web origins like the user would at add time.
    extensionCopy = await createPatchedExtensionCopy((manifest) => {
      manifest.host_permissions.push('http://127.0.0.1/*', `${customWebOrigin}/*`);
    });
    extension = await launchExtension({
      extensionPath: extensionCopy.extensionPath,
      viewport: { width: 1600, height: 900 },
    });
    for (const [providerId, host] of Object.entries(PROVIDER_HOSTS)) {
      await extension.context.route(`https://${host}/**`, (route) => route.fulfill({
        contentType: 'text/html',
        body: renderProviderPage(providerId),
      }));
    }
    // Only so the test can read the clipboard back; writes use the click's
    // user activation, as the extension has no clipboardWrite permission.
    // CDP cannot grant to the chrome-extension origin, so grant it browser-wide.
    await extension.context.grantPermissions(['clipboard-read']);
    extension.context.on('console', (message) => {
      if (message.type() === 'error' && !isNetworkNoise(message.text())) {
        runtimeErrors.push(`console: ${message.text()}`);
      }
    });
    extension.context.on('weberror', (error) => runtimeErrors.push(`pageerror: ${error.error().message}`));
    await extension.serviceWorker.evaluate(async (records) => {
      await chrome.storage.local.set({ customProviders: records });
    }, [CUSTOM_API_RECORD, customWebRecord]);
  });

  test.afterAll(async () => {
    await extension?.close();
    await extensionCopy?.cleanup();
    await customWebFixture?.close();
  });

  function providerFrame(providerId) {
    const host = PROVIDER_HOSTS[providerId];
    return page.frames().find((frame) => URL.canParse(frame.url()) && new URL(frame.url()).host === host);
  }

  function panel(index) {
    return page.locator('#panel-grid > .panel-item').nth(index);
  }

  async function readClipboard() {
    return page.evaluate(() => navigator.clipboard.readText());
  }

  function isNetworkNoise(text) {
    return /Failed to load resource|net::ERR_/i.test(text);
  }

  test('copies and opens the live chat URLs after a main-world pushState', async () => {
    page = await openMultiPanel(extension, {
      providers: PANELS,
      layout: '1x4',
      enabledProviders: PANELS,
    });

    await expect.poll(() => PANELS.slice(0, 3).every((id) => Boolean(providerFrame(id)))).toBe(true);
    await expect(panel(3)).toHaveAttribute('data-custom-provider', 'true');

    // Web panels get the button right before Open in new tab; the Custom API panel has neither.
    for (const index of [0, 1, 2]) {
      const copyButton = panel(index).locator('.panel-header-right .copy-panel-link-btn');
      await expect(copyButton).toBeVisible();
      await expect(copyButton).toHaveAttribute('aria-label', 'Copy chat link');
      expect(await copyButton.evaluate(
        (button) => button.nextElementSibling?.classList.contains('open-provider-top-level-btn')
      )).toBe(true);
    }
    await expect(panel(3).locator('.copy-panel-link-btn')).toHaveCount(0);
    await expect(page.locator('#copy-all-links-btn')).toBeVisible();

    // Real route changes in each provider page's own main world, no reload.
    await providerFrame('chatgpt').evaluate((path) => {
      window.__panelizeNoReload = true;
      history.pushState({}, '', path);
    }, new URL(CHATGPT_CHAT_URL).pathname);
    await providerFrame('claude').evaluate((path) => history.pushState({}, '', path), new URL(CLAUDE_CHAT_URL).pathname);
    await providerFrame('gemini').evaluate((path) => history.pushState({}, '', path), new URL(GEMINI_CHAT_URL).pathname);
    expect(await providerFrame('chatgpt').evaluate(() => [window.__panelizeNoReload, location.href]))
      .toEqual([true, CHATGPT_CHAT_URL]);

    // Wait for every panel iframe to finish loading and for multi-panel.js's
    // load focus-protection grace period to expire; otherwise clicking into the
    // provider iframe blurs #unified-input and a requestAnimationFrame callback
    // pulls focus right back before document.hasFocus() is checked.
    await expect(page.locator('#panel-grid .panel-loading:not(.hidden)')).toHaveCount(0);
    await page.waitForTimeout(LOAD_GRACE_PERIOD_MS + 500);

    // Single panel copy gets the live chat URL, even with focus inside the provider page.
    await page.bringToFront();
    await providerFrame('chatgpt').locator('main').click();
    await expect.poll(() => providerFrame('chatgpt').evaluate(() => document.hasFocus())).toBe(true);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    expect(await providerFrame('chatgpt').evaluate(() => document.hasFocus())).toBe(true);
    await panel(0).locator('.copy-panel-link-btn').click();
    await expect.poll(readClipboard).toBe(CHATGPT_CHAT_URL);
    await expect(page.locator('.panelize-toast').last()).toHaveText('Link copied');
    if (SCREENSHOT_DIR) {
      await mkdir(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: `${SCREENSHOT_DIR}/01-panel-copy-link-toast.png` });
    }

    // Mute Gemini: copy all must skip it and the Custom API panel.
    await panel(2).locator('.mute-panel-btn').click();
    await expect(panel(2)).toHaveAttribute('data-muted', 'true');

    await page.locator('#copy-all-links-btn').click();
    await expect.poll(readClipboard).toBe(
      `ChatGPT: ${CHATGPT_CHAT_URL}\nClaude: ${CLAUDE_CHAT_URL}`
    );
    await expect(page.locator('.panelize-toast').last()).toHaveText(
      'Panel links copied: 2 · 1 skipped (no web link)'
    );
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/02-copy-all-links-toast.png` });
    }

    // Open in new tab opens the live chat, not the provider home page.
    await panel(0).locator('.open-provider-top-level-btn').click();
    await expect.poll(() => getTabUrls(page)).toContain(CHATGPT_CHAT_URL);

    // The chat moves on again inside the same document: every action follows it.
    const nextChatUrl = 'https://chatgpt.com/c/e2e-second-chat-186';
    await providerFrame('chatgpt').evaluate((path) => history.pushState({}, '', path), new URL(nextChatUrl).pathname);
    expect(await providerFrame('chatgpt').evaluate(() => window.__panelizeNoReload)).toBe(true);
    await panel(0).locator('.copy-panel-link-btn').click();
    await expect.poll(readClipboard).toBe(nextChatUrl);

    // Back to a new chat: the copied link is the home page, and the toast says so.
    await providerFrame('chatgpt').evaluate(() => history.pushState({}, '', '/'));
    await panel(0).locator('.copy-panel-link-btn').click();
    await expect.poll(readClipboard).toBe('https://chatgpt.com/');
    await expect(page.locator('.panelize-toast').last()).toHaveText(
      'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
    );

    expect(runtimeErrors).toEqual([]);
  });

  test('a muted Custom Web panel just above 300px keeps room for its origin badge', async () => {
    page = await openMultiPanel(extension, {
      providers: [customWebRecord.id, 'chatgpt'],
      layout: '1x2',
    });
    const customPanel = page.locator('#panel-grid .panel-item[data-custom-provider="true"]');
    await expect(customPanel).toHaveCount(1);
    await customPanel.locator('.mute-panel-btn').click();
    await expect(customPanel).toHaveClass(/is-muted/);

    async function measureHeader(width) {
      await customPanel.evaluate((el, w) => {
        el.style.flex = 'none';
        el.style.width = `${w}px`;
      }, width);
      return customPanel.evaluate((el) => {
        const header = el.querySelector('.panel-header');
        const shown = (selector) => {
          const node = el.querySelector(selector);
          return Boolean(node) && getComputedStyle(node).display !== 'none';
        };
        return {
          headerOverflows: header.scrollWidth > header.clientWidth,
          badgeWidth: el.querySelector('.panel-origin-badge').getBoundingClientRect().width,
          copyShown: shown('.copy-panel-link-btn'),
          openWidth: el.querySelector('.open-provider-top-level-btn').getBoundingClientRect().width,
          refreshWidth: el.querySelector('.refresh-panel-btn').getBoundingClientRect().width,
        };
      });
    }

    // Panel widths 303-330px are header container widths 301-328px: the
    // 28px copy button would leave the origin badge too little room there.
    for (const width of [304, 310, 316, 322, 326, 330]) {
      const metrics = await measureHeader(width);
      expect(metrics.copyShown, `${width}px`).toBe(false);
      expect(metrics.headerOverflows, `${width}px`).toBe(false);
      expect(metrics.badgeWidth, `${width}px`).toBeGreaterThanOrEqual(36);
      expect(metrics.openWidth, `${width}px`).toBeGreaterThanOrEqual(24);
      expect(metrics.refreshWidth, `${width}px`).toBeGreaterThanOrEqual(24);
    }

    // Wider, or unmuted, the copy button is back.
    const wider = await measureHeader(332);
    expect(wider.copyShown).toBe(true);
    expect(wider.badgeWidth).toBeGreaterThanOrEqual(36);
    await customPanel.locator('.mute-panel-btn').click();
    await expect(customPanel).not.toHaveClass(/is-muted/);
    const unmuted = await measureHeader(310);
    expect(unmuted.copyShown).toBe(true);
    expect(unmuted.headerOverflows).toBe(false);

    expect(runtimeErrors).toEqual([]);
  });
});
