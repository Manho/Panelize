import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PANEL_COLUMN_WEIGHTS_KEY,
  PANEL_PER_PAGE_STORAGE_KEY,
  PANEL_RESIZE_MIN_WIDTH,
  getColumnTemplate,
  getColumnWeights,
  getEffectivePanelsPerPage,
  getPanelsPerPageForLayout,
  getPerPageColumnTemplate,
  getRowLayoutColumns,
  isValidColumnWeights,
  normalizePanelsPerPage,
  normalizePanelsPerPageMap,
  resizeColumns,
  setPanelsPerPageInMap,
  setupPanelResize
} from '../modules/panel-resize.js';
import {
  formatPanelsPerPageValue,
  isRowPerPageSupported,
  panelsPerPageToSliderValue,
  sliderValueToPanelsPerPage
} from '../modules/panel-per-page.js';
import { importSettings } from '../modules/settings.js';

describe('resizeColumns', () => {
  it('trades width with the neighbor when the columns fit the window', () => {
    expect(resizeColumns([600, 600, 600], 0, 150, { scrolls: false, available: 1800 }))
      .toEqual([750, 450, 600]);
    expect(resizeColumns([600, 600, 600], 1, -100, { scrolls: false, available: 1800 }))
      .toEqual([600, 500, 700]);
  });

  it('keeps both neighbors at least the minimum width', () => {
    expect(resizeColumns([600, 600], 0, 900, { scrolls: false, available: 1200 }))
      .toEqual([1200 - PANEL_RESIZE_MIN_WIDTH, PANEL_RESIZE_MIN_WIDTH]);
    expect(resizeColumns([600, 600], 0, -900, { scrolls: false, available: 1200 }))
      .toEqual([PANEL_RESIZE_MIN_WIDTH, 1200 - PANEL_RESIZE_MIN_WIDTH]);
  });

  it('does not force columns already narrower than the minimum wider', () => {
    expect(resizeColumns([150, 150], 0, 10, { scrolls: false, available: 300 })).toEqual([150, 150]);
  });

  it('grows a column alone when the columns scroll sideways', () => {
    expect(resizeColumns([320, 320, 320, 320], 1, 100, { scrolls: true, available: 1000 }))
      .toEqual([320, 420, 320, 320]);
  });

  it('shrinks a scrolling column no further than fitting the window again', () => {
    expect(resizeColumns([320, 320, 320, 320], 1, -100, { scrolls: true, available: 1000 }))
      .toEqual([320, 220, 320, 320]);
    expect(resizeColumns([320, 320, 320, 320], 1, -300, { scrolls: true, available: 1240 }))
      .toEqual([320, 280, 320, 320]);
  });
});

describe('getColumnWeights', () => {
  it('weights columns that fit the window by their share of it', () => {
    expect(getColumnWeights([750, 450, 600], 1800, 400)).toEqual([1.25, 0.75, 1]);
  });

  it('weights scrolling columns against the layout minimum', () => {
    expect(getColumnWeights([480, 320, 320], 900, 320)).toEqual([1.5, 1, 1]);
  });

  it('works for layouts without a minimum', () => {
    expect(getColumnWeights([300, 500], 800, 0)).toEqual([0.75, 1.25]);
  });

  it('round-trips pixel widths when scrolling even if available/columns > minWidth (P1-1)', () => {
    const cases = [
      // 1x2 K=1 at 1280px (available 1268, minWidth 400)
      { widths: [1288, 1272], available: 1268, minWidth: 400 },
      // 1x3 K=2 at 1280px (available 1264, minWidth 400)
      { widths: [650, 634, 634], available: 1264, minWidth: 400 },
      // 1x4 K=2 at 1920px (available 1900, minWidth 400)
      { widths: [970, 954, 954, 954], available: 1900, minWidth: 400 },
      // 1x5 K=2 at 2560px (available 2536, minWidth 400)
      { widths: [1290, 1274, 1274, 1274, 1274], available: 2536, minWidth: 400 }
    ];

    for (const { widths, available, minWidth } of cases) {
      const weights = getColumnWeights(widths, available, minWidth);
      const template = getColumnTemplate(weights, minWidth);
      const renderedMins = [...template.matchAll(/minmax\(([\d.]+)px,/g)].map((m) => Number(m[1]));
      expect(renderedMins).toHaveLength(widths.length);
      renderedMins.forEach((px, index) => {
        expect(Math.abs(px - widths[index])).toBeLessThanOrEqual(0.1);
      });
    }
  });
});

describe('getColumnTemplate', () => {
  it('gives each column a minimum and a share in proportion to its weight', () => {
    expect(getColumnTemplate([1.5, 1], 320)).toBe('minmax(480px, 1.5fr) minmax(320px, 1fr)');
    expect(getColumnTemplate([0.75, 1.25], 0)).toBe('minmax(0px, 0.75fr) minmax(0px, 1.25fr)');
  });

  it('reproduces the dragged widths', () => {
    const widths = [750, 450, 600];
    const weights = getColumnWeights(widths, 1800, 400);
    // 1fr resolves to available / sum(weights) when no minimum binds.
    const fr = 1800 / weights.reduce((total, weight) => total + weight, 0);
    expect(weights.map((weight) => weight * fr)).toEqual(widths);
  });
});

describe('isValidColumnWeights', () => {
  it('accepts positive weights for every column only', () => {
    expect(isValidColumnWeights([1, 1.5], 2)).toBe(true);
    expect(isValidColumnWeights([1, 1.5], 3)).toBe(false);
    expect(isValidColumnWeights([1, 0], 2)).toBe(false);
    expect(isValidColumnWeights([1, 'x'], 2)).toBe(false);
    expect(isValidColumnWeights(null, 2)).toBe(false);
  });
});

describe('setupPanelResize', () => {
  it('does nothing on a page without a panel grid', async () => {
    const storage = { get: vi.fn(), set: vi.fn() };
    await expect(setupPanelResize({ grid: null, getLayout: () => '1x3', storage, label: '' }))
      .resolves.toBeUndefined();
    expect(storage.get).not.toHaveBeenCalled();
  });
});

describe('panels-per-page helpers', () => {
  it('identifies supported single-row multi-column layouts only (1x2..1x12)', () => {
    expect(getRowLayoutColumns('1x2')).toBe(2);
    expect(getRowLayoutColumns('1x5')).toBe(5);
    expect(getRowLayoutColumns('1x12')).toBe(12);
    expect(isRowPerPageSupported('1x5')).toBe(true);

    expect(getRowLayoutColumns('1x1')).toBeNull();
    expect(getRowLayoutColumns('2x2')).toBeNull();
    expect(getRowLayoutColumns('4x2')).toBeNull();
    expect(getRowLayoutColumns('1x20')).toBeNull();
    expect(getRowLayoutColumns('')).toBeNull();
    expect(isRowPerPageSupported('1x1')).toBe(false);
    expect(isRowPerPageSupported('2x2')).toBe(false);
    expect(isRowPerPageSupported('1x20')).toBe(false);
  });

  it('preserves Auto (null) as default and snaps/clamps valid counts to 1..N', () => {
    expect(normalizePanelsPerPage(undefined, '1x5')).toBeNull();
    expect(normalizePanelsPerPage(null, '1x5')).toBeNull();
    expect(normalizePanelsPerPage('auto', '1x5')).toBeNull();
    expect(normalizePanelsPerPage('', '1x5')).toBeNull();
    expect(normalizePanelsPerPage(0, '1x5')).toBeNull();
    expect(normalizePanelsPerPage(-2, '1x5')).toBeNull();
    expect(normalizePanelsPerPage(Number.NaN, '1x5')).toBeNull();

    expect(normalizePanelsPerPage(1, '1x5')).toBe(1);
    expect(normalizePanelsPerPage('2', '1x5')).toBe(2);
    expect(normalizePanelsPerPage(2.6, '1x5')).toBe(3);
    expect(normalizePanelsPerPage(99, '1x5')).toBe(5);
    expect(normalizePanelsPerPage(20, '1x12')).toBe(12);
    expect(normalizePanelsPerPage(2, '2x2')).toBeNull();
    expect(normalizePanelsPerPage(2, '1x1')).toBeNull();
  });

  it('persists per-layout without clobbering other layouts and omits Auto entries', () => {
    const initial = normalizePanelsPerPageMap({
      '1x12': 4,
      '1x5': 9, // clamped to 5
      '1x3': 'auto', // omitted
      '2x2': 2, // unsupported -> omitted
      '1x20': 4 // unsupported -> omitted
    });
    expect(initial).toEqual({ '1x12': 4, '1x5': 5 });

    const after1x5 = setPanelsPerPageInMap(initial, '1x5', 2);
    expect(after1x5).toEqual({ '1x12': 4, '1x5': 2 });
    expect(getPanelsPerPageForLayout(after1x5, '1x3')).toBeNull();

    const afterReset1x5 = setPanelsPerPageInMap(after1x5, '1x5', 'auto');
    expect(afterReset1x5).toEqual({ '1x12': 4 });
    expect('1x5' in afterReset1x5).toBe(false);
  });

  it('clamps effective panels per page to open panel count and narrow-viewport readability floor', () => {
    // 5 open panels on 1280px (1272px content), gap 4: 2 per page -> 2
    expect(getEffectivePanelsPerPage({
      panelsPerPage: 2,
      trackCount: 5,
      containerWidth: 1272,
      gap: 4
    })).toBe(2);

    // Fewer open panels (3) than requested per-page (4): clamps to 3 so no dead tail
    expect(getEffectivePanelsPerPage({
      panelsPerPage: 4,
      trackCount: 3,
      containerWidth: 1272,
      gap: 4
    })).toBe(3);

    // Narrow 360px window (352px content): floor 200px fits only 1 readable column
    expect(getEffectivePanelsPerPage({
      panelsPerPage: 2,
      trackCount: 5,
      containerWidth: 352,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe(1);

    // 600px window (592px content): floor 200px fits at most 2 readable columns
    expect(getEffectivePanelsPerPage({
      panelsPerPage: 2,
      trackCount: 5,
      containerWidth: 592,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe(2);
    expect(getEffectivePanelsPerPage({
      panelsPerPage: 4,
      trackCount: 5,
      containerWidth: 592,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe(2);
  });

  it('generates gap-compensated per-page CSS templates with a minimum-width floor', () => {
    expect(getPerPageColumnTemplate({
      trackCount: 5,
      effectivePerPage: 1,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe('repeat(5, 100%)');

    expect(getPerPageColumnTemplate({
      trackCount: 5,
      effectivePerPage: 2,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe('repeat(5, max(min(200px, 100%), calc((100% - 4px) / 2)))');

    expect(getPerPageColumnTemplate({
      trackCount: 3,
      effectivePerPage: 3,
      gap: 4,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    })).toBe('repeat(3, max(min(200px, 100%), calc((100% - 8px) / 3)))');
  });

  it('maps slider values and formats labels via translator', () => {
    expect(sliderValueToPanelsPerPage('0', '1x5')).toBeNull();
    expect(sliderValueToPanelsPerPage('2', '1x5')).toBe(2);
    expect(panelsPerPageToSliderValue(null)).toBe('0');
    expect(panelsPerPageToSliderValue(3)).toBe('3');

    const mockT = (key, sub) => (key === 'panelsPerPageAuto' ? 'Auto' : `${sub} per page`);
    expect(formatPanelsPerPageValue(null, mockT)).toBe('Auto');
    expect(formatPanelsPerPageValue(2, mockT)).toBe('2 per page');
  });
});

describe('setupPanelResize per-page state machine', () => {
  function createMockGrid({ layout = '1x5', panelCount = 5, clientWidth = 1280, scrollWidth = 2000, columnWidths = [400, 400, 400, 400, 400] } = {}) {
    const grid = document.createElement('div');
    grid.id = 'panel-grid';
    grid.className = `layout-${layout}`;
    for (let i = 0; i < panelCount; i += 1) {
      const panel = document.createElement('div');
      panel.className = 'panel-item';
      grid.appendChild(panel);
    }
    document.body.appendChild(grid);
    Object.defineProperty(grid, 'clientWidth', { configurable: true, get: () => clientWidth });
    Object.defineProperty(grid, 'scrollWidth', { configurable: true, get: () => scrollWidth });

    let currentWidths = columnWidths.slice();
    const origGetComputedStyle = window.getComputedStyle;
    const styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
      if (el === grid) {
        return {
          gridTemplateColumns: currentWidths.map((w) => `${w}px`).join(' '),
          columnGap: '4px',
          paddingLeft: '4px',
          paddingRight: '4px',
          getPropertyValue: (prop) => (prop === '--panel-min-width' ? '400px' : '')
        };
      }
      return origGetComputedStyle.call(window, el);
    });

    return {
      grid,
      setComputedWidths: (next) => { currentWidths = next.slice(); },
      cleanup: () => {
        styleSpy.mockRestore();
        grid.remove();
      }
    };
  }

  it('keeps grid-template-columns empty by default (Auto) and previews without storage spam', async () => {
    const mock = createMockGrid();
    const localData = {};
    const syncData = {};
    const storage = {
      get: vi.fn(async () => ({ ...localData })),
      set: vi.fn(async (patch) => Object.assign(localData, patch))
    };
    const perPageStorage = {
      get: vi.fn(async () => ({ ...syncData })),
      set: vi.fn(async (patch) => Object.assign(syncData, patch))
    };

    try {
      const controller = await setupPanelResize({
        grid: mock.grid,
        getLayout: () => '1x5',
        storage,
        perPageStorage,
        label: 'Resize'
      });

      expect(mock.grid.style.gridTemplateColumns).toBe('');
      expect(controller.getPanelsPerPage('1x5')).toBeNull();

      // Preview updates DOM immediately without writing storage.
      controller.previewPanelsPerPage(2, '1x5');
      expect(mock.grid.style.gridTemplateColumns).toBe(
        'repeat(5, max(min(200px, 100%), calc((100% - 4px) / 2)))'
      );
      expect(perPageStorage.set).not.toHaveBeenCalled();

      // Commit persists once.
      controller.setPanelsPerPage(2, '1x5');
      expect(perPageStorage.set).toHaveBeenCalledTimes(1);
      expect(syncData[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x5': 2 });
    } finally {
      mock.cleanup();
    }
  });

  it('switches cleanly out of per-page mode on manual drag without clobbering other layouts', async () => {
    const mock = createMockGrid({
      columnWidths: [634, 634, 634, 634, 634],
      scrollWidth: 3194
    });
    const localData = {};
    const syncData = { [PANEL_PER_PAGE_STORAGE_KEY]: { '1x5': 2, '1x12': 4 } };
    const storage = {
      get: vi.fn(async () => ({ ...localData })),
      set: vi.fn(async (patch) => Object.assign(localData, patch))
    };
    const perPageStorage = {
      get: vi.fn(async () => ({ ...syncData })),
      set: vi.fn(async (patch) => Object.assign(syncData, patch))
    };
    const onPerPageChange = vi.fn();

    try {
      const controller = await setupPanelResize({
        grid: mock.grid,
        getLayout: () => '1x5',
        storage,
        perPageStorage,
        label: 'Resize',
        onPerPageChange
      });

      expect(mock.grid.style.gridTemplateColumns).toBe(
        'repeat(5, max(min(200px, 100%), calc((100% - 4px) / 2)))'
      );

      // Keyboard ArrowRight on handle 0 moves edge by +16px and switches 1x5 out of per-page mode.
      const firstHandle = mock.grid.querySelector('.panel-resize-handle');
      firstHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

      expect(controller.getPanelsPerPage('1x5')).toBeNull();
      expect(controller.getPanelsPerPage('1x12')).toBe(4);
      expect(syncData[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x12': 4 });
      expect(localData[PANEL_COLUMN_WEIGHTS_KEY]['1x5']).toHaveLength(5);
      expect(mock.grid.style.gridTemplateColumns).toContain('minmax(650px');
      expect(onPerPageChange).toHaveBeenCalledWith({ '1x12': 4 });

      // Setting a new per-page value clears stale dragged weights and persists cleanly.
      controller.setPanelsPerPage(3, '1x5');
      expect(localData[PANEL_COLUMN_WEIGHTS_KEY]['1x5']).toBeUndefined();
      expect(syncData[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x12': 4, '1x5': 3 });

      // Double-clicking a handle restores Auto for 1x5 while keeping 1x12 untouched.
      firstHandle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      expect(controller.getPanelsPerPage('1x5')).toBeNull();
      expect(syncData[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({ '1x12': 4 });
      expect(mock.grid.style.gridTemplateColumns).toBe('');
    } finally {
      mock.cleanup();
    }
  });

  it('preserves dragged weights when open panels < layout columns across applyLayout/reload (P1-2)', async () => {
    const mock = createMockGrid({
      layout: '1x5',
      panelCount: 3,
      clientWidth: 1280,
      scrollWidth: 1918,
      columnWidths: [634, 634, 634]
    });
    const localData = {};
    const syncData = { [PANEL_PER_PAGE_STORAGE_KEY]: { '1x5': 2 } };
    const storage = {
      get: vi.fn(async () => ({ ...localData })),
      set: vi.fn(async (patch) => Object.assign(localData, patch))
    };
    const perPageStorage = {
      get: vi.fn(async () => ({ ...syncData })),
      set: vi.fn(async (patch) => Object.assign(syncData, patch))
    };

    try {
      const controller = await setupPanelResize({
        grid: mock.grid,
        getLayout: () => '1x5',
        storage,
        perPageStorage,
        label: 'Resize'
      });

      const firstHandle = mock.grid.querySelector('.panel-resize-handle');
      firstHandle.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 640, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointermove', { clientX: 730, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));

      expect(localData[PANEL_COLUMN_WEIGHTS_KEY]['1x5']).toHaveLength(3);
      expect(syncData[PANEL_PER_PAGE_STORAGE_KEY]).toEqual({});

      // Simulate reload/maximize-restore where CSS .layout-1x5 initially reports 5 tracks while 3 panels are open.
      mock.setComputedWidths([400, 400, 400, 400, 400]);
      controller.applyLayout();
      expect(mock.grid.style.gridTemplateColumns).toBe(
        'minmax(724px, 1.81fr) minmax(634px, 1.585fr) minmax(634px, 1.585fr)'
      );
      expect(controller.hasCustomWeights('1x5')).toBe(true);

      // Live syncing weights cleared from Options restores default CSS layout.
      controller.syncColumnWeightsMap({});
      expect(controller.hasCustomWeights('1x5')).toBe(false);
      expect(mock.grid.style.gridTemplateColumns).toBe('');
    } finally {
      mock.cleanup();
    }
  });

  it('restores exact start widths when dragging +40px then back to delta 0, while no-op click keeps per-page (P2-1)', async () => {
    const mock = createMockGrid({
      layout: '1x3',
      panelCount: 3,
      clientWidth: 1280,
      scrollWidth: 1280,
      columnWidths: [421, 421, 421]
    });
    const localData = {};
    const syncData = { [PANEL_PER_PAGE_STORAGE_KEY]: { '1x3': 2 } };
    const storage = {
      get: vi.fn(async () => ({ ...localData })),
      set: vi.fn(async (patch) => Object.assign(localData, patch))
    };
    const perPageStorage = {
      get: vi.fn(async () => ({ ...syncData })),
      set: vi.fn(async (patch) => Object.assign(syncData, patch))
    };

    try {
      const controller = await setupPanelResize({
        grid: mock.grid,
        getLayout: () => '1x3',
        storage,
        perPageStorage,
        label: 'Resize'
      });

      const firstHandle = mock.grid.querySelector('.panel-resize-handle');
      // Zero-movement pointerdown + pointermove(delta=0) + pointerup does NOT exit per-page mode.
      firstHandle.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointermove', { clientX: 500, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      expect(controller.getPanelsPerPage('1x3')).toBe(2);
      expect(storage.set).not.toHaveBeenCalled();

      // Switch to Auto mode and drag +40px then back to exact start (delta=0).
      controller.setPanelsPerPage(null, '1x3');
      firstHandle.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 500, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointermove', { clientX: 540, bubbles: true }));
      expect(mock.grid.style.gridTemplateColumns).not.toBe('minmax(399.68px, 0.9992fr) minmax(399.68px, 0.9992fr) minmax(399.68px, 0.9992fr)');
      firstHandle.dispatchEvent(new MouseEvent('pointermove', { clientX: 500, bubbles: true }));
      firstHandle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));

      expect(localData[PANEL_COLUMN_WEIGHTS_KEY]['1x3']).toEqual([0.9992, 0.9992, 0.9992]);
    } finally {
      mock.cleanup();
    }
  });
});

describe('panelPerPageByLayout settings import validation', () => {
  it('sanitizes valid maps and rejects malformed panelPerPageByLayout values', async () => {
    chrome.storage.sync.set.mockResolvedValue();
    const valid = await importSettings({
      [PANEL_PER_PAGE_STORAGE_KEY]: { '1x5': 2, '1x12': 99, '2x2': 2, '1x3': 'auto' }
    });
    expect(valid.imported).toEqual([PANEL_PER_PAGE_STORAGE_KEY]);
    expect(chrome.storage.sync.set).toHaveBeenLastCalledWith({
      [PANEL_PER_PAGE_STORAGE_KEY]: { '1x5': 2, '1x12': 12 }
    });

    const invalid = await importSettings({
      [PANEL_PER_PAGE_STORAGE_KEY]: 'bad-value'
    });
    expect(invalid.skipped).toContain(PANEL_PER_PAGE_STORAGE_KEY);
  });
});

describe('panels-per-page i18n completeness across all 10 bundled locales', () => {
  const LOCALES = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'de', 'es', 'fr', 'it', 'ru'];
  const REQUIRED_KEYS = [
    'labelPanelsPerPage',
    'descPanelsPerPage',
    'panelsPerPageAuto',
    'panelsPerPageResetTitle',
    'panelsPerPageValueCount',
    'panelsPerPageRowOnlyHint',
    'msgPanelsPerPageUpdated'
  ];
  const NON_SHARED_KEYS = REQUIRED_KEYS.filter((key) => key !== 'panelsPerPageAuto');

  const enMessages = JSON.parse(
    readFileSync(resolve(process.cwd(), '_locales/en/messages.json'), 'utf8')
  );

  it.each(LOCALES)('defines all panels-per-page keys with localized strings in %s', (locale) => {
    const messages = JSON.parse(
      readFileSync(resolve(process.cwd(), `_locales/${locale}/messages.json`), 'utf8')
    );

    for (const key of REQUIRED_KEYS) {
      expect(messages[key]?.message, `${locale}.${key} missing`).toBeTruthy();
      expect(typeof messages[key].message).toBe('string');
      expect(messages[key].message.trim().length).toBeGreaterThan(0);
    }

    expect(messages.panelsPerPageValueCount.message).toContain('$1');

    if (locale !== 'en') {
      for (const key of NON_SHARED_KEYS) {
        expect(
          messages[key].message,
          `${locale}.${key} should not reuse English placeholder`
        ).not.toBe(enMessages[key].message);
      }
    }
  });
});
