import { test, expect } from '@playwright/test';
import { launchExtension, openMultiPanel } from './extension-harness.js';

const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');

function renderDeepSeekFixture() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>DeepSeek #134 Fixture</title></head>
<body>
  <main id="deepseek-composer">
    <textarea id="deepseek-editor" placeholder="Message DeepSeek" rows="2"></textarea>
    <input id="deepseek-file" type="file" multiple accept="image/*,.pdf,.docx,.txt" style="display:none" />
    <div id="deepseek-previews"></div>
    <div role="button" tabindex="0" id="deepseek-send" class="ds-button ds-button--primary ds-button--filled">Send</div>
  </main>
  <script>
    const editor = document.getElementById('deepseek-editor');
    const fileInput = document.getElementById('deepseek-file');
    const previews = document.getElementById('deepseek-previews');
    const sendBtn = document.getElementById('deepseek-send');
    window.__fixture = {
      uploadedFiles: [],
      sentPayloads: [],
      get editorValue() { return editor.value; },
      get previewCount() { return previews.children.length; },
    };

    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      if (!file) return;
      window.__fixture.uploadedFiles.push(file.name);
      const chip = document.createElement('div');
      chip.className = 'ds-file-card';
      chip.dataset.fileName = file.name;
      chip.textContent = file.name;
      previews.appendChild(chip);
    });

    sendBtn.addEventListener('click', () => {
      if (sendBtn.classList.contains('ds-button--disabled')) return;
      window.__fixture.sentPayloads.push({
        text: editor.value,
        previews: previews.children.length,
      });
      editor.value = '';
      previews.innerHTML = '';
    });
  </script>
</body>
</html>`;
}

function renderKimiFixture({ failFirstUpload = false, disableSendButton = false } = {}) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Kimi #134 Fixture</title></head>
<body>
  <div id="chat-box">
    <div class="chat-editor">
      <div class="chat-input-editor" contenteditable="true" role="textbox"></div>
      <input class="hidden-input" type="file" multiple style="display:none" />
      <div id="kimi-previews"></div>
      <div class="send-button-container${disableSendButton ? ' disabled' : ''}">Send</div>
    </div>
  </div>
  <script>
    const editor = document.querySelector('.chat-input-editor');
    const fileInput = document.querySelector('input.hidden-input');
    const previews = document.getElementById('kimi-previews');
    const sendBtn = document.querySelector('.send-button-container');
    window.__fixture = {
      allowUploadSuccess: ${failFirstUpload ? 'false' : 'true'},
      uploadedFiles: [],
      sentPayloads: [],
      get editorText() { return editor.textContent || ''; },
      get previewCount() { return previews.children.length; },
    };

    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      if (!file) return;
      window.__fixture.uploadedFiles.push(file.name);
      const card = document.createElement('div');
      card.className = window.__fixture.allowUploadSuccess ? 'file-card success' : 'file-card error';
      card.dataset.fileName = file.name;
      card.textContent = file.name;
      previews.appendChild(card);
    });

    sendBtn.addEventListener('click', () => {
      if (sendBtn.classList.contains('disabled')) return;
      window.__fixture.sentPayloads.push({
        text: editor.textContent || '',
        previews: previews.children.length,
      });
      editor.textContent = '';
      previews.innerHTML = '';
    });
  </script>
</body>
</html>`;
}

function renderChatgptSubmitDisabledFixture() {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>ChatGPT Disabled Send Fixture</title></head>
<body>
  <form>
    <div data-composer-placement="thread">
      <div id="prompt-textarea" data-composer-markdown contenteditable="true" role="textbox"></div>
      <input id="chatgpt-file" type="file" multiple style="display:none" />
      <div id="chatgpt-previews"></div>
      <button type="button" data-testid="send-button" disabled>Send</button>
    </div>
  </form>
  <script>
    const editor = document.getElementById('prompt-textarea');
    const fileInput = document.getElementById('chatgpt-file');
    const previews = document.getElementById('chatgpt-previews');
    const sendBtn = document.querySelector('button[data-testid="send-button"]');
    window.__fixture = {
      uploadedFiles: [],
      sentPayloads: [],
      enableSend() { sendBtn.disabled = false; },
    };

    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      if (!file) return;
      window.__fixture.uploadedFiles.push(file.name);
      const chip = document.createElement('div');
      chip.setAttribute('data-testid', 'file-attachment-chip');
      chip.textContent = file.name;
      previews.appendChild(chip);
    });

    sendBtn.addEventListener('click', () => {
      if (sendBtn.disabled) return;
      window.__fixture.sentPayloads.push({
        text: editor.textContent || '',
        previews: previews.children.length,
      });
      editor.textContent = '';
      previews.innerHTML = '';
    });
  </script>
</body>
</html>`;
}

test.describe('Issue #134: explicit attachment Fill -> Submit workflow, Clear safety, and per-panel submit results', () => {
  test.setTimeout(90_000);

  test('partial-failure Clear preserves cleanly filled panels, editing invalidates Submit state, and Submit sends only ready panels', async ({}, testInfo) => {
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    const consoleErrors = [];
    try {
      await extension.context.route('https://chat.deepseek.com/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: renderDeepSeekFixture() })
      );
      await extension.context.route('https://www.kimi.com/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: renderKimiFixture({ failFirstUpload: true }) })
      );

      const page = await openMultiPanel(extension, { providers: ['deepseek', 'kimi'], layout: '1x2' });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      const readState = (host) => {
        const frame = page.frames().find((f) => f.url().startsWith(`https://${host}/`));
        return frame ? frame.evaluate(() => ({ ...window.__fixture, editorValue: window.__fixture.editorValue, editorText: window.__fixture.editorText, previewCount: window.__fixture.previewCount })).catch(() => null) : null;
      };
      await expect.poll(async () => Boolean(await readState('chat.deepseek.com'))).toBe(true);
      await expect.poll(async () => Boolean(await readState('www.kimi.com'))).toBe(true);

      // Attach PDF + text and fill -> DeepSeek succeeds, Kimi fails
      await page.locator('#image-file-input').setInputFiles({
        name: 'report.pdf',
        mimeType: 'application/pdf',
        buffer: PDF_BYTES,
      });
      await page.locator('#unified-input').fill('Review report.pdf');
      await page.locator('#send-all-btn').click();

      await expect(page.locator('#send-status')).toHaveText('Filled 1/2; 1 failed', { timeout: 20000 });
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Submit (1/2)');
      await expect(page.locator('#pending-submit-hint')).toBeVisible();
      await expect(page.locator('#fill-input-btn')).toHaveAttribute('data-retry-failed', 'true');

      await page.screenshot({ path: testInfo.outputPath('issue-134-partial-pending-submit.png') });

      // First Clear during partial failure: clears composer & failed Kimi ONLY; DeepSeek stays filled and ready to submit!
      await page.locator('#clear-all-btn').click();
      await expect(page.locator('#unified-input')).toHaveValue('');
      await expect(page.locator('.attachment-doc-chip')).toHaveCount(0);
      await expect(page.locator('#fill-input-btn')).toHaveAttribute('data-retry-failed', 'false');
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Submit (1/2)');

      await expect.poll(async () => (await readState('www.kimi.com'))?.editorText).toBe('');
      expect((await readState('chat.deepseek.com')).editorValue).toBe('Review report.pdf');
      expect((await readState('chat.deepseek.com')).previewCount).toBe(1);

      // Now click Submit (1/2) -> submits ONLY DeepSeek!
      await page.locator('#send-all-btn').click();
      await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI', { timeout: 10000 });
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'false');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Send All');
      await expect(page.locator('#pending-submit-hint')).toBeHidden();

      expect((await readState('chat.deepseek.com')).sentPayloads).toEqual([
        { text: 'Review report.pdf', previews: 1 },
      ]);
      expect((await readState('www.kimi.com')).sentPayloads).toEqual([]);

      // Verify editing composer invalidates pending-submit state cleanly (and 390px narrow layout has zero overflow)
      const kimiFrame = page.frames().find((f) => f.url().startsWith('https://www.kimi.com/'));
      await kimiFrame.evaluate(() => {
        document.getElementById('kimi-previews').innerHTML = '';
        window.__fixture.allowUploadSuccess = true;
      });
      await page.locator('#image-file-input').setInputFiles({
        name: 'report2.pdf',
        mimeType: 'application/pdf',
        buffer: PDF_BYTES,
      });
      await page.locator('#unified-input').fill('Second pass');
      await page.locator('#send-all-btn').click();
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true', { timeout: 20000 });
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Submit');

      // Check 390px narrow viewport while hint is visible -> zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      const overflowAt390 = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflowAt390).toBe(false);
      await page.screenshot({ path: testInfo.outputPath('issue-134-pending-submit-390px.png') });
      await page.setViewportSize({ width: 1280, height: 800 });

      // Typing in unified input exits pending-submit state back to Send All
      await page.locator('#unified-input').fill('Brand new question');
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'false');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Send All');
      await expect(page.locator('#pending-submit-hint')).toBeHidden();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await extension.close();
    }
  });

  test('reports real per-panel submit failure when one panel send button is disabled and retries only that panel on next Submit', async () => {
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    const consoleErrors = [];
    try {
      await extension.context.route('https://chat.deepseek.com/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: renderDeepSeekFixture() })
      );
      await extension.context.route('https://chatgpt.com/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: renderChatgptSubmitDisabledFixture() })
      );

      const page = await openMultiPanel(extension, { providers: ['deepseek', 'chatgpt'], layout: '1x2' });
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      const readState = (host) => {
        const frame = page.frames().find((f) => f.url().startsWith(`https://${host}/`));
        return frame ? frame.evaluate(() => window.__fixture).catch(() => null) : null;
      };
      await expect.poll(async () => Boolean(await readState('chat.deepseek.com'))).toBe(true);
      await expect.poll(async () => Boolean(await readState('chatgpt.com'))).toBe(true);

      await page.locator('#image-file-input').setInputFiles({
        name: 'spec.pdf',
        mimeType: 'application/pdf',
        buffer: PDF_BYTES,
      });
      await page.locator('#unified-input').fill('Check disabled submit button');
      await page.locator('#send-all-btn').click();

      await expect(page.locator('#send-status')).toHaveText('Filled 2 inputs', { timeout: 20000 });
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Submit');

      // Submit pass 1: DeepSeek succeeds, ChatGPT send button is disabled -> MUST report real 1/2 partial result!
      await page.locator('#send-all-btn').click();
      await expect(page.locator('#send-status')).toHaveText('Sent to 1/2; 1 failed', { timeout: 10000 });
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true');
      await expect(page.locator('#send-all-btn .btn-text')).toHaveText('Submit (1/2)');

      expect((await readState('chat.deepseek.com')).sentPayloads).toHaveLength(1);
      expect((await readState('chatgpt.com')).sentPayloads).toHaveLength(0);

      // ChatGPT finishes uploading and enables its send button -> clicking Submit (1/2) sends ONLY ChatGPT!
      const chatgptFrame = page.frames().find((f) => f.url().startsWith('https://chatgpt.com/'));
      await chatgptFrame.evaluate(() => window.__fixture.enableSend());
      await page.locator('#send-all-btn').click();

      await expect(page.locator('#send-status')).toHaveText('Sent to 1 AI', { timeout: 10000 });
      await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'false');
      expect((await readState('chat.deepseek.com')).sentPayloads).toHaveLength(1);
      expect((await readState('chatgpt.com')).sentPayloads).toHaveLength(1);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    } finally {
      await extension.close();
    }
  });
});
