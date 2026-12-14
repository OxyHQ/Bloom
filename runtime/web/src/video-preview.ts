// A card's preview on the DOM (`Video(…).hoverPreview(delay)`, BloomUI's `MediaCard`): the video lies over the card's picture and plays,
// muted and at its lightest rendition, while a pointer rests on it, as YouTube's and a TV app's tiles do.
//
// The stylesheet does what it can (`video.css`): the preview is drawn only once its first frame is on screen and only while it is hovered,
// so the picture under it stays until the video moves; and it is not there at all for a device that cannot hover (a phone, a TV), a reader
// who asked for reduced motion or reduced data. The script only starts and stops the media: a pointer that has rested on it for `delay`
// starts it, leaving stops it and takes it back to its start (its decoder and its download let go, `videoRelease`). The pool's one decoder
// keeps one preview playing at a time, and the page hidden pauses it as it pauses every video.

import { savesData } from './media-first-paint';

/** What the preview starts and stops: its video. */
export interface PreviewMedia {
  start(): void;
  stop(): void;
}

/**
 * Starts `media` once a pointer has rested on `target` for `delay` milliseconds, and stops it as the pointer leaves. A finger never starts
 * it (a hybrid laptop's touch screen), nor a reader who saves data (Save-Data, a 2G connection: `savesData`). Returns what lets it go,
 * stopping the media if it plays.
 */
export function hoverPreview(target: HTMLElement, delay: number, media: PreviewMedia): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let playing = false;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const enter = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || savesData()) return;
    cancel();
    timer = setTimeout(
      () => {
        timer = undefined;
        playing = true;
        media.start();
      },
      Math.max(0, delay),
    );
  };
  const leave = () => {
    cancel();
    if (!playing) return;
    playing = false;
    media.stop();
  };
  target.addEventListener('pointerenter', enter);
  target.addEventListener('pointerleave', leave);
  return () => {
    target.removeEventListener('pointerenter', enter);
    target.removeEventListener('pointerleave', leave);
    leave();
  };
}
