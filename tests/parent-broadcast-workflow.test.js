import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

  describe('plain-text partial-failure retry targeting (P1-1)', () => {
    const multiPanelHtml = readFileSync(resolve(process.cwd(), 'multi-panel/multi-panel.html'), 'utf8');

    async function bootMultiPanelForTextRetry(providerIds, layout = providerIds.length === 1 ? '1x1' : '1x2') {
      vi.resetModules();
      const bodyMatch = multiPanelHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      document.body.innerHTML = bodyMatch ? bodyMatch[1] : '';

      const syncStore = {
        enabledProviders: [...providerIds],
        providerOrder: [...providerIds],
        multiPanelProviders: [...providerIds],
        multiPanelSlots: providerIds.map((providerId) => ({ providerId })),
        multiPanelLayout: layout,
      };
      const localStore = {};
      const sessionStore = {};
      const matchKeys = (store, keys) => {
        if (keys == null) return { ...store };
        if (typeof keys === 'string') return { [keys]: store[keys] };
        if (Array.isArray(keys)) {
          return Object.fromEntries(keys.map((k) => [k, store[k]]));
        }
        return Object.fromEntries(
          Object.entries(keys).map(([k, def]) => [k, k in store ? store[k] : def])
        );
      };

      global.chrome = {
        ...global.chrome,
        i18n: {
          getMessage: vi.fn(() => ''),
          getUILanguage: vi.fn(() => 'en'),
        },
        storage: {
          sync: {
            get: vi.fn(async (keys) => matchKeys(syncStore, keys)),
            set: vi.fn(async (obj) => Object.assign(syncStore, obj)),
            remove: vi.fn(async (keys) => {
              for (const k of [].concat(keys)) delete syncStore[k];
            }),
          },
          local: {
            get: vi.fn(async (keys) => matchKeys(localStore, keys)),
            set: vi.fn(async (obj) => Object.assign(localStore, obj)),
            remove: vi.fn(async (keys) => {
              for (const k of [].concat(keys)) delete localStore[k];
            }),
          },
          session: {
            get: vi.fn(async (keys) => matchKeys(sessionStore, keys)),
            set: vi.fn(async (obj) => Object.assign(sessionStore, obj)),
            remove: vi.fn(async (keys) => {
              for (const k of [].concat(keys)) delete sessionStore[k];
            }),
          },
          onChanged: { addListener: vi.fn() },
        },
        permissions: {
          contains: vi.fn(async () => true),
          request: vi.fn(async () => true),
        },
        windows: {
          getCurrent: vi.fn(async () => ({ id: 1, type: 'normal' })),
        },
        tabs: {
          getCurrent: vi.fn(async () => ({ id: 10, windowId: 1 })),
          create: vi.fn(async () => ({ id: 11 })),
        },
      };

      const mod = await import('../multi-panel/multi-panel.js');
      document.dispatchEvent(new Event('DOMContentLoaded'));
      await vi.waitFor(() => {
        expect(document.querySelectorAll('#panel-grid .panel-item').length).toBe(providerIds.length);
      });

      const byProvider = {};
      document.querySelectorAll('#panel-grid .panel-item').forEach((panelEl, index) => {
        const providerId = providerIds[index];
        const iframe = panelEl.querySelector('iframe');
        const behavior = {
          shouldSucceed: true,
          deferAck: false,
          pendingAcks: [],
          origin: providerId === 'chatgpt' ? 'https://chatgpt.com' : 'https://gemini.google.com',
        };
        const fakeWindow = {
          postMessage: vi.fn((message, targetOrigin) => {
            if (
              message?.type === 'INJECT_TEXT' &&
              message?.context === 'multi-panel' &&
              message?.requestId &&
              targetOrigin === behavior.origin
            ) {
              const dispatchAck = () => {
                window.dispatchEvent(
                  new MessageEvent('message', {
                    source: fakeWindow,
                    origin: behavior.origin,
                    data: {
                      type: 'PANELIZE_ACTION_RESULT',
                      context: 'multi-panel-action-result',
                      requestId: message.requestId,
                      provider: providerId,
                      action: message.action || (message.autoSubmit ? 'submit' : 'fill'),
                      status: behavior.shouldSucceed ? 'succeeded' : 'failed',
                      ...(behavior.shouldSucceed ? {} : { reason: 'control-not-found' }),
                    },
                  })
                );
              };
              if (behavior.deferAck) {
                behavior.pendingAcks.push(dispatchAck);
              } else {
                queueMicrotask(dispatchAck);
              }
            }
          }),
        };
        Object.defineProperty(iframe, 'contentWindow', { configurable: true, value: fakeWindow });
        iframe.focus = vi.fn();
        byProvider[providerId] = { fakeWindow, behavior };
      });

      return { mod, byProvider };
    }

    it('preserves newly edited #unified-input text when a prior plain-text broadcast finishes after the user starts typing', async () => {
      const { mod, byProvider } = await bootMultiPanelForTextRetry(['chatgpt', 'gemini']);
      const input = document.getElementById('unified-input');

      // ChatGPT ACK is still in flight (e.g. 500ms scheduleAutoSubmit) while Gemini ACKs immediately
      byProvider.chatgpt.behavior.deferAck = true;
      input.value = 'First turn before drag';
      const firstSend = mod.broadcastMessage(input.value, true);

      await vi.waitFor(() => {
        expect(byProvider.chatgpt.behavior.pendingAcks.length).toBe(1);
      });

      // User starts typing the next prompt before Turn 1 ACKs settle
      input.value = 'Follow-up after drag';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      // Now Turn 1's ChatGPT ACK arrives and succeeds
      byProvider.chatgpt.behavior.pendingAcks.shift()();
      await firstSend;

      // Turn 1 completion MUST NOT wipe the user's new follow-up draft
      expect(input.value).toBe('Follow-up after drag');

      // Follow-up send delivers the preserved text to both panels
      byProvider.chatgpt.behavior.deferAck = false;
      byProvider.chatgpt.fakeWindow.postMessage.mockClear();
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      await mod.broadcastMessage(input.value, true);

      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', text: 'Follow-up after drag' }),
        'https://chatgpt.com'
      );
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', text: 'Follow-up after drag' }),
        'https://gemini.google.com'
      );
      expect(input.value).toBe('');
    });

    it('does not persist stale textRetryState if the user edits #unified-input while a partial failure is still in flight', async () => {
      const { mod, byProvider } = await bootMultiPanelForTextRetry(['chatgpt', 'gemini']);
      const input = document.getElementById('unified-input');

      byProvider.chatgpt.behavior.deferAck = true;
      byProvider.chatgpt.behavior.shouldSucceed = false;
      input.value = 'First prompt';
      const firstSend = mod.broadcastMessage(input.value, true);

      await vi.waitFor(() => {
        expect(byProvider.chatgpt.behavior.pendingAcks.length).toBe(1);
      });

      input.value = 'Second prompt';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      byProvider.chatgpt.behavior.pendingAcks.shift()();
      await firstSend;

      expect(input.value).toBe('Second prompt');

      // Subsequent send must target both panels (not only the previously failed panel)
      byProvider.chatgpt.behavior.deferAck = false;
      byProvider.chatgpt.behavior.shouldSucceed = true;
      byProvider.chatgpt.fakeWindow.postMessage.mockClear();
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      await mod.broadcastMessage(input.value, true);

      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalled();
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalled();
      expect(input.value).toBe('');
    });

    it('retries only failed panels on subsequent Send All with unchanged text and resets when input changes', async () => {
      const { mod, byProvider } = await bootMultiPanelForTextRetry(['chatgpt', 'gemini']);
      const input = document.getElementById('unified-input');
      const status = document.getElementById('send-status');

      // Round 1: ChatGPT fails, Gemini succeeds -> partial status & draft preserved
      byProvider.chatgpt.behavior.shouldSucceed = false;
      byProvider.gemini.behavior.shouldSucceed = true;
      input.value = 'Retry only failed panel';
      await mod.broadcastMessage(input.value, true);

      expect(status.textContent).toBe('Sent to 1/2; 1 failed');
      expect(status.className).toContain('partial');
      expect(input.value).toBe('Retry only failed panel');
      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: undefined }),
        expect.any(String)
      );
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: undefined }),
        expect.any(String)
      );

      // Round 2: Same draft clicked again while ChatGPT now succeeds -> Gemini is NOT re-sent,
      // and ChatGPT receives retry: true so already-present draft text is not duplicated!
      byProvider.chatgpt.fakeWindow.postMessage.mockClear();
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      byProvider.chatgpt.behavior.shouldSucceed = true;

      await mod.broadcastMessage(input.value, true);

      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: true }),
        expect.any(String)
      );
      expect(byProvider.gemini.fakeWindow.postMessage).not.toHaveBeenCalled();
      expect(status.textContent).toBe('Sent to 1 AI');
      expect(status.className).toContain('success');
      expect(input.value).toBe('');

      // Round 3: Partial failure followed by editing #unified-input invalidates retry state -> both panels targeted with retry: undefined
      byProvider.chatgpt.behavior.shouldSucceed = false;
      input.value = 'First draft';
      await mod.broadcastMessage(input.value, false);
      expect(status.textContent).toBe('Filled 1/2; 1 failed');

      byProvider.chatgpt.fakeWindow.postMessage.mockClear();
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      byProvider.chatgpt.behavior.shouldSucceed = true;
      input.value = 'Edited draft';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      await mod.broadcastMessage(input.value, false);
      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: undefined }),
        expect.any(String)
      );
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: undefined }),
        expect.any(String)
      );
      expect(status.textContent).toBe('Filled 2 inputs');
      expect(input.value).toBe('');
    });

    it('persists textRetryState and passes retry: true after 1x1 single-panel failure (totalSuccessful === 0)', async () => {
      const { mod, byProvider } = await bootMultiPanelForTextRetry(['gemini'], '1x1');
      const input = document.getElementById('unified-input');
      const status = document.getElementById('send-status');

      // Round 1: Single 1x1 panel fails -> totalSuccessful === 0, draft preserved
      byProvider.gemini.behavior.shouldSucceed = false;
      input.value = 'Single panel retry prompt';
      await mod.broadcastMessage(input.value, true);

      expect(status.textContent).toBe('Failed to send');
      expect(status.className).toContain('error');
      expect(input.value).toBe('Single panel retry prompt');
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: undefined }),
        'https://gemini.google.com'
      );

      // Round 2: Retrying unchanged draft passes retry: true so retained draft is not duplicated
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      byProvider.gemini.behavior.shouldSucceed = true;
      await mod.broadcastMessage(input.value, true);

      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: true }),
        'https://gemini.google.com'
      );
      expect(status.textContent).toBe('Sent to 1 AI');
      expect(status.className).toContain('success');
      expect(input.value).toBe('');
    });

    it('persists textRetryState and passes retry: true to every failed panel when all panels fail (totalSuccessful === 0)', async () => {
      const { mod, byProvider } = await bootMultiPanelForTextRetry(['chatgpt', 'gemini'], '1x2');
      const input = document.getElementById('unified-input');
      const status = document.getElementById('send-status');

      // Round 1: Both panels fail -> totalSuccessful === 0
      byProvider.chatgpt.behavior.shouldSucceed = false;
      byProvider.gemini.behavior.shouldSucceed = false;
      input.value = 'All panels failed prompt';
      await mod.broadcastMessage(input.value, true);

      expect(status.textContent).toBe('Failed to send');
      expect(status.className).toContain('error');
      expect(input.value).toBe('All panels failed prompt');

      // Round 2: Unchanged draft retries both failed panels with retry: true
      byProvider.chatgpt.fakeWindow.postMessage.mockClear();
      byProvider.gemini.fakeWindow.postMessage.mockClear();
      byProvider.chatgpt.behavior.shouldSucceed = true;
      byProvider.gemini.behavior.shouldSucceed = true;
      await mod.broadcastMessage(input.value, true);

      expect(byProvider.chatgpt.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: true }),
        'https://chatgpt.com'
      );
      expect(byProvider.gemini.fakeWindow.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'INJECT_TEXT', retry: true }),
        'https://gemini.google.com'
      );
      expect(status.textContent).toBe('Sent to 2 AIs');
      expect(status.className).toContain('success');
      expect(input.value).toBe('');
    });
  });
});
