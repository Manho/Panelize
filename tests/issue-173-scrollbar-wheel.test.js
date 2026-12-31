import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computePanelGridSnapTargets,
  createPanelGridWheelHandler,
  isPanelGridWheelTarget,
  resolveNextPanelGridScrollTarget,
} from '../multi-panel/multi-panel.js';
import { STITCH_GRID_GAP, STITCH_GRID_PADDING } from '../modules/snapshot-stitch.js';

const MULTI_PANEL_CSS = readFileSync(
  resolve(process.cwd(), 'multi-panel/multi-panel.css'),
  'utf8'
);

function createMockPanelGrid({
  clientWidth = 1440,
  scrollWidth = 3594,
  scrollLeft = 0,
  paddingLeft = 4,
  scrollPaddingLeft = 4,
  itemLefts = [4, 722, 1440, 2158, 2876],
  itemWidth = 714,
} = {}) {
  const grid = document.createElement('div');
  grid.id = 'panel-grid';
  grid.className = 'layout-1x5';
  grid.style.paddingLeft = `${paddingLeft}px`;
  if (scrollPaddingLeft > 0) {
    grid.style.scrollPaddingLeft = `${scrollPaddingLeft}px`;
  }

  let currentScrollLeft = scrollLeft;
  Object.defineProperty(grid, 'clientWidth', { configurable: true, get: () => clientWidth });
  Object.defineProperty(grid, 'scrollWidth', { configurable: true, get: () => scrollWidth });
  Object.defineProperty(grid, 'scrollLeft', {
    configurable: true,
    get: () => currentScrollLeft,
    set: (v) => { currentScrollLeft = v; },
  });
  grid.getBoundingClientRect = () => ({
    left: 0,
    top: 52,
    right: clientWidth,
    bottom: 852,
    width: clientWidth,
    height: 800,
  });

  const scrollCalls = [];
  grid.scrollTo = vi.fn((opts) => {
    scrollCalls.push(opts);
    if (opts && typeof opts.left === 'number') {
      currentScrollLeft = opts.left;
    }
  });

  const resizeLayer = document.createElement('div');
  resizeLayer.className = 'panel-resize-handles';
  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'panel-resize-handle';
  resizeLayer.appendChild(resizeHandle);
  grid.appendChild(resizeLayer);

  const items = itemLefts.map((left, idx) => {
    const item = document.createElement('div');
    item.className = 'panel-item';
    item.id = `panel-${idx}`;
    item.getBoundingClientRect = () => ({
      left: left - currentScrollLeft,
      top: 56,
      right: left - currentScrollLeft + itemWidth,
      bottom: 834,
      width: itemWidth,
      height: 778,
    });

    const header = document.createElement('div');
    header.className = 'panel-header';
    const name = document.createElement('span');
    name.className = 'panel-provider-name';
    name.textContent = `Provider ${idx + 1}`;
    const btn = document.createElement('button');
    btn.className = 'refresh-panel-btn';
    const select = document.createElement('select');
    select.className = 'panel-gemini-account-select';
    header.append(name, btn, select);

    const frameWrap = document.createElement('div');
    frameWrap.className = 'panel-iframe-container';
    const iframe = document.createElement('iframe');
    frameWrap.appendChild(iframe);

    item.append(header, frameWrap);
    grid.appendChild(item);
    return item;
  });

  document.body.appendChild(grid);
  return {
    grid,
    items,
    resizeHandle,
    scrollCalls,
    setScrollLeft(v) { currentScrollLeft = v; },
  };
}

function makeWheelEvent(target, overrides = {}) {
  const event = {
    target,
    deltaX: 0,
    deltaY: 120,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault: vi.fn(function preventDefault() {
      this.defaultPrevented = true;
    }),
    ...overrides,
  };
  return event;
}

describe('Issue #173 — Comfortable #panel-grid horizontal scrollbar CSS & geometry', () => {
  it('widens #panel-grid scrollbar cleanly across Chromium/Edge and Firefox while keeping Share Snapshot geometry intact', () => {
    const gridBlockMatch = MULTI_PANEL_CSS.match(/#panel-grid\s*\{[\s\S]*?\n\}/);
    expect(gridBlockMatch).not.toBeNull();
    const gridBlock = gridBlockMatch[0];

    expect(gridBlock).toContain(`gap: ${STITCH_GRID_GAP}px;`);
    expect(gridBlock).toContain(`padding: ${STITCH_GRID_PADDING}px;`);
    expect(gridBlock).toContain('scroll-snap-type: x mandatory;');
    expect(gridBlock).toContain('scroll-behavior: smooth;');
    expect(gridBlock).toContain('scrollbar-width: auto;');
    expect(gridBlock).not.toContain('scrollbar-width: thin;');
    expect(gridBlock).toContain('scrollbar-color: var(--grid-scrollbar-thumb) var(--grid-scrollbar-track);');

    // High-contrast preference override
    expect(MULTI_PANEL_CSS).toContain('@media (prefers-contrast: more)');

    // Chromium/WebKit custom comfortable scrollbar (resets scrollbar-color: auto so Chromium 121+ renders it)
    const webkitBlockMatch = MULTI_PANEL_CSS.match(
      /@supports\s+selector\(::-webkit-scrollbar\)\s*\{[\s\S]*?\n\}/
    );
    expect(webkitBlockMatch).not.toBeNull();
    const webkitBlock = webkitBlockMatch[0];
    expect(webkitBlock).toContain('scrollbar-color: auto;');
    expect(webkitBlock).toMatch(/#panel-grid::-webkit-scrollbar\s*\{[^}]*height:\s*(1[2-4])px;/);
    expect(webkitBlock).toContain('#panel-grid::-webkit-scrollbar-thumb:hover');
    expect(webkitBlock).toContain('#panel-grid::-webkit-scrollbar-thumb:active');
  });
});

describe('Issue #173 — Mouse-wheel horizontal navigation helpers', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.className = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('isPanelGridWheelTarget', () => {
    it('accepts #panel-grid itself, resize handles, and .panel-header chrome (including text nodes)', () => {
      const { grid, items, resizeHandle } = createMockPanelGrid();
      const header = items[0].querySelector('.panel-header');
      const nameSpan = header.querySelector('.panel-provider-name');
      const refreshBtn = header.querySelector('.refresh-panel-btn');

      expect(isPanelGridWheelTarget(grid, grid)).toBe(true);
      expect(isPanelGridWheelTarget(grid, resizeHandle)).toBe(true);
      expect(isPanelGridWheelTarget(grid, header)).toBe(true);
      expect(isPanelGridWheelTarget(grid, nameSpan)).toBe(true);
      expect(isPanelGridWheelTarget(grid, nameSpan.firstChild)).toBe(true);
      expect(isPanelGridWheelTarget(grid, refreshBtn)).toBe(true);
    });

    it('rejects <select> controls inside .panel-header, panel iframe area, input bar, modals, menus, and nested vertical scrollables', () => {
      const { grid, items } = createMockPanelGrid();
      const select = items[0].querySelector('select');
      const iframeWrap = items[0].querySelector('.panel-iframe-container');
      const iframe = items[0].querySelector('iframe');

      expect(isPanelGridWheelTarget(grid, select)).toBe(false);
      expect(isPanelGridWheelTarget(grid, iframeWrap)).toBe(false);
      expect(isPanelGridWheelTarget(grid, iframe)).toBe(false);
      expect(isPanelGridWheelTarget(grid, items[0])).toBe(false);

      // Elements outside #panel-grid (input bar, modal, menu)
      const inputBar = document.createElement('footer');
      inputBar.id = 'input-bar';
      const textarea = document.createElement('textarea');
      textarea.id = 'unified-input';
      inputBar.appendChild(textarea);
      document.body.appendChild(inputBar);
      expect(isPanelGridWheelTarget(grid, inputBar)).toBe(false);
      expect(isPanelGridWheelTarget(grid, textarea)).toBe(false);

      // Nested vertically scrollable container inside .panel-header
      const nestedScrollable = document.createElement('div');
      nestedScrollable.style.overflowY = 'auto';
      Object.defineProperty(nestedScrollable, 'scrollHeight', { value: 200 });
      Object.defineProperty(nestedScrollable, 'clientHeight', { value: 50 });
      const nestedChild = document.createElement('span');
      nestedScrollable.appendChild(nestedChild);
      items[0].querySelector('.panel-header').appendChild(nestedScrollable);
      expect(isPanelGridWheelTarget(grid, nestedChild)).toBe(false);
    });
  });

  describe('computePanelGridSnapTargets & resolveNextPanelGridScrollTarget', () => {
    it('computes exact snap stops for 1x5 2-per-page layout (scroll-padding-left: 4px)', () => {
      const { grid } = createMockPanelGrid({
        clientWidth: 1440,
        scrollWidth: 3594,
        paddingLeft: 4,
        scrollPaddingLeft: 4,
        itemLefts: [4, 722, 1440, 2158, 2876],
        itemWidth: 714,
      });

      const targets = computePanelGridSnapTargets(grid);
      expect(targets).toEqual([0, 718, 1436, 2154]);

      expect(resolveNextPanelGridScrollTarget(0, 1, targets)).toBe(718);
      expect(resolveNextPanelGridScrollTarget(718, 1, targets)).toBe(1436);
      expect(resolveNextPanelGridScrollTarget(1436, 1, targets)).toBe(2154);
      expect(resolveNextPanelGridScrollTarget(2154, 1, targets)).toBeNull();

      expect(resolveNextPanelGridScrollTarget(2154, -1, targets)).toBe(1436);
      expect(resolveNextPanelGridScrollTarget(1436, -1, targets)).toBe(718);
      expect(resolveNextPanelGridScrollTarget(718, -1, targets)).toBe(0);
      expect(resolveNextPanelGridScrollTarget(0, -1, targets)).toBeNull();
    });

    it('normalizes Panel 0 offsetLeft=4 to 0 in Auto mode (no 4px phantom stop)', () => {
      const { grid } = createMockPanelGrid({
        clientWidth: 1280,
        scrollWidth: 2024,
        paddingLeft: 4,
        scrollPaddingLeft: 0,
        itemLefts: [4, 408, 812, 1216, 1620],
        itemWidth: 400,
      });

      const targets = computePanelGridSnapTargets(grid);
      expect(targets).toEqual([0, 408, 744]);
      expect(resolveNextPanelGridScrollTarget(0, 1, targets)).toBe(408);
      expect(resolveNextPanelGridScrollTarget(4, 1, targets)).toBe(408);
      expect(resolveNextPanelGridScrollTarget(4, -1, targets)).toBeNull();
    });

    it('handles custom dragged uneven column widths cleanly', () => {
      const { grid } = createMockPanelGrid({
        clientWidth: 1280,
        scrollWidth: 2700,
        paddingLeft: 4,
        scrollPaddingLeft: 0,
        itemLefts: [4, 732, 1286, 1924],
        itemWidth: 634,
      });

      const targets = computePanelGridSnapTargets(grid);
      expect(targets).toEqual([0, 732, 1286, 1420]);
    });
  });

  describe('createPanelGridWheelHandler', () => {
    function buildDecayingStream(peak, durationMs, intervalMs = 16) {
      const count = Math.max(2, Math.floor(durationMs / intervalMs) + 1);
      const deltas = [];
      for (let i = 0; i < count; i += 1) {
        const progress = i / (count - 1);
        const value = Math.max(1, Math.round(peak * Math.pow(1 - progress, 1.6)));
        deltas.push(value);
      }
      return deltas;
    }

    function createLayoutGrid(panelCount, panelWidth = 714, clientWidth = 1440) {
      const gap = 4;
      const padding = 4;
      const itemLefts = Array.from({ length: panelCount }, (_, i) => padding + i * (panelWidth + gap));
      const scrollWidth = padding * 2 + panelCount * panelWidth + (panelCount - 1) * gap;
      return createMockPanelGrid({
        clientWidth,
        scrollWidth,
        paddingLeft: padding,
        scrollPaddingLeft: padding,
        itemLefts,
        itemWidth: panelWidth,
      });
    }

    it('advances and retreats 1 panel per discrete wheel notch, coalesces bursts, and anchors mid-flight steps', () => {
      let fakeNow = 1000;
      const { grid, items, setScrollLeft } = createMockPanelGrid();
      const handler = createPanelGridWheelHandler(grid, {
        quietGapMs: 120,
        pendingTargetTimeoutMs: 1500,
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });

      // Keep smooth animation simulated by not jumping scrollLeft immediately inside scrollTo
      grid.scrollTo.mockImplementation(() => {});

      // Notch 1 on #panel-grid scrollbar track
      const ev1 = makeWheelEvent(grid, { deltaY: 120 });
      expect(handler(ev1)).toBe(true);
      expect(ev1.preventDefault).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });

      // Coalesced burst event 40ms later -> prevented, no second scrollTo
      fakeNow += 40;
      const evBurst = makeWheelEvent(grid, { deltaY: 120 });
      expect(handler(evBurst)).toBe(true);
      expect(evBurst.preventDefault).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).toHaveBeenCalledTimes(1);

      // Deliberate second notch after quiet gap (>= 120ms since last event) while animation is mid-way at 350px
      fakeNow += 140;
      setScrollLeft(350);
      const ev2 = makeWheelEvent(items[0].querySelector('.panel-header'), { deltaY: 3, deltaMode: 1 });
      expect(handler(ev2)).toBe(true);
      expect(grid.scrollTo).toHaveBeenCalledTimes(2);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 1436, behavior: 'smooth' });

      // Direction reversal while still animating toward 1436 -> smoothly returns to 718
      fakeNow += 160;
      setScrollLeft(900);
      const evBack = makeWheelEvent(grid, { deltaY: -120 });
      expect(handler(evBack)).toBe(true);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });

      // At left boundary (scrollLeft=0), wheel up does not throw or call scrollTo
      fakeNow += 600;
      setScrollLeft(0);
      grid.dispatchEvent(new Event('scrollend'));
      grid.scrollTo.mockClear();
      const evAtStart = makeWheelEvent(grid, { deltaY: -120 });
      expect(handler(evAtStart)).toBe(true);
      expect(evAtStart.preventDefault).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).not.toHaveBeenCalled();

      // At right boundary (scrollLeft=2154), wheel down does not throw or call scrollTo
      fakeNow += 200;
      setScrollLeft(2154);
      const evAtEnd = makeWheelEvent(grid, { deltaY: 120 });
      expect(handler(evAtEnd)).toBe(true);
      expect(evAtEnd.preventDefault).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).not.toHaveBeenCalled();

      handler.dispose();
    });

    it('P1: moves strictly 1 panel across decaying trackpad inertia streams (gentle/medium/flick) on both 1x5 and 1x10', () => {
      const profiles = [
        { name: 'gentle', peak: 15, durationMs: 350 },
        { name: 'medium', peak: 40, durationMs: 700 },
        { name: 'flick', peak: 60, durationMs: 1100 },
      ];

      for (const panelCount of [5, 10]) {
        for (const profile of profiles) {
          document.body.innerHTML = '';
          let fakeNow = 1000;
          const { grid, items } = createLayoutGrid(panelCount);
          const header = items[0].querySelector('.panel-header');
          const handler = createPanelGridWheelHandler(grid, {
            now: () => fakeNow,
            isOverlayOpen: () => false,
          });

          const deltas = buildDecayingStream(profile.peak, profile.durationMs, 16);
          for (const deltaY of deltas) {
            const ev = makeWheelEvent(header, { deltaY });
            expect(handler(ev)).toBe(true);
            expect(ev.preventDefault).toHaveBeenCalledTimes(1);
            fakeNow += 16;
          }

          expect(grid.scrollTo, `${profile.name} on 1x${panelCount}`).toHaveBeenCalledTimes(1);
          expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });
          handler.dispose();
        }
      }
    });

    it('P1: steps 1-for-1 on fast discrete mouse clicks (120px every 180ms) and re-arms on a clear fresh impulse after decay', () => {
      let fakeNow = 2000;
      const { grid } = createLayoutGrid(5);
      const handler = createPanelGridWheelHandler(grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });

      // Fast discrete mouse clicks: 120px separated by 180ms quiet gaps
      for (const expectedTarget of [718, 1436, 2154]) {
        const ev = makeWheelEvent(grid, { deltaY: 120 });
        expect(handler(ev)).toBe(true);
        expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: expectedTarget, behavior: 'smooth' });
        fakeNow += 180;
      }
      expect(grid.scrollTo).toHaveBeenCalledTimes(3);
      handler.dispose();

      // Fresh deliberate impulse after inertia tail has decayed
      document.body.innerHTML = '';
      fakeNow = 5000;
      const layout10 = createLayoutGrid(10);
      const handler2 = createPanelGridWheelHandler(layout10.grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });
      const firstTail = [40, 34, 28, 22, 16, 11, 7, 4, 3, 2, 2, 1];
      for (const deltaY of firstTail) {
        handler2(makeWheelEvent(layout10.grid, { deltaY }));
        fakeNow += 16;
      }
      expect(layout10.grid.scrollTo).toHaveBeenCalledTimes(1);
      expect(layout10.grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });

      // Clear new flick while tail is at 1px (> 120ms since step) -> re-arms and advances 1 more panel!
      const secondTail = [32, 26, 18, 10, 4, 2, 1];
      for (const deltaY of secondTail) {
        handler2(makeWheelEvent(layout10.grid, { deltaY }));
        fakeNow += 16;
      }
      expect(layout10.grid.scrollTo).toHaveBeenCalledTimes(2);
      expect(layout10.grid.scrollTo).toHaveBeenLastCalledWith({ left: 1436, behavior: 'smooth' });
      handler2.dispose();
    });

    it('P1 R2: absorbs off-axis deltaX jitter ({ deltaX: 1, deltaY: 47 }) mid-flick without resetting gesture on 1x5 and 1x10', () => {
      for (const panelCount of [5, 10]) {
        document.body.innerHTML = '';
        let fakeNow = 1000;
        const { grid, items } = createLayoutGrid(panelCount);
        const header = items[0].querySelector('.panel-header');
        const handler = createPanelGridWheelHandler(grid, {
          now: () => fakeNow,
          isOverlayOpen: () => false,
        });

        const deltas = buildDecayingStream(60, 1100, 16);
        for (let i = 0; i < deltas.length; i += 1) {
          const ev = i === 10
            ? makeWheelEvent(header, { deltaX: 1, deltaY: 47 })
            : makeWheelEvent(header, { deltaX: 0, deltaY: deltas[i] });
          expect(handler(ev)).toBe(true);
          expect(ev.preventDefault).toHaveBeenCalledTimes(1);
          fakeNow += 16;
        }

        expect(grid.scrollTo, `jittered flick on 1x${panelCount}`).toHaveBeenCalledTimes(1);
        expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });
        handler.dispose();
      }
    });

    it('P1 R2: fast discrete Windows mouse spins (60/80/100ms) and accelerating spins advance multiple panels without stalling', () => {
      // 15 notches of 120px at 60ms, 80ms, and 100ms spacing on 1x10 -> advances >= 4 panels
      for (const spacingMs of [60, 80, 100]) {
        document.body.innerHTML = '';
        let fakeNow = 1000;
        const { grid } = createLayoutGrid(10);
        const handler = createPanelGridWheelHandler(grid, {
          now: () => fakeNow,
          isOverlayOpen: () => false,
        });

        for (let i = 0; i < 15; i += 1) {
          const ev = makeWheelEvent(grid, { deltaY: 120 });
          expect(handler(ev)).toBe(true);
          expect(ev.preventDefault).toHaveBeenCalledTimes(1);
          fakeNow += spacingMs;
        }

        expect(grid.scrollTo.mock.calls.length, `15x120px @ ${spacingMs}ms`).toBeGreaterThanOrEqual(4);
        expect(grid.scrollLeft, `scrollLeft @ ${spacingMs}ms`).toBeGreaterThanOrEqual(4 * 718);
        handler.dispose();
      }

      // Accelerating spin: [4, 12, 28, 60, 90, 120, 120, 120] at 60ms -> advances >= 2 panels
      document.body.innerHTML = '';
      let fakeNow = 2000;
      const accel = createLayoutGrid(10);
      const accelHandler = createPanelGridWheelHandler(accel.grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });
      for (const deltaY of [4, 12, 28, 60, 90, 120, 120, 120]) {
        const ev = makeWheelEvent(accel.grid, { deltaY });
        expect(accelHandler(ev)).toBe(true);
        fakeNow += 60;
      }
      expect(accel.grid.scrollTo.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(accel.grid.scrollLeft).toBeGreaterThanOrEqual(2 * 718);
      accelHandler.dispose();

      // Discrete Firefox line-mode spin (deltaMode=1) at 80ms spacing -> advances multiple panels
      document.body.innerHTML = '';
      fakeNow = 3000;
      const lineGrid = createLayoutGrid(10);
      const lineHandler = createPanelGridWheelHandler(lineGrid.grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });
      for (let i = 0; i < 10; i += 1) {
        expect(lineHandler(makeWheelEvent(lineGrid.grid, { deltaY: 3, deltaMode: 1 }))).toBe(true);
        fakeNow += 80;
      }
      expect(lineGrid.grid.scrollTo.mock.calls.length).toBeGreaterThanOrEqual(4);
      lineHandler.dispose();
    });

    it('P2 bonus: uses event.timeStamp instead of wall-clock Date.now so main-thread hiccups do not fabricate quiet gaps', () => {
      const { grid, items } = createLayoutGrid(10);
      const header = items[0].querySelector('.panel-header');
      const handler = createPanelGridWheelHandler(grid, {
        isOverlayOpen: () => false,
      });

      // Simulate wall clock jumping +500ms between packets while event.timeStamp stays 16ms apart
      let wallClock = 10_000;
      vi.spyOn(Date, 'now').mockImplementation(() => wallClock);
      if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        vi.spyOn(performance, 'now').mockImplementation(() => wallClock);
      }

      const deltas = buildDecayingStream(40, 700, 16);
      let eventTs = 1000;
      for (const deltaY of deltas) {
        wallClock += 500; // main-thread stall
        expect(handler(makeWheelEvent(header, { deltaY, timeStamp: eventTs }))).toBe(true);
        eventTs += 16;
      }

      expect(grid.scrollTo).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });
      handler.dispose();
    });

    it('P2-1: ignores vertical-only jitter packets injected inside a 20-event horizontal trackpad swipe', () => {
      let fakeNow = 3000;
      const { grid, items } = createLayoutGrid(5);
      const header = items[0].querySelector('.panel-header');
      const handler = createPanelGridWheelHandler(grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });

      for (let i = 0; i < 20; i += 1) {
        const isVerticalJitter = i === 9 || i === 14;
        const ev = isVerticalJitter
          ? makeWheelEvent(header, { deltaX: 0, deltaY: 1 })
          : makeWheelEvent(header, { deltaX: 24, deltaY: 0 });
        expect(handler(ev)).toBe(false);
        expect(ev.preventDefault).not.toHaveBeenCalled();
        fakeNow += 16;
      }
      expect(grid.scrollTo).not.toHaveBeenCalled();

      // Once horizontal cooldown (>= 220ms) elapses, deliberate vertical wheel works again
      fakeNow += 240;
      const afterSwipe = makeWheelEvent(header, { deltaX: 0, deltaY: 120 });
      expect(handler(afterSwipe)).toBe(true);
      expect(grid.scrollTo).toHaveBeenCalledTimes(1);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 718, behavior: 'smooth' });
      handler.dispose();
    });

    it('P2-2: holds pending target across slow 2560px smooth scrolls past 500ms and clears on scrollend, pointerdown, or layout change', () => {
      let fakeNow = 4000;
      const { grid, setScrollLeft } = createMockPanelGrid({
        clientWidth: 2560,
        scrollWidth: 10232,
        paddingLeft: 4,
        scrollPaddingLeft: 4,
        itemLefts: [4, 2560, 5116, 7672],
        itemWidth: 2552,
      });
      grid.scrollTo.mockImplementation(() => {});

      const handler = createPanelGridWheelHandler(grid, {
        now: () => fakeNow,
        isOverlayOpen: () => false,
      });

      // Notch 1 at t=0: targets 2556
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 2556, behavior: 'smooth' });

      // Notch 2 at t=600ms (> old 500ms window!) while smooth scroll is mid-flight at 1700px -> advances to 5112!
      fakeNow += 600;
      setScrollLeft(1700);
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenCalledTimes(2);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 5112, behavior: 'smooth' });

      // scrollend immediately clears pending target so next notch anchors from live scrollLeft
      grid.dispatchEvent(new Event('scrollend'));
      fakeNow += 200;
      setScrollLeft(2556);
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 5112, behavior: 'smooth' });

      // pointerdown clears pending target immediately so manual drag never conflicts
      grid.dispatchEvent(new Event('pointerdown'));
      fakeNow += 200;
      setScrollLeft(0);
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 2556, behavior: 'smooth' });

      // Layout change clears pending target immediately
      grid.className = 'layout-1x4';
      fakeNow += 200;
      setScrollLeft(0);
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenLastCalledWith({ left: 2556, behavior: 'smooth' });

      handler.dispose();
    });

    it('strictly ignores zoom modifiers, horizontal deltaX, maximized state, drag/resize states, overlays, and non-overflowing grids', () => {
      let fakeNow = 5000;
      let overlayOpen = false;
      const { grid, items } = createMockPanelGrid();
      const handler = createPanelGridWheelHandler(grid, {
        now: () => fakeNow,
        isOverlayOpen: () => overlayOpen,
      });

      const ignoredCases = [
        makeWheelEvent(grid, { ctrlKey: true }),
        makeWheelEvent(grid, { metaKey: true }),
        makeWheelEvent(grid, { altKey: true }),
        makeWheelEvent(grid, { deltaX: 25, deltaY: 10 }),
        makeWheelEvent(grid, { deltaX: -1, deltaY: 120 }),
        makeWheelEvent(grid, { deltaY: 0 }),
        makeWheelEvent(grid, { defaultPrevented: true }),
        makeWheelEvent(items[0].querySelector('select'), { deltaY: 120 }),
        makeWheelEvent(items[0].querySelector('iframe'), { deltaY: 120 }),
      ];

      for (const ev of ignoredCases) {
        fakeNow += 300;
        expect(handler(ev)).toBe(false);
        expect(ev.preventDefault).not.toHaveBeenCalled();
      }
      expect(grid.scrollTo).not.toHaveBeenCalled();

      // Maximized panel mode
      grid.classList.add('has-maximized-panel');
      const maxEv = makeWheelEvent(grid, { deltaY: 120 });
      expect(handler(maxEv)).toBe(false);
      expect(maxEv.preventDefault).not.toHaveBeenCalled();
      grid.classList.remove('has-maximized-panel');

      // Resizing / reordering body classes
      document.body.classList.add('panel-resizing');
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(false);
      document.body.classList.remove('panel-resizing');
      document.body.classList.add('panel-reordering');
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(false);
      document.body.classList.remove('panel-reordering');

      // Open modal or dropdown menu
      overlayOpen = true;
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(false);
      overlayOpen = false;

      // Non-overflowing grid
      Object.defineProperty(grid, 'scrollWidth', { configurable: true, get: () => 1440 });
      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(false);
      expect(grid.scrollTo).not.toHaveBeenCalled();
      handler.dispose();
    });

    it('uses behavior: auto when prefers-reduced-motion: reduce is active', () => {
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true });
      const { grid } = createMockPanelGrid();
      const handler = createPanelGridWheelHandler(grid, {
        now: () => 1000,
        isOverlayOpen: () => false,
      });

      expect(handler(makeWheelEvent(grid, { deltaY: 120 }))).toBe(true);
      expect(grid.scrollTo).toHaveBeenCalledWith({ left: 718, behavior: 'auto' });
      handler.dispose();
    });
  });
});
