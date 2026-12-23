import { test, expect } from '@playwright/test';
import { launchExtension, openMultiPanel } from './extension-harness.js';
import { renderChatgptFixture } from './fixtures/chatgpt-fixture.js';

function renderGeminiZeroStateFixture({ stallSubmit = false } = {}) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Gemini zero-state fixture</title></head>
<body>
  <input-container>
    <div class="input-area-container">
      <div class="ql-editor" contenteditable="true" role="textbox" aria-label="Enter a prompt here"><p><br></p></div>
      <gem-icon-button class="send-button submit">
        <button id="gemini-send" type="button" aria-label="Send message">
          <mat-icon fonticon="arrow_upward"></mat-icon>
        </button>
      </gem-icon-button>
    </div>
  </input-container>
  <script>
    window.__geminiZeroState = {
      stallSubmit: ${stallSubmit ? 'true' : 'false'},
      clickCount: 0,
      sentTexts: [],
      ricCalls: [],
    };
    const editor = document.querySelector('.ql-editor');
    const sendBtn = document.getElementById('gemini-send');

    sendBtn.addEventListener('click', () => {
      window.__geminiZeroState.clickCount += 1;
      if (window.__geminiZeroState.stallSubmit) {
        // Simulate Gemini zero-state send click failing to land (editor stays populated).
        return;
      }
      const text = (editor.textContent || '').trim();
      setTimeout(() => {
        window.__geminiZeroState.sentTexts.push(text);
        editor.innerHTML = '<p><br></p>';
        const uq = document.createElement('user-query');
        uq.textContent = text;
        document.body.appendChild(uq);
      }, 150);
    });
  </script>
</body>
</html>`;
}

test('Gemini iframe idle shim bounds timeout-less requestIdleCallback and async zero-state Send All succeeds', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: renderGeminiZeroStateFixture({ stallSubmit: false }),
    }));

    const page = await openMultiPanel(extension, { providers: ['gemini'], layout: '1x1' });
    const geminiEditor = page.frameLocator('iframe[src*="gemini"]').locator('.ql-editor');
    await expect(geminiEditor).toBeVisible();

    const geminiFrame = page.frames().find((f) => f.url().startsWith('https://gemini.google.com/'));
    const shimActive = await geminiFrame.evaluate(() => ({
      guardInstalled: Boolean(window[Symbol.for('panelize.geminiIframeIdleShimInstalled')]),
      fnName: window.requestIdleCallback?.name || '',
    }));
    expect(shimActive.guardInstalled).toBe(true);
    expect(shimActive.fnName).toBe('panelizeBoundedRequestIdleCallback');

    await page.locator('#unified-input').fill('Reply with OK only');
    await page.locator('#send-all-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI', { timeout: 6000 });
    await expect(page.locator('#send-status')).toHaveClass(/success/);
    await expect(page.locator('#unified-input')).toHaveValue('');
    await expect(geminiEditor).toHaveText('');

    const fixtureState = await geminiFrame.evaluate(() => window.__geminiZeroState);
    expect(fixtureState.clickCount).toBe(1);
    expect(fixtureState.sentTexts).toEqual(['Reply with OK only']);
  } finally {
    await extension.close();
  }
});

test('Gemini stalled submit reports partial failure, preserves #unified-input, and retries only Gemini on next Send All', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://chatgpt.com/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: renderChatgptFixture({ composer: 'current' }),
    }));
    await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: renderGeminiZeroStateFixture({ stallSubmit: true }),
    }));

    const page = await openMultiPanel(extension, { providers: ['chatgpt', 'gemini'], layout: '1x2' });
    const chatgptEditor = page.frameLocator('iframe[src*="chatgpt"]').locator('[data-composer-placement="thread"] [data-composer-markdown]');
    const geminiEditor = page.frameLocator('iframe[src*="gemini"]').locator('.ql-editor');
    await expect(chatgptEditor).toBeVisible();
    await expect(geminiEditor).toBeVisible();

    const getChatgptFrame = () => page.frames().find((f) => f.url().startsWith('https://chatgpt.com/'));
    const getGeminiFrame = () => page.frames().find((f) => f.url().startsWith('https://gemini.google.com/'));

    await page.locator('#unified-input').fill('Verify honest Gemini submit failure');
    await page.locator('#send-all-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Sent to 1/2; 1 failed', { timeout: 8000 });
    await expect(page.locator('#send-status')).toHaveClass(/partial/);
    await expect(page.locator('#unified-input')).toHaveValue('Verify honest Gemini submit failure');

    // ChatGPT succeeded once; Gemini clicked once without double-clicking and kept its draft.
    const chatgptState1 = await getChatgptFrame().evaluate(() => window.__fixture);
    const geminiState1 = await getGeminiFrame().evaluate(() => window.__geminiZeroState);
    expect(chatgptState1.sentTexts).toEqual(['Verify honest Gemini submit failure']);
    expect(geminiState1.clickCount).toBe(1);
    expect(geminiState1.sentTexts).toEqual([]);
    await expect(geminiEditor).toContainText('Verify honest Gemini submit failure');

    // Once Gemini can submit again, clicking Send All retries ONLY Gemini WITHOUT clearing its
    // retained draft first — proving retry skips duplicate injection and submits a single copy!
    await getGeminiFrame().evaluate(() => {
      window.__geminiZeroState.stallSubmit = false;
    });
    await page.locator('#send-all-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI', { timeout: 6000 });
    await expect(page.locator('#send-status')).toHaveClass(/success/);
    await expect(page.locator('#unified-input')).toHaveValue('');

    const chatgptState2 = await getChatgptFrame().evaluate(() => window.__fixture);
    const geminiState2 = await getGeminiFrame().evaluate(() => window.__geminiZeroState);
    expect(chatgptState2.sentTexts).toEqual(['Verify honest Gemini submit failure']);
    expect(geminiState2.sentTexts).toEqual(['Verify honest Gemini submit failure']);
  } finally {
    await extension.close();
  }
});

test('1x1 Gemini full failure preserves draft and retries with single copy on next Send All', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://gemini.google.com/**', (route) => route.fulfill({
      contentType: 'text/html',
      body: renderGeminiZeroStateFixture({ stallSubmit: true }),
    }));

    const page = await openMultiPanel(extension, { providers: ['gemini'], layout: '1x1' });
    const geminiEditor = page.frameLocator('iframe[src*="gemini"]').locator('.ql-editor');
    await expect(geminiEditor).toBeVisible();

    const getGeminiFrame = () => page.frames().find((f) => f.url().startsWith('https://gemini.google.com/'));

    await page.locator('#unified-input').fill('PROMPT');
    await page.locator('#send-all-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Failed to send', { timeout: 8000 });
    await expect(page.locator('#send-status')).toHaveClass(/error/);
    await expect(page.locator('#unified-input')).toHaveValue('PROMPT');

    const geminiState1 = await getGeminiFrame().evaluate(() => window.__geminiZeroState);
    expect(geminiState1.clickCount).toBe(1);
    expect(geminiState1.sentTexts).toEqual([]);
    await expect(geminiEditor).toContainText('PROMPT');

    // Unstall submit without clearing the retained draft, then retry Send All.
    // Must submit a single "PROMPT" (never "PROMPTPROMPT"), show "Sent to 1 AI", and clear #unified-input.
    await getGeminiFrame().evaluate(() => {
      window.__geminiZeroState.stallSubmit = false;
    });
    await page.locator('#send-all-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI', { timeout: 6000 });
    await expect(page.locator('#send-status')).toHaveClass(/success/);
    await expect(page.locator('#unified-input')).toHaveValue('');
    await expect(geminiEditor).toHaveText('');

    const geminiState2 = await getGeminiFrame().evaluate(() => window.__geminiZeroState);
    expect(geminiState2.clickCount).toBe(2);
    expect(geminiState2.sentTexts).toEqual(['PROMPT']);
  } finally {
    await extension.close();
  }
});
