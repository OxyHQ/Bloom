// Bloom's failed-media state: a picture whose address does not load (a 404, a refused fetch, bytes that do not decode) is never a blank
// box. Its box takes the placeholder fill (`mutedFill`) with the picture glyph at its centre in the muted ink, as the Android runtime's
// `BloomImage` draws it, and the browser's broken-picture mark and alt text are not shown. A load that succeeds (the same box given
// another address) takes it away. `Image` and the media viewer's pictures draw it; a video says it is unavailable instead
// (`video-controls.ts`), an avatar keeps its own disc. A size of an Oxy picture that fails is asked again as the original first
// (`rendition-fallback.ts`, which stops that `error` before it reaches here): only the original's own failure is the picture's.

import { RiImageLine } from './glyphs.generated';
import { Icon } from './nodes';

/** The class a box takes while its picture has failed (its rules: `nodes.css`, `needs:bl-media-failed`). */
export const MEDIA_FAILED = 'bl-media-failed';

/** The box shows the failed state (`failed`) or not: the glyph is added the first time, and the class shows or hides it. */
export function setMediaFailed(box: HTMLElement, failed: boolean): void {
  box.classList.toggle(MEDIA_FAILED, failed);
  if (!failed || box.querySelector(':scope > .bl-media-failed-glyph')) return;
  const glyph = Icon(RiImageLine);
  glyph.classList.add('bl-media-failed-glyph');
  box.appendChild(glyph);
}

/** `box` follows `img`: the failed state on its `error` (for an address it was given, not an empty one), none again on its `load`. */
export function followMediaFailure(box: HTMLElement, img: HTMLImageElement): void {
  img.addEventListener('error', () => {
    if (img.getAttribute('src')) setMediaFailed(box, true);
  });
  img.addEventListener('load', () => setMediaFailed(box, false));
}
