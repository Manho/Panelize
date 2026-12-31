import { test, expect } from '@playwright/test';
import {
  createPatchedExtensionCopy,
  launchExtension,
  openMultiPanel,
  startFixtureServer,
} from './extension-harness.js';
import { CUSTOM_PROVIDERS_STORAGE_KEY } from '../../modules/custom-providers.js';
import { MULTI_PANEL_MUTED_SLOTS_KEY } from '../../modules/panel-reorder.js';

const ACCEPT_TAB_CAPTURE = '--auto-accept-this-tab-capture';

function renderStatefulProviderFixture({ label, bgColor }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${label}</title>
  <style>
    html, body {
      margin: 0;
      padding: 16px;
      height: 100%;
      box-sizing: border-box;
      background: ${bgColor};
      color: #111;
      font-family: system-ui, sans-serif;
    }
    #draft { width: 100%; padding: 8px; font-size: 14px; }
    #composer-form { display: flex; gap: 6px; margin-top: 8px; align-items: center; }
    #composer {
      flex: 1;
      min-height: 24px;
      padding: 4px 6px;
      border: 1px solid rgba(0, 0, 0, 0.25);
      background: transparent;
      font-size: 13px;
    }
    #send-btn { padding: 4px 10px; font-size: 13px; }
    #log { margin-top: 12px; font-size: 13px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h2 id="title">${label}</h2>
  <input id="draft" type="text" placeholder="Type state..." />
  <form id="composer-form" data-chatgpt-composer>
    <div id="composer" class="ProseMirror ql-editor" data-composer-markdown contenteditable="true" role="textbox"></div>
    <button id="send-btn" type="button" data-testid="send-button" aria-label="Send message">Send</button>
  </form>
  <div id="counter">0</div>
  <div id="log"></div>
  <script>
    window.__liveInstanceToken = '${label}-' + Math.random().toString(36).slice(2, 10);
    window.__receivedMessages = [];
    window.__sentTexts = [];
    window.__tickCount = 0;
    document.getElementById('counter').textContent = String(window.__tickCount);
    document.getElementById('composer-form').addEventListener('submit', (event) => {
      event.preventDefault();
    });
    document.getElementById('send-btn').addEventListener('click', () => {
      const composer = document.getElementById('composer');
      window.__sentTexts.push(composer.textContent || '');
      composer.textContent = '';
    });
    window.incrementCounter = () => {
      window.__tickCount += 1;
      document.getElementById('counter').textContent = String(window.__tickCount);
      return window.__tickCount;
    };
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || data.context !== 'multi-panel') return;
      window.__receivedMessages.push({ type: data.type, text: data.text || '' });
      const logEl = document.getElementById('log');
      logEl.textContent += data.type + ':' + (data.text || '') + '\\n';
    });
  </script>
</body>
</html>`;
}

async function dragHandleToPanel(page, fromPanelIndex, toPanelIndex) {
  const handles = page.locator('#panel-grid .panel-item .panel-drag-handle');
  const panels = page.locator('#panel-grid .panel-item');
  const sourceBox = await handles.nth(fromPanelIndex).boundingBox();
  const targetBox = await panels.nth(toPanelIndex).boundingBox();
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + Math.min(80, targetBox.height / 2);

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 10 });
  await page.mouse.up();
}

function getPanelOrderSnapshot(page) {
  return page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('#panel-grid > .panel-item'));
    const domProviders = items.map((el) => el.querySelector('.panel-header-left img')?.dataset.providerId);
    const visualProviders = [...items]
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map((el) => el.querySelector('.panel-header-left img')?.dataset.providerId);
    const chipProviders = Array.from(document.querySelectorAll('#panel-selectors .panel-selector'))
      .map((el) => el.querySelector('img.provider-icon')?.dataset.providerId);
    return { domProviders, visualProviders, chipProviders };
  });
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

test.describe('Issue #133 In-Window Panel Management & Storage SSOT E2E', () => {
  test.setTimeout(90_000);

  test('HARD GATE 1 + Mute + Maximize + Settings sync: moveBefore drag reorder has ZERO iframe reload, session mute skips broadcasts, maximize overlay preserves iframe state, and multiPanelSlots syncs bidirectionally', async () => {
    const extension = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const runtimeErrors = [];
    try {
      await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'ChatGPT-Live', bgColor: '#fff5f5' }),
      }));
      await extension.context.route('https://claude.ai/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Claude-Live', bgColor: '#f0fdf4' }),
      }));
      await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Gemini-Live', bgColor: '#eff6ff' }),
      }));

      // Seed 4 enabled providers (deepseek unopened in slot 1) so we verify stable merge in providerOrder
      await extension.serviceWorker.evaluate(async () => {
        await chrome.storage.sync.set({
          enabledProviders: ['chatgpt', 'claude', 'gemini', 'deepseek'],
          providerOrder: ['chatgpt', 'deepseek', 'claude', 'gemini'],
          multiPanelSlots: [
            { providerId: 'chatgpt' },
            { providerId: 'claude' },
            { providerId: 'gemini', accountIndex: 6 },
          ],
          multiPanelLayout: '1x3',
        });
      });

      const page = await extension.context.newPage();
      page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          runtimeErrors.push(`console.error: ${msg.text()}`);
        }
      });

      await page.goto(extension.extensionUrl('multi-panel/multi-panel.html'));
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);

      // Verify Chromium supports native Element.prototype.moveBefore and drag handles are visible
      const hasMoveBefore = await page.evaluate(() => typeof Element.prototype.moveBefore === 'function');
      expect(hasMoveBefore).toBe(true);
      await expect(page.locator('.panel-drag-handle')).toHaveCount(3);
      for (let i = 0; i < 3; i += 1) {
        await expect(page.locator('.panel-drag-handle').nth(i)).toBeVisible();
      }

      // Verify Gemini /u/6 account slot initialized from multiPanelSlots and /u/0-9 options rendered
      const geminiAccountSelect = page.locator('.panel-gemini-account-select');
      await expect(geminiAccountSelect).toHaveValue('6');
      expect(await geminiAccountSelect.locator('option').count()).toBe(11);

      // Wait for all 3 live iframes and mutate state inside each one
      const frames = [];
      for (const origin of ['https://chatgpt.com', 'https://claude.ai', 'https://gemini.google.com']) {
        await expect.poll(() => page.frames().find((f) => f.url().startsWith(origin))).toBeTruthy();
        const frame = page.frames().find((f) => f.url().startsWith(origin));
        await expect(frame.locator('#draft')).toBeVisible();
        await frame.locator('#draft').evaluate((el, value) => {
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }, `draft-for-${origin}`);
        await expect(frame.locator('#draft')).toHaveValue(`draft-for-${origin}`);
        await frame.evaluate(() => window.incrementCounter());
        const token = await frame.evaluate(() => window.__liveInstanceToken);
        frames.push({ origin, frame, token });
      }

      // 1) HARD GATE: Drag ChatGPT (index 0) -> end (index 2) via moveBefore()
      await dragHandleToPanel(page, 0, 2);

      await expect.poll(() => getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['claude', 'gemini', 'chatgpt'],
        visualProviders: ['claude', 'gemini', 'chatgpt'],
        chipProviders: ['claude', 'gemini', 'chatgpt'],
      });

      // Prove ZERO iframe reload across ALL 3 live frames
      for (const { origin, token } of frames) {
        const liveFrame = page.frames().find((f) => f.url().startsWith(origin));
        expect(liveFrame).toBeTruthy();
        expect(await liveFrame.evaluate(() => window.__liveInstanceToken)).toBe(token);
        expect(await liveFrame.locator('#draft').inputValue()).toBe(`draft-for-${origin}`);
        expect(await liveFrame.locator('#counter').textContent()).toBe('1');
      }

      // Verify multiPanelSlots AND stably merged providerOrder (deepseek untouched at index 1!)
      await expect.poll(() => extension.serviceWorker.evaluate(() => chrome.storage.sync.get(['multiPanelSlots', 'providerOrder'])))
        .toMatchObject({
          multiPanelSlots: [
            { providerId: 'claude' },
            { providerId: 'gemini', accountIndex: 6 },
            { providerId: 'chatgpt' },
          ],
        });
      const syncedOrder = await extension.serviceWorker.evaluate(async () => (
        (await chrome.storage.sync.get('providerOrder')).providerOrder
      ));
      expect(syncedOrder.slice(0, 4)).toEqual(['claude', 'deepseek', 'gemini', 'chatgpt']);

      // 2) Single-Panel Maximize / Restore Overlay (Zero-Reload) + Escape precedence
      const geminiPanel = page.locator('#panel-grid > .panel-item').nth(1);
      await geminiPanel.locator('.maximize-panel-btn').click();
      await expect(page.locator('#panel-grid')).toHaveClass(/has-maximized-panel/);
      await expect(geminiPanel).toHaveClass(/is-maximized/);
      await expect(page.locator('#panel-grid > .panel-item').nth(0)).toHaveAttribute('inert', '');
      await expect(page.locator('#panel-grid > .panel-item').nth(2)).toHaveAttribute('inert', '');

      // Open Layout modal -> Escape must NOT exit maximize underneath it
      await page.locator('#layout-btn').click();
      await expect(page.locator('#layout-modal')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(geminiPanel).toHaveClass(/is-maximized/);
      await page.locator('#close-layout-modal').click();

      // Now Escape restores maximize cleanly with ZERO iframe reload
      await page.keyboard.press('Escape');
      await expect(page.locator('#panel-grid')).not.toHaveClass(/has-maximized-panel/);
      await expect(geminiPanel).not.toHaveClass(/is-maximized/);
      for (const { origin, token } of frames) {
        const liveFrame = page.frames().find((f) => f.url().startsWith(origin));
        expect(await liveFrame.evaluate(() => window.__liveInstanceToken)).toBe(token);
      }

      // 3) Mute / Exclude + Session Persistence
      const claudePanel = page.locator('#panel-grid > .panel-item').nth(0);
      await claudePanel.locator('.mute-panel-btn').click();
      await expect(claudePanel).toHaveClass(/is-muted/);
      await expect(page.locator('#panel-selectors .panel-selector').nth(0)).toHaveClass(/is-muted/);

      // Send All skips muted Claude and delivers to Gemini + ChatGPT
      await page.locator('#unified-input').fill('Compare only active panels');
      await page.locator('#send-all-btn').click();
      await expect(page.locator('#send-status')).toHaveText(/Sent to 2 AIs/);

      const claudeMsgs = await page.frames().find((f) => f.url().startsWith('https://claude.ai'))
        .evaluate(() => window.__receivedMessages);
      const geminiMsgs = await page.frames().find((f) => f.url().startsWith('https://gemini.google.com'))
        .evaluate(() => window.__receivedMessages);
      const chatgptMsgs = await page.frames().find((f) => f.url().startsWith('https://chatgpt.com'))
        .evaluate(() => window.__receivedMessages);
      expect(claudeMsgs).toEqual([]);
      expect(geminiMsgs.some((m) => m.text === 'Compare only active panels')).toBe(true);
      expect(chatgptMsgs.some((m) => m.text === 'Compare only active panels')).toBe(true);

      // Verify mute persisted in chrome.storage.session ONLY (never chrome.storage.sync)
      const sessionMuted = await extension.serviceWorker.evaluate(async (key) => (
        (await chrome.storage.session.get(key))[key]
      ), MULTI_PANEL_MUTED_SLOTS_KEY);
      expect(sessionMuted).toEqual([{ index: 0, providerId: 'claude' }]);
      const syncMuted = await extension.serviceWorker.evaluate(async (key) => (
        (await chrome.storage.sync.get(key))[key]
      ), MULTI_PANEL_MUTED_SLOTS_KEY);
      expect(syncMuted).toBeUndefined();

      // Reload Multi-Panel -> muted state survives in-session reload AND reordered multiPanelSlots survives!
      await page.reload();
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);
      expect(await getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['claude', 'gemini', 'chatgpt'],
        visualProviders: ['claude', 'gemini', 'chatgpt'],
        chipProviders: ['claude', 'gemini', 'chatgpt'],
      });
      await expect(page.locator('#panel-grid > .panel-item').nth(0)).toHaveClass(/is-muted/);
      await expect(page.locator('#panel-selectors .panel-selector').nth(0)).toHaveClass(/is-muted/);

      // Mute remaining 2 panels via toolbar chips -> Send All shows all-muted status (never "Sent to 0 AIs")
      await page.locator('#panel-selectors .panel-selector').nth(1).locator('.panel-selector-toggle').click();
      await page.locator('#panel-selectors .panel-selector').nth(2).locator('.panel-selector-toggle').click();
      await page.locator('#unified-input').fill('Blocked by mute');
      await page.locator('#send-all-btn').click();
      await expect(page.locator('#send-status')).toHaveText('All panels are muted');

      // 4) Settings <-> Multi-Panel Bidirectional Sync
      const optionsPage = await extension.context.newPage();
      await optionsPage.goto(extension.extensionUrl('options/options.html'));
      await expect(optionsPage.locator('.provider-item').first()).toBeVisible();
      const optionsOrder = await optionsPage.locator('.provider-item').evaluateAll(
        (els) => els.map((el) => el.dataset.providerId)
      );
      expect(optionsOrder.slice(0, 4)).toEqual(['claude', 'deepseek', 'gemini', 'chatgpt']);

      // Disable Claude in Settings -> multiPanelSlots prunes Claude while keeping Gemini /u/6 and ChatGPT
      await optionsPage.locator('.provider-item[data-provider-id="claude"] .toggle-switch').click();
      await expect.poll(() => extension.serviceWorker.evaluate(async () => (
        (await chrome.storage.sync.get('multiPanelSlots')).multiPanelSlots
      ))).toEqual([
        { providerId: 'gemini', accountIndex: 6 },
        { providerId: 'chatgpt' },
      ]);

      // Reload Multi-Panel -> reflects pruned Claude and retains Gemini /u/6!
      await page.reload();
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(2);
      expect(await getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['gemini', 'chatgpt'],
        visualProviders: ['gemini', 'chatgpt'],
        chipProviders: ['gemini', 'chatgpt'],
      });
      await expect(page.locator('.panel-gemini-account-select')).toHaveValue('6');

      expect(runtimeErrors).toEqual([]);
    } finally {
      await extension.close();
    }
  });

  test('HARD GATE 2: moveBefore drag reorder preserves live Custom api-panel in-memory turns array verbatim', async () => {
    const serverRequests = [];
    const apiServer = await startFixtureServer(async (req, res) => {
      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        const body = JSON.parse(await readRequestBody(req));
        serverRequests.push(body.messages);
        const turnNum = serverRequests.length;
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        const chunk = JSON.stringify({
          choices: [{ delta: { content: `Mock API reply #${turnNum}` } }],
        });
        res.write(`data: ${chunk}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const apiOrigin = `http://127.0.0.1:${apiServer.port}`;
    const customId = 'custom-a1b2c3d4e5';
    const patched = await createPatchedExtensionCopy((manifest) => {
      manifest.host_permissions.push(`${apiOrigin}/*`);
    });

    const extension = await launchExtension({
      extensionPath: patched.extensionPath,
      viewport: { width: 1280, height: 800 },
    });

    try {
      await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'ChatGPT-Side', bgColor: '#ffffff' }),
      }));

      await extension.serviceWorker.evaluate(async ({ key, record, providerId }) => {
        await chrome.storage.local.set({ [key]: [record] });
        await chrome.storage.sync.set({
          enabledProviders: ['chatgpt', providerId],
          providerOrder: ['chatgpt', providerId],
          multiPanelSlots: [{ providerId: 'chatgpt' }, { providerId }],
          multiPanelLayout: '1x2',
        });
      }, {
        key: CUSTOM_PROVIDERS_STORAGE_KEY,
        providerId: customId,
        record: {
          id: customId,
          kind: 'api',
          name: 'Local Mock API',
          url: `${apiOrigin}/v1`,
          endpointUrl: `${apiOrigin}/v1/chat/completions`,
          model: 'mock-gpt',
          hasApiKey: false,
          frameRuleId: 10001,
          createdAt: Date.now(),
        },
      });

      const page = await extension.context.newPage();
      await page.goto(extension.extensionUrl('multi-panel/multi-panel.html'));
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(2);

      // Wait for both ChatGPT and api-panel iframes before Turn 1
      await expect.poll(() => page.frames().find((f) => f.url().startsWith('https://chatgpt.com'))).toBeTruthy();
      const chatgptFrame = page.frames().find((f) => f.url().startsWith('https://chatgpt.com'));
      await expect(chatgptFrame.locator('#composer')).toBeVisible();
      await expect.poll(() => page.frames().find((f) => f.url().includes('api-panel/api-panel.html'))).toBeTruthy();
      const apiFrame = page.frames().find((f) => f.url().includes('api-panel/api-panel.html'));
      await expect(apiFrame.locator('#composer-input')).toBeVisible();

      // Tag the live api-panel window instance to prove zero reload
      await apiFrame.evaluate(() => {
        window.__apiPanelLiveToken = 'api-token-preserved';
      });

      // Turn 1: send message through unified input
      await page.locator('#unified-input').fill('First turn before drag');
      await page.locator('#send-all-btn').click();
      await expect(apiFrame.locator('#messages-list')).toContainText('Mock API reply #1');
      expect(serverRequests).toHaveLength(1);

      // Drag api-panel from index 1 to index 0 using native moveBefore()
      await dragHandleToPanel(page, 1, 0);
      await expect.poll(() => getPanelOrderSnapshot(page)).toEqual({
        domProviders: [customId, 'chatgpt'],
        visualProviders: [customId, 'chatgpt'],
        chipProviders: [customId, 'chatgpt'],
      });

      // Prove api-panel iframe did NOT reload and its rendered turn DOM is intact
      const liveApiFrame = page.frames().find((f) => f.url().includes('api-panel/api-panel.html'));
      expect(await liveApiFrame.evaluate(() => window.__apiPanelLiveToken)).toBe('api-token-preserved');
      await expect(liveApiFrame.locator('#messages-list')).toContainText('First turn before drag');
      await expect(liveApiFrame.locator('#messages-list')).toContainText('Mock API reply #1');

      // Turn 2: send a follow-up prompt and prove in-memory `turns` history was sent verbatim!
      await page.locator('#unified-input').fill('Follow-up after drag');
      await page.locator('#send-all-btn').click();
      await expect(liveApiFrame.locator('#messages-list')).toContainText('Mock API reply #2');
      expect(serverRequests).toHaveLength(2);
      expect(serverRequests[1]).toEqual([
        { role: 'user', content: 'First turn before drag' },
        { role: 'assistant', content: 'Mock API reply #1' },
        { role: 'user', content: 'Follow-up after drag' },
      ]);
    } finally {
      await extension.close();
      await patched.cleanup();
      await apiServer.close();
    }
  });

  test('HARD GATE 3: Share snapshot stitch order matches reordered panels and excludes muted panels in Full answers and Current view', async () => {
    const extension = await launchExtension({
      args: [ACCEPT_TAB_CAPTURE],
      viewport: { width: 1280, height: 800 },
    });
    try {
      await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'ChatGPT-Magenta', bgColor: 'rgb(230, 0, 230)' }),
      }));
      await extension.context.route('https://claude.ai/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Claude-Green', bgColor: 'rgb(30, 180, 60)' }),
      }));
      await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Gemini-Blue', bgColor: 'rgb(40, 90, 230)' }),
      }));

      const page = await openMultiPanel(extension, {
        providers: ['chatgpt', 'claude', 'gemini'],
        layout: '1x3',
      });
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);

      const alignments = [];
      page.on('console', (msg) => {
        const text = msg.text();
        if (text.startsWith('[Multi-Panel] Snapshot alignment: ')) {
          alignments.push(JSON.parse(text.slice('[Multi-Panel] Snapshot alignment: '.length)));
        }
      });

      // Reorder [chatgpt, claude, gemini] -> drag gemini (index 2) to index 0 => [gemini, chatgpt, claude]
      await dragHandleToPanel(page, 2, 0);
      await expect.poll(() => getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['gemini', 'chatgpt', 'claude'],
        visualProviders: ['gemini', 'chatgpt', 'claude'],
        chipProviders: ['gemini', 'chatgpt', 'claude'],
      });

      // 1) Share snapshot after reorder -> alignment order must be [Gemini, ChatGPT, Claude]
      await page.locator('#share-snapshot-btn').click();
      await expect(page.locator('#share-modal')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('#share-preview')).toHaveAttribute('src', /^blob:/);
      expect(alignments.at(-1).map((entry) => entry.name)).toEqual(['Gemini', 'ChatGPT', 'Claude']);
      await page.locator('#close-share-modal').click();

      // 2) Mute the middle panel (ChatGPT) -> Share snapshot in Full answers & Current view must exclude ChatGPT completely
      await page.locator('#panel-grid > .panel-item').nth(1).locator('.mute-panel-btn').click();
      await expect(page.locator('#panel-grid > .panel-item').nth(1)).toHaveClass(/is-muted/);

      await page.locator('#share-snapshot-btn').click();
      await expect(page.locator('#share-modal')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('#share-preview')).toHaveAttribute('src', /^blob:/);
      expect(alignments.at(-1).map((entry) => entry.name)).toEqual(['Gemini', 'Claude']);

      // Verify Current view mode also excludes muted ChatGPT (no red pixels in preview!)
      await page.locator('.share-mode-btn[data-mode="current"]').click();
      await expect.poll(() => alignments.length).toBe(3);
      expect(alignments.at(-1).map((entry) => entry.name)).toEqual(['Gemini', 'Claude']);

      const pixelCounts = await page.evaluate(async () => {
        const img = document.getElementById('share-preview');
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let magentaCount = 0;
        let blueCount = 0;
        let greenCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r > 200 && g < 40 && b > 200) magentaCount += 1;
          if (b > 190 && r < 80 && g < 130) blueCount += 1;
          if (g > 150 && r < 80 && b < 100) greenCount += 1;
        }
        return { magentaCount, blueCount, greenCount };
      });
      expect(pixelCounts.magentaCount).toBe(0);
      expect(pixelCounts.blueCount).toBeGreaterThan(500);
      expect(pixelCounts.greenCount).toBeGreaterThan(500);
    } finally {
      await extension.close();
    }
  });

  test('Regression E2E (P1-2, P2-1, P2-4, P2-5): Gemini Default + /u/1 survives reopen, muted Gemini account switch stays muted, Settings unrelated toggle preserves interleaved slots, and external Settings reorder live-applies with zero iframe reload', async () => {
    const extension = await launchExtension({ viewport: { width: 1440, height: 900 } });
    const runtimeErrors = [];
    try {
      await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: `Gemini-${route.request().url()}`, bgColor: '#eff6ff' }),
      }));
      await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'ChatGPT-Interleaved', bgColor: '#fff5f5' }),
      }));

      // Seed interleaved [Gemini Default (null), ChatGPT, Gemini /u/1] with global geminiAccountIndex = 1
      await extension.serviceWorker.evaluate(async () => {
        await chrome.storage.sync.set({
          enabledProviders: ['gemini', 'chatgpt', 'kimi'],
          providerOrder: ['gemini', 'chatgpt', 'kimi'],
          geminiAccountIndex: 1,
          multiPanelSlots: [
            { providerId: 'gemini' },
            { providerId: 'chatgpt' },
            { providerId: 'gemini', accountIndex: 1 },
          ],
          multiPanelLayout: '1x3',
        });
      });

      const page = await extension.context.newPage();
      page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          runtimeErrors.push(`console.error: ${msg.text()}`);
        }
      });

      await page.goto(extension.extensionUrl('multi-panel/multi-panel.html'));
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);

      // P1-2: First Gemini panel MUST stay Default (''), third Gemini panel MUST stay /u/1 ('1')
      const panel0 = page.locator('#panel-grid > .panel-item').nth(0);
      const panel2 = page.locator('#panel-grid > .panel-item').nth(2);
      await expect(panel0.locator('.panel-gemini-account-select')).toHaveValue('');
      await expect(panel2.locator('.panel-gemini-account-select')).toHaveValue('1');
      await expect(panel0.locator('iframe')).toHaveAttribute('src', 'https://gemini.google.com');
      await expect(panel2.locator('iframe')).toHaveAttribute('src', 'https://gemini.google.com/u/1/app');

      // Reload Multi-Panel -> Default + /u/1 MUST survive reopen verbatim
      await page.reload();
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);
      await expect(page.locator('#panel-grid > .panel-item').nth(0).locator('.panel-gemini-account-select')).toHaveValue('');
      await expect(page.locator('#panel-grid > .panel-item').nth(2).locator('.panel-gemini-account-select')).toHaveValue('1');
      await expect.poll(() => extension.serviceWorker.evaluate(async () => (
        (await chrome.storage.sync.get('multiPanelSlots')).multiPanelSlots
      ))).toEqual([
        { providerId: 'gemini' },
        { providerId: 'chatgpt' },
        { providerId: 'gemini', accountIndex: 1 },
      ]);

      // P2-4: Mute Gemini /u/1, switch it to /u/3, reload -> stays muted on /u/3
      await page.locator('#panel-grid > .panel-item').nth(2).locator('.mute-panel-btn').click();
      await expect(page.locator('#panel-grid > .panel-item').nth(2)).toHaveClass(/is-muted/);
      await page.locator('#panel-grid > .panel-item').nth(2).locator('.panel-gemini-account-select').selectOption('3');
      await expect.poll(() => extension.serviceWorker.evaluate(async (key) => (
        (await chrome.storage.session.get(key))[key]
      ), MULTI_PANEL_MUTED_SLOTS_KEY)).toEqual([
        { index: 2, providerId: 'gemini', accountIndex: 3 },
      ]);

      await page.reload();
      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(3);
      await expect(page.locator('#panel-grid > .panel-item').nth(2)).toHaveClass(/is-muted/);
      await expect(page.locator('#panel-grid > .panel-item').nth(2).locator('.panel-gemini-account-select')).toHaveValue('3');

      // Tag live ChatGPT iframe token before Settings interactions
      await expect.poll(() => page.frames().find((f) => f.url().startsWith('https://chatgpt.com'))).toBeTruthy();
      const chatgptFrame = page.frames().find((f) => f.url().startsWith('https://chatgpt.com'));
      const chatgptToken = await chatgptFrame.evaluate(() => window.__liveInstanceToken);

      // P2-1: Open Settings and toggle OFF unrelated `kimi` -> interleaved [gemini, chatgpt, gemini/3] MUST NOT regroup
      const optionsPage = await extension.context.newPage();
      await optionsPage.goto(extension.extensionUrl('options/options.html'));
      await expect(optionsPage.locator('.provider-item[data-provider-id="kimi"]')).toBeVisible();
      await optionsPage.locator('.provider-item[data-provider-id="kimi"] .toggle-switch').click();

      await expect.poll(() => extension.serviceWorker.evaluate(async () => (
        (await chrome.storage.sync.get('enabledProviders')).enabledProviders
      ))).not.toContain('kimi');
      const slotsAfterToggle = await extension.serviceWorker.evaluate(async () => (
        (await chrome.storage.sync.get('multiPanelSlots')).multiPanelSlots
      ));
      expect(slotsAfterToggle).toEqual([
        { providerId: 'gemini' },
        { providerId: 'chatgpt' },
        { providerId: 'gemini', accountIndex: 3 },
      ]);

      // P2-5: External Settings reorder moves chatgpt ahead of gemini -> live moveBefore() reorder with ZERO iframe reload
      await extension.serviceWorker.evaluate(async () => {
        await chrome.storage.sync.set({
          providerOrder: ['chatgpt', 'gemini'],
          multiPanelSlots: [
            { providerId: 'chatgpt' },
            { providerId: 'gemini' },
            { providerId: 'gemini', accountIndex: 3 },
          ],
        });
      });

      await expect.poll(() => getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['chatgpt', 'gemini', 'gemini'],
        visualProviders: ['chatgpt', 'gemini', 'gemini'],
        chipProviders: ['chatgpt', 'gemini', 'gemini'],
      });
      // Prove ChatGPT iframe did NOT reload during live external reorder!
      const liveChatgptFrame = page.frames().find((f) => f.url().startsWith('https://chatgpt.com'));
      expect(await liveChatgptFrame.evaluate(() => window.__liveInstanceToken)).toBe(chatgptToken);

      expect(runtimeErrors).toEqual([]);
    } finally {
      await extension.close();
    }
  });

  test('Toolbar chip drag ghost follows cursor with accessible non-interactive DOM, preserves focus & iframes, honors prefers-reduced-motion, cleans up on drop/Escape/blur, and styles #panel-grid horizontal scrollbar', async () => {
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    const runtimeErrors = [];
    try {
      await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'ChatGPT-ChipGhost', bgColor: '#fff5f5' }),
      }));
      await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Gemini-ChipGhost', bgColor: '#eff6ff' }),
      }));
      await extension.context.route('https://chat.deepseek.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'DeepSeek-ChipGhost', bgColor: '#f0fdf4' }),
      }));
      await extension.context.route('https://grok.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: renderStatefulProviderFixture({ label: 'Grok-ChipGhost', bgColor: '#fefce8' }),
      }));

      // 4 panels in 1x4 at 1280px width overflows horizontally (4 * 400px > 1280px)
      const page = await openMultiPanel(extension, {
        providers: ['chatgpt', 'gemini', 'deepseek', 'grok'],
        layout: '1x4',
      });
      page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`));
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          runtimeErrors.push(`console.error: ${msg.text()}`);
        }
      });

      await expect(page.locator('#panel-grid > .panel-item')).toHaveCount(4);

      // Verify comfortable theme-aware horizontal scrollbar on #panel-grid without changing scroll-snap-type
      const readScrollbarThemeState = () => page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        const style = getComputedStyle(grid);
        const thumbStyle = getComputedStyle(grid, '::-webkit-scrollbar-thumb');
        const trackStyle = getComputedStyle(grid, '::-webkit-scrollbar-track');
        const probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;visibility:hidden;color:var(--grid-scrollbar-thumb);background-color:var(--grid-scrollbar-track);';
        grid.appendChild(probe);
        const probeStyle = getComputedStyle(probe);
        const tokenThumbColor = probeStyle.color;
        const tokenTrackColor = probeStyle.backgroundColor;
        probe.remove();
        return {
          scrollWidth: grid.scrollWidth,
          clientWidth: grid.clientWidth,
          scrollbarWidth: style.scrollbarWidth,
          scrollSnapType: style.scrollSnapType,
          thumbColor: thumbStyle.backgroundColor,
          trackColor: trackStyle.backgroundColor,
          tokenThumbColor,
          tokenTrackColor,
        };
      });

      const lightScrollbarInfo = await readScrollbarThemeState();
      expect(lightScrollbarInfo.scrollWidth).toBeGreaterThan(lightScrollbarInfo.clientWidth);
      expect(lightScrollbarInfo.scrollbarWidth).toBe('auto');
      expect(lightScrollbarInfo.thumbColor).not.toBe('');
      expect(lightScrollbarInfo.thumbColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(lightScrollbarInfo.thumbColor).toBe(lightScrollbarInfo.tokenThumbColor);
      expect(lightScrollbarInfo.trackColor).toBe(lightScrollbarInfo.tokenTrackColor);
      expect(lightScrollbarInfo.scrollSnapType).toContain('mandatory');

      // Switch to dark theme and confirm ::-webkit-scrollbar-thumb & track computed styles adapt cleanly
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
      });
      const darkScrollbarInfo = await readScrollbarThemeState();
      expect(darkScrollbarInfo.thumbColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(darkScrollbarInfo.thumbColor).toBe(darkScrollbarInfo.tokenThumbColor);
      expect(darkScrollbarInfo.trackColor).toBe(darkScrollbarInfo.tokenTrackColor);
      expect(darkScrollbarInfo.thumbColor).not.toBe(lightScrollbarInfo.thumbColor);
      expect(darkScrollbarInfo.trackColor).not.toBe(lightScrollbarInfo.trackColor);
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'light');
      });

      // Capture live iframe tokens to prove chip drag reorder has ZERO iframe reload
      const frameTokens = [];
      for (const origin of [
        'https://chatgpt.com',
        'https://gemini.google.com',
        'https://chat.deepseek.com',
        'https://grok.com',
      ]) {
        await expect.poll(() => page.frames().find((f) => f.url().startsWith(origin))).toBeTruthy();
        const frame = page.frames().find((f) => f.url().startsWith(origin));
        await expect(frame.locator('#draft')).toBeVisible();
        const token = await frame.evaluate(() => window.__liveInstanceToken);
        frameTokens.push({ origin, token });
      }

      const startChipDrag = async (fromIndex, toIndex) => {
        const chips = page.locator('#panel-selectors .panel-selector');
        const sourceToggle = chips.nth(fromIndex).locator('.panel-selector-toggle');
        const sourceBox = await sourceToggle.boundingBox();
        const targetBox = await chips.nth(toIndex).boundingBox();
        expect(sourceBox).not.toBeNull();
        expect(targetBox).not.toBeNull();
        const startX = sourceBox.x + sourceBox.width / 2;
        const startY = sourceBox.y + sourceBox.height / 2;
        const endX = targetBox.x + targetBox.width / 2;
        const endY = targetBox.y + targetBox.height / 2;

        await page.mouse.move(startX, startY);
        await page.mouse.down();
        await page.mouse.move(endX, endY, { steps: 6 });
        return { startX, startY, endX, endY };
      };

      // 1) Mid-drag ghost inspection + focus retention + lossless drop reorder
      const chips = page.locator('#panel-selectors .panel-selector');
      await expect.poll(async () => {
        await chips.nth(0).locator('.panel-selector-toggle').focus();
        return page.evaluate(() => (
          document.activeElement === document.querySelector('#panel-selectors .panel-selector .panel-selector-toggle')
        ));
      }, { timeout: 10_000 }).toBe(true);

      await startChipDrag(0, 2);

      const ghost = page.locator('.panel-selector-drag-ghost');
      await expect(ghost).toHaveCount(1);
      await expect(ghost).toHaveAttribute('aria-hidden', 'true');
      await expect(ghost).toHaveAttribute('inert', '');

      const midDragAudit = await page.evaluate(() => {
        const g = document.querySelector('.panel-selector-drag-ghost');
        const sourceChip = document.querySelector('#panel-selectors .panel-selector.is-dragging');
        const sourceToggle = sourceChip?.querySelector('.panel-selector-toggle');
        const gStyle = getComputedStyle(g);
        const sStyle = getComputedStyle(sourceChip);
        return {
          focusableCount: g.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]').length,
          hasForbiddenAttrs: g.hasAttribute('id') || g.hasAttribute('data-panel-id') || g.hasAttribute('data-drag-bound'),
          pointerEvents: gStyle.pointerEvents,
          transform: gStyle.transform,
          sourceVisibility: sStyle.visibility,
          focusPreservedOnSource: document.activeElement === sourceToggle,
        };
      });
      expect(midDragAudit.focusableCount).toBe(0);
      expect(midDragAudit.hasForbiddenAttrs).toBe(false);
      expect(midDragAudit.pointerEvents).toBe('none');
      expect(midDragAudit.transform).toContain('matrix(1.04, 0, 0, 1.04,');
      expect(midDragAudit.sourceVisibility).toBe('visible');
      expect(midDragAudit.focusPreservedOnSource).toBe(true);

      await page.mouse.up();
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(0);
      await expect.poll(() => getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
        visualProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
        chipProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
      });

      // Zero iframe reload proof across all 4 live frames
      for (const { origin, token } of frameTokens) {
        const liveFrame = page.frames().find((f) => f.url().startsWith(origin));
        expect(liveFrame).toBeTruthy();
        expect(await liveFrame.evaluate(() => window.__liveInstanceToken)).toBe(token);
      }

      // 2) Escape mid-drag cleans up ghost and preserves order
      await startChipDrag(0, 3);
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(0);
      await page.mouse.up();
      expect(await getPanelOrderSnapshot(page)).toEqual({
        domProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
        visualProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
        chipProviders: ['gemini', 'deepseek', 'chatgpt', 'grok'],
      });

      // 3) window.blur mid-drag cleans up ghost and honors prefers-reduced-motion: reduce (scale = 1)
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await startChipDrag(0, 2);
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(1);
      const reducedTransform = await page.evaluate(() => (
        getComputedStyle(document.querySelector('.panel-selector-drag-ghost')).transform
      ));
      expect(reducedTransform).toMatch(/^matrix\(1, 0, 0, 1,/);

      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(0);
      await page.mouse.up();

      // 4) Muted dark-mode drag ghost has opaque --surface-elevated base behind --warning-bg tint
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
      });
      await page.locator('#panel-selectors .panel-selector').nth(0).locator('.panel-selector-toggle').click();
      await expect(page.locator('#panel-selectors .panel-selector').nth(0)).toHaveClass(/is-muted/);
      await startChipDrag(0, 2);
      await expect(page.locator('.panel-selector-drag-ghost.is-muted')).toHaveCount(1);
      const mutedDarkGhostBg = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.panel-selector-drag-ghost.is-muted'));
        return {
          backgroundColor: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          opacity: style.opacity,
        };
      });
      expect(mutedDarkGhostBg.backgroundColor).toBe('rgb(39, 39, 36)');
      expect(mutedDarkGhostBg.backgroundImage).toContain('linear-gradient(');
      expect(parseFloat(mutedDarkGhostBg.opacity)).toBeGreaterThanOrEqual(0.95);
      await page.keyboard.press('Escape');
      await expect(page.locator('.panel-selector-drag-ghost')).toHaveCount(0);
      await page.mouse.up();

      expect(runtimeErrors).toEqual([]);
    } finally {
      await extension.close();
    }
  });
});
