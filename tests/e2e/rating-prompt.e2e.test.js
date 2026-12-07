import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  createPatchedExtensionCopy,
  getTabUrls,
  launchExtension,
  openMultiPanel,
} from './extension-harness.js';
import { renderChatgptFixture } from './fixtures/chatgpt-fixture.js';
import {
  CWS_EXTENSION_ID,
  EDGE_EXTENSION_ID,
  RATING_PROMPT_REVIEW_URL,
  RATING_PROMPT_STORAGE_KEY,
} from '../../modules/rating-prompt.js';

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const readRatingState = (extension) => extension.serviceWorker.evaluate(
  async (key) => (await chrome.storage.local.get(key))[key],
  RATING_PROMPT_STORAGE_KEY
);

function deriveExtensionIdFromSpki(spkiDer) {
  const digest = crypto.createHash('sha256').update(spkiDer).digest().subarray(0, 16);
  let id = '';
  for (const byte of digest) {
    id += String.fromCharCode(97 + (byte >> 4));
    id += String.fromCharCode(97 + (byte & 0x0f));
  }
  return id;
}

async function createStoreMatchedExtensionCopy(store = 'cws') {
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const extensionId = deriveExtensionIdFromSpki(spkiDer);
  const patched = await createPatchedExtensionCopy((manifest) => {
    manifest.key = spkiDer.toString('base64');
  });
  const ratingModulePath = path.join(patched.extensionPath, 'modules/rating-prompt.js');
  const source = await readFile(ratingModulePath, 'utf8');
  const updatedSource = store === 'edge'
    ? source.replace(
        `export const EDGE_EXTENSION_ID = '${EDGE_EXTENSION_ID}';`,
        `export const EDGE_EXTENSION_ID = '${extensionId}';`
      )
    : source.replace(
        `export const CWS_EXTENSION_ID = '${CWS_EXTENSION_ID}';`,
        `export const CWS_EXTENSION_ID = '${extensionId}';`
      );
  await writeFile(ratingModulePath, updatedSource, 'utf8');
  return { ...patched, expectedExtensionId: extensionId };
}

function createCwsMatchedExtensionCopy() {
  return createStoreMatchedExtensionCopy('cws');
}

async function openWithRatingState(extension, state, { composer = 'current' } = {}) {
  await extension.context.route('https://chatgpt.com/**', route => route.fulfill({
    contentType: 'text/html', body: renderChatgptFixture({ composer }),
  }));
  if (state) {
    await extension.serviceWorker.evaluate(
      (items) => chrome.storage.local.set(items),
      { [RATING_PROMPT_STORAGE_KEY]: state }
    );
  }
  const page = await openMultiPanel(extension, { providers: ['chatgpt'] });
  const editorSelector = composer === 'legacy'
    ? '#prompt-textarea'
    : '[data-composer-placement="thread"] [data-composer-markdown]';
  await expect(page.frameLocator('iframe').locator(editorSelector)).toBeVisible();
  return page;
}

async function sendAll(page, text) {
  await page.locator('#unified-input').fill(text);
  await page.locator('#send-all-btn').click();
  await expect(page.locator('#send-status')).toHaveText(/Sent to 1 AI/);
}

test('unpacked / non-store runtime ID suppresses the rating banner while still counting sends locally', async () => {
  const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
  try {
    expect(extension.extensionId).not.toBe(CWS_EXTENSION_ID);
    const page = await openWithRatingState(extension, { sendCount: 19, nextPromptAt: 20, dismissed: false });
    const banner = page.locator('#rating-banner');
    await expect(banner).toBeHidden();

    await sendAll(page, 'Unpacked build send 20');
    await expect.poll(async () => (await readRatingState(extension))?.sendCount).toBe(20);
    await expect(banner).toBeHidden();
  } finally {
    await extension.close();
  }
});

test('the store-neutral rating banner appears on the 20th Send All (including attachment Submit) and "Later" snoozes it for 50 sends', async ({}, testInfo) => {
  const patched = await createCwsMatchedExtensionCopy();
  const extension = await launchExtension({
    extensionPath: patched.extensionPath,
    viewport: { width: 1280, height: 800 },
  });
  try {
    expect(extension.extensionId).toBe(patched.expectedExtensionId);
    const page = await openWithRatingState(
      extension,
      { sendCount: 18, nextPromptAt: 20, dismissed: false },
      { composer: 'legacy' }
    );
    const banner = page.locator('#rating-banner');
    await expect(banner).toBeHidden();

    await sendAll(page, 'Rating prompt send 19');
    await expect.poll(async () => (await readRatingState(extension))?.sendCount).toBe(19);
    await expect(banner).toBeHidden();

    // 20th send via attachment Fill -> explicit Submit proves triggerSendButtons() increments sendCount
    await page.locator('#image-file-input').setInputFiles({
      name: 'pixel.png',
      mimeType: 'image/png',
      buffer: PNG_BYTES,
    });
    await page.locator('#unified-input').fill('Rating prompt attachment send 20');
    await page.locator('#send-all-btn').click();
    await expect(page.locator('#send-all-btn')).toHaveAttribute('data-pending-submit', 'true');
    await page.locator('#send-all-btn').click();
    await expect(page.locator('#send-status')).toHaveText(/Sent to 1 AI/);

    await expect.poll(async () => (await readRatingState(extension))?.sendCount).toBe(20);
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Enjoying Panelize? Leave a quick rating');
    await expect(banner).not.toContainText(/Chrome Web Store/i);
    await page.screenshot({ path: testInfo.outputPath('rating-banner.png') });

    await page.locator('#rating-later-btn').click();
    await expect(banner).toBeHidden();
    await expect.poll(() => readRatingState(extension))
      .toEqual({ sendCount: 20, nextPromptAt: 70, dismissed: false });

    await page.reload();
    await expect(page.locator('#panel-grid iframe')).toHaveCount(1);
    await expect(banner).toBeHidden();
  } finally {
    await extension.close();
    await patched.cleanup();
  }
});

test('"Rate" opens the store reviews page and never shows the banner again', async () => {
  const patched = await createCwsMatchedExtensionCopy();
  const extension = await launchExtension({
    extensionPath: patched.extensionPath,
    viewport: { width: 1280, height: 800 },
  });
  try {
    const page = await openWithRatingState(extension, { sendCount: 20, nextPromptAt: 20, dismissed: false });
    const banner = page.locator('#rating-banner');
    await expect(banner).toBeVisible();

    // The store page is never loaded: the harness blocks its host, and Chrome
    // tears the page down when a route fulfills a Web Store document. The tab
    // is checked by the exact URL the extension opened it with.
    const tabsBefore = await getTabUrls(page);
    await page.locator('#rating-rate-btn').click();
    // A new target reports an empty URL until its navigation starts.
    await expect.poll(async () => (await getTabUrls(page)).filter(url => !tabsBefore.includes(url)))
      .toEqual([RATING_PROMPT_REVIEW_URL]);

    await expect(banner).toBeHidden();
    await expect.poll(async () => (await readRatingState(extension))?.dismissed).toBe(true);
  } finally {
    await extension.close();
    await patched.cleanup();
  }
});

test('"Rate" opens the Microsoft Edge Add-ons detail page when running under the Edge store extension ID', async () => {
  const patched = await createStoreMatchedExtensionCopy('edge');
  const extension = await launchExtension({
    extensionPath: patched.extensionPath,
    viewport: { width: 1280, height: 800 },
  });
  try {
    expect(extension.extensionId).toBe(patched.expectedExtensionId);
    const page = await openWithRatingState(extension, { sendCount: 20, nextPromptAt: 20, dismissed: false });
    const banner = page.locator('#rating-banner');
    await expect(banner).toBeVisible();

    const tabsBefore = await getTabUrls(page);
    await page.locator('#rating-rate-btn').click();
    await expect.poll(async () => (await getTabUrls(page)).filter(url => !tabsBefore.includes(url)))
      .toEqual([`https://microsoftedge.microsoft.com/addons/detail/panelize/${patched.expectedExtensionId}`]);

    await expect(banner).toBeHidden();
    await expect.poll(async () => (await readRatingState(extension))?.dismissed).toBe(true);
  } finally {
    await extension.close();
    await patched.cleanup();
  }
});

test('"Don\'t ask again" hides the banner for good', async () => {
  const patched = await createCwsMatchedExtensionCopy();
  const extension = await launchExtension({
    extensionPath: patched.extensionPath,
    viewport: { width: 1280, height: 800 },
  });
  try {
    const page = await openWithRatingState(extension, { sendCount: 25, nextPromptAt: 20, dismissed: false });
    const banner = page.locator('#rating-banner');
    await expect(banner).toBeVisible();

    await page.locator('#rating-never-btn').click();
    await expect(banner).toBeHidden();
    await expect.poll(async () => (await readRatingState(extension))?.dismissed).toBe(true);

    await sendAll(page, 'Rating prompt after opting out');
    await expect.poll(async () => (await readRatingState(extension))?.sendCount).toBe(26);
    await expect(banner).toBeHidden();
  } finally {
    await extension.close();
    await patched.cleanup();
  }
});
