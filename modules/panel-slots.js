/**
 * Multi-Panel slot Single Source of Truth (`multiPanelSlots`) helpers.
 *
 * Compact synced representation:
 *   `Array<{ providerId: string, accountIndex?: number }>`
 * `accountIndex` is only stored for Gemini when an explicit `/u/<n>` account
 * index is selected (omitted when null/default to stay within chrome.storage.sync
 * per-item 8KB quota).
 */

import { normalizeGeminiAccountIndex } from './gemini-account.js';
import { CUSTOM_PROVIDER_ID_PATTERN, hasProviderDescriptor } from './provider-registry.js';

export const MULTI_PANEL_SLOTS_KEY = 'multiPanelSlots';
export const DEFAULT_MAX_PANEL_SLOTS = 12;

/**
 * Builds a compact, normalized slot object for one panel.
 *
 * @param {string} providerId
 * @param {number | string | null | undefined} [accountIndex=null]
 * @returns {{ providerId: string, accountIndex?: number }}
 */
export function createPanelSlot(providerId, accountIndex = null) {
  const slot = { providerId };
  if (providerId === 'gemini') {
    const normalized = normalizeGeminiAccountIndex(accountIndex);
    if (normalized !== null) {
      slot.accountIndex = normalized;
    }
  }
  return slot;
}

/**
 * Normalizes an arbitrary `multiPanelSlots` value into a clean array of compact
 * slot objects, or `null` when the input is not an array.
 *
 * @param {unknown} rawSlots
 * @param {object} [options]
 * @param {(providerId: string) => boolean} [options.isAllowedProviderId]
 * @param {number} [options.maxSlots=DEFAULT_MAX_PANEL_SLOTS]
 * @returns {Array<{ providerId: string, accountIndex?: number }> | null}
 */
export function normalizeMultiPanelSlots(
  rawSlots,
  { isAllowedProviderId = null, maxSlots = DEFAULT_MAX_PANEL_SLOTS } = {}
) {
  if (!Array.isArray(rawSlots)) {
    return null;
  }

  const normalized = [];
  for (const entry of rawSlots) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const rawId = typeof entry.providerId === 'string' ? entry.providerId.trim() : '';
    if (!rawId) {
      continue;
    }
    if (typeof isAllowedProviderId === 'function' && !isAllowedProviderId(rawId)) {
      continue;
    }
    normalized.push(createPanelSlot(rawId, entry.accountIndex));
    if (normalized.length >= maxSlots) {
      break;
    }
  }

  return normalized;
}

/**
 * Re-inserts non-openable synced slots from `previousSlots` (such as foreign
 * custom provider IDs, known-but-unauthorized custom providers, or unauthorized
 * optional built-in providers on another device) into `nextSlots` at their
 * original relative positions, while allowing locally openable slots explicitly
 * removed by the user to stay removed.
 *
 * @param {Array<{ providerId: string, accountIndex?: number }>} nextSlots
 * @param {unknown} previousSlots
 * @param {(id: string) => boolean} [isOpenableId=hasProviderDescriptor]
 * @returns {Array<{ providerId: string, accountIndex?: number }>}
 */
export function preserveForeignCustomSlots(
  nextSlots,
  previousSlots,
  isOpenableId = hasProviderDescriptor
) {
  const baseNext = normalizeMultiPanelSlots(nextSlots) || [];
  const basePrev = normalizeMultiPanelSlots(previousSlots);
  if (!basePrev || basePrev.length === 0) {
    return baseNext;
  }

  const checkOpenable = typeof isOpenableId === 'function' ? isOpenableId : () => false;
  const isPreservableId = (id) =>
    CUSTOM_PROVIDER_ID_PATTERN.test(id) || hasProviderDescriptor(id);
  const remainingNextCounts = new Map();
  for (const slot of baseNext) {
    remainingNextCounts.set(slot.providerId, (remainingNextCounts.get(slot.providerId) || 0) + 1);
  }

  const survivingPrevCounts = new Map();
  const buckets = new Map();
  let preservedCount = 0;

  let survivingSlot = 0;
  for (const slot of basePrev) {
    const id = slot.providerId;
    const remaining = remainingNextCounts.get(id) || 0;
    if (remaining > 0) {
      remainingNextCounts.set(id, remaining - 1);
      survivingPrevCounts.set(id, (survivingPrevCounts.get(id) || 0) + 1);
      survivingSlot += 1;
      continue;
    }

    if (!checkOpenable(id) && isPreservableId(id)) {
      preservedCount += 1;
      if (!buckets.has(survivingSlot)) {
        buckets.set(survivingSlot, []);
      }
      buckets.get(survivingSlot).push(slot);
    }
  }

  if (preservedCount === 0) {
    return baseNext;
  }

  const result = [...(buckets.get(0) || [])];
  let emittedSurviving = 0;
  const emittedCounts = new Map();

  for (const slot of baseNext) {
    result.push(slot);
    const id = slot.providerId;
    const targetCount = survivingPrevCounts.get(id) || 0;
    const emitted = emittedCounts.get(id) || 0;
    if (emitted < targetCount) {
      emittedCounts.set(id, emitted + 1);
      emittedSurviving += 1;
      const slotItems = buckets.get(emittedSurviving);
      if (slotItems) {
        result.push(...slotItems);
      }
    }
  }

  return result;
}

/**
 * Stably merges the unique relative provider order from open `slots` back into
 * `existingProviderOrder` without dropping or shifting disabled, unopened, or
 * foreign providers.
 *
 * @param {Array<{ providerId: string, accountIndex?: number }>} slots
 * @param {unknown} existingProviderOrder
 * @param {string[]} [availableProviderIds=[]]
 * @returns {string[]}
 */
export function mergeSlotsIntoProviderOrder(
  slots,
  existingProviderOrder,
  availableProviderIds = []
) {
  const normalizedSlots = normalizeMultiPanelSlots(slots) || [];
  const openIds = [];
  const openIdSet = new Set();
  for (const slot of normalizedSlots) {
    if (!openIdSet.has(slot.providerId)) {
      openIdSet.add(slot.providerId);
      openIds.push(slot.providerId);
    }
  }

  const baseOrder = [];
  const baseOrderSet = new Set();
  const pushUnique = (id) => {
    if (typeof id === 'string' && id && !baseOrderSet.has(id)) {
      baseOrderSet.add(id);
      baseOrder.push(id);
    }
  };

  if (Array.isArray(existingProviderOrder) && existingProviderOrder.length > 0) {
    existingProviderOrder.forEach(pushUnique);
    (Array.isArray(availableProviderIds) ? availableProviderIds : []).forEach(pushUnique);
  } else {
    openIds.forEach(pushUnique);
    (Array.isArray(availableProviderIds) ? availableProviderIds : []).forEach(pushUnique);
  }

  if (openIds.length === 0) {
    return baseOrder;
  }

  const occupiedIndices = [];
  for (let i = 0; i < baseOrder.length; i += 1) {
    if (openIdSet.has(baseOrder[i])) {
      occupiedIndices.push(i);
    }
  }

  const placedOpenIds = openIds.filter((id) => baseOrderSet.has(id));
  const extraOpenIds = openIds.filter((id) => !baseOrderSet.has(id));

  const merged = [...baseOrder];
  occupiedIndices.forEach((slotIndex, orderPos) => {
    merged[slotIndex] = placedOpenIds[orderPos];
  });
  extraOpenIds.forEach((id) => merged.push(id));

  return merged;
}

/**
 * Synchronizes stored `multiPanelSlots` when Settings toggles, reorders, or
 * deletes providers. Preserves foreign custom slots and per-slot Gemini
 * `accountIndex` values, avoids regrouping interleaved duplicate slots unless
 * the relative order of open providers actually changed, and returns `null` if
 * no slots remain.
 *
 * @param {object} options
 * @param {unknown} options.currentSlots
 * @param {string[]} [options.enabledProviders]
 * @param {string[] | null} [options.providerOrder]
 * @param {string[] | null} [options.previousProviderOrder]
 * @param {string[]} [options.removedProviderIds=[]]
 * @param {(id: string) => boolean} [options.isKnownId=hasProviderDescriptor]
 * @returns {Array<{ providerId: string, accountIndex?: number }> | null}
 */
export function syncSlotsWithSettingsChange({
  currentSlots,
  enabledProviders,
  providerOrder = null,
  previousProviderOrder = null,
  removedProviderIds = [],
  isKnownId = hasProviderDescriptor
} = {}) {
  const normalized = normalizeMultiPanelSlots(currentSlots);
  if (!normalized) {
    return null;
  }

  const checkKnown = typeof isKnownId === 'function' ? isKnownId : () => false;
  const enabledSet = Array.isArray(enabledProviders) ? new Set(enabledProviders) : null;
  const removedSet = new Set(Array.isArray(removedProviderIds) ? removedProviderIds : []);

  const survivingLocal = [];
  for (const slot of normalized) {
    if (removedSet.has(slot.providerId)) {
      continue;
    }
    const isForeignCustom =
      CUSTOM_PROVIDER_ID_PATTERN.test(slot.providerId) && !checkKnown(slot.providerId);
    if (isForeignCustom) {
      continue;
    }
    if (enabledSet && !enabledSet.has(slot.providerId)) {
      continue;
    }
    survivingLocal.push(slot);
  }

  let orderedLocal = survivingLocal;
  if (Array.isArray(providerOrder) && providerOrder.length > 0 && survivingLocal.length > 1) {
    const openUniqueOrder = [];
    const seenOpen = new Set();
    for (const slot of survivingLocal) {
      if (!seenOpen.has(slot.providerId)) {
        seenOpen.add(slot.providerId);
        openUniqueOrder.push(slot.providerId);
      }
    }

    const buildOrderIndex = (orderList) => {
      const map = new Map();
      orderList.forEach((id, idx) => {
        if (!map.has(id)) {
          map.set(id, idx);
        }
      });
      return map;
    };

    const orderIndex = buildOrderIndex(providerOrder);
    const sortUniqueByIndex = (ids, indexMap) =>
      [...ids].sort((a, b) => {
        const rankA = indexMap.has(a) ? indexMap.get(a) : Infinity;
        const rankB = indexMap.has(b) ? indexMap.get(b) : Infinity;
        if (rankA !== rankB) {
          return rankA - rankB;
        }
        return openUniqueOrder.indexOf(a) - openUniqueOrder.indexOf(b);
      });

    const nextRelativeOrder = sortUniqueByIndex(openUniqueOrder, orderIndex);
    const baselineRelativeOrder = Array.isArray(previousProviderOrder) && previousProviderOrder.length > 0
      ? sortUniqueByIndex(openUniqueOrder, buildOrderIndex(previousProviderOrder))
      : openUniqueOrder;
    const relativeOrderChanged = nextRelativeOrder.some(
      (id, idx) => id !== baselineRelativeOrder[idx]
    );

    if (relativeOrderChanged) {
      orderedLocal = survivingLocal
        .map((slot, originalIdx) => ({
          slot,
          originalIdx,
          rank: orderIndex.has(slot.providerId) ? orderIndex.get(slot.providerId) : Infinity
        }))
        .sort((a, b) => a.rank - b.rank || a.originalIdx - b.originalIdx)
        .map((entry) => entry.slot);
    }
  }

  const preservedPrevious = normalized.filter((slot) => !removedSet.has(slot.providerId));
  const synced = preserveForeignCustomSlots(orderedLocal, preservedPrevious, checkKnown);
  return synced.length > 0 ? synced : null;
}

/**
 * Resolves the initial Multi-Panel slots and reports which fallback source
 * produced them so callers can distinguish explicit default Gemini slots
 * (`source === 'slots'`) from legacy/order fallbacks that inherit global
 * `geminiAccountIndex`.
 *
 * Priority:
 *   1. `multiPanelSlots` (`'slots'`)
 *   2. `providerOrder` + `enabledProviders` (`'providerOrder'`)
 *   3. `enabledProviders` (`'enabledProviders'`)
 *   4. Legacy `multiPanelProviders` (`'legacy'`)
 *   5. `defaultProviderIds` (`'defaults'`)
 *
 * @param {object} options
 * @param {unknown} options.multiPanelSlots
 * @param {unknown} options.providerOrder
 * @param {unknown} options.enabledProviders
 * @param {unknown} options.legacyMultiPanelProviders
 * @param {Iterable<string>} options.availableProviderIds
 * @param {string[]} [options.defaultProviderIds=[]]
 * @param {number} [options.maxCount=DEFAULT_MAX_PANEL_SLOTS]
 * @returns {{ slots: Array<{ providerId: string, accountIndex?: number }>, source: 'slots' | 'providerOrder' | 'enabledProviders' | 'legacy' | 'defaults' | 'empty' }}
 */
export function resolveInitialPanelSlotsWithSource({
  multiPanelSlots,
  providerOrder,
  enabledProviders,
  legacyMultiPanelProviders,
  availableProviderIds,
  defaultProviderIds = [],
  maxCount = DEFAULT_MAX_PANEL_SLOTS
}) {
  const availableSet = new Set(availableProviderIds || []);
  const limit = Math.max(0, Math.min(maxCount, DEFAULT_MAX_PANEL_SLOTS));
  if (limit === 0 || availableSet.size === 0) {
    return { slots: [], source: 'empty' };
  }

  const fromSlots = normalizeMultiPanelSlots(multiPanelSlots, {
    isAllowedProviderId: (id) => availableSet.has(id),
    maxSlots: limit
  });
  if (fromSlots && fromSlots.length > 0) {
    return { slots: fromSlots, source: 'slots' };
  }

  if (Array.isArray(providerOrder) && providerOrder.length > 0) {
    const filtered = providerOrder.filter((id) => availableSet.has(id)).slice(0, limit);
    if (filtered.length > 0) {
      return { slots: filtered.map((id) => createPanelSlot(id)), source: 'providerOrder' };
    }
  }

  if (Array.isArray(enabledProviders) && enabledProviders.length > 0) {
    const filtered = enabledProviders.filter((id) => availableSet.has(id)).slice(0, limit);
    if (filtered.length > 0) {
      return { slots: filtered.map((id) => createPanelSlot(id)), source: 'enabledProviders' };
    }
  }

  if (Array.isArray(legacyMultiPanelProviders) && legacyMultiPanelProviders.length > 0) {
    const filtered = legacyMultiPanelProviders.filter((id) => availableSet.has(id)).slice(0, limit);
    if (filtered.length > 0) {
      return { slots: filtered.map((id) => createPanelSlot(id)), source: 'legacy' };
    }
  }

  const defaults = (Array.isArray(defaultProviderIds) ? defaultProviderIds : [])
    .filter((id) => availableSet.has(id))
    .slice(0, limit)
    .map((id) => createPanelSlot(id));
  return { slots: defaults, source: defaults.length > 0 ? 'defaults' : 'empty' };
}

/**
 * Resolves the initial Multi-Panel slots following the locked priority:
 *   1. `multiPanelSlots` (SSOT)
 *   2. `providerOrder` + `enabledProviders`
 *   3. Legacy `multiPanelProviders` fallback (migration only)
 *   4. `defaultProviderIds`
 *
 * @param {object} options
 * @returns {Array<{ providerId: string, accountIndex?: number }>}
 */
export function resolveInitialPanelSlots(options) {
  return resolveInitialPanelSlotsWithSource(options).slots;
}
