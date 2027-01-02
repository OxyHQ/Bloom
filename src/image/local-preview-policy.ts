import { isLocalImageUri } from '../image-resolver/is-image-url';
import type { BloomImageSource } from './types';

/** A local chat preview must not outlive its file or object URL in the image cache. */
export function localPreviewPolicy(source: BloomImageSource): 'none' | undefined {
  if (typeof source === 'number') return undefined;
  if (Array.isArray(source)) {
    return source.some(({ uri }) => uri && isLocalImageUri(uri)) ? 'none' : undefined;
  }
  const uri = typeof source === 'string' ? source : 'uri' in source ? source.uri : undefined;
  return uri && isLocalImageUri(uri) ? 'none' : undefined;
}
