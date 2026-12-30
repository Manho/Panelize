/**
 * Opt-in "Panels per page" calculation and per-layout persistence helpers.
 *
 * Default is always Auto (null / omitted from storage) so existing 1xN layouts
 * keep their exact CSS behavior unless the user explicitly chooses a whole
 * number of visible panels per screen width.
 */

import { LAYOUT_PANEL_COUNTS } from './layout-auto-adjust.js';

export const PANEL_PER_PAGE_STORAGE_KEY = 'panelPerPageByLayout';
/** Readability floor matching PANEL_RESIZE_MIN_WIDTH so narrow windows never crush panels. */
export const PANEL_PER_PAGE_MIN_COLUMN_WIDTH = 200;

/**
 * Returns column count N for supported single-row multi-column layouts (1x2..1x12),
 * or null for 1x1, multi-row grid layouts, or unknown layouts.
 * @param {unknown} layout
 * @returns {number|null}
 */
export function getRowLayoutColumns(layout) {
  if (typeof layout !== 'string' || !LAYOUT_PANEL_COUNTS[layout]) {
    return null;
  }
  const match = /^1x(\d+)$/.exec(layout);
  if (!match) {
    return null;
  }
  const columns = Number(match[1]);
  return columns > 1 ? columns : null;
}

/**
 * @param {unknown} layout
 * @returns {boolean}
 */
export function isRowPerPageSupported(layout) {
  return getRowLayoutColumns(layout) !== null;
}

/**
 * Normalizes a panels-per-page value for a specific layout.
 * Returns an integer in [1, N] or null for Auto / unset / unsupported layout.
 * @param {unknown} value
 * @param {string} layout
 * @returns {number|null}
 */
export function normalizePanelsPerPage(value, layout) {
  const maxCols = getRowLayoutColumns(layout);
  if (!maxCols) {
    return null;
  }
  if (value === null || value === undefined || value === '' || value === 'auto') {
    return null;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }
  const rounded = Math.round(numeric);
  if (rounded < 1) {
    return null;
  }
  return Math.min(rounded, maxCols);
}

/**
 * Sanitizes a stored layout -> panelsPerPage map.
 * Omits Auto entries, invalid values, and unsupported layouts.
 * @param {unknown} rawMap
 * @returns {Record<string, number>}
 */
export function normalizePanelsPerPageMap(rawMap) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return {};
  }
  const normalized = {};
  for (const [layout, value] of Object.entries(rawMap)) {
    const perPage = normalizePanelsPerPage(value, layout);
    if (perPage !== null) {
      normalized[layout] = perPage;
    }
  }
  return normalized;
}

/**
 * Reads the normalized panels-per-page value for one layout (null = Auto).
 * @param {unknown} rawMap
 * @param {string} layout
 * @returns {number|null}
 */
export function getPanelsPerPageForLayout(rawMap, layout) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return null;
  }
  return normalizePanelsPerPage(rawMap[layout], layout);
}

/**
 * Returns a new map with only `layout` updated (never clobbers other layouts).
 * Passing null / 'auto' / 0 removes the layout entry (restoring Auto).
 * @param {unknown} rawMap
 * @param {string} layout
 * @param {unknown} value
 * @returns {Record<string, number>}
 */
export function setPanelsPerPageInMap(rawMap, layout, value) {
  const next = normalizePanelsPerPageMap(rawMap);
  const normalizedValue = normalizePanelsPerPage(value, layout);
  if (normalizedValue === null) {
    delete next[layout];
  } else {
    next[layout] = normalizedValue;
  }
  return next;
}

/**
 * Converts a range slider value (`"0"` = Auto, `"1".."N"` = explicit count)
 * into a normalized panels-per-page value for `layout`.
 * @param {string|number} sliderValue
 * @param {string} layout
 * @returns {number|null}
 */
export function sliderValueToPanelsPerPage(sliderValue, layout) {
  const numeric = Number(sliderValue);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return null;
  }
  return normalizePanelsPerPage(numeric, layout);
}

/**
 * Converts a normalized panels-per-page value (null or 1..N) into slider string value.
 * @param {number|null} perPage
 * @returns {string}
 */
export function panelsPerPageToSliderValue(perPage) {
  return Number.isInteger(perPage) && perPage >= 1 ? String(perPage) : '0';
}

/**
 * Formats a panels-per-page value for UI display using the i18n translator.
 * @param {number|null} perPage
 * @param {(key: string, substitutions?: string|string[]) => string} translate
 * @returns {string}
 */
export function formatPanelsPerPageValue(perPage, translate) {
  if (Number.isInteger(perPage) && perPage >= 1) {
    return translate('panelsPerPageValueCount', String(perPage));
  }
  return translate('panelsPerPageAuto');
}

/**
 * Computes the effective visible panels-per-page count, clamping to:
 * 1) actual rendered track count (so fewer open panels never create dead scroll tails), and
 * 2) readable minimum column width on narrow viewports (when containerWidth > 0).
 * @param {{
 *   panelsPerPage: number|null,
 *   trackCount: number,
 *   containerWidth?: number,
 *   gap?: number,
 *   minWidth?: number
 * }} options
 * @returns {number|null}
 */
export function getEffectivePanelsPerPage({
  panelsPerPage,
  trackCount,
  containerWidth = 0,
  gap = 0,
  minWidth = PANEL_PER_PAGE_MIN_COLUMN_WIDTH
}) {
  if (!Number.isInteger(panelsPerPage) || panelsPerPage < 1) {
    return null;
  }
  const safeTracks = Math.max(1, Math.floor(Number(trackCount) || 1));
  let effective = Math.min(panelsPerPage, safeTracks);
  if (containerWidth > 0 && minWidth > 0) {
    const safeGap = Math.max(0, Number(gap) || 0);
    const maxFitting = Math.max(1, Math.floor((containerWidth + safeGap) / (minWidth + safeGap)));
    effective = Math.min(effective, maxFitting);
  }
  return Math.max(1, effective);
}

/**
 * Builds a CSS `grid-template-columns` value for equal whole-panel columns per page
 * with gap compensation and a minimum readable column width floor.
 * @param {{
 *   trackCount: number,
 *   effectivePerPage: number,
 *   gap?: number,
 *   minWidth?: number
 * }} options
 * @returns {string}
 */
export function getPerPageColumnTemplate({
  trackCount,
  effectivePerPage,
  gap = 0,
  minWidth = PANEL_PER_PAGE_MIN_COLUMN_WIDTH
}) {
  const safeTracks = Math.max(1, Math.floor(Number(trackCount) || 1));
  const safePerPage = Math.max(1, Math.min(safeTracks, Math.floor(Number(effectivePerPage) || 1)));
  const safeGap = Math.max(0, Number(gap) || 0);
  const safeMinWidth = Math.max(0, Number(minWidth) || 0);

  if (safePerPage === 1) {
    return `repeat(${safeTracks}, 100%)`;
  }

  const totalGap = Number(((safePerPage - 1) * safeGap).toFixed(2));
  const colExpr = totalGap > 0
    ? `calc((100% - ${totalGap}px) / ${safePerPage})`
    : `calc(100% / ${safePerPage})`;
  const trackSize = safeMinWidth > 0
    ? `max(min(${safeMinWidth}px, 100%), ${colExpr})`
    : colExpr;
  return `repeat(${safeTracks}, ${trackSize})`;
}
