/**
 * Lossless panel drag-and-drop reorder helpers backed strictly by
 * `Element.prototype.moveBefore()` (Chromium 133+).
 *
 * Never falls back to `insertBefore`, `appendChild`, or CSS `order`, because
 * reparenting an iframe without `moveBefore` reloads the document and destroys
 * in-memory state.
 */

export const MULTI_PANEL_MUTED_SLOTS_KEY = 'multiPanelMutedSlots';

/**
 * Feature-detects native `Element.prototype.moveBefore()` support.
 *
 * @param {object | null | undefined} [target]
 * @returns {boolean}
 */
export function supportsMoveBefore(
  target = typeof Element !== 'undefined' ? Element.prototype : null
) {
  return typeof target?.moveBefore === 'function';
}

/**
 * Resolves the target slot index for a pointer position across both single-row
 * (`1xN`) and multi-row (`2x2`, `3x2`, etc.) panel grids.
 *
 * @param {Array<{ left: number, top: number, right: number, bottom: number, width?: number, height?: number }>} panelRects
 * @param {number} draggedIndex
 * @param {number} clientX
 * @param {number} clientY
 * @returns {number}
 */
export function resolvePanelDropTargetIndex(panelRects, draggedIndex, clientX, clientY) {
  if (!Array.isArray(panelRects) || panelRects.length <= 1) {
    return draggedIndex;
  }

  for (let i = 0; i < panelRects.length; i += 1) {
    const rect = panelRects[i];
    if (!rect) continue;
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      return i;
    }
  }

  let closestIndex = draggedIndex;
  let closestDistSq = Infinity;
  for (let i = 0; i < panelRects.length; i += 1) {
    const rect = panelRects[i];
    if (!rect) continue;
    const centerX = (rect.left + rect.right) / 2;
    const centerY = (rect.top + rect.bottom) / 2;
    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const distSq = dx * dx + dy * dy;
    if (distSq < closestDistSq) {
      closestDistSq = distSq;
      closestIndex = i;
    }
  }

  return closestIndex;
}

/**
 * Reorders one `.panel-item` child inside `#panel-grid` using ONLY native
 * `grid.moveBefore()`. Returns `false` if `moveBefore` is unavailable or the
 * indices are invalid / no-op.
 *
 * @param {Element | null | undefined} grid
 * @param {Element[]} panelElements - Direct `.panel-item` children in DOM order.
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {boolean}
 */
export function reorderPanelElementWithMoveBefore(grid, panelElements, fromIndex, toIndex) {
  if (!grid || typeof grid.moveBefore !== 'function') {
    return false;
  }
  if (!Array.isArray(panelElements) || panelElements.length <= 1) {
    return false;
  }
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= panelElements.length ||
    toIndex >= panelElements.length ||
    fromIndex === toIndex
  ) {
    return false;
  }

  const draggedEl = panelElements[fromIndex];
  const referenceNode = toIndex < fromIndex
    ? panelElements[toIndex]
    : (panelElements[toIndex + 1] || null);

  if (!draggedEl || draggedEl === referenceNode) {
    return false;
  }

  grid.moveBefore(draggedEl, referenceNode);
  return true;
}

/**
 * Serializes currently muted panels into compact slot descriptors suitable for
 * `chrome.storage.session` (never persisted to `chrome.storage.sync`).
 *
 * @param {Array<{ id: string, providerId: string }>} panels
 * @param {Set<string>} mutedPanelIds
 * @param {(panel: object) => number | null} [getAccountIndex]
 * @returns {Array<{ index: number, providerId: string, accountIndex?: number }>}
 */
export function serializeMutedPanelSlots(panels, mutedPanelIds, getAccountIndex = () => null) {
  if (!Array.isArray(panels) || !(mutedPanelIds instanceof Set) || mutedPanelIds.size === 0) {
    return [];
  }

  const entries = [];
  panels.forEach((panel, index) => {
    if (!panel || !mutedPanelIds.has(panel.id)) {
      return;
    }
    const accountIndex = panel.providerId === 'gemini' ? getAccountIndex(panel) : null;
    entries.push({
      index,
      providerId: panel.providerId,
      ...(typeof accountIndex === 'number' ? { accountIndex } : {})
    });
  });
  return entries;
}

/**
 * Matches persisted session muted-slot entries against freshly initialized
 * panels (which receive new runtime `panel.id`s on reload or window transfer).
 *
 * @param {Array<{ id: string, providerId: string }>} panels
 * @param {unknown} savedMutedSlots
 * @param {(panel: object) => number | null} [getAccountIndex]
 * @returns {Set<string>}
 */
export function matchRestoredMutedPanelIds(panels, savedMutedSlots, getAccountIndex = () => null) {
  const matched = new Set();
  if (!Array.isArray(panels) || !Array.isArray(savedMutedSlots)) {
    return matched;
  }

  for (const entry of savedMutedSlots) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const index = entry.index;
    if (!Number.isInteger(index) || index < 0 || index >= panels.length) {
      continue;
    }
    const panel = panels[index];
    if (!panel || panel.providerId !== entry.providerId) {
      continue;
    }
    if (panel.providerId === 'gemini' && typeof entry.accountIndex === 'number') {
      if (getAccountIndex(panel) !== entry.accountIndex) {
        continue;
      }
    }
    matched.add(panel.id);
  }

  return matched;
}
