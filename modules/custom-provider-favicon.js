import { getProviderDescriptor } from './provider-registry.js';
import { getProviderIcon } from './providers.js';

const FAVICON_PROBE_TIMEOUT_MS = 6000;

/**
 * Per-origin in-memory cache for same-origin favicon probes.
 * Entries store `{ status: 'pending' | 'loaded' | 'failed', url: string, promise?: Promise<boolean> }`.
 */
const faviconProbeCache = new Map();

export function clearCustomProviderFaviconCache() {
  faviconProbeCache.clear();
}

/**
 * Returns the strictly same-origin `/favicon.ico` URL for a custom web provider,
 * or `null` for built-in, optional, or custom API providers.
 *
 * Privacy / zero-telemetry invariant: never sends custom URLs to third-party
 * favicon services (such as Google s2/favicons or DuckDuckGo).
 *
 * @param {object | string | null | undefined} providerOrDescriptor
 * @returns {string | null}
 */
export function getCustomProviderFaviconUrl(providerOrDescriptor) {
  if (!providerOrDescriptor) {
    return null;
  }

  const descriptor =
    typeof providerOrDescriptor === 'string'
      ? getProviderDescriptor(providerOrDescriptor)
      : (providerOrDescriptor.access
        ? providerOrDescriptor
        : getProviderDescriptor(providerOrDescriptor.id));

  if (!descriptor || descriptor.access !== 'custom' || descriptor.customKind === 'api') {
    return null;
  }

  const rawOrigin = descriptor.frameOrigins?.[0];
  if (typeof rawOrigin !== 'string' || rawOrigin.length === 0) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  return `${parsed.origin}/favicon.ico`;
}

function probeFaviconUrl(faviconUrl, ImageCtor = globalThis.Image) {
  const existing = faviconProbeCache.get(faviconUrl);
  if (existing) {
    if (existing.status === 'loaded') {
      return Promise.resolve(true);
    }
    if (existing.status === 'failed') {
      return Promise.resolve(false);
    }
    return existing.promise;
  }

  if (typeof ImageCtor !== 'function') {
    const failedEntry = { status: 'failed', url: faviconUrl };
    faviconProbeCache.set(faviconUrl, failedEntry);
    return Promise.resolve(false);
  }

  let settle;
  const promise = new Promise((resolve) => {
    settle = resolve;
  });

  const entry = { status: 'pending', url: faviconUrl, promise };
  faviconProbeCache.set(faviconUrl, entry);

  let settled = false;
  let timerId = null;
  const finish = (loaded) => {
    if (settled) {
      return;
    }
    settled = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    faviconProbeCache.set(faviconUrl, {
      status: loaded ? 'loaded' : 'failed',
      url: faviconUrl,
    });
    settle(loaded);
  };

  try {
    const probe = new ImageCtor();
    try {
      probe.referrerPolicy = 'no-referrer';
    } catch {
      // Ignore read-only referrerPolicy in minimal test environments.
    }
    probe.addEventListener('load', () => {
      const hasDimensions =
        typeof probe.naturalWidth === 'number' && typeof probe.naturalHeight === 'number'
          ? probe.naturalWidth > 0 && probe.naturalHeight > 0
          : true;
      finish(hasDimensions);
    }, { once: true });
    probe.addEventListener('error', () => {
      finish(false);
    }, { once: true });

    timerId = setTimeout(() => {
      finish(false);
    }, FAVICON_PROBE_TIMEOUT_MS);

    probe.src = faviconUrl;
  } catch {
    finish(false);
  }

  return promise;
}

function attachSafeFallbackErrorListener(img, provider, getFallbackSrc) {
  if (!img || img.dataset.customFaviconFallbackBound === 'true') {
    return;
  }
  img.dataset.customFaviconFallbackBound = 'true';
  img.addEventListener('error', () => {
    if (img.dataset.faviconLoaded !== 'true') {
      return;
    }
    const failedUrl = img.getAttribute('src') || '';
    if (failedUrl) {
      faviconProbeCache.set(failedUrl, { status: 'failed', url: failedUrl });
    }
    delete img.dataset.faviconLoaded;
    const fallback = typeof getFallbackSrc === 'function'
      ? getFallbackSrc()
      : getProviderIcon(provider);
    if (fallback && img.getAttribute('src') !== fallback) {
      img.setAttribute('src', fallback);
    }
    img.style.display = '';
  });
}

/**
 * Progressively enhances a custom web provider's `<img>` icon with its strictly
 * same-origin `/favicon.ico`, keeping the bundled theme-aware fallback icon
 * visible before load and whenever the favicon cannot be loaded.
 *
 * Uses zero inline event handlers (CSP-safe) and zero third-party requests.
 *
 * @param {HTMLImageElement} img
 * @param {object} provider
 * @param {{ allowed?: boolean, getFallbackSrc?: () => string, ImageCtor?: typeof Image }} [options]
 * @returns {Promise<boolean>} Whether the image was upgraded to the same-origin favicon.
 */
export function applyCustomProviderFavicon(
  img,
  provider,
  { allowed = true, getFallbackSrc = null, ImageCtor = globalThis.Image } = {}
) {
  if (!img || !provider) {
    return Promise.resolve(false);
  }

  const faviconUrl = allowed ? getCustomProviderFaviconUrl(provider) : null;
  if (!faviconUrl) {
    delete img.dataset.faviconLoaded;
    return Promise.resolve(false);
  }

  const expectedProviderId = provider.id;
  attachSafeFallbackErrorListener(img, provider, getFallbackSrc);

  const applyLoadedFavicon = () => {
    if (img.dataset.providerId && img.dataset.providerId !== expectedProviderId) {
      return false;
    }
    try {
      img.referrerPolicy = 'no-referrer';
    } catch {
      // Ignore environments without referrerPolicy setter.
    }
    img.dataset.faviconLoaded = 'true';
    img.setAttribute('src', faviconUrl);
    img.style.display = '';
    return true;
  };

  const cached = faviconProbeCache.get(faviconUrl);
  if (cached?.status === 'loaded') {
    return Promise.resolve(applyLoadedFavicon());
  }
  if (cached?.status === 'failed') {
    delete img.dataset.faviconLoaded;
    return Promise.resolve(false);
  }

  return probeFaviconUrl(faviconUrl, ImageCtor).then((loaded) => {
    if (!loaded) {
      return false;
    }
    return applyLoadedFavicon();
  });
}
