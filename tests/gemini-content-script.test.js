import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchMultiPanelMessage } from './helpers/multi-panel-messages.js';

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

const sampleImage = {
  name: 'sample.png',
  type: 'image/png',
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2Z2ioAAAAASUVORK5CYII=',
};

function createGeminiDom({ sendLabel = '发送', sendDisabled = false, includeSend = true } = {}) {
  document.body.innerHTML = `
    <div class="input-area-container">
      <div class="ql-editor" contenteditable="true" role="textbox"></div>
      <button id="gemini-upload" type="button" aria-label="上传和工具">
        <mat-icon fonticon="plus"></mat-icon>
      </button>
      ${includeSend ? `
        <button id="gemini-send" type="button" aria-label="${sendLabel}">
          <mat-icon fonticon="arrow_upward"></mat-icon>
        </button>
      ` : ''}
    </div>
  `;

  const editor = document.querySelector('.ql-editor');
  const uploadButton = document.getElementById('gemini-upload');
  const sendButton = document.getElementById('gemini-send');

  [editor, uploadButton, sendButton].filter(Boolean).forEach(markVisible);
  if (sendButton) {
    sendButton.disabled = sendDisabled;
  }

  return { editor, uploadButton, sendButton };
}

describe('Gemini content script integration', () => {
  beforeAll(() => {
    window.eval(contentScriptSource);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.happyDOM.setURL('https://gemini.google.com/app');
  });

  it.each([
    ['Chinese aria label', '发送'],
    ['English aria label', 'Send message'],
    ['locale-independent icon fallback', 'Envoyer'],
    ['Italian aria label', 'Invia messaggio'],
    ['Russian aria label', 'Отправить сообщение'],
  ])('clicks the Gemini send button using the %s', (_name, sendLabel) => {
    const { uploadButton, sendButton } = createGeminiDom({ sendLabel });
    const uploadClickSpy = vi.fn();
    const sendClickSpy = vi.fn();
    uploadButton.addEventListener('click', uploadClickSpy);
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({ type: 'TRIGGER_SEND', context: 'multi-panel' });

    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(uploadClickSpy).not.toHaveBeenCalled();
  });

  it('uses the verified Gemini send button after text auto-submit', async () => {
    vi.useFakeTimers();
    const { editor, uploadButton, sendButton } = createGeminiDom();
    const uploadClickSpy = vi.fn();
    const sendClickSpy = vi.fn();
    uploadButton.addEventListener('click', uploadClickSpy);
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'hello gemini',
      autoSubmit: true,
      context: 'multi-panel',
    });
    await vi.advanceTimersByTimeAsync(500);

    expect(editor.textContent).toContain('hello gemini');
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(uploadClickSpy).not.toHaveBeenCalled();
  });

  it('keeps Gemini image injection on the editor paste and drop path', async () => {
    vi.useFakeTimers();
    const { editor, uploadButton, sendButton } = createGeminiDom();
    const pasteSpy = vi.fn();
    const dropSpy = vi.fn();
    const uploadClickSpy = vi.fn();
    const sendClickSpy = vi.fn();
    editor.addEventListener('paste', pasteSpy);
    editor.addEventListener('drop', dropSpy);
    uploadButton.addEventListener('click', uploadClickSpy);
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT_WITH_IMAGES',
      text: '',
      images: [sampleImage],
      autoSubmit: false,
      context: 'multi-panel',
    });
    await vi.runAllTimersAsync();

    expect(pasteSpy).toHaveBeenCalledTimes(1);
    expect(dropSpy).toHaveBeenCalledTimes(1);
    expect(uploadClickSpy).not.toHaveBeenCalled();
    expect(sendClickSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', { includeSend: false }],
    ['disabled', { sendDisabled: true }],
  ])('does not click the upload button when the send button is %s', (_name, options) => {
    const { uploadButton, sendButton } = createGeminiDom(options);
    const uploadClickSpy = vi.fn();
    const sendClickSpy = vi.fn();
    uploadButton.addEventListener('click', uploadClickSpy);
    sendButton?.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({ type: 'TRIGGER_SEND', context: 'multi-panel' });

    expect(sendClickSpy).not.toHaveBeenCalled();
    expect(uploadClickSpy).not.toHaveBeenCalled();
  });

  it('intercepts same-origin /u/1/app?pageId=none target="_blank" account links inside Multi-Panel frames while leaving external links alone', () => {
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    const assignSpy = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
    document.body.innerHTML = `
      <a id="gemini-u1-link" href="https://gemini.google.com/u/1/app?pageId=none" target="_blank">Account 1</a>
      <a id="gemini-external-link" href="https://accounts.google.com/Logout" target="_blank">Sign out</a>
    `;

    const accountLink = document.getElementById('gemini-u1-link');
    const accountClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    accountLink.dispatchEvent(accountClick);

    expect(accountClick.defaultPrevented).toBe(true);
    expect(assignSpy).toHaveBeenCalledWith('https://gemini.google.com/u/1/app?pageId=none');

    assignSpy.mockClear();
    const externalLink = document.getElementById('gemini-external-link');
    const externalClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    externalLink.dispatchEvent(externalClick);

    expect(externalClick.defaultPrevented).toBe(false);
    expect(assignSpy).not.toHaveBeenCalled();

    // Ordinary conversation deep links on the SAME /u/1 account must NOT be hijacked when opened with target="_blank"
    window.happyDOM.setURL('https://gemini.google.com/u/1/app');
    document.body.innerHTML = `
      <a id="gemini-same-account-conv" href="https://gemini.google.com/u/1/app/conv-xyz789" target="_blank">Open chat in new tab</a>
      <a id="gemini-cross-account-conv" href="https://gemini.google.com/u/2/app/conv-xyz789" target="_blank">Switch to account 2 chat</a>
    `;

    const sameAccountConvClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('gemini-same-account-conv').dispatchEvent(sameAccountConvClick);
    expect(sameAccountConvClick.defaultPrevented).toBe(false);
    expect(assignSpy).not.toHaveBeenCalled();

    const crossAccountConvClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    document.getElementById('gemini-cross-account-conv').dispatchEvent(crossAccountConvClick);
    expect(crossAccountConvClick.defaultPrevented).toBe(true);
    expect(assignSpy).toHaveBeenCalledWith('https://gemini.google.com/u/2/app/conv-xyz789');
  });

  it('preserves the active /u/<n> account prefix on Gemini NEW_CHAT URL fallback', () => {
    window.happyDOM.setURL('https://gemini.google.com/u/1/app/conv-abc123');
    createGeminiDom();

    dispatchMultiPanelMessage({ type: 'NEW_CHAT', context: 'multi-panel' });

    expect(window.location.href).toBe('https://gemini.google.com/u/1/app');
  });

  it('scopes Gemini send button lookup to the composer root and skips hidden candidates', () => {
    document.body.innerHTML = `
      <div id="stray-toolbar">
        <button id="stray-send" type="button" aria-label="Send message">Stray</button>
      </div>
      <div class="input-area-container">
        <div class="ql-editor" contenteditable="true" role="textbox"><p>hello</p></div>
        <button id="hidden-send" type="button" aria-label="Send message" style="display: none">Hidden</button>
        <button id="composer-send" type="button" aria-label="Send message">
          <mat-icon fonticon="arrow_upward"></mat-icon>
        </button>
      </div>
    `;

    const strayBtn = document.getElementById('stray-send');
    const editor = document.querySelector('.ql-editor');
    const composerBtn = document.getElementById('composer-send');
    [strayBtn, editor, composerBtn].forEach(markVisible);

    const strayClickSpy = vi.fn();
    const hiddenClickSpy = vi.fn();
    const composerClickSpy = vi.fn();
    strayBtn.addEventListener('click', strayClickSpy);
    document.getElementById('hidden-send').addEventListener('click', hiddenClickSpy);
    composerBtn.addEventListener('click', composerClickSpy);

    dispatchMultiPanelMessage({ type: 'TRIGGER_SEND', context: 'multi-panel' });

    expect(composerClickSpy).toHaveBeenCalledTimes(1);
    expect(strayClickSpy).not.toHaveBeenCalled();
    expect(hiddenClickSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['English Stop response', '<button id="btn" class="send-button" aria-label="Stop response"></button>'],
    ['English Cancel send', '<button id="btn" class="send-button" aria-label="Cancel send"></button>'],
    ['Chinese stop label', '<button id="btn" class="send-button" aria-label="停止回答"></button>'],
    ['Italian stop label', '<button id="btn" class="send-button" aria-label="Interrompi risposta"></button>'],
    ['Russian stop label', '<button id="btn" class="send-button" aria-label="Остановить ответ"></button>'],
    ['stop class on button', '<button id="btn" class="send-button stop" aria-label="Send message"></button>'],
    ['stop class on gem-icon-button host', '<gem-icon-button class="send-button stop"><button id="btn" aria-label="Send message"></button></gem-icon-button>'],
    ['stop mat-icon', '<button id="btn" class="send-button" aria-label="Send message"><mat-icon fonticon="stop"></mat-icon></button>'],
  ])('excludes Gemini stop/cancel control state (%s)', (_name, buttonMarkup) => {
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    document.body.innerHTML = `
      <div class="input-area-container">
        <div class="ql-editor" contenteditable="true" role="textbox"><p>hello</p></div>
        ${buttonMarkup}
      </div>
    `;
    const editor = document.querySelector('.ql-editor');
    const btn = document.getElementById('btn');
    [editor, btn].forEach(markVisible);

    const clickSpy = vi.fn();
    btn.addEventListener('click', clickSpy);

    dispatchMultiPanelMessage({
      type: 'TRIGGER_SEND',
      requestId: 'req-stop-guard',
      context: 'multi-panel',
    });

    expect(clickSpy).not.toHaveBeenCalled();
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-stop-guard',
        provider: 'gemini',
        action: 'submit',
        status: 'failed',
        reason: 'control-not-found',
      }),
      expect.any(String)
    );
  });

  it.each([
    [
      'composer text clears asynchronously',
      (editor) => {
        setTimeout(() => {
          editor.innerHTML = '<p><br></p>';
        }, 250);
      },
    ],
    [
      'user-query element mounts asynchronously',
      () => {
        setTimeout(() => {
          const uq = document.createElement('user-query');
          uq.textContent = 'hello gemini';
          document.body.appendChild(uq);
        }, 250);
      },
    ],
    [
      'Stop response control appears asynchronously',
      (_editor, sendButton) => {
        setTimeout(() => {
          sendButton.setAttribute('aria-label', 'Stop response');
        }, 250);
      },
    ],
    [
      'conversation pathname changes asynchronously',
      () => {
        setTimeout(() => {
          window.happyDOM.setURL('https://gemini.google.com/app/conv-verified-1');
        }, 250);
      },
    ],
  ])('reports Gemini INJECT_TEXT autoSubmit succeeded once %s', async (_label, simulateLanding) => {
    vi.useFakeTimers();
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    const { editor, sendButton } = createGeminiDom({ sendLabel: 'Send message' });
    const sendClickSpy = vi.fn(() => simulateLanding(editor, sendButton));
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'hello gemini',
      autoSubmit: true,
      action: 'submit',
      requestId: 'req-gemini-land-ok',
      context: 'multi-panel',
    });

    // At 500ms click fires, but landing hasn't happened yet -> no premature ACK.
    await vi.advanceTimersByTimeAsync(500);
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(fakeHost.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'PANELIZE_ACTION_RESULT', requestId: 'req-gemini-land-ok' }),
      expect.any(String)
    );

    // At +300ms landing signal arrives -> ACK succeeded!
    await vi.advanceTimersByTimeAsync(300);
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-gemini-land-ok',
        provider: 'gemini',
        action: 'submit',
        status: 'succeeded',
      }),
      expect.any(String)
    );
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
  });

  it('reports submit-failed without double-clicking when Gemini submit click never lands (INJECT_TEXT & TRIGGER_SEND)', async () => {
    vi.useFakeTimers();
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    const { editor, sendButton } = createGeminiDom({ sendLabel: 'Send message' });
    const sendClickSpy = vi.fn(); // Click does nothing (simulates stalled zero-state send)
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'stuck prompt',
      autoSubmit: true,
      action: 'submit',
      requestId: 'req-gemini-stuck-inject',
      context: 'multi-panel',
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(editor.textContent).toContain('stuck prompt');

    // Still waiting before 2000ms verification timeout expires
    await vi.advanceTimersByTimeAsync(1500);
    expect(fakeHost.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'PANELIZE_ACTION_RESULT', requestId: 'req-gemini-stuck-inject' }),
      expect.any(String)
    );

    // After full 2000ms verification window -> honest submit-failed, still only 1 click!
    await vi.advanceTimersByTimeAsync(600);
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-gemini-stuck-inject',
        provider: 'gemini',
        action: 'submit',
        status: 'failed',
        reason: 'submit-failed',
      }),
      expect.any(String)
    );

    // Also verify TRIGGER_SEND reports submit-failed when click does not land
    fakeHost.postMessage.mockClear();
    sendClickSpy.mockClear();
    dispatchMultiPanelMessage({
      type: 'TRIGGER_SEND',
      requestId: 'req-gemini-stuck-trigger',
      context: 'multi-panel',
    });

    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2100);
    expect(sendClickSpy).toHaveBeenCalledTimes(1);
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-gemini-stuck-trigger',
        provider: 'gemini',
        action: 'submit',
        status: 'failed',
        reason: 'submit-failed',
      }),
      expect.any(String)
    );
  });

  it('skips duplicate text injection on retry INJECT_TEXT when composer already ends with prompt, while keeping normal repeated Fill appending (P1-1)', async () => {
    vi.useFakeTimers();
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    const { editor, sendButton } = createGeminiDom({ sendLabel: 'Send message' });
    const submittedTexts = [];
    sendButton.addEventListener('click', () => {
      submittedTexts.push(editor.textContent.trim());
      editor.innerHTML = '<p><br></p>';
    });

    // Simulate previous failed submit leaving prompt text in Gemini composer
    editor.innerHTML = '<p>Single copy prompt</p>';

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'Single copy prompt',
      autoSubmit: true,
      action: 'submit',
      retry: true,
      requestId: 'req-gemini-retry-dedupe',
      context: 'multi-panel',
    });

    // Must NOT have duplicated text into "Single copy promptSingle copy prompt"
    expect(editor.textContent.trim()).toBe('Single copy prompt');

    await vi.advanceTimersByTimeAsync(600);
    expect(submittedTexts).toEqual(['Single copy prompt']);
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-gemini-retry-dedupe',
        provider: 'gemini',
        action: 'submit',
        status: 'succeeded',
      }),
      expect.any(String)
    );

    // Normal consecutive Fill (without retry: true) still appends normally
    fakeHost.postMessage.mockClear();
    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'Chunk ',
      autoSubmit: false,
      action: 'fill',
      requestId: 'req-fill-1',
      context: 'multi-panel',
    });
    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'Chunk ',
      autoSubmit: false,
      action: 'fill',
      requestId: 'req-fill-2',
      context: 'multi-panel',
    });
    expect(editor.textContent).toBe('Chunk Chunk ');
  });

  it('does not treat a pre-existing Stop/Cancel control inside composer as new submit landing (P2-1)', async () => {
    vi.useFakeTimers();
    const fakeHost = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', { configurable: true, value: fakeHost });
    Object.defineProperty(window, 'top', { configurable: true, value: fakeHost });

    document.body.innerHTML = `
      <div class="input-area-container">
        <div class="ql-editor" contenteditable="true" role="textbox"></div>
        <button id="unrelated-cancel" type="button" aria-label="Cancel upload">Cancel</button>
        <button id="gemini-send" type="button" aria-label="Send message">
          <mat-icon fonticon="arrow_upward"></mat-icon>
        </button>
      </div>
    `;
    const editor = document.querySelector('.ql-editor');
    const unrelatedCancel = document.getElementById('unrelated-cancel');
    const sendButton = document.getElementById('gemini-send');
    [editor, unrelatedCancel, sendButton].forEach(markVisible);

    const sendClickSpy = vi.fn(); // Click does NOT land
    sendButton.addEventListener('click', sendClickSpy);

    dispatchMultiPanelMessage({
      type: 'INJECT_TEXT',
      text: 'Check pre-existing cancel control',
      autoSubmit: true,
      action: 'submit',
      requestId: 'req-preexisting-stop',
      context: 'multi-panel',
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(sendClickSpy).toHaveBeenCalledTimes(1);

    // Must NOT immediately falsely succeed because #unrelated-cancel already existed before click
    await vi.advanceTimersByTimeAsync(500);
    expect(fakeHost.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'PANELIZE_ACTION_RESULT', requestId: 'req-preexisting-stop' }),
      expect.any(String)
    );

    await vi.advanceTimersByTimeAsync(1600);
    expect(fakeHost.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'PANELIZE_ACTION_RESULT',
        requestId: 'req-preexisting-stop',
        provider: 'gemini',
        action: 'submit',
        status: 'failed',
        reason: 'submit-failed',
      }),
      expect.any(String)
    );
  });
});
