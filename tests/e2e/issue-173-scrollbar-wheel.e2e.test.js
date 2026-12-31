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
    const thumbStyle = getComputedStyle(grid, '::-webkit-scrollbar-thumb');
    const trackStyle = getComputedStyle(grid, '::-webkit-scrollbar-track');
    const rect = grid.getBoundingClientRect();
    const header = grid.querySelector('.panel-header');
    const headerRect = header.getBoundingClientRect();
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;color:var(--grid-scrollbar-thumb);background-color:var(--grid-scrollbar-track);';
    grid.appendChild(probe);
    const probeStyle = getComputedStyle(probe);
    const tokenThumbColor = probeStyle.color;
    const tokenTrackColor = probeStyle.backgroundColor;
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
      thumbColor: thumbStyle.backgroundColor,
      trackColor: trackStyle.backgroundColor,
      tokenThumbColor,
      tokenTrackColor,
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
      expect(lightState.scrollLeft).toBeLessThanOrEqual(4);
      expect(lightState.thumbColor).not.toBe('');
      expect(lightState.thumbColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(lightState.thumbColor).toBe(lightState.tokenThumbColor);
      expect(lightState.trackColor).toBe(lightState.tokenTrackColor);

      // Verify Dark theme updates real ::-webkit-scrollbar-thumb & track computed styles while keeping 14px thickness
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const darkState = await getGridState(page);
      expect(darkState.scrollbarThickness).toBe(lightState.scrollbarThickness);
      expect(darkState.thumbColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(darkState.thumbColor).toBe(darkState.tokenThumbColor);
      expect(darkState.trackColor).toBe(darkState.tokenTrackColor);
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
      const startRestScrollLeft = await waitForScrollSettle(page, 0);
      expect(startRestScrollLeft).toBeLessThanOrEqual(4);

      // Edge boundary: extra wheel up at start stays unchanged
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(250);
      const afterExtraWheelUp = await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft));
      expect(afterExtraWheelUp).toBe(startRestScrollLeft);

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
        const beforeScrollLeft = Math.round(grid.scrollLeft);
        const ev = new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, cancelable: true, bubbles: true });
        grid.dispatchEvent(ev);
        return {
          defaultPrevented: ev.defaultPrevented,
          beforeScrollLeft,
          scrollLeft: Math.round(grid.scrollLeft),
        };
      });
      expect(ctrlResult.beforeScrollLeft).toBeLessThanOrEqual(4);
      expect(ctrlResult.defaultPrevented).toBe(false);
      expect(ctrlResult.scrollLeft).toBe(ctrlResult.beforeScrollLeft);

      // (b) Non-zero deltaX trackpad event MUST NOT be prevented or hijacked into a 718px snap jump
      const deltaXResult = await page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        const beforeScrollLeft = Math.round(grid.scrollLeft);
        const ev = new WheelEvent('wheel', { deltaX: 30, deltaY: 10, cancelable: true, bubbles: true });
        grid.dispatchEvent(ev);
        return {
          defaultPrevented: ev.defaultPrevented,
          beforeScrollLeft,
          scrollLeft: Math.round(grid.scrollLeft),
        };
      });
      expect(deltaXResult.beforeScrollLeft).toBeLessThanOrEqual(4);
      expect(deltaXResult.defaultPrevented).toBe(false);
      expect(deltaXResult.scrollLeft).toBe(deltaXResult.beforeScrollLeft);

      // (c) <select> inside .panel-header MUST NOT be hijacked
      const selectResult = await page.evaluate(() => {
        const grid = document.getElementById('panel-grid');
        const beforeScrollLeft = Math.round(grid.scrollLeft);
        const select = document.querySelector('#panel-grid .panel-gemini-account-select');
        const ev = new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true });
        select.dispatchEvent(ev);
        return {
          defaultPrevented: ev.defaultPrevented,
          beforeScrollLeft,
          scrollLeft: Math.round(grid.scrollLeft),
        };
      });
      expect(selectResult.beforeScrollLeft).toBeLessThanOrEqual(4);
      expect(selectResult.defaultPrevented).toBe(false);
      expect(selectResult.scrollLeft).toBe(selectResult.beforeScrollLeft);

      // (d) Maximized panel mode ignores wheel on .panel-header
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).toHaveClass(/has-maximized-panel/);
      const beforeMaxScrollLeft = await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft));
      expect(beforeMaxScrollLeft).toBeLessThanOrEqual(4);
      await page.mouse.move(headerX, headerY);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(250);
      expect(await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft))).toBe(beforeMaxScrollLeft);
      await page.locator('.maximize-panel-btn').first().click();
      await expect(page.locator('#panel-grid')).not.toHaveClass(/has-maximized-panel/);

      // (e) #unified-input textarea scrolls vertically and does NOT move #panel-grid horizontally
      const textarea = page.locator('#unified-input');
      await textarea.fill(Array.from({ length: 20 }, (_, i) => `Line ${i + 1} vertical scroll test`).join('\n'));
      await expect.poll(() => textarea.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      await textarea.evaluate((el) => { el.scrollTop = 0; });
      const beforeTextareaScrollLeft = await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft));
      expect(beforeTextareaScrollLeft).toBeLessThanOrEqual(4);
      const box = await textarea.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 120);
      await expect.poll(() => textarea.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft))).toBe(beforeTextareaScrollLeft);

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

  test('P1 & P2-1: decaying trackpad inertia streams (gentle/medium/flick) step strictly 1 panel on 1x5 & 1x10, fast discrete clicks step 1-for-1, and mid-swipe vertical jitter does not jump', async () => {
    const extension = await launchExtension({
      viewport: { width: 1440, height: 900 },
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--mute-audio'],
    });
    const claudeRequests = [];
    const runtimeErrors = [];

    function buildDecayingStream(peak, durationMs, intervalMs = 16) {
      const count = Math.max(2, Math.floor(durationMs / intervalMs) + 1);
      return Array.from({ length: count }, (_, i) => {
        const progress = i / (count - 1);
        return Math.max(1, Math.round(peak * Math.pow(1 - progress, 1.6)));
      });
    }

    async function replayWheelStream(cdp, x, y, packets, intervalMs = 16) {
      // Dispatch packets on a true hardware cadence without blocking the next
      // packet on Chromium's smooth-scroll CDP ACK (which otherwise stalls ~500ms
      // mid-stream and fabricates a real half-second pause between packets).
      const sends = [];
      for (const { deltaX, deltaY } of packets) {
        sends.push(cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x,
          y,
          deltaX,
          deltaY,
        }));
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      await Promise.all(sends);
    }

    try {
      await setupSafeProviderRoutes(extension, claudeRequests);
      await extension.serviceWorker.evaluate(async (key) => {
        await chrome.storage.sync.set({
          theme: 'light',
          [key]: { '1x5': 2, '1x10': 2 },
        });
      }, PANEL_PER_PAGE_STORAGE_KEY);

      // 1) Replay all 3 decaying inertia profiles on 1x5 (2 per page) over .panel-header & bottom scrollbar
      const page1x5 = await openMultiPanel(extension, {
        providers: SAFE_PROVIDERS,
        layout: '1x5',
        enabledProviders: SAFE_PROVIDERS,
      });
      page1x5.on('pageerror', (err) => runtimeErrors.push(err.message));

      const cdp5 = await page1x5.context().newCDPSession(page1x5);
      const state5 = await getGridState(page1x5);
      const sbX = Math.round(state5.gridRect.left + 360);
      const sbY = Math.round(state5.gridRect.bottom - state5.scrollbarThickness / 2);
      const hdrX = Math.round(state5.headerRect.left + state5.headerRect.width / 2);
      const hdrY = Math.round(state5.headerRect.top + state5.headerRect.height / 2);

      const profiles = [
        { name: 'gentle', peak: 15, durationMs: 350, pt: [hdrX, hdrY] },
        { name: 'medium', peak: 40, durationMs: 700, pt: [sbX, sbY] },
        { name: 'flick', peak: 60, durationMs: 1100, pt: [hdrX, hdrY] },
      ];

      for (const profile of profiles) {
        await page1x5.evaluate(() => {
          const g = document.getElementById('panel-grid');
          g.scrollTo({ left: 0, behavior: 'auto' });
        });
        await page1x5.waitForTimeout(250);
        const packets = buildDecayingStream(profile.peak, profile.durationMs, 16)
          .map((deltaY) => ({ deltaX: 0, deltaY }));
        await replayWheelStream(cdp5, profile.pt[0], profile.pt[1], packets, 16);
        await waitForScrollSettle(page1x5, 718);
      }

      // Fast discrete mouse-wheel clicks (120px separated by 180ms quiet gaps) step 1-for-1 across 3 panels
      await page1x5.evaluate(() => {
        document.getElementById('panel-grid').scrollTo({ left: 0, behavior: 'auto' });
      });
      await page1x5.waitForTimeout(250);
      await page1x5.mouse.move(sbX, sbY);
      for (let i = 0; i < 3; i += 1) {
        await page1x5.mouse.wheel(0, 120);
        await page1x5.waitForTimeout(180);
      }
      await waitForScrollSettle(page1x5, state5.maxScrollLeft);

      // P2-1: 20-event horizontal swipe with { deltaX: 0, deltaY: 1 } injected mid-swipe causes 0 programmatic jumps
      await page1x5.evaluate(() => {
        const g = document.getElementById('panel-grid');
        g.scrollTo({ left: 0, behavior: 'auto' });
        window.__scrollToCalls = 0;
        const orig = g.scrollTo.bind(g);
        g.scrollTo = (...args) => {
          window.__scrollToCalls += 1;
          return orig(...args);
        };
      });
      await page1x5.waitForTimeout(250);
      const swipePackets = Array.from({ length: 20 }, (_, i) => (
        i === 9 || i === 14 ? { deltaX: 0, deltaY: 1 } : { deltaX: 20, deltaY: 0 }
      ));
      await replayWheelStream(cdp5, hdrX, hdrY, swipePackets, 16);
      await page1x5.waitForTimeout(250);
      expect(await page1x5.evaluate(() => window.__scrollToCalls)).toBe(0);
      await cdp5.detach();
      await page1x5.close();

      // 2) On 1x10 (2 per page): clean flick, deltaX-jittered flick, fast discrete Windows spins (60/80/100ms), and accelerating spin
      const tenProviders = [...SAFE_PROVIDERS, ...SAFE_PROVIDERS];
      const page1x10 = await openMultiPanel(extension, {
        providers: tenProviders,
        layout: '1x10',
        enabledProviders: SAFE_PROVIDERS,
      });
      page1x10.on('pageerror', (err) => runtimeErrors.push(err.message));

      const cdp10 = await page1x10.context().newCDPSession(page1x10);
      const state10 = await getGridState(page1x10);
      const hdr10X = Math.round(state10.headerRect.left + state10.headerRect.width / 2);
      const hdr10Y = Math.round(state10.headerRect.top + state10.headerRect.height / 2);
      const sb10X = Math.round(state10.gridRect.left + 360);
      const sb10Y = Math.round(state10.gridRect.bottom - state10.scrollbarThickness / 2);

      // (a) Clean heavy flick (peak 60 / 1100ms) -> strictly 1 panel step!
      const flickPackets = buildDecayingStream(60, 1100, 16).map((deltaY) => ({ deltaX: 0, deltaY }));
      await replayWheelStream(cdp10, hdr10X, hdr10Y, flickPackets, 16);
      await waitForScrollSettle(page1x10, 718);

      // (b) deltaX-jittered flick (packet #10 = { deltaX: 1, deltaY: 47 }) -> still strictly 1 panel step!
      await page1x10.evaluate(() => {
        document.getElementById('panel-grid').scrollTo({ left: 0, behavior: 'auto' });
      });
      await page1x10.waitForTimeout(250);
      const jitteredFlickPackets = buildDecayingStream(60, 1100, 16).map((deltaY, idx) => (
        idx === 10 ? { deltaX: 1, deltaY: 47 } : { deltaX: 0, deltaY }
      ));
      await replayWheelStream(cdp10, hdr10X, hdr10Y, jitteredFlickPackets, 16);
      await waitForScrollSettle(page1x10, 718);

      // (c) Fast discrete Windows mouse spins: 15 notches of 120px at 60ms, 80ms, and 100ms -> advances >= 4 panels!
      for (const spacingMs of [60, 80, 100]) {
        await page1x10.evaluate(() => {
          document.getElementById('panel-grid').scrollTo({ left: 0, behavior: 'auto' });
        });
        await page1x10.waitForTimeout(250);
        const spinPackets = Array.from({ length: 15 }, () => ({ deltaX: 0, deltaY: 120 }));
        await replayWheelStream(cdp10, sb10X, sb10Y, spinPackets, spacingMs);
        await expect.poll(
          () => page1x10.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft)),
          { timeout: 5_000 }
        ).toBeGreaterThanOrEqual(4 * 718 - 16);
      }

      // (d) Accelerating spin [4, 12, 28, 60, 90, 120, 120, 120] at 60ms -> advances >= 2 panels!
      await page1x10.evaluate(() => {
        document.getElementById('panel-grid').scrollTo({ left: 0, behavior: 'auto' });
      });
      await page1x10.waitForTimeout(250);
      const accelPackets = [4, 12, 28, 60, 90, 120, 120, 120].map((deltaY) => ({ deltaX: 0, deltaY }));
      await replayWheelStream(cdp10, sb10X, sb10Y, accelPackets, 60);
      await expect.poll(
        () => page1x10.evaluate(() => Math.round(document.getElementById('panel-grid').scrollLeft)),
        { timeout: 5_000 }
      ).toBeGreaterThanOrEqual(2 * 718 - 16);

      await cdp10.detach();

      expect(runtimeErrors).toEqual([]);
      assertNoClaudeRequests(claudeRequests);
    } finally {
      await extension.close();
    }
  });

  test('P2-2: wide 2560px 1-per-page panels accept a second notch at 600ms mid-flight without swallowing it', async () => {
    const extension = await launchExtension({
      viewport: { width: 2560, height: 900 },
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--mute-audio'],
    });
    const claudeRequests = [];

    try {
      await setupSafeProviderRoutes(extension, claudeRequests);
      await extension.serviceWorker.evaluate(async (key) => {
        await chrome.storage.sync.set({
          theme: 'light',
          [key]: { '1x5': 1 },
        });
      }, PANEL_PER_PAGE_STORAGE_KEY);

      const page = await openMultiPanel(extension, {
        providers: SAFE_PROVIDERS,
        layout: '1x5',
        enabledProviders: SAFE_PROVIDERS,
      });

      const state = await getGridState(page);
      expect(state.clientWidth).toBe(2560);
      const sbX = 400;
      const sbY = Math.round(state.gridRect.bottom - state.scrollbarThickness / 2);

      // Fire notch 1 (0 -> 2556) and notch 2 after 600ms while smooth scroll may still be in flight
      await page.mouse.move(sbX, sbY);
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(600);
      await page.mouse.wheel(0, 120);

      // Must reach panel 2 (~5112), NOT get swallowed at panel 1 (~2556)!
      await waitForScrollSettle(page, 5112, 16);
      assertNoClaudeRequests(claudeRequests);
    } finally {
      await extension.close();
    }
  });
});
