// Shared lookup for ChatGPT's main composer, used by every ChatGPT content script.
// Loaded before the other ChatGPT scripts (see manifest.json), so they can read
// window.PanelizeChatgptComposer when they need the composer.

(function() {
  'use strict';

  // Current desktop composer first, narrow/mobile Octane composer second,
  // `#prompt-textarea` for legacy layouts, then container-scoped fallbacks for
  // updated/A-B composer layouts (excluding dialogs, sidebars, and edit forms).
  const EDITOR_SELECTORS = Object.freeze([
    'form[data-chatgpt-composer] [data-composer-markdown][contenteditable="true"]',
    'form[data-mobile-composer] textarea[data-mobile-composer-prompt]',
    '#mobile-composer-prompt',
    '#prompt-textarea',
    'form[data-chatgpt-composer] [contenteditable="true"][role="textbox"]',
    'form[data-type="unified-composer"] [contenteditable="true"][role="textbox"]',
    'main form .ProseMirror[contenteditable="true"][role="textbox"]',
    'main form .ProseMirror[contenteditable="true"]',
    'main form [contenteditable="true"][role="textbox"]',
    'main form textarea[name="prompt"]:not([hidden])',
    'main form textarea[placeholder]:not([hidden])'
  ]);

  const EXCLUDED_CONTAINER_SELECTOR = [
    'dialog',
    '[role="dialog"]',
    'nav',
    'aside',
    '[role="navigation"]',
    '[data-message-author-role]',
    '[data-testid="edit-message"]',
    '[data-fixture-role="edit-message"]'
  ].join(', ');

  function isExcludedEditorContainer(element) {
    return Boolean(element?.closest?.(EXCLUDED_CONTAINER_SELECTOR));
  }

  function isRendered(element) {
    if (!element || !element.isConnected) {
      return false;
    }
    if (element.hidden || element.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (typeof element.closest === 'function' && element.closest('[hidden], [aria-hidden="true"]')) {
      return false;
    }

    const style = typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(element)
      : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')) {
      return false;
    }

    if (element.offsetParent === null && style?.position !== 'fixed') {
      return false;
    }

    if (typeof element.getBoundingClientRect === 'function') {
      const rect = element.getBoundingClientRect();
      if (rect && (rect.width <= 0 || rect.height <= 0)) {
        const rootRect = document.documentElement && typeof document.documentElement.getBoundingClientRect === 'function'
          ? document.documentElement.getBoundingClientRect()
          : null;
        const hasBrowserLayout = Boolean(rootRect && (rootRect.width > 0 || rootRect.height > 0));
        if (hasBrowserLayout) {
          return false;
        }
      }
    }

    return true;
  }

  function isEditor(element) {
    return Boolean(element?.matches) &&
      !isExcludedEditorContainer(element) &&
      EDITOR_SELECTORS.some(selector => element.matches(selector));
  }

  // ChatGPT can keep more than one composer or a hidden fallback textarea in
  // the DOM; return only a rendered editor and never fall back to a hidden one.
  function findEditor() {
    for (const selector of EDITOR_SELECTORS) {
      for (const element of document.querySelectorAll(selector)) {
        if (!isExcludedEditorContainer(element) && isRendered(element)) {
          return element;
        }
      }
    }
    return null;
  }

  // The form holding `editor`, where its own send button lives.
  function findForm(editor = findEditor()) {
    return editor?.closest('form') || null;
  }

  window.PanelizeChatgptComposer = Object.freeze({
    EDITOR_SELECTORS,
    isEditor,
    findEditor,
    findForm
  });
})();
