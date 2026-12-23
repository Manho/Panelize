import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const shimSource = readFileSync(
  resolve(process.cwd(), 'content-scripts/gemini-iframe-idle-shim.js'),
  'utf8'
);

const manifest = JSON.parse(
  readFileSync(resolve(process.cwd(), 'manifest.json'), 'utf8')
);

function createSandbox({ isTopFrame = false, hasRequestIdleCallback = true } = {}) {
  const nativeRic = vi.fn(() => 42);
  const win = {};
  win.window = win;
  win.self = win;
  win.top = isTopFrame ? win : {};
  if (hasRequestIdleCallback) {
    win.requestIdleCallback = nativeRic;
  }
  const context = vm.createContext(win);
  return { context, win, nativeRic };
}

describe('gemini-iframe-idle-shim.js', () => {
  it('does not wrap requestIdleCallback in a top-level Gemini window', () => {
    const { context, win, nativeRic } = createSandbox({ isTopFrame: true });
    vm.runInContext(shimSource, context);

    expect(win.requestIdleCallback).toBe(nativeRic);
    const cb = () => {};
    win.requestIdleCallback(cb);
    expect(nativeRic).toHaveBeenCalledWith(cb);
  });

  it('bounds timeout-less requestIdleCallback calls to 250ms inside an iframe', () => {
    const { context, win, nativeRic } = createSandbox({ isTopFrame: false });
    vm.runInContext(shimSource, context);

    expect(win.requestIdleCallback).not.toBe(nativeRic);

    const cb1 = () => {};
    expect(win.requestIdleCallback(cb1)).toBe(42);
    expect(nativeRic).toHaveBeenLastCalledWith(cb1, { timeout: 250 });

    const cb2 = () => {};
    win.requestIdleCallback(cb2, {});
    expect(nativeRic).toHaveBeenLastCalledWith(cb2, { timeout: 250 });

    const cb3 = () => {};
    win.requestIdleCallback(cb3, { timeout: Number.NaN });
    expect(nativeRic).toHaveBeenLastCalledWith(cb3, { timeout: 250 });

    const cb4 = () => {};
    win.requestIdleCallback(cb4, { timeout: 0 });
    expect(nativeRic).toHaveBeenLastCalledWith(cb4, { timeout: 250 });

    const cb5 = () => {};
    win.requestIdleCallback(cb5, { timeout: -10 });
    expect(nativeRic).toHaveBeenLastCalledWith(cb5, { timeout: 250 });
  });

  it('passes explicit positive numeric timeouts through unchanged', () => {
    const { context, win, nativeRic } = createSandbox({ isTopFrame: false });
    vm.runInContext(shimSource, context);

    const cb1 = () => {};
    const opts1 = { timeout: 1000 };
    win.requestIdleCallback(cb1, opts1);
    expect(nativeRic).toHaveBeenLastCalledWith(cb1, opts1);

    const cb2 = () => {};
    const opts2 = { timeout: 1 };
    win.requestIdleCallback(cb2, opts2);
    expect(nativeRic).toHaveBeenLastCalledWith(cb2, opts2);
  });

  it('is idempotent and does not double-wrap when evaluated repeatedly', () => {
    const { context, win, nativeRic } = createSandbox({ isTopFrame: false });
    vm.runInContext(shimSource, context);
    const wrappedOnce = win.requestIdleCallback;

    vm.runInContext(shimSource, context);
    expect(win.requestIdleCallback).toBe(wrappedOnce);

    const cb = () => {};
    win.requestIdleCallback(cb);
    expect(nativeRic).toHaveBeenCalledTimes(1);
    expect(nativeRic).toHaveBeenCalledWith(cb, { timeout: 250 });
  });

  it('is registered in manifest.json as a MAIN-world document_start iframe script on gemini.google.com', () => {
    const entry = manifest.content_scripts.find(
      (cs) => Array.isArray(cs.js) && cs.js.includes('content-scripts/gemini-iframe-idle-shim.js')
    );
    expect(entry).toEqual({
      matches: ['https://gemini.google.com/*'],
      js: ['content-scripts/gemini-iframe-idle-shim.js'],
      run_at: 'document_start',
      all_frames: true,
      world: 'MAIN',
    });
  });
});
