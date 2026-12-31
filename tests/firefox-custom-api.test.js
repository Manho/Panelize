import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initApiPanel } from '../api-panel/api-panel.js';
import { API_PANEL_CONTEXT, API_PANEL_MESSAGES } from '../modules/custom-api-bridge.js';
import { toCustomProviderDescriptor } from '../modules/custom-providers.js';
import { findMessageSourcePanel, isProviderAllowedUrl } from '../modules/provider-open-url.js';
import { setCustomProviderDescriptors } from '../modules/provider-registry.js';

const MOZ_UUID = '7a9e2b1c-4d5e-6f7a-8b9c-0d1e2f3a4b5c';
const MOZ_ORIGIN = `moz-extension://${MOZ_UUID}`;
const API_PANEL_HTML = readFileSync(resolve(process.cwd(), 'api-panel/api-panel.html'), 'utf8');

describe('P1-1: Custom API panels on Firefox (moz-extension://)', () => {
  afterEach(() => {
    setCustomProviderDescriptors([]);
    vi.restoreAllMocks();
  });

  it('runs initApiPanel under moz-extension://, posts READY, accepts INIT, and rejects untrusted origins', async () => {
    const providerId = 'custom-abcdef1234';
    const panelUrl = `${MOZ_ORIGIN}/api-panel/api-panel.html?providerId=${providerId}&theme=dark`;
    const win = new Window({ url: panelUrl });
    win.document.write(API_PANEL_HTML);
    win.document.close();

    const posted = [];
    const fakeParent = {
      postMessage: vi.fn((payload, targetOrigin) => {
        posted.push({ payload, targetOrigin });
      })
    };
    Object.defineProperty(win, 'parent', { configurable: true, value: fakeParent });
    Object.defineProperty(win, 'top', { configurable: true, value: fakeParent });

    const controller = initApiPanel({ rootWindow: win, rootDocument: win.document });

    // 1. Sends READY to exact moz-extension:// origin
    expect(posted).toEqual([
      {
        payload: {
          context: API_PANEL_CONTEXT,
          providerId,
          type: API_PANEL_MESSAGES.READY
        },
        targetOrigin: MOZ_ORIGIN
      }
    ]);

    // 2. Rejects INIT from untrusted origin
    win.dispatchEvent(
      new win.MessageEvent('message', {
        origin: 'https://evil.example',
        source: fakeParent,
        data: {
          context: API_PANEL_CONTEXT,
          providerId,
          type: API_PANEL_MESSAGES.INIT,
          model: 'evil-model',
          apiOrigin: 'https://evil.example',
          theme: 'light'
        }
      })
    );
    expect(win.document.getElementById('api-model-badge').textContent).toBe('model');

    // 3. Accepts INIT from moz-extension:// parent
    win.dispatchEvent(
      new win.MessageEvent('message', {
        origin: MOZ_ORIGIN,
        source: fakeParent,
        data: {
          context: API_PANEL_CONTEXT,
          providerId,
          type: API_PANEL_MESSAGES.INIT,
          model: 'llama3.2-local',
          apiOrigin: 'http://127.0.0.1:18910',
          theme: 'dark'
        }
      })
    );
    expect(win.document.getElementById('api-model-badge').textContent).toBe('llama3.2-local');
    expect(win.document.getElementById('api-origin-badge').textContent).toBe('http://127.0.0.1:18910');

    // 4. Accepts INJECT_TEXT from moz-extension:// host and ACKs succeeded
    posted.length = 0;
    win.dispatchEvent(
      new win.MessageEvent('message', {
        origin: MOZ_ORIGIN,
        source: fakeParent,
        data: {
          context: 'multi-panel',
          type: 'INJECT_TEXT',
          requestId: 'req-api-moz-1',
          text: 'Hello Firefox Custom API'
        }
      })
    );
    expect(win.document.getElementById('composer-input').value).toBe('Hello Firefox Custom API');
    expect(posted).toContainEqual({
      payload: expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-api-moz-1',
        provider: providerId,
        status: 'succeeded'
      }),
      targetOrigin: MOZ_ORIGIN
    });

    controller?.dispose?.();
    await win.happyDOM.close();
  });

  it('validates moz-extension:// Custom API URLs in isProviderAllowedUrl and findMessageSourcePanel', () => {
    const descriptor = toCustomProviderDescriptor(
      {
        id: 'custom-abcdef1234',
        kind: 'api',
        name: 'Local OpenAI API',
        endpointUrl: 'http://127.0.0.1:18910/v1/chat/completions',
        model: 'llama3.2-local',
        frameRuleId: 10002,
        createdAt: 1700000000000
      },
      { extensionOrigin: MOZ_ORIGIN }
    );
    setCustomProviderDescriptors([descriptor]);

    expect(
      isProviderAllowedUrl(
        'custom-abcdef1234',
        `${MOZ_ORIGIN}/api-panel/api-panel.html?providerId=custom-abcdef1234&theme=dark`
      )
    ).toBe(true);
    expect(
      isProviderAllowedUrl(
        'custom-abcdef1234',
        'moz-extension://different-uuid/api-panel/api-panel.html?providerId=custom-abcdef1234'
      )
    ).toBe(false);
    expect(
      isProviderAllowedUrl('custom-abcdef1234', 'https://evil.example/api-panel/api-panel.html')
    ).toBe(false);

    const frameWin = {};
    const panel = { id: 'panel-1', providerId: 'custom-abcdef1234', iframe: { contentWindow: frameWin } };
    expect(findMessageSourcePanel([panel], { source: frameWin, origin: MOZ_ORIGIN })).toBe(panel);
    expect(findMessageSourcePanel([panel], { source: frameWin, origin: 'https://evil.example' })).toBeNull();
  });
});
