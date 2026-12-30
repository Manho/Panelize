/**
 * Drag handles between panel columns.
 *
 * Column widths are stored per layout as weights: each column becomes
 * minmax(minWidth * weight, weight fr). When the window fits the columns they
 * share it in proportion; when it does not (1xN layouts scroll sideways) each
 * column is minWidth * weight wide.
 */

import {
  PANEL_PER_PAGE_STORAGE_KEY,
  getEffectivePanelsPerPage,
  getPanelsPerPageForLayout,
  getPerPageColumnTemplate,
  getRowLayoutColumns,
  normalizePanelsPerPage,
  normalizePanelsPerPageMap,
  setPanelsPerPageInMap
} from './panel-per-page.js';

export {
  PANEL_PER_PAGE_STORAGE_KEY,
  getEffectivePanelsPerPage,
  getPanelsPerPageForLayout,
  getPerPageColumnTemplate,
  getRowLayoutColumns,
  normalizePanelsPerPage,
  normalizePanelsPerPageMap,
  setPanelsPerPageInMap
};

export const PANEL_COLUMN_WEIGHTS_KEY = 'panelColumnWeights';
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
  const total = sum(widths);
  const scrolls = minWidth > 0 && total > available + 1;
  const base = scrolls ? minWidth : Math.max(minWidth, available / widths.length);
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
  const containerWidth = Math.max(0, grid.clientWidth - paddingLeft - paddingRight);
  return {
    widths,
    gap,
    paddingLeft,
    paddingRight,
    containerWidth,
    minWidth: parseFloat(style.getPropertyValue('--panel-min-width')) || 0,
    available: grid.clientWidth - paddingLeft - paddingRight - gap * Math.max(0, widths.length - 1),
    scrolls: grid.scrollWidth > grid.clientWidth + 1
  };
}

function getOpenPanelCount(grid) {
  return Array.from(grid.children).filter((child) => child.classList?.contains('panel-item')).length;
}

/**
 * @param {{
 *   grid: HTMLElement,
 *   getLayout: () => string,
 *   storage: {get: Function, set: Function},
 *   perPageStorage?: {get: Function, set: Function},
 *   label: string,
 *   onPerPageChange?: (perPageByLayout: Record<string, number>) => void
 * }} options - Does nothing without a grid.
 * @returns {Promise<{
 *   refresh: () => void,
 *   applyLayout: () => void,
 *   getPanelsPerPage: (layout?: string) => number|null,
 *   getPanelsPerPageMap: () => Record<string, number>,
 *   hasCustomWeights: (layout?: string) => boolean,
 *   previewPanelsPerPage: (value: unknown, layout?: string) => number|null,
 *   setPanelsPerPage: (value: unknown, layout?: string) => Record<string, number>,
 *   resetLayoutColumns: (layout?: string) => Record<string, number>,
 *   syncPanelsPerPageMap: (rawMap: unknown) => void,
 *   syncColumnWeightsMap: (rawMap: unknown) => void
 * }|undefined>}
 */
export async function setupPanelResize({
  grid,
  getLayout,
  storage,
  perPageStorage = storage,
  label,
  onPerPageChange
}) {
  if (!grid) {
    return;
  }
  let weightsByLayout = {};
  try {
    const stored = await storage.get(PANEL_COLUMN_WEIGHTS_KEY);
    weightsByLayout = stored?.[PANEL_COLUMN_WEIGHTS_KEY] || {};
  } catch (error) {
    console.warn('[Panel resize] Could not load column widths:', error);
  }

  let perPageByLayout = {};
  try {
    const storedPerPage = await perPageStorage.get(PANEL_PER_PAGE_STORAGE_KEY);
    perPageByLayout = normalizePanelsPerPageMap(storedPerPage?.[PANEL_PER_PAGE_STORAGE_KEY]);
  } catch (error) {
    console.warn('[Panel resize] Could not load panels per page:', error);
  }

  const layer = document.createElement('div');
  layer.className = 'panel-resize-handles';
  grid.prepend(layer);
  let drag = null;
  let perPageDirty = false;
  let lastAppliedPerPageTemplate = null;

  const saveWeights = () => {
    storage.set({ [PANEL_COLUMN_WEIGHTS_KEY]: weightsByLayout }).catch((error) => {
      console.warn('[Panel resize] Could not save column widths:', error);
    });
  };

  const savePerPage = () => {
    perPageStorage.set({ [PANEL_PER_PAGE_STORAGE_KEY]: perPageByLayout }).catch((error) => {
      console.warn('[Panel resize] Could not save panels per page:', error);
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
    lastAppliedPerPageTemplate = null;
    delete grid.dataset.panelsPerPage;
    grid.style.gridTemplateColumns = weights ? getColumnTemplate(weights, minWidth) : '';
    renderHandles();
  };

  const buildPerPageTemplateForGrid = (layout, perPage, { gap, containerWidth }) => {
    const layoutCols = getRowLayoutColumns(layout);
    if (!layoutCols || perPage === null) {
      return null;
    }
    const openPanels = getOpenPanelCount(grid);
    const trackCount = openPanels > 0 ? openPanels : layoutCols;
    const effectivePerPage = getEffectivePanelsPerPage({
      panelsPerPage: perPage,
      trackCount,
      containerWidth,
      gap,
      minWidth: PANEL_RESIZE_MIN_WIDTH
    });
    return {
      effectivePerPage,
      template: getPerPageColumnTemplate({
        trackCount,
        effectivePerPage,
        gap,
        minWidth: PANEL_RESIZE_MIN_WIDTH
      })
    };
  };

  const applyLayout = () => {
    const layout = getLayout();
    grid.style.gridTemplateColumns = '';
    delete grid.dataset.panelsPerPage;
    lastAppliedPerPageTemplate = null;
    const gridMetrics = readGrid(grid);
    const perPage = getPanelsPerPageForLayout(perPageByLayout, layout);
    if (perPage !== null) {
      const resolved = buildPerPageTemplateForGrid(layout, perPage, gridMetrics);
      if (resolved) {
        lastAppliedPerPageTemplate = resolved.template;
        grid.dataset.panelsPerPage = String(resolved.effectivePerPage);
        grid.style.gridTemplateColumns = resolved.template;
        renderHandles();
        return;
      }
    }
    const weights = weightsByLayout[layout];
    const openPanels = getOpenPanelCount(grid);
    const layoutCols = getRowLayoutColumns(layout);
    const hasFullWeights = isValidColumnWeights(weights, gridMetrics.widths.length)
      && gridMetrics.widths.length > 1;
    const hasPartialRowWeights = Boolean(
      layoutCols && openPanels > 1 && openPanels < layoutCols && isValidColumnWeights(weights, openPanels)
    );
    applyWeights(hasFullWeights || hasPartialRowWeights ? weights : null, gridMetrics.minWidth);
  };

  const handleGridResize = () => {
    const layout = getLayout();
    const perPage = getPanelsPerPageForLayout(perPageByLayout, layout);
    if (perPage !== null) {
      const gridMetrics = readGrid(grid);
      const resolved = buildPerPageTemplateForGrid(layout, perPage, gridMetrics);
      if (resolved && resolved.template !== lastAppliedPerPageTemplate) {
        lastAppliedPerPageTemplate = resolved.template;
        grid.dataset.panelsPerPage = String(resolved.effectivePerPage);
        grid.style.gridTemplateColumns = resolved.template;
      }
    }
    renderHandles();
  };

  const moveEdge = (state, delta) => {
    const layout = getLayout();
    const widths = resizeColumns(state.widths, state.index, delta, state);
    const weights = getColumnWeights(widths, state.available, state.minWidth);
    weightsByLayout[layout] = weights;
    if (layout in perPageByLayout) {
      perPageByLayout = setPanelsPerPageInMap(perPageByLayout, layout, null);
      perPageDirty = true;
    }
    applyWeights(weights, state.minWidth);
  };

  const startState = (handle) => ({ ...readGrid(grid), index: Number(handle.dataset.index) });

  layer.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('.panel-resize-handle');
    if (!handle || event.button !== 0) {
      return;
    }
    event.preventDefault();
    handle.setPointerCapture?.(event.pointerId);
    drag = { ...startState(handle), handle, startX: event.clientX, moved: false };
    handle.classList.add('active');
    document.body.classList.add('panel-resizing');
  });

  layer.addEventListener('pointermove', (event) => {
    if (!drag) {
      return;
    }
    const delta = event.clientX - drag.startX;
    if (!drag.moved) {
      if (delta === 0) {
        return;
      }
      drag.moved = true;
    }
    moveEdge(drag, delta);
  });

  const endDrag = () => {
    if (!drag) {
      return;
    }
    const didMove = drag.moved;
    drag.handle.classList.remove('active');
    drag = null;
    document.body.classList.remove('panel-resizing');
    if (didMove) {
      saveWeights();
      if (perPageDirty) {
        perPageDirty = false;
        savePerPage();
        onPerPageChange?.({ ...perPageByLayout });
      }
    }
  };
  layer.addEventListener('pointerup', endDrag);
  layer.addEventListener('pointercancel', endDrag);
  layer.addEventListener('lostpointercapture', endDrag);

  layer.addEventListener('dblclick', (event) => {
    if (!event.target.closest('.panel-resize-handle')) {
      return;
    }
    const layout = getLayout();
    const hadPerPage = layout in perPageByLayout;
    delete weightsByLayout[layout];
    if (hadPerPage) {
      perPageByLayout = setPanelsPerPageInMap(perPageByLayout, layout, null);
    }
    applyLayout();
    saveWeights();
    if (hadPerPage) {
      savePerPage();
      onPerPageChange?.({ ...perPageByLayout });
    }
  });

  layer.addEventListener('keydown', (event) => {
    const handle = event.target.closest('.panel-resize-handle');
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!handle || !direction) {
      return;
    }
    event.preventDefault();
    moveEdge(startState(handle), direction * PANEL_RESIZE_KEY_STEP);
    saveWeights();
    if (perPageDirty) {
      perPageDirty = false;
      savePerPage();
      onPerPageChange?.({ ...perPageByLayout });
    }
  });

  const previewPanelsPerPage = (value, layout = getLayout()) => {
    perPageByLayout = setPanelsPerPageInMap(perPageByLayout, layout, value);
    if (layout === getLayout()) {
      applyLayout();
    }
    return getPanelsPerPageForLayout(perPageByLayout, layout);
  };

  const setPanelsPerPage = (value, layout = getLayout()) => {
    const nextMap = setPanelsPerPageInMap(perPageByLayout, layout, value);
    const hadWeights = layout in weightsByLayout;
    perPageByLayout = nextMap;
    if (hadWeights) {
      delete weightsByLayout[layout];
      saveWeights();
    }
    if (layout === getLayout()) {
      applyLayout();
    }
    savePerPage();
    onPerPageChange?.({ ...perPageByLayout });
    return { ...perPageByLayout };
  };

  const resetLayoutColumns = (layout = getLayout()) => {
    const hadWeights = layout in weightsByLayout;
    const hadPerPage = layout in perPageByLayout;
    if (hadWeights) {
      delete weightsByLayout[layout];
    }
    if (hadPerPage) {
      perPageByLayout = setPanelsPerPageInMap(perPageByLayout, layout, null);
    }
    if (layout === getLayout()) {
      applyLayout();
    }
    if (hadWeights) {
      saveWeights();
    }
    if (hadPerPage) {
      savePerPage();
      onPerPageChange?.({ ...perPageByLayout });
    }
    return { ...perPageByLayout };
  };

  const syncPanelsPerPageMap = (rawMap) => {
    perPageByLayout = normalizePanelsPerPageMap(rawMap);
    applyLayout();
  };

  const syncColumnWeightsMap = (rawMap) => {
    weightsByLayout = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)
      ? { ...rawMap }
      : {};
    applyLayout();
  };

  new MutationObserver((mutations) => {
    const relevant = mutations.some((mutation) => {
      if (mutation.type === 'attributes') {
        return true;
      }
      if (mutation.type === 'childList') {
        const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
        return nodes.some((node) => node !== layer && node.classList?.contains('panel-item'));
      }
      return false;
    });
    if (relevant) {
      applyLayout();
    }
  }).observe(grid, { attributes: true, attributeFilter: ['class'], childList: true });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(handleGridResize).observe(grid);
  }
  applyLayout();

  return {
    refresh: renderHandles,
    applyLayout,
    getPanelsPerPage: (layout = getLayout()) => getPanelsPerPageForLayout(perPageByLayout, layout),
    getPanelsPerPageMap: () => ({ ...perPageByLayout }),
    hasCustomWeights: (layout = getLayout()) => Boolean(weightsByLayout[layout]),
    previewPanelsPerPage,
    setPanelsPerPage,
    resetLayoutColumns,
    syncPanelsPerPageMap,
    syncColumnWeightsMap
  };
}
