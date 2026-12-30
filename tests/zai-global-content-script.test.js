import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXTENSION_ORIGIN, dispatchMultiPanelMessage } from './helpers/multi-panel-messages.js';

const contentScriptSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/text-injection-all-providers.js'),
  'utf8'
);

function markVisible(element) {
  Object.defineProperty(element, 'offsetParent', {
    configurable: true,
    get: () => document.body,
  });
}

function createZaiGlobalDom({ withFileInput = true } = {}) {
  document.body.innerHTML = `
    <button id="zai-new-chat" aria-label="New Chat">New Chat</button>
    <div class="relative flex flex-col">
      ${withFileInput ? '<input type="file" hidden multiple accept=".pdf,.png,.jpg" />' : ''}
      <form>
        <div class="chip-scroll"></div>
        <textarea class="input-scroll" placeholder="How can I help you today?"></textarea>
        <button class="sendMessageButton" type="button">Send</button>
      </form>
    </div>
  `;

  const editor = document.querySelector('textarea');
  const sendButton = document.querySelector('button.sendMessageButton');
  const newChatButton = document.getElementById('zai-new-chat');
  const fileInput = document.querySelector('input[type="file"]');
  const previewList = document.querySelector('.chip-scroll');
  [editor, sendButton, newChatButton].forEach(markVisible);

  fileInput?.addEventListener('change', () => {
    const preview = document.createElement('img');
    preview.dataset.cy = 'image';
    preview.alt = fileInput.files[0].name;
    previewList.append(preview);
  });

  return { editor, sendButton, newChatButton, fileInput, previewList };
}

function dispatchImageInjection(autoSubmit = false) {
  dispatchMultiPanelMessage({
    type: 'INJECT_TEXT_WITH_IMAGES',
    text: '',
    images: [{
      name: 'sample.png',
      type: 'image/png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2Z2ioAAAAASUVORK5CYII=',
    }],
    autoSubmit,
    context: 'multi-panel',
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('Z.ai Global content script integration', () => {
  let parent;

  beforeAll(() => {
    parent = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: parent });
    window.eval(contentScriptSource);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    parent.postMessage.mockClear();
    window.happyDOM.setURL('https://chat.z.ai/');
  });

  it('injects text and clicks the verified send button', () => {
    const { editor, sendButton } = createZaiGlobalDom();
    const clickSpy = vi.fn();
    sendButton.addEventListener('click', clickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'hello z.ai',
      autoSubmit: false,
      context: 'multi-panel',
    });
    dispatchMultiPanelMessage({ type: 'TRIGGER_SEND', context: 'multi-panel' });

    expect(editor.value).toContain('hello z.ai');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('uses the verified chat link for a new chat', () => {
    const { newChatButton } = createZaiGlobalDom();
    const clickSpy = vi.fn((event) => event.preventDefault());
    newChatButton.addEventListener('click', clickSpy);

    dispatchMultiPanelMessage({ type: 'NEW_CHAT', context: 'multi-panel' });

    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('uploads an image and waits for the Z.ai preview', async () => {
    const { fileInput, previewList } = createZaiGlobalDom();

    dispatchImageInjection();
    await wait(1000);

    expect(fileInput.files).toHaveLength(1);
    expect(fileInput.files[0].name).toBe('sample.png');
    expect(previewList.querySelectorAll('img[data-cy="image"]')).toHaveLength(1);
  });

  it('does not auto-submit when image injection fails', async () => {
    const { sendButton } = createZaiGlobalDom({ withFileInput: false });
    const clickSpy = vi.fn();
    sendButton.addEventListener('click', clickSpy);

    dispatchImageInjection(true);
    await wait(1000);

    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('recognizes the zchat.z.ai redirect origin for text injection, send, and live location reporting', async () => {
    window.happyDOM.setURL('https://zchat.z.ai/c/conv-147');
    const { editor, sendButton } = createZaiGlobalDom();
    const clickSpy = vi.fn();
    sendButton.addEventListener('click', clickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'hello zchat.z.ai',
      autoSubmit: false,
      context: 'multi-panel',
    });
    dispatchMultiPanelMessage({ type: 'TRIGGER_SEND', context: 'multi-panel' });

    expect(editor.value).toContain('hello zchat.z.ai');
    expect(clickSpy).toHaveBeenCalledTimes(1);

    parent.postMessage.mockClear();
    dispatchMultiPanelMessage({
      type: 'PANELIZE_GET_LOCATION',
      requestId: 'zai-zchat-loc-1',
      context: 'multi-panel',
    });
    await wait(10);

    const locationReplies = parent.postMessage.mock.calls.filter(
      ([data]) => data?.type === 'PANELIZE_PROVIDER_LOCATION' && data?.requestId === 'zai-zchat-loc-1'
    );
    expect(locationReplies).toHaveLength(1);
    expect(locationReplies[0][0]).toEqual({
      type: 'PANELIZE_PROVIDER_LOCATION',
      requestId: 'zai-zchat-loc-1',
      provider: 'zai-global',
      url: 'https://zchat.z.ai/c/conv-147',
      context: 'multi-panel-provider-status',
    });
    expect(locationReplies[0][1]).toBe(EXTENSION_ORIGIN);
  });

  it('navigates to https://zchat.z.ai/ on NEW_CHAT fallback when no new-chat button exists on zchat.z.ai', () => {
    window.happyDOM.setURL('https://zchat.z.ai/c/conv-147');
    document.body.innerHTML = '<main><textarea class="input-scroll"></textarea></main>';

    dispatchMultiPanelMessage({ type: 'NEW_CHAT', context: 'multi-panel' });

    expect(window.location.href).toBe('https://zchat.z.ai/');
  });

  it('navigates to https://chat.z.ai/ on NEW_CHAT fallback when no new-chat button exists on chat.z.ai', () => {
    window.happyDOM.setURL('https://chat.z.ai/c/conv-147');
    document.body.innerHTML = '<main><textarea class="input-scroll"></textarea></main>';

    dispatchMultiPanelMessage({ type: 'NEW_CHAT', context: 'multi-panel' });

    expect(window.location.href).toBe('https://chat.z.ai/');
  });
});
