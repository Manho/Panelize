/**
 * Exports every open AI panel's conversation as one Markdown file.
 *
 * The content scripts answer PANELIZE_CONVERSATION_COLLECT with all Q&A turns
 * currently rendered in each panel. This module only reads those turns, builds
 * a readable document, and triggers a browser download; no clipboard access
 * and no modal page are involved.
 */

const COLLECT_REQUEST_TYPE = 'PANELIZE_CONVERSATION_COLLECT';
const COLLECT_RESULT_TYPE = 'PANELIZE_CONVERSATION_RESULT';
const COLLECT_TIMEOUT_MS = 8000;
const MAX_TURN_CHARS = 100000;

let deps = null;
let initialized = false;
let buttonEl = null;
let busy = false;
let runToken = 0;
const pendingRequests = new Map();

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function formatLocalDateTime(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function formatFileTimestamp(date) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

function collectPanelInfos() {
  const sourcePanels = (deps && typeof deps.getPanels === 'function' ? deps.getPanels() : []) || [];
  const usedNames = new Map();
  return sourcePanels
    .map((panel, index) => {
      if (!panel || !panel.iframe) return null;
      const providerId = panel.providerId || '';
      const baseName = (deps.getProviderName && deps.getProviderName(providerId)) || providerId || `AI ${index + 1}`;
      const seen = usedNames.get(baseName) || 0;
      usedNames.set(baseName, seen + 1);
      const targetOrigins = (deps.getTargetOrigins && deps.getTargetOrigins(providerId))
        || panel.targetOrigins
        || [];
      return {
        key: `${panel.id || 'panel'}-${index}`,
        providerId,
        name: seen > 0 ? `${baseName} ${seen + 1}` : baseName,
        iframe: panel.iframe,
        targetOrigins: Array.isArray(targetOrigins) ? targetOrigins : [],
      };
    })
    .filter(Boolean);
}

export function normalizeTurns(rawTurns) {
  if (!Array.isArray(rawTurns)) return [];
  return rawTurns
    .map((turn) => ({
      role: turn && turn.role === 'user' ? 'user' : 'assistant',
      text: String(turn && turn.text ? turn.text : '')
        .replace(/\r\n?/g, '\n')
        .trim()
        .slice(0, MAX_TURN_CHARS),
    }))
    .filter((turn) => turn.text);
}

export function normalizeResult(payload, panelInfo) {
  const turns = normalizeTurns(payload && payload.turns);
  let status = payload && typeof payload.status === 'string' ? payload.status : 'error';
  if (!['complete', 'generating', 'empty', 'error'].includes(status)) status = 'error';
  const hasAnswer = turns.some((turn) => turn.role === 'assistant');
  if (status === 'complete' && !hasAnswer) status = 'empty';
  if (status === 'error' && hasAnswer) status = 'complete';
  let note = '';
  if (!payload) note = 'Could not read this AI panel';
  else if (status === 'empty') note = 'No loaded conversation was found on this page';
  else if (status === 'error') note = 'Failed to read this AI conversation';
  return {
    key: panelInfo.key,
    providerId: panelInfo.providerId,
    name: panelInfo.name,
    status,
    turns,
    url: (payload && typeof payload.url === 'string' && payload.url) || '',
    note,
  };
}

function statusLabel(result) {
  const answerCount = result.turns.filter((turn) => turn.role !== 'user').length;
  if (result.status === 'generating') {
    return `Still generating (exported the partial text at click time, ${answerCount} answers)`;
  }
  if (result.status === 'empty') return 'No conversation found';
  if (result.status === 'error') return 'Failed to read';
  return `Exported (${answerCount} answers)`;
}

export function buildMarkdown(results, exportedAt) {
  const lines = [];
  lines.push('# Panelize — All AI Conversations Export', '');
  lines.push(`- Exported at: ${formatLocalDateTime(exportedAt)}`);
  lines.push(`- Open AI panels: ${results.length}`);
  lines.push('- Scope: every conversation in each AI panel, from the earliest message to the latest one at export time.');
  lines.push('- Note: only content currently rendered in each panel is read. Answers still generating keep their partial text and are marked accordingly.');
  lines.push('', '---', '');

  results.forEach((result, index) => {
    lines.push(`## ${index + 1}. ${result.name}`, '');
    lines.push(`- Export status: ${statusLabel(result)}`);
    if (result.url) lines.push(`- Page: ${result.url}`);
    if (!result.turns.length) {
      lines.push('', result.note || 'No conversation content found.', '', '---', '');
      return;
    }

    const answers = result.turns.filter((turn) => turn.role !== 'user');
    const questions = result.turns.filter((turn) => turn.role === 'user');
    lines.push(`- Conversation: ${questions.length} questions · ${answers.length} answers`, '');

    let questionIndex = 0;
    let answerIndex = 0;
    let lastAssistantTurn = null;
    for (let turnIndex = result.turns.length - 1; turnIndex >= 0; turnIndex -= 1) {
      if (result.turns[turnIndex].role !== 'user') {
        lastAssistantTurn = result.turns[turnIndex];
        break;
      }
    }
    for (const turn of result.turns) {
      if (turn.role === 'user') {
        questionIndex += 1;
        lines.push(`### Question ${questionIndex}`, '', turn.text, '');
      } else {
        answerIndex += 1;
        lines.push(`### Answer ${answerIndex}`, '', turn.text, '');
        if (result.status === 'generating' && turn === lastAssistantTurn) {
          lines.push('> Note: this answer was still generating when exported; the text above is partial, not a complete answer.', '');
        }
      }
    }
    lines.push('---', '');
  });

  return `${lines.join('\n').trimEnd()}\n`;
}

function triggerDownload(content, fileName) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function handleCollectionMessage(event) {
  const data = event && event.data;
  if (!data || data.type !== COLLECT_RESULT_TYPE || data.context !== 'multi-panel' || !data.requestId) return;
  const pending = pendingRequests.get(data.requestId);
  if (!pending) return;
  if (!pending.iframe || pending.iframe.contentWindow !== event.source) return;
  if (!pending.targetOrigins.includes(event.origin)) return;
  pendingRequests.delete(data.requestId);
  clearTimeout(pending.timerId);
  pending.resolve({ payload: data, timedOut: false, failed: '' });
}

function requestPanelConversation(panelInfo, token, requestId) {
  return new Promise((resolve) => {
    if (!panelInfo.iframe || !panelInfo.iframe.contentWindow) {
      resolve({ payload: null, timedOut: false, failed: 'no-frame' });
      return;
    }
    const targetOrigins = Array.isArray(panelInfo.targetOrigins) ? panelInfo.targetOrigins : [];
    if (targetOrigins.length === 0) {
      resolve({ payload: null, timedOut: false, failed: 'no-origin' });
      return;
    }
    const timerId = setTimeout(() => {
      if (pendingRequests.has(requestId)) {
        pendingRequests.delete(requestId);
        resolve({ payload: null, timedOut: true, failed: 'timeout' });
      }
    }, COLLECT_TIMEOUT_MS);
    pendingRequests.set(requestId, {
      iframe: panelInfo.iframe,
      targetOrigins,
      token,
      timerId,
      resolve: (value) => resolve({ ...value, token }),
    });
    try {
      const message = {
        type: COLLECT_REQUEST_TYPE,
        context: 'multi-panel',
        requestId,
        providerId: panelInfo.providerId,
      };
      targetOrigins.forEach((origin) => {
        panelInfo.iframe.contentWindow.postMessage(message, origin);
      });
    } catch (error) {
      clearTimeout(timerId);
      pendingRequests.delete(requestId);
      resolve({ payload: null, timedOut: false, failed: 'post-failed' });
    }
  });
}

async function exportAllConversations() {
  if (busy) return;
  const token = ++runToken;
  busy = true;
  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.classList.add('is-busy');
  }

  try {
    const panels = collectPanelInfos();
    if (!panels.length) {
      deps?.showToast?.('There are no AI panels to export');
      return;
    }

    deps?.showToast?.('Reading conversations from all AI panels…');
    const startedAt = Date.now();
    const responses = await Promise.all(panels.map((panel, index) =>
      requestPanelConversation(panel, token, `export-${token}-${index}-${startedAt}-${Math.random().toString(36).slice(2, 8)}`)
    ));
    if (token !== runToken) return;

    const results = panels.map((panel, index) => {
      const response = responses[index];
      if (!response || !response.payload) {
        let note = 'Could not read this AI panel';
        if (response && response.failed === 'timeout') note = 'Timed out while reading this AI conversation';
        else if (response && response.failed === 'no-frame') note = 'This panel is not loaded yet';
        else if (response && response.failed === 'no-origin') note = 'This panel does not support conversation export';
        else if (response && response.failed === 'post-failed') note = 'Could not send the read request to this panel';
        return {
          key: panel.key,
          providerId: panel.providerId,
          name: panel.name,
          status: 'error',
          turns: [],
          url: '',
          note,
        };
      }
      return normalizeResult(response.payload, panel);
    });

    const exportedAt = new Date();
    const markdown = buildMarkdown(results, exportedAt);
    const fileName = `Panelize-all-ai-conversations-${formatFileTimestamp(exportedAt)}.md`;
    triggerDownload(markdown, fileName);
    deps?.showToast?.(`Exported conversations from ${results.length} AI panels`);
  } catch (error) {
    console.error('[Conversation Export] Failed to export all conversations:', error);
    deps?.showToast?.('Failed to export conversations, please try again');
  } finally {
    if (token === runToken) {
      busy = false;
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.classList.remove('is-busy');
      }
    }
  }
}

export function setupConversationExport(options) {
  deps = options || {};
  if (initialized) return;
  initialized = true;
  buttonEl = document.getElementById('export-all-btn');
  buttonEl?.addEventListener('click', exportAllConversations);
  window.addEventListener('message', handleCollectionMessage);
}