/**
 * Live completion progress for the active AI panels.
 *
 * Each content script is asked for a lightweight status-only snapshot. The
 * toolbar badge starts at 0% standby and advances only after a send round is
 * started, reaching 100% once every targeted panel has finished answering.
 */

import { t } from './i18n.js';

const PROGRESS_POLL_TYPE = 'PANELIZE_PROGRESS_POLL';
const PROGRESS_RESULT_TYPE = 'PANELIZE_PROGRESS_RESULT';
const PROGRESS_POLL_ACTIVE_MS = 700;
const PROGRESS_POLL_IDLE_MS = 1800;
const PROGRESS_REQUEST_TIMEOUT_MS = 2500;
const PROGRESS_FALLBACK_CONFIRM_MS = 2200;
const PROGRESS_SETTLE_MS = 6000;

let deps = null;
let initialized = false;
let progressEl = null;
let progressPollTimer = null;
let progressPollRunning = false;
let progressCycle = 0;
let progressStatuses = new Map();
let progressRound = null;
const pendingRequests = new Map();

function translate(key, fallback, substitutions = null) {
  const value = t(key, substitutions);
  return value && value !== key ? value : fallback;
}

function collectProgressPanels(sourcePanels) {
  const source = sourcePanels
    || ((deps && typeof deps.getPanels === 'function' ? deps.getPanels() : []) || []);
  return source
    .map((panel, index) => {
      if (!panel || !panel.iframe) return null;
      const key = `${panel.id || 'panel'}-${index}`;
      return {
        key,
        panelId: String(panel.id || key),
        providerId: panel.providerId || '',
        panel,
        iframe: panel.iframe,
      };
    })
    .filter(Boolean);
}

function getProgressPanels() {
  const activePanels = deps && typeof deps.getActivePanels === 'function' ? deps.getActivePanels() : null;
  return collectProgressPanels(Array.isArray(activePanels) ? activePanels : null);
}

function handleProgressMessage(event) {
  const data = event && event.data;
  if (!data || data.type !== PROGRESS_RESULT_TYPE || data.context !== 'multi-panel' || !data.requestId) return;
  const pending = pendingRequests.get(data.requestId);
  if (!pending) return;
  if (!pending.iframe || pending.iframe.contentWindow !== event.source) return;
  pendingRequests.delete(data.requestId);
  clearTimeout(pending.timerId);
  pending.resolve({ payload: data, timedOut: false, failed: '' });
}

function requestPanelProgress(panelInfo, requestId) {
  return new Promise((resolve) => {
    if (!panelInfo.iframe || !panelInfo.iframe.contentWindow) {
      resolve({ payload: null, timedOut: false, failed: 'no-frame' });
      return;
    }
    const timerId = setTimeout(() => {
      if (pendingRequests.has(requestId)) {
        pendingRequests.delete(requestId);
        resolve({ payload: null, timedOut: true, failed: 'timeout' });
      }
    }, PROGRESS_REQUEST_TIMEOUT_MS);
    pendingRequests.set(requestId, {
      iframe: panelInfo.iframe,
      timerId,
      resolve: (value) => resolve(value),
    });
    try {
      const request = {
        type: PROGRESS_POLL_TYPE,
        context: 'multi-panel',
        requestId,
        providerId: panelInfo.providerId,
      };
      if (deps && typeof deps.postToPanel === 'function') {
        deps.postToPanel(panelInfo.panel, request);
      } else {
        panelInfo.iframe.contentWindow.postMessage(request, '*');
      }
    } catch (error) {
      clearTimeout(timerId);
      pendingRequests.delete(requestId);
      resolve({ payload: null, timedOut: false, failed: 'post-failed' });
    }
  });
}

function updateProgressDisplay(percent, detail, active = false, standby = false) {
  if (!progressEl) return;
  const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const isComplete = value >= 100;
  const isActive = active && !isComplete;
  const isStandby = standby && !isComplete && !isActive;
  const key = isActive
    ? 'completionProgressActive'
    : (isStandby ? 'completionProgressStandby' : 'completionProgressComplete');
  const fallbackSuffix = isActive ? 'In progress' : (isStandby ? 'Standby' : 'Completed');
  const text = translate(key, `${value}% ${fallbackSuffix}`, [String(value)]);
  progressEl.textContent = text;
  progressEl.dataset.progress = String(value);
  progressEl.classList.toggle('is-complete', isComplete);
  progressEl.classList.toggle('is-active', isActive);
  progressEl.classList.toggle('is-standby', isStandby);
  const label = detail || translate(
    'completionProgressTitle',
    `AI completion progress: ${text}`,
    [text]
  );
  progressEl.title = label;
  progressEl.setAttribute('aria-label', label);
}

function recalculateCompletionProgress() {
  const currentIds = Array.from(progressStatuses.keys());
  if (!currentIds.length) {
    progressRound = null;
    updateProgressDisplay(0, translate('completionProgressNoPanels', 'AI completion progress: no panels to monitor'), false, true);
    return;
  }

  if (progressRound) {
    const validIds = Array.from(progressRound.panelIds).filter((id) => progressStatuses.has(id));
    if (!validIds.length) {
      progressRound = null;
    } else if (validIds.length !== progressRound.panelIds.size) {
      progressRound.panelIds = new Set(validIds);
      for (const id of [...progressRound.completed]) {
        if (!progressRound.panelIds.has(id)) progressRound.completed.delete(id);
      }
      for (const id of [...progressRound.observedGenerating]) {
        if (!progressRound.panelIds.has(id)) progressRound.observedGenerating.delete(id);
      }
      for (const id of [...progressRound.pendingSignature.keys()]) {
        if (!progressRound.panelIds.has(id)) progressRound.pendingSignature.delete(id);
      }
      for (const id of [...progressRound.baseline.keys()]) {
        if (!progressRound.panelIds.has(id)) progressRound.baseline.delete(id);
      }
    }
  }

  if (progressRound) {
    const total = progressRound.panelIds.size;
    const done = progressRound.completed.size;
    const generating = Array.from(progressRound.panelIds)
      .filter((id) => progressStatuses.get(id)?.status === 'generating').length;
    const percent = total ? Math.round((done / total) * 100) : 0;
    const detail = generating > 0
      ? translate(
        'completionProgressDetailGenerating',
        `AI completion progress: ${done}/${total} completed, ${generating} generating`,
        [String(done), String(total), String(generating)]
      )
      : translate(
        'completionProgressDetail',
        `AI completion progress: ${done}/${total} completed`,
        [String(done), String(total)]
      );
    updateProgressDisplay(percent, detail, percent < 100);
    return;
  }

  const total = currentIds.length;
  const done = currentIds.filter((id) => progressStatuses.get(id)?.status === 'complete').length;
  const generating = currentIds.filter((id) => progressStatuses.get(id)?.status === 'generating').length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  if (generating > 0) {
    const detail = translate(
      'completionProgressDetailGenerating',
      `AI completion progress: ${done}/${total} completed, ${generating} generating`,
      [String(done), String(total), String(generating)]
    );
    updateProgressDisplay(percent, detail, percent < 100);
    return;
  }
  updateProgressDisplay(0, translate('completionProgressWaiting', 'AI completion progress: waiting to send'), false, true);
}

function updateProgressRoundFromResponse(panelId, status, signature, now) {
  if (!progressRound || !progressRound.panelIds.has(panelId)) return;
  if (status === 'generating') {
    progressRound.observedGenerating.add(panelId);
    progressRound.completed.delete(panelId);
    progressRound.pendingSignature.delete(panelId);
    return;
  }
  if (status === 'error' || status === 'empty') {
    // A single slow/timed-out status poll must not undo an answer that has
    // already been confirmed complete. Empty/error panels that stay settled
    // are counted after the grace period in pollCompletionProgress().
    progressRound.pendingSignature.delete(panelId);
    return;
  }
  if (status !== 'complete') {
    progressRound.completed.delete(panelId);
    progressRound.pendingSignature.delete(panelId);
    return;
  }
  const baseline = progressRound.baseline.get(panelId);
  const elapsed = now - progressRound.startedAt;
  const eligible = progressRound.observedGenerating.has(panelId)
    || (baseline == null
      ? elapsed >= PROGRESS_FALLBACK_CONFIRM_MS
      : Boolean(signature) && signature !== baseline);
  if (!eligible) {
    progressRound.pendingSignature.delete(panelId);
    return;
  }
  const previous = progressRound.pendingSignature.get(panelId);
  if (previous !== undefined && previous === signature) {
    progressRound.completed.add(panelId);
  } else {
    if (progressRound.completed.has(panelId) && previous !== undefined) {
      progressRound.completed.delete(panelId);
    }
    progressRound.pendingSignature.set(panelId, signature);
  }
}

function scheduleNextProgressPoll(delay) {
  clearTimeout(progressPollTimer);
  const active = progressRound && progressRound.completed.size < progressRound.panelIds.size;
  const interval = delay != null ? delay : (active ? PROGRESS_POLL_ACTIVE_MS : PROGRESS_POLL_IDLE_MS);
  progressPollTimer = setTimeout(() => {
    progressPollTimer = null;
    pollCompletionProgress();
  }, interval);
}

async function pollCompletionProgress() {
  if (progressPollRunning) return;
  progressPollRunning = true;
  const cycle = ++progressCycle;
  try {
    const panels = getProgressPanels();
    if (!panels.length) {
      progressStatuses = new Map();
      progressRound = null;
      recalculateCompletionProgress();
      return;
    }
    const startedAt = Date.now();
    const responses = await Promise.all(panels.map((panel, index) =>
      requestPanelProgress(panel, `progress-${cycle}-${index}-${startedAt}-${Math.random().toString(36).slice(2, 8)}`)
    ));
    const nextStatuses = new Map();
    const now = Date.now();
    responses.forEach((response, index) => {
      const panel = panels[index];
      const payload = response && response.payload;
      let status = payload && typeof payload.status === 'string' ? payload.status : 'error';
      if (!['generating', 'complete', 'empty', 'error'].includes(status)) status = 'error';
      const signature = payload && typeof payload.signature === 'string' ? payload.signature : '';
      nextStatuses.set(panel.panelId, { status, signature, updatedAt: now });
      updateProgressRoundFromResponse(panel.panelId, status, signature, now);
    });
    if (progressRound) {
      const anyGenerating = Array.from(nextStatuses.values()).some((entry) => entry.status === 'generating');
      const elapsed = now - progressRound.startedAt;
      if (!anyGenerating && elapsed >= PROGRESS_SETTLE_MS) {
        for (const id of progressRound.panelIds) {
          if (progressRound.completed.has(id)) continue;
          const status = nextStatuses.get(id)?.status;
          if (status === 'empty' || status === 'error') {
            progressRound.completed.add(id);
            progressRound.pendingSignature.delete(id);
          }
        }
      }
    }
    progressStatuses = nextStatuses;
    recalculateCompletionProgress();
  } catch (error) {
    console.warn('[Completion Progress] Monitor failed:', error);
  } finally {
    progressPollRunning = false;
    if (progressRound && progressRound.completed.size < progressRound.panelIds.size) {
      scheduleNextProgressPoll();
    }
  }
}

export function notifyCompletionRoundStarted(panelIds) {
  const ids = Array.from(new Set((panelIds || []).map((id) => String(id)).filter(Boolean)));
  if (!ids.length) return;
  const baseline = new Map();
  for (const id of ids) {
    const previous = progressStatuses.get(id);
    baseline.set(id, previous && previous.signature ? previous.signature : null);
  }
  progressRound = {
    panelIds: new Set(ids),
    baseline,
    completed: new Set(),
    observedGenerating: new Set(),
    pendingSignature: new Map(),
    startedAt: Date.now(),
  };
  updateProgressDisplay(0, translate('completionProgressDetail', `AI completion progress: 0/${ids.length} completed`, ['0', String(ids.length)]), true);
  scheduleNextProgressPoll(50);
}

export function restrictCompletionRound(panelIds) {
  if (!progressRound) return;
  const keep = new Set((panelIds || []).map((id) => String(id)));
  progressRound.panelIds = new Set(Array.from(progressRound.panelIds).filter((id) => keep.has(id)));
  if (!progressRound.panelIds.size) {
    progressRound = null;
    recalculateCompletionProgress();
    return;
  }
  for (const id of [...progressRound.completed]) {
    if (!progressRound.panelIds.has(id)) progressRound.completed.delete(id);
  }
  for (const id of [...progressRound.observedGenerating]) {
    if (!progressRound.panelIds.has(id)) progressRound.observedGenerating.delete(id);
  }
  for (const id of [...progressRound.pendingSignature.keys()]) {
    if (!progressRound.panelIds.has(id)) progressRound.pendingSignature.delete(id);
  }
  for (const id of [...progressRound.baseline.keys()]) {
    if (!progressRound.panelIds.has(id)) progressRound.baseline.delete(id);
  }
  recalculateCompletionProgress();
}

export function setupCompletionProgress(options) {
  deps = options || {};
  if (initialized) return;
  initialized = true;
  progressEl = document.getElementById('completion-progress');
  window.addEventListener('message', handleProgressMessage);
  updateProgressDisplay(0, translate('completionProgressWaiting', 'AI completion progress: waiting to send'), false, true);
}
