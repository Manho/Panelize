import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXTENSION_ORIGIN } from './helpers/multi-panel-messages.js';
import {
  CUSTOM_PROVIDERS_STORAGE_KEY,
  CUSTOM_PROVIDER_ICON,
  CUSTOM_PROVIDER_ICON_DARK,
  toCustomProviderDescriptor,
} from '../modules/custom-providers.js';
import { setCustomProviderDescriptors } from '../modules/provider-registry.js';
import {
  applyCustomProviderFavicon,
  clearCustomProviderFaviconCache,
  getCustomProviderFaviconUrl,
} from '../modules/custom-provider-favicon.js';

const DRIVER_PATH = resolve(process.cwd(), 'content-scripts/custom-provider-driver.js');
const DRIVER_SOURCE = readFileSync(DRIVER_PATH, 'utf8');
const CUSTOM_PROVIDER_ID = 'custom-0123456789';

function setLayoutRect(element, { left = 20, top = 500, width = 600, height = 48 } = {}) {
  const rect = {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON() {
      return this;
    },
  };
  element.getBoundingClientRect = () => rect;
  return element;
}

function createDriverEnvironment({
  url = 'https://www.xiaohongshu.com/ai_chat',
  ancestorOrigins = [EXTENSION_ORIGIN],
} = {}) {
  const win = new Window({ url, width: 1024, height: 768 });
  const parent = { postMessage: vi.fn() };

  Object.defineProperty(win, 'parent', { configurable: true, value: parent });
  Object.defineProperty(win, 'top', { configurable: true, value: parent });
  Object.defineProperty(win.location, 'ancestorOrigins', {
    configurable: true,
    value: ancestorOrigins,
  });

  win.chrome = { ...globalThis.chrome, runtime: globalThis.chrome.runtime };

  return {
    win,
    document: win.document,
    parent,
    evaluateDriver() {
      win.eval(DRIVER_SOURCE);
    },
    postFromHost(data, { origin = EXTENSION_ORIGIN, source = parent } = {}) {
      win.dispatchEvent(
        new win.MessageEvent('message', {
          data,
          origin,
          source,
        })
      );
    },
    async close() {
      await win.happyDOM.close();
    },
  };
}

function findActionResult(env, requestId) {
  const match = env.parent.postMessage.mock.calls.find(
    ([payload]) =>
      payload &&
      payload.type === 'PANELIZE_ACTION_RESULT' &&
      payload.requestId === requestId
  );
  return match ? match[0] : undefined;
}

describe('Issue #148 regression: custom-provider send button safety', () => {
  it('repro: Xiaohongshu Diandian composer clicks .submit-button-wrapper and NEVER clicks the +/upload button', async () => {
    const env = createDriverEnvironment();
    try {
      env.document.body.innerHTML = `
        <div id="composer-box" class="textarea-container ai-chat-input-box">
          <div class="textarea-wrapper">
            <textarea
              id="honeypot-textarea"
              name="aiSearchTextarea"
              class="textarea textarea--v1-caret"
              aria-hidden="true"
              tabindex="-1"
              style="opacity: 0.00001; z-index: -1;"
            ></textarea>
            <textarea
              id="real-textarea"
              name="aiSearchTextarea"
              class="textarea textarea--v1-caret"
              placeholder="与点点对话，获取更丰富的信息"
            ></textarea>
          </div>
          <div id="bottom-box" class="bottom-box">
            <div class="bottom-box-left">
              <button class="ai-input-action-btn">
                <svg class="reds-icon" width="20" height="20">
                  <use href="#addM"></use>
                </svg>
              </button>
            </div>
            <div class="bottom-box-right">
              <div id="outer-submit-box" class="bottom-box-right-submit-button">
                <div id="submit-wrapper" class="submit-button-wrapper disabled disabled-keep-active">
                  <svg class="reds-icon submit-button btn-wrapper" width="18" height="18">
                    <use href="/universal/web-static/svg-sprite.6.68.0.svg#arrow_top"></use>
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      setLayoutRect(env.document.getElementById('composer-box'), { top: 460, width: 680, height: 112 });
      const textarea = setLayoutRect(env.document.getElementById('real-textarea'), { top: 472, width: 640, height: 42 });
      setLayoutRect(env.document.getElementById('bottom-box'), { top: 520, width: 640, height: 40 });
      const addBtn = setLayoutRect(env.document.querySelector('.ai-input-action-btn'), { left: 32, top: 524, width: 32, height: 32 });
      const outerSubmit = setLayoutRect(env.document.getElementById('outer-submit-box'), { left: 620, top: 524, width: 36, height: 36 });
      const submitWrapper = setLayoutRect(env.document.getElementById('submit-wrapper'), { left: 622, top: 526, width: 32, height: 32 });

      textarea.addEventListener('input', () => {
        if (textarea.value.trim().length > 0) {
          submitWrapper.classList.remove('disabled');
        } else {
          submitWrapper.classList.add('disabled');
        }
      });

      let addMenuClicks = 0;
      let submitClicks = 0;
      addBtn.addEventListener('click', () => {
        addMenuClicks += 1;
      });
      outerSubmit.addEventListener('click', (ev) => {
        if (ev.target === submitWrapper || submitWrapper.contains(ev.target)) {
          submitClicks += 1;
        }
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-xhs-1',
        action: 'submit',
        text: '推荐几个上海周末好去处',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-xhs-1')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(textarea.value).toBe('推荐几个上海周末好去处');
      expect(addMenuClicks).toBe(0);
      expect(submitClicks).toBe(1);
      expect(findActionResult(env, 'req-xhs-1')).toEqual(
        expect.objectContaining({
          action: 'submit',
          status: 'succeeded',
        })
      );
    } finally {
      await env.close();
    }
  });

  it('excludes upload/image buttons wrapping or adjacent to <input type="file"> and localized ZH/JA/KO upload buttons', async () => {
    const env = createDriverEnvironment({ url: 'https://custom-ai.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <div id="upload-wrap">
            <button id="opaque-upload-btn" type="button" class="toolbar-icon-btn">
              <svg width="16" height="16"><path d="M0 0h16v16H0z"/></svg>
            </button>
            <input id="file-input" type="file" accept="image/*" style="display:none" />
          </div>
          <button id="wrapping-file-btn" type="button" class="icon-btn">
            <input type="file" accept="image/*" />
          </button>
          <label for="linked-file-input">
            <button id="labeled-file-btn" type="button" class="icon-btn">Pick</button>
          </label>
          <input id="linked-file-input" type="file" style="display:none" />
          <button id="zh-upload-btn" type="button" aria-label="上传图片">图</button>
          <button id="ja-upload-btn" type="button" aria-label="画像をアップロード">画</button>
          <button id="ko-upload-btn" type="button" aria-label="이미지 업로드">사</button>
          <button id="plus-text-btn" type="button">+</button>
          <button id="popover-btn" type="button" aria-haspopup="dialog" aria-expanded="false">...</button>
          <button id="send-btn" type="button" aria-label="发送">发送</button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 760, height: 96 });
      setLayoutRect(env.document.getElementById('composer'), { width: 400, height: 48 });
      setLayoutRect(env.document.getElementById('upload-wrap'), { left: 430, width: 40, height: 36 });

      const clicked = [];
      for (const btn of env.document.querySelectorAll('button')) {
        setLayoutRect(btn, { left: 450, width: 36, height: 32 });
        btn.addEventListener('click', () => clicked.push(btn.id));
      }

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-localized-1',
        action: 'submit',
        text: '测试发送',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-localized-1')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual(['send-btn']);
      expect(findActionResult(env, 'req-localized-1')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('picks an icon-only send button with positive arrow-up/paper-plane cue while skipping upload/plus icon buttons', async () => {
    const env = createDriverEnvironment({ url: 'https://icon-only.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <button id="plus-icon-btn" type="button" class="action-btn">
            <svg width="18" height="18"><use href="#addM"></use></svg>
          </button>
          <button id="arrow-send-btn" type="button" class="action-btn">
            <svg width="18" height="18"><use href="#arrow_top"></use></svg>
          </button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 90 });
      setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const clicked = [];
      for (const btn of env.document.querySelectorAll('button')) {
        setLayoutRect(btn, { left: 520, width: 32, height: 32 });
        btn.addEventListener('click', () => clicked.push(btn.id));
      }

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-icon-send',
        action: 'submit',
        text: 'Icon send test',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-icon-send')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual(['arrow-send-btn']);
      expect(findActionResult(env, 'req-icon-send')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('does NOT click an ambiguous upload-only button when no send button exists and Enter does not submit; preserves filled text and reports failure', async () => {
    const env = createDriverEnvironment({ url: 'https://custom-ai.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <div id="upload-box">
            <button id="mystery-toolbar-btn" type="button" class="action-btn">
              <svg width="20" height="20"><path d="M10 4v12M4 10h12"/></svg>
            </button>
            <input type="file" accept="image/*" hidden />
          </div>
          <button id="unlabeled-btn" type="button" class="icon-btn">
            <svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg>
          </button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 90 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      setLayoutRect(env.document.getElementById('upload-box'), { left: 520, width: 40, height: 36 });
      const mysteryBtn = setLayoutRect(env.document.getElementById('mystery-toolbar-btn'), { left: 520, width: 36, height: 36 });
      const unlabeledBtn = setLayoutRect(env.document.getElementById('unlabeled-btn'), { left: 570, width: 36, height: 36 });

      const clicked = [];
      mysteryBtn.addEventListener('click', () => clicked.push('mystery-toolbar-btn'));
      unlabeledBtn.addEventListener('click', () => clicked.push('unlabeled-btn'));

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-upload-only',
        action: 'submit',
        text: 'Keep my prompt safe',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-upload-only')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual([]);
      expect(composer.value).toBe('Keep my prompt safe');
      expect(findActionResult(env, 'req-upload-only')).toEqual(
        expect.objectContaining({
          action: 'submit',
          status: 'failed',
          reason: 'control-not-found',
        })
      );
    } finally {
      await env.close();
    }
  });

  it('does NOT click an enabled upload button when the real send button stays disabled', async () => {
    const env = createDriverEnvironment({ url: 'https://www.xiaohongshu.com/ai_chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-box" class="textarea-container">
          <textarea id="composer"></textarea>
          <button id="add-btn" class="ai-input-action-btn">
            <svg width="20" height="20"><use href="#addM"></use></svg>
          </button>
          <div id="outer-submit" class="bottom-box-right-submit-button">
            <div id="inner-submit" class="submit-button-wrapper disabled">
              <svg class="submit-button" width="18" height="18"><use href="#arrow_top"></use></svg>
            </div>
          </div>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-box'), { top: 480, width: 700, height: 100 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const addBtn = setLayoutRect(env.document.getElementById('add-btn'), { left: 30, width: 32, height: 32 });
      const outerSubmit = setLayoutRect(env.document.getElementById('outer-submit'), { left: 620, width: 36, height: 36 });
      const innerSubmit = setLayoutRect(env.document.getElementById('inner-submit'), { left: 622, width: 32, height: 32 });

      const clicked = [];
      addBtn.addEventListener('click', () => clicked.push('add-btn'));
      outerSubmit.addEventListener('click', () => clicked.push('outer-submit'));
      innerSubmit.addEventListener('click', () => clicked.push('inner-submit'));

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-disabled-send',
        action: 'submit',
        text: 'Still disabled submit',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-disabled-send')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual([]);
      expect(composer.value).toBe('Still disabled submit');
      expect(findActionResult(env, 'req-disabled-send')).toEqual(
        expect.objectContaining({
          action: 'submit',
          status: 'failed',
          reason: 'control-not-found',
        })
      );
    } finally {
      await env.close();
    }
  });

  it('P1-1: never clicks hint spans ("Press Enter to send", "按 Enter 发送") or <a href> feedback links, and falls back to Enter', async () => {
    const env = createDriverEnvironment({ url: 'https://hints.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <span id="en-hint" class="shortcut-hint">Press Enter to send</span>
          <span id="zh-hint" class="send-hint">按 Enter 发送</span>
          <a id="feedback-link" href="/feedback" class="send-feedback">Send feedback</a>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 100 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const enHint = setLayoutRect(env.document.getElementById('en-hint'), { left: 20, top: 536, width: 120, height: 20 });
      const zhHint = setLayoutRect(env.document.getElementById('zh-hint'), { left: 160, top: 536, width: 100, height: 20 });
      const feedbackLink = setLayoutRect(env.document.getElementById('feedback-link'), { left: 280, top: 536, width: 100, height: 20 });

      const rogueClicks = [];
      for (const el of [enHint, zhHint, feedbackLink]) {
        el.addEventListener('click', (ev) => {
          ev.preventDefault();
          rogueClicks.push(el.id);
        });
      }

      let enterSubmitted = false;
      composer.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          enterSubmitted = true;
          composer.value = '';
        }
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p1-1-hints',
        action: 'submit',
        text: 'Do not click hints',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p1-1-hints')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(rogueClicks).toEqual([]);
      expect(enterSubmitted).toBe(true);
      expect(findActionResult(env, 'req-p1-1-hints')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('P1-1: Pass 3 does NOT preempt a Pass 1/2 Send <button> that starts disabled and enables 200ms after input', async () => {
    const env = createDriverEnvironment({ url: 'https://delayed-send.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <span id="hint-span">Press Enter to send</span>
          <div id="fake-wrapper" class="send-button-wrapper"></div>
          <button id="real-submit-btn" type="submit" disabled>Send</button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 100 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const hintSpan = setLayoutRect(env.document.getElementById('hint-span'), { left: 20, top: 536, width: 120, height: 20 });
      const fakeWrapper = setLayoutRect(env.document.getElementById('fake-wrapper'), { left: 540, top: 530, width: 32, height: 32 });
      const realBtn = setLayoutRect(env.document.getElementById('real-submit-btn'), { left: 600, top: 530, width: 64, height: 32 });

      composer.addEventListener('input', () => {
        setTimeout(() => {
          realBtn.disabled = false;
        }, 200);
      });

      const clicked = [];
      for (const el of [hintSpan, fakeWrapper, realBtn]) {
        el.addEventListener('click', (ev) => {
          ev.preventDefault();
          clicked.push(el.id);
        });
      }

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p1-1-delayed',
        action: 'submit',
        text: 'Wait for real button',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p1-1-delayed')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual(['real-submit-btn']);
      expect(findActionResult(env, 'req-p1-1-delayed')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('P1-2: Pass 3 never clicks a span/div nested inside a negative <button> (Stop generating or Send options menu)', async () => {
    const env = createDriverEnvironment({ url: 'https://nested-span.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <button id="stop-btn" type="button" aria-label="Stop generating">
            <span id="stop-inner-icon" class="send-icon"></span>
          </button>
          <button id="menu-btn" type="button" aria-haspopup="menu">
            <span id="menu-inner-span" class="send-button">Send options</span>
          </button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 100 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const stopBtn = setLayoutRect(env.document.getElementById('stop-btn'), { left: 530, width: 36, height: 32 });
      setLayoutRect(env.document.getElementById('stop-inner-icon'), { left: 538, width: 20, height: 20 });
      const menuBtn = setLayoutRect(env.document.getElementById('menu-btn'), { left: 580, width: 96, height: 32 });
      setLayoutRect(env.document.getElementById('menu-inner-span'), { left: 584, width: 88, height: 24 });

      const clicked = [];
      stopBtn.addEventListener('click', () => clicked.push('stop-btn'));
      menuBtn.addEventListener('click', () => clicked.push('menu-btn'));

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p1-2-nested',
        action: 'submit',
        text: 'Never click stop or menu',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p1-2-nested')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual([]);
      expect(composer.value).toBe('Never click stop or menu');
      expect(findActionResult(env, 'req-p1-2-nested')).toEqual(
        expect.objectContaining({ status: 'failed', reason: 'control-not-found' })
      );
    } finally {
      await env.close();
    }
  });

  it('P1-3: clicks real Send button sharing a row with a hidden <input type="file"> + <label> upload trigger', async () => {
    const env = createDriverEnvironment({ url: 'https://shared-row.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <div id="actions-row">
            <label id="upload-label" for="hidden-file">Upload</label>
            <input id="hidden-file" type="file" hidden />
            <button id="real-send-btn" type="submit" aria-label="Send message">Send</button>
          </div>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      setLayoutRect(env.document.getElementById('actions-row'), { left: 20, top: 530, width: 660, height: 40 });
      setLayoutRect(env.document.getElementById('upload-label'), { left: 24, top: 534, width: 60, height: 32 });
      const sendBtn = setLayoutRect(env.document.getElementById('real-send-btn'), { left: 600, top: 534, width: 64, height: 32 });

      let sendClicks = 0;
      sendBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        sendClicks += 1;
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p1-3-shared-row',
        action: 'submit',
        text: 'Send alongside label file input',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p1-3-shared-row')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(sendClicks).toBe(1);
      expect(findActionResult(env, 'req-p1-3-shared-row')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('P1-3: clicks icon-only type="submit" button with Tailwind utility classes bg-clip-padding / overflow-clip', async () => {
    const env = createDriverEnvironment({ url: 'https://tailwind-submit.example/chat' });
    try {
      env.document.body.innerHTML = `
        <form id="chat-form">
          <textarea id="composer"></textarea>
          <button
            id="btn-tw"
            type="submit"
            class="inline-flex items-center justify-center rounded-full bg-clip-padding overflow-clip"
          >
            <svg width="16" height="16"><path d="M2 8h12"/></svg>
          </button>
        </form>
      `;
      setLayoutRect(env.document.getElementById('chat-form'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const submitBtn = setLayoutRect(env.document.getElementById('btn-tw'), { left: 600, top: 520, width: 36, height: 36 });

      let submitClicks = 0;
      submitBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        submitClicks += 1;
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p1-3-tailwind',
        action: 'submit',
        text: 'Tailwind bg-clip-padding submit',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p1-3-tailwind')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(submitClicks).toBe(1);
      expect(findActionResult(env, 'req-p1-3-tailwind')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env.close();
    }
  });

  it('P2-1: succeeds via Enter fallback when composer clears asynchronously 200ms after Enter without preventDefault()', async () => {
    const env = createDriverEnvironment({ url: 'https://async-enter.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 90 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });

      let submittedText = null;
      composer.addEventListener('keyup', (ev) => {
        if (ev.key === 'Enter') {
          setTimeout(() => {
            submittedText = composer.value;
            composer.value = '';
          }, 200);
        }
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-p2-1-async-enter',
        action: 'submit',
        text: 'Async 200ms Enter clear',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-p2-1-async-enter')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(submittedText).toBe('Async 200ms Enter clear');
      expect(findActionResult(env, 'req-p2-1-async-enter')).toEqual(
        expect.objectContaining({
          action: 'submit',
          status: 'succeeded',
        })
      );
    } finally {
      await env.close();
    }
  });

  it('Round-2 (A): matches <svg class="lucide lucide-arrow-up"> and <i class="fa fa-paper-plane"> and excludes <svg class="lucide lucide-paperclip"> with neutral IDs', async () => {
    // 1. lucide-arrow-up clicked & lucide-paperclip (even on type="submit") excluded
    const env1 = createDriverEnvironment({ url: 'https://lucide.example/chat' });
    try {
      env1.document.body.innerHTML = `
        <form id="box-1">
          <textarea id="input-1"></textarea>
          <button type="submit" id="btn-clip">
            <svg class="lucide lucide-paperclip" width="18" height="18"></svg>
          </button>
          <button type="button" id="btn-a">
            <svg class="lucide lucide-arrow-up" width="18" height="18"></svg>
          </button>
        </form>
      `;
      setLayoutRect(env1.document.getElementById('box-1'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env1.document.getElementById('input-1'), { width: 500, height: 48 });
      const btnClip = setLayoutRect(env1.document.getElementById('btn-clip'), { left: 540, width: 32, height: 32 });
      const btnA = setLayoutRect(env1.document.getElementById('btn-a'), { left: 590, width: 32, height: 32 });

      const clicked = [];
      btnClip.addEventListener('click', (ev) => {
        ev.preventDefault();
        clicked.push('btn-clip');
      });
      btnA.addEventListener('click', () => clicked.push('btn-a'));

      env1.evaluateDriver();
      env1.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-lucide',
        action: 'submit',
        text: 'Lucide arrow-up test',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env1, 'req-r2-lucide')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicked).toEqual(['btn-a']);
      expect(findActionResult(env1, 'req-r2-lucide')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env1.close();
    }

    // 2. fa-paper-plane on <i> element clicked cleanly with neutral ID
    const env2 = createDriverEnvironment({ url: 'https://fa.example/chat' });
    try {
      env2.document.body.innerHTML = `
        <div id="box-2">
          <textarea id="input-2"></textarea>
          <button type="button" id="btn-b">
            <i class="fa fa-paper-plane"></i>
          </button>
        </div>
      `;
      setLayoutRect(env2.document.getElementById('box-2'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env2.document.getElementById('input-2'), { width: 500, height: 48 });
      const btnB = setLayoutRect(env2.document.getElementById('btn-b'), { left: 590, width: 32, height: 32 });

      let clicks = 0;
      btnB.addEventListener('click', () => {
        clicks += 1;
      });

      env2.evaluateDriver();
      env2.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-fa',
        action: 'submit',
        text: 'FontAwesome paper-plane test',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env2, 'req-r2-fa')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicks).toBe(1);
      expect(findActionResult(env2, 'req-r2-fa')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env2.close();
    }
  });

  it('Round-2 (B): Pass 3 resolves send-button-wrapper enclosing a real <button> — waits for 150ms disabled inner button and skips inner Stop button', async () => {
    // 1. Wrapper enclosing a briefly disabled inner <button id="btn-inner">
    const env1 = createDriverEnvironment({ url: 'https://wrapper-delayed.example/chat' });
    try {
      env1.document.body.innerHTML = `
        <div id="box-1">
          <textarea id="input-1"></textarea>
          <div id="wrap-1" class="send-button-wrapper">
            <button type="button" id="btn-inner" disabled></button>
          </div>
        </div>
      `;
      setLayoutRect(env1.document.getElementById('box-1'), { top: 480, width: 700, height: 100 });
      const input = setLayoutRect(env1.document.getElementById('input-1'), { width: 500, height: 48 });
      const wrap = setLayoutRect(env1.document.getElementById('wrap-1'), { left: 580, width: 40, height: 40 });
      const innerBtn = setLayoutRect(env1.document.getElementById('btn-inner'), { left: 584, width: 32, height: 32 });

      input.addEventListener('input', () => {
        setTimeout(() => {
          innerBtn.disabled = false;
        }, 150);
      });

      const clickedTargets = [];
      wrap.addEventListener('click', (ev) => clickedTargets.push(ev.target.id));

      env1.evaluateDriver();
      env1.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-wrap-delayed',
        action: 'submit',
        text: 'Wait for inner button',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env1, 'req-r2-wrap-delayed')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clickedTargets).toEqual(['btn-inner']);
      expect(findActionResult(env1, 'req-r2-wrap-delayed')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env1.close();
    }

    // 2. Wrapper enclosing a Stop button — neither wrapper nor Stop button is clicked
    const env2 = createDriverEnvironment({ url: 'https://wrapper-stop.example/chat' });
    try {
      env2.document.body.innerHTML = `
        <div id="box-2">
          <textarea id="input-2"></textarea>
          <div id="wrap-2" class="send-button-wrapper">
            <button type="button" id="btn-halt" aria-label="Stop generating"></button>
          </div>
        </div>
      `;
      setLayoutRect(env2.document.getElementById('box-2'), { top: 480, width: 700, height: 100 });
      const input = setLayoutRect(env2.document.getElementById('input-2'), { width: 500, height: 48 });
      const wrap = setLayoutRect(env2.document.getElementById('wrap-2'), { left: 580, width: 40, height: 40 });
      setLayoutRect(env2.document.getElementById('btn-halt'), { left: 584, width: 32, height: 32 });

      const clickedTargets = [];
      wrap.addEventListener('click', (ev) => clickedTargets.push(ev.target.id));

      env2.evaluateDriver();
      env2.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-wrap-stop',
        action: 'submit',
        text: 'Do not click stop wrapper',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env2, 'req-r2-wrap-stop')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clickedTargets).toEqual([]);
      expect(input.value).toBe('Do not click stop wrapper');
      expect(findActionResult(env2, 'req-r2-wrap-stop')).toEqual(
        expect.objectContaining({ status: 'failed', reason: 'control-not-found' })
      );
    } finally {
      await env2.close();
    }
  });

  it('Round-2 (C): class send-btn and icon data-icon="paper-plane" exempt real Send button from sibling unlabeled <input type="file"> rejection (neutral IDs)', async () => {
    // 1. <button id="btn-c" class="send-btn"> sharing row with hidden unlabeled <input type="file">
    const env1 = createDriverEnvironment({ url: 'https://class-row.example/chat' });
    try {
      env1.document.body.innerHTML = `
        <div id="box-1">
          <textarea id="input-1"></textarea>
          <div id="row-1">
            <input type="file" hidden />
            <button type="button" id="btn-c" class="send-btn"></button>
          </div>
        </div>
      `;
      setLayoutRect(env1.document.getElementById('box-1'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env1.document.getElementById('input-1'), { width: 500, height: 48 });
      setLayoutRect(env1.document.getElementById('row-1'), { left: 20, top: 530, width: 660, height: 40 });
      const btnC = setLayoutRect(env1.document.getElementById('btn-c'), { left: 600, top: 534, width: 36, height: 32 });

      let clicks = 0;
      btnC.addEventListener('click', () => {
        clicks += 1;
      });

      env1.evaluateDriver();
      env1.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-class-row',
        action: 'submit',
        text: 'Class send-btn with file sibling',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env1, 'req-r2-class-row')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicks).toBe(1);
      expect(findActionResult(env1, 'req-r2-class-row')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env1.close();
    }

    // 2. <button id="btn-d"><span data-icon="paper-plane"></span></button> sharing row with hidden unlabeled <input type="file">
    const env2 = createDriverEnvironment({ url: 'https://icon-row.example/chat' });
    try {
      env2.document.body.innerHTML = `
        <div id="box-2">
          <textarea id="input-2"></textarea>
          <div id="row-2">
            <input type="file" hidden />
            <button type="button" id="btn-d"><span data-icon="paper-plane"></span></button>
          </div>
        </div>
      `;
      setLayoutRect(env2.document.getElementById('box-2'), { top: 480, width: 700, height: 100 });
      setLayoutRect(env2.document.getElementById('input-2'), { width: 500, height: 48 });
      setLayoutRect(env2.document.getElementById('row-2'), { left: 20, top: 530, width: 660, height: 40 });
      const btnD = setLayoutRect(env2.document.getElementById('btn-d'), { left: 600, top: 534, width: 36, height: 32 });

      let clicks = 0;
      btnD.addEventListener('click', () => {
        clicks += 1;
      });

      env2.evaluateDriver();
      env2.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-r2-icon-row',
        action: 'submit',
        text: 'Icon paper-plane with file sibling',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env2, 'req-r2-icon-row')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(clicks).toBe(1);
      expect(findActionResult(env2, 'req-r2-icon-row')).toEqual(
        expect.objectContaining({ status: 'succeeded' })
      );
    } finally {
      await env2.close();
    }
  });
});

describe('Issue #148 regression: P1-4 zero-telemetry cookie-less redirect-free favicon + disabled provider guard', () => {
  afterEach(() => {
    clearCustomProviderFaviconCache();
    setCustomProviderDescriptors([]);
    vi.restoreAllMocks();
  });

  function createFakeImageCtor({ outcome = 'load', width = 32, height = 32 } = {}) {
    return class FakeImage {
      constructor() {
        this._listeners = new Map();
        this.naturalWidth = width;
        this.naturalHeight = height;
      }

      addEventListener(type, fn) {
        this._listeners.set(type, fn);
      }

      set src(value) {
        this._src = value;
        queueMicrotask(() => {
          const handler = this._listeners.get(outcome);
          if (handler) handler();
        });
      }

      get src() {
        return this._src;
      }
    };
  }

  it('resolves strictly same-origin /favicon.ico for custom web providers and null for API or built-in providers', () => {
    const webDescriptor = toCustomProviderDescriptor({
      id: 'custom-1111111111',
      name: '小红书点点AI',
      url: 'https://www.xiaohongshu.com/ai_chat',
      frameRuleId: 10000,
      createdAt: 1700000000000,
    });
    const apiDescriptor = toCustomProviderDescriptor({
      id: 'custom-2222222222',
      kind: 'api',
      name: 'Local Ollama',
      endpointUrl: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3.2',
      hasApiKey: false,
      frameRuleId: 10001,
      createdAt: 1700000000001,
    });
    setCustomProviderDescriptors([webDescriptor, apiDescriptor]);

    const webFavicon = getCustomProviderFaviconUrl(webDescriptor);
    expect(webFavicon).toBe('https://www.xiaohongshu.com/favicon.ico');
    expect(webFavicon).not.toMatch(/google\.com|gstatic\.com|duckduckgo\.com/i);
    expect(getCustomProviderFaviconUrl(apiDescriptor)).toBeNull();
    expect(getCustomProviderFaviconUrl('chatgpt')).toBeNull();
  });

  it('fetches with credentials: omit, redirect: error, referrerPolicy: no-referrer, uses Blob Object URL, and revokes on error/cleanup', async () => {
    const webDescriptor = toCustomProviderDescriptor({
      id: 'custom-3333333333',
      name: '小红书点点AI',
      url: 'https://www.xiaohongshu.com/ai_chat',
      frameRuleId: 10002,
      createdAt: 1700000000002,
    });
    setCustomProviderDescriptors([webDescriptor]);

    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:chrome-extension://test/favicon-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      type: 'basic',
      redirected: false,
      url: 'https://www.xiaohongshu.com/favicon.ico',
      headers: { get: (h) => (h.toLowerCase() === 'content-type' ? 'image/x-icon' : null) },
      blob: async () => new Blob([new Uint8Array([0, 0, 1, 0])], { type: 'image/x-icon' }),
    });

    const img = document.createElement('img');
    img.dataset.providerId = webDescriptor.id;
    img.setAttribute('src', CUSTOM_PROVIDER_ICON);

    const upgraded = await applyCustomProviderFavicon(img, webDescriptor, {
      getFallbackSrc: () => CUSTOM_PROVIDER_ICON_DARK,
      fetchImpl: fetchMock,
      ImageCtor: createFakeImageCtor({ outcome: 'load', width: 32, height: 32 }),
    });

    expect(upgraded).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledOpts] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://www.xiaohongshu.com/favicon.ico');
    expect(calledOpts).toEqual(
      expect.objectContaining({
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      })
    );
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(img.getAttribute('src')).toBe('blob:chrome-extension://test/favicon-1');
    expect(img.dataset.faviconSourceUrl).toBe('https://www.xiaohongshu.com/favicon.ico');
    expect(img.dataset.faviconLoaded).toBe('true');

    // Runtime error on <img> revokes Object URL and reverts cleanly to fallback icon
    img.dispatchEvent(new Event('error'));
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:chrome-extension://test/favicon-1');
    expect(img.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON_DARK);
    expect(img.dataset.faviconLoaded).toBeUndefined();
    expect(img.style.display).not.toBe('none');
  });

  it('rejects redirects, HTML responses, and 0x0 images and keeps bundled fallback icon visible', async () => {
    const redirectDescriptor = toCustomProviderDescriptor({
      id: 'custom-4444444444',
      name: 'Redirect AI',
      url: 'https://redirect.example/chat',
      frameRuleId: 10003,
      createdAt: 1700000000003,
    });
    const htmlDescriptor = toCustomProviderDescriptor({
      id: 'custom-5555555555',
      name: 'HTML Favicon AI',
      url: 'https://html-favicon.example/chat',
      frameRuleId: 10004,
      createdAt: 1700000000004,
    });
    const zeroDimDescriptor = toCustomProviderDescriptor({
      id: 'custom-6666666666',
      name: 'Zero Dim AI',
      url: 'https://zero-dim.example/chat',
      frameRuleId: 10005,
      createdAt: 1700000000005,
    });
    setCustomProviderDescriptors([redirectDescriptor, htmlDescriptor, zeroDimDescriptor]);

    // 1. Redirect error (TypeError thrown by fetch when redirect: 'error')
    const redirectImg = document.createElement('img');
    redirectImg.dataset.providerId = redirectDescriptor.id;
    redirectImg.setAttribute('src', CUSTOM_PROVIDER_ICON);
    const redirectOk = await applyCustomProviderFavicon(redirectImg, redirectDescriptor, {
      fetchImpl: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    });
    expect(redirectOk).toBe(false);
    expect(redirectImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON);
    expect(redirectImg.style.display).not.toBe('none');

    // 2. HTML 200 fallback page returned instead of image
    const htmlImg = document.createElement('img');
    htmlImg.dataset.providerId = htmlDescriptor.id;
    htmlImg.setAttribute('src', CUSTOM_PROVIDER_ICON);
    const htmlOk = await applyCustomProviderFavicon(htmlImg, htmlDescriptor, {
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        type: 'basic',
        redirected: false,
        url: 'https://html-favicon.example/favicon.ico',
        headers: { get: () => 'text/html; charset=utf-8' },
        blob: async () => new Blob(['<html></html>'], { type: 'text/html' }),
      }),
    });
    expect(htmlOk).toBe(false);
    expect(htmlImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON);

    // 3. 0x0 image blob is rejected and its Object URL is immediately revoked
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:chrome-extension://test/zero-dim');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const zeroImg = document.createElement('img');
    zeroImg.dataset.providerId = zeroDimDescriptor.id;
    zeroImg.setAttribute('src', CUSTOM_PROVIDER_ICON_DARK);
    const zeroOk = await applyCustomProviderFavicon(zeroImg, zeroDimDescriptor, {
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        type: 'basic',
        redirected: false,
        url: 'https://zero-dim.example/favicon.ico',
        headers: { get: () => 'image/png' },
        blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      }),
      ImageCtor: createFakeImageCtor({ outcome: 'load', width: 0, height: 0 }),
    });
    expect(zeroOk).toBe(false);
    expect(revokeSpy).toHaveBeenCalledWith('blob:chrome-extension://test/zero-dim');
    expect(zeroImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON_DARK);
  });

  it('skips fetching /favicon.ico for disabled custom web providers in Options even when host permission is granted', async () => {
    vi.resetModules();
    const enMessages = JSON.parse(readFileSync(resolve(process.cwd(), '_locales/en/messages.json'), 'utf8'));
    const optionsHtml = readFileSync(resolve(process.cwd(), 'options/options.html'), 'utf8');
    const bodyMatch = optionsHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    document.body.innerHTML = bodyMatch[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('messages.json')) {
        return { ok: true, json: async () => enMessages };
      }
      return {
        ok: true,
        type: 'basic',
        redirected: false,
        url: String(url),
        headers: { get: () => 'image/x-icon' },
        blob: async () => new Blob([new Uint8Array([0, 0, 1, 0])], { type: 'image/x-icon' }),
      };
    });

    const disabledRecord = {
      id: 'custom-7777777777',
      name: 'Disabled Custom AI',
      url: 'https://disabled-site.example/chat',
      frameRuleId: 10007,
      createdAt: 1700000000007,
    };

    const savedChrome = globalThis.chrome;
    globalThis.chrome = {
      ...savedChrome,
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({ [CUSTOM_PROVIDERS_STORAGE_KEY]: [disabledRecord] }),
          set: vi.fn().mockResolvedValue(undefined),
        },
        sync: {
          get: vi.fn().mockResolvedValue({
            theme: 'light',
            language: 'en',
            enabledProviders: ['chatgpt'], // custom-7777777777 is DISABLED
            providerOrder: ['chatgpt', disabledRecord.id],
            googleProviderMode: 'ai',
          }),
          set: vi.fn().mockResolvedValue(undefined),
        },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      permissions: {
        contains: vi.fn().mockResolvedValue(true), // host permission IS granted
        request: vi.fn().mockResolvedValue(true),
        remove: vi.fn().mockResolvedValue(true),
        onAdded: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      runtime: {
        ...savedChrome.runtime,
        sendMessage: vi.fn().mockResolvedValue({ ok: true }),
      },
    };

    try {
      const { loadCustomProviders } = await import('../modules/custom-providers.js');
      await loadCustomProviders();
      const optionsMod = await import('../options/options.js');
      await optionsMod.renderProviderList();

      const disabledRow = document.querySelector(
        `#provider-list .provider-item[data-provider-id="${disabledRecord.id}"]`
      );
      expect(disabledRow).not.toBeNull();
      expect(disabledRow.querySelector('.provider-icon img').getAttribute('src')).toBe(
        CUSTOM_PROVIDER_ICON
      );
      // Zero favicon fetches for disabled custom providers!
      const faviconCalls = fetchSpy.mock.calls.filter(([url]) =>
        String(url).includes('disabled-site.example/favicon.ico')
      );
      expect(faviconCalls).toEqual([]);
    } finally {
      globalThis.chrome = savedChrome;
    }
  });
});
