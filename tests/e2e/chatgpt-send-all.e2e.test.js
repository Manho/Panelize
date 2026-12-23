import { test, expect } from '@playwright/test';
import { launchExtension, openMultiPanel } from './extension-harness.js';
import { renderChatgptFixture } from './fixtures/chatgpt-fixture.js';

test('Send All supports the current ChatGPT composer without a legacy id', async ({}, testInfo) => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://chatgpt.com/**', route => route.fulfill({
      contentType: 'text/html', body: renderChatgptFixture({ composer: 'current' }),
    }));
    const page = await openMultiPanel(extension, { providers: ['chatgpt'] });
    const panel = page.frameLocator('iframe');
    const editor = panel.locator('[data-composer-placement="thread"] [data-composer-markdown]');
    await expect(editor).toBeVisible();

    const readFixture = () => {
      const frame = page.frames().find(candidate => candidate.url().startsWith('https://chatgpt.com/'));
      return frame ? frame.evaluate(() => window.__fixture).catch(() => null) : null;
    };

    await page.locator('#unified-input').fill('Panelize current composer regression');
    await page.locator('#send-all-btn').click();

    await expect.poll(async () => (await readFixture())?.sentTexts)
      .toEqual(['Panelize current composer regression']);
    expect((await readFixture()).straySends).toEqual([]);
    await expect(editor).toHaveText('');
    await expect(panel.locator('[data-composer-placement="home"] [data-composer-markdown]')).toHaveText('');
    await page.screenshot({ path: testInfo.outputPath('chatgpt-send-all.png'), fullPage: true });
  } finally {
    await extension.close();
  }
});

test('direct page reload clears restored sent ChatGPT draft without erasing unsent drafts', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://chatgpt.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: renderChatgptFixture({ composer: 'current', persistDraftOnReload: true }),
    }));
    const page = await openMultiPanel(extension, { providers: ['chatgpt'] });
    const panel = page.frameLocator('iframe');
    const editor = panel.locator('[data-composer-placement="thread"] [data-composer-markdown]');
    await expect(editor).toBeVisible();

    const readFixture = () => {
      const frame = page.frames().find(candidate => candidate.url().startsWith('https://chatgpt.com/'));
      return frame ? frame.evaluate(() => window.__fixture).catch(() => null) : null;
    };

    // 1. Send a prompt via Multi-Panel Send All and wait for confirmed submission
    await page.locator('#unified-input').fill('Sent prompt before browser reload');
    await page.locator('#send-all-btn').click();
    await expect.poll(async () => (await readFixture())?.sentTexts)
      .toEqual(['Sent prompt before browser reload']);
    await expect(editor).toHaveText('');

    // 2. Directly reload the Multi-Panel page (not clicking New Chat)
    await page.reload();
    await expect(editor).toBeVisible();
    await page.waitForTimeout(450);
    await expect(editor).toHaveText('');
    await expect(page.locator('#unified-input')).toBeFocused();

    // 3. Fill an unsent draft (without sending) and reload -> must be preserved
    await page.locator('#unified-input').fill('Unsent draft to keep');
    await page.locator('#fill-input-btn').click();
    await expect(editor).toHaveText('Unsent draft to keep');
    await page.reload();
    await expect(editor).toBeVisible();
    await expect(editor).toHaveText('Unsent draft to keep');
  } finally {
    await extension.close();
  }
});

test('skips hidden fallback prompt-textarea and fills/sends visible ProseMirror when private composer attributes are removed (#151)', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://chatgpt.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
<html>
<head><meta charset="utf-8"><title>ChatGPT variant DOM fixture</title></head>
<body>
  <main>
    <form>
      <textarea id="prompt-textarea" style="display: none"></textarea>
      <div class="ProseMirror" contenteditable="true" role="textbox" aria-label="Ask ChatGPT"><p><br></p></div>
      <button type="submit" aria-label="Send">Send</button>
    </form>
  </main>
  <script>
    window.__variantFixture = { sentTexts: [] };
    const editor = document.querySelector('main form .ProseMirror');
    const sendBtn = document.querySelector('button[aria-label="Send"]');
    document.querySelector('form').addEventListener('submit', e => e.preventDefault());
    sendBtn.addEventListener('click', () => {
      window.__variantFixture.sentTexts.push(editor.textContent);
      editor.innerHTML = '<p><br></p>';
    });
  </script>
</body>
</html>`,
    }));

    const page = await openMultiPanel(extension, { providers: ['chatgpt'] });
    const panel = page.frameLocator('iframe');
    const editor = panel.locator('main form .ProseMirror');
    await expect(editor).toBeVisible();

    await page.locator('#unified-input').fill('Variant composer fill');
    await page.locator('#fill-input-btn').click();
    await expect(page.locator('#send-status')).toHaveText('Filled 1 input');
    await expect(editor).toHaveText('Variant composer fill');
    await expect(page.locator('#unified-input')).toHaveValue('');

    const hiddenValue = await page.frames()
      .find(f => f.url().startsWith('https://chatgpt.com/'))
      .evaluate(() => document.getElementById('prompt-textarea')?.value || '');
    expect(hiddenValue).toBe('');

    await page.locator('#unified-input').fill(' and send');
    await page.locator('#send-all-btn').click();
    await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI');

    const sentTexts = await page.frames()
      .find(f => f.url().startsWith('https://chatgpt.com/'))
      .evaluate(() => window.__variantFixture.sentTexts);
    expect(sentTexts).toEqual(['Variant composer fill and send']);
  } finally {
    await extension.close();
  }
});

test('reports real failure and preserves unified input when ChatGPT has no visible editor in single-panel and multi-panel fills (#151)', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    await extension.context.route('https://chatgpt.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
<html>
<head><meta charset="utf-8"><title>ChatGPT broken DOM fixture</title></head>
<body>
  <main>
    <form>
      <textarea id="prompt-textarea" style="display: none"></textarea>
    </form>
  </main>
</body>
</html>`,
    }));
    await extension.context.route('https://gemini.google.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Gemini fixture</title></head>
<body>
  <div class="input-area-container">
    <div class="ql-editor" contenteditable="true" role="textbox" aria-label="Enter a prompt here"></div>
    <button type="button" aria-label="Send message">Send</button>
  </div>
</body>
</html>`,
    }));

    const page = await openMultiPanel(extension, { providers: ['chatgpt', 'gemini'], layout: '1x2' });
    const geminiEditor = page.frameLocator('iframe[src*="gemini"]').locator('.ql-editor');
    await expect(geminiEditor).toBeVisible();

    await page.locator('#unified-input').fill('Keep this prompt on partial failure');
    await page.locator('#fill-input-btn').click();

    await expect(page.locator('#send-status')).toHaveText('Filled 1/2; 1 failed', { timeout: 6000 });
    await expect(page.locator('#send-status')).toHaveClass(/partial/);
    await expect(geminiEditor).toHaveText('Keep this prompt on partial failure');
    await expect(page.locator('#unified-input')).toHaveValue('Keep this prompt on partial failure');

    const hiddenValue = await page.frames()
      .find(f => f.url().startsWith('https://chatgpt.com/'))
      .evaluate(() => document.getElementById('prompt-textarea')?.value || '');
    expect(hiddenValue).toBe('');

    // P1-1: Once ChatGPT mounts its visible composer, clicking Fill again with the unchanged
    // draft retries ONLY ChatGPT without duplicating text in Gemini, then clears #unified-input.
    const chatgptFrame = page.frames().find(f => f.url().startsWith('https://chatgpt.com/'));
    await chatgptFrame.evaluate(() => {
      const form = document.querySelector('main form');
      const editor = document.createElement('div');
      editor.className = 'ProseMirror';
      editor.setAttribute('contenteditable', 'true');
      editor.setAttribute('role', 'textbox');
      editor.innerHTML = '<p><br></p>';
      form.appendChild(editor);
    });

    await page.locator('#fill-input-btn').click();
    await expect(page.locator('#send-status')).toHaveText('Filled 1 input', { timeout: 6000 });
    await expect(page.locator('#send-status')).toHaveClass(/success/);
    await expect(page.locator('#unified-input')).toHaveValue('');
    await expect(page.frameLocator('iframe[src*="chatgpt"]').locator('main form .ProseMirror'))
      .toHaveText('Keep this prompt on partial failure');
    // Gemini must NOT have received a duplicate append!
    await expect(geminiEditor).toHaveText('Keep this prompt on partial failure');
  } finally {
    await extension.close();
  }
});
