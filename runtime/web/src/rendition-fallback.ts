// A size of an Oxy picture (`https://cloud.oxy.so/<id>?variant=w640`) that does not load is asked again as the picture itself (the same
// address without `variant`): one listener on the page, for every `<img>` the runtime draws (Image, Avatar, a gallery, a chat's pictures).
// The server publishes a missing size or answers with the original (oxy#2566); this keeps a picture on screen when a size still fails
// (2026-12-11: every size of some Mention images answered 404 while the original loaded). The original's own failure is the picture's.

/** The original of an Oxy rendition address (`variant` and its `revision` dropped), or null when `src` is not one. */
export function originalOfRendition(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (!url.searchParams.has('variant')) return null;
  if (url.hostname !== 'oxy.so' && !url.hostname.endsWith('.oxy.so')) return null;
  url.searchParams.delete('variant');
  url.searchParams.delete('revision');
  return url.href;
}

let installed = false;

/** Installs the page's listener once (`mount` calls it). */
export function installRenditionFallback(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  // `error` does not bubble: heard on the way down, before the picture's own listeners, which never hear a size that was replaced.
  document.addEventListener(
    'error',
    (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      const original = originalOfRendition(img.currentSrc || img.src);
      if (original === null) return;
      event.stopPropagation();
      img.src = original;
    },
    true,
  );
}
