import type { ImageSource } from './types';

/** Geometry errors must fail explicitly rather than producing invalid SVG dimensions. */
export function assertSize(size: number): void {
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error('[Bloom] Shapes: size must be a positive finite number.');
  }
}

export function assertWidth(width: number): void {
  if (!Number.isFinite(width) || width < 0) {
    throw new Error('[Bloom] Shapes: border width must be a non-negative finite number.');
  }
}

const METADATA_KEYS = ['width', 'height', 'scale'] as const;
const NOT_BLANK = /\S/;
const own = Object.prototype.hasOwnProperty;

/**
 * SVG and native image loaders only share this URI/asset subset.
 *
 * It runs on every render of an image (an avatar in each feed row), so it allocates nothing: no
 * key list, no set, and no trimmed copy of the URI, which may be a long signed or `data:` URI.
 */
export function assertImageSource(source: unknown): asserts source is ImageSource {
  if (typeof source === 'number' && Number.isSafeInteger(source) && source > 0) return;
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const descriptor = source as Record<string, unknown>;
    let valid = typeof descriptor.uri === 'string' && NOT_BLANK.test(descriptor.uri);
    for (const key in descriptor) {
      if (!valid) break;
      if (!own.call(descriptor, key)) continue;
      // Metro web assets carry an enumerable toString helper. It is metadata,
      // never a URI resolver: validate the explicit uri without invoking it.
      valid =
        key === 'uri' ||
        key === 'width' ||
        key === 'height' ||
        key === 'scale' ||
        (key === 'toString' && typeof descriptor[key] === 'function');
    }
    for (const key of METADATA_KEYS) {
      if (!valid) break;
      const value = descriptor[key];
      valid =
        value === undefined || (typeof value === 'number' && Number.isFinite(value) && value > 0);
    }
    if (valid) return;
  }
  throw new TypeError(
    '[Bloom] Shapes.Image source must be a positive asset ID or { uri, width?, height?, scale? }. Source arrays and request options (headers, method, body, cache) are unsupported; use a directly accessible, signed, data or local URI.',
  );
}
