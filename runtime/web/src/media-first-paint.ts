// What a page's first paint owes its pictures and videos (the 2026-12-11 audit of mention.org: Lighthouse mobile 32–47, LCP 9–12 s, a feed
// video's 9 MB file downloading with the first screen and the LCP poster loaded lazily).
//
// - The picture the server named as the page's largest (`<link rel="preload" as="image" href=… fetchpriority="high">`, the document origin's
//   LCP hint) is loaded at once and first: an `Image` or a video's poster at that address is `loading="eager"`, `fetchpriority="high"`, never
//   lazy, so the browser's preload is the request the picture uses.
// - A video that plays on its own (`.autoplay()`) waits for the page's first load to finish and the browser to be idle, so its file never
//   competes with the first screen's; and not at all when the reader asked to save data (Save-Data, `prefers-reduced-data`, a 2G
//   connection), where its poster stays until they play it. A paging list's warm player (`videoWarm`) does not load its file ahead then.

/** The addresses of the page's preloaded images (resolved), read once: the server writes them with the document. */
let preloaded: Set<string> | undefined;

function absolute(src: string): string {
  try {
    return new URL(src, globalThis.document?.baseURI).href;
  } catch {
    return src;
  }
}

/** Whether the page preloads the picture at `src` (the server's LCP hint): it is the first screen's largest, loaded at once. */
export function isPreloadedImage(src: string): boolean {
  if (!src || typeof document === 'undefined') return false;
  if (!preloaded) {
    preloaded = new Set();
    for (const link of document.head.querySelectorAll('link[rel="preload"][as="image"][href]')) {
      preloaded.add(absolute(link.getAttribute('href') ?? ''));
    }
  }
  return preloaded.size > 0 && preloaded.has(absolute(src));
}

/** An `<img>` about to load `src`: lazy (near the viewport), unless the page preloads it, then at once and first. */
export function loadPicture(img: HTMLImageElement, src: string): void {
  if (isPreloadedImage(src)) {
    img.loading = 'eager';
    img.setAttribute('fetchpriority', 'high');
  } else {
    img.loading = 'lazy';
    img.removeAttribute('fetchpriority');
  }
}

type Connection = { saveData?: boolean; effectiveType?: string };

/** Whether the reader asked to save data: the browser's Save-Data, `prefers-reduced-data`, or a 2G connection. */
export function savesData(): boolean {
  const connection = (globalThis.navigator as { connection?: Connection } | undefined)?.connection;
  if (connection?.saveData) return true;
  if (connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g') return true;
  return globalThis.matchMedia?.('(prefers-reduced-data: reduce)').matches === true;
}

let loaded: Promise<void> | undefined;

/** Resolves once the page's first load has finished and the browser is idle (at most a second later): when a video may start on its own. */
export function afterFirstLoad(): Promise<void> {
  loaded ??= new Promise<void>((resolve) => {
    const idle = () => {
      const request = (
        globalThis as {
          requestIdleCallback?: (f: () => void, o?: { timeout: number }) => unknown;
        }
      ).requestIdleCallback;
      if (request) request(() => resolve(), { timeout: 1000 });
      else setTimeout(resolve, 0);
    };
    if (typeof document === 'undefined' || document.readyState === 'complete') idle();
    else globalThis.addEventListener?.('load', idle, { once: true });
  });
  return loaded;
}

/** Tests: read the page's preloads and its load again. */
export function resetMediaFirstPaint(): void {
  preloaded = undefined;
  loaded = undefined;
}
