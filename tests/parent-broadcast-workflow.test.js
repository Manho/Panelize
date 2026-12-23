import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { broadcastMessage, isSendFocusTrackedProvider, sendToPanel } from '../multi-panel/multi-panel.js';
import { getPanelBroadcastActionParams } from '../modules/panel-action-results.js';

describe('parent page sendToPanel & broadcastMessage production implementation workflow', () => {
  let panel;
  let iframe;

  beforeEach(() => {
    document.body.innerHTML = `
      <textarea id="unified-input"></textarea>
      <button id="send-all-btn"></button>
      <button id="fill-input-btn"></button>
      <div id="send-status"></div>
    `;

    iframe = { contentWindow: { postMessage: vi.fn() } };
    panel = { id: 'panel-1', providerId: 'grok', iframe };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('sendToPanel production export', () => {
    it('posts INJECT_TEXT and waits for real submit ACK for plain text Send All', async () => {
      const broadcastParams = getPanelBroadcastActionParams({
        hasImages: false,
        hasFailedPanels: false,
        autoSubmit: true,
      });

      const sendFocusRequestId = 'send-focus-123';

      const sendPromise = sendToPanel(
        panel,
        'Plain text prompt',
        [],
        broadcastParams.shouldAutoSubmit,
        sendFocusRequestId,
        false,
        6000,
        {
          isFillAction: broadcastParams.isFillAction,
          action: broadcastParams.action,
          waitForActionResult: broadcastParams.waitForActionResult,
        }
      );

      expect(iframe.contentWindow.postMessage).toHaveBeenCalledWith(
        {
          type: 'INJECT_TEXT',
          text: 'Plain text prompt',
          images: [],
          autoSubmit: true,
          requestId: 'send-focus-123',
          action: 'submit',
          retry: undefined,
          providerMode: null,
          context: 'multi-panel',
        },
        'https://grok.com'
      );

      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_ACTION_RESULT',
            context: 'multi-panel-action-result',
            requestId: 'send-focus-123',
            provider: 'grok',
            action: 'submit',
            status: 'succeeded',
          },
          source: iframe.contentWindow,
          origin: 'https://grok.com',
        })
      );

      const result = await sendPromise;

      expect(result).toEqual({
        ok: true,
        panelId: 'panel-1',
        provider: 'grok',
        succeededImageIds: [],
      });
    });

    it('reports failure instead of false success when plain text Fill receives a failed ACK or times out', async () => {
      vi.useFakeTimers();
      try {
        const broadcastParams = getPanelBroadcastActionParams({
          hasImages: false,
          hasFailedPanels: false,
          autoSubmit: false,
        });

        const failedPromise = sendToPanel(
          panel,
          'Fill prompt',
          [],
          broadcastParams.shouldAutoSubmit,
          'fill-req-fail',
          false,
          4000,
          {
            isFillAction: broadcastParams.isFillAction,
            action: broadcastParams.action,
            waitForActionResult: broadcastParams.waitForActionResult,
          }
        );

        window.dispatchEvent(
          new MessageEvent('message', {
            data: {
              type: 'PANELIZE_ACTION_RESULT',
              context: 'multi-panel-action-result',
              requestId: 'fill-req-fail',
              provider: 'grok',
              action: 'fill',
              status: 'failed',
              reason: 'control-not-found',
            },
            source: iframe.contentWindow,
            origin: 'https://grok.com',
          })
        );

        await expect(failedPromise).resolves.toMatchObject({
          ok: false,
          panelId: 'panel-1',
          provider: 'grok',
          reason: 'control-not-found',
        });

        const timeoutPromise = sendToPanel(
          panel,
          'Timeout prompt',
          [],
          broadcastParams.shouldAutoSubmit,
          'fill-req-timeout',
          false,
          4000,
          {
            isFillAction: broadcastParams.isFillAction,
            action: broadcastParams.action,
            waitForActionResult: broadcastParams.waitForActionResult,
          }
        );

        await vi.advanceTimersByTimeAsync(4000);
        await expect(timeoutPromise).resolves.toMatchObject({
          ok: false,
          panelId: 'panel-1',
          provider: 'grok',
          reason: 'preview-timeout',
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('posts once to each origin the provider page may be on and never to any origin', async () => {
      const chatgptFrame = { contentWindow: { postMessage: vi.fn() } };
      const chatgptPanel = { id: 'panel-2', providerId: 'chatgpt', iframe: chatgptFrame };

      const result = await sendToPanel(chatgptPanel, 'Fan-out prompt', [], true, 'send-focus-fan-out', false, 8000, {
        isFillAction: false,
        waitForActionResult: false,
      });

      expect(result.ok).toBe(true);
      expect(chatgptFrame.contentWindow.postMessage.mock.calls.map((call) => call[1]))
        .toEqual(['https://chatgpt.com', 'https://chat.openai.com']);
      chatgptFrame.contentWindow.postMessage.mock.calls.forEach((call) => {
        expect(call[0]).toMatchObject({ type: 'INJECT_TEXT', text: 'Fan-out prompt', context: 'multi-panel' });
      });
    });

    it('keeps fanning out to every allowed origin even when a stale reported URL names one of them', async () => {
      const chatgptFrame = { contentWindow: { postMessage: vi.fn() } };
      // The frame last reported chatgpt.com but has since redirected to chat.openai.com.
      const chatgptPanel = {
        id: 'panel-2b',
        providerId: 'chatgpt',
        iframe: chatgptFrame,
        lastReportedAllowedUrl: 'https://chatgpt.com/c/stale-thread',
      };

      await sendToPanel(chatgptPanel, 'Redirected prompt', [], true, 'send-focus-stale-origin', false, 8000, {
        isFillAction: false,
        waitForActionResult: false,
      });

      expect(chatgptFrame.contentWindow.postMessage.mock.calls.map((call) => call[1]))
        .toEqual(['https://chatgpt.com', 'https://chat.openai.com']);
    });

    it('posts nothing to a panel whose provider has no known origin', async () => {
      const unknownFrame = { contentWindow: { postMessage: vi.fn() } };
      await sendToPanel({ id: 'panel-3', providerId: 'unknown', iframe: unknownFrame }, 'Prompt', [], true,
        'send-focus-unknown', false, 8000, { isFillAction: false, waitForActionResult: false });

      expect(unknownFrame.contentWindow.postMessage).not.toHaveBeenCalled();
    });

    it('posts INJECT_TEXT for plain text Enter trigger and waits for submit ACK', async () => {
      const broadcastParams = getPanelBroadcastActionParams({
        hasImages: false,
        hasFailedPanels: false,
        autoSubmit: true,
      });

      const sendPromise = sendToPanel(
        panel,
        'Enter prompt',
        [],
        broadcastParams.shouldAutoSubmit,
        'send-focus-456',
        false,
        6000,
        {
          isFillAction: broadcastParams.isFillAction,
          action: broadcastParams.action,
          waitForActionResult: broadcastParams.waitForActionResult,
        }
      );

      expect(iframe.contentWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'INJECT_TEXT',
          text: 'Enter prompt',
          images: [],
          autoSubmit: true,
          action: 'submit',
        }),
        'https://grok.com'
      );

      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_ACTION_RESULT',
            context: 'multi-panel-action-result',
            requestId: 'send-focus-456',
            provider: 'grok',
            action: 'submit',
            status: 'succeeded',
          },
          source: iframe.contentWindow,
          origin: 'https://grok.com',
        })
      );

      const result = await sendPromise;
      expect(result.ok).toBe(true);
    });

    it('posts INJECT_TEXT_WITH_IMAGES and waits for ACK completion during text-only retry after image fill', async () => {
      const broadcastParams = getPanelBroadcastActionParams({
        hasImages: false,
        hasFailedPanels: true,
        autoSubmit: false,
      });

      const fillActionRequestId = 'fill-action-789';

      const sendPromise = sendToPanel(
        panel,
        'Text retry content',
        [],
        broadcastParams.shouldAutoSubmit,
        fillActionRequestId,
        true,
        8000,
        {
          isFillAction: broadcastParams.isFillAction,
          waitForActionResult: broadcastParams.waitForActionResult,
        }
      );

      expect(iframe.contentWindow.postMessage).toHaveBeenCalledWith(
        {
          type: 'INJECT_TEXT_WITH_IMAGES',
          text: 'Text retry content',
          images: [],
          autoSubmit: false,
          requestId: 'fill-action-789',
          action: 'fill',
          retry: true,
          providerMode: null,
          context: 'multi-panel',
        },
        'https://grok.com'
      );

      // Simulate content script sending matching ACK back to window
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'PANELIZE_ACTION_RESULT',
            context: 'multi-panel-action-result',
            requestId: 'fill-action-789',
            provider: 'grok',
            action: 'fill',
            status: 'succeeded',
            succeededImageIds: [],
          },
          source: iframe.contentWindow,
          origin: 'https://grok.com',
        })
      );

      const result = await sendPromise;

      expect(result).toEqual({
        ok: true,
        panelId: 'panel-1',
        provider: 'grok',
        succeededImageIds: [],
      });
    });
  });

  describe('broadcastMessage production export smoke tests', () => {
    it('executes broadcastMessage for plain text prompt without ReferenceError or error status', async () => {
      const statusEl = document.getElementById('send-status');

      await broadcastMessage('Test plain text broadcast', true);

      // Verify buttons are re-enabled in finally block
      expect(document.getElementById('send-all-btn').disabled).toBe(false);
      expect(document.getElementById('fill-input-btn').disabled).toBe(false);
      // Status should be Sent to... or Filled..., not "Error occurred"
      expect(statusEl.textContent).not.toBe('Error occurred');
    });

    it('handles empty input gracefully without throwing ReferenceError', async () => {
      const statusEl = document.getElementById('send-status');

      await broadcastMessage('', true);

      expect(document.getElementById('send-all-btn').disabled).toBe(false);
      expect(statusEl.textContent).not.toBe('Error occurred');
    });

    it('tracks send-focus busy/idle lifecycle for both chatgpt and aistudio only', () => {
      expect(isSendFocusTrackedProvider('chatgpt')).toBe(true);
      expect(isSendFocusTrackedProvider('aistudio')).toBe(true);
      expect(isSendFocusTrackedProvider('claude')).toBe(false);
      expect(isSendFocusTrackedProvider('gemini')).toBe(false);
    });
  });
});
