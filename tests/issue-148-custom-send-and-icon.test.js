import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXTENSION_ORIGIN } from './helpers/multi-panel-messages.js';
import {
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

  it('succeeds via Enter fallback when composer handles Enter key (preventDefault / clears input) with no send button', async () => {
    const env = createDriverEnvironment({ url: 'https://enter-only.example/chat' });
    try {
      env.document.body.innerHTML = `
        <div id="composer-bar">
          <textarea id="composer"></textarea>
          <button class="ai-input-action-btn" type="button">
            <svg width="20" height="20"><use href="#addM"></use></svg>
          </button>
        </div>
      `;
      setLayoutRect(env.document.getElementById('composer-bar'), { top: 480, width: 700, height: 90 });
      const composer = setLayoutRect(env.document.getElementById('composer'), { width: 500, height: 48 });
      const uploadBtn = setLayoutRect(env.document.querySelector('.ai-input-action-btn'), { left: 520, width: 32, height: 32 });

      let uploadClicks = 0;
      uploadBtn.addEventListener('click', () => {
        uploadClicks += 1;
      });

      let submittedText = null;
      composer.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          submittedText = composer.value;
          composer.value = '';
        }
      });

      env.evaluateDriver();
      env.postFromHost({
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        providerId: CUSTOM_PROVIDER_ID,
        requestId: 'req-enter-works',
        action: 'submit',
        text: 'Submit with Enter',
        autoSubmit: true,
      });

      await vi.waitFor(() => expect(findActionResult(env, 'req-enter-works')).toBeDefined(), {
        timeout: 3000,
        interval: 30,
      });

      expect(uploadClicks).toBe(0);
      expect(submittedText).toBe('Submit with Enter');
      expect(findActionResult(env, 'req-enter-works')).toEqual(
        expect.objectContaining({
          action: 'submit',
          status: 'succeeded',
        })
      );
    } finally {
      await env.close();
    }
  });
});

describe('Issue #148 regression: zero-telemetry custom provider favicon + clean fallback', () => {
  afterEach(() => {
    clearCustomProviderFaviconCache();
    setCustomProviderDescriptors([]);
  });

  function createFakeImageCtor({ outcome = 'load', width = 32, height = 32, probes = [] } = {}) {
    return class FakeImage {
      constructor() {
        this._listeners = new Map();
        this.referrerPolicy = '';
        this.naturalWidth = width;
        this.naturalHeight = height;
      }

      addEventListener(type, fn) {
        this._listeners.set(type, fn);
      }

      set src(value) {
        this._src = value;
        probes.push({ src: value, referrerPolicy: this.referrerPolicy });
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
    // Zero telemetry: must never point to Google/DuckDuckGo/third-party favicon proxies
    expect(webFavicon).not.toMatch(/google\.com|gstatic\.com|duckduckgo\.com/i);

    expect(getCustomProviderFaviconUrl(apiDescriptor)).toBeNull();
    expect(getCustomProviderFaviconUrl('chatgpt')).toBeNull();
  });

  it('upgrades custom web provider icon to same-origin favicon when probe succeeds and reverts cleanly if runtime img error fires', async () => {
    const webDescriptor = toCustomProviderDescriptor({
      id: 'custom-3333333333',
      name: '小红书点点AI',
      url: 'https://www.xiaohongshu.com/ai_chat',
      frameRuleId: 10002,
      createdAt: 1700000000002,
    });
    setCustomProviderDescriptors([webDescriptor]);

    const probes = [];
    const img = document.createElement('img');
    img.dataset.providerId = webDescriptor.id;
    img.setAttribute('src', CUSTOM_PROVIDER_ICON);

    const upgraded = await applyCustomProviderFavicon(img, webDescriptor, {
      getFallbackSrc: () => CUSTOM_PROVIDER_ICON_DARK,
      ImageCtor: createFakeImageCtor({ outcome: 'load', width: 32, height: 32, probes }),
    });

    expect(upgraded).toBe(true);
    expect(probes).toEqual([
      { src: 'https://www.xiaohongshu.com/favicon.ico', referrerPolicy: 'no-referrer' },
    ]);
    expect(img.getAttribute('src')).toBe('https://www.xiaohongshu.com/favicon.ico');
    expect(img.dataset.faviconLoaded).toBe('true');
    expect(img.style.display).not.toBe('none');

    // Runtime error on the <img> itself must revert cleanly to fallback icon (never blank/hidden)
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON_DARK);
    expect(img.dataset.faviconLoaded).toBeUndefined();
    expect(img.style.display).not.toBe('none');
  });

  it('keeps bundled fallback icon visible when same-origin favicon fails (404 / 0x0) or when origin is ungranted', async () => {
    const brokenDescriptor = toCustomProviderDescriptor({
      id: 'custom-4444444444',
      name: 'Broken Icon AI',
      url: 'https://broken-favicon.example/chat',
      frameRuleId: 10003,
      createdAt: 1700000000003,
    });
    const zeroDimDescriptor = toCustomProviderDescriptor({
      id: 'custom-5555555555',
      name: 'Zero Dim AI',
      url: 'https://zero-dim.example/chat',
      frameRuleId: 10004,
      createdAt: 1700000000004,
    });
    setCustomProviderDescriptors([brokenDescriptor, zeroDimDescriptor]);

    // 1. 404 / network error keeps fallback icon visible
    const brokenProbes = [];
    const brokenImg = document.createElement('img');
    brokenImg.dataset.providerId = brokenDescriptor.id;
    brokenImg.setAttribute('src', CUSTOM_PROVIDER_ICON);

    const brokenResult = await applyCustomProviderFavicon(brokenImg, brokenDescriptor, {
      ImageCtor: createFakeImageCtor({ outcome: 'error', probes: brokenProbes }),
    });
    expect(brokenResult).toBe(false);
    expect(brokenImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON);
    expect(brokenImg.style.display).not.toBe('none');

    // 2. 0x0 image is rejected and keeps fallback icon visible
    const zeroImg = document.createElement('img');
    zeroImg.dataset.providerId = zeroDimDescriptor.id;
    zeroImg.setAttribute('src', CUSTOM_PROVIDER_ICON_DARK);

    const zeroResult = await applyCustomProviderFavicon(zeroImg, zeroDimDescriptor, {
      ImageCtor: createFakeImageCtor({ outcome: 'load', width: 0, height: 0 }),
    });
    expect(zeroResult).toBe(false);
    expect(zeroImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON_DARK);
    expect(zeroImg.style.display).not.toBe('none');

    // 3. Ungranted custom origin makes zero network probes
    const ungrantedProbes = [];
    const ungrantedImg = document.createElement('img');
    ungrantedImg.dataset.providerId = brokenDescriptor.id;
    ungrantedImg.setAttribute('src', CUSTOM_PROVIDER_ICON);

    clearCustomProviderFaviconCache();
    const ungrantedResult = await applyCustomProviderFavicon(ungrantedImg, brokenDescriptor, {
      allowed: false,
      ImageCtor: createFakeImageCtor({ outcome: 'load', probes: ungrantedProbes }),
    });
    expect(ungrantedResult).toBe(false);
    expect(ungrantedProbes).toEqual([]);
    expect(ungrantedImg.getAttribute('src')).toBe(CUSTOM_PROVIDER_ICON);
  });
});
