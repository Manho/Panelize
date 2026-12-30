// Focus toggle content script
// Handles focus switching between extension UI and main page input

/**
 * Find the AI provider's input element
 * Returns the main input field for the current AI platform
 */
function findProviderInput() {
  const host = window.location.hostname;

  // ChatGPT
  if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) {
    return window.PanelizeChatgptComposer?.findEditor() ||
           document.querySelector('textarea[data-id="root"]');
  }

  // Claude
  if (host.includes('claude.ai')) {
    return document.querySelector('[contenteditable="true"].ProseMirror') ||
           document.querySelector('div[contenteditable="true"]') ||
           document.querySelector('textarea');
  }

  // Gemini
  if (host.includes('gemini.google.com')) {
    return document.querySelector('.ql-editor[contenteditable="true"]') ||
           document.querySelector('div.textarea[role="textbox"]') ||
           document.querySelector('textarea');
  }

  // Google AI Studio
  if (host === 'aistudio.google.com') {
    return document.querySelector('ms-prompt-box textarea[formcontrolname="promptText"]') ||
           document.querySelector('ms-prompt-box textarea.textarea') ||
           document.querySelector('ms-prompt-box textarea[aria-label="Enter a prompt"]') ||
           document.querySelector('ms-prompt-box textarea') ||
           document.querySelector('textarea[formcontrolname="promptText"]');
  }

  // Google AI Mode
  if (host.includes('google.com')) {
    return document.querySelector('textarea.ITIRGe') ||
           document.querySelector('textarea[aria-label="Ask anything"]') ||
           document.querySelector('textarea[maxlength="8192"]');
  }

  // Grok
  if (host.includes('grok.com')) {
    return document.querySelector('.tiptap.ProseMirror') ||
           document.querySelector('div[contenteditable="true"].ProseMirror');
  }

  // DeepSeek
  if (host.includes('chat.deepseek.com')) {
    return document.querySelector('textarea[placeholder*="DeepSeek"]') ||
           document.querySelector('textarea.ds-scroll-area');
  }

  // ChatGLM
  if (host === 'chatglm.cn') {
    return document.querySelector('#search-input-box textarea.scroll-display-none');
  }

  // Z.ai Global
  if (host === 'chat.z.ai' || host === 'zchat.z.ai') {
    return document.querySelector('textarea[placeholder="How can I help you today?"]') ||
           document.querySelector('textarea.input-scroll');
  }

  // Yuanbao
  if (host === 'yuanbao.tencent.com') {
    return document.querySelector('.chat-command-editor-specail .ql-editor[contenteditable="true"]') ||
           document.querySelector('.ql-editor[contenteditable="true"]');
  }

  // Generic fallback: find any visible textarea or contenteditable
  const textarea = document.querySelector('textarea:not([hidden])');
  if (textarea && textarea.offsetParent !== null) return textarea;

  const contentEditable = document.querySelector('[contenteditable="true"]:not([hidden])');
  if (contentEditable && contentEditable.offsetParent !== null) return contentEditable;

  return null;
}

/**
 * Check whether programmatic focus is permitted by Permissions Policy / user activation
 */
function canFocusWithoutUserActivation() {
  const policy = typeof document.permissionsPolicy?.allowsFeature === 'function'
    ? document.permissionsPolicy
    : document.featurePolicy;

  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      const supportedFeatures = typeof policy.features === 'function'
        ? policy.features()
        : null;
      const isFeatureSupported = !Array.isArray(supportedFeatures) ||
        supportedFeatures.includes('focus-without-user-activation');

      if (
        isFeatureSupported &&
        policy.allowsFeature('focus-without-user-activation') === false
      ) {
        let isTopFrame = false;
        try {
          isTopFrame = window.top === window;
        } catch {
          isTopFrame = false;
        }
        const frameHasFocus =
          typeof document.hasFocus === 'function' ? document.hasFocus() : false;
        return isTopFrame || frameHasFocus || Boolean(navigator.userActivation?.isActive);
      }
    } catch {
      // Fall through and allow focus when policy inspection is unavailable.
    }
  }

  return true;
}

/**
 * Focus the provider's input element
 */
function focusProviderInput() {
  const input = findProviderInput();
  if (input) {
    if (!canFocusWithoutUserActivation()) {
      return false;
    }
    input.focus();
    // For contenteditable elements, also set cursor at end
    if (input.isContentEditable) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(input);
      range.collapse(false); // collapse to end
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return true;
  }
  return false;
}

/**
 * Check if the page currently has focus
 */
function checkPageFocus() {
  return document.hasFocus();
}

// Listen for messages from service worker
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'checkFocus') {
    sendResponse({ hasFocus: checkPageFocus() });
  } else if (message.action === 'takeFocus') {
    const success = focusProviderInput();
    sendResponse({ success });
  }
  return true; // Keep channel open for async response
});
