import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const contentScriptSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/text-injection-all-providers.js'),
  'utf8'
);

const MOZ_ORIGIN = 'moz-extension://12345678-1234-1234-1234-123456789abc';

describe('Defect #1: Gecko Xray-safe text injection on Firefox', () => {
  const originalGetURL = chrome.runtime.getURL;

  beforeAll(() => {
    window.happyDOM.setURL('https://www.kimi.com/');
    chrome.runtime.getURL = (p = '') => `${MOZ_ORIGIN}/${String(p).replace(/^\/+/, '')}`;
    const fakeParent = { postMessage: vi.fn() };
    Object.defineProperty(window, 'parent', {
      configurable: true,
      value: fakeParent
    });
    Object.defineProperty(window, 'top', {
      configurable: true,
      value: fakeParent
    });

    new Function(contentScriptSource)();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    document.body.innerHTML = '';
    chrome.runtime.getURL = (p = '') => `${MOZ_ORIGIN}/${String(p).replace(/^\/+/, '')}`;
  });

  it('skips isolated-world ClipboardEvent(paste) on moz-extension:// and injects non-empty text via execCommand', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.setAttribute('data-lexical-editor', 'true');
    editor.setAttribute('role', 'textbox');
    document.body.appendChild(editor);

    const pasteSpy = vi.fn((event) => {
      // Simulate Lexical catching paste and Gecko Xray returning ""
      event.preventDefault();
    });
    editor.addEventListener('paste', pasteSpy);

    const execCommandSpy = vi.fn((command, _ui, value) => {
      if (command === 'insertText') {
        editor.textContent += value;
        return true;
      }
      return false;
    });
    document.execCommand = execCommandSpy;

    const messageEvent = new MessageEvent('message', {
      origin: MOZ_ORIGIN,
      source: window.parent,
      data: {
        type: 'INJECT_TEXT',
        context: 'multi-panel',
        requestId: 'req-ff-xray-1',
        providerId: 'kimi',
        text: 'Hello Firefox Xray'
      }
    });
    window.dispatchEvent(messageEvent);

    await new Promise((r) => setTimeout(r, 80));

    expect(pasteSpy).not.toHaveBeenCalled();
    expect(execCommandSpy).toHaveBeenCalledWith('insertText', false, 'Hello Firefox Xray');
    expect(editor.textContent).toBe('Hello Firefox Xray');
    chrome.runtime.getURL = originalGetURL;
  });
});
