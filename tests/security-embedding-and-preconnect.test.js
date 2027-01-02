import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFirefoxManifest } from '../scripts/firefox-utils.js';

const REPO_ROOT = process.cwd();

describe('Security embedding exposure and static preconnect regressions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    document.documentElement.removeAttribute('data-panelize-framed-blocked');
    document.body.innerHTML = '';
  });

  describe('Bug 1: manifest web_accessible_resources hardening', () => {
    it('does not expose workspace pages, version metadata, or locales via web_accessible_resources', () => {
      const manifest = JSON.parse(readFileSync(resolve(REPO_ROOT, 'manifest.json'), 'utf8'));
      const firefoxManifest = createFirefoxManifest(manifest);

      expect(manifest.web_accessible_resources).toBeUndefined();
      expect(firefoxManifest.web_accessible_resources).toBeUndefined();
    });
  });

  describe('Bug 1: top-frame guard in multi-panel/multi-panel.js', () => {
    it('detects framed windows including cross-origin SecurityError access', async () => {
      const { isEmbeddedInFrame } = await import('../multi-panel/multi-panel.js');

      const topWin = {};
      topWin.top = topWin;
      expect(isEmbeddedInFrame(topWin)).toBe(false);

      const childWin = { top: {} };
      expect(isEmbeddedInFrame(childWin)).toBe(true);

      const restrictedWin = {};
      Object.defineProperty(restrictedWin, 'top', {
        get() {
          throw new DOMException('Blocked a frame with origin', 'SecurityError');
        }
      });
      expect(isEmbeddedInFrame(restrictedWin)).toBe(true);
    });

    it('refuses to boot and clears #app when imported inside a framed window', async () => {
      const multiPanelHtml = readFileSync(resolve(REPO_ROOT, 'multi-panel/multi-panel.html'), 'utf8');
      const bodyMatch = multiPanelHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      document.body.innerHTML = bodyMatch ? bodyMatch[1] : '<div id="app"></div>';
      expect(document.getElementById('app')).not.toBeNull();

      const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');
      const fakeTop = { isFakeTop: true };
      Object.defineProperty(window, 'top', {
        configurable: true,
        get: () => fakeTop
      });

      const syncGetSpy = vi.fn(async () => ({}));
      const runtimeAddListenerSpy = vi.fn();
      const storageAddListenerSpy = vi.fn();
      const originalChrome = global.chrome;
      global.chrome = {
        ...originalChrome,
        runtime: {
          ...originalChrome?.runtime,
          onMessage: { addListener: runtimeAddListenerSpy },
          getURL: vi.fn((p) => `chrome-extension://test-ext-id/${p}`)
        },
        storage: {
          ...originalChrome?.storage,
          sync: { get: syncGetSpy, set: vi.fn() },
          local: { get: vi.fn(async () => ({})), set: vi.fn() },
          session: { get: vi.fn(async () => ({})), set: vi.fn() },
          onChanged: { addListener: storageAddListenerSpy }
        }
      };

      try {
        vi.resetModules();
        await import('../multi-panel/multi-panel.js');
        await Promise.resolve();

        expect(document.documentElement.getAttribute('data-panelize-framed-blocked')).toBe('true');
        expect(document.getElementById('app')).toBeNull();
        expect(document.querySelectorAll('#panel-grid iframe')).toHaveLength(0);
        expect(syncGetSpy).not.toHaveBeenCalled();
        expect(runtimeAddListenerSpy).not.toHaveBeenCalled();
        expect(storageAddListenerSpy).not.toHaveBeenCalled();
      } finally {
        global.chrome = originalChrome;
        if (originalTopDescriptor) {
          Object.defineProperty(window, 'top', originalTopDescriptor);
        } else {
          delete window.top;
        }
      }
    });
  });

  describe('Bug 2: static preconnect and dns-prefetch hint removal', () => {
    it('contains zero static preconnect or dns-prefetch links in extension HTML pages', () => {
      const htmlFiles = [
        'multi-panel/multi-panel.html',
        'options/options.html',
        'api-panel/api-panel.html'
      ];

      for (const relativePath of htmlFiles) {
        const html = readFileSync(resolve(REPO_ROOT, relativePath), 'utf8');
        expect(html, `${relativePath} must not contain rel="preconnect"`).not.toMatch(
          /<link\b[^>]*\brel\s*=\s*["']?preconnect\b/i
        );
        expect(html, `${relativePath} must not contain rel="dns-prefetch"`).not.toMatch(
          /<link\b[^>]*\brel\s*=\s*["']?dns-prefetch\b/i
        );
      }
    });
  });
});
