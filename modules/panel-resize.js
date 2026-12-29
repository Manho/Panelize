/**
 * Drag handles between panel columns.
 *
 * Column widths are stored per layout as weights: each column becomes
 * minmax(minWidth * weight, weight fr). When the window fits the columns they
 * share it in proportion; when it does not (1xN layouts scroll sideways) each
 * column is minWidth * weight wide.
 */

export const PANEL_COLUMN_WEIGHTS_KEY = 'panelColumnWeights';
/** Uniform column width percentage for 1xN row layouts (50 = 2 panels per page). */
export const PANEL_ROW_COLUMN_WIDTH_KEY = 'panelRowColumnWidth';
/** Default row-layout width: 50% shows two AI panels per page at any window size. */
export const DEFAULT_ROW_COLUMN_WIDTH = 50;
/** Allowed percentage range for the row-layout width slider (100% = one panel). */
export const MIN_ROW_COLUMN_WIDTH = 100 / 20;
export const MAX_ROW_COLUMN_WIDTH = 100;

/** Returns the intrinsic column count for 1xN layouts, or 0 for other layouts. */
export function getRowColumnCountForLayout(layout) {
  const match = /^1x(\d+)$/.exec(layout || '');
  return match ? Number(match[1]) : 0;
}

/** Percentage width that shows exactly `count` equal panels on one page. */
export function getRowColumnWidthForPanelCount(count, rowColumns) {
  const maxColumns = Math.max(1, Math.floor(Number(rowColumns) || 1));
  const numeric = Number(count);
  const visibleCount = Number.isFinite(numeric)
    ? Math.min(maxColumns, Math.max(1, Math.round(numeric)))
    : Math.min(maxColumns, 2);
  return 100 / visibleCount;
}

/** Number of whole panels visible per page for a width percentage. */
export function getRowColumnPanelCountForWidth(width, rowColumns) {
  const maxColumns = Math.max(1, Math.floor(Number(rowColumns) || 1));
  const numeric = Number(width);
  const pct = Number.isFinite(numeric) && numeric > 0
    ? Math.min(MAX_ROW_COLUMN_WIDTH, Math.max(100 / maxColumns, numeric))
    : DEFAULT_ROW_COLUMN_WIDTH;
  return Math.min(maxColumns, Math.max(1, Math.round(100 / pct)));
}

/**
 * Snaps an arbitrary width to the nearest whole-panel ratio (1/1, 1/2,
 * 1/3, ..., 1/totalColumns). This is what keeps every page free of half panels.
 */
export function snapRowColumnWidth(width, rowColumns) {
  const maxColumns = Math.max(1, Math.floor(Number(rowColumns) || 1));
  if (maxColumns <= 1) {
    return MAX_ROW_COLUMN_WIDTH;
  }
  const count = getRowColumnPanelCountForWidth(width, maxColumns);
  return getRowColumnWidthForPanelCount(count, maxColumns);
}

/** Short display text, e.g. 50%, 33.3%, 16.7%, 8.3%. */
export function formatRowColumnWidthPercent(width) {
  const numeric = Number(width);
  if (!Number.isFinite(numeric)) {
    return '';
  }
  const rounded = Math.round(numeric * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`;
}
/** Columns are not dragged narrower than this (or than they already are). */
export const PANEL_RESIZE_MIN_WIDTH = 200;
/** Arrow keys move a focused handle this far. */
export const PANEL_RESIZE_KEY_STEP = 16;
/** Width of the grab area, centered on the gap between two columns. */
export const PANEL_RESIZE_HANDLE_WIDTH = 10;

const round = (value, digits) => Number(value.toFixed(digits));
const sum = (values) => values.reduce((total, value) => total + value, 0);

/**
 * @param {number[]} widths - Column widths in pixels.
 * @param {number} available - Grid width left for columns (no padding or gaps).
 * @param {number} minWidth - Layout minimum column width; 0 for none.
 * @returns {number[]}
 */
export function getColumnWeights(widths, available, minWidth) {
  const base = Math.max(minWidth, available / widths.length);
  return widths.map((width) => round(width / base, 4));
}

/**
 * @param {number[]} weights
 * @param {number} minWidth
 * @returns {string} grid-template-columns value.
 */
export function getColumnTemplate(weights, minWidth) {
  return weights
    .map((weight) => `minmax(${round(minWidth * weight, 2)}px, ${weight}fr)`)
    .join(' ');
}

/**
 * Moves the edge between column `index` and the next one by `delta` pixels.
 * Columns that fit the window trade width with their neighbor; columns that
 * already scroll sideways grow or shrink alone, but not below fitting again.
 * @param {number[]} widths
 * @param {number} index
 * @param {number} delta
 * @param {{scrolls: boolean, available: number}} options
 * @returns {number[]}
 */
export function resizeColumns(widths, index, delta, { scrolls, available }) {
  const next = widths.slice();
  if (scrolls) {
    const floor = Math.min(PANEL_RESIZE_MIN_WIDTH, widths[index]);
    const fitFloor = available - (sum(widths) - widths[index]);
    next[index] = Math.max(floor, fitFloor, widths[index] + delta);
    return next;
  }
  const pair = widths[index] + widths[index + 1];
  const floor = Math.min(PANEL_RESIZE_MIN_WIDTH, widths[index], widths[index + 1]);
  next[index] = Math.min(pair - floor, Math.max(floor, widths[index] + delta));
  next[index + 1] = pair - next[index];
  return next;
}

/**
 * @param {unknown} weights
 * @param {number} count
 * @returns {boolean}
 */
export function isValidColumnWeights(weights, count) {
  return Array.isArray(weights) && weights.length === count
    && weights.every((weight) => Number.isFinite(weight) && weight > 0);
}

function readGrid(grid) {
  const style = window.getComputedStyle(grid);
  const widths = style.gridTemplateColumns.split(' ').map(parseFloat).filter(Number.isFinite);
  const gap = parseFloat(style.columnGap) || 0;
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  return {
    widths,
    gap,
    paddingLeft,
    minWidth: parseFloat(style.getPropertyValue('--panel-min-width')) || 0,
    available: grid.clientWidth - paddingLeft - paddingRight - gap * Math.max(0, widths.length - 1),
    scrolls: grid.scrollWidth > grid.clientWidth + 1
  };
}

/**
 * @param {{
 *   grid: HTMLElement,
 *   getLayout: () => string,
 *   storage: {get: Function, set: Function},
 *   label: string
 * }} options - Does nothing without a grid.
 * @returns {Promise<void>}
 */
export async function setupPanelResize({ grid, getLayout, storage, label }) {
  if (!grid) {
    return;
  }
  let weightsByLayout = {};
  let rowColumnWidth = DEFAULT_ROW_COLUMN_WIDTH;
  try {
    const stored = await storage.get(PANEL_COLUMN_WEIGHTS_KEY);
    weightsByLayout = stored?.[PANEL_COLUMN_WEIGHTS_KEY] || {};
    const storedRowWidth = await storage.get(PANEL_ROW_COLUMN_WIDTH_KEY);
    const rowWidthValue = Number(storedRowWidth?.[PANEL_ROW_COLUMN_WIDTH_KEY]);
    // Values above 100 are legacy fixed-pixel widths; fall back to 50%.
    if (
      Number.isFinite(rowWidthValue)
      && rowWidthValue >= MIN_ROW_COLUMN_WIDTH
      && rowWidthValue <= MAX_ROW_COLUMN_WIDTH
    ) {
      rowColumnWidth = rowWidthValue;
    } else if (Number.isFinite(rowWidthValue) && (rowWidthValue > MAX_ROW_COLUMN_WIDTH || rowWidthValue < MIN_ROW_COLUMN_WIDTH)) {
      rowColumnWidth = DEFAULT_ROW_COLUMN_WIDTH;
      storage.set({ [PANEL_ROW_COLUMN_WIDTH_KEY]: DEFAULT_ROW_COLUMN_WIDTH }).catch((error) => {
        console.warn('[Panel resize] Could not migrate legacy row width:', error);
      });
    }
  } catch (error) {
    console.warn('[Panel resize] Could not load column widths:', error);
  }

  /** Column count of a 1xN row layout, or 0 for any other layout. */
  const getRowColumnCount = () => {
    const match = /^1x(\d+)$/.exec(getLayout() || '');
    return match ? Number(match[1]) : 0;
  };

  const layer = document.createElement('div');
  layer.className = 'panel-resize-handles';
  grid.prepend(layer);
  let drag = null;

  const save = () => {
    storage.set({ [PANEL_COLUMN_WEIGHTS_KEY]: weightsByLayout }).catch((error) => {
      console.warn('[Panel resize] Could not save column widths:', error);
    });
  };

  const renderHandles = () => {
    const { widths, gap, paddingLeft } = readGrid(grid);
    const count = Math.max(0, widths.length - 1);
    while (layer.children.length > count) {
      layer.lastElementChild.remove();
    }
    while (layer.children.length < count) {
      const handle = document.createElement('div');
      handle.className = 'panel-resize-handle';
      handle.tabIndex = 0;
      handle.setAttribute('role', 'separator');
      handle.setAttribute('aria-orientation', 'vertical');
      handle.setAttribute('aria-label', label);
      handle.title = label;
      handle.dataset.index = String(layer.children.length);
      layer.appendChild(handle);
    }
    let edge = paddingLeft;
    Array.from(layer.children).forEach((handle, index) => {
      edge += widths[index];
      handle.style.left = `${edge + gap / 2 - PANEL_RESIZE_HANDLE_WIDTH / 2}px`;
      edge += gap;
    });
  };

  const applyWeights = (weights, minWidth) => {
    grid.style.gridTemplateColumns = weights ? getColumnTemplate(weights, minWidth) : '';
    renderHandles();
  };

  const applyLayout = () => {
    grid.style.gridTemplateColumns = '';
    const rowColumns = getRowColumnCount();
    if (rowColumns > 1) {
      // Widths snap to whole-panel ratios (100%, 50%, 33.3%, 25%, ...):
      // each page shows an exact, fixed number of panels at any window size.
      // The gap compensation makes N panels fit exactly, with no partial panel.
      const pct = snapRowColumnWidth(rowColumnWidth, rowColumns);
      if (Math.abs(pct - rowColumnWidth) > 1e-6) {
        rowColumnWidth = pct;
        storage.set({ [PANEL_ROW_COLUMN_WIDTH_KEY]: pct }).catch((error) => {
          console.warn('[Panel resize] Could not save snapped row column width:', error);
        });
      }
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const gapOffset = round(gap * (1 - pct / 100), 4);
      // Only reserve tracks for panels that are actually open. Reserving all
      // 20 tracks for a 1x20 layout when only 13 panels exist would leave a
      // large empty scroll tail and could show blank half-pages.
      const openPanelCount = grid.querySelectorAll(':scope > .panel-item').length;
      const trackCount = Math.max(1, Math.min(rowColumns, openPanelCount || rowColumns));
      grid.style.gridTemplateColumns = `repeat(${trackCount}, calc(${pct}% - ${gapOffset}px))`;
      renderHandles();
      return;
    }
    const { widths, minWidth } = readGrid(grid);
    const weights = weightsByLayout[getLayout()];
    applyWeights(isValidColumnWeights(weights, widths.length) && widths.length > 1 ? weights : null, minWidth);
  };

  const setRowColumnWidth = (width) => {
    const rowColumns = getRowColumnCount();
    const numeric = Number(width);
    const next = rowColumns > 1
      ? snapRowColumnWidth(Number.isFinite(numeric) && numeric > 0 ? numeric : DEFAULT_ROW_COLUMN_WIDTH, rowColumns)
      : MAX_ROW_COLUMN_WIDTH;
    rowColumnWidth = next;
    applyLayout();
    storage.set({ [PANEL_ROW_COLUMN_WIDTH_KEY]: next }).catch((error) => {
      console.warn('[Panel resize] Could not save row column width:', error);
    });
    return next;
  };

  const setRowColumnCount = (count) => {
    const rowColumns = getRowColumnCount();
    if (rowColumns <= 1) {
      return setRowColumnWidth(MAX_ROW_COLUMN_WIDTH);
    }
    return setRowColumnWidth(getRowColumnWidthForPanelCount(count, rowColumns));
  };

  const moveEdge = (state, delta) => {
    const widths = resizeColumns(state.widths, state.index, delta, state);
    const weights = getColumnWeights(widths, state.available, state.minWidth);
    weightsByLayout[getLayout()] = weights;
    applyWeights(weights, state.minWidth);
  };

  const startState = (handle) => ({ ...readGrid(grid), index: Number(handle.dataset.index) });

  layer.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('.panel-resize-handle');
    if (!handle || event.button !== 0) {
      return;
    }
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    drag = { ...startState(handle), handle, startX: event.clientX };
    handle.classList.add('active');
    document.body.classList.add('panel-resizing');
  });

  layer.addEventListener('pointermove', (event) => {
    if (drag) {
      moveEdge(drag, event.clientX - drag.startX);
    }
  });

  const endDrag = () => {
    if (!drag) {
      return;
    }
    drag.handle.classList.remove('active');
    drag = null;
    document.body.classList.remove('panel-resizing');
    save();
  };
  layer.addEventListener('pointerup', endDrag);
  layer.addEventListener('pointercancel', endDrag);
  layer.addEventListener('lostpointercapture', endDrag);

  layer.addEventListener('dblclick', (event) => {
    if (!event.target.closest('.panel-resize-handle')) {
      return;
    }
    delete weightsByLayout[getLayout()];
    applyLayout();
    save();
  });

  layer.addEventListener('keydown', (event) => {
    const handle = event.target.closest('.panel-resize-handle');
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!handle || !direction) {
      return;
    }
    event.preventDefault();
    moveEdge(startState(handle), direction * PANEL_RESIZE_KEY_STEP);
    save();
  });

  new MutationObserver(applyLayout).observe(grid, {
    attributes: true,
    attributeFilter: ['class'],
    childList: true
  });
  new ResizeObserver(renderHandles).observe(grid);
  applyLayout();
  return {
    refresh: renderHandles,
    setRowColumnWidth,
    setRowColumnCount,
    getRowColumnWidth: () => rowColumnWidth,
    getRowColumnCount: () => getRowColumnCount(),
    getRowColumnPanelCount: () => getRowColumnPanelCountForWidth(rowColumnWidth, getRowColumnCount() || 1)
  };
}
