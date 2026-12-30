import { test, expect } from '@playwright/test';
import {
  createPatchedExtensionCopy,
  launchExtension,
  startFixtureServer,
} from './extension-harness.js';

// Valid 1x1 red PNG bytes served as /favicon.ico for same-origin favicon verification.
const RED_FAVICON_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function renderDiandianLikeFixtureHtml() {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Diandian-like Custom AI Fixture</title>
    <style>
      body { font-family: system-ui, sans-serif; margin: 24px; background: #fff; color: #1f2937; }
      #messages { min-height: 80px; margin-bottom: 16px; }
      .assistant-reply { padding: 10px 14px; background: #f3f4f6; border-radius: 10px; margin-bottom: 8px; }
      .textarea-container { border: 1.5px solid #56d1bf; border-radius: 20px; padding: 12px 16px; max-width: 640px; }
      .textarea { width: 100%; height: 48px; border: 0; outline: none; resize: none; font-size: 14px; }
      .bottom-box { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; position: relative; }
      .ai-input-action-btn { width: 32px; height: 32px; border-radius: 50%; border: 1px solid #e5e7eb; background: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
      .upload-menu { position: absolute; left: 0; top: 40px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 8px 12px; box-shadow: 0 6px 20px rgba(0,0,0,0.1); }
      .upload-menu[hidden] { display: none; }
      .submit-button-wrapper { width: 32px; height: 32px; border-radius: 50%; background: #111827; color: #fff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
      .submit-button-wrapper.disabled { opacity: 0.35; cursor: not-allowed; }
    </style>
  </head>
  <body>
    <h2 id="fixture-title">下午好，想探索些什么？</h2>
    <div id="messages"></div>
    <div class="textarea-container ai-chat-input-box">
      <div class="textarea-wrapper">
        <textarea
          id="real-composer"
          name="aiSearchTextarea"
          class="textarea textarea--v1-caret"
          placeholder="与点点对话，获取更丰富的信息"
        ></textarea>
      </div>
      <div class="bottom-box">
        <div class="bottom-box-left">
          <button id="plus-upload-btn" type="button" class="ai-input-action-btn">
            <svg class="reds-icon" width="20" height="20" viewBox="0 0 20 20">
              <use href="#addM"></use>
              <path d="M10 4v12M4 10h12" stroke="#111" stroke-width="1.8" stroke-linecap="round"/>
            </svg>
          </button>
          <input id="hidden-image-input" type="file" accept="image/*" style="display:none" />
          <div id="upload-popup" class="upload-menu" hidden>
            <div>本地图片</div>
            <div>我的收藏</div>
            <div>我的点赞</div>
          </div>
        </div>
        <div class="bottom-box-right">
          <div class="bottom-box-right-submit-button">
            <div id="submit-wrapper" class="submit-button-wrapper disabled disabled-keep-active">
              <svg class="reds-icon submit-button btn-wrapper" width="18" height="18" viewBox="0 0 18 18">
                <use href="/svg-sprite.svg#arrow_top"></use>
                <path d="M9 14V4M5 8l4-4 4 4" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
    <script>
      window.__uploadMenuClicks = 0;
      window.__submitClicks = 0;
      const composer = document.getElementById('real-composer');
      const plusBtn = document.getElementById('plus-upload-btn');
      const popup = document.getElementById('upload-popup');
      const submitWrapper = document.getElementById('submit-wrapper');
      const messages = document.getElementById('messages');

      function syncSubmitState() {
        if (composer.value.trim().length > 0) {
          submitWrapper.classList.remove('disabled');
        } else {
          submitWrapper.classList.add('disabled');
        }
      }
      composer.addEventListener('input', syncSubmitState);

      plusBtn.addEventListener('click', () => {
        window.__uploadMenuClicks += 1;
        popup.hidden = false;
      });

      submitWrapper.addEventListener('click', () => {
        if (submitWrapper.classList.contains('disabled')) return;
        const prompt = composer.value.trim();
        if (!prompt) return;
        window.__submitClicks += 1;
        const reply = document.createElement('div');
        reply.className = 'assistant-reply';
        reply.textContent = 'Diandian Reply: ' + prompt;
        messages.appendChild(reply);
        composer.value = '';
        syncSubmitState();
      });
    </script>
  </body>
</html>`;
}

function renderUploadOnlyNoSendFixtureHtml() {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Upload-Only Custom AI Fixture</title>
  </head>
  <body>
    <h2 id="fixture-title">Upload-Only Custom AI</h2>
    <div id="composer-box" style="display:flex;gap:8px;align-items:center;max-width:560px;padding:12px;border:1px solid #d1d5db;border-radius:12px">
      <textarea id="composer" style="width:420px;height:48px"></textarea>
      <div class="upload-wrap">
        <button id="opaque-upload-btn" type="button" class="action-btn" style="width:36px;height:36px">+</button>
        <input id="file-picker" type="file" accept="image/*" style="display:none" />
      </div>
      <button id="ambiguous-icon-btn" type="button" class="icon-btn" style="width:36px;height:36px">
        <svg width="16" height="16"><circle cx="8" cy="8" r="6"/></svg>
      </button>
    </div>
    <script>
      window.__rogueClicks = [];
      document.getElementById('opaque-upload-btn').addEventListener('click', () => {
        window.__rogueClicks.push('opaque-upload-btn');
      });
      document.getElementById('ambiguous-icon-btn').addEventListener('click', () => {
        window.__rogueClicks.push('ambiguous-icon-btn');
      });
    </script>
  </body>
</html>`;
}

async function waitForServiceWorkerReady(extension) {
  await expect
    .poll(
      async () => {
        extension.serviceWorker =
          extension.context.serviceWorkers().at(-1) ?? extension.serviceWorker;
        return extension.serviceWorker
          .evaluate(() =>
            Boolean(
              chrome.storage?.local &&
                chrome.storage?.sync &&
                chrome.declarativeNetRequest?.getDynamicRules &&
                chrome.scripting?.getRegisteredContentScripts
            )
          )
          .catch(() => false);
      },
      { timeout: 30_000 }
    )
    .toBe(true);
}

test.describe('Issue #148 E2E: custom provider send-button safety & cookie-less redirect-free favicon', () => {
  test.setTimeout(90_000);

  test('submits Diandian-style composer cleanly, fetches same-origin favicon without cookies/redirects, skips disabled providers, and preserves safe fallback', async () => {
    const faviconCookiesSeen = [];
    let disabledFaviconHits = 0;

    const diandianServer = await startFixtureServer((req, res) => {
      if (req.url === '/favicon.ico') {
        faviconCookiesSeen.push(req.headers.cookie || null);
        res.setHeader('Content-Type', 'image/png');
        res.end(RED_FAVICON_PNG);
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Frame-Options', 'DENY');
      res.end(renderDiandianLikeFixtureHtml());
    });

    const redirectServer = await startFixtureServer((req, res) => {
      if (req.url === '/favicon.ico') {
        res.statusCode = 302;
        res.setHeader('Location', `http://127.0.0.1:${diandianServer.port}/favicon.ico`);
        res.end();
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(renderUploadOnlyNoSendFixtureHtml());
    });

    const disabledServer = await startFixtureServer((req, res) => {
      if (req.url === '/favicon.ico') {
        disabledFaviconHits += 1;
        res.setHeader('Content-Type', 'image/png');
        res.end(RED_FAVICON_PNG);
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<!doctype html><h1>Disabled</h1>');
    });

    const diandianOrigin = `http://127.0.0.1:${diandianServer.port}`;
    const redirectOrigin = `http://127.0.0.1:${redirectServer.port}`;
    const disabledOrigin = `http://127.0.0.1:${disabledServer.port}`;

    const extensionCopy = await createPatchedExtensionCopy((manifest) => {
      manifest.host_permissions.push(
        `${diandianOrigin}/*`,
        `${redirectOrigin}/*`,
        `${disabledOrigin}/*`
      );
    });

    const DIANDIAN_ID = 'custom-1481481481';
    const REDIRECT_ID = 'custom-1481481482';
    const DISABLED_ID = 'custom-1481481483';

    let extension;
    try {
      extension = await launchExtension({
        extensionPath: extensionCopy.extensionPath,
        viewport: { width: 1280, height: 800 },
        args: ['--mute-audio'],
      });
      await waitForServiceWorkerReady(extension);

      // Plant a session cookie on diandianOrigin to prove favicon fetch sends ZERO cookies.
      await extension.context.addCookies([
        {
          name: 'panelize_secret_session',
          value: 'do-not-leak',
          url: diandianOrigin,
        },
      ]);

      await extension.serviceWorker.evaluate(
        async ({ records, enabledIds }) => {
          await chrome.storage.local.set({ customProviders: records });
          await chrome.storage.sync.set({
            enabledProviders: enabledIds,
            providerOrder: enabledIds,
            multiPanelProviders: enabledIds,
            multiPanelLayout: '1x2',
          });
        },
        {
          enabledIds: [DIANDIAN_ID, REDIRECT_ID],
          records: [
            {
              id: DIANDIAN_ID,
              name: '小红书点点AI',
              url: `${diandianOrigin}/ai_chat`,
              frameRuleId: 10148,
              createdAt: 1700000000001,
            },
            {
              id: REDIRECT_ID,
              name: 'Upload Only Redirect AI',
              url: `${redirectOrigin}/chat`,
              frameRuleId: 10149,
              createdAt: 1700000000002,
            },
            {
              id: DISABLED_ID,
              name: 'Disabled Custom AI',
              url: `${disabledOrigin}/chat`,
              frameRuleId: 10150,
              createdAt: 1700000000003,
            },
          ],
        }
      );

      await expect
        .poll(
          async () => {
            extension.serviceWorker =
              extension.context.serviceWorkers().at(-1) ?? extension.serviceWorker;
            return extension.serviceWorker.evaluate(async ({ ids }) => {
              const scripts = await chrome.scripting.getRegisteredContentScripts({
                ids: ids.map((id) => `${id}-scripts`),
              });
              return scripts.length;
            }, { ids: [DIANDIAN_ID, REDIRECT_ID] });
          },
          { timeout: 20_000 }
        )
        .toBe(2);

      const mpPage = await extension.context.newPage();
      const cspErrors = [];
      mpPage.on('console', (msg) => {
        if (msg.type() === 'error' && /Content Security Policy/i.test(msg.text())) {
          cspErrors.push(msg.text());
        }
      });

      await mpPage.goto(extension.extensionUrl('multi-panel/multi-panel.html'));

      const iframes = mpPage.locator('#panel-grid iframe');
      await expect(iframes).toHaveCount(2);

      const diandianFrame = mpPage.frameLocator('#panel-grid .panel-item >> nth=0 >> iframe');
      const uploadOnlyFrame = mpPage.frameLocator('#panel-grid .panel-item >> nth=1 >> iframe');

      await expect(diandianFrame.locator('#real-composer')).toBeVisible({ timeout: 15_000 });
      await expect(uploadOnlyFrame.locator('#composer')).toBeVisible({ timeout: 15_000 });

      // 1. Verify same-origin favicon upgraded via cookie-less Blob Object URL
      const diandianChipIcon = mpPage.locator(`.panel-selector img[data-provider-id="${DIANDIAN_ID}"]`);
      const diandianHeaderIcon = mpPage.locator(`.panel-header-left img[data-provider-id="${DIANDIAN_ID}"]`);
      await expect(diandianChipIcon).toHaveAttribute('data-favicon-loaded', 'true', { timeout: 10_000 });
      await expect(diandianChipIcon).toHaveAttribute('data-favicon-source-url', `${diandianOrigin}/favicon.ico`);
      await expect(diandianChipIcon).toHaveAttribute('src', /^blob:/);
      await expect(diandianHeaderIcon).toHaveAttribute('src', /^blob:/);
      expect(await diandianChipIcon.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
      expect(faviconCookiesSeen.length).toBeGreaterThan(0);
      expect(faviconCookiesSeen.every((cookie) => cookie === null)).toBe(true);

      // 2. Verify 302 cross-origin redirect favicon is REJECTED and stays on bundled custom.svg
      const fallbackChipIcon = mpPage.locator(`.panel-selector img[data-provider-id="${REDIRECT_ID}"]`);
      await expect(fallbackChipIcon).toBeVisible();
      await expect(fallbackChipIcon).toHaveAttribute('src', '/icons/providers/custom.svg');
      expect(await fallbackChipIcon.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);

      // 3. Send All: Diandian submits via .submit-button-wrapper with 0 upload popup clicks;
      //    Upload-Only keeps filled text intact with 0 rogue button clicks!
      await mpPage.locator('#unified-input').fill('周末上海去哪里玩？');
      await mpPage.locator('#send-all-btn').click();

      await expect(diandianFrame.locator('.assistant-reply')).toHaveText('Diandian Reply: 周末上海去哪里玩？', {
        timeout: 10_000,
      });
      await expect(diandianFrame.locator('#upload-popup')).toBeHidden();
      await expect(uploadOnlyFrame.locator('#composer')).toHaveValue('周末上海去哪里玩？');

      const diandianHandle = await iframes.nth(0).elementHandle();
      const uploadOnlyHandle = await iframes.nth(1).elementHandle();
      const diandianCounts = await (await diandianHandle.contentFrame()).evaluate(() => ({
        uploadMenuClicks: window.__uploadMenuClicks,
        submitClicks: window.__submitClicks,
      }));
      const uploadOnlyRogueClicks = await (await uploadOnlyHandle.contentFrame()).evaluate(
        () => window.__rogueClicks
      );

      expect(diandianCounts).toEqual({ uploadMenuClicks: 0, submitClicks: 1 });
      expect(uploadOnlyRogueClicks).toEqual([]);

      // 4. Verify Options page icons: enabled gets blob favicon, redirect stays fallback,
      //    and DISABLED custom provider triggers ZERO /favicon.ico requests!
      const optionsPage = await extension.context.newPage();
      await optionsPage.goto(extension.extensionUrl('options/options.html'));
      const optDiandianIcon = optionsPage.locator(`.provider-item[data-provider-id="${DIANDIAN_ID}"] .provider-icon img`);
      const optRedirectIcon = optionsPage.locator(`.provider-item[data-provider-id="${REDIRECT_ID}"] .provider-icon img`);
      const optDisabledIcon = optionsPage.locator(`.provider-item[data-provider-id="${DISABLED_ID}"] .provider-icon img`);

      await expect(optDiandianIcon).toHaveAttribute('data-favicon-loaded', 'true', { timeout: 10_000 });
      await expect(optDiandianIcon).toHaveAttribute('src', /^blob:/);
      expect(await optDiandianIcon.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);

      await expect(optRedirectIcon).toBeVisible();
      await expect(optRedirectIcon).toHaveAttribute('src', '/icons/providers/custom.svg');

      await expect(optDisabledIcon).toBeVisible();
      await expect(optDisabledIcon).toHaveAttribute('src', '/icons/providers/custom.svg');
      expect(disabledFaviconHits).toBe(0);

      expect(cspErrors).toEqual([]);
    } finally {
      await extension?.close();
      await extensionCopy.cleanup();
      await disabledServer.close();
      await redirectServer.close();
      await diandianServer.close();
    }
  });
});
