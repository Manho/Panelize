// Xiaohongshu AI Chat Enter/Shift+Enter behavior swap.
// Depends on enter-behavior-utils.js. The site is not yet covered by a
// dedicated key handler, so the default Enter behavior is left untouched.
function handleEnterSwap() {
}

if (typeof applyEnterSwapSetting === 'function') {
  applyEnterSwapSetting();
}