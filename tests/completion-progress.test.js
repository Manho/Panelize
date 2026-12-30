import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('completion progress', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    document.body.innerHTML = '<span id="completion-progress" class="completion-progress is-standby">0% Standby</span>';
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function makePanel(id) {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    const frames = iframe.contentWindow;
    frames.postMessage = vi.fn((message) => {
      if (message?.type !== 'PANELIZE_PROGRESS_POLL') return;
      queueMicrotask(() => {
        window.dispatchEvent(new MessageEvent('message', {
          data: { ...state.responses[message.providerId], type: 'PANELIZE_PROGRESS_RESULT', context: 'multi-panel', requestId: message.requestId },
          source: frames,
        }));
      });
    });
    return { id, providerId: id, iframe };
  }

  const state = { responses: {} };

  it('moves from standby to active and then complete', async () => {
    const panels = [makePanel('p1'), makePanel('p2')];
    state.responses = {
      p1: { status: 'generating', signature: '' },
      p2: { status: 'generating', signature: '' },
    };
    const progress = await import('../modules/completion-progress.js');
    progress.setupCompletionProgress({ getPanels: () => panels, getActivePanels: () => panels });

    const badge = document.getElementById('completion-progress');
    expect(badge.textContent).toContain('0%');
    expect(badge.classList.contains('is-standby')).toBe(true);

    progress.notifyCompletionRoundStarted(['p1', 'p2']);
    expect(badge.textContent).toBe('0% In progress');
    expect(badge.classList.contains('is-active')).toBe(true);

    await vi.advanceTimersByTimeAsync(50);
    expect(badge.textContent).toBe('0% In progress');

    state.responses = {
      p1: { status: 'complete', signature: 'answer-1' },
      p2: { status: 'generating', signature: '' },
    };
    await vi.advanceTimersByTimeAsync(700);
    expect(badge.textContent).toBe('0% In progress');

    await vi.advanceTimersByTimeAsync(700);
    expect(badge.textContent).toBe('50% In progress');

    state.responses = {
      p1: { status: 'complete', signature: 'answer-1' },
      p2: { status: 'complete', signature: 'answer-2' },
    };
    await vi.advanceTimersByTimeAsync(700);
    expect(badge.textContent).toBe('50% In progress');

    await vi.advanceTimersByTimeAsync(700);
    expect(badge.textContent).toBe('100% Completed');
    expect(badge.classList.contains('is-complete')).toBe(true);
  });
});
