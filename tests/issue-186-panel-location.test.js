import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXTENSION_ORIGIN, dispatchMultiPanelMessage } from './helpers/multi-panel-messages.js';

const composerScriptSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/chatgpt-composer.js'),
  'utf8'
);
const contentScriptSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/text-injection-all-providers.js'),
  'utf8'
);
const driverSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/custom-provider-driver.js'),
  'utf8'
);

function wait(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

/**
 * Changes the URL the way the provider page's main world does: through the
 * History prototype, past any wrapper the content script installed on the
 * `history` instance, and announced only by the Navigation API.
 */
function navigateLikeMainWorld(win, path) {
  win.History.prototype.pushState.call(win.history, {}, '', path);
  win.navigation.dispatchEvent(new win.Event('currententrychange'));
}

describe('text-injection-all-providers.js: live panel location (issue #186)', () => {
  let parent;

  beforeAll(() => {
    window.happyDOM.setURL('https://chatgpt.com/');
    parent = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: parent });
    // happy-dom has no Navigation API; stand in for Chrome's.
    Object.defineProperty(window, 'navigation', { configurable: true, value: new EventTarget() });
    window.eval(composerScriptSource);
    window.eval(contentScriptSource);
  });

  beforeEach(() => {
    parent.postMessage.mockClear();
  });

  function locationMessages() {
    return parent.postMessage.mock.calls
      .filter(([data]) => data?.type === 'PANELIZE_PROVIDER_LOCATION');
  }

  it('answers PANELIZE_GET_LOCATION with the live URL, the requestId and the provider, on the extension origin only', async () => {
    window.History.prototype.pushState.call(window.history, {}, '', '/c/live-conversation');
    dispatchMultiPanelMessage({
      type: 'PANELIZE_GET_LOCATION',
      requestId: 'location-1',
      context: 'multi-panel',
    });
    await wait(10);

    const replies = locationMessages().filter(([data]) => data.requestId === 'location-1');
    expect(replies).toHaveLength(1);
    expect(replies[0][0]).toEqual({
      type: 'PANELIZE_PROVIDER_LOCATION',
      requestId: 'location-1',
      provider: 'chatgpt',
      url: 'https://chatgpt.com/c/live-conversation',
      context: 'multi-panel-provider-status',
    });
    expect(replies[0][1]).toBe(EXTENSION_ORIGIN);
  });

  it('ignores PANELIZE_GET_LOCATION without the multi-panel context or from an untrusted sender', async () => {
    dispatchMultiPanelMessage({ type: 'PANELIZE_GET_LOCATION', requestId: 'no-context' });
    dispatchMultiPanelMessage(
      { type: 'PANELIZE_GET_LOCATION', requestId: 'web-origin', context: 'multi-panel' },
      { origin: 'https://third-party.example' }
    );
    dispatchMultiPanelMessage(
      { type: 'PANELIZE_GET_LOCATION', requestId: 'self', context: 'multi-panel' },
      { source: window, origin: 'https://chatgpt.com' }
    );
    await wait(10);
    expect(locationMessages()).toHaveLength(0);
  });

  it('reports a main-world pushState through the Navigation API currententrychange event', async () => {
    navigateLikeMainWorld(window, '/c/from-main-world');
    await wait(10);
    const urls = locationMessages().map(([data]) => data.url);
    expect(urls).toEqual(['https://chatgpt.com/c/from-main-world']);
    expect(locationMessages()[0][0].requestId).toBeUndefined();
  });
});

describe('custom-provider-driver.js: live panel location (issue #186)', () => {
  const PROVIDER_ID = 'custom-0123456789';

  function createDriver() {
    const win = new Window({ url: 'http://127.0.0.1:3000/chat', width: 1024, height: 768 });
    const parent = { postMessage: vi.fn() };
    Object.defineProperty(win, 'parent', { configurable: true, value: parent });
    Object.defineProperty(win, 'top', { configurable: true, value: parent });
    Object.defineProperty(win, 'navigation', { configurable: true, value: new win.EventTarget() });
    win.chrome = { ...globalThis.chrome };
    win.eval(driverSource);
    const postFromHost = (data, { origin = EXTENSION_ORIGIN, source = parent } = {}) => {
      win.dispatchEvent(new win.MessageEvent('message', { data, origin, source }));
    };
    const locationMessages = () => parent.postMessage.mock.calls
      .filter(([data]) => data?.type === 'PANELIZE_PROVIDER_LOCATION')
      .map(([data, origin]) => ({ data, origin }));
    return { win, parent, postFromHost, locationMessages };
  }

  it('answers PANELIZE_GET_LOCATION with the live URL and requestId, even when the URL was already reported', async () => {
    const env = createDriver();
    try {
      env.postFromHost({
        type: 'PANELIZE_GET_LOCATION',
        requestId: 'custom-location-1',
        providerId: PROVIDER_ID,
        context: 'multi-panel',
      });
      env.postFromHost({
        type: 'PANELIZE_GET_LOCATION',
        requestId: 'custom-location-2',
        providerId: PROVIDER_ID,
        context: 'multi-panel',
      });
      await wait(10);

      const replies = env.locationMessages().filter(({ data }) => data.requestId);
      expect(replies.map(({ data }) => data)).toEqual([
        {
          type: 'PANELIZE_PROVIDER_LOCATION',
          requestId: 'custom-location-1',
          provider: PROVIDER_ID,
          url: 'http://127.0.0.1:3000/chat',
          context: 'multi-panel-provider-status',
        },
        {
          type: 'PANELIZE_PROVIDER_LOCATION',
          requestId: 'custom-location-2',
          provider: PROVIDER_ID,
          url: 'http://127.0.0.1:3000/chat',
          context: 'multi-panel-provider-status',
        },
      ]);
      expect(replies.every(({ origin }) => origin === EXTENSION_ORIGIN)).toBe(true);
    } finally {
      await env.win.happyDOM.close();
    }
  });

  it('ignores PANELIZE_GET_LOCATION from an untrusted sender or without the multi-panel context', async () => {
    const env = createDriver();
    try {
      env.postFromHost(
        { type: 'PANELIZE_GET_LOCATION', requestId: 'spoof', providerId: PROVIDER_ID, context: 'multi-panel' },
        { origin: 'https://third-party.example' }
      );
      env.postFromHost(
        { type: 'PANELIZE_GET_LOCATION', requestId: 'spoof-source', providerId: PROVIDER_ID, context: 'multi-panel' },
        { source: { postMessage() {} } }
      );
      env.postFromHost({ type: 'PANELIZE_GET_LOCATION', requestId: 'no-context', providerId: PROVIDER_ID });
      await wait(10);
      expect(env.locationMessages().filter(({ data }) => data.requestId)).toHaveLength(0);
    } finally {
      await env.win.happyDOM.close();
    }
  });

  it('reports a main-world pushState through the Navigation API currententrychange event', async () => {
    const env = createDriver();
    try {
      env.postFromHost({ type: 'PANELIZE_GET_LOCATION', requestId: 'learn-id', providerId: PROVIDER_ID, context: 'multi-panel' });
      await wait(10);
      env.parent.postMessage.mockClear();

      navigateLikeMainWorld(env.win, '/chat/thread-42');
      await wait(10);
      expect(env.locationMessages().map(({ data }) => data.url)).toEqual([
        'http://127.0.0.1:3000/chat/thread-42',
      ]);
    } finally {
      await env.win.happyDOM.close();
    }
  });
});
