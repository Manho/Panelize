/**
 * Multi-Panel AI Comparison - Main JavaScript
 *
 * This module implements the multi-panel AI comparison feature,
 * allowing users to compare responses from multiple AI providers side by side.
 */

import {
  getProviderById,
  getEnabledProviders,
  getProviderIcon,
  getTemporaryChatNormalUrl as getProviderTemporaryChatNormalUrl,
  getTemporaryChatUrl,
  isTemporaryChatSupportedProvider,
  isUrlDrivenTemporaryChatProvider,
  requiresTemporaryChatActivationRetry
} from '../modules/providers.js';
import {
  getProviderDescriptor,
  hasProviderDescriptor,
  listProviderDescriptors
} from '../modules/provider-registry.js';
import {
  createPanelSlot,
  mergeSlotsIntoProviderOrder,
  normalizeMultiPanelSlots,
  preserveForeignCustomSlots,
  resolveInitialPanelSlotsWithSource
} from '../modules/panel-slots.js';
import {
  getCustomProviderOrigin,
  isCustomProviderId,
  loadCustomProviders,
  subscribeCustomProvidersChanged
} from '../modules/custom-providers.js';
import { applyCustomProviderFavicon } from '../modules/custom-provider-favicon.js';
import { createCustomApiHostBridge } from '../modules/custom-api-bridge.js';
import { createCustomSwRecoveryController } from '../modules/custom-sw-recovery.js';
import { DEFAULT_PROVIDER_IDS } from '../modules/provider-defaults.js';
import { isFirefoxExtension } from '../modules/browser-env.js';
import { FIREFOX_SESSION_FRAME_RULES_SYNC_ACTION } from '../modules/firefox-frame-rules.js';
import {
  getMissingFirefoxHostPermissions,
  requestFirefoxHostPermissions
} from '../modules/firefox-permissions.js';
import { GROK_WEBSOCKET_COOKIE_SYNC_ACTION } from '../modules/grok-websocket-cookies.js';
import {
  EMBEDDED_FRAME_COOKIE_SYNC_ACTION,
  hasPendingEmbeddedCookieCleanupForProvider,
  requiresEmbeddedFrameCookieSync
} from '../modules/embedded-frame-cookies.js';
import { OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION } from '../modules/optional-provider-access.js';
import {
  DEFAULT_GEMINI_ACCOUNT_INDEX,
  GEMINI_ACCOUNT_OPTIONS,
  extractGoogleAccountIndexFromUrl,
  getGeminiAccountOptionLabel,
  getGeminiProviderUrl,
  getGeminiTemporaryChatNormalUrl,
  normalizeGeminiAccountIndex,
  toGeminiAccountSelectValue
} from '../modules/gemini-account.js';
import {
  DEFAULT_GOOGLE_PROVIDER_MODE,
  GOOGLE_PROVIDER_MODE_AI,
  GOOGLE_PROVIDER_MODE_SEARCH,
  getGoogleProviderUrl,
  normalizeGoogleProviderMode
} from '../modules/google-mode.js';
import {
  getProviderFrameOrigins,
  findMessageSourcePanel,
  formatPanelLinksText,
  getProviderOpenUrl,
  isProviderAllowedUrl,
  isProviderCurrentUrl
} from '../modules/provider-open-url.js';
import { getSetting, saveSetting } from '../modules/settings.js';
import {
  LAYOUT_PANEL_COUNTS,
  getAutoAdjustedLayout,
  getAutoShrunkLayout
} from '../modules/layout-auto-adjust.js';
import { applyTheme } from '../modules/theme-manager.js';
import { t, initializeLanguage, translatePage, getTranslationLocale } from '../modules/i18n.js';
import {
  RATING_PROMPT_ACTIONS,
  countSuccessfulSend,
  getRatingPromptReviewUrl,
  loadRatingPromptState,
  saveRatingPromptAction,
  shouldShowRatingPromptForRuntime
} from '../modules/rating-prompt.js';
import {
  SNAPSHOT_MAX_PROMPT_LINES,
  SNAPSHOT_MAX_SUBLINE_LINES,
  composeSnapshot,
  formatProviderList,
  formatSnapshotSubline,
  getSnapshotFileName,
  getSnapshotFrameChromeHeight,
  normalizePromptText,
  toLanguageTag
} from '../modules/share-snapshot.js';
import {
  TAB_CAPTURE_ERRORS,
  TAB_CAPTURE_KINDS,
  TabCaptureError,
  openTabCaptureSource
} from '../modules/tab-capture.js';
import {
  SNAPSHOT_MODES,
  SnapshotCancelledError,
  SnapshotLayoutChangedError,
  captureCurrentView,
  captureFullAnswers
} from '../modules/snapshot-capture.js';
import { SHARE_SNAPSHOT_ACTION, getExecuteActionShortcut } from '../modules/share-trigger.js';
import {
  PANEL_SUBMIT_ACTION_RESULT_TIMEOUT_MS,
  PANEL_TEXT_FILL_ACTION_RESULT_TIMEOUT_MS,
  PANEL_TEXT_SEND_ACTION_RESULT_TIMEOUT_MS,
  calculatePendingAttachmentIds,
  cleanStalePanelRetryState,
  createBroadcastGate,
  createPanelActionResultWaiter,
  determinePanelMessageType,
  getActiveTargetPanels,
  getFillTargetPanels,
  getPanelActionResultTimeoutMs,
  getPanelBroadcastActionParams,
  getSubmitTargetPanels,
  mergePanelFillOutcomes,
  normalizePanelResults,
  shouldClearFillPayload,
  summarizeFillResults,
  summarizeSubmitResults
} from '../modules/panel-action-results.js';
import {
  MAX_ATTACHMENT_COUNT,
  MAX_DOCUMENT_COUNT,
  formatFileSize,
  getAttachmentBadge,
  isDocumentAttachment,
  isImageAttachment,
  prepareAttachmentsForOpenModeHandoff,
  validateAttachmentFile
} from '../modules/attachment-utils.js';
import {
  getAllPrompts,
  searchPrompts,
  recordPromptUsage,
  getRecentlyUsedPrompts,
  getFavoritePrompts,
  savePrompt,
  updatePrompt,
  deletePrompt,
  getPrompt
} from '../modules/prompt-manager.js';
import {
  applyPanelFitScale,
  createPanelFitState,
  getPanelFitScale,
  updatePanelFitState
} from '../modules/panel-fit.js';
import {
  PANEL_PER_PAGE_STORAGE_KEY,
  formatPanelsPerPageValue,
  getRowLayoutColumns,
  panelsPerPageToSliderValue,
  sliderValueToPanelsPerPage
} from '../modules/panel-per-page.js';
import { PANEL_COLUMN_WEIGHTS_KEY, setupPanelResize } from '../modules/panel-resize.js';
import {
  MULTI_PANEL_MUTED_SLOTS_KEY,
  matchRestoredMutedPanelIds,
  reorderPanelElementWithMoveBefore,
  resolvePanelDropTargetIndex,
  serializeMutedPanelSlots,
  supportsMoveBefore
} from '../modules/panel-reorder.js';
import {
  DEFAULT_POPUP_HEIGHT,
  DEFAULT_POPUP_WIDTH,
  HANDOFF_QUERY_PARAM,
  OpenModeSwitchUnsupportedError,
  PRESERVED_STATE_KEY,
  createHandoffStorageKey,
  generateHandoffToken,
  getHandoffTokenFromUrl,
  stripHandoffTokenFromUrl,
  switchTabOpenMode
} from '../modules/open-mode-switcher.js';
import { createPointerGuard, createPointerTracker } from '../modules/pointer-guard.js';


// ===== State Management =====
let currentLayout = '1x3';
let panels = []; // Array of { id, providerId, iframe, state }
// Re-fits pages when their panel changes width (window, layout or drag).
const panelFitObserver = typeof ResizeObserver === 'function'
  ? new ResizeObserver((entries) => {
    entries.forEach(({ target }) => {
      const panel = panels.find(candidate => candidate.iframe?.parentElement === target);
      if (panel) {
        updatePanelFit(panel);
      }
    });
  })
  : null;
let uploadedAttachments = []; // Array of { id, kind, name, type, ext, size, dataUrl?, bytes?, textContent?, isPlainText?, badge?, badgeTone? }
let failedFillPanelIds = new Set();
let readyToSubmitPanelIds = new Set();
let submittedPanelIds = new Set();
let pendingSubmitCycleRatingRecorded = false;
let pendingFillAttachmentIdsByPanel = new Map();
let sendStatusClearTimerId = null;
const broadcastGate = createBroadcastGate();
let fillActionRequestCounter = 0;
let fillPayloadRevision = 0;
// Latest fill outcome per panel for the current payload revision and panel set.
let fillOutcomeState = null;
// Failed panel IDs from a plain-text partial failure so retrying the same
// draft only targets panels that have not succeeded yet.
let textRetryState = null;
let loadingPanelIds = new Set(); // Track iframes still loading, used for focus protection
let newChatFocusRestoreTimerIds = [];
let focusRestoreGeneration = 0; // Bumped on every cancel so queued refocus frames are dropped
let isRestoringFocusAfterNewChat = false;
let sendFocusRestoreTimerIds = [];
let isRestoringFocusAfterSend = false;
let activeSendFocusRequestId = null;
let sendFocusRequestCounter = 0;
let sendFocusActivePanelIds = new Set();
let sendFocusFillingPanelIds = new Set(); // Panels still running the fill that started the restore
let sendFocusBusyDetectionTimeoutIds = new Map();
let sendFocusHardTimeoutIds = new Map();
let tempChatRetryTimerIds = new Map();
let tempChatCleanupTimerId = null;
let tempChatPendingPanelIds = new Set();
let tempChatDeactivationRetryTimerIds = new Map();
let tempChatDeactivationCleanupTimerId = null;
let tempChatDeactivationPendingPanelIds = new Set();
let tempChatButtonRestoreTimerId = null;
let isTemporaryChatModeEnabled = false;
let customApiHostBridge = null;
let customSwRecoveryController = null;
let mutedPanelIds = new Set();
let maximizedPanelId = null;
let preMaximizeScrollLeft = 0;
let panelResizeController = null;
let hasUncommittedPerPagePreview = false;
let layoutModalInitialPerPage = null;
let pendingRestoredMutedSlots = null;
let activePanelDrag = null;
let activeSelectorDrag = null;
let clearPendingSelectorClickSuppression = null;
let lastWrittenSlotsSignature = '';
let lastWrittenProviderOrderSignature = '';
let hasExternalOrderChange = false;

// Inline SVG icon descriptors keep `.material-symbols-outlined` subset checks and DOM span queries clean without innerHTML.
const SVG_NS = 'http://www.w3.org/2000/svg';
const DRAG_HANDLE_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-icon-svg',
  circles: Object.freeze([
    [9, 6, 1.6], [15, 6, 1.6],
    [9, 12, 1.6], [15, 12, 1.6],
    [9, 18, 1.6], [15, 18, 1.6]
  ])
});
const MUTE_ACTIVE_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-icon-svg',
  path: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z'
});
const MUTE_MUTED_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-icon-svg',
  path: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z'
});
const MAXIMIZE_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-icon-svg',
  path: 'M14 4h6v6h-2V7.41l-4.29 4.3-1.42-1.42L16.59 6H14V4zM4 14h2v2.59l4.29-4.3 1.42 1.42L7.41 18H10v2H4v-6z'
});
const RESTORE_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-icon-svg',
  path: 'M20 5.41L15.41 10H18v2h-6V6h2v2.59L18.59 4 20 5.41zM4 18.59L8.59 14H6v-2h6v6h-2v-2.59L5.41 20 4 18.59z'
});
const CHIP_MUTED_ICON_SPEC = Object.freeze({
  kind: 'svg',
  className: 'panel-selector-mute-svg',
  path: MUTE_MUTED_ICON_SPEC.path
});

function createIconElement(iconSpec) {
  if (typeof iconSpec === 'string') {
    const parsed = new DOMParser().parseFromString(iconSpec, 'text/html');
    const el = parsed.body.firstElementChild;
    return el ? document.importNode(el, true) : document.createElement('span');
  }

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', iconSpec.className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  if (iconSpec.path) {
    const pathEl = document.createElementNS(SVG_NS, 'path');
    pathEl.setAttribute('d', iconSpec.path);
    svg.appendChild(pathEl);
  }

  if (Array.isArray(iconSpec.circles)) {
    for (const [cx, cy, r] of iconSpec.circles) {
      const circleEl = document.createElementNS(SVG_NS, 'circle');
      circleEl.setAttribute('cx', String(cx));
      circleEl.setAttribute('cy', String(cy));
      circleEl.setAttribute('r', String(r));
      svg.appendChild(circleEl);
    }
  }

  return svg;
}

function getResolvedHostTheme() {
  return isDarkThemeActive() ? 'dark' : 'light';
}

function getThemeAwareProviderIcon(provider) {
  return getProviderIcon(provider);
}

function isDarkThemeActive() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function getDropdownThemePalette() {
  if (isDarkThemeActive()) {
    return {
      menuBackground: '#272724',
      menuBorder: 'rgba(255, 255, 255, 0.16)',
      menuText: '#f3f2ee',
      itemHoverBackground: '#2c2c29',
      selectedBackground: 'rgba(110, 168, 254, 0.18)',
      selectedText: '#8db4ff'
    };
  }

  return {
    menuBackground: '#ffffff',
    menuBorder: 'rgba(26, 26, 26, 0.14)',
    menuText: '#1a1a1a',
    itemHoverBackground: '#f6f4f0',
    selectedBackground: '#ebf2fe',
    selectedText: '#174bab'
  };
}

function getLocalizedText(key, fallback, substitutions = null) {
  const message = t(key, substitutions);
  const fallbackValues = substitutions === null
    ? []
    : (Array.isArray(substitutions) ? substitutions : [substitutions]);
  const resolvedFallback = fallbackValues.reduce(
    (text, value, index) => text.replaceAll(`$${index + 1}`, value),
    fallback
  );
  return message && message !== key ? message : resolvedFallback;
}

function refreshThemeAwareProviderIcons() {
  document.querySelectorAll('img[data-provider-id]').forEach((img) => {
    if (img.dataset.faviconLoaded === 'true') return;
    const provider = getProviderById(img.dataset.providerId);
    if (!provider) return;
    img.src = getThemeAwareProviderIcon(provider);
  });
}
let currentGoogleProviderMode = DEFAULT_GOOGLE_PROVIDER_MODE;
let currentGeminiAccountIndex = DEFAULT_GEMINI_ACCOUNT_INDEX;
let pendingRestoredPanelAccounts = null;

// 提示词编辑器状态
let currentEditingPromptId = null;

// Open mode state
let isPopupWindow = false;   // Whether the current window is a popup window
let currentTabId = null;
let lastNormalWindowId = null;
let isTogglingOpenMode = false;
let tabAttachmentListenerRegistered = false;
let pendingTabAttachmentWindowId = null;

// Default panel configuration
const DEFAULT_PROVIDERS = DEFAULT_PROVIDER_IDS;
const MAX_PANELS = 12;
const PENDING_MULTI_PANEL_ACTION_KEY = 'pendingMultiPanelAction';
const SEND_FOCUS_RESTORE_DELAYS = [0, 80, 200, 400, 800, 1500, 2500, 4000, 6000, 8000, 10000, 12000];
const SEND_FOCUS_NO_BUSY_TIMEOUT_MS = 2000;
const SEND_FOCUS_HARD_TIMEOUT_MS = 90000;
const MULTI_PANEL_PROVIDER_STATUS_CONTEXT = 'multi-panel-provider-status';
const PANELIZE_PROVIDER_BUSY = 'PANELIZE_PROVIDER_BUSY';
const PANELIZE_PROVIDER_IDLE = 'PANELIZE_PROVIDER_IDLE';
const PANELIZE_PROVIDER_USER_INTERACTION = 'PANELIZE_PROVIDER_USER_INTERACTION';
const PANELIZE_TEMP_CHAT_ENABLED = 'PANELIZE_TEMP_CHAT_ENABLED';
const PANELIZE_TEMP_CHAT_DISABLED = 'PANELIZE_TEMP_CHAT_DISABLED';
const PANELIZE_PROVIDER_LOCATION = 'PANELIZE_PROVIDER_LOCATION';
const PANEL_LOCATION_QUERY_TIMEOUT_MS = 250;
const PANELIZE_PAGE_WIDTH = 'PANELIZE_PAGE_WIDTH';
const TEMP_CHAT_RETRY_DELAYS = [1200, 2500, 4000];
const CUSTOM_TEMP_CHAT_RETRY_DELAYS = [150, 800, 2000];
const TEMP_CHAT_OPERATION_TIMEOUT_MS = 5000;
let isInitialized = false;

function normalizeLayout(layout) {
  if (LAYOUT_PANEL_COUNTS[layout]) {
    return layout;
  }
  return '1x3';
}

function handleHostThemeChanged() {
  refreshThemeAwareProviderIcons();
  customApiHostBridge?.broadcastTheme(getResolvedHostTheme());
}

export function isEmbeddedInFrame(win = typeof window === 'undefined' ? undefined : window) {
  if (!win) {
    return false;
  }
  try {
    return win.top !== win;
  } catch {
    return true;
  }
}

function blockFramedWorkspace() {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement?.setAttribute('data-panelize-framed-blocked', 'true');
  const clearApp = () => {
    const app = document.getElementById('app');
    if (app) {
      app.remove();
    } else if (document.body) {
      document.body.replaceChildren();
    }
  };
  clearApp();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', clearApp, { once: true });
  }
}

// ===== Initialization =====
async function init() {
  if (isEmbeddedInFrame()) {
    blockFramedWorkspace();
    return;
  }
  document.addEventListener('panelize:themechange', handleHostThemeChanged);
  await loadCustomProviders();
  await applyTheme();
  customApiHostBridge?.dispose();
  customApiHostBridge = createCustomApiHostBridge({
    getPanels: () => panels,
    getTheme: getResolvedHostTheme
  });
  customSwRecoveryController?.dispose();
  customSwRecoveryController = createCustomSwRecoveryController({
    getPanels: () => panels,
    isCustomWebProvider,
    getProviderOrigin: (providerId) => getCustomProviderOrigin(providerId),
    syncAccess: requestOptionalProviderAccessSync,
    reloadPanel: (panel, targetUrl, options) => reloadPanelIframe(panel, targetUrl, options)
  });
  await initializeLanguage();
  translatePage();
  registerRuntimeMessageListener();
  registerStorageChangeListener();
  registerTabAttachmentListener();

  // Detect window type and load mode
  await detectWindowType();

  // Restore state if needed (after mode switch)
  await restoreStateIfNeeded();

  // Load saved settings
  await loadSettings();

  panelResizeController = await setupPanelResize({
    grid: document.getElementById('panel-grid'),
    getLayout: () => currentLayout,
    storage: chrome.storage.local,
    perPageStorage: chrome.storage.sync,
    label: t('panelResizeHandle'),
    onPerPageChange: () => {
      syncLayoutModalPerPageControl();
    }
  });

  // On Firefox, ensure Quad-Locked Session DNR rules are active for this tab
  // before any panel iframe starts navigating.
  if (isFirefoxExtension()) {
    await requestFirefoxFrameRulesSync();
  }

  // Initialize panels
  await initializePanels();

  // Setup Firefox first-use host permissions prompt if needed
  await setupFirefoxPermissionsBanner();

  // Setup event listeners
  setupEventListeners();
  setupRatingPrompt();
  setupShareSnapshot();
  updateTemporaryChatButtonState();
  focusUnifiedInput({ force: true });

  isInitialized = true;
  await handlePendingMultiPanelAction();
}

function focusUnifiedInput({ force = false } = {}) {
  if (typeof document === 'undefined') {
    return;
  }
  const inputTextarea = document.getElementById('unified-input');
  if (!inputTextarea) {
    return;
  }

  const active = document.activeElement;
  const shouldFocus = force || !active || active.tagName === 'IFRAME' || active === document.body;
  if (!shouldFocus) {
    return;
  }

  // A click into a panel can cancel the protection before this frame runs.
  const generation = focusRestoreGeneration;
  requestAnimationFrame(() => {
    if (
      typeof document === 'undefined' ||
      generation !== focusRestoreGeneration ||
      (!force && !shouldPreserveUnifiedInputFocus())
    ) {
      return;
    }
    const currentActive = document.activeElement;
    if (
      !force &&
      currentActive &&
      currentActive.tagName !== 'IFRAME' &&
      currentActive !== document.body &&
      currentActive !== document.documentElement &&
      currentActive !== inputTextarea
    ) {
      return;
    }
    // The user moved on to a dialog or dropdown menu, e.g. to edit a snapshot title or pick a provider.
    if (isFocusInOpenModal() || isFocusInOpenDropdownMenu()) {
      return;
    }
    try {
      inputTextarea.focus({ preventScroll: true });
    } catch {
      inputTextarea.focus();
    }
  });
}

function isFocusInOpenModal() {
  const modal = document.activeElement?.closest?.('.modal');
  return Boolean(modal) && modal.style.display !== 'none';
}

function isFocusInOpenDropdownMenu() {
  return Boolean(
    document.activeElement?.closest?.('.add-panel-menu, .provider-switcher-menu, [role="menu"]')
  );
}

function shouldPreserveUnifiedInputFocus() {
  return loadingPanelIds.size > 0 || isRestoringFocusAfterNewChat || isRestoringFocusAfterSend;
}

function isGoogleProvider(providerId) {
  return providerId === 'google';
}

function isGeminiProvider(providerId) {
  return providerId === 'gemini';
}

export function isSendFocusTrackedProvider(providerId) {
  return providerId === 'chatgpt' || providerId === 'aistudio';
}

function isCustomWebProvider(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  return Boolean(descriptor?.access === 'custom' && descriptor.customKind !== 'api');
}

function requiresOptionalProviderAccessSync(providerId) {
  const descriptor = getProviderDescriptor(providerId);
  return descriptor?.access === 'optional' || descriptor?.access === 'custom';
}

async function requestFirefoxFrameRulesSync() {
  if (!isFirefoxExtension() || !chrome?.runtime?.sendMessage) {
    return;
  }
  try {
    const response = await chrome.runtime.sendMessage({
      action: FIREFOX_SESSION_FRAME_RULES_SYNC_ACTION
    });
    if (response && response.success === false) {
      console.warn('[Multi-Panel] Firefox session frame rules sync failed:', response.error);
    }
  } catch (error) {
    console.warn('[Multi-Panel] Firefox session frame rules sync failed:', error);
  }
}

let firefoxPermissionsBannerDismissed = false;
let cachedFirefoxMissingOrigins = [];
let cachedFirefoxMissingProviderIds = [];

async function refreshFirefoxPermissionsBanner() {
  const banner = document.getElementById('firefox-permissions-banner');
  if (!banner) {
    return;
  }
  if (!isFirefoxExtension() || firefoxPermissionsBannerDismissed) {
    banner.hidden = true;
    return;
  }
  const activeProviderIds = [...new Set(panels.map((p) => p.providerId).filter(Boolean))];
  const { missingOrigins, missingProviderIds } = await getMissingFirefoxHostPermissions(activeProviderIds);
  cachedFirefoxMissingOrigins = missingOrigins;
  cachedFirefoxMissingProviderIds = missingProviderIds;
  banner.hidden = missingOrigins.length === 0;
}

async function setupFirefoxPermissionsBanner() {
  const banner = document.getElementById('firefox-permissions-banner');
  const grantBtn = document.getElementById('firefox-grant-permissions-btn');
  const dismissBtn = document.getElementById('firefox-dismiss-permissions-btn');
  if (!banner || !grantBtn) {
    return;
  }
  if (!isFirefoxExtension()) {
    banner.hidden = true;
    return;
  }

  await refreshFirefoxPermissionsBanner();

  if (grantBtn.dataset.firefoxPermBound !== 'true') {
    grantBtn.dataset.firefoxPermBound = 'true';
    grantBtn.addEventListener('click', () => {
      const originsToRequest = [...cachedFirefoxMissingOrigins];
      const providerIdsToReload = new Set(cachedFirefoxMissingProviderIds);
      if (originsToRequest.length === 0) {
        banner.hidden = true;
        return;
      }
      // Invoke permissions.request synchronously inside the click handler so
      // Firefox preserves user input activation.
      requestFirefoxHostPermissions(originsToRequest)
        .then(async (granted) => {
          await refreshFirefoxPermissionsBanner();
          if (granted) {
            await requestFirefoxFrameRulesSync();
            showToast(t('firefoxPermissionsGrantedMsg'));
            for (const panel of panels) {
              if (providerIdsToReload.has(panel.providerId)) {
                const iframe = document.getElementById(panel.id)?.querySelector('iframe');
                if (iframe && iframe.src) {
                  iframe.src = iframe.src;
                }
              }
            }
          }
        })
        .catch(() => {});
    });
  }

  if (dismissBtn && dismissBtn.dataset.firefoxPermBound !== 'true') {
    dismissBtn.dataset.firefoxPermBound = 'true';
    dismissBtn.addEventListener('click', () => {
      firefoxPermissionsBannerDismissed = true;
      banner.hidden = true;
    });
  }
}

async function requestOptionalProviderAccessSync() {
  if (!chrome?.runtime?.sendMessage) {
    return;
  }
  try {
    const response = await chrome.runtime.sendMessage({
      action: OPTIONAL_PROVIDER_ACCESS_SYNC_ACTION
    });
    if (response && response.success === false) {
      console.warn('[Multi-Panel] Optional provider access sync failed:', response.error);
    }
  } catch (error) {
    console.warn('[Multi-Panel] Optional provider access sync failed:', error);
  }
}

// The service worker owns the forwarding rule and serializes updates to it;
// a failed sync must not block the panel from loading.
async function requestGrokWebSocketCookieSync() {
  try {
    const response = await chrome.runtime.sendMessage({ action: GROK_WEBSOCKET_COOKIE_SYNC_ACTION });
    if (!response?.success) {
      console.warn('[Multi-Panel] Grok WebSocket cookie sync failed:', response?.error);
    }
  } catch (error) {
    console.warn('[Multi-Panel] Grok WebSocket cookie sync failed:', error);
  }
}

async function requestEmbeddedFrameCookieSync() {
  if (!chrome?.runtime?.sendMessage) {
    return null;
  }
  try {
    const response = await chrome.runtime.sendMessage({ action: EMBEDDED_FRAME_COOKIE_SYNC_ACTION });
    if (response && (response.success === false || response.ok === false)) {
      console.warn(
        '[Multi-Panel] Embedded frame cookie sync incomplete:',
        response.error || `pending cleanups: ${response.pendingCleanupCount || 0}`
      );
    }
    return response || null;
  } catch (error) {
    console.warn('[Multi-Panel] Embedded frame cookie sync failed:', error);
    return null;
  }
}

function getPanelGeminiAccountIndex(panel) {
  if (!panel || !isGeminiProvider(panel.providerId)) {
    return DEFAULT_GEMINI_ACCOUNT_INDEX;
  }
  return normalizeGeminiAccountIndex(
    panel.geminiAccountIndex !== undefined ? panel.geminiAccountIndex : currentGeminiAccountIndex
  );
}

function getTemporaryChatNormalUrl(providerId, panel = null) {
  const geminiAccountIndex = panel ? getPanelGeminiAccountIndex(panel) : currentGeminiAccountIndex;
  if (isGeminiProvider(providerId) && geminiAccountIndex !== null) {
    return getGeminiTemporaryChatNormalUrl(geminiAccountIndex);
  }

  const configuredNormalUrl = getProviderTemporaryChatNormalUrl(providerId);
  if (configuredNormalUrl !== null) {
    return configuredNormalUrl;
  }

  const provider = getProviderById(providerId);
  if (!provider) {
    return '';
  }

  return isGoogleProvider(providerId)
    ? getGoogleProviderUrl(currentGoogleProviderMode)
    : provider.url;
}

function getPanelProviderMode(panel) {
  return isGoogleProvider(panel.providerId) ? currentGoogleProviderMode : null;
}

/**
 * Posts a message to a panel's provider page on each origin it may be on,
 * never to '*': a frame that navigated elsewhere receives nothing.
 */
function postToPanelFrame(panel, message) {
  const target = panel?.iframe?.contentWindow;
  if (!target) {
    return;
  }
  const payload = getProviderDescriptor(panel.providerId)?.access === 'custom'
    ? { ...message, providerId: panel.providerId }
    : message;
  // Post to every configured origin: a cached reported URL can outlive a
  // redirect (e.g. chatgpt.com <-> chat.openai.com), and the browser drops
  // copies whose target origin does not match the frame's current origin.
  getProviderFrameOrigins(panel.providerId).forEach((origin) => {
    target.postMessage(payload, origin);
  });
}

function supportsInPageNewChat(providerId) {
  return getProviderDescriptor(providerId)?.capabilities?.inPageNewChat !== false;
}

function supportsImageUpload(providerId) {
  return getProviderDescriptor(providerId)?.capabilities?.imageUpload !== false;
}

function postNewChatToPanel(panel, { reloadUrl = null } = {}) {
  if (!panel || isPanelPendingCleanupBlocked(panel)) {
    return;
  }

  customApiHostBridge?.abortPanelStream(panel.id);

  if (!supportsInPageNewChat(panel.providerId)) {
    reloadPanelIframe(panel, reloadUrl || getProviderFrameUrl(panel.providerId, panel));
    return;
  }

  if (!panel.iframe || !panel.iframe.contentWindow) {
    return;
  }

  postToPanelFrame(panel, {
    type: 'NEW_CHAT',
    providerMode: getPanelProviderMode(panel),
    context: 'multi-panel'
  });
}

function getProviderFrameUrl(providerId, panelOrAccountIndex = undefined) {
  const provider = getProviderById(providerId);
  if (!provider) {
    return '';
  }

  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.access === 'custom' && descriptor.customKind === 'api') {
    const separator = provider.url.includes('?') ? '&' : '?';
    return `${provider.url}${separator}theme=${encodeURIComponent(getResolvedHostTheme())}`;
  }

  if (isTemporaryChatModeEnabled && isUrlDrivenTemporaryChatProvider(providerId)) {
    return getTemporaryChatUrl(providerId);
  }

  const geminiAccountIndex = panelOrAccountIndex && typeof panelOrAccountIndex === 'object'
    ? getPanelGeminiAccountIndex(panelOrAccountIndex)
    : (panelOrAccountIndex !== undefined
      ? normalizeGeminiAccountIndex(panelOrAccountIndex)
      : currentGeminiAccountIndex);
  if (isGeminiProvider(providerId) && geminiAccountIndex !== null) {
    return getGeminiProviderUrl(geminiAccountIndex);
  }

  return isGoogleProvider(providerId)
    ? getGoogleProviderUrl(currentGoogleProviderMode)
    : provider.url;
}

function createProviderIconImage(provider, className = '') {
  const img = document.createElement('img');
  img.setAttribute('src', getThemeAwareProviderIcon(provider));
  img.setAttribute('alt', provider.name);
  if (className) {
    img.className = className;
  }
  img.dataset.providerId = provider.id;
  void applyCustomProviderFavicon(img, provider, {
    getFallbackSrc: () => getThemeAwareProviderIcon(getProviderById(img.dataset.providerId) || provider)
  });
  return img;
}

function createIconButton(className, title, iconSpec) {
  const button = document.createElement('button');
  button.className = className;
  button.title = title;
  button.appendChild(createIconElement(iconSpec));
  return button;
}

function createGoogleModeSelectElement(mode = currentGoogleProviderMode) {
  const normalizedMode = normalizeGoogleProviderMode(mode);
  const select = document.createElement('select');
  select.className = 'panel-google-mode-select';
  select.title = 'Google mode';

  const aiOption = document.createElement('option');
  aiOption.value = GOOGLE_PROVIDER_MODE_AI;
  aiOption.textContent = 'AI Mode';
  if (normalizedMode === GOOGLE_PROVIDER_MODE_AI) {
    aiOption.selected = true;
  }

  const searchOption = document.createElement('option');
  searchOption.value = GOOGLE_PROVIDER_MODE_SEARCH;
  searchOption.textContent = 'Search';
  if (normalizedMode === GOOGLE_PROVIDER_MODE_SEARCH) {
    searchOption.selected = true;
  }

  select.append(aiOption, searchOption);
  select.value = normalizedMode;
  return select;
}

function fitPanelSelectWidth(select) {
  if (!(select instanceof HTMLSelectElement)) {
    return;
  }

  const selectedOption = select.options[select.selectedIndex];
  const text = selectedOption?.textContent || select.value || '';
  const sizingProbe = document.createElement('span');
  const computedStyle = window.getComputedStyle(select);

  sizingProbe.textContent = text;
  sizingProbe.style.position = 'absolute';
  sizingProbe.style.visibility = 'hidden';
  sizingProbe.style.whiteSpace = 'pre';
  sizingProbe.style.font = computedStyle.font;
  sizingProbe.style.fontSize = computedStyle.fontSize;
  sizingProbe.style.fontWeight = computedStyle.fontWeight;
  sizingProbe.style.letterSpacing = computedStyle.letterSpacing;

  document.body.appendChild(sizingProbe);
  const measuredWidth = Math.ceil(sizingProbe.getBoundingClientRect().width);
  sizingProbe.remove();

  const horizontalPadding = (parseFloat(computedStyle.paddingLeft) || 0) +
    (parseFloat(computedStyle.paddingRight) || 0);
  const horizontalBorder = (parseFloat(computedStyle.borderLeftWidth) || 0) +
    (parseFloat(computedStyle.borderRightWidth) || 0);
  const safetyAllowance = 6;

  select.style.width = `${Math.max(
    72,
    Math.ceil(measuredWidth + horizontalPadding + horizontalBorder + safetyAllowance)
  )}px`;
}

function createGeminiAccountSelectElement(accountIndex = currentGeminiAccountIndex) {
  const normalizedAccount = normalizeGeminiAccountIndex(accountIndex);
  const selectedValue = toGeminiAccountSelectValue(normalizedAccount);
  const select = document.createElement('select');
  select.className = 'panel-gemini-account-select';
  select.title = 'Google account (/u/0, /u/1, …)';

  const optionIndices = GEMINI_ACCOUNT_OPTIONS.includes(normalizedAccount)
    ? GEMINI_ACCOUNT_OPTIONS
    : [...GEMINI_ACCOUNT_OPTIONS, normalizedAccount];

  optionIndices.forEach((candidate) => {
    const option = document.createElement('option');
    const optionValue = toGeminiAccountSelectValue(candidate);
    option.value = optionValue;
    option.textContent = getGeminiAccountOptionLabel(candidate);
    if (optionValue === selectedValue) {
      option.selected = true;
    }
    select.appendChild(option);
  });

  select.value = selectedValue;
  return select;
}

function isPanelMuted(panelId) {
  return mutedPanelIds.has(panelId);
}

function getActivePanels(panelList = panels) {
  return getActiveTargetPanels(panelList, mutedPanelIds);
}

async function loadMutedSlotsFromSession() {
  if (typeof chrome?.storage?.session?.get !== 'function') {
    return [];
  }
  try {
    const result = await chrome.storage.session.get(MULTI_PANEL_MUTED_SLOTS_KEY);
    return Array.isArray(result?.[MULTI_PANEL_MUTED_SLOTS_KEY])
      ? result[MULTI_PANEL_MUTED_SLOTS_KEY]
      : [];
  } catch {
    return [];
  }
}

async function persistMutedSlotsToSession() {
  if (typeof chrome?.storage?.session?.set !== 'function') {
    return;
  }
  try {
    const serialized = serializeMutedPanelSlots(panels, mutedPanelIds, getPanelGeminiAccountIndex);
    await chrome.storage.session.set({
      [MULTI_PANEL_MUTED_SLOTS_KEY]: serialized
    });
  } catch {
    // Gracefully ignore session storage errors when mocked or unavailable.
  }
}

function syncPanelMutedVisual(panelEl, panelId) {
  if (!panelEl) {
    return;
  }
  const muted = isPanelMuted(panelId);
  panelEl.classList.toggle('is-muted', muted);
  panelEl.dataset.muted = muted ? 'true' : 'false';

  const muteBtn = panelEl.querySelector('.mute-panel-btn');
  if (muteBtn) {
    const label = muted
      ? getLocalizedText('panelUnmuteTitle', 'Unmute panel (include in Send All & Share)')
      : getLocalizedText('panelMuteTitle', 'Mute panel (exclude from Send All & Share)');
    muteBtn.title = label;
    muteBtn.setAttribute('aria-label', label);
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.classList.toggle('active', muted);
    muteBtn.replaceChildren(createIconElement(muted ? MUTE_MUTED_ICON_SPEC : MUTE_ACTIVE_ICON_SPEC));
  }

  const badgeEl = panelEl.querySelector('.panel-muted-badge');
  if (badgeEl) {
    badgeEl.hidden = !muted;
    if (muted) {
      badgeEl.textContent = getLocalizedText('panelMutedBadge', 'Muted');
    }
  }
}

function setPanelMuted(panelId, muted, { persist = true } = {}) {
  const panel = panels.find(p => p.id === panelId);
  if (!panel) {
    return;
  }

  const nextMuted = Boolean(muted);
  const changed = nextMuted ? !mutedPanelIds.has(panelId) : mutedPanelIds.has(panelId);
  if (nextMuted) {
    mutedPanelIds.add(panelId);
    clearPanelPendingSubmitState(panelId);
  } else {
    mutedPanelIds.delete(panelId);
  }

  // Keep remaining active panels' fill outcomes valid when muting/unmuting mid-cycle.
  if (fillOutcomeState && fillOutcomeState.outcomes instanceof Map) {
    const activeIds = getActivePanels(panels)
      .map(p => p.id)
      .filter(id => typeof id === 'string')
      .sort()
      .join('\u0000');
    fillOutcomeState.panelKey = activeIds;
  }

  const panelEl = document.getElementById(panelId);
  syncPanelMutedVisual(panelEl, panelId);
  updatePanelSelectors();
  updateActionButtons();

  if (persist && changed) {
    void persistMutedSlotsToSession();
  }
}

function togglePanelMuted(panelId) {
  setPanelMuted(panelId, !isPanelMuted(panelId));
}

function isAnyModalOrMenuOpen() {
  if (isCapturingSnapshot) {
    return true;
  }
  const modalIds = ['layout-modal', 'prompt-modal', 'prompt-editor-modal', 'variable-modal', 'share-modal'];
  for (const modalId of modalIds) {
    const modal = document.getElementById(modalId);
    if (modal && modal.style.display !== 'none') {
      return true;
    }
  }
  return Boolean(document.querySelector('.add-panel-menu, .provider-switcher-menu, [role="menu"]'));
}

function syncPanelMaximizeButton(panelEl, isMaximized) {
  const btn = panelEl?.querySelector('.maximize-panel-btn');
  if (!btn) {
    return;
  }
  const label = isMaximized
    ? getLocalizedText('panelRestoreTitle', 'Restore panel')
    : getLocalizedText('panelMaximizeTitle', 'Maximize panel');
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', isMaximized ? 'true' : 'false');
  btn.classList.toggle('active', isMaximized);
  btn.replaceChildren(createIconElement(isMaximized ? RESTORE_ICON_SPEC : MAXIMIZE_ICON_SPEC));
}

function canReorderPanels() {
  return supportsMoveBefore() && panels.length > 1 && !maximizedPanelId;
}

function syncDragHandlesVisibility() {
  const canDrag = canReorderPanels();
  document.querySelectorAll('#panel-grid .panel-drag-handle').forEach((handle) => {
    handle.hidden = !canDrag;
    handle.disabled = !canDrag;
  });
  const selectorsContainer = document.getElementById('panel-selectors');
  selectorsContainer?.classList.toggle('is-reorderable', canDrag);
}

function removePanelSelectorDragGhost(ghostEl = null) {
  ghostEl?.remove?.();
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.panel-selector-drag-ghost').forEach((el) => el.remove());
  }
}

function createPanelSelectorDragGhost(selectorEl, originRect) {
  removePanelSelectorDragGhost();

  const ghost = document.createElement('div');
  ghost.className = selectorEl.classList.contains('is-muted')
    ? 'panel-selector-drag-ghost is-muted'
    : 'panel-selector-drag-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.setAttribute('inert', '');
  ghost.tabIndex = -1;

  const sourceToggle = selectorEl.querySelector('.panel-selector-toggle');
  const ghostToggle = document.createElement('span');
  ghostToggle.className = 'panel-selector-drag-ghost-toggle';
  ghostToggle.setAttribute('aria-hidden', 'true');
  ghostToggle.tabIndex = -1;

  const sourceIcon = sourceToggle?.querySelector('.provider-icon');
  if (sourceIcon) {
    const icon = document.createElement('img');
    icon.className = 'provider-icon';
    icon.src = sourceIcon.getAttribute('src') || sourceIcon.src || '';
    icon.alt = '';
    icon.draggable = false;
    icon.setAttribute('draggable', 'false');
    icon.setAttribute('aria-hidden', 'true');
    icon.tabIndex = -1;
    ghostToggle.appendChild(icon);
  }

  const sourceName = sourceToggle?.querySelector('.panel-selector-name');
  if (sourceName) {
    const nameSpan = document.createElement('span');
    nameSpan.className = 'panel-selector-name';
    nameSpan.textContent = sourceName.textContent || '';
    nameSpan.setAttribute('aria-hidden', 'true');
    nameSpan.tabIndex = -1;
    ghostToggle.appendChild(nameSpan);
  }

  const sourceMuteIcon = sourceToggle?.querySelector('.panel-selector-mute-svg');
  if (sourceMuteIcon) {
    const muteIcon = sourceMuteIcon.cloneNode(true);
    muteIcon.removeAttribute?.('id');
    muteIcon.setAttribute?.('aria-hidden', 'true');
    muteIcon.setAttribute?.('focusable', 'false');
    ghostToggle.appendChild(muteIcon);
  }

  ghost.appendChild(ghostToggle);

  if (selectorEl.querySelector('.remove-panel')) {
    const removeVisual = document.createElement('span');
    removeVisual.className = 'panel-selector-drag-ghost-remove';
    removeVisual.setAttribute('aria-hidden', 'true');
    removeVisual.tabIndex = -1;
    removeVisual.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">close</span>';
    ghost.appendChild(removeVisual);
  }

  ghost.style.left = `${originRect.left}px`;
  ghost.style.top = `${originRect.top}px`;
  if (originRect.width > 0) {
    ghost.style.width = `${originRect.width}px`;
  }
  if (originRect.height > 0) {
    ghost.style.height = `${originRect.height}px`;
  }

  document.body.appendChild(ghost);
  return ghost;
}

function updatePanelSelectorDragGhostPosition(ghostEl, dx, dy) {
  if (!ghostEl) {
    return;
  }
  ghostEl.style.setProperty('--ghost-dx', `${dx}px`);
  ghostEl.style.setProperty('--ghost-dy', `${dy}px`);
}

function cancelActivePanelDrag() {
  if (activePanelDrag) {
    const { draggedEl, panelElements } = activePanelDrag;
    draggedEl?.classList.remove('is-dragging');
    panelElements?.forEach((el) => {
      el.classList.remove('is-drag-over-before', 'is-drag-over-after');
    });
    activePanelDrag = null;
  }
  if (activeSelectorDrag) {
    activeSelectorDrag.cancel();
  }
  removePanelSelectorDragGhost();
  document.body.classList.remove('panel-reordering');
}

function maximizePanel(panelId) {
  const panelGrid = document.getElementById('panel-grid');
  const panel = panels.find(p => p.id === panelId);
  const panelEl = document.getElementById(panelId);
  if (!panelGrid || !panel || !panelEl) {
    return;
  }

  cancelActivePanelDrag();

  if (!maximizedPanelId) {
    preMaximizeScrollLeft = panelGrid.scrollLeft || 0;
    panelGrid.scrollLeft = 0;
  }

  maximizedPanelId = panelId;
  panelGrid.classList.add('has-maximized-panel');

  Array.from(panelGrid.querySelectorAll(':scope > .panel-item')).forEach((el) => {
    const isTarget = el.id === panelId;
    el.classList.toggle('is-maximized', isTarget);
    el.classList.toggle('is-maximize-sibling', !isTarget);
    el.inert = !isTarget;
    syncPanelMaximizeButton(el, isTarget);
  });

  syncDragHandlesVisibility();
  updatePanelFit(panel);
}

function restoreMaximizedPanel() {
  if (!maximizedPanelId) {
    return false;
  }
  const panelGrid = document.getElementById('panel-grid');
  maximizedPanelId = null;

  if (panelGrid) {
    panelGrid.classList.remove('has-maximized-panel');
    Array.from(panelGrid.querySelectorAll(':scope > .panel-item')).forEach((el) => {
      el.classList.remove('is-maximized', 'is-maximize-sibling');
      el.inert = false;
      syncPanelMaximizeButton(el, false);
    });
    panelGrid.scrollLeft = preMaximizeScrollLeft;
  }
  preMaximizeScrollLeft = 0;
  syncDragHandlesVisibility();
  panelResizeController?.refresh?.();
  panels.forEach(updatePanelFit);
  return true;
}

function toggleMaximizePanel(panelId) {
  if (maximizedPanelId === panelId) {
    restoreMaximizedPanel();
  } else {
    maximizePanel(panelId);
  }
}

function reorderPanelByIndex(fromIndex, toIndex, { restoreFocusHandle = false } = {}) {
  if (!supportsMoveBefore() || maximizedPanelId) {
    return false;
  }
  const panelGrid = document.getElementById('panel-grid');
  if (!panelGrid) {
    return false;
  }

  const panelElements = Array.from(panelGrid.querySelectorAll(':scope > .panel-item'));
  if (!reorderPanelElementWithMoveBefore(panelGrid, panelElements, fromIndex, toIndex)) {
    return false;
  }

  const [movedPanel] = panels.splice(fromIndex, 1);
  panels.splice(toIndex, 0, movedPanel);

  updatePanelSelectors();
  panelResizeController?.refresh?.();
  void persistMutedSlotsToSession();
  void saveProviderConfiguration({ forceOrderMerge: true });

  if (restoreFocusHandle && movedPanel) {
    const nextHandle = document.getElementById(movedPanel.id)?.querySelector('.panel-drag-handle');
    nextHandle?.focus?.({ preventScroll: true });
  }
  return true;
}

function suppressNextSelectorClick(selectorEl, { pointerId = null, waitForPointerUp = false } = {}) {
  clearPendingSelectorClickSuppression?.();

  let cleared = false;
  let releaseTimerId = null;
  let maxTimerId = null;

  const removeReleaseListeners = () => {
    window.removeEventListener('pointerup', handlePointerRelease, true);
    window.removeEventListener('pointercancel', handlePointerRelease, true);
  };

  const cleanup = () => {
    if (cleared) {
      return;
    }
    cleared = true;
    window.removeEventListener('click', blockClick, true);
    window.removeEventListener('pointerdown', handleNextPointerDown, true);
    removeReleaseListeners();
    if (releaseTimerId !== null) {
      clearTimeout(releaseTimerId);
      releaseTimerId = null;
    }
    if (maxTimerId !== null) {
      clearTimeout(maxTimerId);
      maxTimerId = null;
    }
    if (clearPendingSelectorClickSuppression === cleanup) {
      clearPendingSelectorClickSuppression = null;
    }
  };

  const blockClick = (event) => {
    if (selectorEl && event.target instanceof Node && !selectorEl.contains(event.target)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    cleanup();
  };

  const handleNextPointerDown = () => {
    cleanup();
  };

  const handlePointerRelease = (event) => {
    if (typeof pointerId === 'number' && event.pointerId !== pointerId) {
      return;
    }
    removeReleaseListeners();
    if (maxTimerId !== null) {
      clearTimeout(maxTimerId);
      maxTimerId = null;
    }
    if (releaseTimerId === null) {
      releaseTimerId = setTimeout(cleanup, 0);
    }
  };

  clearPendingSelectorClickSuppression = cleanup;
  window.addEventListener('click', blockClick, true);
  window.addEventListener('pointerdown', handleNextPointerDown, true);

  if (waitForPointerUp) {
    window.addEventListener('pointerup', handlePointerRelease, true);
    window.addEventListener('pointercancel', handlePointerRelease, true);
    maxTimerId = setTimeout(cleanup, 5000);
  } else {
    releaseTimerId = setTimeout(cleanup, 0);
  }
}

function bindPanelSelectorDrag(selectorEl, panelId) {
  if (!selectorEl || selectorEl.dataset.dragBound === 'true') {
    return;
  }
  selectorEl.dataset.dragBound = 'true';

  selectorEl.addEventListener('dragstart', (event) => {
    event.preventDefault();
  });

  let dragState = null;

  const getChips = () => Array.from(document.querySelectorAll('#panel-selectors .panel-selector'));

  const handleMove = (event) => {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }
    if (typeof event.buttons === 'number' && (event.buttons & 1) === 0) {
      finishDrag(false);
      return;
    }
    if (!selectorEl.isConnected) {
      finishDrag(false);
      return;
    }
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    if (!dragState.active) {
      if (Math.hypot(dx, dy) < 6) {
        return;
      }
      dragState.active = true;
      selectorEl.classList.add('is-dragging');
      document.body.classList.add('panel-reordering');
      dragState.ghostEl = createPanelSelectorDragGhost(selectorEl, dragState.originRect);
      try {
        selectorEl.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic pointer events may not support capture.
      }
    }
    updatePanelSelectorDragGhostPosition(dragState.ghostEl, dx, dy);

    const liveChips = getChips();
    const liveFromIndex = liveChips.findIndex((el) => el === selectorEl);
    if (liveFromIndex === -1) {
      finishDrag(false);
      return;
    }
    if (
      liveChips.length !== dragState.chips.length ||
      liveChips.some((el, idx) => el !== dragState.chips[idx])
    ) {
      dragState.chips.forEach((el) => {
        el.classList.remove('is-selector-drop-before', 'is-selector-drop-after');
      });
    }
    dragState.chips = liveChips;
    dragState.fromChipIndex = liveFromIndex;
    dragState.rects = liveChips.map((el) => el.getBoundingClientRect());

    const targetChipIndex = resolvePanelDropTargetIndex(
      dragState.rects,
      dragState.fromChipIndex,
      event.clientX,
      event.clientY
    );
    dragState.targetChipIndex = targetChipIndex;
    dragState.targetPanelId = dragState.chips[targetChipIndex]?.dataset.panelId || null;
    dragState.chips.forEach((el, idx) => {
      el.classList.toggle(
        'is-selector-drop-before',
        targetChipIndex !== dragState.fromChipIndex &&
          idx === targetChipIndex &&
          targetChipIndex < dragState.fromChipIndex
      );
      el.classList.toggle(
        'is-selector-drop-after',
        targetChipIndex !== dragState.fromChipIndex &&
          idx === targetChipIndex &&
          targetChipIndex > dragState.fromChipIndex
      );
    });
  };

  const finishDrag = (commit, { awaitPointerRelease = false } = {}) => {
    if (!dragState) {
      return;
    }
    const state = dragState;
    dragState = null;
    if (activeSelectorDrag?.state === state) {
      activeSelectorDrag = null;
    }
    window.removeEventListener('pointermove', handleMove, true);
    window.removeEventListener('pointerup', handleUp, true);
    window.removeEventListener('pointercancel', handleCancel, true);
    window.removeEventListener('blur', handleBlur);
    window.removeEventListener('keydown', handleKeyDown, true);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    selectorEl.removeEventListener('lostpointercapture', handleLostPointerCapture);

    removePanelSelectorDragGhost(state.ghostEl);
    state.ghostEl = null;

    if (!state.active) {
      return;
    }

    try {
      if (selectorEl.hasPointerCapture?.(state.pointerId)) {
        selectorEl.releasePointerCapture?.(state.pointerId);
      }
    } catch {
      // Synthetic pointer events may not support capture release.
    }

    selectorEl.classList.remove('is-dragging');
    state.chips.forEach((el) => {
      el.classList.remove('is-selector-drop-before', 'is-selector-drop-after');
    });
    document.body.classList.remove('panel-reordering');

    suppressNextSelectorClick(selectorEl, {
      pointerId: state.pointerId,
      waitForPointerUp: awaitPointerRelease
    });

    if (commit && selectorEl.isConnected && state.targetPanelId && state.targetPanelId !== panelId) {
      const fromIndex = panels.findIndex((p) => p.id === panelId);
      const toIndex = panels.findIndex((p) => p.id === state.targetPanelId);
      if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) {
        reorderPanelByIndex(fromIndex, toIndex);
      }
    }
  };

  const handleUp = (event) => {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }
    finishDrag(true);
  };

  const handleCancel = (event) => {
    if (!dragState || dragState.pointerId !== event.pointerId) {
      return;
    }
    finishDrag(false);
  };

  const handleLostPointerCapture = (event) => {
    if (!dragState) {
      return;
    }
    if (typeof event?.pointerId === 'number' && event.pointerId !== dragState.pointerId) {
      return;
    }
    finishDrag(false);
  };

  const handleBlur = () => {
    finishDrag(false, { awaitPointerRelease: true });
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      finishDrag(false, { awaitPointerRelease: true });
    }
  };

  const handleKeyDown = (event) => {
    if (!dragState || !dragState.active || event.key !== 'Escape') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    finishDrag(false, { awaitPointerRelease: true });
  };

  selectorEl.addEventListener('pointerdown', (event) => {
    if (
      event.button !== 0 ||
      event.ctrlKey ||
      !canReorderPanels() ||
      activePanelDrag ||
      activeSelectorDrag ||
      event.target.closest('.remove-panel')
    ) {
      return;
    }
    const chips = getChips();
    const fromChipIndex = chips.findIndex((el) => el.dataset.panelId === panelId);
    if (fromChipIndex === -1 || !panels.some((p) => p.id === panelId)) {
      return;
    }
    dragState = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originRect: selectorEl.getBoundingClientRect(),
      fromChipIndex,
      targetChipIndex: fromChipIndex,
      targetPanelId: panelId,
      chips,
      rects: chips.map((el) => el.getBoundingClientRect()),
      ghostEl: null,
      active: false
    };
    activeSelectorDrag = {
      panelId,
      selectorEl,
      state: dragState,
      cancel: () => finishDrag(false, { awaitPointerRelease: true })
    };
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerup', handleUp, true);
    window.addEventListener('pointercancel', handleCancel, true);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    selectorEl.addEventListener('lostpointercapture', handleLostPointerCapture);
  });
}

function bindPanelDragHandle(handleEl, panelId) {
  if (!handleEl || handleEl.dataset.dragBound === 'true') {
    return;
  }
  handleEl.dataset.dragBound = 'true';

  const updateDropIndicator = (state, nextTargetIndex) => {
    state.panelElements.forEach((el, idx) => {
      el.classList.toggle(
        'is-drag-over-before',
        nextTargetIndex !== state.fromIndex && idx === nextTargetIndex && nextTargetIndex < state.fromIndex
      );
      el.classList.toggle(
        'is-drag-over-after',
        nextTargetIndex !== state.fromIndex && idx === nextTargetIndex && nextTargetIndex > state.fromIndex
      );
    });
    state.targetIndex = nextTargetIndex;
  };

  handleEl.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !canReorderPanels() || activePanelDrag || activeSelectorDrag) {
      return;
    }
    const panelGrid = document.getElementById('panel-grid');
    if (!panelGrid) {
      return;
    }
    const panelElements = Array.from(panelGrid.querySelectorAll(':scope > .panel-item'));
    const fromIndex = panelElements.findIndex((el) => el.id === panelId);
    if (fromIndex === -1) {
      return;
    }

    event.preventDefault();
    handleEl.focus?.({ preventScroll: true });
    try {
      handleEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic pointer events in unit tests may not support capture.
    }

    const draggedEl = panelElements[fromIndex];
    const panelRects = panelElements.map((el) => el.getBoundingClientRect());
    draggedEl.classList.add('is-dragging');
    document.body.classList.add('panel-reordering');

    activePanelDrag = {
      handleEl,
      pointerId: event.pointerId,
      panelId,
      draggedEl,
      panelElements,
      panelRects,
      fromIndex,
      targetIndex: fromIndex
    };
  });

  handleEl.addEventListener('pointermove', (event) => {
    if (!activePanelDrag || activePanelDrag.handleEl !== handleEl) {
      return;
    }
    const targetIndex = resolvePanelDropTargetIndex(
      activePanelDrag.panelRects,
      activePanelDrag.fromIndex,
      event.clientX,
      event.clientY
    );
    updateDropIndicator(activePanelDrag, targetIndex);
  });

  const finishDrag = (commit) => {
    if (!activePanelDrag || activePanelDrag.handleEl !== handleEl) {
      return;
    }
    const { fromIndex, targetIndex } = activePanelDrag;
    cancelActivePanelDrag();
    if (commit && targetIndex !== fromIndex) {
      reorderPanelByIndex(fromIndex, targetIndex);
    }
  };

  handleEl.addEventListener('pointerup', () => finishDrag(true));
  handleEl.addEventListener('pointercancel', () => finishDrag(false));
  handleEl.addEventListener('lostpointercapture', () => finishDrag(false));

  handleEl.addEventListener('keydown', (event) => {
    if (!supportsMoveBefore() || maximizedPanelId || panels.length <= 1) {
      return;
    }
    const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!delta) {
      return;
    }
    const currentIndex = panels.findIndex((p) => p.id === panelId);
    const nextIndex = currentIndex + delta;
    if (currentIndex === -1 || nextIndex < 0 || nextIndex >= panels.length) {
      return;
    }
    event.preventDefault();
    reorderPanelByIndex(currentIndex, nextIndex, { restoreFocusHandle: true });
  });
}

function populatePanelHeaderRight(
  headerRightEl,
  providerId,
  geminiAccountIndex = currentGeminiAccountIndex,
  panelId = null
) {
  const children = [];
  if (isGoogleProvider(providerId)) {
    children.push(createGoogleModeSelectElement());
  } else if (isGeminiProvider(providerId)) {
    children.push(createGeminiAccountSelectElement(geminiAccountIndex));
  }

  const muted = panelId ? isPanelMuted(panelId) : false;
  const muteLabel = muted
    ? getLocalizedText('panelUnmuteTitle', 'Unmute panel (include in Send All & Share)')
    : getLocalizedText('panelMuteTitle', 'Mute panel (exclude from Send All & Share)');
  const muteBtn = createIconButton(
    muted ? 'mute-panel-btn active' : 'mute-panel-btn',
    muteLabel,
    muted ? MUTE_MUTED_ICON_SPEC : MUTE_ACTIVE_ICON_SPEC
  );
  muteBtn.type = 'button';
  muteBtn.setAttribute('aria-label', muteLabel);
  muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  children.push(muteBtn);

  const maximized = Boolean(panelId && maximizedPanelId === panelId);
  const maximizeLabel = maximized
    ? getLocalizedText('panelRestoreTitle', 'Restore panel')
    : getLocalizedText('panelMaximizeTitle', 'Maximize panel');
  const maximizeBtn = createIconButton(
    maximized ? 'maximize-panel-btn active' : 'maximize-panel-btn',
    maximizeLabel,
    maximized ? RESTORE_ICON_SPEC : MAXIMIZE_ICON_SPEC
  );
  maximizeBtn.type = 'button';
  maximizeBtn.setAttribute('aria-label', maximizeLabel);
  maximizeBtn.setAttribute('aria-pressed', maximized ? 'true' : 'false');
  children.push(maximizeBtn);

  const descriptor = getProviderDescriptor(providerId);
  if (descriptor?.topLevelUrl !== null) {
    const copyLinkLabel = getLocalizedText('copyPanelLinkTitle', 'Copy chat link');
    const copyLinkBtn = createIconButton(
      'copy-panel-link-btn',
      copyLinkLabel,
      '<span class="material-symbols-outlined">content_copy</span>'
    );
    copyLinkBtn.type = 'button';
    copyLinkBtn.setAttribute('aria-label', copyLinkLabel);
    children.push(
      copyLinkBtn,
      createIconButton(
        'open-provider-top-level-btn',
        getLocalizedText('openProviderTopLevelTitle', 'Open in new tab'),
        '<span class="material-symbols-outlined">open_in_new</span>'
      )
    );
  }
  children.push(
    createIconButton(
      'refresh-panel-btn',
      'Refresh',
      '<span class="material-symbols-outlined">refresh</span>'
    ),
    createIconButton(
      'switch-provider-btn',
      'Switch Provider',
      '<span class="material-symbols-outlined">swap_horiz</span>'
    )
  );
  headerRightEl.replaceChildren(...children);
}

function syncGoogleModeControls() {
  document.querySelectorAll('.panel-google-mode-select').forEach((select) => {
    if (select.value !== currentGoogleProviderMode) {
      select.value = currentGoogleProviderMode;
    }
    fitPanelSelectWidth(select);
  });
}

function syncPanelGeminiAccountControl(panel) {
  if (!panel || !isGeminiProvider(panel.providerId)) {
    return;
  }
  const panelEl = document.getElementById(panel.id);
  const select = panelEl?.querySelector('.panel-gemini-account-select');
  if (!select) {
    return;
  }

  const accountIndex = getPanelGeminiAccountIndex(panel);
  const expectedValue = toGeminiAccountSelectValue(accountIndex);
  if (
    expectedValue !== '' &&
    !Array.from(select.options).some((opt) => opt.value === expectedValue)
  ) {
    const extraOption = document.createElement('option');
    extraOption.value = expectedValue;
    extraOption.textContent = getGeminiAccountOptionLabel(accountIndex);
    select.appendChild(extraOption);
  }
  if (select.value !== expectedValue) {
    select.value = expectedValue;
  }
  fitPanelSelectWidth(select);
}

function renderPanelLoadingContent(loadingEl, provider, messageText) {
  const icon = createProviderIconImage(provider, 'loading-icon');
  const textSpan = document.createElement('span');
  textSpan.className = 'loading-text';
  textSpan.textContent = messageText;
  loadingEl.replaceChildren(icon, textSpan);
}

function showPanelLoadingState(panelEl, provider) {
  const loadingEl = panelEl.querySelector('.panel-loading');
  if (!loadingEl || !provider) {
    return;
  }

  delete loadingEl.dataset.blockedReason;
  loadingEl.classList.remove('hidden');
  renderPanelLoadingContent(loadingEl, provider, `Loading ${provider.name}...`);
}

function showPanelPendingCleanupBlockedState(panelEl, provider) {
  const loadingEl = panelEl?.querySelector('.panel-loading');
  if (!loadingEl || !provider) {
    return;
  }

  loadingEl.classList.remove('hidden');
  loadingEl.dataset.blockedReason = 'pending-cookie-cleanup';
  renderPanelLoadingContent(
    loadingEl,
    provider,
    `Failed to clear previous ${provider.name} session cookies. Refresh panel to retry.`
  );
}

function isPanelPendingCleanupBlocked(panel) {
  return Boolean(panel && (panel.pendingCookieCleanupBlocked === true || panel.state === 'blocked'));
}

function shouldKeepPanelPendingCleanupBlocked(providerId, syncResult, { wasBlocked = false } = {}) {
  if (hasPendingEmbeddedCookieCleanupForProvider(providerId, syncResult)) {
    return true;
  }
  if (!wasBlocked) {
    return false;
  }
  return !syncResult || typeof syncResult !== 'object' || syncResult.ok !== true;
}

function setPanelPendingCleanupBlocked(panel, panelEl = document.getElementById(panel?.id)) {
  if (!panel) {
    return;
  }
  invalidatePanelLocation(panel);
  panel.pendingCookieCleanupBlocked = true;
  panel.state = 'blocked';
  loadingPanelIds.delete(panel.id);
  const provider = getProviderById(panel.providerId);
  if (panelEl && provider) {
    showPanelPendingCleanupBlockedState(panelEl, provider);
  }
}

function clearPanelPendingCleanupBlocked(panel) {
  if (!panel) {
    return;
  }
  panel.pendingCookieCleanupBlocked = false;
  if (panel.state === 'blocked') {
    panel.state = 'loading';
  }
}

function reloadPanelIframe(panel, overrideUrl = null, { isRecoveryReload = false } = {}) {
  customApiHostBridge?.abortPanelStream(panel.id);
  const panelEl = document.getElementById(panel.id);
  const provider = getProviderById(panel.providerId);
  if (!panelEl || !provider) {
    return;
  }

  if (isPanelPendingCleanupBlocked(panel)) {
    setPanelPendingCleanupBlocked(panel, panelEl);
    return;
  }

  const iframe = panelEl.querySelector('iframe');
  if (!iframe) {
    return;
  }

  clearPanelPendingSubmitState(panel.id);

  const nextUrl = overrideUrl || getProviderFrameUrl(panel.providerId, panel);
  showPanelLoadingState(panelEl, provider);
  loadingPanelIds.add(panel.id);
  panel.state = 'loading';
  invalidatePanelLocation(panel);
  panel.iframe = iframe;
  customSwRecoveryController?.notifyNavigationStart(panel, nextUrl, { isRecoveryReload });
  iframe.src = nextUrl;
}

const pendingPanelLocationQueries = new Map();
let panelLocationQueryCounter = 0;

function getCachedPanelLocation(panel) {
  return panel?.currentUrl || panel?.lastReportedAllowedUrl || null;
}

/**
 * Clears cached live URL state when a panel navigates, reloads, switches
 * provider, or is blocked/removed, and settles any in-flight location queries
 * with null so a silent navigated frame can never reuse a stale chat URL.
 */
function invalidatePanelLocation(panel) {
  if (!panel) {
    return;
  }
  panel.currentUrl = null;
  panel.lastReportedAllowedUrl = null;
  for (const [, pending] of [...pendingPanelLocationQueries.entries()]) {
    if (pending.panel === panel) {
      pending.settle();
    }
  }
}

/**
 * Asks a panel's provider page for its live URL. The page's own
 * pushState/replaceState runs in its main world, out of reach of the content
 * script's history wrappers, so the cached report can be stale. Resolves
 * with the cached URL when the frame does not answer in time, so a click
 * never waits on a frame that is loading, blocked or gone.
 * @returns {Promise<string | null>} An allowed provider URL, or null.
 */
function queryPanelLocation(panel, timeoutMs = PANEL_LOCATION_QUERY_TIMEOUT_MS) {
  if (!panel?.iframe?.contentWindow) {
    return Promise.resolve(getCachedPanelLocation(panel));
  }
  return new Promise((resolve) => {
    panelLocationQueryCounter += 1;
    const requestId = `location-${Date.now()}-${panelLocationQueryCounter}`;
    const settle = () => {
      if (!pendingPanelLocationQueries.delete(requestId)) {
        return;
      }
      clearTimeout(timerId);
      resolve(getCachedPanelLocation(panel));
    };
    const timerId = setTimeout(settle, timeoutMs);
    pendingPanelLocationQueries.set(requestId, { panel, settle });
    try {
      postToPanelFrame(panel, {
        type: 'PANELIZE_GET_LOCATION',
        requestId,
        context: 'multi-panel'
      });
    } catch {
      settle();
    }
  });
}

/**
 * The link to open or copy for a panel, and whether it is the page the
 * panel is on rather than the provider's home page.
 */
function getPanelOpenLink(panel, liveUrl) {
  const provider = getProviderById(panel?.providerId);
  if (!provider) {
    return null;
  }
  const url = getProviderOpenUrl(provider, liveUrl, getPanelProviderMode(panel), {
    geminiAccountIndex: getPanelGeminiAccountIndex(panel)
  });
  return url ? { url, isCurrent: isProviderCurrentUrl(panel.providerId, liveUrl) } : null;
}

// Copy actions wait on frames, so a slow one could finish after a newer
// one and overwrite its clipboard text. Only the latest copy writes.
let latestCopyLinkOpId = 0;

async function copyPanelLink(panel) {
  const opId = ++latestCopyLinkOpId;
  const targetProviderId = panel?.providerId;
  const liveUrl = await queryPanelLocation(panel);
  if (
    opId !== latestCopyLinkOpId ||
    !panels.includes(panel) ||
    panel.providerId !== targetProviderId
  ) {
    return;
  }
  const link = getPanelOpenLink(panel, liveUrl);
  if (!link) {
    return;
  }
  try {
    await navigator.clipboard.writeText(link.url);
  } catch (error) {
    console.warn('[Multi-Panel] Failed to copy panel link:', error);
    if (opId === latestCopyLinkOpId) {
      showToast(getLocalizedText('msgCopyLinkFailed', "Couldn't copy the link"));
    }
    return;
  }
  if (opId !== latestCopyLinkOpId) {
    return;
  }
  showToast(link.isCurrent
    ? getLocalizedText('msgPanelLinkCopied', 'Link copied')
    : getLocalizedText(
      'msgPanelHomeLinkCopied',
      'This chat has no link of its own yet (new or temporary chat). Copied the home page link instead.'
    ));
}

async function copyAllPanelLinks() {
  const opId = ++latestCopyLinkOpId;
  const activePanels = getActivePanels();
  // Custom API panels are extension pages with no web page to link to.
  const linkPanels = activePanels.filter(
    (panel) => getProviderDescriptor(panel.providerId)?.topLevelUrl !== null
  );
  if (linkPanels.length === 0) {
    showToast(getLocalizedText('msgNoPanelLinksToCopy', 'No unmuted panel has a web link to copy'));
    return;
  }

  const targetEntries = linkPanels.map((panel) => ({
    panel,
    providerId: panel.providerId
  }));
  const liveUrls = await Promise.all(
    targetEntries.map(({ panel }) => queryPanelLocation(panel))
  );
  if (opId !== latestCopyLinkOpId) {
    return;
  }
  const entries = [];
  let homeLinkCount = 0;
  targetEntries.forEach(({ panel, providerId }, index) => {
    if (!panels.includes(panel) || panel.providerId !== providerId) {
      return;
    }
    const link = getPanelOpenLink(panel, liveUrls[index]);
    if (!link) {
      return;
    }
    if (!link.isCurrent) {
      homeLinkCount += 1;
    }
    entries.push({
      name: getProviderById(panel.providerId)?.name || panel.providerId,
      accountLabel: isGeminiProvider(panel.providerId)
        ? getGeminiAccountOptionLabel(getPanelGeminiAccountIndex(panel))
        : null,
      url: link.url
    });
  });
  if (entries.length === 0) {
    showToast(getLocalizedText('msgNoPanelLinksToCopy', 'No unmuted panel has a web link to copy'));
    return;
  }

  try {
    await navigator.clipboard.writeText(formatPanelLinksText(entries));
  } catch (error) {
    console.warn('[Multi-Panel] Failed to copy panel links:', error);
    if (opId === latestCopyLinkOpId) {
      showToast(getLocalizedText('msgCopyLinkFailed', "Couldn't copy the link"));
    }
    return;
  }
  if (opId !== latestCopyLinkOpId) {
    return;
  }
  const skippedCount = activePanels.length - entries.length;
  const toastParts = [
    getLocalizedText('msgAllPanelLinksCopied', 'Panel links copied: $1', [String(entries.length)])
  ];
  if (homeLinkCount > 0) {
    toastParts.push(getLocalizedText(
      'msgPanelLinksHomeNote',
      '$1 fell back to the home page',
      [String(homeLinkCount)]
    ));
  }
  if (skippedCount > 0) {
    toastParts.push(getLocalizedText(
      'msgPanelLinksSkippedNote',
      '$1 skipped (no web link)',
      [String(skippedCount)]
    ));
  }
  showToast(toastParts.join(' · '));
}

async function openProviderTopLevel(panel) {
  const targetProviderId = panel?.providerId;
  if (!getProviderById(targetProviderId)) {
    return;
  }

  const liveUrl = await queryPanelLocation(panel);
  if (!panels.includes(panel) || panel.providerId !== targetProviderId) {
    return;
  }
  const provider = getProviderById(targetProviderId);
  if (!provider) {
    return;
  }

  const url = getProviderOpenUrl(
    provider,
    liveUrl,
    getPanelProviderMode(panel),
    {
      geminiAccountIndex: getPanelGeminiAccountIndex(panel)
    }
  );
  if (!url) {
    return;
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      await chrome.tabs.create({ url });
      return;
    }

    window.open(url, '_blank', 'noopener');
  } catch (error) {
    console.error('Failed to open provider tab:', error);
  }
}

function bindPanelHeaderActions(panelId) {
  const panel = panels.find(p => p.id === panelId);
  const panelEl = document.getElementById(panelId);
  if (!panel || !panelEl) {
    return;
  }

  const muteBtn = panelEl.querySelector('.mute-panel-btn');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      togglePanelMuted(panelId);
    });
  }

  const maximizeBtn = panelEl.querySelector('.maximize-panel-btn');
  if (maximizeBtn) {
    maximizeBtn.addEventListener('click', () => {
      toggleMaximizePanel(panelId);
    });
  }

  const copyLinkBtn = panelEl.querySelector('.copy-panel-link-btn');
  if (copyLinkBtn) {
    copyLinkBtn.addEventListener('click', () => {
      void copyPanelLink(panel);
    });
  }

  const openTopLevelBtn = panelEl.querySelector('.open-provider-top-level-btn');
  if (openTopLevelBtn) {
    openTopLevelBtn.addEventListener('click', () => {
      openProviderTopLevel(panel);
    });
  }

  const refreshBtn = panelEl.querySelector('.refresh-panel-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const targetProviderId = panel.providerId;
      if (requiresEmbeddedFrameCookieSync(targetProviderId)) {
        const cookieSyncResult = await requestEmbeddedFrameCookieSync();
        if (panel.providerId !== targetProviderId || !panels.includes(panel)) {
          return;
        }
        const wasBlocked = isPanelPendingCleanupBlocked(panel);
        if (shouldKeepPanelPendingCleanupBlocked(targetProviderId, cookieSyncResult, { wasBlocked })) {
          setPanelPendingCleanupBlocked(panel, panelEl);
          return;
        }
        clearPanelPendingCleanupBlocked(panel);
      } else if (isPanelPendingCleanupBlocked(panel)) {
        clearPanelPendingCleanupBlocked(panel);
      }
      reloadPanelIframe(panel);
    });
  }

  const switchBtn = panelEl.querySelector('.switch-provider-btn');
  if (switchBtn) {
    switchBtn.setAttribute('aria-haspopup', 'menu');
    switchBtn.setAttribute('aria-expanded', 'false');
    switchBtn.addEventListener('click', () => {
      showProviderSwitcher(panelId);
    });
    switchBtn.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' && !document.querySelector('.provider-switcher-menu')) {
        event.preventDefault();
        showProviderSwitcher(panelId);
      }
    });
  }

  const googleModeSelect = panelEl.querySelector('.panel-google-mode-select');
  if (googleModeSelect) {
    fitPanelSelectWidth(googleModeSelect);
    googleModeSelect.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    googleModeSelect.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    googleModeSelect.addEventListener('change', async (event) => {
      fitPanelSelectWidth(event.target);
      await updateGoogleProviderMode(event.target.value, { persist: true, reloadPanels: true });
    });
  }

  const geminiAccountSelect = panelEl.querySelector('.panel-gemini-account-select');
  if (geminiAccountSelect) {
    fitPanelSelectWidth(geminiAccountSelect);
    geminiAccountSelect.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    geminiAccountSelect.addEventListener('mousedown', (event) => {
      event.stopPropagation();
    });
    geminiAccountSelect.addEventListener('change', async (event) => {
      fitPanelSelectWidth(event.target);
      await updatePanelGeminiAccountIndex(panel, event.target.value, {
        persist: true,
        reloadPanel: true
      });
    });
  }
}

async function updateGoogleProviderMode(mode, { persist = false, reloadPanels = false } = {}) {
  const normalizedMode = normalizeGoogleProviderMode(mode);
  const modeChanged = currentGoogleProviderMode !== normalizedMode;
  currentGoogleProviderMode = normalizedMode;
  syncGoogleModeControls();

  if (reloadPanels && modeChanged) {
    panels
      .filter(panel => isGoogleProvider(panel.providerId))
      .forEach(panel => reloadPanelIframe(panel));
  }

  if (persist) {
    await saveSetting('googleProviderMode', normalizedMode);
  }
}

async function updatePanelGeminiAccountIndex(
  panel,
  accountIndex,
  { persist = false, reloadPanel = false } = {}
) {
  const normalizedAccount = normalizeGeminiAccountIndex(accountIndex);
  const previousPanelAccount = getPanelGeminiAccountIndex(panel);
  const panelAccountChanged = previousPanelAccount !== normalizedAccount;

  if (panel && isGeminiProvider(panel.providerId)) {
    panel.geminiAccountIndex = normalizedAccount;
    syncPanelGeminiAccountControl(panel);
    if (panelAccountChanged && isPanelMuted(panel.id)) {
      void persistMutedSlotsToSession();
    }
  }
  currentGeminiAccountIndex = normalizedAccount;

  if (reloadPanel && panelAccountChanged && panel) {
    reloadPanelIframe(panel);
  }

  if (persist) {
    await saveSetting('geminiAccountIndex', normalizedAccount);
    if (panel && panels.includes(panel)) {
      await saveProviderConfiguration();
    }
  }
}

function registerStorageChangeListener() {
  if (!chrome?.storage?.onChanged?.addListener) {
    return;
  }

  subscribeCustomProvidersChanged((result) => {
    if (!result?.ok) {
      return;
    }

    const staleCustomPanelIds = panels
      .filter((panel) => isCustomProviderId(panel.providerId) && !hasProviderDescriptor(panel.providerId))
      .map((panel) => panel.id);
    for (const stalePanelId of staleCustomPanelIds) {
      removePanel(stalePanelId, { saveConfig: false });
    }

    for (const panel of panels) {
      if (!isCustomProviderId(panel.providerId)) {
        continue;
      }
      const descriptor = getProviderDescriptor(panel.providerId);
      const provider = getProviderById(panel.providerId);
      const panelEl = document.getElementById(panel.id);
      if (!descriptor || !provider || !panelEl) {
        continue;
      }
      const headerLeft = panelEl.querySelector('.panel-header-left');
      const headerIcon = headerLeft?.querySelector('img');
      const headerName = headerLeft?.querySelector('.panel-provider-name');
      if (headerIcon) {
        headerIcon.setAttribute('alt', provider.name);
      }
      if (headerLeft && headerName) {
        headerName.textContent = provider.name;
        syncPanelCustomOriginBadge(panelEl, headerLeft, headerName, panel.providerId);
      }
      if (isPanelPendingCleanupBlocked(panel)) {
        setPanelPendingCleanupBlocked(panel, panelEl);
      } else if (descriptor.customKind !== 'api' && panel.iframe) {
        const nextFrameUrl = getProviderFrameUrl(panel.providerId);
        if (panel.iframe.getAttribute('src') !== nextFrameUrl) {
          reloadPanelIframe(panel, nextFrameUrl);
        }
      }
    }

    customApiHostBridge?.syncPanelsMetadata();
    updatePanelSelectors();
    refreshThemeAwareProviderIcons();

    if (document.querySelector('.add-panel-menu')) {
      dismissExistingDropdownMenus('.add-panel-menu');
      showAddPanelMenu().catch((error) => {
        console.error('Error refreshing add-panel menu:', error);
      });
    }
    if (document.querySelector('.provider-switcher-menu')) {
      dismissExistingDropdownMenus('.provider-switcher-menu');
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' && areaName !== 'local') {
      return;
    }

    if (changes.googleProviderMode?.newValue) {
      const nextMode = normalizeGoogleProviderMode(changes.googleProviderMode.newValue);
      if (nextMode === currentGoogleProviderMode) {
        syncGoogleModeControls();
      } else {
        updateGoogleProviderMode(nextMode, { reloadPanels: true }).catch((error) => {
          console.error('Error syncing Google provider mode:', error);
        });
      }
    }

    if ('geminiAccountIndex' in changes) {
      currentGeminiAccountIndex = normalizeGeminiAccountIndex(
        changes.geminiAccountIndex?.newValue
      );
    }

    if (areaName === 'sync') {
      if ('multiPanelSlots' in changes) {
        const nextRawSlots = changes.multiPanelSlots?.newValue;
        if (Array.isArray(nextRawSlots)) {
          applyExternalMultiPanelSlotsOrder(nextRawSlots);
        } else if (nextRawSlots === null && lastWrittenSlotsSignature !== '') {
          lastWrittenSlotsSignature = '';
          hasExternalOrderChange = true;
        }
      } else if ('providerOrder' in changes) {
        const nextOrder = changes.providerOrder?.newValue;
        const nextOrderSignature = Array.isArray(nextOrder) ? JSON.stringify(nextOrder) : '';
        if (nextOrderSignature !== lastWrittenProviderOrderSignature) {
          lastWrittenProviderOrderSignature = nextOrderSignature;
          hasExternalOrderChange = true;
        }
      }
      if (PANEL_PER_PAGE_STORAGE_KEY in changes) {
        panelResizeController?.syncPanelsPerPageMap?.(
          changes[PANEL_PER_PAGE_STORAGE_KEY]?.newValue
        );
        syncLayoutModalPerPageControl();
      }
    } else if (areaName === 'local' && PANEL_COLUMN_WEIGHTS_KEY in changes) {
      panelResizeController?.syncColumnWeightsMap?.(
        changes[PANEL_COLUMN_WEIGHTS_KEY]?.newValue
      );
      syncLayoutModalPerPageControl();
    }
  });
}

function serializeSlotsSignature(slots) {
  if (!Array.isArray(slots)) {
    return '';
  }
  return JSON.stringify(
    slots.map((slot) =>
      slot.accountIndex !== undefined
        ? `${slot.providerId}:${slot.accountIndex}`
        : slot.providerId
    )
  );
}

function getSlotMatchKey(providerId, accountIndex) {
  if (isGeminiProvider(providerId)) {
    const normalized = normalizeGeminiAccountIndex(accountIndex);
    return `${providerId}:${normalized === null ? '' : normalized}`;
  }
  return providerId;
}

function applyExternalMultiPanelSlotsOrder(rawSlots) {
  const normalizedSlots = normalizeMultiPanelSlots(rawSlots);
  if (!normalizedSlots) {
    return false;
  }

  const signature = serializeSlotsSignature(normalizedSlots);
  if (signature === lastWrittenSlotsSignature) {
    return true;
  }
  lastWrittenSlotsSignature = signature;

  if (panels.length <= 1 || !supportsMoveBefore() || maximizedPanelId || activePanelDrag || activeSelectorDrag) {
    hasExternalOrderChange = true;
    return false;
  }

  const remainingByKey = new Map();
  for (const panel of panels) {
    const key = getSlotMatchKey(panel.providerId, getPanelGeminiAccountIndex(panel));
    if (!remainingByKey.has(key)) {
      remainingByKey.set(key, []);
    }
    remainingByKey.get(key).push(panel);
  }

  const reorderedPanels = [];
  for (const slot of normalizedSlots) {
    const key = getSlotMatchKey(slot.providerId, slot.accountIndex);
    const queue = remainingByKey.get(key);
    if (queue && queue.length > 0) {
      reorderedPanels.push(queue.shift());
    }
  }

  if (reorderedPanels.length !== panels.length) {
    hasExternalOrderChange = true;
    return false;
  }

  const orderChanged = reorderedPanels.some((panel, idx) => panels[idx]?.id !== panel.id);
  if (!orderChanged) {
    hasExternalOrderChange = false;
    return true;
  }

  const panelGrid = document.getElementById('panel-grid');
  if (!panelGrid) {
    hasExternalOrderChange = true;
    return false;
  }

  for (let targetIdx = 0; targetIdx < reorderedPanels.length; targetIdx += 1) {
    const desiredPanel = reorderedPanels[targetIdx];
    const desiredEl = document.getElementById(desiredPanel.id);
    const currentElements = Array.from(panelGrid.querySelectorAll(':scope > .panel-item'));
    const currentIdx = currentElements.findIndex((el) => el.id === desiredPanel.id);
    if (!desiredEl || currentIdx === -1) {
      hasExternalOrderChange = true;
      return false;
    }
    if (currentIdx !== targetIdx) {
      panelGrid.moveBefore(desiredEl, currentElements[targetIdx] || null);
    }
  }

  panels = reorderedPanels;
  hasExternalOrderChange = false;
  updatePanelSelectors();
  panelResizeController?.refresh?.();
  void persistMutedSlotsToSession();
  return true;
}

function cancelUnifiedInputFocusRestore() {
  focusRestoreGeneration += 1;
  newChatFocusRestoreTimerIds.forEach(timerId => clearTimeout(timerId));
  newChatFocusRestoreTimerIds = [];
  isRestoringFocusAfterNewChat = false;
}

function cancelUnifiedInputFocusRestoreAfterSend() {
  focusRestoreGeneration += 1;
  sendFocusRestoreTimerIds.forEach(timerId => clearTimeout(timerId));
  sendFocusRestoreTimerIds = [];
  sendFocusBusyDetectionTimeoutIds.forEach(timerId => clearTimeout(timerId));
  sendFocusBusyDetectionTimeoutIds.clear();
  sendFocusHardTimeoutIds.forEach(timerId => clearTimeout(timerId));
  sendFocusHardTimeoutIds.clear();
  sendFocusActivePanelIds.clear();
  sendFocusFillingPanelIds.clear();
  activeSendFocusRequestId = null;
  isRestoringFocusAfterSend = false;
}

function setTemporaryChatButtonDisabled(disabled) {
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  if (temporaryChatBtn) {
    temporaryChatBtn.disabled = disabled;
  }
}

function updateTemporaryChatButtonState() {
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  if (!temporaryChatBtn) {
    return;
  }

  temporaryChatBtn.classList.toggle('active', isTemporaryChatModeEnabled);
  temporaryChatBtn.setAttribute('aria-pressed', isTemporaryChatModeEnabled ? 'true' : 'false');
}

function setTemporaryChatModeEnabled(enabled) {
  isTemporaryChatModeEnabled = Boolean(enabled);
  updateTemporaryChatButtonState();
}

function clearTemporaryChatButtonRestoreTimer() {
  if (typeof tempChatButtonRestoreTimerId === 'number') {
    clearTimeout(tempChatButtonRestoreTimerId);
  }
  tempChatButtonRestoreTimerId = null;
}

function scheduleTemporaryChatButtonRestore(delay = 1000) {
  clearTemporaryChatButtonRestoreTimer();
  tempChatButtonRestoreTimerId = setTimeout(() => {
    tempChatButtonRestoreTimerId = null;
    setTemporaryChatButtonDisabled(false);
  }, delay);
}

function clearTemporaryChatRetriesForPanel(panelId) {
  const timerIds = tempChatRetryTimerIds.get(panelId) || [];
  timerIds.forEach(timerId => clearTimeout(timerId));
  tempChatRetryTimerIds.delete(panelId);
}

function cancelTemporaryChatActivation({ restoreButton = true } = {}) {
  tempChatRetryTimerIds.forEach((timerIds) => {
    timerIds.forEach(timerId => clearTimeout(timerId));
  });
  tempChatRetryTimerIds.clear();
  tempChatPendingPanelIds.clear();
  clearTemporaryChatButtonRestoreTimer();

  if (typeof tempChatCleanupTimerId === 'number') {
    clearTimeout(tempChatCleanupTimerId);
  }
  tempChatCleanupTimerId = null;

  if (restoreButton) {
    setTemporaryChatButtonDisabled(false);
  }
}

function clearTemporaryChatDeactivationRetriesForPanel(panelId) {
  const timerIds = tempChatDeactivationRetryTimerIds.get(panelId) || [];
  timerIds.forEach(timerId => clearTimeout(timerId));
  tempChatDeactivationRetryTimerIds.delete(panelId);
}

function cancelTemporaryChatDeactivation() {
  tempChatDeactivationRetryTimerIds.forEach((timerIds) => {
    timerIds.forEach(timerId => clearTimeout(timerId));
  });
  tempChatDeactivationRetryTimerIds.clear();
  tempChatDeactivationPendingPanelIds.clear();

  if (typeof tempChatDeactivationCleanupTimerId === 'number') {
    clearTimeout(tempChatDeactivationCleanupTimerId);
  }
  tempChatDeactivationCleanupTimerId = null;
}

function startTemporaryChatDeactivationCycle() {
  cancelTemporaryChatDeactivation();
  tempChatDeactivationCleanupTimerId = setTimeout(() => {
    cancelTemporaryChatDeactivation();
  }, TEMP_CHAT_OPERATION_TIMEOUT_MS);
}

function startTemporaryChatDeactivationForPanel(panel) {
  if (
    !panel ||
    !isCustomWebProvider(panel.providerId) ||
    !tempChatDeactivationPendingPanelIds.has(panel.id) ||
    !panel.iframe ||
    !panel.iframe.contentWindow
  ) {
    return;
  }

  clearTemporaryChatDeactivationRetriesForPanel(panel.id);
  CUSTOM_TEMP_CHAT_RETRY_DELAYS.forEach(delay =>
    scheduleTemporaryChatDeactivationRetry(panel, delay)
  );
}

function startTemporaryChatActivationForPanel(panel) {
  if (!panel || !requiresTemporaryChatActivationRetry(panel.providerId) || !panel.iframe || !panel.iframe.contentWindow) {
    return;
  }

  clearTemporaryChatRetriesForPanel(panel.id);
  tempChatPendingPanelIds.add(panel.id);
  const retryDelays = isCustomWebProvider(panel.providerId)
    ? CUSTOM_TEMP_CHAT_RETRY_DELAYS
    : TEMP_CHAT_RETRY_DELAYS;
  retryDelays.forEach(delay => scheduleTemporaryChatRetry(panel, delay));
}

function startTemporaryChatActivationCycle() {
  cancelTemporaryChatActivation({ restoreButton: false });
  setTemporaryChatButtonDisabled(true);
  scheduleTemporaryChatButtonRestore();
  tempChatCleanupTimerId = setTimeout(() => {
    cancelTemporaryChatActivation();
  }, TEMP_CHAT_OPERATION_TIMEOUT_MS);
}

function startFreshChatForPanel(panel, options = {}) {
  const preferInPageNewChat = options.preferInPageNewChat === true;

  if (!panel || isPanelPendingCleanupBlocked(panel)) {
    return;
  }

  if (!supportsInPageNewChat(panel.providerId)) {
    reloadPanelIframe(panel, getProviderFrameUrl(panel.providerId, panel));
    return;
  }

  if (!isTemporaryChatModeEnabled) {
    postNewChatToPanel(panel);
    return;
  }

  if (requiresTemporaryChatActivationRetry(panel.providerId) && !isUrlDrivenTemporaryChatProvider(panel.providerId)) {
    postNewChatToPanel(panel);
    startTemporaryChatActivationForPanel(panel);
    return;
  }

  if (panel.providerId === 'grok' && preferInPageNewChat) {
    postNewChatToPanel(panel);
    startTemporaryChatActivationForPanel(panel);
    return;
  }

  if (isUrlDrivenTemporaryChatProvider(panel.providerId)) {
    reloadPanelIframe(panel, getTemporaryChatUrl(panel.providerId));
    return;
  }

  postNewChatToPanel(panel);
}

function isUnifiedInputOrNewChatControl(target) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(target.closest('#unified-input, #new-chat-btn, #temporary-chat-btn'));
}

function isUnifiedInputOrSendControl(target) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(target.closest('#unified-input, #send-all-btn'));
}

function restoreUnifiedInputFocusAfterNewChat() {
  cancelUnifiedInputFocusRestore();
  isRestoringFocusAfterNewChat = true;

  const restoreDelays = [0, 80, 200, 400, 800, 1000, 1200, 1500];
  restoreDelays.forEach((delay, index) => {
    const timerId = setTimeout(() => {
      if (!isRestoringFocusAfterNewChat) {
        return;
      }

      if (index === restoreDelays.length - 1) {
        cancelUnifiedInputFocusRestore();
      }

      focusUnifiedInput({ force: true });
    }, delay);

    newChatFocusRestoreTimerIds.push(timerId);
  });
}

function createSendFocusRequestId() {
  sendFocusRequestCounter += 1;
  return `send-focus-${Date.now()}-${sendFocusRequestCounter}`;
}

function clearSendFocusProviderTimeout(timeoutMap, panelId) {
  const timerId = timeoutMap.get(panelId);
  if (typeof timerId === 'number') {
    clearTimeout(timerId);
  }
  timeoutMap.delete(panelId);
}

function maybeStopSendFocusRestore() {
  if (sendFocusRestoreTimerIds.length > 0) {
    return;
  }

  if (sendFocusActivePanelIds.size > 0 || sendFocusFillingPanelIds.size > 0) {
    return;
  }

  cancelUnifiedInputFocusRestoreAfterSend();
}

function getSendFocusTrackedPanelsWithFrames() {
  return panels.filter(panel => (
    isSendFocusTrackedProvider(panel.providerId) &&
    panel.iframe &&
    panel.iframe.contentWindow
  ));
}

function scheduleChatgptBusyDetectionTimeout(panel, requestId) {
  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);

  const timerId = setTimeout(() => {
    if (activeSendFocusRequestId !== requestId) {
      return;
    }

    sendFocusBusyDetectionTimeoutIds.delete(panel.id);
  }, SEND_FOCUS_NO_BUSY_TIMEOUT_MS);

  sendFocusBusyDetectionTimeoutIds.set(panel.id, timerId);
}

function scheduleChatgptHardTimeout(panelId, requestId) {
  clearSendFocusProviderTimeout(sendFocusHardTimeoutIds, panelId);

  const timerId = setTimeout(() => {
    if (activeSendFocusRequestId !== requestId) {
      return;
    }

    console.warn('[Multi-Panel] Releasing send focus protection after ChatGPT hard timeout:', panelId);
    sendFocusActivePanelIds.delete(panelId);
    sendFocusHardTimeoutIds.delete(panelId);
    maybeStopSendFocusRestore();
  }, SEND_FOCUS_HARD_TIMEOUT_MS);

  sendFocusHardTimeoutIds.set(panelId, timerId);
}

function handleSendFocusProviderBusy(panel, requestId) {
  if (activeSendFocusRequestId !== requestId) {
    return;
  }

  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);
  sendFocusActivePanelIds.add(panel.id);
  isRestoringFocusAfterSend = true;
  scheduleChatgptHardTimeout(panel.id, requestId);
  focusUnifiedInput({ force: true });
}

function handleSendFocusProviderIdle(panel, requestId) {
  if (activeSendFocusRequestId !== requestId) {
    return;
  }

  clearSendFocusProviderTimeout(sendFocusBusyDetectionTimeoutIds, panel.id);
  clearSendFocusProviderTimeout(sendFocusHardTimeoutIds, panel.id);
  sendFocusActivePanelIds.delete(panel.id);
  maybeStopSendFocusRestore();
}

function restoreUnifiedInputFocusAfterSend(trackedPanels = [], requestId = createSendFocusRequestId()) {
  cancelUnifiedInputFocusRestoreAfterSend();
  isRestoringFocusAfterSend = true;
  activeSendFocusRequestId = requestId;

  trackedPanels.forEach(panel => scheduleChatgptBusyDetectionTimeout(panel, activeSendFocusRequestId));

  SEND_FOCUS_RESTORE_DELAYS.forEach((delay, index) => {
    const timerId = setTimeout(() => {
      if (!isRestoringFocusAfterSend || activeSendFocusRequestId !== requestId) {
        return;
      }

      if (index === SEND_FOCUS_RESTORE_DELAYS.length - 1) {
        sendFocusRestoreTimerIds = [];
        maybeStopSendFocusRestore();
      }

      // After the stop above, so a finished restore still gets this frame.
      focusUnifiedInput({ force: true });
    }, delay);

    sendFocusRestoreTimerIds.push(timerId);
  });

  return requestId;
}

function handleProviderStatusMessage(event) {
  const data = event?.data;
  if (!data || typeof data !== 'object') {
    return;
  }

  const isTempChatMessage =
    data.type === PANELIZE_TEMP_CHAT_ENABLED || data.type === PANELIZE_TEMP_CHAT_DISABLED;
  const isLocationMessage = data.type === PANELIZE_PROVIDER_LOCATION;
  const isPageWidthMessage = data.type === PANELIZE_PAGE_WIDTH;
  if (data.context !== MULTI_PANEL_PROVIDER_STATUS_CONTEXT
    || (!data.requestId && !isTempChatMessage && !isLocationMessage && !isPageWidthMessage)) {
    return;
  }

  const panel = findMessageSourcePanel(panels, event);
  if (!panel || data.provider !== panel.providerId) {
    return;
  }

  switch (data.type) {
    case PANELIZE_PROVIDER_LOCATION:
      if (!isProviderAllowedUrl(panel.providerId, data.url)) {
        return;
      }
      // A reply to PANELIZE_GET_LOCATION counts only while its query is
      // still waiting; a late one (after the timeout) must not overwrite a
      // newer passive report. Passive reports carry no requestId.
      if (data.requestId && pendingPanelLocationQueries.get(data.requestId)?.panel !== panel) {
        return;
      }
      panel.lastReportedAllowedUrl = data.url;
      panel.currentUrl = isProviderCurrentUrl(panel.providerId, data.url) ? data.url : null;
      if (data.requestId) {
        pendingPanelLocationQueries.get(data.requestId).settle();
      }
      if (isGeminiProvider(panel.providerId)) {
        const reportedAccountIndex = extractGoogleAccountIndexFromUrl(data.url);
        if (
          reportedAccountIndex !== null &&
          reportedAccountIndex !== getPanelGeminiAccountIndex(panel)
        ) {
          void updatePanelGeminiAccountIndex(panel, reportedAccountIndex, {
            persist: true,
            reloadPanel: false
          });
        }
      }
      break;
    case PANELIZE_PAGE_WIDTH:
      if (!Number.isFinite(data.neededWidth) || data.neededWidth < 0) {
        return;
      }
      panel.pageNeededWidth = data.neededWidth;
      updatePanelFit(panel);
      break;
    case PANELIZE_PROVIDER_BUSY:
      if (!isSendFocusTrackedProvider(panel.providerId)) {
        return;
      }
      handleSendFocusProviderBusy(panel, data.requestId);
      break;
    case PANELIZE_PROVIDER_IDLE:
      if (!isSendFocusTrackedProvider(panel.providerId)) {
        return;
      }
      handleSendFocusProviderIdle(panel, data.requestId);
      break;
    case PANELIZE_PROVIDER_USER_INTERACTION:
      if (data.requestId === activeSendFocusRequestId) {
        cancelUnifiedInputFocusRestoreAfterSend();
        // The click that moved focus into the panel also blurred the unified
        // input, and the restore pulled focus back before this message
        // arrived. Return focus to the panel the user actually chose.
        if (document.activeElement === document.getElementById('unified-input')) {
          panel.iframe.focus();
          postToPanelFrame(panel, {
            type: 'PANELIZE_RESTORE_USER_FOCUS',
            context: 'multi-panel'
          });
        }
      }
      break;
    case PANELIZE_TEMP_CHAT_ENABLED:
      if (!tempChatPendingPanelIds.has(panel.id)) {
        return;
      }
      clearTemporaryChatRetriesForPanel(panel.id);
      tempChatPendingPanelIds.delete(panel.id);
      break;
    case PANELIZE_TEMP_CHAT_DISABLED:
      if (!tempChatDeactivationPendingPanelIds.has(panel.id)) {
        return;
      }
      clearTemporaryChatDeactivationRetriesForPanel(panel.id);
      tempChatDeactivationPendingPanelIds.delete(panel.id);
      break;
    default:
      break;
  }
}

async function getPendingMultiPanelAction() {
  try {
    const result = await chrome.storage.session.get(PENDING_MULTI_PANEL_ACTION_KEY);
    if (result && result[PENDING_MULTI_PANEL_ACTION_KEY]) {
      return result[PENDING_MULTI_PANEL_ACTION_KEY];
    }
  } catch (error) {
    // Ignore session storage errors
  }

  try {
    const result = await chrome.storage.local.get(PENDING_MULTI_PANEL_ACTION_KEY);
    return result ? result[PENDING_MULTI_PANEL_ACTION_KEY] : null;
  } catch (error) {
    return null;
  }
}

async function clearPendingMultiPanelAction() {
  try {
    await chrome.storage.session.remove(PENDING_MULTI_PANEL_ACTION_KEY);
  } catch (error) {
    // Ignore session storage errors
  }

  try {
    await chrome.storage.local.remove(PENDING_MULTI_PANEL_ACTION_KEY);
  } catch (error) {
    // Ignore local storage errors
  }
}

async function handlePendingMultiPanelAction() {
  const pendingAction = await getPendingMultiPanelAction();
  if (!pendingAction || !pendingAction.action) {
    return;
  }

  const handled = await handleMultiPanelAction(pendingAction.action, pendingAction.payload || {});
  if (handled) {
    await clearPendingMultiPanelAction();
  }
}

async function handleMultiPanelAction(action, payload = {}) {
  if (action === 'openPromptLibrary') {
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    openPromptModal();
    return true;
  }

  if (action === 'sendToPanel') {
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    return true;
  }

  if (action === 'switchProvider') {
    if (payload.providerId && panels.length > 0) {
      await switchPanelProvider(panels[0].id, payload.providerId);
    }
    if (payload.selectedText) {
      applyPromptToInput(payload.selectedText);
    }
    return true;
  }

  return false;
}

function registerRuntimeMessageListener() {
  if (!chrome?.runtime?.onMessage) return;

  chrome.runtime.onMessage.addListener((message) => {
    if (!message?.action || !isInitialized) {
      return;
    }

    if (message.action === SHARE_SNAPSHOT_ACTION) {
      handleShareSnapshotRequest(message.payload || {});
      return;
    }

    handleMultiPanelAction(message.action, message.payload || {}).then((handled) => {
      if (handled) {
        clearPendingMultiPanelAction();
      }
    });
  });
}

async function loadSettings() {
  try {
    const settings = await chrome.storage.sync.get({
      multiPanelLayout: '1x3',
      googleProviderMode: DEFAULT_GOOGLE_PROVIDER_MODE,
      geminiAccountIndex: DEFAULT_GEMINI_ACCOUNT_INDEX
    });

    currentLayout = normalizeLayout(settings.multiPanelLayout);
    currentGoogleProviderMode = normalizeGoogleProviderMode(settings.googleProviderMode);
    currentGeminiAccountIndex = normalizeGeminiAccountIndex(settings.geminiAccountIndex);

    // Apply layout
    const panelGrid = document.getElementById('panel-grid');
    panelGrid.className = `layout-${currentLayout}`;
  } catch (error) {
    console.error('Error loading settings:', error);
  }
}

// ===== Open Mode Management =====
function registerTabAttachmentListener() {
  if (tabAttachmentListenerRegistered || !chrome?.tabs?.onAttached?.addListener) {
    return;
  }

  tabAttachmentListenerRegistered = true;
  chrome.tabs.onAttached.addListener((attachedTabId, attachInfo) => {
    if (currentTabId == null || attachedTabId !== currentTabId) {
      return;
    }

    if (isTogglingOpenMode) {
      pendingTabAttachmentWindowId = attachInfo?.newWindowId ?? Symbol('attached');
      return;
    }

    detectWindowType();
  });
}

async function detectWindowType() {
  try {
    const [currentWindow, currentTab] = await Promise.all([
      chrome.windows.getCurrent(),
      typeof chrome?.tabs?.getCurrent === 'function'
        ? chrome.tabs.getCurrent().catch(() => null)
        : Promise.resolve(null)
    ]);

    isPopupWindow = currentWindow?.type === 'popup';
    if (currentTab?.id != null) {
      currentTabId = currentTab.id;
    }
    if (!isPopupWindow && currentWindow?.id != null) {
      lastNormalWindowId = currentWindow.id;
    }

    updateToggleButton();
  } catch (error) {
    console.error('Error detecting window type:', error);
  }
}

function updateToggleButton() {
  const btn = document.getElementById('toggle-open-mode-btn');
  if (!btn) return;

  const icon = btn.querySelector('.material-symbols-outlined');
  const text = btn.querySelector('.btn-text');

  if (isPopupWindow) {
    icon.textContent = 'tab';
    text.textContent = t('switchToTabMode') || 'Tab Mode';
    btn.title = t('switchToTabModeTitle') || 'Switch to Tab Mode';
  } else {
    icon.textContent = 'open_in_new';
    text.textContent = t('switchToPopupMode') || 'Popup Mode';
    btn.title = t('switchToPopupModeTitle') || 'Switch to Popup Mode';
  }
}

function collectCurrentState() {
  const handoff = prepareAttachmentsForOpenModeHandoff(uploadedAttachments);
  const state = {
    inputText: document.getElementById('unified-input')?.value || '',
    uploadedImages: handoff.preservedImages,
    ...(handoff.preservedAttachments.length > 0
      ? { uploadedAttachments: handoff.preservedAttachments }
      : {}),
    ...(handoff.omittedCount > 0
      ? { omittedAttachmentsCount: handoff.omittedCount }
      : {}),
    currentLayout: currentLayout,
    panels: panels.map(p => ({
      providerId: p.providerId,
      ...(isGeminiProvider(p.providerId)
        ? { geminiAccountIndex: getPanelGeminiAccountIndex(p) }
        : {}),
      ...(isPanelMuted(p.id) ? { muted: true } : {})
    })),
    googleProviderMode: currentGoogleProviderMode,
    geminiAccountIndex: currentGeminiAccountIndex,
    timestamp: Date.now()
  };
  return state;
}

async function clearPreservedStateKey(storageKey) {
  const removals = [];
  if (typeof chrome?.storage?.session?.remove === 'function') {
    removals.push(chrome.storage.session.remove(storageKey));
  }
  if (typeof chrome?.storage?.local?.remove === 'function') {
    removals.push(chrome.storage.local.remove(storageKey));
  }
  await Promise.allSettled(removals);
}

async function fallbackRecreateForOpenMode(targetIsPopup) {
  const state = collectCurrentState();
  const handoffToken = generateHandoffToken();
  const storageKey = createHandoffStorageKey(handoffToken);

  try {
    await chrome.storage.session.set({
      [storageKey]: state
    });
  } catch (error) {
    console.error('Error saving state:', error);
    const lightweightState = {
      ...state,
      uploadedImages: [],
      uploadedAttachments: [],
      omittedAttachmentsCount: Math.max(
        state.omittedAttachmentsCount || 0,
        uploadedAttachments.length
      )
    };
    try {
      await chrome.storage.session.set({
        [storageKey]: lightweightState
      });
    } catch {
      await chrome.storage.local.set({
        [storageKey]: lightweightState
      });
    }
  }

  const targetUrl = new URL(chrome.runtime.getURL('multi-panel/multi-panel.html'));
  targetUrl.searchParams.set(HANDOFF_QUERY_PARAM, handoffToken);
  const multiPanelUrl = targetUrl.toString();
  const newMode = targetIsPopup ? 'popup' : 'tab';

  try {
    if (!targetIsPopup) {
      await chrome.tabs.create({ url: multiPanelUrl, active: true });
    } else {
      await chrome.windows.create({
        url: multiPanelUrl,
        type: 'popup',
        width: DEFAULT_POPUP_WIDTH,
        height: DEFAULT_POPUP_HEIGHT
      });
    }
  } catch (createError) {
    await clearPreservedStateKey(storageKey);
    throw createError;
  }

  try {
    await chrome.storage.sync.set({ openMode: newMode });
  } catch (storageError) {
    console.error('Error saving open mode setting:', storageError);
  }

  if (!targetIsPopup) {
    window.close();
  } else {
    const currentTab = typeof chrome?.tabs?.getCurrent === 'function'
      ? await chrome.tabs.getCurrent().catch(() => null)
      : null;
    if (currentTab?.id != null && typeof chrome?.tabs?.remove === 'function') {
      await chrome.tabs.remove(currentTab.id);
    } else {
      window.close();
    }
  }
}

export async function toggleOpenMode() {
  if (isTogglingOpenMode) {
    return;
  }

  isTogglingOpenMode = true;
  pendingTabAttachmentWindowId = null;
  let expectedWindowId = null;
  try {
    try {
      const result = await switchTabOpenMode(chrome, {
        preferredNormalWindowId: lastNormalWindowId
      });

      expectedWindowId = result.windowId;
      isPopupWindow = result.isPopupWindow;
      currentTabId = result.tabId;
      if (result.previousNormalWindowId != null) {
        lastNormalWindowId = result.previousNormalWindowId;
      }

      updateToggleButton();

      try {
        await chrome.storage.sync.set({ openMode: result.mode });
      } catch (storageError) {
        console.error('Error saving open mode setting:', storageError);
      }

      return;
    } catch (reparentError) {
      if (reparentError instanceof OpenModeSwitchUnsupportedError) {
        console.warn('In-place mode switch unsupported, falling back to recreate:', reparentError);
        try {
          await fallbackRecreateForOpenMode(!isPopupWindow);
        } catch (fallbackError) {
          console.error('Fallback mode switch failed:', fallbackError);
          showToast(t('msgOpenModeSwitchFailed') || 'Unable to switch window mode right now. Please try again.');
        }
        return;
      }

      // Keep the live page and active chats intact when Chrome rejects a tab
      // or window edit transiently (for example while the user drags a tab).
      console.warn('In-place mode switch failed; preserving current session:', reparentError);
      showToast(t('msgOpenModeSwitchFailed') || 'Unable to switch window mode right now. Please try again.');
    }
  } finally {
    const observedWindowId = pendingTabAttachmentWindowId;
    pendingTabAttachmentWindowId = null;
    isTogglingOpenMode = false;

    if (
      observedWindowId != null &&
      (expectedWindowId == null || observedWindowId !== expectedWindowId)
    ) {
      await detectWindowType();
    }
  }
}

async function restoreStateIfNeeded() {
  try {
    const currentHref = typeof window !== 'undefined' ? window.location?.href : null;
    const handoffToken = getHandoffTokenFromUrl(currentHref);
    const storageKey = handoffToken
      ? createHandoffStorageKey(handoffToken)
      : PRESERVED_STATE_KEY;

    // Try session storage first, then local storage
    let result = typeof chrome?.storage?.session?.get === 'function'
      ? await chrome.storage.session.get(storageKey).catch(() => ({}))
      : {};
    if (!result?.[storageKey] && typeof chrome?.storage?.local?.get === 'function') {
      result = await chrome.storage.local.get(storageKey);
    }

    if (handoffToken) {
      const cleanedUrl = stripHandoffTokenFromUrl(currentHref);
      if (cleanedUrl && typeof window?.history?.replaceState === 'function') {
        try {
          window.history.replaceState(null, '', cleanedUrl);
        } catch {
          // Ignore History API restrictions in synthetic test environments.
        }
      }
    }

    const state = result?.[storageKey];
    if (state) {
      // Restore unified input text
      const input = document.getElementById('unified-input');
      if (input && state.inputText) {
        input.value = state.inputText;
        // Trigger resize to adjust textarea height
        resizeTextarea();
      }

      // Restore uploaded attachments (with legacy uploadedImages fallback)
      const restoredItems = Array.isArray(state.uploadedAttachments) && state.uploadedAttachments.length > 0
        ? state.uploadedAttachments
        : (Array.isArray(state.uploadedImages) ? state.uploadedImages : []);
      if (restoredItems.length > 0) {
        const encoder = new TextEncoder();
        uploadedAttachments = restoredItems.map(item => {
          if (item.kind === 'document' && typeof item.textContent === 'string' && !item.bytes) {
            const encoded = encoder.encode(item.textContent);
            return {
              ...item,
              bytes: encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength),
              size: item.size ?? encoded.byteLength
            };
          }
          return {
            kind: item.kind || 'image',
            ...item
          };
        });
        renderAttachmentPreviews();
      }
      if (state.omittedAttachmentsCount > 0) {
        showToast(
          getLocalizedText(
            'msgAttachmentsOmittedOnModeSwitch',
            'Large or binary documents were not preserved when switching view mode.'
          )
        );
      }

      // Restore layout
      if (state.currentLayout) {
        currentLayout = normalizeLayout(state.currentLayout);
        const panelGrid = document.getElementById('panel-grid');
        if (panelGrid) {
          panelGrid.className = `layout-${currentLayout}`;
        }
      }

      // Restore panel configuration (save to multiPanelSlots SSOT)
      if (state.panels && state.panels.length > 0) {
        pendingRestoredPanelAccounts = state.panels.map((p) => ({
          providerId: p.providerId,
          geminiAccountIndex: normalizeGeminiAccountIndex(p.geminiAccountIndex)
        }));
        pendingRestoredMutedSlots = state.panels
          .map((p, index) => (p?.muted === true
            ? {
              index,
              providerId: p.providerId,
              ...(isGeminiProvider(p.providerId) && normalizeGeminiAccountIndex(p.geminiAccountIndex) !== null
                ? { accountIndex: normalizeGeminiAccountIndex(p.geminiAccountIndex) }
                : {})
            }
            : null))
          .filter(Boolean);
        const restoredSlots = state.panels.map((p) =>
          createPanelSlot(p.providerId, p.geminiAccountIndex)
        );
        const availableProviderIds = new Set(
          (await getEnabledProviders()).map(({ id }) => id)
        );
        const existing = await chrome.storage.sync.get({
          multiPanelSlots: null,
          enabledProviders: null,
          multiPanelProviders: null
        });
        let previousSlots = null;
        if (Array.isArray(existing?.multiPanelSlots)) {
          previousSlots = existing.multiPanelSlots;
        } else if (Array.isArray(existing?.multiPanelProviders)) {
          const enabledSet = Array.isArray(existing?.enabledProviders)
            ? new Set(existing.enabledProviders)
            : null;
          previousSlots = existing.multiPanelProviders
            .filter((id) => !enabledSet || enabledSet.has(id) || !hasProviderDescriptor(id))
            .map((id) => createPanelSlot(id));
        }
        const nextMultiPanelSlots = preserveForeignCustomSlots(
          restoredSlots,
          previousSlots,
          (id) => availableProviderIds.has(id)
        );
        lastWrittenSlotsSignature = serializeSlotsSignature(nextMultiPanelSlots);
        await chrome.storage.sync.set({ multiPanelSlots: nextMultiPanelSlots });
      }

      if (state.googleProviderMode) {
        await chrome.storage.sync.set({
          googleProviderMode: normalizeGoogleProviderMode(state.googleProviderMode)
        });
      }

      if (state.geminiAccountIndex !== undefined) {
        await chrome.storage.sync.set({
          geminiAccountIndex: normalizeGeminiAccountIndex(state.geminiAccountIndex)
        });
      }

      await clearPreservedStateKey(storageKey);
    }
  } catch (error) {
    console.error('Error restoring state:', error);
  }
}

async function initializePanels() {
  try {
    const settings = await chrome.storage.sync.get({
      multiPanelSlots: null,
      providerOrder: null,
      enabledProviders: DEFAULT_PROVIDERS,
      multiPanelProviders: null
    });
    const availableProviderIds = new Set(
      (await getEnabledProviders()).map(({ id }) => id)
    );

    const panelCount = LAYOUT_PANEL_COUNTS[currentLayout] || 4;
    const {
      slots: initialSlots,
      source: initialSlotsSource
    } = resolveInitialPanelSlotsWithSource({
      multiPanelSlots: settings.multiPanelSlots,
      providerOrder: settings.providerOrder,
      enabledProviders: settings.enabledProviders,
      legacyMultiPanelProviders: settings.multiPanelProviders,
      availableProviderIds,
      defaultProviderIds: DEFAULT_PROVIDERS,
      maxCount: panelCount
    });
    const count = initialSlots.length;

    if (initialSlots.some(slot => requiresOptionalProviderAccessSync(slot.providerId))) {
      await requestOptionalProviderAccessSync();
    }

    const restoredQueue = Array.isArray(pendingRestoredPanelAccounts)
      ? [...pendingRestoredPanelAccounts]
      : null;
    pendingRestoredPanelAccounts = null;

    // Create all panels and load in parallel for fastest total time
    for (let i = 0; i < count; i++) {
      const slot = initialSlots[i];
      let resolvedGeminiAccountIndex;
      if (isGeminiProvider(slot.providerId)) {
        if (slot.accountIndex !== undefined) {
          resolvedGeminiAccountIndex = slot.accountIndex;
        } else if (initialSlotsSource === 'slots') {
          // Explicit Default (`null`) Gemini slots in multiPanelSlots must stay
          // Default on reopen instead of inheriting global currentGeminiAccountIndex.
          resolvedGeminiAccountIndex = null;
        }
      }
      if (restoredQueue && isGeminiProvider(slot.providerId)) {
        const matchIdx = restoredQueue.findIndex(entry => entry.providerId === slot.providerId);
        if (matchIdx !== -1) {
          resolvedGeminiAccountIndex = restoredQueue.splice(matchIdx, 1)[0].geminiAccountIndex;
        }
      }
      await addPanel(slot.providerId, {
        saveConfig: false,
        geminiAccountIndex: resolvedGeminiAccountIndex
      });
    }

    const restoredMutedSource = Array.isArray(pendingRestoredMutedSlots)
      ? pendingRestoredMutedSlots
      : await loadMutedSlotsFromSession();
    pendingRestoredMutedSlots = null;
    mutedPanelIds = matchRestoredMutedPanelIds(
      panels,
      restoredMutedSource,
      getPanelGeminiAccountIndex
    );
    panels.forEach((panel) => {
      if (mutedPanelIds.has(panel.id)) {
        syncPanelMutedVisual(document.getElementById(panel.id), panel.id);
      }
    });
    if (mutedPanelIds.size > 0) {
      await persistMutedSlotsToSession();
    }

    if (count > 0) {
      await saveProviderConfiguration();
    }

    // Update panel selectors in toolbar
    updatePanelSelectors();
    updateActionButtons();
    syncDragHandlesVisibility();
  } catch (error) {
    console.error('Error initializing panels:', error);
  }
}

// ===== Panel Management =====

function setOriginBadgeText(badgeEl, origin) {
  if (!badgeEl.shadowRoot) {
    const shadow = badgeEl.attachShadow({ mode: 'open' });
    const bdiEl = document.createElement('bdi');
    bdiEl.dir = 'ltr';
    bdiEl.style.direction = 'ltr';
    bdiEl.style.unicodeBidi = 'isolate';
    bdiEl.appendChild(document.createElement('slot'));
    shadow.appendChild(bdiEl);
  }
  badgeEl.textContent = origin;
  badgeEl.title = origin;
}

function syncPanelCustomOriginBadge(panelEl, headerLeftEl, headerNameEl, providerId) {
  const customOrigin = getCustomProviderOrigin(providerId);
  const existingBadge = headerLeftEl.querySelector('.panel-origin-badge');

  headerNameEl.className = 'panel-provider-name';

  if (!customOrigin) {
    delete panelEl.dataset.customProvider;
    existingBadge?.remove();
    return;
  }

  panelEl.dataset.customProvider = 'true';

  const badgeEl = existingBadge || document.createElement('span');
  badgeEl.className = 'panel-origin-badge';
  setOriginBadgeText(badgeEl, customOrigin);
  if (!existingBadge) {
    headerLeftEl.appendChild(badgeEl);
  }
}

function appendMenuOriginBadgeIfCustom(itemEl, nameSpan, providerId) {
  const customOrigin = getCustomProviderOrigin(providerId);
  if (!customOrigin) {
    return;
  }

  itemEl.dataset.customProvider = 'true';
  nameSpan.className = 'menu-provider-name';
  const originBadgeEl = document.createElement('span');
  originBadgeEl.className = 'menu-origin-badge';
  setOriginBadgeText(originBadgeEl, customOrigin);
  itemEl.appendChild(originBadgeEl);
}

async function addPanel(providerId, { saveConfig = true, geminiAccountIndex } = {}) {
  // Sync before the capacity check so no await separates the check from the
  // panel being added.
  if (saveConfig && requiresOptionalProviderAccessSync(providerId)) {
    await requestOptionalProviderAccessSync();
  }
  if (saveConfig && isFirefoxExtension()) {
    await requestFirefoxFrameRulesSync();
  }
  if (providerId === 'grok') {
    await requestGrokWebSocketCookieSync();
  }
  let cookieSyncBlocked = false;
  if (requiresEmbeddedFrameCookieSync(providerId)) {
    const cookieSyncResult = await requestEmbeddedFrameCookieSync();
    cookieSyncBlocked = hasPendingEmbeddedCookieCleanupForProvider(providerId, cookieSyncResult);
  }

  if (panels.length >= MAX_PANELS) {
    showToast(`Maximum number of panels reached (${MAX_PANELS})`);
    return;
  }

  const provider = getProviderById(providerId);
  if (!provider) {
    console.error('Provider not found:', providerId);
    return;
  }

  // Everything from the capacity check to panels.push() below runs without
  // awaiting, so concurrent calls cannot both pass the check.
  // Auto layout adjustment: upgrade from 1xN to 1x(N+1) when adding panel exceeds capacity
  const newPanelCount = panels.length + 1;
  const adjustedLayout = getAutoAdjustedLayout(currentLayout, newPanelCount);

  if (adjustedLayout) {
    // Apply layout directly without calling setLayout (to avoid recursion from adjustPanelCount)
    currentLayout = adjustedLayout;
    const panelGrid = document.getElementById('panel-grid');
    panelGrid.className = `layout-${adjustedLayout}`;

    // Update layout button states (if layout modal is open)
    document.querySelectorAll('.layout-option').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.layout === adjustedLayout);
    });
    syncLayoutModalPerPageControl();
    // The adjusted layout is saved together with the new panel below.
  }

  const panelId = `panel-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const resolvedGeminiAccountIndex = isGeminiProvider(providerId)
    ? normalizeGeminiAccountIndex(
      geminiAccountIndex !== undefined ? geminiAccountIndex : currentGeminiAccountIndex
    )
    : DEFAULT_GEMINI_ACCOUNT_INDEX;

  const panelGrid = document.getElementById('panel-grid');

  // Restore maximized overlay when adding a panel interactively so the new panel is visible
  if (saveConfig && maximizedPanelId) {
    restoreMaximizedPanel();
  }

  // Create panel element
  const panelEl = document.createElement('div');
  panelEl.className = 'panel-item';
  panelEl.id = panelId;
  panelEl.dataset.muted = 'false';

  const headerEl = document.createElement('div');
  headerEl.className = 'panel-header';

  const headerLeftEl = document.createElement('div');
  headerLeftEl.className = 'panel-header-left';
  const dragHandleLabel = getLocalizedText('panelDragHandleTitle', 'Drag to reorder panel');
  const dragHandleBtn = createIconButton(
    'panel-drag-handle',
    dragHandleLabel,
    DRAG_HANDLE_ICON_SPEC
  );
  dragHandleBtn.type = 'button';
  dragHandleBtn.setAttribute('aria-label', dragHandleLabel);
  dragHandleBtn.hidden = !supportsMoveBefore();
  const headerIconEl = createProviderIconImage(provider, 'provider-icon');
  const headerNameEl = document.createElement('span');
  headerNameEl.className = 'panel-provider-name';
  headerNameEl.textContent = provider.name;
  const mutedBadgeEl = document.createElement('span');
  mutedBadgeEl.className = 'panel-muted-badge';
  mutedBadgeEl.hidden = true;
  mutedBadgeEl.textContent = getLocalizedText('panelMutedBadge', 'Muted');
  headerLeftEl.append(dragHandleBtn, headerIconEl, headerNameEl, mutedBadgeEl);
  syncPanelCustomOriginBadge(panelEl, headerLeftEl, headerNameEl, providerId);

  const headerRightEl = document.createElement('div');
  headerRightEl.className = 'panel-header-right';
  populatePanelHeaderRight(headerRightEl, providerId, resolvedGeminiAccountIndex, panelId);

  headerEl.append(headerLeftEl, headerRightEl);

  const iframeContainerEl = document.createElement('div');
  iframeContainerEl.className = 'panel-iframe-container';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'panel-loading';
  renderPanelLoadingContent(loadingEl, provider, `Loading ${provider.name}...`);

  const iframe = document.createElement('iframe');
  const initialFrameUrl = getProviderFrameUrl(providerId, resolvedGeminiAccountIndex);
  iframe.setAttribute(
    'sandbox',
    'allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox'
  );
  iframe.setAttribute('allow', 'clipboard-read; clipboard-write');

  // Add to panels array before setting src / mounting so load handlers always see panel state
  const panel = {
    id: panelId,
    providerId,
    geminiAccountIndex: resolvedGeminiAccountIndex,
    iframe,
    currentUrl: null,
    lastReportedAllowedUrl: null,
    state: cookieSyncBlocked ? 'blocked' : 'loading',
    pendingCookieCleanupBlocked: cookieSyncBlocked,
    pageNeededWidth: 0,
    fit: createPanelFitState()
  };
  panels.push(panel);

  // Handle iframe load
  // Grace period after load to catch AI pages that auto-focus after JS init
  const LOAD_GRACE_PERIOD = 3000;
  iframe.addEventListener('load', () => {
    const currentPanel = panels.find(p => p.id === panelId);
    invalidatePanelLocation(currentPanel);
    if (isPanelPendingCleanupBlocked(currentPanel)) {
      return;
    }
    const finishLoad = () => {
      delete loadingEl.dataset.blockedReason;
      loadingEl.classList.add('hidden');
      const livePanel = panels.find(p => p.id === panelId);
      if (isTemporaryChatModeEnabled && livePanel && requiresTemporaryChatActivationRetry(livePanel.providerId)) {
        startTemporaryChatActivationForPanel(livePanel);
      } else if (
        !isTemporaryChatModeEnabled &&
        livePanel &&
        tempChatDeactivationPendingPanelIds.has(livePanel.id)
      ) {
        startTemporaryChatDeactivationForPanel(livePanel);
      }
      setTimeout(() => {
        loadingPanelIds.delete(panelId);
      }, LOAD_GRACE_PERIOD);
    };
    if (currentPanel && customSwRecoveryController && isCustomWebProvider(currentPanel.providerId)) {
      void customSwRecoveryController.handleFrameLoad(currentPanel, { onSettled: finishLoad });
      return;
    }
    finishLoad();
  });

  iframe.addEventListener('error', () => {
    const currentPanel = panels.find(p => p.id === panelId);
    invalidatePanelLocation(currentPanel);
    if (isPanelPendingCleanupBlocked(currentPanel)) {
      return;
    }
    const currentProvider = (currentPanel && getProviderById(currentPanel.providerId)) || provider;
    renderPanelLoadingContent(loadingEl, currentProvider, `Failed to load ${currentProvider.name}`);
    loadingPanelIds.delete(panelId);
  });

  if (cookieSyncBlocked) {
    iframeContainerEl.append(loadingEl, iframe);
    panelEl.append(headerEl, iframeContainerEl);
    setPanelPendingCleanupBlocked(panel, panelEl);
  } else {
    customSwRecoveryController?.notifyNavigationStart(panel, initialFrameUrl);
    loadingPanelIds.add(panelId);
    iframe.setAttribute('src', initialFrameUrl);
    iframeContainerEl.append(loadingEl, iframe);
    panelEl.append(headerEl, iframeContainerEl);
  }

  panelGrid.appendChild(panelEl);
  panelFitObserver?.observe(iframe.parentElement);
  resetFillRetryState();

  bindPanelDragHandle(dragHandleBtn, panelId);
  bindPanelHeaderActions(panelId);

  // Save provider configuration
  if (saveConfig) {
    await saveProviderConfiguration();
  }

  // Update panel selectors to show logo and name
  updatePanelSelectors();
  syncDragHandlesVisibility();
}

function removePanel(panelId, { saveConfig = true } = {}) {
  const panelIndex = panels.findIndex(p => p.id === panelId);
  if (panelIndex === -1) return;
  invalidatePanelLocation(panels[panelIndex]);

  if (maximizedPanelId === panelId) {
    restoreMaximizedPanel();
  }
  cancelActivePanelDrag();

  customApiHostBridge?.abortPanelStream(panelId);
  customSwRecoveryController?.notifyPanelRemoved(panelId);
  clearTemporaryChatRetriesForPanel(panelId);

  const fitContainer = panels[panelIndex].iframe?.parentElement;
  if (fitContainer) {
    panelFitObserver?.unobserve(fitContainer);
  }

  // Remove from DOM
  const panelEl = document.getElementById(panelId);
  if (panelEl) {
    panelEl.remove();
  }

  // Remove from arrays and sets
  panels.splice(panelIndex, 1);
  loadingPanelIds.delete(panelId);
  const wasMuted = mutedPanelIds.delete(panelId);
  if (wasMuted || mutedPanelIds.size > 0) {
    void persistMutedSlotsToSession();
  }
  resetFillRetryState();

  // Auto-shrink layout if applicable
  const shrunkLayout = getAutoShrunkLayout(currentLayout, panels.length);
  if (shrunkLayout) {
    currentLayout = shrunkLayout;
    const panelGrid = document.getElementById('panel-grid');
    panelGrid.className = `layout-${shrunkLayout}`;
    if (maximizedPanelId) {
      panelGrid.classList.add('has-maximized-panel');
    }

    // Update layout button states
    document.querySelectorAll('.layout-option').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.layout === shrunkLayout);
    });
    syncLayoutModalPerPageControl();
  }

  // Update selectors
  updatePanelSelectors();
  syncDragHandlesVisibility();

  // Save configuration
  if (saveConfig) {
    saveProviderConfiguration();
  }
}

async function switchPanelProvider(panelId, newProviderId) {
  const panel = panels.find(p => p.id === panelId);
  if (!panel) return;

  const provider = getProviderById(newProviderId);
  if (!provider) return;

  const panelEl = document.getElementById(panelId);
  if (!panelEl) return;

  resetFillRetryState();
  customApiHostBridge?.abortPanelStream(panelId);

  if (isGoogleProvider(newProviderId)) {
    syncGoogleModeControls();
  }

  if (requiresOptionalProviderAccessSync(newProviderId)) {
    await requestOptionalProviderAccessSync();
  }
  if (isFirefoxExtension()) {
    await requestFirefoxFrameRulesSync();
  }

  if (newProviderId === 'grok') {
    await requestGrokWebSocketCookieSync();
  }
  const previousProviderId = panel.providerId;
  const wasBlockedForSameProvider =
    isPanelPendingCleanupBlocked(panel) && previousProviderId === newProviderId;
  let cookieSyncBlocked = false;
  if (requiresEmbeddedFrameCookieSync(newProviderId)) {
    const cookieSyncResult = await requestEmbeddedFrameCookieSync();
    cookieSyncBlocked = shouldKeepPanelPendingCleanupBlocked(newProviderId, cookieSyncResult, {
      wasBlocked: wasBlockedForSameProvider
    });
  }

  const nextGeminiAccountIndex = isGeminiProvider(newProviderId)
    ? currentGeminiAccountIndex
    : DEFAULT_GEMINI_ACCOUNT_INDEX;

  // Update panel header
  const headerLeft = panelEl.querySelector('.panel-header-left');
  const headerIcon = headerLeft.querySelector('img');
  const headerName = headerLeft.querySelector('.panel-provider-name');
  const headerRight = panelEl.querySelector('.panel-header-right');
  delete headerIcon.dataset.faviconLoaded;
  delete headerIcon.dataset.faviconSourceUrl;
  headerIcon.setAttribute('src', getThemeAwareProviderIcon(provider));
  headerIcon.dataset.providerId = provider.id;
  headerIcon.setAttribute('alt', provider.name);
  void applyCustomProviderFavicon(headerIcon, provider, {
    getFallbackSrc: () => getThemeAwareProviderIcon(getProviderById(headerIcon.dataset.providerId) || provider)
  });
  headerName.textContent = provider.name;
  syncPanelCustomOriginBadge(panelEl, headerLeft, headerName, newProviderId);

  // Replacing a panel's provider clears any temporary mute on that slot
  if (mutedPanelIds.delete(panelId)) {
    void persistMutedSlotsToSession();
  }
  populatePanelHeaderRight(headerRight, newProviderId, nextGeminiAccountIndex, panelId);
  syncPanelMutedVisual(panelEl, panelId);

  // Update iframe
  const iframe = panelEl.querySelector('iframe');

  // Update panel data
  panel.providerId = newProviderId;
  panel.geminiAccountIndex = nextGeminiAccountIndex;
  panel.iframe = iframe;
  invalidatePanelLocation(panel);
  panel.pageNeededWidth = 0;
  updatePanelFit(panel);
  bindPanelHeaderActions(panelId);
  if (cookieSyncBlocked) {
    if (iframe) {
      iframe.src = 'about:blank';
    }
    setPanelPendingCleanupBlocked(panel, panelEl);
  } else {
    clearPanelPendingCleanupBlocked(panel);
    reloadPanelIframe(panel);
  }

  // Update selectors and save
  updatePanelSelectors();
  await saveProviderConfiguration();
}

function updatePanelSelectors() {
  const selectorsContainer = document.getElementById('panel-selectors');
  if (activeSelectorDrag) {
    activeSelectorDrag.cancel();
  }
  selectorsContainer.replaceChildren();
  selectorsContainer.classList.toggle('is-reorderable', canReorderPanels());

  panels.forEach(panel => {
    const provider = getProviderById(panel.providerId);
    if (!provider) return;

    const muted = isPanelMuted(panel.id);
    const selector = document.createElement('div');
    selector.className = muted ? 'panel-selector is-muted' : 'panel-selector';
    selector.dataset.panelId = panel.id;
    selector.dataset.muted = muted ? 'true' : 'false';

    const toggleLabel = muted
      ? getLocalizedText('panelUnmuteChipTitle', 'Unmute $1 (click to include in Send All & Share)', [provider.name])
      : getLocalizedText('panelMuteChipTitle', 'Mute $1 (click to exclude from Send All & Share)', [provider.name]);
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'panel-selector-toggle';
    toggleBtn.title = toggleLabel;
    toggleBtn.setAttribute('aria-label', toggleLabel);
    toggleBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');

    const icon = createProviderIconImage(provider, 'provider-icon');
    icon.draggable = false;
    icon.setAttribute('draggable', 'false');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'panel-selector-name';
    nameSpan.textContent = provider.name;

    toggleBtn.append(icon, nameSpan);
    if (muted) {
      toggleBtn.appendChild(createIconElement(CHIP_MUTED_ICON_SPEC));
    }

    toggleBtn.addEventListener('click', () => {
      togglePanelMuted(panel.id);
    });

    const removeBtn = createIconButton(
      'remove-panel',
      'Remove panel',
      '<span class="material-symbols-outlined">close</span>'
    );
    removeBtn.type = 'button';

    selector.append(toggleBtn, removeBtn);
    bindPanelSelectorDrag(selector, panel.id);

    // Remove button handler
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (panels.length > 1) {
        removePanel(panel.id);
      } else {
        showToast('At least one panel is required');
      }
    });

    selectorsContainer.appendChild(selector);
  });
}

async function saveProviderConfiguration({ forceOrderMerge = false } = {}) {
  const slots = panels.map((p) =>
    createPanelSlot(
      p.providerId,
      isGeminiProvider(p.providerId) ? getPanelGeminiAccountIndex(p) : null
    )
  );
  try {
    const availableProviderIds = new Set(
      (await getEnabledProviders()).map(({ id }) => id)
    );
    const existing = await chrome.storage.sync.get({
      multiPanelSlots: null,
      providerOrder: null,
      enabledProviders: null,
      multiPanelProviders: null
    });
    let previousSlots = null;
    if (Array.isArray(existing?.multiPanelSlots)) {
      previousSlots = existing.multiPanelSlots;
    } else if (Array.isArray(existing?.multiPanelProviders)) {
      const enabledSet = Array.isArray(existing?.enabledProviders)
        ? new Set(existing.enabledProviders)
        : null;
      previousSlots = existing.multiPanelProviders
        .filter((id) => !enabledSet || enabledSet.has(id) || !hasProviderDescriptor(id))
        .map((id) => createPanelSlot(id));
    }

    if (forceOrderMerge) {
      hasExternalOrderChange = false;
    }

    let slotsToSave = slots;
    if (
      hasExternalOrderChange &&
      !forceOrderMerge &&
      Array.isArray(existing?.providerOrder) &&
      existing.providerOrder.length > 0 &&
      slots.length > 1
    ) {
      const orderIndex = new Map();
      existing.providerOrder.forEach((id, idx) => {
        if (!orderIndex.has(id)) {
          orderIndex.set(id, idx);
        }
      });
      const openUnique = [];
      const seenOpen = new Set();
      for (const slot of slots) {
        if (!seenOpen.has(slot.providerId)) {
          seenOpen.add(slot.providerId);
          openUnique.push(slot.providerId);
        }
      }
      const externalUnique = [...openUnique].sort((a, b) => {
        const rankA = orderIndex.has(a) ? orderIndex.get(a) : Infinity;
        const rankB = orderIndex.has(b) ? orderIndex.get(b) : Infinity;
        if (rankA !== rankB) {
          return rankA - rankB;
        }
        return openUnique.indexOf(a) - openUnique.indexOf(b);
      });
      const relativeOrderDiffers = externalUnique.some((id, idx) => id !== openUnique[idx]);
      if (relativeOrderDiffers) {
        slotsToSave = slots
          .map((slot, originalIdx) => ({
            slot,
            originalIdx,
            rank: orderIndex.has(slot.providerId) ? orderIndex.get(slot.providerId) : Infinity
          }))
          .sort((a, b) => a.rank - b.rank || a.originalIdx - b.originalIdx)
          .map((entry) => entry.slot);
      }
    }

    const nextMultiPanelSlots = preserveForeignCustomSlots(
      slotsToSave,
      previousSlots,
      (id) => availableProviderIds.has(id)
    );
    const syncPayload = {
      multiPanelSlots: nextMultiPanelSlots,
      multiPanelLayout: currentLayout
    };
    if (!hasExternalOrderChange || forceOrderMerge) {
      const allKnownIds = listProviderDescriptors().map(({ id }) => id);
      const nextProviderOrder = mergeSlotsIntoProviderOrder(
        nextMultiPanelSlots,
        existing?.providerOrder,
        allKnownIds
      );
      syncPayload.providerOrder = nextProviderOrder;
      lastWrittenProviderOrderSignature = JSON.stringify(nextProviderOrder);
    }
    lastWrittenSlotsSignature = serializeSlotsSignature(nextMultiPanelSlots);
    await chrome.storage.sync.set(syncPayload);
  } catch (error) {
    console.error('Error saving provider configuration:', error);
  }
}

function toggleToolbar() {
  const toolbar = document.getElementById('toolbar');
  const expandBar = document.getElementById('toolbar-expand-bar');
  const toggleBtn = document.getElementById('toggle-toolbar-btn');

  const isCollapsed = toolbar.classList.toggle('collapsed');

  if (isCollapsed) {
    expandBar.classList.remove('hidden');
  } else {
    expandBar.classList.add('hidden');
  }
}

// ===== Message Broadcasting =====
function createFillActionRequestId() {
  fillActionRequestCounter += 1;
  return `fill-${Date.now()}-${fillActionRequestCounter}`;
}

function setSendStatus(text, className = 'send-status', { durationMs = 0 } = {}) {
  const statusEl = document.getElementById('send-status');
  if (!statusEl) {
    return;
  }
  if (sendStatusClearTimerId !== null) {
    clearTimeout(sendStatusClearTimerId);
    sendStatusClearTimerId = null;
  }
  statusEl.textContent = text;
  statusEl.className = className;
  if (durationMs > 0) {
    sendStatusClearTimerId = setTimeout(() => {
      sendStatusClearTimerId = null;
      statusEl.textContent = '';
      statusEl.className = 'send-status';
    }, durationMs);
  }
}

function updateActionButtons() {
  const fillBtn = document.getElementById('fill-input-btn');
  const sendBtn = document.getElementById('send-all-btn');
  const clearBtn = document.getElementById('clear-all-btn');
  const hintEl = document.getElementById('pending-submit-hint');

  const hasFailures = failedFillPanelIds.size > 0;
  const readyCount = readyToSubmitPanelIds.size;
  const totalPanels = getActivePanels(panels).length;
  const hasPendingSubmit = readyCount > 0 && totalPanels > 0;
  const isPartialReady = hasPendingSubmit && readyCount < totalPanels;

  if (fillBtn) {
    const text = fillBtn.querySelector('.btn-text');
    if (text) {
      text.textContent = hasFailures ? 'Retry Failed' : 'Fill';
    }
    fillBtn.title = hasFailures ? 'Retry Failed Panels' : 'Fill Input Boxes';
    fillBtn.dataset.retryFailed = hasFailures ? 'true' : 'false';
  }

  if (sendBtn) {
    const text = sendBtn.querySelector('.btn-text');
    if (hasPendingSubmit) {
      const label = isPartialReady
        ? getLocalizedText('btnSubmitFilledPartial', 'Submit ($1/$2)', [String(readyCount), String(totalPanels)])
        : getLocalizedText('btnSubmitFilled', 'Submit');
      const title = isPartialReady
        ? getLocalizedText('btnSubmitFilledPartialTitle', 'Submit $1 of $2 filled panels', [String(readyCount), String(totalPanels)])
        : getLocalizedText('btnSubmitFilledTitle', 'Submit filled panels');
      if (text) {
        text.textContent = label;
      }
      sendBtn.title = title;
      sendBtn.dataset.pendingSubmit = 'true';
      sendBtn.dataset.readyCount = String(readyCount);
    } else {
      if (text) {
        text.textContent = 'Send All';
      }
      sendBtn.title = 'Send to All';
      sendBtn.dataset.pendingSubmit = 'false';
      sendBtn.dataset.readyCount = '0';
    }
  }

  if (clearBtn) {
    const isPartialClear = hasFailures && hasPendingSubmit;
    clearBtn.title = isPartialClear
      ? getLocalizedText('btnClearFailedAndDraftTitle', 'Clear draft & failed panels (keeps filled panels)')
      : 'Clear All Inputs';
  }

  if (hintEl) {
    if (hasPendingSubmit) {
      if (hasFailures) {
        hintEl.textContent = getLocalizedText(
          'pendingSubmitHintPartial',
          '$1/$2 filled — click Submit to send ready panels, or Retry Failed',
          [String(readyCount), String(totalPanels)]
        );
        hintEl.dataset.partial = 'true';
      } else if (isPartialReady) {
        hintEl.textContent = getLocalizedText(
          'pendingSubmitHintReadyOnly',
          '$1/$2 panels ready — click Submit to send filled panels',
          [String(readyCount), String(totalPanels)]
        );
        hintEl.dataset.partial = 'false';
      } else {
        hintEl.textContent = getLocalizedText(
          'pendingSubmitHintAll',
          'Filled — verify uploads in each panel, then click Submit'
        );
        hintEl.dataset.partial = 'false';
      }
      hintEl.hidden = false;
    } else {
      hintEl.textContent = '';
      hintEl.dataset.partial = 'false';
      hintEl.hidden = true;
    }
  }
}

function clearPanelPendingSubmitState(panelId) {
  if (!panelId) {
    return;
  }
  textRetryState = null;
  const removedReady = readyToSubmitPanelIds.delete(panelId);
  const removedFailed = failedFillPanelIds.delete(panelId);
  const removedSubmitted = submittedPanelIds.delete(panelId);
  const removedPending = pendingFillAttachmentIdsByPanel.delete(panelId);
  const removedOutcome = Boolean(fillOutcomeState?.outcomes?.delete(panelId));
  if (readyToSubmitPanelIds.size === 0 && failedFillPanelIds.size === 0) {
    submittedPanelIds = new Set();
    fillOutcomeState = null;
    pendingSubmitCycleRatingRecorded = false;
  }
  if (removedReady || removedFailed || removedSubmitted || removedPending || removedOutcome) {
    updateActionButtons();
  }
}

function resetFillRetryState({ preservePendingSubmit = false } = {}) {
  fillPayloadRevision += 1;
  pendingFillAttachmentIdsByPanel = new Map();
  fillOutcomeState = null;
  textRetryState = null;
  failedFillPanelIds = new Set();
  if (!preservePendingSubmit) {
    readyToSubmitPanelIds = new Set();
    submittedPanelIds = new Set();
    pendingSubmitCycleRatingRecorded = false;
  }
  updateActionButtons();
}

function setFillRetryState(panelIds) {
  failedFillPanelIds = new Set(panelIds);
  updateActionButtons();
}

function countAttachmentKinds(items = []) {
  let imageCount = 0;
  let documentCount = 0;
  for (const item of items) {
    if (isDocumentAttachment(item)) {
      documentCount += 1;
    } else {
      imageCount += 1;
    }
  }
  return { imageCount, documentCount };
}

function serializeAttachmentForMessage(att) {
  if (isDocumentAttachment(att)) {
    return {
      id: att.id,
      kind: 'document',
      name: att.name,
      type: att.type,
      ext: att.ext,
      size: att.size,
      isPlainText: Boolean(att.isPlainText),
      bytes: att.bytes,
      ...(typeof att.textContent === 'string' ? { textContent: att.textContent } : {})
    };
  }
  return {
    id: att.id,
    kind: 'image',
    dataUrl: att.dataUrl,
    name: att.name,
    type: att.type,
    ext: att.ext,
    size: att.size
  };
}

function serializeLegacyImagesForMessage(items = []) {
  return items
    .filter(isImageAttachment)
    .map(img => ({
      id: img.id,
      dataUrl: img.dataUrl,
      name: img.name,
      type: img.type
    }));
}

export async function broadcastMessage(text, autoSubmit = true) {
  if (!broadcastGate.tryAcquire()) {
    return;
  }

  const sendBtn = document.getElementById('send-all-btn');
  const fillBtn = document.getElementById('fill-input-btn');

  cleanStalePanelRetryState(
    panels,
    pendingFillAttachmentIdsByPanel,
    failedFillPanelIds,
    readyToSubmitPanelIds,
    submittedPanelIds
  );

  const hasAttachments = uploadedAttachments.length > 0;
  const hasDocuments = uploadedAttachments.some(isDocumentAttachment);
  const hasFailedPanels = failedFillPanelIds.size > 0;
  const broadcastParams = getPanelBroadcastActionParams({
    hasImages: hasAttachments,
    hasAttachments,
    hasFailedPanels,
    autoSubmit
  });
  const { isFillAction, shouldAutoSubmit, action: broadcastAction, waitForActionResult } = broadcastParams;

  try {
    const activePanels = getActivePanels(panels);
    if (panels.length > 0 && activePanels.length === 0) {
      setSendStatus(
        getLocalizedText('msgAllPanelsMutedStatus', 'All panels are muted'),
        'send-status partial',
        { durationMs: 3000 }
      );
      showToast(
        getLocalizedText('msgAllPanelsMuted', 'All panels are muted. Unmute at least one panel to send.')
      );
      return;
    }

    // When panels are already filled and waiting for explicit submission,
    // clicking Send All / pressing Enter submits ONLY those ready panels
    // instead of running another fill pass (even after a partial failure).
    if (autoSubmit && readyToSubmitPanelIds.size > 0) {
      const submitTargets = getSubmitTargetPanels(panels, readyToSubmitPanelIds, mutedPanelIds);
      await triggerSendButtons({ targetPanels: submitTargets, fromPendingSubmit: true });
      return;
    }

    if (!text.trim() && !hasAttachments) {
      // If input is empty and autoSubmit is true, just trigger send buttons
      if (autoSubmit) {
        await triggerSendButtons({ fromPendingSubmit: false });
        return;
      }
      showToast(
        getLocalizedText('msgEnterMessageOrAttachment', 'Please enter a message or attach a file')
      );
      return;
    }

    // Filling focuses each provider's composer too. Keep the unified input
    // focused, or the next Enter lands in one panel and sends only there.
    const fillActionRequestId = isFillAction ? createFillActionRequestId() : null;
    const requestId = restoreUnifiedInputFocusAfterSend(
      shouldAutoSubmit ? getSendFocusTrackedPanelsWithFrames().filter(panel => !isPanelMuted(panel.id)) : [],
      fillActionRequestId || createSendFocusRequestId()
    );
    const unifiedInputAtStart = document.getElementById('unified-input');
    const inputValueAtStart = unifiedInputAtStart ? unifiedInputAtStart.value : '';
    const payloadRevisionAtStart = fillPayloadRevision;

    // Disable buttons during send
    sendBtn.disabled = true;
    fillBtn.disabled = true;
    setSendStatus(shouldAutoSubmit ? 'Sending...' : 'Filling...', 'send-status');

    const activePanelKey = activePanels.map(panel => panel.id).sort().join('\u0000');
    const isValidTextRetry = Boolean(
      !hasAttachments &&
      textRetryState &&
      textRetryState.text === text &&
      textRetryState.panelKey === activePanelKey &&
      textRetryState.failedPanelIds.size > 0
    );
    if (hasAttachments || (textRetryState && !isValidTextRetry)) {
      textRetryState = null;
    }

    let targetPanels = hasAttachments && failedFillPanelIds.size > 0
      ? getFillTargetPanels(panels, failedFillPanelIds, mutedPanelIds)
      : (isValidTextRetry
        ? getFillTargetPanels(panels, textRetryState.failedPanelIds, mutedPanelIds)
        : activePanels);
    if (targetPanels.length === 0 && !hasAttachments) {
      textRetryState = null;
      targetPanels = activePanels;
    }
    const preSkippedPanels = hasAttachments
      ? targetPanels.filter(panel => !supportsImageUpload(panel.providerId))
      : [];
    const previousFailedPanelIds = new Set(failedFillPanelIds);
    const attemptedAttachmentsByPanel = new Map();
    if (waitForActionResult) {
      targetPanels.forEach(panel => sendFocusFillingPanelIds.add(panel.id));
    }

    // Retry targeting reaches only failed panels; Send All in pending-submit state is handled above.
    const panelResults = await Promise.allSettled(
      targetPanels.map(panel => {
        const wasPanelFailed = previousFailedPanelIds.has(panel.id);
        const wasTextRetryPanel = Boolean(
          isValidTextRetry && textRetryState?.failedPanelIds?.has(panel.id)
        );
        const isPanelRetry = wasPanelFailed || wasTextRetryPanel;
        const panelSupportsAttachments = supportsImageUpload(panel.providerId);
        let panelAttachments = [];
        let fallbackAttachments = null;
        if (hasAttachments && panelSupportsAttachments) {
          if (wasPanelFailed && pendingFillAttachmentIdsByPanel.has(panel.id)) {
            const pendingIds = new Set(pendingFillAttachmentIdsByPanel.get(panel.id));
            panelAttachments = uploadedAttachments.filter(att => pendingIds.has(att.id));
            fallbackAttachments = uploadedAttachments;
          } else {
            panelAttachments = uploadedAttachments;
          }
        }
        attemptedAttachmentsByPanel.set(panel.id, panelAttachments);

        const releaseFocusTracking = () => {
          // Uploads can outlast the restore timers; hold focus until each
          // panel has finished filling.
          if (activeSendFocusRequestId === requestId && sendFocusFillingPanelIds.delete(panel.id)) {
            maybeStopSendFocusRestore();
          }
        };

        if (hasAttachments && !panelSupportsAttachments && !text.trim()) {
          return Promise.resolve({
            ok: true,
            skipped: true,
            panelId: panel.id,
            provider: panel.providerId,
            reason: 'unsupported',
            succeededImageIds: [],
            succeededAttachmentIds: [],
            skippedAttachments: uploadedAttachments.map(att => ({
              id: att.id,
              name: att.name,
              reason: 'unsupported'
            }))
          }).finally(releaseFocusTracking);
        }

        const timeoutItems = fallbackAttachments && fallbackAttachments.length > panelAttachments.length
          ? fallbackAttachments
          : panelAttachments;
        const counts = countAttachmentKinds(timeoutItems);
        const panelTimeoutMs = isFillAction
          ? getPanelActionResultTimeoutMs(counts)
          : (shouldAutoSubmit
            ? PANEL_TEXT_SEND_ACTION_RESULT_TIMEOUT_MS
            : PANEL_TEXT_FILL_ACTION_RESULT_TIMEOUT_MS);

        return sendToPanel(
          panel,
          text,
          panelAttachments,
          shouldAutoSubmit,
          requestId,
          isPanelRetry,
          panelTimeoutMs,
          {
            isFillAction,
            action: broadcastAction,
            waitForActionResult,
            fallbackAttachments
          }
        ).finally(releaseFocusTracking);
      })
    );
    const rawNormalizedResults = normalizePanelResults(panelResults, targetPanels);
    const runtimeSkippedPanels = [];
    const normalizedResults = hasAttachments
      ? rawNormalizedResults.map(result => {
          if (
            result &&
            !result.ok &&
            (result.reason === 'unsupported' || result.reason === 'type-not-accepted') &&
            isCustomWebProvider(result.provider)
          ) {
            const panel = panels.find(candidate => candidate.id === result.panelId);
            if (panel && !preSkippedPanels.some(skipped => skipped.id === panel.id)) {
              runtimeSkippedPanels.push({ panel, skippedAttachments: result.skippedAttachments || [] });
            }
            return {
              ok: true,
              skipped: !text.trim(),
              panelId: result.panelId,
              provider: result.provider,
              reason: result.reason,
              succeededImageIds: result.succeededImageIds || [],
              succeededAttachmentIds: result.succeededAttachmentIds || result.succeededImageIds || [],
              ...(Array.isArray(result.skippedAttachments) && result.skippedAttachments.length > 0
                ? { skippedAttachments: result.skippedAttachments }
                : {})
            };
          }
          if (
            result &&
            result.ok &&
            (result.skipped === true || (Array.isArray(result.skippedAttachments) && result.skippedAttachments.length > 0))
          ) {
            const panel = panels.find(candidate => candidate.id === result.panelId);
            if (
              panel &&
              !preSkippedPanels.some(skipped => skipped.id === panel.id) &&
              !runtimeSkippedPanels.some(entry => entry.panel.id === panel.id)
            ) {
              runtimeSkippedPanels.push({ panel, skippedAttachments: result.skippedAttachments || [] });
            }
          }
          return result;
        })
      : rawNormalizedResults;

    if (hasAttachments) {
      if (fillPayloadRevision !== payloadRevisionAtStart) {
        setSendStatus('Input changed; fill again', 'send-status partial', { durationMs: 3000 });
        return;
      }

      normalizedResults.forEach(result => {
        if (!result?.panelId) return;
        const attempted = attemptedAttachmentsByPanel.get(result.panelId) || uploadedAttachments;
        const reportedAttemptedIds = Array.isArray(result.attemptedAttachmentIds) && result.attemptedAttachmentIds.length > 0
          ? result.attemptedAttachmentIds
          : result.attemptedImageIds;
        const attemptedIds = Array.isArray(reportedAttemptedIds) && reportedAttemptedIds.length > 0
          ? reportedAttemptedIds
          : (attempted.length > 0 ? attempted : uploadedAttachments).map(att => att.id);
        const reportedSucceededIds = Array.isArray(result.succeededAttachmentIds)
          ? result.succeededAttachmentIds
          : result.succeededImageIds;

        if (result.ok || result.skipped) {
          failedFillPanelIds.delete(result.panelId);
          pendingFillAttachmentIdsByPanel.delete(result.panelId);
        } else {
          failedFillPanelIds.add(result.panelId);
          const pendingIds = calculatePendingAttachmentIds(attemptedIds, reportedSucceededIds);
          pendingFillAttachmentIdsByPanel.set(result.panelId, pendingIds);
        }
      });

      // Retry Failed re-targets only failed panels; summarize and decide
      // clearing from every active panel's latest outcome for this payload revision.
      fillOutcomeState = mergePanelFillOutcomes(fillOutcomeState, {
        revision: fillPayloadRevision,
        panels: activePanels,
        results: normalizedResults
      });
      const mergedResults = [...fillOutcomeState.outcomes.values()];
      const summary = summarizeFillResults(activePanels, mergedResults, previousFailedPanelIds);
      const totalCount = activePanels.length;
      const { successfulCount, skippedCount, failedCount } = summary;
      const hasText = Boolean(text.trim());

      const allSkippedEntries = [
        ...preSkippedPanels.map(panel => ({ panel, skippedAttachments: [] })),
        ...runtimeSkippedPanels
      ];

      if (summary.allSkipped && !hasText) {
        setSendStatus('Skipped: unsupported document', 'send-status partial', { durationMs: 3000 });
        readyToSubmitPanelIds = new Set();
        submittedPanelIds = new Set();
        setFillRetryState([]);
        pendingFillAttachmentIdsByPanel.clear();
        showToast(
          getLocalizedText(
            'msgAllPanelsSkippedDocuments',
            'None of the active panels support the attached document(s).'
          )
        );
      } else {
        // Track cleanly filled panels that have not yet been submitted so
        // clicking Submit targets only ready panels and never re-submits done ones.
        readyToSubmitPanelIds = new Set(
          [...summary.succeededPanelIds].filter(panelId => !submittedPanelIds.has(panelId))
        );

        if (allSkippedEntries.length > 0) {
          const skippedLabels = allSkippedEntries.map(({ panel }) => {
            const baseName = getProviderById(panel.providerId)?.name || panel.providerId;
            if (isGoogleProvider(panel.providerId) && currentGoogleProviderMode === GOOGLE_PROVIDER_MODE_SEARCH) {
              return `${baseName} (Search)`;
            }
            return baseName;
          });
          const listStr = formatProviderList(skippedLabels, getSnapshotLocale());
          showToast(
            hasDocuments
              ? getLocalizedText('msgDocumentsSkippedForPanels', 'Skipped documents for: $1', [listStr])
              : getLocalizedText('msgImagesSkippedForPanels', 'Images were not sent to: $1', [listStr])
          );
        }

        if (summary.allSucceeded) {
          const statusText = skippedCount > 0
            ? `Filled ${successfulCount}/${totalCount} (${skippedCount} skipped)`
            : `Filled ${successfulCount} input${successfulCount > 1 ? 's' : ''}`;
          setSendStatus(statusText, 'send-status success', { durationMs: 3000 });
          setFillRetryState([]);
          pendingFillAttachmentIdsByPanel.clear();
        } else if (successfulCount > 0) {
          const statusText = failedCount > 0
            ? `Filled ${successfulCount}/${totalCount}; ${failedCount} failed`
            : `Filled ${successfulCount}/${totalCount}`;
          setSendStatus(statusText, 'send-status partial', { durationMs: 3000 });
          setFillRetryState(summary.failedPanelIds);
        } else if (failedCount > 0) {
          setSendStatus(
            `Fill failed: ${failedCount}/${totalCount} panels failed`,
            'send-status error',
            { durationMs: 3000 }
          );
          setFillRetryState(summary.failedPanelIds);
        } else {
          setSendStatus(
            `Filled 0/${totalCount}`,
            'send-status partial',
            { durationMs: 3000 }
          );
          setFillRetryState([]);
        }
      }

      if (failedCount > 0) {
        const resultsByPanelId = new Map(
          mergedResults.map(result => [result.panelId, result])
        );
        // chrome://extensions stringifies console arguments, so log plain
        // `provider:reason` text instead of objects ("[object Object]").
        const failedPanels = panels
          .filter(panel => summary.failedPanelIds.has(panel.id))
          .map(panel => `${panel.providerId}:${resultsByPanelId.get(panel.id)?.reason || 'injection-error'}`);
        console.warn(`[Multi-Panel] Attachment fill failed for panels: ${failedPanels.join(', ')}`);
      }

      if (successfulCount > 0) {
        rememberSnapshotPrompt(text);
      }

      if (shouldClearFillPayload(summary, { hasText })) {
        document.getElementById('unified-input').value = '';
        resizeTextarea();
        clearAllAttachments({ preservePendingSubmit: readyToSubmitPanelIds.size > 0 });
      }
      return;
    }

    // Count results (active panels only)
    const panelSuccessful = normalizedResults.filter(result => result.ok).length;
    const totalSuccessful = panelSuccessful;
    const totalCount = targetPanels.length;
    const failed = totalCount - totalSuccessful;
    const failedResults = normalizedResults.filter(result => !result?.ok);

    // Update status
    if (failed === 0) {
      const statusText = shouldAutoSubmit
        ? `Sent to ${totalSuccessful} AI${totalSuccessful > 1 ? 's' : ''}`
        : `Filled ${totalSuccessful} input${totalSuccessful > 1 ? 's' : ''}`;
      setSendStatus(statusText, 'send-status success', { durationMs: 3000 });
    } else if (totalSuccessful > 0) {
      const statusText = shouldAutoSubmit
        ? `Sent to ${totalSuccessful}/${totalCount}; ${failed} failed`
        : `Filled ${totalSuccessful}/${totalCount}; ${failed} failed`;
      setSendStatus(statusText, 'send-status partial', { durationMs: 3000 });
    } else {
      setSendStatus(shouldAutoSubmit ? 'Failed to send' : 'Failed to fill', 'send-status error', { durationMs: 3000 });
    }

    if (failed > 0) {
      const failedLabels = failedResults.map(
        result => getProviderById(result.provider)?.name || result.provider
      );
      const failedDetails = failedResults.map(
        result => `${result.provider}:${result.reason || 'injection-error'}`
      );
      console.warn(
        `[Multi-Panel] ${shouldAutoSubmit ? 'Send' : 'Fill'} failed for panels: ${failedDetails.join(', ')}`
      );
      if (failedLabels.length > 0) {
        const listStr = formatProviderList(failedLabels, getSnapshotLocale());
        showToast(
          shouldAutoSubmit
            ? `Failed to send: ${listStr}`
            : `Failed to fill: ${listStr}`
        );
      }
    }

    if (shouldAutoSubmit && totalSuccessful > 0) {
      recordSendForRatingPrompt();
    }

    if (totalSuccessful > 0) {
      rememberSnapshotPrompt(text);
    }

    // Only clear unified input when every targeted panel succeeded AND the
    // user has not already started editing a new prompt while ACKs settled.
    // Track failed panels for partial or full failures (including 1x1)
    // only while the payload is unchanged so the next click retries only
    // panels that have not succeeded yet without duplicating retained drafts.
    const unifiedInput = document.getElementById('unified-input');
    const payloadUnchanged =
      fillPayloadRevision === payloadRevisionAtStart &&
      (!unifiedInput || unifiedInput.value === inputValueAtStart);
    if (failed === 0 && totalSuccessful > 0) {
      textRetryState = null;
      if (payloadUnchanged) {
        if (unifiedInput) {
          unifiedInput.value = '';
          resizeTextarea();
        }

        // Clear attachments after successful fill/send
        if (uploadedAttachments.length > 0) {
          clearAllAttachments();
        }
      }
    } else if (failed > 0 && payloadUnchanged) {
      textRetryState = {
        text,
        panelKey: activePanelKey,
        failedPanelIds: new Set(failedResults.map(result => result.panelId).filter(Boolean))
      };
    } else {
      textRetryState = null;
    }
  } catch (error) {
    console.error('Error in broadcastMessage:', error);
    setSendStatus('Error occurred', 'send-status error', { durationMs: 3000 });
  } finally {
    // Always re-enable buttons and release broadcast gate
    sendBtn.disabled = false;
    fillBtn.disabled = false;
    broadcastGate.release();
  }
}

export async function sendToPanel(
  panel,
  text,
  attachments = [],
  autoSubmit = true,
  requestId = null,
  isRetry = false,
  timeoutMs = 8000,
  options = {}
) {
  if (!panel.iframe || !panel.iframe.contentWindow) {
    return {
      ok: false,
      panelId: panel.id,
      provider: panel.providerId,
      reason: 'control-not-found',
      succeededImageIds: [],
      succeededAttachmentIds: []
    };
  }

  const isFillAction = options.isFillAction === true;
  const waitForActionResult = options.waitForActionResult === true;
  const action = options.action || (autoSubmit ? 'submit' : 'fill');
  const fallbackAttachments = Array.isArray(options.fallbackAttachments) && options.fallbackAttachments.length > 0
    ? options.fallbackAttachments
    : (Array.isArray(options.fallbackImages) && options.fallbackImages.length > 0
      ? options.fallbackImages
      : null);
  const expectedAttachmentIds = (fallbackAttachments || attachments).map(att => att.id).filter(Boolean);
  const includeAttachmentProtocol = attachments.length > 0 || Boolean(fallbackAttachments);

  const waiter = waitForActionResult
    ? createPanelActionResultWaiter({
      target: window,
      panel,
      requestId,
      expectedImageIds: expectedAttachmentIds,
      ...(includeAttachmentProtocol ? { expectedAttachmentIds } : {}),
      action,
      timeoutMs
    })
    : null;

  try {
    const messageType = determinePanelMessageType({ isFillAction });

    const attachmentsPayload = attachments.map(serializeAttachmentForMessage);
    const imagesPayload = serializeLegacyImagesForMessage(attachments);

    const fallbackAttachmentsPayload = waitForActionResult && fallbackAttachments
      ? fallbackAttachments.map(serializeAttachmentForMessage)
      : null;
    const fallbackImagesPayload = waitForActionResult && fallbackAttachments
      ? serializeLegacyImagesForMessage(fallbackAttachments)
      : null;

    postToPanelFrame(panel, {
      type: messageType,
      text,
      images: imagesPayload,
      ...(includeAttachmentProtocol ? { attachments: attachmentsPayload } : {}),
      ...(fallbackImagesPayload && fallbackImagesPayload.length > 0
        ? { fallbackImages: fallbackImagesPayload }
        : {}),
      ...(fallbackAttachmentsPayload ? { fallbackAttachments: fallbackAttachmentsPayload } : {}),
      autoSubmit,
      requestId,
      action: waitForActionResult ? action : undefined,
      retry: waitForActionResult && (isFillAction || isRetry) ? isRetry : undefined,
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });

    if (waiter) {
      return await waiter.promise;
    }

    return {
      ok: true,
      panelId: panel.id,
      provider: panel.providerId,
      succeededImageIds: expectedAttachmentIds,
      ...(includeAttachmentProtocol ? { succeededAttachmentIds: expectedAttachmentIds } : {})
    };
  } catch (error) {
    console.error(`Error sending to ${panel.providerId}:`, error);
    waiter?.cancel('injection-error');
    return waiter
      ? await waiter.promise
      : {
        ok: false,
        panelId: panel.id,
        provider: panel.providerId,
        reason: 'injection-error',
        succeededImageIds: [],
        ...(includeAttachmentProtocol ? { succeededAttachmentIds: [] } : {})
      };
  }
}

// Clear input boxes. During a partial attachment fill failure (some panels
// filled cleanly while others failed), the first click clears only the
// composer draft and failed panels so cleanly filled panels stay ready to
// submit; a second click clears all panels and exits pending-submit state.
async function clearAllInputs() {
  cleanStalePanelRetryState(
    panels,
    pendingFillAttachmentIdsByPanel,
    failedFillPanelIds,
    readyToSubmitPanelIds,
    submittedPanelIds
  );

  const activePanels = getActivePanels(panels);
  const isPartialFillClear = failedFillPanelIds.size > 0 && readyToSubmitPanelIds.size > 0;
  const targetPanels = isPartialFillClear
    ? activePanels.filter(panel => failedFillPanelIds.has(panel.id))
    : activePanels;

  // Clear unified input
  textRetryState = null;
  document.getElementById('unified-input').value = '';
  resizeTextarea();

  // Clear uploaded attachments (preserving ready panels on partial-failure clear)
  clearAllAttachments({ preservePendingSubmit: isPartialFillClear });

  // Send clear message to targeted panels only
  targetPanels.forEach(panel => {
    if (panel.iframe && panel.iframe.contentWindow) {
      postToPanelFrame(panel, {
        type: 'CLEAR_INPUT',
        clearImages: true,
        providerMode: getPanelProviderMode(panel),
        context: 'multi-panel'
      });
    }
  });
  showToast(
    isPartialFillClear
      ? getLocalizedText('msgClearedDraftAndFailedPanels', 'Cleared draft and failed panels; filled panels kept')
      : 'All inputs cleared'
  );
}

// ===== Store Rating Prompt =====

function setRatingBannerVisible(visible) {
  const banner = document.getElementById('rating-banner');
  if (banner) {
    banner.hidden = !visible;
  }
}

async function refreshRatingBanner(state) {
  try {
    setRatingBannerVisible(shouldShowRatingPromptForRuntime(state || await loadRatingPromptState()));
  } catch (error) {
    console.warn('[Multi-Panel] Failed to load rating prompt state:', error);
  }
}

// Counting is best effort: a storage failure must never affect sending.
function recordSendForRatingPrompt() {
  countSuccessfulSend()
    .then(refreshRatingBanner)
    .catch(error => console.warn('[Multi-Panel] Failed to count send for rating prompt:', error));
}

async function answerRatingPrompt(action) {
  setRatingBannerVisible(false);
  try {
    if (action === RATING_PROMPT_ACTIONS.RATE) {
      const reviewUrl = getRatingPromptReviewUrl();
      if (reviewUrl) {
        await chrome.tabs.create({ url: reviewUrl });
      }
    }
    await saveRatingPromptAction(action);
  } catch (error) {
    console.warn('[Multi-Panel] Failed to save rating prompt answer:', error);
  }
}

function setupRatingPrompt() {
  const buttons = {
    'rating-rate-btn': RATING_PROMPT_ACTIONS.RATE,
    'rating-later-btn': RATING_PROMPT_ACTIONS.LATER,
    'rating-never-btn': RATING_PROMPT_ACTIONS.NEVER
  };
  Object.entries(buttons).forEach(([id, action]) => {
    document.getElementById(id)?.addEventListener('click', () => answerRatingPrompt(action));
  });
  refreshRatingBanner();
}

// ===== Share Snapshot =====

// Prompt shown above the shared panels: the last one Panelize sent or filled.
let lastSnapshotPrompt = '';
let currentSnapshot = null;
let isCapturingSnapshot = false;
// Captures behind the open dialog, by mode; title edits re-compose these.
const snapshotCaptures = new Map();
let snapshotMode = SNAPSHOT_MODES.FULL;
// Mode the dialog opens in: the last one picked, kept across sessions.
let preferredSnapshotMode = SNAPSHOT_MODES.FULL;
let preferredSnapshotModePromise = null;
let isPreferredSnapshotModeChosen = false;
const SNAPSHOT_MODE_STORAGE_KEY = 'shareSnapshotMode';
// Captures started before giving up on a window that keeps changing size.
const SNAPSHOT_LAYOUT_ATTEMPTS = 3;
// Tab sharing from an earlier snapshot, kept so Chrome asks only once.
let keptSnapshotSource = null;
let snapshotAbortController = null;
// Where the pointer was last seen, so a tab-sharing capture knows whether
// Chrome may draw it into the frames.
const pointerTracker = createPointerTracker();
let lastSnapshotProgress = null;
let snapshotRenderTimer = null;
let snapshotRenderSequence = 0;
// Latest render of the share image, which exports wait for.
let snapshotRender = Promise.resolve();
let snapshotIconPromise = null;
let snapshotHint = '';
let currentTabIdPromise = null;
const SNAPSHOT_TITLE_RENDER_DELAY_MS = 250;
// Set once captureVisibleTab worked in this tab. The activeTab grant then
// lasts for the life of the page, so the shortcut tip is no longer needed.
const SNAPSHOT_VISIBLE_TAB_FLAG = 'panelize.snapshotVisibleTabCaptured';

function rememberSnapshotPrompt(text) {
  if (typeof text === 'string' && text.trim()) {
    lastSnapshotPrompt = text;
  }
}

function getSnapshotPrompt() {
  return lastSnapshotPrompt || document.getElementById('unified-input')?.value || '';
}

/** Resolves with the mode picked last, read from storage the first time. */
function loadPreferredSnapshotMode() {
  if (!preferredSnapshotModePromise) {
    preferredSnapshotModePromise = chrome.storage.local.get(SNAPSHOT_MODE_STORAGE_KEY)
      .then(result => {
        const mode = result?.[SNAPSHOT_MODE_STORAGE_KEY];
        // A mode picked on this page meanwhile wins over the stored one.
        if (!isPreferredSnapshotModeChosen && Object.values(SNAPSHOT_MODES).includes(mode)) {
          preferredSnapshotMode = mode;
        }
      })
      .catch(error => {
        console.warn('[Multi-Panel] Failed to load the snapshot mode:', error);
      });
  }
  return preferredSnapshotModePromise.then(() => preferredSnapshotMode);
}

function savePreferredSnapshotMode(mode) {
  isPreferredSnapshotModeChosen = true;
  if (mode === preferredSnapshotMode) return;
  preferredSnapshotMode = mode;
  chrome.storage.local.set({ [SNAPSHOT_MODE_STORAGE_KEY]: mode }).catch(error => {
    console.warn('[Multi-Panel] Failed to save the snapshot mode:', error);
  });
}

function updateShareStreamStatus() {
  const status = document.getElementById('share-stream-status');
  if (status) status.hidden = !keptSnapshotSource?.isActive();
}

/** Sharing ended: from Stop, Chrome's own bar, or the shared tab going away. */
function handleSnapshotSharingEnded() {
  if (keptSnapshotSource && !keptSnapshotSource.isActive()) {
    keptSnapshotSource = null;
  }
  updateShareStreamStatus();
}

function stopSnapshotSharing() {
  keptSnapshotSource?.close();
  keptSnapshotSource = null;
  updateShareStreamStatus();
}

/**
 * Silent capture when this tab has the activeTab grant; otherwise the kept
 * tab sharing, or a new one that is then kept.
 */
async function openSnapshotSource() {
  const opened = await openTabCaptureSource({
    tabId: await getCurrentTabId(),
    keptSource: keptSnapshotSource,
    onEnded: handleSnapshotSharingEnded
  });
  if (opened.source.kind === TAB_CAPTURE_KINDS.DISPLAY_MEDIA) {
    keptSnapshotSource = opened.source;
  } else if (keptSnapshotSource) {
    // The grant lasts for the life of the page: sharing is no longer needed.
    stopSnapshotSharing();
  }
  updateShareStreamStatus();
  return opened;
}

function isStaleSnapshotSourceError(error) {
  return error instanceof TabCaptureError
    && (error.code === TAB_CAPTURE_ERRORS.ENDED || error.code === TAB_CAPTURE_ERRORS.WRONG_SURFACE);
}

/** Opens the capture source and gets it ready for a run. */
async function startSnapshotSource() {
  let opened = await openSnapshotSource();
  if (!opened.reused) return opened;
  try {
    await opened.source.start();
  } catch (error) {
    if (!isStaleSnapshotSourceError(error)) throw error;
    // Sharing ended since the last snapshot: ask again.
    stopSnapshotSharing();
    opened = await openSnapshotSource();
  }
  return opened;
}

function getCurrentTabId() {
  if (!currentTabIdPromise) {
    currentTabIdPromise = typeof chrome.tabs?.getCurrent === 'function'
      ? Promise.resolve(chrome.tabs.getCurrent()).then(tab => tab?.id ?? null).catch(() => null)
      : Promise.resolve(null);
  }
  return currentTabIdPromise;
}

async function loadSnapshotIcon() {
  const icon = new Image();
  icon.src = chrome.runtime.getURL('icons/icon-128.png');
  try {
    await icon.decode();
    return icon;
  } catch (error) {
    console.warn('[Multi-Panel] Failed to load the snapshot icon:', error);
    return null;
  }
}

function getSnapshotIcon() {
  if (!snapshotIconPromise) {
    snapshotIconPromise = loadSnapshotIcon();
  }
  return snapshotIconPromise;
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not encode the snapshot as PNG'));
      }
    }, 'image/png');
  });
}

function getSnapshotTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function getSnapshotPanels() {
  return getActivePanels(panels).map(panel => ({
    id: panel.id,
    name: getProviderById(panel.providerId)?.name || panel.providerId,
    iframe: panel.iframe,
    targetOrigins: getProviderFrameOrigins(panel.providerId),
    element: document.getElementById(panel.id),
    snapshotStitch: getProviderDescriptor(panel.providerId)?.capabilities?.snapshotStitch !== false
  })).filter(panel => panel.element && panel.iframe);
}

function isShareModalOpen() {
  const modal = document.getElementById('share-modal');
  return Boolean(modal) && modal.style.display !== 'none';
}

function releaseSnapshotCapture(capture) {
  if (!capture?.content) return;
  if (typeof capture.content.close === 'function') {
    capture.content.close();
  } else {
    // Free the stitched canvas right away; it can be large.
    capture.content.width = 0;
    capture.content.height = 0;
  }
}

function clearSnapshotCaptures() {
  snapshotCaptures.forEach(releaseSnapshotCapture);
  snapshotCaptures.clear();
}

function setSnapshotCapture(mode, capture, { replaceAll = false } = {}) {
  if (replaceAll) {
    clearSnapshotCaptures();
  } else {
    releaseSnapshotCapture(snapshotCaptures.get(mode));
  }
  snapshotCaptures.set(mode, capture);
}

function updateSnapshotProgress(progress) {
  const text = document.getElementById('snapshot-progress-text');
  const bar = document.getElementById('snapshot-progress-bar');
  if (!text || !bar) return;
  lastSnapshotProgress = progress;
  if (!progress) {
    text.textContent = t('shareProgressPreparing');
    bar.removeAttribute('value');
    return;
  }
  const total = Math.max(progress.step, progress.total);
  text.textContent = t('shareProgressStep', [String(progress.step), String(total)]);
  bar.max = total;
  bar.value = progress.step;
}

/** Asks the user to keep the pointer still while a frame waits for it. */
function showSnapshotPointerWait(waiting) {
  const text = document.getElementById('snapshot-progress-text');
  if (!text) return;
  if (waiting) {
    text.textContent = t('shareProgressHoldPointer');
  } else {
    updateSnapshotProgress(lastSnapshotProgress);
  }
}

function setSnapshotBusy(busy) {
  document.body.classList.toggle('snapshot-capturing', busy);
  const shareBtn = document.getElementById('share-snapshot-btn');
  if (shareBtn) shareBtn.disabled = busy;
  document.querySelectorAll('.share-mode-btn, #share-download-btn, #share-copy-btn, #share-title-input')
    .forEach(element => {
      element.disabled = busy;
    });
  const progress = document.getElementById('snapshot-progress');
  if (progress) progress.hidden = !busy;
  if (busy) updateSnapshotProgress(null);
}

function updateShareModeButtons() {
  document.querySelectorAll('.share-mode-btn').forEach(button => {
    button.setAttribute('aria-checked', String(button.dataset.mode === snapshotMode));
  });
}

async function updateSnapshotHint({ source, fallbackReason }) {
  if (source.kind === TAB_CAPTURE_KINDS.VISIBLE_TAB) {
    sessionStorage.setItem(SNAPSHOT_VISIBLE_TAB_FLAG, '1');
    snapshotHint = '';
    return;
  }
  snapshotHint = '';
  if (fallbackReason !== TAB_CAPTURE_ERRORS.PERMISSION || sessionStorage.getItem(SNAPSHOT_VISIBLE_TAB_FLAG)) {
    return;
  }
  // The toolbar icon and its shortcut do nothing while the setting is off.
  if ((await getSetting('keyboardShortcutEnabled')) === false) {
    return;
  }
  let shortcut = '';
  try {
    shortcut = getExecuteActionShortcut(await chrome.commands.getAll());
  } catch (error) {
    // Without the commands API, point at the toolbar icon instead
  }
  snapshotHint = shortcut ? t('shareShortcutHint', [shortcut]) : t('shareToolbarHint');
}

// Names the panels whose answer is not shown whole, both in the dialog and in the image.
function getSnapshotCutNotes(capture) {
  const locale = getSnapshotLocale();
  const notes = [];
  if (capture.truncated.length) {
    notes.push(t('shareTruncatedNote', [formatProviderList(capture.truncated, locale)]));
  }
  if (capture.interrupted.length) {
    notes.push(t('shareInterruptedNote', [formatProviderList(capture.interrupted, locale)]));
  }
  return notes;
}

function updateShareNotes() {
  const hint = document.getElementById('share-capture-hint');
  const hintText = document.getElementById('share-capture-hint-text');
  if (hint && hintText) {
    hintText.textContent = snapshotHint;
    hint.hidden = !snapshotHint;
  }

  const notes = document.getElementById('share-capture-notes');
  const capture = snapshotCaptures.get(snapshotMode);
  if (!notes) return;
  const lines = [];
  if (capture?.outOfView.length) {
    lines.push(t('shareOutOfViewNote', [formatProviderList(capture.outOfView, getSnapshotLocale())]));
  }
  if (capture?.currentViewOnly.length) {
    lines.push(t('shareCurrentViewOnly', [formatProviderList(capture.currentViewOnly, getSnapshotLocale())]));
  }
  if (capture) {
    lines.push(...getSnapshotCutNotes(capture));
  }
  notes.textContent = lines.join('\n');
  notes.hidden = lines.length === 0;
}

function getSnapshotLocale() {
  return toLanguageTag(getTranslationLocale());
}

function setCurrentSnapshot(blob) {
  const fileName = currentSnapshot?.fileName || getSnapshotFileName(new Date());
  releaseCurrentSnapshot();
  currentSnapshot = { blob, url: URL.createObjectURL(blob), fileName };
  document.getElementById('share-preview').src = currentSnapshot.url;
}

async function renderSnapshot() {
  const capture = snapshotCaptures.get(snapshotMode);
  if (!capture) return;
  const sequence = ++snapshotRenderSequence;
  const icon = await getSnapshotIcon();
  const locale = getSnapshotLocale();
  const names = capture.names;
  const canvas = document.createElement('canvas');
  composeSnapshot(canvas, {
    content: capture.content,
    scale: capture.scale,
    title: document.getElementById('share-title-input')?.value || '',
    theme: capture.theme,
    showWatermark: capture.showWatermark,
    icon,
    labelText: t('shareSnapshotPromptLabel'),
    taglineText: t('shareSnapshotTagline'),
    captionText: t('shareSnapshotCaption'),
    sublineText: formatSnapshotSubline({
      providersText: names.length ? t('shareSnapshotSubline', [formatProviderList(names, locale)]) : '',
      date: capture.date,
      locale
    }),
    // The image has room for one line.
    noteText: getSnapshotCutNotes(capture).join(' · ')
  });
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;
  // A newer render (e.g. the next keystroke) wins.
  if (sequence !== snapshotRenderSequence) return;
  setCurrentSnapshot(blob);
  updateShareNotes();
}

/** Renders the share image now, instead of any render still scheduled. */
function startSnapshotRender() {
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = null;
  snapshotRender = renderSnapshot();
  return snapshotRender;
}

function scheduleSnapshotRender() {
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = setTimeout(() => {
    startSnapshotRender().catch(error => {
      console.warn('[Multi-Panel] Failed to update the snapshot:', error);
      showToast(t('shareCaptureFailed'));
    });
  }, SNAPSHOT_TITLE_RENDER_DELAY_MS);
}

/**
 * The share image as the dialog stands, e.g. with a title edit still waiting
 * for its render; null when the dialog was closed meanwhile. Rejects when
 * the latest render failed, rather than giving an older image.
 */
async function getUpToDateSnapshot() {
  if (snapshotRenderTimer !== null) {
    startSnapshotRender();
  }
  for (;;) {
    const render = snapshotRender;
    try {
      await render;
    } catch (error) {
      if (render === snapshotRender) throw error;
    }
    if (render === snapshotRender) return currentSnapshot;
  }
}

function releaseCurrentSnapshot() {
  if (currentSnapshot) {
    URL.revokeObjectURL(currentSnapshot.url);
    currentSnapshot = null;
  }
}

function openShareModal() {
  document.getElementById('share-modal').style.display = 'flex';
  updateShareModeButtons();
  updateShareStreamStatus();
}

/** Focus for the dialog once its buttons are enabled again. */
function focusShareModal({ wasOpen }) {
  if (!isShareModalOpen()) return;
  const modal = document.getElementById('share-modal');
  if (!wasOpen) {
    document.getElementById('share-copy-btn')?.focus();
  } else if (!modal.contains(document.activeElement)) {
    // The mode button that started the capture was disabled meanwhile.
    modal.querySelector('.share-mode-btn[aria-checked="true"]')?.focus();
  }
}

function closeShareModal() {
  const modal = document.getElementById('share-modal');
  if (!modal || modal.style.display === 'none') return;
  if (isCapturingSnapshot) return;
  modal.style.display = 'none';
  clearTimeout(snapshotRenderTimer);
  snapshotRenderTimer = null;
  snapshotRenderSequence += 1;
  document.getElementById('share-preview').removeAttribute('src');
  releaseCurrentSnapshot();
  clearSnapshotCaptures();
  snapshotHint = '';
  snapshotMode = preferredSnapshotMode;
}

function getCaptureErrorMessage(error) {
  if (error instanceof SnapshotCancelledError) return t('shareCaptureCancelled');
  if (error instanceof SnapshotLayoutChangedError) return t('shareCaptureLayoutChanged');
  if (error instanceof TabCaptureError) {
    if (error.code === TAB_CAPTURE_ERRORS.CANCELLED) return t('shareCaptureCancelled');
    if (error.code === TAB_CAPTURE_ERRORS.WRONG_SURFACE) return t('shareCaptureWrongSurface');
    if (error.code === TAB_CAPTURE_ERRORS.TAB_HIDDEN) return t('shareCaptureTabHidden');
  }
  return t('shareCaptureFailed');
}

function isSnapshotCancellation(error) {
  return error instanceof SnapshotCancelledError || error?.code === TAB_CAPTURE_ERRORS.CANCELLED;
}

/**
 * Captures the comparison in `mode` and shows it in the share dialog.
 * Must run straight from a user gesture: without the activeTab grant the
 * capture falls back to the Screen Capture API, which needs that gesture.
 * @param {string} mode - A SNAPSHOT_MODES value.
 * @param {object} [options]
 * @param {boolean} [options.refresh] - Drop the captures of other modes.
 */
async function captureSnapshot(mode, { refresh = false } = {}) {
  if (isCapturingSnapshot) return;
  if (panels.length > 0 && getActivePanels(panels).length === 0) {
    showToast(
      getLocalizedText('msgAllPanelsMutedShare', 'All panels are muted. Unmute at least one panel to share a snapshot.')
    );
    return;
  }
  // Exit single-panel maximize before measuring/capturing so sibling panels are visible.
  if (maximizedPanelId) {
    restoreMaximizedPanel();
  }
  isCapturingSnapshot = true;
  const controller = new AbortController();
  snapshotAbortController = controller;
  const wasOpen = isShareModalOpen();
  setSnapshotBusy(true);
  let source = null;
  let pointerGuard = null;
  try {
    const opened = await startSnapshotSource();
    source = opened.source;
    await updateSnapshotHint(opened);
    const hideCursor = source.kind === TAB_CAPTURE_KINDS.DISPLAY_MEDIA;
    document.documentElement.classList.toggle('snapshot-hide-cursor', hideCursor);
    const grid = document.getElementById('panel-grid');
    // CSS cannot hide the pointer from tab sharing: shield the panels and
    // take each frame once Chrome has stopped drawing it.
    pointerGuard = hideCursor
      ? createPointerGuard({ area: grid, tracker: pointerTracker, onWaitChange: showSnapshotPointerWait })
      : null;

    const theme = getSnapshotTheme();
    const showWatermark = (await getSetting('shareWatermarkEnabled')) !== false;
    const options = {
      source,
      grid,
      panels: getSnapshotPanels(),
      prompt: getSnapshotPrompt(),
      hideCursor,
      compact: mutedPanelIds.size > 0,
      beforeGrab: (signal) => pointerGuard?.waitUntilStill(signal),
      signal: controller.signal,
      onProgress: updateSnapshotProgress
    };
    const capture = () => (mode === SNAPSHOT_MODES.FULL
      ? captureFullAnswers({
        ...options,
        // Room for the frame, with the longest headline the title can take.
        getChromeHeight: (scale) => getSnapshotFrameChromeHeight({
          contentWidth: Math.round(grid.getBoundingClientRect().width * scale),
          scale,
          theme,
          showWatermark,
          titleLineCount: SNAPSHOT_MAX_PROMPT_LINES,
          hasSubline: true,
          sublineLineCount: SNAPSHOT_MAX_SUBLINE_LINES,
          hasNote: true
        })
      })
      : captureCurrentView(options));
    let result = null;
    for (let attempt = 1; !result; attempt += 1) {
      try {
        result = await capture();
      } catch (error) {
        if (!(error instanceof SnapshotLayoutChangedError) || attempt >= SNAPSHOT_LAYOUT_ATTEMPTS) {
          throw error;
        }
        // The panels moved or changed size under the capture: measure them again.
        console.info('[Multi-Panel] Layout changed during the snapshot, starting over');
      }
    }
    console.info('[Multi-Panel] Snapshot alignment:', JSON.stringify(result.alignment));

    setSnapshotCapture(mode, { ...result, theme, showWatermark, date: new Date() }, { replaceAll: refresh || !wasOpen });
    snapshotMode = mode;
    savePreferredSnapshotMode(mode);
    if (!wasOpen) {
      document.getElementById('share-title-input').value = normalizePromptText(getSnapshotPrompt());
    }
    await startSnapshotRender();
    openShareModal();
  } catch (error) {
    if (isSnapshotCancellation(error)) {
      console.info('[Multi-Panel] Snapshot cancelled');
    } else {
      console.warn('[Multi-Panel] Failed to create snapshot:', error);
    }
    showToast(getCaptureErrorMessage(error));
  } finally {
    document.documentElement.classList.remove('snapshot-hide-cursor');
    pointerGuard?.dispose();
    if (source && source === keptSnapshotSource) {
      // Paused until the next snapshot.
      source.stop().catch(error => console.warn('[Multi-Panel] Failed to pause tab sharing:', error));
    } else {
      source?.close();
    }
    updateShareStreamStatus();
    snapshotAbortController = null;
    isCapturingSnapshot = false;
    setSnapshotBusy(false);
    updateShareModeButtons();
    focusShareModal({ wasOpen });
  }
}

function cancelSnapshotCapture() {
  snapshotAbortController?.abort();
}

async function shareComparisonSnapshot() {
  return captureSnapshot(await loadPreferredSnapshotMode(), { refresh: true });
}

function selectSnapshotMode(mode) {
  if (isCapturingSnapshot || !Object.values(SNAPSHOT_MODES).includes(mode)) return;
  if (snapshotCaptures.has(mode)) {
    if (mode !== snapshotMode) {
      snapshotMode = mode;
      savePreferredSnapshotMode(mode);
      updateShareModeButtons();
      startSnapshotRender().catch(error => console.warn('[Multi-Panel] Failed to show the snapshot:', error));
    }
    return;
  }
  captureSnapshot(mode);
}

/** The toolbar icon, its shortcut or the context menu was used on this page. */
async function handleShareSnapshotRequest(payload = {}) {
  if (payload.tabId !== await getCurrentTabId() || isCapturingSnapshot) {
    return;
  }
  captureSnapshot(isShareModalOpen() ? snapshotMode : await loadPreferredSnapshotMode(), { refresh: true });
}

async function downloadCurrentSnapshot() {
  if (!currentSnapshot) return;
  let snapshot;
  try {
    snapshot = await getUpToDateSnapshot();
  } catch (error) {
    console.warn('[Multi-Panel] Failed to update the snapshot:', error);
    showToast(t('shareCaptureFailed'));
    return;
  }
  if (!snapshot) return;
  const link = document.createElement('a');
  link.href = snapshot.url;
  link.download = snapshot.fileName;
  link.click();
}

async function copyCurrentSnapshot() {
  if (!currentSnapshot) return;
  try {
    // Written right away, while the click still allows it; the image follows
    // once a pending title edit is drawn.
    const blob = getUpToDateSnapshot().then((snapshot) => {
      if (!snapshot) throw new Error('The share dialog was closed');
      return snapshot.blob;
    });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showToast(t('shareCopied'));
  } catch (error) {
    console.warn('[Multi-Panel] Failed to copy snapshot:', error);
    showToast(t('shareCopyFailed'));
  }
}

function setupShareSnapshot() {
  const modal = document.getElementById('share-modal');
  document.getElementById('share-snapshot-btn')?.addEventListener('click', shareComparisonSnapshot);
  document.getElementById('copy-all-links-btn')?.addEventListener('click', () => {
    void copyAllPanelLinks();
  });
  document.getElementById('close-share-modal')?.addEventListener('click', closeShareModal);
  document.getElementById('share-download-btn')?.addEventListener('click', downloadCurrentSnapshot);
  document.getElementById('share-copy-btn')?.addEventListener('click', copyCurrentSnapshot);
  document.getElementById('snapshot-cancel-btn')?.addEventListener('click', cancelSnapshotCapture);
  document.getElementById('share-stream-stop')?.addEventListener('click', () => {
    stopSnapshotSharing();
    document.getElementById('share-copy-btn')?.focus();
  });
  // Tab sharing ends with the page.
  window.addEventListener('pagehide', stopSnapshotSharing);
  document.getElementById('share-title-input')?.addEventListener('input', scheduleSnapshotRender);
  document.querySelectorAll('.share-mode-btn').forEach(button => {
    button.addEventListener('click', () => selectSnapshotMode(button.dataset.mode));
  });
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeShareModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (isCapturingSnapshot) {
      cancelSnapshotCapture();
    } else {
      closeShareModal();
    }
  });
  // Resolve early so the first shortcut press is matched without delay.
  getCurrentTabId();
  loadPreferredSnapshotMode().then(mode => {
    if (!isShareModalOpen()) snapshotMode = mode;
  });
}

// ===== Attachment Management (Images + Documents) =====

function showAttachmentValidationError(file, validationResult) {
  const fileName = file?.name || 'file';
  switch (validationResult?.errorCode) {
    case 'image-too-large':
      showToast('Image size must be less than 20MB');
      break;
    case 'document-too-large':
      showToast(getLocalizedText('msgDocumentTooLarge', 'Document size must be less than 10MB'));
      break;
    case 'total-size-exceeded':
      showToast(
        getLocalizedText('msgAttachmentTotalSizeExceeded', 'Total attachment size cannot exceed 25MB')
      );
      break;
    case 'max-count':
      showToast(
        getLocalizedText('msgAttachmentMaxCount', 'Maximum $1 attachments allowed', [
          String(MAX_ATTACHMENT_COUNT)
        ])
      );
      break;
    case 'max-document-count':
      showToast(
        getLocalizedText('msgDocumentMaxCount', 'Maximum $1 documents allowed', [
          String(MAX_DOCUMENT_COUNT)
        ])
      );
      break;
    case 'invalid-file-content':
      showToast(
        getLocalizedText(
          'msgAttachmentInvalidContent',
          'File content does not match its format: $1',
          [fileName]
        )
      );
      break;
    default:
      showToast(
        getLocalizedText('msgAttachmentUnsupportedType', 'Unsupported file type: $1', [fileName])
      );
      break;
  }
}

async function addAttachment(file) {
  try {
    const validation = await validateAttachmentFile(file, uploadedAttachments);
    if (!validation.ok) {
      showAttachmentValidationError(file, validation);
      return false;
    }

    const attachmentId = Date.now().toString() + '_' + Math.random().toString(36).slice(2, 11);

    if (validation.kind === 'image') {
      // Read through a Blob carrying the normalized MIME so an empty or
      // non-canonical file.type still yields a `data:image/...` URL.
      const imageBlob = file.type === validation.mimeType
        ? file
        : file.slice(0, file.size, validation.mimeType);
      const dataUrl = await fileToDataUrl(imageBlob);
      uploadedAttachments.push({
        id: attachmentId,
        kind: 'image',
        name: file.name || 'image.png',
        type: validation.mimeType,
        ext: validation.ext,
        size: validation.size,
        dataUrl
      });
    } else {
      uploadedAttachments.push({
        id: attachmentId,
        kind: 'document',
        name: file.name || `document${validation.ext || '.txt'}`,
        type: validation.mimeType,
        ext: validation.ext,
        size: validation.size,
        isPlainText: validation.isPlainText,
        badge: validation.badge,
        badgeTone: validation.badgeTone,
        bytes: validation.bytes,
        ...(typeof validation.textContent === 'string'
          ? { textContent: validation.textContent }
          : {})
      });
    }

    resetFillRetryState();
    renderAttachmentPreviews();
    return true;
  } catch (error) {
    console.error('Error adding attachment:', error);
    showToast('Failed to add attachment');
    return false;
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function removeAttachment(attachmentId) {
  uploadedAttachments = uploadedAttachments.filter(att => att.id !== attachmentId);
  resetFillRetryState();
  renderAttachmentPreviews();
}

function clearAllAttachments({ preservePendingSubmit = false } = {}) {
  uploadedAttachments = [];
  resetFillRetryState({ preservePendingSubmit });
  renderAttachmentPreviews();
}

function renderAttachmentPreviews() {
  const container = document.getElementById('image-preview-container');
  if (!container) {
    return;
  }
  // Build nodes instead of markup: the extension CSP blocks inline handlers,
  // and file names must never be parsed as HTML.
  container.replaceChildren(
    ...uploadedAttachments.map(att =>
      isDocumentAttachment(att)
        ? createDocumentPreviewChip(att)
        : createImagePreviewItem(att)
    )
  );
}

function createImagePreviewItem(img) {
  const item = document.createElement('div');
  item.className = 'image-preview-item';
  item.dataset.imageId = img.id;
  item.dataset.attachmentId = img.id;
  item.dataset.attachmentKind = 'image';

  const preview = document.createElement('img');
  preview.src = img.dataUrl;
  preview.alt = img.name;

  const removeLabel = getLocalizedText('ariaRemoveAttachment', 'Remove $1', [img.name]);
  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'remove-image';
  removeButton.title = removeLabel;
  removeButton.setAttribute('aria-label', removeLabel);
  // Constant markup (no user data), kept as markup so icon-name tooling can find it.
  removeButton.innerHTML = '<span class="material-symbols-outlined">close</span>';
  removeButton.addEventListener('click', () => removeAttachment(img.id));

  item.append(preview, removeButton);
  return item;
}

function createDocumentPreviewChip(doc) {
  const badgeInfo = getAttachmentBadge(doc);
  const chip = document.createElement('div');
  chip.className = 'attachment-doc-chip';
  chip.dataset.attachmentId = doc.id;
  chip.dataset.attachmentKind = 'document';
  if (doc.ext) {
    chip.dataset.attachmentExt = doc.ext;
  }

  const badge = document.createElement('span');
  badge.className = `attachment-doc-badge attachment-doc-badge--${badgeInfo.tone}`;
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = badgeInfo.label;

  const meta = document.createElement('div');
  meta.className = 'attachment-doc-meta';

  const nameEl = document.createElement('span');
  nameEl.className = 'attachment-doc-name';
  nameEl.textContent = doc.name;
  nameEl.title = doc.name;

  const sizeEl = document.createElement('span');
  sizeEl.className = 'attachment-doc-size';
  sizeEl.textContent = formatFileSize(doc.size);

  meta.append(nameEl, sizeEl);

  const removeLabel = getLocalizedText('ariaRemoveAttachment', 'Remove $1', [doc.name]);
  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'attachment-doc-remove';
  removeButton.title = removeLabel;
  removeButton.setAttribute('aria-label', removeLabel);
  // Constant markup (no user data), kept as markup so icon-name tooling can find it.
  removeButton.innerHTML = '<span class="material-symbols-outlined">close</span>';
  removeButton.addEventListener('click', () => removeAttachment(doc.id));

  chip.append(badge, meta, removeButton);
  return chip;
}

// Create new chat for all active (non-muted) panels
async function newChatAllProviders() {
  const activePanels = getActivePanels(panels);
  if (panels.length > 0 && activePanels.length === 0) {
    showToast(
      getLocalizedText('msgAllPanelsMuted', 'All panels are muted. Unmute at least one panel to send.')
    );
    return;
  }
  const newChatBtn = document.getElementById('new-chat-btn');
  resetFillRetryState();

  // Disable button during operation
  newChatBtn.disabled = true;

  if (isTemporaryChatModeEnabled) {
    startTemporaryChatActivationCycle();
  }

  activePanels.forEach(panel => {
    startFreshChatForPanel(panel, { preferInPageNewChat: true });
  });

  restoreUnifiedInputFocusAfterNewChat();
  showToast('New chat created for all AIs');

  // Re-enable button
  setTimeout(() => {
    newChatBtn.disabled = false;
  }, 1000);
}

function scheduleTemporaryChatRetry(panel, delay) {
  const timerId = setTimeout(() => {
    if (!tempChatPendingPanelIds.has(panel.id) || !panel.iframe || !panel.iframe.contentWindow) {
      return;
    }

    focusUnifiedInput({ force: true });
    postToPanelFrame(panel, {
      type: 'ENABLE_TEMP_CHAT',
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });
  }, delay);

  const timerIds = tempChatRetryTimerIds.get(panel.id) || [];
  timerIds.push(timerId);
  tempChatRetryTimerIds.set(panel.id, timerIds);
}

function scheduleTemporaryChatDeactivationRetry(panel, delay) {
  const timerId = setTimeout(() => {
    if (
      isTemporaryChatModeEnabled ||
      !tempChatDeactivationPendingPanelIds.has(panel.id) ||
      !panel.iframe ||
      !panel.iframe.contentWindow
    ) {
      return;
    }

    focusUnifiedInput({ force: true });
    postToPanelFrame(panel, {
      type: 'DISABLE_TEMP_CHAT',
      providerMode: getPanelProviderMode(panel),
      context: 'multi-panel'
    });
  }, delay);

  const timerIds = tempChatDeactivationRetryTimerIds.get(panel.id) || [];
  timerIds.push(timerId);
  tempChatDeactivationRetryTimerIds.set(panel.id, timerIds);
}

async function temporaryChatAllProviders() {
  const activePanels = getActivePanels(panels);
  if (panels.length > 0 && activePanels.length === 0) {
    showToast(
      getLocalizedText('msgAllPanelsMuted', 'All panels are muted. Unmute at least one panel to send.')
    );
    return;
  }
  resetFillRetryState();
  if (isTemporaryChatModeEnabled) {
    cancelTemporaryChatActivation({ restoreButton: false });
    startTemporaryChatDeactivationCycle();
    setTemporaryChatModeEnabled(false);
    setTemporaryChatButtonDisabled(true);

    activePanels.forEach(panel => {
      if (isPanelPendingCleanupBlocked(panel)) {
        return;
      }
      if (isTemporaryChatSupportedProvider(panel.providerId)) {
        if (isCustomWebProvider(panel.providerId)) {
          tempChatDeactivationPendingPanelIds.add(panel.id);
        }
        reloadPanelIframe(panel, getTemporaryChatNormalUrl(panel.providerId, panel));
        return;
      }

      postNewChatToPanel(panel, { reloadUrl: getTemporaryChatNormalUrl(panel.providerId, panel) });
    });

    restoreUnifiedInputFocusAfterNewChat();
    showToast('Temporary chat disabled');

    scheduleTemporaryChatButtonRestore();
    return;
  }

  cancelTemporaryChatDeactivation();
  setTemporaryChatModeEnabled(true);
  startTemporaryChatActivationCycle();

  activePanels.forEach(panel => {
    startFreshChatForPanel(panel);
  });

  restoreUnifiedInputFocusAfterNewChat();

  showToast('Temporary chat enabled where supported');
}

// Trigger send buttons only (no text injection) - used after Fill or pending attachment Submit
async function triggerSendButtons({ targetPanels = null, fromPendingSubmit = false } = {}) {
  const sendBtn = document.getElementById('send-all-btn');
  const fillBtn = document.getElementById('fill-input-btn');
  const effectivePanels = Array.isArray(targetPanels)
    ? getActivePanels(targetPanels)
    : getSubmitTargetPanels(panels, readyToSubmitPanelIds, mutedPanelIds);

  if (effectivePanels.length === 0) {
    if (panels.length > 0 && getActivePanels(panels).length === 0) {
      setSendStatus(
        getLocalizedText('msgAllPanelsMutedStatus', 'All panels are muted'),
        'send-status partial',
        { durationMs: 3000 }
      );
      showToast(
        getLocalizedText('msgAllPanelsMuted', 'All panels are muted. Unmute at least one panel to send.')
      );
    }
    return;
  }

  const trackedPanels = effectivePanels.filter(panel => (
    isSendFocusTrackedProvider(panel.providerId) &&
    panel.iframe &&
    panel.iframe.contentWindow
  ));
  const sendFocusRequestId = restoreUnifiedInputFocusAfterSend(trackedPanels);

  try {
    sendBtn.disabled = true;
    fillBtn.disabled = true;
    setSendStatus('Sending...', 'send-status');

    // Send TRIGGER_SEND message to targeted panels and collect real per-panel outcomes
    const settledResults = await Promise.allSettled(
      effectivePanels.map(panel => {
        if (!panel.iframe || !panel.iframe.contentWindow) {
          return Promise.resolve({
            ok: false,
            panelId: panel.id,
            provider: panel.providerId,
            reason: 'control-not-found'
          });
        }

        const waiter = createPanelActionResultWaiter({
          target: window,
          panel,
          requestId: sendFocusRequestId,
          action: 'submit',
          timeoutMs: PANEL_SUBMIT_ACTION_RESULT_TIMEOUT_MS
        });

        try {
          postToPanelFrame(panel, {
            type: 'TRIGGER_SEND',
            requestId: sendFocusRequestId,
            providerMode: getPanelProviderMode(panel),
            context: 'multi-panel'
          });
          return waiter.promise;
        } catch (error) {
          console.error(`Error triggering send for ${panel.providerId}:`, error);
          waiter.cancel('injection-error');
          return waiter.promise;
        }
      })
    );

    const normalizedResults = normalizePanelResults(settledResults, effectivePanels);
    const summary = summarizeSubmitResults(effectivePanels, normalizedResults);

    for (const panelId of summary.succeededPanelIds) {
      readyToSubmitPanelIds.delete(panelId);
      submittedPanelIds.add(panelId);
    }

    // Count at most once per pending-submit fill cycle (never on empty-input triggers).
    const shouldCountForRating =
      fromPendingSubmit &&
      summary.successfulCount > 0 &&
      !pendingSubmitCycleRatingRecorded;
    if (shouldCountForRating) {
      pendingSubmitCycleRatingRecorded = true;
      recordSendForRatingPrompt();
    }

    if (readyToSubmitPanelIds.size === 0 && failedFillPanelIds.size === 0) {
      submittedPanelIds = new Set();
      fillOutcomeState = null;
      pendingSubmitCycleRatingRecorded = false;
    }
    updateActionButtons();

    if (summary.failedCount === 0) {
      setSendStatus(
        `Sent to ${summary.successfulCount} AI${summary.successfulCount > 1 ? 's' : ''}`,
        'send-status success',
        { durationMs: 3000 }
      );
    } else if (summary.successfulCount > 0) {
      setSendStatus(
        `Sent to ${summary.successfulCount}/${summary.totalCount}; ${summary.failedCount} failed`,
        'send-status partial',
        { durationMs: 3000 }
      );
    } else {
      setSendStatus(
        `Submit failed: ${summary.failedCount}/${summary.totalCount} panels failed`,
        'send-status error',
        { durationMs: 3000 }
      );
    }

    if (summary.failedCount > 0) {
      const failedPanels = effectivePanels
        .filter(panel => summary.failedPanelIds.has(panel.id))
        .map(panel => `${panel.providerId}:${summary.failedReasons.get(panel.id) || 'injection-error'}`);
      console.warn(`[Multi-Panel] Submit failed for panels: ${failedPanels.join(', ')}`);
    }
  } catch (error) {
    console.error('Error in triggerSendButtons:', error);
    setSendStatus('Error occurred', 'send-status error', { durationMs: 3000 });
  } finally {
    // Always re-enable buttons
    sendBtn.disabled = false;
    fillBtn.disabled = false;
  }
}

// ===== Panel Fit =====
function updatePanelFit(panel) {
  const container = panel.iframe?.parentElement;
  if (!container) {
    return;
  }
  panel.fit = updatePanelFitState(panel.fit || createPanelFitState(), {
    available: container.clientWidth,
    needed: panel.pageNeededWidth || 0,
    now: performance.now()
  });
  applyPanelFitScale(panel.iframe, getPanelFitScale(panel.fit));
}

// ===== Layout Management =====
function setLayout(layout) {
  if (!LAYOUT_PANEL_COUNTS[layout]) return;

  hasUncommittedPerPagePreview = false;

  if (maximizedPanelId) {
    restoreMaximizedPanel();
  }

  currentLayout = layout;

  const panelGrid = document.getElementById('panel-grid');
  panelGrid.className = `layout-${layout}`;

  // Update layout button active states
  document.querySelectorAll('.layout-option').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.layout === layout);
  });
  syncLayoutModalPerPageControl();

  // Adjust panel count if needed
  const targetCount = LAYOUT_PANEL_COUNTS[layout];
  adjustPanelCount(targetCount);

  // Save layout
  saveProviderConfiguration();

  // Close modal
  closeLayoutModal();
}

async function adjustPanelCount(targetCount) {
  const enabledProviders = await getEnabledProviders();
  const maxAllowedCount = Math.min(targetCount, MAX_PANELS, enabledProviders.length);

  // Remove excess panels
  while (panels.length > maxAllowedCount) {
    const panel = panels[panels.length - 1];
    removePanel(panel.id);
  }

  // Add missing panels
  while (panels.length < maxAllowedCount) {
    // Find a provider not already in use
    const usedProviders = panels.map(p => p.providerId);
    const availableProvider = enabledProviders.find(p => !usedProviders.includes(p.id));

    if (availableProvider) {
      await addPanel(availableProvider.id);
    }
  }
}

// ===== Prompt Library =====
let currentPromptFilter = 'recent'; // 'recent', 'favorites', 'all'
let currentCategoryFilter = '';
let selectedPromptForVariables = null;

async function loadPromptLibrary() {
  await loadCategoryFilter();
  await renderPromptList();
}

async function loadCategoryFilter() {
  const categorySelect = document.getElementById('prompt-category-filter');
  if (!categorySelect) return;

  try {
    const prompts = await getAllPrompts();
    const categories = [...new Set(prompts.map(p => p.category).filter(Boolean))];

    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = 'All Categories';
    const categoryOptions = categories.map((cat) => {
      const option = document.createElement('option');
      option.value = cat;
      option.textContent = cat;
      return option;
    });
    categorySelect.replaceChildren(allOption, ...categoryOptions);
  } catch (error) {
    console.error('Error loading categories:', error);
  }
}

async function renderPromptList(searchQuery = '') {
  const promptList = document.getElementById('prompt-list-modal');

  try {
    let prompts;

    if (searchQuery) {
      prompts = await searchPrompts(searchQuery);
    } else if (currentPromptFilter === 'recent') {
      prompts = await getRecentlyUsedPrompts(20);
      // If no recent prompts, fall back to all
      if (prompts.length === 0) {
        prompts = await getAllPrompts();
      }
    } else if (currentPromptFilter === 'favorites') {
      prompts = await getFavoritePrompts();
    } else {
      prompts = await getAllPrompts();
    }

    // Apply category filter
    if (currentCategoryFilter) {
      prompts = prompts.filter(p => p.category === currentCategoryFilter);
    }

    if (prompts.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'prompt-empty';
      const iconEl = createIconElement('<span class="material-symbols-outlined">auto_awesome</span>');
      const msgEl = document.createElement('p');
      msgEl.textContent = searchQuery ? 'No matching prompts' : 'No prompts available';
      emptyEl.append(iconEl, msgEl);
      promptList.replaceChildren(emptyEl);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const prompt of prompts.slice(0, 30)) {
      const itemEl = document.createElement('div');
      itemEl.className = 'prompt-item-modal';
      itemEl.dataset.id = String(prompt.id);

      if (prompt.isFavorite) {
        const favEl = document.createElement('div');
        favEl.className = 'prompt-item-favorite';
        favEl.appendChild(createIconElement('<span class="material-symbols-outlined filled">star</span>'));
        itemEl.appendChild(favEl);
      }

      const titleEl = document.createElement('div');
      titleEl.className = 'prompt-item-modal-title';
      titleEl.textContent = prompt.title;
      itemEl.appendChild(titleEl);

      const previewEl = document.createElement('div');
      previewEl.className = 'prompt-item-modal-preview';
      previewEl.textContent =
        prompt.content.substring(0, 150) + (prompt.content.length > 150 ? '...' : '');
      itemEl.appendChild(previewEl);

      const metaRowEl = document.createElement('div');
      metaRowEl.className = 'prompt-item-meta-row';
      if (prompt.category) {
        const categoryEl = document.createElement('span');
        categoryEl.className = 'prompt-item-category';
        categoryEl.textContent = prompt.category;
        metaRowEl.appendChild(categoryEl);
      }
      if (prompt.variables && prompt.variables.length > 0) {
        const varsEl = document.createElement('div');
        varsEl.className = 'prompt-item-variables';
        for (const v of prompt.variables.slice(0, 3)) {
          const tagEl = document.createElement('span');
          tagEl.className = 'prompt-variable-tag';
          tagEl.textContent = `{${v}}`;
          varsEl.appendChild(tagEl);
        }
        if (prompt.variables.length > 3) {
          const moreEl = document.createElement('span');
          moreEl.className = 'prompt-variable-tag';
          moreEl.textContent = `+${prompt.variables.length - 3}`;
          varsEl.appendChild(moreEl);
        }
        metaRowEl.appendChild(varsEl);
      }
      itemEl.appendChild(metaRowEl);

      itemEl.addEventListener('click', async () => {
        await selectPrompt(prompt);
      });
      itemEl.addEventListener('dblclick', async () => {
        openPromptEditor(prompt.id);
      });

      fragment.appendChild(itemEl);
    }
    promptList.replaceChildren(fragment);
  } catch (error) {
    console.error('Error loading prompts:', error);
    const errorEl = document.createElement('div');
    errorEl.className = 'prompt-empty';
    errorEl.textContent = 'Failed to load prompts';
    promptList.replaceChildren(errorEl);
  }
}

async function selectPrompt(prompt) {
  // Record usage
  try {
    await recordPromptUsage(prompt.id);
  } catch (error) {
    console.error('Error recording prompt usage:', error);
  }

  // Check if prompt has variables
  if (prompt.variables && prompt.variables.length > 0) {
    selectedPromptForVariables = prompt;
    showVariableModal(prompt);
  } else {
    applyPromptToInput(prompt.content);
    closePromptModal();
  }
}

function showVariableModal(prompt) {
  const modal = document.getElementById('variable-modal');
  const inputsContainer = document.getElementById('variable-inputs');

  const fragment = document.createDocumentFragment();
  for (const variable of prompt.variables) {
    const groupEl = document.createElement('div');
    groupEl.className = 'variable-input-group';
    const labelEl = document.createElement('label');
    const inputId = `var-${variable}`;
    labelEl.htmlFor = inputId;
    labelEl.textContent = variable;
    const inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.id = inputId;
    inputEl.dataset.variable = variable;
    inputEl.placeholder = `Enter value for ${variable}`;
    groupEl.append(labelEl, inputEl);
    fragment.appendChild(groupEl);
  }
  inputsContainer.replaceChildren(fragment);

  modal.style.display = 'flex';

  // Focus first input
  const firstInput = inputsContainer.querySelector('input');
  if (firstInput) {
    setTimeout(() => firstInput.focus(), 100);
  }
}

function applyVariables() {
  if (!selectedPromptForVariables) return;

  let content = selectedPromptForVariables.content;
  const inputs = document.querySelectorAll('#variable-inputs input');

  inputs.forEach(input => {
    const variable = input.dataset.variable;
    const value = input.value || `{${variable}}`;
    // Replace all occurrences of {variable}
    const regex = new RegExp(`\\{${variable}\\}`, 'g');
    content = content.replace(regex, value);
  });

  applyPromptToInput(content);
  closeVariableModal();
  closePromptModal();
  selectedPromptForVariables = null;
}

function applyPromptToInput(content) {
  const input = document.getElementById('unified-input');
  input.value = content;
  resetFillRetryState();
  resizeTextarea();
  input.focus();
}

function closeVariableModal() {
  document.getElementById('variable-modal').style.display = 'none';
  selectedPromptForVariables = null;
}

async function searchPromptLibrary(query) {
  await renderPromptList(query);
}

// ===== Event Listeners =====
function setupEventListeners() {
  const layoutBtn = document.getElementById('layout-btn');
  if (!layoutBtn) return;

  // Layout button
  layoutBtn.addEventListener('click', openLayoutModal);
  document.getElementById('close-layout-modal')?.addEventListener('click', closeLayoutModal);

  // Layout options
  document.querySelectorAll('.layout-option').forEach(btn => {
    btn.addEventListener('click', () => setLayout(btn.dataset.layout));
  });

  // Panels per page control inside Layout modal
  const layoutPerPageSlider = document.getElementById('layout-panels-per-page-slider');
  const layoutPerPageResetBtn = document.getElementById('layout-panels-per-page-reset');
  if (layoutPerPageSlider) {
    layoutPerPageSlider.addEventListener('input', () => {
      const previewValue = sliderValueToPanelsPerPage(layoutPerPageSlider.value, currentLayout);
      hasUncommittedPerPagePreview = true;
      panelResizeController?.previewPanelsPerPage?.(previewValue, currentLayout);
      renderLayoutModalPerPageState(previewValue);
    });

    layoutPerPageSlider.addEventListener('change', () => {
      const committedValue = sliderValueToPanelsPerPage(layoutPerPageSlider.value, currentLayout);
      hasUncommittedPerPagePreview = false;
      if (committedValue === layoutModalInitialPerPage) {
        panelResizeController?.previewPanelsPerPage?.(layoutModalInitialPerPage, currentLayout);
      } else {
        panelResizeController?.setPanelsPerPage?.(committedValue, currentLayout);
        layoutModalInitialPerPage = committedValue;
      }
      syncLayoutModalPerPageControl();
    });
  }
  if (layoutPerPageResetBtn) {
    layoutPerPageResetBtn.addEventListener('click', () => {
      hasUncommittedPerPagePreview = false;
      layoutModalInitialPerPage = null;
      panelResizeController?.resetLayoutColumns?.(currentLayout);
      syncLayoutModalPerPageControl();
    });
  }

  // Add panel button
  const addPanelBtn = document.getElementById('add-panel-btn');
  if (addPanelBtn) {
    addPanelBtn.setAttribute('aria-haspopup', 'menu');
    addPanelBtn.setAttribute('aria-expanded', 'false');
    addPanelBtn.addEventListener('click', showAddPanelMenu);
    addPanelBtn.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' && !document.querySelector('.add-panel-menu')) {
        event.preventDefault();
        showAddPanelMenu();
      }
    });
  }

  // Toggle toolbar button and expand bar
  document.getElementById('toggle-toolbar-btn').addEventListener('click', toggleToolbar);
  document.getElementById('toolbar-expand-bar').addEventListener('click', toggleToolbar);

  // New Chat button
  const newChatBtn = document.getElementById('new-chat-btn');
  const preserveNewChatButtonFocus = (event) => {
    event.preventDefault();
  };
  newChatBtn.addEventListener('pointerdown', preserveNewChatButtonFocus);
  newChatBtn.addEventListener('mousedown', preserveNewChatButtonFocus);
  newChatBtn.addEventListener('click', newChatAllProviders);

  // Temporary Chat button
  const temporaryChatBtn = document.getElementById('temporary-chat-btn');
  const preserveTemporaryChatButtonFocus = (event) => {
    event.preventDefault();
  };
  temporaryChatBtn.addEventListener('pointerdown', preserveTemporaryChatButtonFocus);
  temporaryChatBtn.addEventListener('mousedown', preserveTemporaryChatButtonFocus);
  temporaryChatBtn.addEventListener('click', temporaryChatAllProviders);

  // Settings button
  document.getElementById('settings-btn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Toggle open mode button
  const toggleModeBtn = document.getElementById('toggle-open-mode-btn');
  if (toggleModeBtn) {
    toggleModeBtn.addEventListener('click', toggleOpenMode);
  }

  // Prompt library button
  document.getElementById('prompt-library-btn').addEventListener('click', openPromptModal);
  document.getElementById('close-prompt-modal').addEventListener('click', closePromptModal);

  // Unified attachment upload button (images + documents)
  const imageUploadBtn = document.getElementById('image-upload-btn');
  const imageFileInput = document.getElementById('image-file-input');
  const inputWrapper = document.querySelector('.input-wrapper');

  imageUploadBtn.addEventListener('click', () => {
    imageFileInput.click();
  });

  imageFileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      await addAttachment(file);
    }
    // Clear input to allow re-uploading the same file
    e.target.value = '';
  });

  // Drag and drop support (mixed images + documents)
  inputWrapper.addEventListener('dragover', (e) => {
    e.preventDefault();
    inputWrapper.classList.add('drag-over');
  });

  inputWrapper.addEventListener('dragleave', (e) => {
    e.preventDefault();
    inputWrapper.classList.remove('drag-over');
  });

  inputWrapper.addEventListener('drop', async (e) => {
    e.preventDefault();
    inputWrapper.classList.remove('drag-over');

    const files = Array.from(e.dataTransfer?.files || []);
    for (const file of files) {
      await addAttachment(file);
    }
  });

  // Prompt search
  const promptSearch = document.getElementById('prompt-search');
  let searchTimeout;
  promptSearch.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const query = e.target.value.trim();
      if (query) {
        searchPromptLibrary(query);
      } else {
        renderPromptList();
      }
    }, 300);
  });

  // Prompt category filter
  const categoryFilter = document.getElementById('prompt-category-filter');
  if (categoryFilter) {
    categoryFilter.addEventListener('change', (e) => {
      currentCategoryFilter = e.target.value;
      renderPromptList();
    });
  }

  // Prompt filter buttons
  const favoritesBtn = document.getElementById('prompt-favorites-btn');
  if (favoritesBtn) {
    favoritesBtn.addEventListener('click', () => {
      currentPromptFilter = currentPromptFilter === 'favorites' ? 'all' : 'favorites';
      favoritesBtn.classList.toggle('active', currentPromptFilter === 'favorites');
      document.getElementById('prompt-recent-btn')?.classList.remove('active');
      renderPromptList();
    });
  }

  const recentBtn = document.getElementById('prompt-recent-btn');
  if (recentBtn) {
    recentBtn.addEventListener('click', () => {
      currentPromptFilter = currentPromptFilter === 'recent' ? 'all' : 'recent';
      recentBtn.classList.toggle('active', currentPromptFilter === 'recent');
      document.getElementById('prompt-favorites-btn')?.classList.remove('active');
      renderPromptList();
    });
  }

  // Variable modal
  document.getElementById('close-variable-modal')?.addEventListener('click', closeVariableModal);
  document.getElementById('cancel-variable-btn')?.addEventListener('click', closeVariableModal);
  document.getElementById('apply-variable-btn')?.addEventListener('click', applyVariables);

  // Variable modal outside click
  document.getElementById('variable-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'variable-modal') {
      closeVariableModal();
    }
  });

  // Clear All button
  document.getElementById('clear-all-btn').addEventListener('click', () => {
    clearAllInputs();
  });

  // Fill Input Boxes button (no auto-send)
  document.getElementById('fill-input-btn').addEventListener('click', () => {
    const input = document.getElementById('unified-input');
    broadcastMessage(input.value, false);
  });

  const sendAllBtn = document.getElementById('send-all-btn');
  const preserveSendAllButtonFocus = (event) => {
    event.preventDefault();
  };

  sendAllBtn.addEventListener('pointerdown', preserveSendAllButtonFocus);
  sendAllBtn.addEventListener('mousedown', preserveSendAllButtonFocus);

  // Send All button (fill + auto-send)
  sendAllBtn.addEventListener('click', () => {
    const input = document.getElementById('unified-input');
    broadcastMessage(input.value, true);
  });

  // Input textarea
  const inputTextarea = document.getElementById('unified-input');
  let isInputComposing = false;
  inputTextarea.addEventListener('input', () => {
    resetFillRetryState();
    resizeTextarea();
  });
  inputTextarea.addEventListener('compositionstart', () => {
    isInputComposing = true;
  });
  inputTextarea.addEventListener('compositionend', () => {
    isInputComposing = false;
  });
  inputTextarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (isInputComposing || e.isComposing) {
        return;
      }
      e.preventDefault();
      broadcastMessage(inputTextarea.value);
    }
  });

  // Paste attachment support (images + copied documents from file manager; plain text unaffected)
  inputTextarea.addEventListener('paste', async (e) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) {
      return;
    }
    const pastedFiles = [];
    const seen = new Set();
    const pushUnique = (file) => {
      if (!file) return;
      const key = `${file.name}:${file.size}:${file.type}`;
      if (!seen.has(key)) {
        seen.add(key);
        pastedFiles.push(file);
      }
    };

    for (const item of Array.from(clipboardData.items || [])) {
      if (item.kind === 'file') {
        pushUnique(item.getAsFile());
      }
    }
    for (const file of Array.from(clipboardData.files || [])) {
      pushUnique(file);
    }

    if (pastedFiles.length === 0) {
      return;
    }

    e.preventDefault();
    for (const file of pastedFiles) {
      await addAttachment(file);
    }
  });

  // Prevent iframes from stealing focus from unified input during page load.
  // Also active during post-send and post-new-chat restore windows.
  inputTextarea.addEventListener('blur', () => {
    if (shouldPreserveUnifiedInputFocus()) {
      focusUnifiedInput();
    }
  });

  const cancelNewChatFocusRestoreOnUserIntent = (event) => {
    if (!isRestoringFocusAfterNewChat) {
      return;
    }

    if (isUnifiedInputOrNewChatControl(event.target)) {
      return;
    }

    cancelUnifiedInputFocusRestore();
  };

  document.addEventListener('pointerdown', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('mousedown', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('click', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('focusin', cancelNewChatFocusRestoreOnUserIntent, true);
  document.addEventListener('keydown', cancelNewChatFocusRestoreOnUserIntent, true);

  const cancelSendFocusRestoreOnUserIntent = (event) => {
    if (!isRestoringFocusAfterSend) {
      return;
    }

    if (isUnifiedInputOrSendControl(event.target)) {
      return;
    }

    cancelUnifiedInputFocusRestoreAfterSend();
  };

  document.addEventListener('pointerdown', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('mousedown', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('click', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('focusin', cancelSendFocusRestoreOnUserIntent, true);
  document.addEventListener('keydown', cancelSendFocusRestoreOnUserIntent, true);
  window.addEventListener('message', handleProviderStatusMessage);

  // Layout modal outside click
  document.getElementById('layout-modal').addEventListener('click', (e) => {
    if (e.target.id === 'layout-modal') {
      closeLayoutModal();
    }
  });

  // Prompt modal outside click
  document.getElementById('prompt-modal').addEventListener('click', (e) => {
    if (e.target.id === 'prompt-modal') {
      closePromptModal();
    }
  });

  // Prompt Editor Modal
  document.getElementById('close-prompt-editor')?.addEventListener('click', closePromptEditor);
  document.getElementById('cancel-prompt-editor')?.addEventListener('click', closePromptEditor);
  document.getElementById('save-prompt-btn')?.addEventListener('click', savePromptFromEditor);
  document.getElementById('delete-prompt-btn')?.addEventListener('click', deletePromptFromEditor);
  
  // New Prompt button
  document.getElementById('new-prompt-btn')?.addEventListener('click', () => openPromptEditor());

  // Prompt Editor Modal outside click
  document.getElementById('prompt-editor-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'prompt-editor-modal') {
      closePromptEditor();
    }
  });

  // Restore single-panel maximize overlay on Escape when no modal or dropdown menu is open
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    if (!maximizedPanelId || isAnyModalOrMenuOpen()) {
      return;
    }
    event.preventDefault();
    restoreMaximizedPanel();
  });

  // Mouse-wheel horizontal navigation on #panel-grid scrollbar / chrome and .panel-header bars
  setupPanelGridWheelNavigation(document.getElementById('panel-grid'));
}

// ===== Panel Grid Horizontal Wheel Navigation (Issue #173) =====
const PANEL_GRID_WHEEL_QUIET_GAP_MS = 120;
const PANEL_GRID_WHEEL_DISCRETE_STEP_INTERVAL_MS = 140;
const PANEL_GRID_WHEEL_DISCRETE_MIN_DELTA_PX = 80;
const PANEL_GRID_WHEEL_DISCRETE_PEAK_RATIO = 0.9;
const PANEL_GRID_WHEEL_REVERSE_DEBOUNCE_MS = 40;
const PANEL_GRID_WHEEL_IMPULSE_RATIO = 1.5;
const PANEL_GRID_WHEEL_IMPULSE_DELTA_PX = 15;
const PANEL_GRID_WHEEL_HORIZONTAL_COOLDOWN_MS = 220;
const PANEL_GRID_PENDING_TARGET_ARRIVAL_PX = 4;
const PANEL_GRID_PENDING_TARGET_TIMEOUT_MS = 1500;
const PANEL_GRID_SNAP_TOLERANCE_PX = 8;

function getNormalizedWheelAbsDeltaY(event) {
  const raw = Math.abs(event?.deltaY || 0);
  if (event?.deltaMode === 1) {
    return raw * 40;
  }
  if (event?.deltaMode === 2) {
    return raw * 400;
  }
  return raw;
}

function getPanelGridLayoutSignature(panelGrid) {
  return `${panelGrid.className}|${panelGrid.clientWidth}|${panelGrid.scrollWidth}`;
}

function isVerticallyScrollableAncestor(element, stopAt) {
  let current = element;
  while (
    current &&
    current !== stopAt &&
    current !== document.body &&
    current !== document.documentElement
  ) {
    if (current.scrollHeight > current.clientHeight + 1) {
      const overflowY = typeof getComputedStyle === 'function'
        ? getComputedStyle(current).overflowY
        : '';
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
        return true;
      }
    }
    current = current.parentElement;
  }
  return false;
}

export function isPanelGridWheelTarget(panelGrid, rawTarget) {
  if (!panelGrid || !rawTarget) {
    return false;
  }
  const target = rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
  if (!target || typeof target.closest !== 'function') {
    return false;
  }
  if (target !== panelGrid && !panelGrid.contains(target)) {
    return false;
  }
  if (target.closest(
    '#input-bar, #input-section, .modal, .add-panel-menu, .provider-switcher-menu, [role="menu"], select, textarea, input'
  )) {
    return false;
  }
  if (isVerticallyScrollableAncestor(target, panelGrid)) {
    return false;
  }
  if (target === panelGrid) {
    return true;
  }
  if (target.closest('.panel-resize-handles')) {
    return true;
  }
  if (target.closest('.panel-header')) {
    return true;
  }
  return false;
}

export function computePanelGridSnapTargets(panelGrid) {
  if (!panelGrid) {
    return [0];
  }
  const maxScrollLeft = Math.max(0, Math.round(panelGrid.scrollWidth - panelGrid.clientWidth));
  if (maxScrollLeft <= 1) {
    return [0];
  }

  const style = typeof getComputedStyle === 'function' ? getComputedStyle(panelGrid) : null;
  const scrollPaddingLeft = parseFloat(style?.scrollPaddingLeft) || 0;
  const paddingLeft = parseFloat(style?.paddingLeft) || 0;
  const gridRect = typeof panelGrid.getBoundingClientRect === 'function'
    ? panelGrid.getBoundingClientRect()
    : { left: 0 };
  const currentScrollLeft = panelGrid.scrollLeft || 0;

  const items = Array.from(panelGrid.querySelectorAll(':scope > .panel-item')).filter((el) => {
    if (el.hidden) {
      return false;
    }
    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    if (rect && rect.width > 0) {
      return true;
    }
    return (el.offsetWidth || 0) > 0;
  });

  const rawTargets = [0];
  items.forEach((el, index) => {
    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    const itemLeft = rect && rect.width > 0
      ? rect.left - gridRect.left + currentScrollLeft
      : (el.offsetLeft || 0);
    const adjusted = Math.round(itemLeft - scrollPaddingLeft);
    const normalized = index === 0 && adjusted <= paddingLeft + 2 ? 0 : adjusted;
    const clamped = Math.max(0, Math.min(maxScrollLeft, normalized));
    rawTargets.push(clamped);
  });
  rawTargets.push(maxScrollLeft);

  rawTargets.sort((a, b) => a - b);
  const targets = [];
  for (const pos of rawTargets) {
    if (targets.length === 0 || pos - targets[targets.length - 1] > PANEL_GRID_SNAP_TOLERANCE_PX) {
      targets.push(pos);
    } else if (pos === maxScrollLeft) {
      targets[targets.length - 1] = maxScrollLeft;
    }
  }
  return targets;
}

export function resolveNextPanelGridScrollTarget(currentScrollLeft, direction, snapTargets) {
  if (!Array.isArray(snapTargets) || snapTargets.length === 0 || direction === 0) {
    return null;
  }
  if (direction > 0) {
    for (const target of snapTargets) {
      if (target > currentScrollLeft + PANEL_GRID_SNAP_TOLERANCE_PX) {
        return target;
      }
    }
    return null;
  }
  for (let i = snapTargets.length - 1; i >= 0; i -= 1) {
    if (snapTargets[i] < currentScrollLeft - PANEL_GRID_SNAP_TOLERANCE_PX) {
      return snapTargets[i];
    }
  }
  return null;
}

export function createPanelGridWheelHandler(panelGrid, {
  quietGapMs = PANEL_GRID_WHEEL_QUIET_GAP_MS,
  discreteStepIntervalMs = PANEL_GRID_WHEEL_DISCRETE_STEP_INTERVAL_MS,
  reverseDebounceMs = PANEL_GRID_WHEEL_REVERSE_DEBOUNCE_MS,
  horizontalCooldownMs = PANEL_GRID_WHEEL_HORIZONTAL_COOLDOWN_MS,
  pendingTargetTimeoutMs = PANEL_GRID_PENDING_TARGET_TIMEOUT_MS,
  now,
  isOverlayOpen = () => isAnyModalOrMenuOpen()
} = {}) {
  let gestureActive = false;
  let gestureDirection = 0;
  let gestureStepAt = -Infinity;
  let gesturePeakAbsDelta = 0;
  let gestureHasDecayed = false;
  let lastWheelAt = -Infinity;
  let lastWheelAbsDelta = 0;
  let prevWheelAbsDelta = 0;
  let lastHorizontalWheelAt = -Infinity;

  let pendingTarget = null;
  let pendingTargetFrom = 0;
  let pendingTargetAt = -Infinity;
  let pendingTargetLayoutSignature = '';

  const resolveTimestamp = (event) => {
    if (typeof now === 'function') {
      return now(event);
    }
    if (Number.isFinite(event?.timeStamp) && event.timeStamp > 0) {
      return event.timeStamp;
    }
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  };

  const clearPendingTarget = () => {
    pendingTarget = null;
    pendingTargetAt = -Infinity;
    pendingTargetLayoutSignature = '';
  };

  const resetGesture = () => {
    gestureActive = false;
    gestureDirection = 0;
    gesturePeakAbsDelta = 0;
    gestureHasDecayed = false;
  };

  const recordGesturePacket = (timestamp, absDelta, direction) => {
    lastWheelAt = timestamp;
    prevWheelAbsDelta = lastWheelAbsDelta;
    lastWheelAbsDelta = absDelta;
    if (direction === gestureDirection) {
      if (absDelta > gesturePeakAbsDelta) {
        gesturePeakAbsDelta = absDelta;
      } else if (
        absDelta <= gesturePeakAbsDelta * 0.7 ||
        gesturePeakAbsDelta - absDelta >= 4
      ) {
        gestureHasDecayed = true;
      }
    }
  };

  const onScrollEnd = () => {
    clearPendingTarget();
  };

  const onPointerDown = () => {
    clearPendingTarget();
    resetGesture();
  };

  if (panelGrid && typeof panelGrid.addEventListener === 'function') {
    panelGrid.addEventListener('scrollend', onScrollEnd);
    panelGrid.addEventListener('pointerdown', onPointerDown, { passive: true });
  }

  function handlePanelGridWheel(event) {
    if (!panelGrid || !event || event.defaultPrevented) {
      return false;
    }
    if (panelGrid.classList.contains('has-maximized-panel')) {
      return false;
    }
    if (
      document.body?.classList?.contains('panel-resizing') ||
      document.body?.classList?.contains('panel-reordering')
    ) {
      return false;
    }
    if (isOverlayOpen()) {
      return false;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }

    const timestamp = resolveTimestamp(event);
    const rawDeltaX = Number.isFinite(event.deltaX) ? event.deltaX : 0;
    const rawDeltaY = Number.isFinite(event.deltaY) ? event.deltaY : 0;
    const absDeltaX = Math.abs(rawDeltaX);
    const absRawDeltaY = Math.abs(rawDeltaY);
    const inActiveVerticalGesture = gestureActive && (timestamp - lastWheelAt < quietGapMs);

    if (absDeltaX > 0) {
      // Absorb tiny off-axis horizontal jitter during an active vertical flick
      // (e.g. { deltaX: 1, deltaY: 47 }) so the remaining momentum tail never
      // resets and starts a second gesture.
      if (inActiveVerticalGesture && absRawDeltaY > absDeltaX) {
        const maxScrollLeft = panelGrid.scrollWidth - panelGrid.clientWidth;
        if (maxScrollLeft > 1 && isPanelGridWheelTarget(panelGrid, event.target)) {
          event.preventDefault();
          const direction = rawDeltaY > 0 ? 1 : -1;
          recordGesturePacket(timestamp, getNormalizedWheelAbsDeltaY(event), direction);
          return true;
        }
      }
      lastHorizontalWheelAt = timestamp;
      clearPendingTarget();
      resetGesture();
      return false;
    }
    if (rawDeltaY === 0) {
      return false;
    }
    if (timestamp - lastHorizontalWheelAt < horizontalCooldownMs) {
      return false;
    }
    const maxScrollLeft = panelGrid.scrollWidth - panelGrid.clientWidth;
    if (maxScrollLeft <= 1) {
      return false;
    }
    if (!isPanelGridWheelTarget(panelGrid, event.target)) {
      return false;
    }

    event.preventDefault();

    const direction = rawDeltaY > 0 ? 1 : -1;
    const absDelta = getNormalizedWheelAbsDeltaY(event);
    const gapSinceLastWheel = timestamp - lastWheelAt;
    const elapsedSinceStep = timestamp - gestureStepAt;
    const recentAbsDelta = Math.max(lastWheelAbsDelta, prevWheelAbsDelta);

    let shouldStep = !gestureActive;
    let isSustainedDiscreteRearm = false;
    if (gestureActive) {
      const hasQuietGap = gapSinceLastWheel >= quietGapMs;
      const reversedDirection = direction !== gestureDirection && elapsedSinceStep >= reverseDebounceMs;
      const isDiscreteLineOrPage = event.deltaMode !== 0;
      const isSustainedLargeNotch = (
        !gestureHasDecayed &&
        absDelta >= PANEL_GRID_WHEEL_DISCRETE_MIN_DELTA_PX &&
        absDelta >= gesturePeakAbsDelta * PANEL_GRID_WHEEL_DISCRETE_PEAK_RATIO
      );
      isSustainedDiscreteRearm = (
        direction === gestureDirection &&
        elapsedSinceStep >= discreteStepIntervalMs &&
        (isDiscreteLineOrPage || isSustainedLargeNotch)
      );
      const coalescingFactor = event.deltaMode === 0 && gapSinceLastWheel > 20
        ? gapSinceLastWheel / 20
        : 1;
      const effectiveImpulseDelta = absDelta / coalescingFactor;
      const hasFreshImpulseAfterDecay = (
        direction === gestureDirection &&
        gestureHasDecayed &&
        elapsedSinceStep >= quietGapMs &&
        effectiveImpulseDelta >= Math.max(
          recentAbsDelta * PANEL_GRID_WHEEL_IMPULSE_RATIO,
          recentAbsDelta + PANEL_GRID_WHEEL_IMPULSE_DELTA_PX
        )
      );
      shouldStep = hasQuietGap || reversedDirection || isSustainedDiscreteRearm || hasFreshImpulseAfterDecay;
    }

    if (!shouldStep) {
      recordGesturePacket(timestamp, absDelta, direction);
      return true;
    }

    lastWheelAt = timestamp;
    prevWheelAbsDelta = lastWheelAbsDelta;
    lastWheelAbsDelta = absDelta;

    gestureActive = true;
    gestureDirection = direction;
    gestureStepAt = timestamp;
    gesturePeakAbsDelta = isSustainedDiscreteRearm
      ? Math.max(gesturePeakAbsDelta, absDelta)
      : absDelta;
    gestureHasDecayed = false;

    const currentScrollLeft = Math.round(panelGrid.scrollLeft || 0);
    const currentLayoutSignature = getPanelGridLayoutSignature(panelGrid);
    if (pendingTarget !== null) {
      const expired = (timestamp - pendingTargetAt) >= pendingTargetTimeoutMs;
      const arrived = Math.abs(currentScrollLeft - pendingTarget) <= PANEL_GRID_PENDING_TARGET_ARRIVAL_PX;
      const layoutChanged = currentLayoutSignature !== pendingTargetLayoutSignature;
      const minBound = Math.min(pendingTargetFrom, pendingTarget) - PANEL_GRID_SNAP_TOLERANCE_PX;
      const maxBound = Math.max(pendingTargetFrom, pendingTarget) + PANEL_GRID_SNAP_TOLERANCE_PX;
      const outOfRange = currentScrollLeft < minBound || currentScrollLeft > maxBound;
      if (expired || arrived || layoutChanged || outOfRange) {
        clearPendingTarget();
      }
    }
    const baseScrollLeft = pendingTarget !== null ? pendingTarget : currentScrollLeft;

    const snapTargets = computePanelGridSnapTargets(panelGrid);
    const nextTarget = resolveNextPanelGridScrollTarget(baseScrollLeft, direction, snapTargets);
    if (nextTarget === null) {
      return true;
    }

    pendingTarget = nextTarget;
    pendingTargetFrom = currentScrollLeft;
    pendingTargetAt = timestamp;
    pendingTargetLayoutSignature = currentLayoutSignature;

    const prefersReducedMotion = typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof panelGrid.scrollTo === 'function') {
      panelGrid.scrollTo({
        left: nextTarget,
        behavior: prefersReducedMotion ? 'auto' : 'smooth'
      });
    } else {
      panelGrid.scrollLeft = nextTarget;
    }
    return true;
  }

  handlePanelGridWheel.dispose = () => {
    if (panelGrid && typeof panelGrid.removeEventListener === 'function') {
      panelGrid.removeEventListener('scrollend', onScrollEnd);
      panelGrid.removeEventListener('pointerdown', onPointerDown);
    }
    clearPendingTarget();
    resetGesture();
  };

  return handlePanelGridWheel;
}

function setupPanelGridWheelNavigation(panelGrid) {
  if (!panelGrid || panelGrid.dataset.wheelNavBound === 'true') {
    return;
  }
  panelGrid.dataset.wheelNavBound = 'true';
  panelGrid.addEventListener('wheel', createPanelGridWheelHandler(panelGrid), { passive: false });
}

function resizeTextarea() {
  const textarea = document.getElementById('unified-input');
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
}

// ===== Modal Functions =====
function renderLayoutModalPerPageState(previewValue) {
  const section = document.getElementById('layout-per-page-section');
  const slider = document.getElementById('layout-panels-per-page-slider');
  const valueEl = document.getElementById('layout-panels-per-page-value');
  const maxEl = document.getElementById('layout-panels-per-page-max');
  const layoutBadge = document.getElementById('layout-per-page-layout-badge');
  const resetBtn = document.getElementById('layout-panels-per-page-reset');
  const hintEl = document.getElementById('layout-per-page-hint');
  if (!section || !slider || !valueEl) {
    return;
  }

  const maxCols = getRowLayoutColumns(currentLayout);
  const supported = maxCols !== null;
  const effectiveValue = supported ? previewValue : null;
  const hasCustomWeights = Boolean(panelResizeController?.hasCustomWeights?.(currentLayout));
  const formattedValue = formatPanelsPerPageValue(effectiveValue, t);

  if (layoutBadge) {
    layoutBadge.textContent = currentLayout;
  }
  section.classList.toggle('is-disabled', !supported);
  if (hintEl) {
    hintEl.hidden = supported;
  }
  slider.disabled = !supported;
  slider.max = String(maxCols || 1);
  slider.value = supported ? panelsPerPageToSliderValue(effectiveValue) : '0';
  slider.setAttribute('aria-valuetext', formattedValue);

  if (maxEl) {
    maxEl.textContent = String(maxCols || 1);
  }
  valueEl.textContent = formattedValue;
  valueEl.classList.toggle('is-custom', Boolean(supported && effectiveValue !== null));

  if (resetBtn) {
    const isCleanAuto = !supported || (effectiveValue === null && !hasCustomWeights);
    resetBtn.disabled = !supported;
    resetBtn.classList.toggle('active', Boolean(supported && isCleanAuto));
    resetBtn.setAttribute('aria-pressed', supported && isCleanAuto ? 'true' : 'false');
  }
}

function syncLayoutModalPerPageControl() {
  const perPage = panelResizeController?.getPanelsPerPage?.(currentLayout) ?? null;
  renderLayoutModalPerPageState(perPage);
}

function openLayoutModal() {
  const modal = document.getElementById('layout-modal');
  modal.style.display = 'flex';
  hasUncommittedPerPagePreview = false;
  layoutModalInitialPerPage = panelResizeController?.getPanelsPerPage?.(currentLayout) ?? null;

  // Mark current layout as active
  document.querySelectorAll('.layout-option').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.layout === currentLayout);
  });
  syncLayoutModalPerPageControl();
}

function closeLayoutModal() {
  if (hasUncommittedPerPagePreview) {
    const slider = document.getElementById('layout-panels-per-page-slider');
    hasUncommittedPerPagePreview = false;
    if (slider && !slider.disabled) {
      const committedValue = sliderValueToPanelsPerPage(slider.value, currentLayout);
      if (committedValue === layoutModalInitialPerPage) {
        panelResizeController?.previewPanelsPerPage?.(layoutModalInitialPerPage, currentLayout);
      } else {
        panelResizeController?.setPanelsPerPage?.(committedValue, currentLayout);
        layoutModalInitialPerPage = committedValue;
      }
    }
  }
  document.getElementById('layout-modal').style.display = 'none';
}

function openPromptModal() {
  const modal = document.getElementById('prompt-modal');
  modal.style.display = 'flex';
  loadPromptLibrary();
}

function closePromptModal() {
  document.getElementById('prompt-modal').style.display = 'none';
  document.getElementById('prompt-search').value = '';
  // Reset filters to show all prompts on next open
  currentPromptFilter = 'all';
  currentCategoryFilter = '';
}

// ===== Provider Switcher =====
const OPTIONS_PAGE_PATH = 'options/options.html';
const CUSTOM_PROVIDER_SETTINGS_HASH = '#custom-provider-card';

function isOptionsPageUrl(candidateUrl, optionsBaseUrl) {
  return (
    typeof candidateUrl === 'string' &&
    (candidateUrl === optionsBaseUrl ||
      candidateUrl.startsWith(`${optionsBaseUrl}#`) ||
      candidateUrl.startsWith(`${optionsBaseUrl}?`))
  );
}

export async function openCustomProviderSettings() {
  const optionsBaseUrl = typeof chrome?.runtime?.getURL === 'function'
    ? chrome.runtime.getURL(OPTIONS_PAGE_PATH)
    : OPTIONS_PAGE_PATH;
  const targetUrl = `${optionsBaseUrl}${CUSTOM_PROVIDER_SETTINGS_HASH}`;

  if (typeof chrome?.tabs?.update === 'function') {
    let existingTab = null;

    if (typeof chrome?.runtime?.getContexts === 'function') {
      try {
        const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
        const match = Array.isArray(contexts)
          ? contexts.find(
              (ctx) =>
                ctx &&
                ctx.frameId === 0 &&
                typeof ctx.tabId === 'number' &&
                ctx.tabId >= 0 &&
                isOptionsPageUrl(ctx.documentUrl, optionsBaseUrl)
            )
          : null;
        if (match) {
          existingTab = {
            id: match.tabId,
            windowId: typeof match.windowId === 'number' && match.windowId >= 0 ? match.windowId : null
          };
        }
      } catch {
        existingTab = null;
      }
    }

    if (!existingTab && typeof chrome?.tabs?.query === 'function') {
      try {
        const queriedByUrl = await chrome.tabs.query({ url: `${optionsBaseUrl}*` });
        const matchedTab = Array.isArray(queriedByUrl)
          ? queriedByUrl.find(
              (tab) =>
                tab &&
                tab.id != null &&
                (typeof tab.url !== 'string' || isOptionsPageUrl(tab.url, optionsBaseUrl))
            )
          : null;
        if (matchedTab) {
          existingTab = { id: matchedTab.id, windowId: matchedTab.windowId ?? null };
        }
      } catch {
        existingTab = null;
      }
    }

    if (existingTab) {
      try {
        await chrome.tabs.update(existingTab.id, {
          url: targetUrl,
          active: true
        });
        if (existingTab.windowId != null && typeof chrome?.windows?.update === 'function') {
          try {
            await chrome.windows.update(existingTab.windowId, { focused: true });
          } catch {
            // Focusing the browser window is best-effort
          }
        }
        return;
      } catch {
        // Fall back to tabs.create or openOptionsPage below
      }
    }
  }

  if (typeof chrome?.tabs?.create === 'function') {
    const createdTab = await chrome.tabs.create({ url: targetUrl });
    if (createdTab?.windowId != null) {
      await chrome.windows?.update?.(createdTab.windowId, { focused: true }).catch(() => {});
    }
    return;
  }

  if (typeof chrome?.runtime?.openOptionsPage === 'function') {
    await chrome.runtime.openOptionsPage();
  }
}

function appendCustomAiMenuFooter(menu, onDismiss) {
  const divider = document.createElement('div');
  divider.className = 'menu-custom-ai-divider';
  divider.setAttribute('role', 'separator');

  const actionBtn = document.createElement('button');
  actionBtn.type = 'button';
  actionBtn.className = 'menu-custom-ai-action';
  actionBtn.setAttribute('role', 'menuitem');
  actionBtn.setAttribute('tabindex', '-1');

  const iconTemplate = document.createElement('template');
  iconTemplate.innerHTML = '<span class="material-symbols-outlined menu-custom-ai-icon" aria-hidden="true">add</span>';
  const iconEl = iconTemplate.content.firstElementChild;

  const textWrap = document.createElement('span');
  textWrap.className = 'menu-custom-ai-text';

  const labelSpan = document.createElement('span');
  labelSpan.className = 'menu-custom-ai-label';
  labelSpan.textContent = getLocalizedText(
    'menuAddCustomProvider',
    'Add custom AI / More providers…'
  );

  const hintSpan = document.createElement('span');
  hintSpan.className = 'menu-custom-ai-hint';
  hintSpan.textContent = getLocalizedText(
    'menuAddCustomProviderHint',
    'Perplexity, Poe, Ollama, API…'
  );

  textWrap.append(labelSpan, hintSpan);
  actionBtn.append(iconEl, textWrap);
  actionBtn.addEventListener('click', () => {
    onDismiss();
    void openCustomProviderSettings();
  });

  menu.append(divider, actionBtn);
}

function clampMenuHorizontalPosition(menu, anchorLeft) {
  if (typeof window === 'undefined' || !(window.innerWidth > 0)) {
    return;
  }
  const menuRect = menu.getBoundingClientRect();
  if (!(menuRect.width > 0)) {
    return;
  }
  if (anchorLeft + menuRect.width > window.innerWidth - 8) {
    const clampedLeft = Math.max(8, window.innerWidth - menuRect.width - 8);
    menu.style.left = `${clampedLeft}px`;
  }
}

function dismissExistingDropdownMenus(selector) {
  document.querySelectorAll(selector).forEach((existing) => {
    if (typeof existing._dismissMenu === 'function') {
      existing._dismissMenu({ restoreFocus: false });
    } else {
      existing.remove();
    }
  });
}

function bindDropdownMenuKeyboardNavigation(menu, triggerBtn, dismissMenu) {
  menu.setAttribute('role', 'menu');
  if (triggerBtn) {
    triggerBtn.setAttribute('aria-haspopup', 'menu');
    triggerBtn.setAttribute('aria-expanded', 'true');
  }

  const getEnabledMenuItems = () =>
    Array.from(menu.querySelectorAll('[role="menuitem"]')).filter(
      (el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true'
    );

  const focusMenuItem = (target) => {
    if (!target) return;
    target.focus?.({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest' });
  };

  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismissMenu({ restoreFocus: true });
      return;
    }

    if (event.key === 'Tab') {
      dismissMenu({ restoreFocus: false });
      return;
    }

    const items = getEnabledMenuItems();
    if (items.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      focusMenuItem(items[nextIdx]);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const currentIdx = items.indexOf(document.activeElement);
      const prevIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
      focusMenuItem(items[prevIdx]);
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      focusMenuItem(items[0]);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      focusMenuItem(items[items.length - 1]);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      const activeItem = document.activeElement?.closest?.('[role="menuitem"]');
      if (activeItem && menu.contains(activeItem) && items.includes(activeItem)) {
        event.preventDefault();
        event.stopPropagation();
        activeItem.click();
      }
    }
  });

  const initialItems = getEnabledMenuItems();
  focusMenuItem(initialItems[0]);
}

async function showProviderSwitcher(panelId) {
  const enabledProviders = await getEnabledProviders();
  const panel = panels.find(p => p.id === panelId);
  if (!panel) return;
  const palette = getDropdownThemePalette();

  dismissExistingDropdownMenus('.provider-switcher-menu, .add-panel-menu');

  const panelEl = document.getElementById(panelId);
  const triggerBtn = panelEl?.querySelector('.switch-provider-btn') || null;
  if (!triggerBtn) return;

  // Create a simple dropdown menu
  const menu = document.createElement('div');
  menu.className = 'provider-switcher-menu';
  menu.style.cssText = `
    position: fixed;
    background: ${palette.menuBackground};
    border: 1px solid ${palette.menuBorder};
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 1000;
    min-width: 160px;
    padding: 8px 0;
  `;

  enabledProviders.forEach(provider => {
    const isSelected = provider.id === panel.providerId;
    const item = document.createElement('div');
    item.className = 'provider-switcher-item';
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '-1');
    item.dataset.providerId = provider.id;
    item.style.cssText = `
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      cursor: pointer;
      font-size: 14px;
      color: ${isSelected ? palette.selectedText : palette.menuText};
      ${isSelected ? `background: ${palette.selectedBackground};` : ''}
    `;

    const icon = createProviderIconImage(provider);
    icon.style.cssText = 'width: 20px; height: 20px;';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = provider.name;

    item.append(icon, nameSpan);
    appendMenuOriginBadgeIfCustom(item, nameSpan, provider.id);
    menu.appendChild(item);
  });

  let closeMenu = null;
  let closeMenuTimer = null;
  let dismissed = false;
  const dismissMenu = ({ restoreFocus = false } = {}) => {
    if (dismissed) return;
    dismissed = true;
    if (closeMenuTimer !== null) {
      clearTimeout(closeMenuTimer);
      closeMenuTimer = null;
    }
    if (closeMenu) {
      document.removeEventListener('click', closeMenu);
    }
    triggerBtn.setAttribute('aria-expanded', 'false');
    menu.remove();
    if (restoreFocus && triggerBtn.isConnected) {
      triggerBtn.focus?.({ preventScroll: true });
    }
  };
  menu._dismissMenu = dismissMenu;

  appendCustomAiMenuFooter(menu, dismissMenu);

  // Position menu near the panel
  const rect = triggerBtn.getBoundingClientRect();
  menu.style.top = rect.bottom + 4 + 'px';
  menu.style.left = rect.left + 'px';

  // Handle item clicks and hover/focus states before initial focus
  menu.querySelectorAll('.provider-switcher-item').forEach(item => {
    const applyItemActiveStyle = () => {
      if (item.dataset.providerId === panel.providerId) {
        item.style.background = palette.selectedBackground;
        item.style.color = palette.selectedText;
        return;
      }
      item.style.background = palette.itemHoverBackground;
      item.style.color = palette.menuText;
    };
    const resetItemStyle = () => {
      if (item.dataset.providerId === panel.providerId) {
        item.style.background = palette.selectedBackground;
        item.style.color = palette.selectedText;
      } else {
        item.style.background = '';
        item.style.color = palette.menuText;
      }
    };

    item.addEventListener('click', () => {
      switchPanelProvider(panelId, item.dataset.providerId);
      dismissMenu({ restoreFocus: false });
    });
    item.addEventListener('mouseenter', applyItemActiveStyle);
    item.addEventListener('focus', applyItemActiveStyle);
    item.addEventListener('mouseleave', () => {
      if (document.activeElement !== item) {
        resetItemStyle();
      }
    });
    item.addEventListener('blur', resetItemStyle);
  });

  document.body.appendChild(menu);
  clampMenuHorizontalPosition(menu, rect.left);
  bindDropdownMenuKeyboardNavigation(menu, triggerBtn, dismissMenu);

  // Close on outside click
  closeMenu = (e) => {
    if (!menu.contains(e.target)) {
      dismissMenu({ restoreFocus: false });
    }
  };
  closeMenuTimer = setTimeout(() => {
    closeMenuTimer = null;
    document.addEventListener('click', closeMenu);
  }, 0);
}

async function showAddPanelMenu() {
  if (panels.length >= MAX_PANELS) {
    showToast(`Maximum number of panels reached (${MAX_PANELS})`);
    return;
  }

  const enabledProviders = await getEnabledProviders();
  const usedProviders = panels.map(p => p.providerId);
  const availableProviders = enabledProviders.filter(p => !usedProviders.includes(p.id));

  dismissExistingDropdownMenus('.add-panel-menu, .provider-switcher-menu');

  const btn = document.getElementById('add-panel-btn');
  const rect = btn.getBoundingClientRect();
  const palette = getDropdownThemePalette();

  const menu = document.createElement('div');
  menu.className = 'add-panel-menu';
  menu.style.cssText = `
    position: fixed;
    top: ${rect.bottom + 4}px;
    left: ${rect.left}px;
    background: ${palette.menuBackground};
    border: 1px solid ${palette.menuBorder};
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 1000;
    min-width: 160px;
    padding: 8px 0;
  `;

  if (availableProviders.length === 0) {
    const emptyStatus = document.createElement('div');
    emptyStatus.className = 'menu-all-providers-open';
    emptyStatus.setAttribute('aria-disabled', 'true');
    emptyStatus.textContent = getLocalizedText(
      'menuAllEnabledProvidersOpen',
      'All enabled AIs are already open'
    );
    menu.appendChild(emptyStatus);
  } else {
    availableProviders.forEach(provider => {
      const item = document.createElement('div');
      item.className = 'add-panel-item';
      item.setAttribute('role', 'menuitem');
      item.setAttribute('tabindex', '-1');
      item.dataset.providerId = provider.id;
      item.style.cssText = `
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        cursor: pointer;
        font-size: 14px;
        color: ${palette.menuText};
      `;

      const icon = createProviderIconImage(provider);
      icon.style.cssText = 'width: 20px; height: 20px;';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = provider.name;

      item.append(icon, nameSpan);
      appendMenuOriginBadgeIfCustom(item, nameSpan, provider.id);
      menu.appendChild(item);
    });
  }

  let closeMenu = null;
  let closeMenuTimer = null;
  let dismissed = false;
  const dismissMenu = ({ restoreFocus = false } = {}) => {
    if (dismissed) return;
    dismissed = true;
    if (closeMenuTimer !== null) {
      clearTimeout(closeMenuTimer);
      closeMenuTimer = null;
    }
    if (closeMenu) {
      document.removeEventListener('click', closeMenu);
    }
    btn.setAttribute('aria-expanded', 'false');
    menu.remove();
    if (restoreFocus && btn.isConnected) {
      btn.focus?.({ preventScroll: true });
    }
  };
  menu._dismissMenu = dismissMenu;

  appendCustomAiMenuFooter(menu, dismissMenu);

  menu.querySelectorAll('.add-panel-item').forEach(item => {
    const applyItemActiveStyle = () => {
      item.style.background = palette.itemHoverBackground;
      item.style.color = palette.menuText;
    };
    const resetItemStyle = () => {
      item.style.background = '';
      item.style.color = palette.menuText;
    };

    item.addEventListener('click', () => {
      addPanel(item.dataset.providerId);
      dismissMenu({ restoreFocus: false });
    });
    item.addEventListener('mouseenter', applyItemActiveStyle);
    item.addEventListener('focus', applyItemActiveStyle);
    item.addEventListener('mouseleave', () => {
      if (document.activeElement !== item) {
        resetItemStyle();
      }
    });
    item.addEventListener('blur', resetItemStyle);
  });

  document.body.appendChild(menu);
  clampMenuHorizontalPosition(menu, rect.left);
  bindDropdownMenuKeyboardNavigation(menu, btn, dismissMenu);

  closeMenu = (e) => {
    if (!menu.contains(e.target)) {
      dismissMenu({ restoreFocus: false });
    }
  };
  closeMenuTimer = setTimeout(() => {
    closeMenuTimer = null;
    document.addEventListener('click', closeMenu);
  }, 0);
}

// ===== Utility Functions =====
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showToast(message) {
  document.querySelectorAll('.panelize-toast').forEach((el) => el.remove());

  const toast = document.createElement('div');
  toast.className = 'panelize-toast';
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    bottom: 100px;
    left: 50%;
    transform: translateX(-50%);
    background: #333;
    color: white;
    padding: 12px 24px;
    border-radius: 8px;
    font-size: 14px;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
  `;

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 2000);
}

// ===== Prompt Editor Functions =====

// 打开提示词编辑器（新增或编辑）
function openPromptEditor(promptId = null) {
  currentEditingPromptId = promptId;
  const modal = document.getElementById('prompt-editor-modal');
  const title = document.getElementById('prompt-editor-title');
  const deleteBtn = document.getElementById('delete-prompt-btn');

  if (promptId) {
    // 编辑模式
    title.textContent = 'Edit Prompt';
    deleteBtn.style.display = 'block';
    // 加载现有提示词数据
    loadPromptForEditing(promptId);
  } else {
    // 新增模式
    title.textContent = 'New Prompt';
    deleteBtn.style.display = 'none';
    clearPromptEditor();
  }

  modal.style.display = 'flex';
}

// 加载提示词数据到编辑器
async function loadPromptForEditing(promptId) {
  try {
    const prompt = await getPrompt(promptId);
    if (prompt) {
      document.getElementById('prompt-title-input').value = prompt.title || '';
      document.getElementById('prompt-content-input').value = prompt.content || '';
      document.getElementById('prompt-category-input').value = prompt.category || '';
      document.getElementById('prompt-tags-input').value = prompt.tags ? prompt.tags.join(', ') : '';
    }
  } catch (error) {
    console.error('Error loading prompt for editing:', error);
    showToast('Failed to load prompt');
  }
}

// 清空编辑器
function clearPromptEditor() {
  document.getElementById('prompt-title-input').value = '';
  document.getElementById('prompt-content-input').value = '';
  document.getElementById('prompt-category-input').value = '';
  document.getElementById('prompt-tags-input').value = '';
}

// 关闭编辑器
function closePromptEditor() {
  document.getElementById('prompt-editor-modal').style.display = 'none';
  currentEditingPromptId = null;
}

// 保存提示词
async function savePromptFromEditor() {
  const title = document.getElementById('prompt-title-input').value.trim();
  const content = document.getElementById('prompt-content-input').value.trim();
  const category = document.getElementById('prompt-category-input').value.trim();
  const tagsStr = document.getElementById('prompt-tags-input').value.trim();

  if (!title || !content) {
    alert('Title and content are required');
    return;
  }

  const tags = tagsStr ? tagsStr.split(',').map(t => t.trim()).filter(Boolean) : [];

  const promptData = { title, content, category, tags };

  try {
    if (currentEditingPromptId) {
      await updatePrompt(currentEditingPromptId, promptData);
      showToast('Prompt updated successfully');
    } else {
      await savePrompt(promptData);
      showToast('Prompt saved successfully');
    }

    closePromptEditor();
    await renderPromptList();
  } catch (error) {
    console.error('Error saving prompt:', error);
    showToast('Failed to save prompt');
  }
}

// 删除提示词
async function deletePromptFromEditor() {
  if (!currentEditingPromptId) return;

  if (confirm('Are you sure you want to delete this prompt?')) {
    try {
      await deletePrompt(currentEditingPromptId);
      showToast('Prompt deleted');
      closePromptEditor();
      await renderPromptList();
    } catch (error) {
      console.error('Error deleting prompt:', error);
      showToast('Failed to delete prompt');
    }
  }
}

// Initialize on load (refuse to boot if embedded in an iframe)
if (isEmbeddedInFrame()) {
  blockFramedWorkspace();
} else {
  init();
}
