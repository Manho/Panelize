import { test, expect } from '@playwright/test';
import { launchExtension, openMultiPanel } from './extension-harness.js';
import { PANEL_PER_PAGE_STORAGE_KEY } from '../../modules/panel-resize.js';

const SAFE_PROVIDERS = ['chatgpt', 'kimi', 'deepseek', 'gemini', 'grok'];

function assertNoClaudeRequests(recorded) {
  expect(recorded).toEqual([]);
}

async function setupSafeProviderRoutes(extension, claudeRequests) {
  extension.context.on('request', (req) => {
    if (/claude\.ai|anthropic\.com/i.test(req.url())) {
      claudeRequests.push(req.url());
    }
  });
  await extension.context.route((url) => url.protocol === 'https:', (route) => {
    const url = route.request().url();
    if (/claude\.ai|anthropic\.com/i.test(url)) {
      claudeRequests.push(url);
      return route.abort();
    }
    return route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html><body style="margin:0;padding:16px;font-family:system-ui"><h2>${url}</h2></body></html>`,
    });
  });
}

function getGridState(page) {
  return page.evaluate(() => {
    const grid = document.getElementById('panel-grid');
    const style = getComputedStyle(grid);
    const rect = grid.getBoundingClientRect();
    const header = grid.querySelector('.panel-header');
    const headerRect = header.getBoundingClientRect();
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;color:var(--grid-scrollbar-thumb);background-color:var(--grid-scrollbar-track);';
    grid.appendChild(probe);
    const probeStyle = getComputedStyle(probe);
    const thumbColor = probeStyle.color;
    const trackColor = probeStyle.backgroundColor;
    probe.remove();

    return {
      clientWidth: grid.clientWidth,
      scrollWidth: grid.scrollWidth,
      maxScrollLeft: grid.scrollWidth - grid.clientWidth,
      scrollLeft: Math.round(grid.scrollLeft),
      offsetHeight: grid.offsetHeight,
      clientHeight: grid.clientHeight,
      scrollbarThickness: grid.offsetHeight - grid.clientHeight,
      gap: style.gap,
      padding: style.padding,
      scrollSnapType: style.scrollSnapType,
      thumbColor,
      trackColor,
      gridRect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
      headerRect: { left: headerRect.left, top: headerRect.top, width: headerRect.width, height: headerRect.height },
    };
  });
}

async function waitForScrollSettle(page, expectedTarget, tolerance = 8) {
  await expect.poll(
    () => page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft)),
    { timeout: 5_000 }
  ).toBeGreaterThanOrEqual(expectedTarget - tolerance);
  await expect.poll(
    () => page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft)),
    { timeout: 5_000 }
  ).toBeLessThanOrEqual(expectedTarget + tolerance);
  // Hold briefly after reaching target to prove scroll-snap does NOT bounce back!
  await page.waitForTimeout(450);
  const settled = await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft));
  expect(Math.abs(settled - expectedTarget)).toBeLessThanOrEqual(tolerance);
  return settled;
}

test.describe('Issue #173 — Wider horizontal scrollbar & mouse-wheel horizontal navigation', () => {
  test.setTimeout(90_000);

  test('renders comfortable 14px theme-aware scrollbar and wheels cleanly across panels on both bottom scrollbar track and .panel-header without snap bounce-back', async () => {
    const extension = await launchExtension({
      viewport: { width: 1440, height: 900 },
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--mute-audio'],
    });
    const claudeRequests = [];
    const runtimeErrors = [];

    try {
      await setupSafeProviderRoutes(extension, claudeRequests);
      await extension.serviceWorker.evaluate(async (key) => {
        await chrome.storage.sync.set({
          theme: 'light',
          [key]: { '1x5': 2 },
        });
      }, PANEL_PER_PAGE_STORAGE_KEY);

      const page = await openMultiPanel(extension, {
        providers: SAFE_PROVIDERS,
        layout: '1x5',
        enabledProviders: SAFE_PROVIDERS,
      });
      page.on('pageerror', (err) => runtimeErrors.push(err.message));

      // 1) Verify widened comfortable scrollbar geometry & Share Snapshot constants preserved
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      const lightState = await getGridState(page);
      expect(lightState.scrollWidth).toBeGreaterThan(lightState.clientWidth * 2);
      expect(lightState.scrollbarThickness).toBeGreaterThanOrEqual(12);
      expect(lightState.scrollbarThickness).toBeLessThanOrEqual(16);
      expect(lightState.gap).toBe('4px');
      expect(lightState.padding).toBe('4px');
      expect(lightState.scrollSnapType).toContain('mandatory');
      expect(lightState.scrollLeft).toBe(0);

      // Verify Dark theme updates scrollbar colors cleanly while keeping 14px thickness
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const darkState = await getGridState(page);
      expect(darkState.scrollbarThickness).toBe(lightState.scrollbarThickness);
      expect(darkState.thumbColor).not.toBe(lightState.thumbColor);
      expect(darkState.trackColor).not.toBe(lightState.trackColor);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));

      // 2) Real mouse.move + mouse.wheel directly over the bottom 14px scrollbar track
      const scrollbarX = Math.round(lightState.gridRect.left + 360);
      const scrollbarY = Math.round(lightState.gridRect.bottom - lightState.scrollbarThickness / 2);

      // Notch 1 right: 0 -> ~718 (Panel 2-3)
      await page.mouse.move(scrollbarX, scrollbarY);
      await page.mouse.wheel(0, 120);
      const stop1 = await waitForScrollSettle(page, 718);

      // Notch 2 right: ~718 -> ~1436 (Panel 3-4)
      await page.mouse.wheel(0, 120);
      const stop2 = await waitForScrollSettle(page, 1436);
      expect(stop2).toBeGreaterThan(stop1 + 500);

      // Notch 3 right: ~1436 -> maxScrollLeft (~2154, Panel 4-5)
      await page.mouse.wheel(0, 120);
      await waitForScrollSettle(page, lightState.maxScrollLeft);

      // Edge boundary: extra wheel down at maxScrollLeft does not glitch or error
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(250);
      const atMax = await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft));
      expect(Math.abs(atMax - lightState.maxScrollLeft)).toBeLessThanOrEqual(8);

      // Wheel up back to start step-by-step
      await page.mouse.wheel(0, -120);
      await waitForScrollSettle(page, 1436);
      await page.mouse.wheel(0, -120);
      await waitForScrollSettle(page, 718);
      await page.mouse.wheel(0, -120);
      await waitForScrollSettle(page, 0);

      // Edge boundary: extra wheel up at 0 stays at 0
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft))).toBe(0);

      // 3) Real mouse.move + mouse.wheel directly over .panel-header
      const headerX = Math.round(lightState.headerRect.left + lightState.headerRect.width / 2);
      const headerY = Math.round(lightState.headerRect.top + lightState.headerRect.height / 2);
      await page.mouse.move(headerX, headerY);
      await page.mouse.wheel(0, 120);
      await waitForScrollSettle(page, 718);

      // Re-measure visible header and wheel left back to 0
      const visibleHeader = await page.evaluate(() => {
        const headers = Array.from(document.querySelectorAll('#panel-grid .panel-header'));
        const onScreen = headers.find((h) => {
          const r = h.getBoundingClientRect();
          return r.left >= 0 && r.left < 500;
        });
        const r = onScreen.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      });
      await page.mouse.move(visibleHeader.x, visibleHeader.y);
      await page.mouse.wheel(0, -120);
      await waitForScrollSettle(page, 0);

      expect(runtimeErrors).toEqual([]);
      assertNoClaudeRequests(claudeRequests);
    } finally {
      await extension.close();
    }
  });

  test('respects strict exclusions: deltaX trackpad swipes, ctrlKey zoom, maximized mode, header <select>, and #unified-input textarea vertical scroll', async () => {
    const extension = await launchExtension({
      viewport: { width: 1440, height: 900 },
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--mute-audio'],
    });
    const claudeRequests = [];
    const runtimeErrors = [];

    try {
      await setupSafeProviderRoutes(extension, claudeRequests);
      await extension.serviceWorker.evaluate(async (key) => {
        await chrome.storage.sync.set({
          theme: 'light',
          [key]: { '1x5': 2 },
        });
      }, PANEL_PER_PAGE_STORAGE_KEY);

      const page = await openMultiPanel(extension, {
        providers: SAFE_PROVIDERS,
        layout: '1x5',
        enabledProviders: SAFE_PROVIDERS,
      });
      page.on('pageerror', (err) => runtimeErrors.push(err.message));

      const state = await getGridState(page);
      const headerX = Math.round(state.headerRect.left + state.headerRect.width / 2);
      const headerY = Math.round(state.headerRect.top + state.headerRect.height / 2);

      // (a) ctrlKey: true zoom gesture MUST NOT be prevented or scroll horizontally
      const ctrlResult = await page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        const ev = new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, cancelable: true, bubbles: true });
        grid.dispatchEvent(ev);
        return { defaultPrevented: ev.defaultPrevented, scrollLeft: grid.scrollLeft };
      });
      expect(ctrlResult.defaultPrevented).toBe(false);
      expect(ctrlResult.scrollLeft).toBe(0);

      // (b) Non-zero deltaX trackpad event MUST NOT be prevented or hijacked into a 718px snap jump
      const deltaXResult = await page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        const ev = new WheelEvent('wheel', { deltaX: 30, deltaY: 10, cancelable: true, bubbles: true });
        grid.dispatchEvent(ev);
        return { defaultPrevented: ev.defaultPrevented, scrollLeft: grid.scrollLeft };
      });
      expect(deltaXResult.defaultPrevented).toBe(false);
      expect(deltaXResult.scrollLeft).toBe(0);

      // (c) <select> inside .panel-header MUST NOT be hijacked
      const selectResult = await page.evaluate(() => {
        const select = document.querySelector('#panel-grid .panel-gemini-account-select');
        const ev = new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true });
        select.dispatchEvent(ev);
        return { defaultPrevented: ev.defaultPrevented, scrollLeft: document.getElementById('panel-grid').scrollLeft };
      });
      expect(selectResult.defaultPrevented).toBe(false);
      expect(selectResult.scrollLeft).toBe(0);

      // (d) Maximized panel mode ignores wheel on .panel-header
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).toHaveClass(/has-maximized-panel/);
      await page.mouse.move(headerX, headerY);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => document.getElementById('panel-grid').scrollLeft)).toBe(0);
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).not.toHaveClass(/has-maximized-panel/);

      // (e) #unified-input textarea scrolls vertically and does NOT move #panel-grid horizontally
      const textarea = page.locator('#unified-input');
      await textarea.fill(Array.from({ length: 20 }, (_, i) => `Line ${i + 1} vertical scroll test`).join('\n'));
      await expect.poll(() => textarea.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      await textarea.evaluate((el) => { el.scrollTop = 0; });
      const box = await textarea.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 120);
      await expect.poll(() => textarea.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.getElementById('panel-grid').scrollLeft)).toBe(0);

      expect(runtimeErrors).toEqual([]);
      assertNoClaudeRequests(claudeRequests);
    } finally {
      await extension.close();
    }
  });

  test('works cleanly in Auto mode (1x4 overflow without data-panels-per-page) without phantom 4px stops', async () => {
    const extension = await launchExtension({
      viewport: { width: 1280, height: 800 },
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--mute-audio'],
    });
    const claudeRequests = [];

    try {
      await setupSafeProviderRoutes(extension, claudeRequests);
      const fourProviders = SAFE_PROVIDERS.slice(0, 4);
      const page = await openMultiPanel(extension, {
        providers: fourProviders,
        layout: '1x4',
        enabledProviders: fourProviders,
      });

      const state = await getGridState(page);
      expect(state.maxScrollLeft).toBeGreaterThan(200);
      expect(state.scrollbarThickness).toBeGreaterThanOrEqual(12);

      // Single wheel notch over bottom scrollbar reaches maxScrollLeft cleanly (no 4px phantom stop!)
      await page.mouse.move(320, Math.round(state.gridRect.bottom - state.scrollbarThickness / 2));
      await page.mouse.wheel(0, 120);
      await waitForScrollSettle(page, state.maxScrollLeft);

      // Single wheel notch up returns cleanly to 0
      await page.mouse.wheel(0, -120);
      await waitForScrollSettle(page, 0);

      assertNoClaudeRequests(claudeRequests);
    } finally {
      await extension.close();
    }
  });
});
