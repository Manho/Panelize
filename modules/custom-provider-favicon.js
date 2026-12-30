import { getProviderDescriptor } from './provider-registry.js';
import { getProviderIcon } from './providers.js';

const FAVICON_FETCH_TIMEOUT_MS = 6000;
const MAX_FAVICON_BYTES = 512 * 1024;
const ALLOWED_FAVICON_MIME_RE = /^(?:image\/|application\/octet-stream$)/i;

/**
 * Per-origin in-memory cache for same-origin favicon fetches.
 * Entries store `{ status: 'pending' | 'loaded' | 'failed', url: string, objectUrl?: string, promise?: Promise<string | null> }`.
 */
const faviconProbeCache = new Map();
let pageCleanupBound = false;

function revokeObjectUrlSafe(objectUrl) {
  if (typeof objectUrl === 'string' && objectUrl.startsWith('blob:') && typeof URL?.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // Ignore revoke errors during teardown.
    }
  }
}

export function clearCustomProviderFaviconCache() {
  for (const entry of faviconProbeCache.values()) {
    if (entry?.objectUrl) {
      revokeObjectUrlSafe(entry.objectUrl);
    }
  }
  faviconProbeCache.clear();
}

function ensurePageCleanupBound() {
  if (pageCleanupBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  pageCleanupBound = true;
  window.addEventListener('pagehide', clearCustomProviderFaviconCache, { once: true });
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

function isAcceptableFaviconContentType(contentType) {
  const normalized = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return ALLOWED_FAVICON_MIME_RE.test(normalized);
}

function decodeBlobObjectUrl(objectUrl, ImageCtor = globalThis.Image) {
  if (typeof ImageCtor !== 'function') {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timerId = null;
    const finish = (valid) => {
      if (settled) return;
      settled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      resolve(valid);
    };

    try {
      const probe = new ImageCtor();
      probe.addEventListener('load', () => {
        const hasDimensions =
          typeof probe.naturalWidth === 'number' && typeof probe.naturalHeight === 'number'
            ? probe.naturalWidth > 0 && probe.naturalHeight > 0
            : true;
        finish(hasDimensions);
      }, { once: true });
      probe.addEventListener('error', () => finish(false), { once: true });
      timerId = setTimeout(() => finish(false), FAVICON_FETCH_TIMEOUT_MS);
      probe.src = objectUrl;
    } catch {
      finish(false);
    }
  });
}

function fetchFaviconObjectUrl(
  faviconUrl,
  { fetchImpl = globalThis.fetch, ImageCtor = globalThis.Image } = {}
) {
  const existing = faviconProbeCache.get(faviconUrl);
  if (existing) {
    if (existing.status === 'loaded') {
      return Promise.resolve(existing.objectUrl || null);
    }
    if (existing.status === 'failed') {
      return Promise.resolve(null);
    }
    return existing.promise;
  }

  if (typeof fetchImpl !== 'function' || typeof URL?.createObjectURL !== 'function') {
    faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
    return Promise.resolve(null);
  }

  ensurePageCleanupBound();

  const expectedOrigin = new URL(faviconUrl).origin;
  const promise = (async () => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timerId = controller
      ? setTimeout(() => controller.abort(), FAVICON_FETCH_TIMEOUT_MS)
      : null;

    let objectUrl = null;
    try {
      // Strictly cookie-less, referrer-less, and redirect-free fetch so no session cookies
      // are sent and no cross-origin redirect can leak or load third-party content.
      const response = await fetchImpl(faviconUrl, {
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (!response || !response.ok || response.type === 'opaqueredirect' || response.redirected) {
        faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
        return null;
      }

      if (typeof response.url === 'string' && response.url.length > 0) {
        try {
          if (new URL(response.url).origin !== expectedOrigin) {
            faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
            return null;
          }
        } catch {
          faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
          return null;
        }
      }

      const contentType =
        response.headers && typeof response.headers.get === 'function'
          ? response.headers.get('content-type')
          : '';
      if (!isAcceptableFaviconContentType(contentType)) {
        faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
        return null;
      }

      const blob = await response.blob();
      if (!blob || blob.size === 0 || blob.size > MAX_FAVICON_BYTES) {
        faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
        return null;
      }
      if (blob.type && !isAcceptableFaviconContentType(blob.type)) {
        faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
        return null;
      }

      objectUrl = URL.createObjectURL(blob);
      const decoded = await decodeBlobObjectUrl(objectUrl, ImageCtor);
      if (!decoded) {
        revokeObjectUrlSafe(objectUrl);
        faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
        return null;
      }

      faviconProbeCache.set(faviconUrl, {
        status: 'loaded',
        url: faviconUrl,
        objectUrl,
      });
      return objectUrl;
    } catch {
      revokeObjectUrlSafe(objectUrl);
      faviconProbeCache.set(faviconUrl, { status: 'failed', url: faviconUrl });
      return null;
    } finally {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    }
  })();

  faviconProbeCache.set(faviconUrl, { status: 'pending', url: faviconUrl, promise });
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
    const sourceUrl = img.dataset.faviconSourceUrl || '';
    const failedSrc = img.getAttribute('src') || '';
    if (sourceUrl) {
      const existing = faviconProbeCache.get(sourceUrl);
      if (existing?.objectUrl) {
        revokeObjectUrlSafe(existing.objectUrl);
      }
      faviconProbeCache.set(sourceUrl, { status: 'failed', url: sourceUrl });
    }
    if (failedSrc.startsWith('blob:')) {
      revokeObjectUrlSafe(failedSrc);
    }
    delete img.dataset.faviconLoaded;
    delete img.dataset.faviconSourceUrl;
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
 * Progressively enhances an enabled & granted custom web provider's `<img>` icon
 * with its strictly same-origin `/favicon.ico` fetched without cookies, referrer,
 * or redirects, keeping the bundled theme-aware fallback icon visible before load
 * and whenever the favicon cannot be loaded.
 *
 * Uses zero inline event handlers (CSP-safe) and zero third-party requests.
 *
 * @param {HTMLImageElement} img
 * @param {object} provider
 * @param {{ allowed?: boolean, getFallbackSrc?: () => string, fetchImpl?: typeof fetch, ImageCtor?: typeof Image }} [options]
 * @returns {Promise<boolean>} Whether the image was upgraded to the same-origin favicon.
 */
export function applyCustomProviderFavicon(
  img,
  provider,
  {
    allowed = true,
    getFallbackSrc = null,
    fetchImpl = globalThis.fetch,
    ImageCtor = globalThis.Image,
  } = {}
) {
  if (!img || !provider) {
    return Promise.resolve(false);
  }

  const faviconUrl = allowed ? getCustomProviderFaviconUrl(provider) : null;
  if (!faviconUrl) {
    delete img.dataset.faviconLoaded;
    delete img.dataset.faviconSourceUrl;
    return Promise.resolve(false);
  }

  const expectedProviderId = provider.id;
  attachSafeFallbackErrorListener(img, provider, getFallbackSrc);

  const applyLoadedFavicon = (objectUrl) => {
    if (!objectUrl) {
      return false;
    }
    if (img.dataset.providerId && img.dataset.providerId !== expectedProviderId) {
      return false;
    }
    img.dataset.faviconLoaded = 'true';
    img.dataset.faviconSourceUrl = faviconUrl;
    img.setAttribute('src', objectUrl);
    img.style.display = '';
    return true;
  };

  const cached = faviconProbeCache.get(faviconUrl);
  if (cached?.status === 'loaded') {
    return Promise.resolve(applyLoadedFavicon(cached.objectUrl));
  }
  if (cached?.status === 'failed') {
    delete img.dataset.faviconLoaded;
    delete img.dataset.faviconSourceUrl;
    return Promise.resolve(false);
  }

  return fetchFaviconObjectUrl(faviconUrl, { fetchImpl, ImageCtor }).then((objectUrl) =>
    applyLoadedFavicon(objectUrl)
  );
}
