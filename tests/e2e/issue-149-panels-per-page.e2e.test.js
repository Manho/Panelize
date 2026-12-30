import { test, expect } from '@playwright/test';
import { launchExtension, openMultiPanel } from './extension-harness.js';
import {
  PANEL_COLUMN_WEIGHTS_KEY,
  PANEL_PER_PAGE_STORAGE_KEY,
  PANEL_RESIZE_MIN_WIDTH,
} from '../../modules/panel-resize.js';

function getColumnWidths(page) {
  return page.evaluate(() => Array.from(
    document.querySelectorAll('#panel-grid .panel-item'),
    panel => Math.round(panel.getBoundingClientRect().width)
  ));
}

function getGridMetrics(page) {
  return page.evaluate(() => {
    const grid = document.getElementById('panel-grid');
    const items = Array.from(grid.querySelectorAll(':scope > .panel-item'));
    const gridRect = grid.getBoundingClientRect();
    return {
      clientWidth: grid.clientWidth,
      scrollWidth: grid.scrollWidth,
      scrollLeft: grid.scrollLeft,
      widths: items.map(el => Math.round(el.getBoundingClientRect().width)),
      rights: items.map(el => Math.round(el.getBoundingClientRect().right - gridRect.left)),
    };
  });
}

async function setRangeSlider(locator, value) {
  await locator.evaluate((input, next) => {
    input.value = String(next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function dragHandle(page, index, deltaX) {
  const box = await page.locator('.panel-resize-handle').nth(index).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + deltaX / 2, y, { steps: 4 });
  await page.mouse.move(x + deltaX, y, { steps: 4 });
  await page.mouse.up();
}

test.describe('Issue #149 — Opt-in Panels per page', () => {
  test('1x5 starts in Auto, switches to 2 per page with horizontal scroll, persists across reload, keeps 1x3 Auto, and resets cleanly', async () => {
    test.setTimeout(90_000);
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    try {
      await extension.context.route(url => url.protocol === 'https:', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>provider</title><body><div style="padding:16px">provider</div></body>',
      }));

      const providers = ['chatgpt', 'kimi', 'deepseek', 'gemini', 'grok'];
      const page = await openMultiPanel(extension, {
        providers,
        layout: '1x5',
        enabledProviders: providers,
      });

      // (a) Starts in Auto: exact default 1x5 widths (400px each on 1280px viewport).
      await expect.poll(() => getColumnWidths(page)).toEqual([400, 400, 400, 400, 400]);

      // Open Layout modal and verify Auto is active.
      await page.click('#layout-btn');
      await expect(page.locator('#layout-modal')).toBeVisible();
      await expect(page.locator('#layout-per-page-layout-badge')).toHaveText('1x5');
      await expect(page.locator('#layout-panels-per-page-value')).toHaveText('Auto');
      await expect(page.locator('#layout-panels-per-page-reset')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('#layout-panels-per-page-slider')).toHaveAttribute('max', '5');

      // Switch to 2 per page.
      await setRangeSlider(page.locator('#layout-panels-per-page-slider'), 2);
      await expect(page.locator('#layout-panels-per-page-value')).toHaveText('2 per page');
      await expect(page.locator('#layout-panels-per-page-reset')).toHaveAttribute('aria-pressed', 'false');
      await page.click('#close-layout-modal');

      // Verify exactly 2 full panels fill the 1280px viewport (1272px content - 4px gap) / 2 = 634px,
      // and panels 3-5 are reachable via horizontal scrolling.
      const twoPerPage = await getGridMetrics(page);
      expect(twoPerPage.widths).toHaveLength(5);
      twoPerPage.widths.forEach((w) => expect(Math.abs(w - 634)).toBeLessThanOrEqual(2));
      expect(twoPerPage.scrollWidth).toBeGreaterThan(twoPerPage.clientWidth * 2);
      expect(Math.abs(twoPerPage.rights[1] - (twoPerPage.clientWidth - 4))).toBeLessThanOrEqual(2);

      // Verify horizontal scroll reaches panel 5 cleanly.
      await page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        grid.scrollLeft = grid.scrollWidth;
      });
      await expect.poll(() => page.evaluate(() => document.getElementById('panel-grid').scrollLeft)).toBeGreaterThan(1000);

      // Verify storage persisted per-layout and survives reload.
      const storedAfterSet = await page.evaluate(
        key => chrome.storage.sync.get(key),
        PANEL_PER_PAGE_STORAGE_KEY
      );
      expect(storedAfterSet[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x5': 2 });

      await page.reload();
      await expect(page.locator('#panel-grid iframe')).toHaveCount(5);
      await expect.poll(async () => (await getColumnWidths(page)).every(w => Math.abs(w - 634) <= 2)).toBe(true);

      // (b) Switch to 1x3: 1x3 stays in Auto (3 visible columns filling viewport ~421px each),
      // and 1x5's saved entry is NOT clobbered.
      await page.click('#layout-btn');
      await page.click('[data-layout="1x3"]');
      await expect(page.locator('#panel-grid')).toHaveClass(/layout-1x3/);
      await expect(page.locator('#panel-grid iframe')).toHaveCount(3);
      const threeAuto = await getGridMetrics(page);
      expect(threeAuto.widths).toHaveLength(3);
      threeAuto.widths.forEach((w) => expect(Math.abs(w - 421)).toBeLessThanOrEqual(2));
      expect(threeAuto.scrollWidth).toBeLessThanOrEqual(threeAuto.clientWidth + 1);

      await page.click('#layout-btn');
      await expect(page.locator('#layout-per-page-layout-badge')).toHaveText('1x3');
      await expect(page.locator('#layout-panels-per-page-value')).toHaveText('Auto');

      // Non-1xN (2x2) disables the control and shows the localized explanation.
      await page.click('[data-layout="2x2"]');
      await expect(page.locator('#panel-grid')).toHaveClass(/layout-2x2/);
      await page.click('#layout-btn');
      await expect(page.locator('#layout-panels-per-page-slider')).toBeDisabled();
      await expect(page.locator('#layout-per-page-hint')).toBeVisible();

      // Switch back to 1x5: 2 per page is still preserved!
      await page.click('[data-layout="1x5"]');
      await expect(page.locator('#panel-grid')).toHaveClass(/layout-1x5/);
      await expect(page.locator('#panel-grid iframe')).toHaveCount(5);
      await expect.poll(async () => (await getColumnWidths(page)).every(w => Math.abs(w - 634) <= 2)).toBe(true);

      // (d) Clicking Reset / Auto restores original 1x5 Auto layout (400px each) and removes '1x5' from storage.
      await page.click('#layout-btn');
      await page.click('#layout-panels-per-page-reset');
      await expect(page.locator('#layout-panels-per-page-value')).toHaveText('Auto');
      await expect(page.locator('#layout-panels-per-page-reset')).toHaveAttribute('aria-pressed', 'true');
      await page.click('#close-layout-modal');
      await expect.poll(() => getColumnWidths(page)).toEqual([400, 400, 400, 400, 400]);

      const storedAfterReset = await page.evaluate(
        key => chrome.storage.sync.get(key),
        PANEL_PER_PAGE_STORAGE_KEY
      );
      expect(storedAfterReset[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({});
    } finally {
      await extension.close();
    }
  });

  test('manually dragging a divider in per-page mode switches cleanly to custom weights and survives reload & maximize', async () => {
    test.setTimeout(90_000);
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    try {
      await extension.context.route(url => url.protocol === 'https:', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>provider</title>',
      }));

      // Pre-seed 1x5=2 and 1x12=4 to prove dragging 1x5 only clears 1x5 and preserves 1x12.
      await extension.serviceWorker.evaluate(async (key) => {
        await chrome.storage.sync.set({ [key]: { '1x5': 2, '1x12': 4 } });
      }, PANEL_PER_PAGE_STORAGE_KEY);

      const providers = ['chatgpt', 'kimi', 'deepseek', 'gemini', 'grok'];
      const page = await openMultiPanel(extension, {
        providers,
        layout: '1x5',
        enabledProviders: providers,
      });

      await expect.poll(async () => (await getColumnWidths(page)).every(w => Math.abs(w - 634) <= 2)).toBe(true);
      await expect(page.locator('.panel-resize-handle')).toHaveCount(4);

      // Drag handle 0 by +90px: column 0 grows to ~724px, others stay ~634px.
      await dragHandle(page, 0, 90);
      const dragged = await getColumnWidths(page);
      expect(Math.abs(dragged[0] - 724)).toBeLessThanOrEqual(3);
      dragged.slice(1).forEach((w) => expect(Math.abs(w - 634)).toBeLessThanOrEqual(3));

      // Per-page entry for 1x5 is cleared, 1x12 is preserved, weights for 1x5 are saved.
      const storedPerPage = await page.evaluate(
        key => chrome.storage.sync.get(key),
        PANEL_PER_PAGE_STORAGE_KEY
      );
      expect(storedPerPage[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x12': 4 });

      const storedWeights = await page.evaluate(
        key => chrome.storage.local.get(key),
        PANEL_COLUMN_WEIGHTS_KEY
      );
      expect(storedWeights[PANEL_COLUMN_WEIGHTS_KEY]['1x5']).toHaveLength(5);

      // Survives maximize + restore without losing dragged widths.
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).toHaveClass(/has-maximized-panel/);
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).not.toHaveClass(/has-maximized-panel/);
      await expect.poll(() => getColumnWidths(page)).toEqual(dragged);

      // Survives full page reload.
      await page.reload();
      await expect(page.locator('#panel-grid iframe')).toHaveCount(5);
      await expect.poll(() => getColumnWidths(page)).toEqual(dragged);

      // Layout modal shows Auto (since per-page mode was exited), and clicking Auto resets custom weights.
      await page.click('#layout-btn');
      await expect(page.locator('#layout-panels-per-page-value')).toHaveText('Auto');
      await page.click('#layout-panels-per-page-reset');
      await page.click('#close-layout-modal');
      await expect.poll(() => getColumnWidths(page)).toEqual([400, 400, 400, 400, 400]);
    } finally {
      await extension.close();
    }
  });

  test('narrow viewports enforce readability floor and Options stays live-synced without toast spam', async () => {
    test.setTimeout(90_000);
    const extension = await launchExtension({ viewport: { width: 1280, height: 800 } });
    try {
      await extension.context.route(url => url.protocol === 'https:', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>provider</title>',
      }));

      const providers = ['chatgpt', 'kimi', 'deepseek', 'gemini', 'grok'];
      const multiPage = await openMultiPanel(extension, {
        providers,
        layout: '1x5',
        enabledProviders: providers,
      });

      // Open Options page in a second tab and test live sync + zero toast spam on input.
      const optionsPage = await extension.context.newPage();
      await optionsPage.goto(extension.extensionUrl('options/options.html'));
      await expect(optionsPage.locator('#options-panels-per-page-layout-badge')).toHaveText('1x5');
      await expect(optionsPage.locator('#options-panels-per-page-value')).toHaveText('Auto');

      // Firing `input` updates label smoothly WITHOUT showing status toast or writing storage.
      await optionsPage.locator('#options-panels-per-page-slider').evaluate((input) => {
        input.value = '3';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await expect(optionsPage.locator('#options-panels-per-page-value')).toHaveText('3 per page');
      await expect(optionsPage.locator('#status-success')).not.toHaveClass(/show/);

      // Firing `change` commits once, shows status toast, and live-syncs the open Multi-Panel tab.
      await optionsPage.locator('#options-panels-per-page-slider').evaluate((input) => {
        input.value = '2';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await expect(optionsPage.locator('#status-success')).toHaveClass(/show/);
      await expect.poll(async () => (await getColumnWidths(multiPage)).every(w => Math.abs(w - 634) <= 2)).toBe(true);

      // Resize Multi-Panel viewport down to 360px: readability floor prevents crushing below PANEL_RESIZE_MIN_WIDTH.
      await multiPage.setViewportSize({ width: 360, height: 700 });
      await expect.poll(async () => {
        const widths = await getColumnWidths(multiPage);
        return widths.length === 5 && widths.every(w => w >= PANEL_RESIZE_MIN_WIDTH);
      }).toBe(true);
      const narrowWidths = await getColumnWidths(multiPage);
      // At 360px (352px content), effective per-page clamps to 1 full readable column (~352px).
      narrowWidths.forEach((w) => expect(w).toBeGreaterThanOrEqual(340));

      // Resize to 600px: 2 per page fits above 200px floor (~294px each).
      await multiPage.setViewportSize({ width: 600, height: 700 });
      await expect.poll(async () => {
        const widths = await getColumnWidths(multiPage);
        return widths.every(w => Math.abs(w - 294) <= 3);
      }).toBe(true);

      // Resetting from Multi-Panel Layout modal live-syncs Options back to Auto.
      await multiPage.setViewportSize({ width: 1280, height: 800 });
      await multiPage.click('#layout-btn');
      await multiPage.click('#layout-panels-per-page-reset');
      await expect(optionsPage.locator('#options-panels-per-page-value')).toHaveText('Auto');
      await expect(optionsPage.locator('#options-panels-per-page-reset')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await extension.close();
    }
  });
});
