import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PANEL_ACTION_RESULT_CONTEXT,
  PANEL_SUBMIT_ACTION_RESULT_TIMEOUT_MS,
  PANEL_TEXT_FILL_ACTION_RESULT_TIMEOUT_MS,
  PANEL_TEXT_SEND_ACTION_RESULT_TIMEOUT_MS,
  PANELIZE_ACTION_RESULT,
  calculatePendingImageIds,
  cleanStalePanelRetryState,
  createBroadcastGate,
  createPanelActionResultWaiter,
  determinePanelMessageType,
  getFillTargetPanels,
  getPanelActionResultTimeoutMs,
  getPanelBroadcastActionParams,
  getSubmitTargetPanels,
  isMatchingPanelActionResult,
  mergePanelFillOutcomes,
  normalizeSucceededImageIds,
  shouldClearFillPayload,
  summarizeFillResults,
  summarizeSubmitResults,
} from '../modules/panel-action-results.js';

function createPanel(id = 'panel-1', providerId = 'grok') {
  const contentWindow = {};
  return {
    panel: {
      id,
      providerId,
      iframe: { contentWindow },
    },
    contentWindow,
  };
}

// Results come from the provider page's frame on the provider's origin.
const PROVIDER_ORIGINS = { grok: 'https://grok.com', kimi: 'https://www.kimi.com', deepseek: 'https://chat.deepseek.com' };

function createActionMessage(source, overrides = {}, origin = PROVIDER_ORIGINS[overrides.provider || 'grok']) {
  return new MessageEvent('message', {
    source,
    origin,
    data: {
      type: PANELIZE_ACTION_RESULT,
      context: PANEL_ACTION_RESULT_CONTEXT,
      requestId: 'request-current',
      provider: 'grok',
      action: 'fill',
      status: 'succeeded',
      ...overrides,
    },
  });
}

describe('panel action result protocol', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts only results from the expected iframe source and provider', () => {
    const { panel, contentWindow } = createPanel();

    expect(isMatchingPanelActionResult(
      createActionMessage(contentWindow),
      panel,
      'request-current'
    )).toBe(true);
    expect(isMatchingPanelActionResult(
      createActionMessage({}),
      panel,
      'request-current'
    )).toBe(false);
    expect(isMatchingPanelActionResult(
      createActionMessage(contentWindow, { provider: 'deepseek' }),
      panel,
      'request-current'
    )).toBe(false);
  });

  it.each([
    ['another site', 'https://evil.example'],
    ['another provider', 'https://chat.deepseek.com'],
    ['plain http', 'http://grok.com'],
    ['the extension itself', 'chrome-extension://panelize-test-extension-id'],
    ['an opaque origin', 'null'],
    ['no origin', ''],
  ])('ignores a result from the panel frame on %s', (_label, origin) => {
    const { panel, contentWindow } = createPanel();
    expect(isMatchingPanelActionResult(
      createActionMessage(contentWindow, {}, origin),
      panel,
      'request-current'
    )).toBe(false);
  });

  it.each(['https://chatgpt.com', 'https://chat.openai.com'])(
    'accepts a ChatGPT result from %s, either origin its frame may be on',
    (origin) => {
      const { panel, contentWindow } = createPanel('panel-chatgpt', 'chatgpt');
      expect(isMatchingPanelActionResult(
        createActionMessage(contentWindow, { provider: 'chatgpt' }, origin),
        panel,
        'request-current'
      )).toBe(true);
    }
  );

  it('ignores stale request IDs until the active result arrives', async () => {
    const target = new EventTarget();
    const { panel, contentWindow } = createPanel();
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'request-current',
      timeoutMs: 1000,
    });
    const settled = vi.fn();
    waiter.promise.then(settled);

    target.dispatchEvent(createActionMessage(contentWindow, { requestId: 'request-stale' }));
    await vi.advanceTimersByTimeAsync(100);
    expect(settled).not.toHaveBeenCalled();

    target.dispatchEvent(createActionMessage(contentWindow));
    await expect(waiter.promise).resolves.toEqual({
      ok: true,
      panelId: 'panel-1',
      provider: 'grok',
      succeededImageIds: [],
    });
  });

  it('fails a panel after the eight-second result timeout', async () => {
    const target = new EventTarget();
    const { panel } = createPanel();
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'request-current',
    });

    await vi.advanceTimersByTimeAsync(8000);

    await expect(waiter.promise).resolves.toEqual({
      ok: false,
      panelId: 'panel-1',
      provider: 'grok',
      reason: 'preview-timeout',
      succeededImageIds: [],
    });
  });

  it('preserves a supported failure reason from the content script', async () => {
    const target = new EventTarget();
    const { panel, contentWindow } = createPanel('panel-kimi', 'kimi');
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'request-current',
    });

    target.dispatchEvent(createActionMessage(contentWindow, {
      provider: 'kimi',
      status: 'failed',
      reason: 'unsupported',
    }));

    await expect(waiter.promise).resolves.toEqual({
      ok: false,
      panelId: 'panel-kimi',
      provider: 'kimi',
      reason: 'unsupported',
      succeededImageIds: [],
    });
  });
});

describe('image fill ACK normalization and timeout budget', () => {
  it('calculates timeout budget for 0, 1, 2, 10 images correctly', () => {
    expect(getPanelActionResultTimeoutMs(0)).toBe(8000);
    expect(getPanelActionResultTimeoutMs(1)).toBe(8000);
    expect(getPanelActionResultTimeoutMs(2)).toBe(14500);
    expect(getPanelActionResultTimeoutMs(10)).toBe(66500);
  });

  it('weights document timeouts higher than images and supports mixed counts', () => {
    expect(getPanelActionResultTimeoutMs(0, 1)).toBe(12000);
    expect(getPanelActionResultTimeoutMs(0, 3)).toBe(32000);
    expect(getPanelActionResultTimeoutMs({ imageCount: 2, documentCount: 1 })).toBe(25000);
    expect(getPanelActionResultTimeoutMs({ imageCount: 1, documentCount: 2 })).toBe(28500);
  });

  it('normalizes success ACK missing image list to all expected IDs', () => {
    const expected = ['img-1', 'img-2'];
    expect(normalizeSucceededImageIds(undefined, expected, true)).toEqual(['img-1', 'img-2']);
  });

  it('normalizes failure ACK missing image list to empty array', () => {
    const expected = ['img-1', 'img-2'];
    expect(normalizeSucceededImageIds(undefined, expected, false)).toEqual([]);
  });

  it('filters unknown, duplicate, and non-string image IDs in ACK', () => {
    const expected = ['img-1', 'img-2', 'img-3'];
    const received = ['img-1', 'img-1', 123, 'img-unknown', null, 'img-2'];
    expect(normalizeSucceededImageIds(received, expected, false)).toEqual(['img-1', 'img-2']);
  });

  it('calculates pending image IDs when failed ACK carries partial succeededImageIds', () => {
    const expected = ['img-1', 'img-2'];
    const succeeded = ['img-1'];
    const pending = calculatePendingImageIds(expected, succeeded);
    expect(pending).toEqual(['img-2']);
  });

  it('returns empty pending array when all images succeeded but text failed', () => {
    const expected = ['img-1', 'img-2'];
    const succeeded = ['img-1', 'img-2'];
    const pending = calculatePendingImageIds(expected, succeeded);
    expect(pending).toEqual([]);
  });
});

describe('fill retry state & stale ID cleanup', () => {
  const panels = [
    { id: 'panel-grok', providerId: 'grok' },
    { id: 'panel-deepseek', providerId: 'deepseek' },
    { id: 'panel-kimi', providerId: 'kimi' },
  ];

  it('retains the payload and records failed panels after a partial fill', () => {
    const summary = summarizeFillResults(panels, [
      { ok: true, panelId: 'panel-grok' },
      { ok: false, panelId: 'panel-deepseek', reason: 'preview-timeout' },
      { ok: false, panelId: 'panel-kimi', reason: 'unsupported' },
    ]);

    expect(summary.successfulCount).toBe(1);
    expect(summary.failedCount).toBe(2);
    expect([...summary.failedPanelIds]).toEqual(['panel-deepseek', 'panel-kimi']);
    expect(shouldClearFillPayload(summary)).toBe(false);
  });

  it('targets only failed panels on the next fill attempt', () => {
    const failedPanelIds = new Set(['panel-deepseek', 'panel-kimi']);

    expect(getFillTargetPanels(panels, failedPanelIds).map(panel => panel.id)).toEqual([
      'panel-deepseek',
      'panel-kimi',
    ]);
  });

  it('cleans up stale panel IDs when a panel is deleted or provider switched', () => {
    const failedPanelIds = new Set(['panel-deepseek', 'panel-stale']);
    const pendingMap = new Map([
      ['panel-deepseek', ['img-2']],
      ['panel-stale', ['img-1', 'img-2']],
    ]);

    cleanStalePanelRetryState(panels, pendingMap, failedPanelIds);

    expect([...failedPanelIds]).toEqual(['panel-deepseek']);
    expect(pendingMap.has('panel-stale')).toBe(false);
    expect(pendingMap.get('panel-deepseek')).toEqual(['img-2']);
  });

  it('clears the payload only after every failed panel succeeds on retry', () => {
    const round1 = mergePanelFillOutcomes(null, {
      revision: 1,
      panels,
      results: [
        { ok: true, panelId: 'panel-grok' },
        { ok: false, panelId: 'panel-deepseek', reason: 'preview-timeout' },
        { ok: false, panelId: 'panel-kimi', reason: 'unsupported' },
      ],
    });
    const round2 = mergePanelFillOutcomes(round1, {
      revision: 1,
      panels,
      results: [
        { ok: true, panelId: 'panel-deepseek' },
        { ok: false, panelId: 'panel-kimi', reason: 'unsupported' },
      ],
    });
    const partialRetry = summarizeFillResults(
      panels,
      [...round2.outcomes.values()],
      new Set(['panel-deepseek', 'panel-kimi'])
    );
    expect(shouldClearFillPayload(partialRetry)).toBe(false);
    expect([...partialRetry.failedPanelIds]).toEqual(['panel-kimi']);

    const round3 = mergePanelFillOutcomes(round2, {
      revision: 1,
      panels,
      results: [{ ok: true, panelId: 'panel-kimi' }],
    });
    const completedRetry = summarizeFillResults(
      panels,
      [...round3.outcomes.values()],
      partialRetry.failedPanelIds
    );
    expect(completedRetry.successfulCount).toBe(3);
    expect(shouldClearFillPayload(completedRetry)).toBe(true);
  });

  it('never counts panels without an explicit ok outcome as succeeded or allSucceeded (P2-R1 / P2-3)', () => {
    const summary = summarizeFillResults(
      [{ id: 'panel-a' }, { id: 'panel-b' }],
      [{ ok: true, panelId: 'panel-b' }],
      new Set(['panel-b'])
    );
    expect([...summary.succeededPanelIds]).toEqual(['panel-b']);
    expect(summary.successfulCount).toBe(1);
    expect(summary.failedCount).toBe(0);
    expect(summary.allSucceeded).toBe(false);
    expect(shouldClearFillPayload(summary, { hasText: true })).toBe(false);

    // 3 active panels with only 2 resolved outcomes -> allSucceeded must be false
    const incomplete3 = summarizeFillResults(
      [{ id: 'panel-a' }, { id: 'panel-b' }, { id: 'panel-c' }],
      [{ ok: true, panelId: 'panel-a' }, { ok: true, panelId: 'panel-b' }]
    );
    expect(incomplete3.successfulCount).toBe(2);
    expect(incomplete3.failedCount).toBe(0);
    expect(incomplete3.allSucceeded).toBe(false);
    expect(shouldClearFillPayload(incomplete3, { hasText: true })).toBe(false);

    // Once all 3 panels have ok/skipped outcomes -> allSucceeded is true
    const complete3 = summarizeFillResults(
      [{ id: 'panel-a' }, { id: 'panel-b' }, { id: 'panel-c' }],
      [
        { ok: true, panelId: 'panel-a' },
        { ok: true, panelId: 'panel-b' },
        { ok: true, skipped: true, panelId: 'panel-c', reason: 'unsupported' },
      ]
    );
    expect(complete3.allSucceeded).toBe(true);
    expect(shouldClearFillPayload(complete3, { hasText: true })).toBe(true);
  });

  it('resets retry targeting when no failed IDs remain', () => {
    expect(getFillTargetPanels(panels, new Set())).toBe(panels);
  });

  it('handles tri-state skipped panels without entering failedPanelIds', () => {
    const summary = summarizeFillResults(panels, [
      { ok: true, panelId: 'panel-grok' },
      { ok: true, skipped: true, panelId: 'panel-deepseek', reason: 'unsupported' },
      {
        ok: true,
        panelId: 'panel-kimi',
        skippedAttachments: [{ id: 'doc-1', name: 'spec.pdf', reason: 'type-not-accepted' }]
      },
    ]);

    expect(summary.failedCount).toBe(0);
    expect(summary.skippedCount).toBe(1);
    expect(summary.successfulCount).toBe(2);
    expect([...summary.failedPanelIds]).toEqual([]);
    expect([...summary.skippedPanelIds]).toEqual(['panel-deepseek']);
    expect([...summary.partialSkippedPanelIds]).toEqual(['panel-kimi']);
    expect(summary.allSucceeded).toBe(true);
    expect(summary.allSkipped).toBe(false);
    expect(shouldClearFillPayload(summary, { hasText: false })).toBe(true);
  });

  it('retains pure-document payload when every panel returns skipped', () => {
    const summary = summarizeFillResults(panels, [
      { ok: true, skipped: true, panelId: 'panel-grok', reason: 'unsupported' },
      { ok: true, skipped: true, panelId: 'panel-deepseek', reason: 'unsupported' },
      { ok: true, skipped: true, panelId: 'panel-kimi', reason: 'unsupported' },
    ]);

    expect(summary.failedCount).toBe(0);
    expect(summary.skippedCount).toBe(3);
    expect(summary.successfulCount).toBe(0);
    expect(summary.allSucceeded).toBe(true);
    expect(summary.allSkipped).toBe(true);
    expect(shouldClearFillPayload(summary, { hasText: false })).toBe(false);
    expect(shouldClearFillPayload(summary, { hasText: true })).toBe(true);
  });
});

describe('panel action result waiter tri-state and attachment ACK fields', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves skipped status as ok: true, skipped: true with normalized skippedAttachments', async () => {
    const target = new EventTarget();
    const { panel, contentWindow } = createPanel('panel-grok', 'grok');
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'request-current',
      expectedAttachmentIds: ['doc-1'],
    });

    target.dispatchEvent(createActionMessage(contentWindow, {
      status: 'skipped',
      reason: 'type-not-accepted',
      skippedAttachments: [{ id: 'doc-1', name: 'paper.pdf', reason: 'type-not-accepted' }],
    }));

    await expect(waiter.promise).resolves.toEqual({
      ok: true,
      skipped: true,
      panelId: 'panel-grok',
      provider: 'grok',
      reason: 'type-not-accepted',
      succeededImageIds: [],
      succeededAttachmentIds: [],
      skippedAttachments: [{ id: 'doc-1', name: 'paper.pdf', reason: 'type-not-accepted' }],
    });
  });

  it('supports succeededAttachmentIds and partial skippedAttachments on succeeded ACKs', async () => {
    const target = new EventTarget();
    const { panel, contentWindow } = createPanel('panel-grok', 'grok');
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'request-current',
      expectedAttachmentIds: ['img-1', 'doc-1'],
    });

    target.dispatchEvent(createActionMessage(contentWindow, {
      status: 'succeeded',
      succeededAttachmentIds: ['img-1'],
      skippedAttachments: [{ id: 'doc-1', name: 'paper.pdf', reason: 'unsupported' }],
    }));

    await expect(waiter.promise).resolves.toEqual({
      ok: true,
      panelId: 'panel-grok',
      provider: 'grok',
      succeededImageIds: ['img-1'],
      succeededAttachmentIds: ['img-1'],
      skippedAttachments: [{ id: 'doc-1', name: 'paper.pdf', reason: 'unsupported' }],
    });
  });
});

describe('broadcast gate', () => {
  it('prevents concurrent acquire and allows acquire after release', () => {
    const gate = createBroadcastGate();
    expect(gate.isActive()).toBe(false);

    expect(gate.tryAcquire()).toBe(true);
    expect(gate.isActive()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);

    gate.release();
    expect(gate.isActive()).toBe(false);
    expect(gate.tryAcquire()).toBe(true);
  });
});

describe('getPanelBroadcastActionParams & determinePanelMessageType', () => {
  it('returns plain text parameters with ACK enabled for plain text Send All', () => {
    const params = getPanelBroadcastActionParams({
      hasImages: false,
      hasFailedPanels: false,
      autoSubmit: true,
    });
    expect(params).toEqual({
      isFillAction: false,
      shouldAutoSubmit: true,
      messageType: 'INJECT_TEXT',
      action: 'submit',
      waitForActionResult: true,
    });
    expect(determinePanelMessageType({ isFillAction: params.isFillAction })).toBe('INJECT_TEXT');
  });

  it('returns plain text parameters with ACK enabled for plain text Fill Input Boxes', () => {
    const params = getPanelBroadcastActionParams({
      hasImages: false,
      hasFailedPanels: false,
      autoSubmit: false,
    });
    expect(params).toEqual({
      isFillAction: false,
      shouldAutoSubmit: false,
      messageType: 'INJECT_TEXT',
      action: 'fill',
      waitForActionResult: true,
    });
    expect(determinePanelMessageType({ isFillAction: params.isFillAction })).toBe('INJECT_TEXT');
  });

  it('returns image fill parameters for image fill operations', () => {
    const params = getPanelBroadcastActionParams({
      hasImages: true,
      hasFailedPanels: false,
      autoSubmit: true,
    });
    expect(params).toEqual({
      isFillAction: true,
      shouldAutoSubmit: false,
      messageType: 'INJECT_TEXT_WITH_IMAGES',
      action: 'fill',
      waitForActionResult: true,
    });
    expect(determinePanelMessageType({ isFillAction: params.isFillAction })).toBe('INJECT_TEXT_WITH_IMAGES');
  });

  it('returns fill action parameters when hasAttachments is true', () => {
    const params = getPanelBroadcastActionParams({
      hasAttachments: true,
      hasFailedPanels: false,
      autoSubmit: true,
    });
    expect(params).toEqual({
      isFillAction: true,
      shouldAutoSubmit: false,
      messageType: 'INJECT_TEXT_WITH_IMAGES',
      action: 'fill',
      waitForActionResult: true,
    });
  });

  it('returns fill action parameters during text-only retry when hasFailedPanels is true', () => {
    const params = getPanelBroadcastActionParams({
      hasImages: false,
      hasFailedPanels: true,
      autoSubmit: false,
    });
    expect(params).toEqual({
      isFillAction: true,
      shouldAutoSubmit: false,
      messageType: 'INJECT_TEXT_WITH_IMAGES',
      action: 'fill',
      waitForActionResult: true,
    });
    expect(determinePanelMessageType({ isFillAction: params.isFillAction })).toBe('INJECT_TEXT_WITH_IMAGES');
  });

  it('exports bounded plain-text fill and send ACK timeouts and preserves submit-failed reason', async () => {
    expect(PANEL_TEXT_FILL_ACTION_RESULT_TIMEOUT_MS).toBeGreaterThanOrEqual(3000);
    expect(PANEL_TEXT_SEND_ACTION_RESULT_TIMEOUT_MS).toBeGreaterThanOrEqual(PANEL_TEXT_FILL_ACTION_RESULT_TIMEOUT_MS);

    const target = new EventTarget();
    const { panel, contentWindow } = createPanel('panel-grok', 'grok');
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'send-req-failed',
      action: 'submit',
      timeoutMs: PANEL_TEXT_SEND_ACTION_RESULT_TIMEOUT_MS,
    });

    target.dispatchEvent(createActionMessage(contentWindow, {
      requestId: 'send-req-failed',
      action: 'submit',
      status: 'failed',
      reason: 'submit-failed',
    }));

    await expect(waiter.promise).resolves.toMatchObject({
      ok: false,
      panelId: 'panel-grok',
      provider: 'grok',
      reason: 'submit-failed',
    });
  });
});

describe('mergePanelFillOutcomes', () => {
  const panels = [{ id: 'a' }, { id: 'b' }];
  const skippedA = { ok: true, skipped: true, panelId: 'a', reason: 'unsupported' };
  const failedB = { ok: false, panelId: 'b', reason: 'control-not-found' };
  const skippedB = { ok: true, skipped: true, panelId: 'b', reason: 'type-not-accepted' };

  it('merges retry results by panel ID so earlier skips still count toward the summary and clearing', () => {
    const round1 = mergePanelFillOutcomes(null, { revision: 3, panels, results: [skippedA, failedB] });
    const retry = mergePanelFillOutcomes(round1, { revision: 3, panels, results: [skippedB] });
    const merged = [...retry.outcomes.values()];

    expect(merged).toEqual([skippedA, skippedB]);
    const summary = summarizeFillResults(panels, merged, new Set(['b']));
    expect(summary).toMatchObject({ successfulCount: 0, skippedCount: 2, failedCount: 0, allSkipped: true });
    expect(shouldClearFillPayload(summary, { hasText: false })).toBe(false);

    // Without merged outcomes, panel 'a' has no explicit ok outcome so it is
    // not counted as succeeded either; merged outcomes preserve its skipped state.
    const retryOnly = summarizeFillResults(panels, [skippedB], new Set(['b']));
    expect(retryOnly.successfulCount).toBe(0);
    expect(retryOnly.allSkipped).toBe(true);
    expect(shouldClearFillPayload(retryOnly, { hasText: false })).toBe(false);
  });

  it('discards retained outcomes when the payload revision or the panel set changes', () => {
    const round1 = mergePanelFillOutcomes(null, { revision: 1, panels, results: [skippedA, failedB] });

    const nextRevision = mergePanelFillOutcomes(round1, { revision: 2, panels, results: [skippedB] });
    expect([...nextRevision.outcomes.keys()]).toEqual(['b']);

    const changedPanels = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const nextPanels = mergePanelFillOutcomes(round1, { revision: 1, panels: changedPanels, results: [skippedB] });
    expect([...nextPanels.outcomes.keys()]).toEqual(['b']);

    const reordered = mergePanelFillOutcomes(round1, { revision: 1, panels: [{ id: 'b' }, { id: 'a' }], results: [] });
    expect([...reordered.outcomes.keys()]).toEqual(['a', 'b']);
  });

  it('ignores results for panels outside the current panel set', () => {
    const state = mergePanelFillOutcomes(null, {
      revision: 1,
      panels,
      results: [skippedA, { ok: true, panelId: 'gone' }, null],
    });
    expect([...state.outcomes.keys()]).toEqual(['a']);
  });
});

describe('submit target selection, submit ACK timeout, and summarizeSubmitResults (#134)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const panels = [
    { id: 'panel-grok', providerId: 'grok' },
    { id: 'panel-deepseek', providerId: 'deepseek' },
    { id: 'panel-kimi', providerId: 'kimi' },
  ];

  it('targets only ready-to-submit panels when tracked, or all panels otherwise', () => {
    expect(getSubmitTargetPanels(panels, new Set(['panel-grok', 'panel-kimi'])).map(p => p.id))
      .toEqual(['panel-grok', 'panel-kimi']);
    expect(getSubmitTargetPanels(panels, new Set())).toBe(panels);
  });

  it('tracks succeededPanelIds in summarizeFillResults and cleans stale ready/submitted IDs', () => {
    const summary = summarizeFillResults(panels, [
      { ok: true, panelId: 'panel-grok' },
      { ok: true, skipped: true, panelId: 'panel-deepseek', reason: 'unsupported' },
      { ok: false, panelId: 'panel-kimi', reason: 'preview-timeout' },
    ]);
    expect([...summary.succeededPanelIds]).toEqual(['panel-grok']);

    const readyIds = new Set(['panel-grok', 'panel-stale']);
    const submittedIds = new Set(['panel-deepseek', 'panel-gone']);
    cleanStalePanelRetryState(panels, new Map(), new Set(), readyIds, submittedIds);
    expect([...readyIds]).toEqual(['panel-grok']);
    expect([...submittedIds]).toEqual(['panel-deepseek']);
  });

  it('reports submit-timeout when an action="submit" waiter times out', async () => {
    const target = new EventTarget();
    const { panel } = createPanel('panel-grok', 'grok');
    const waiter = createPanelActionResultWaiter({
      target,
      panel,
      requestId: 'submit-req-1',
      action: 'submit',
      timeoutMs: PANEL_SUBMIT_ACTION_RESULT_TIMEOUT_MS,
    });

    await vi.advanceTimersByTimeAsync(PANEL_SUBMIT_ACTION_RESULT_TIMEOUT_MS);
    await expect(waiter.promise).resolves.toMatchObject({
      ok: false,
      panelId: 'panel-grok',
      provider: 'grok',
      reason: 'submit-timeout',
    });
  });

  it('summarizes mixed submit results with per-panel failure reasons', () => {
    const targetPanels = [panels[0], panels[1]];
    const summary = summarizeSubmitResults(targetPanels, [
      { ok: true, panelId: 'panel-grok', provider: 'grok' },
      { ok: false, panelId: 'panel-deepseek', provider: 'deepseek', reason: 'control-not-found' },
    ]);

    expect(summary.totalCount).toBe(2);
    expect(summary.successfulCount).toBe(1);
    expect(summary.failedCount).toBe(1);
    expect([...summary.succeededPanelIds]).toEqual(['panel-grok']);
    expect([...summary.failedPanelIds]).toEqual(['panel-deepseek']);
    expect(summary.failedReasons.get('panel-deepseek')).toBe('control-not-found');
  });
});
