// How a build's page (`bloom build web`) hands its first paint to the app. The page paints before its stylesheet and its code have loaded:
// its head carries the rules of its colours and fonts (`<style id="bloom-first-paint">`) and asks for the stylesheet without holding the
// paint (`<link rel="preload" as="style" data-bloom-stylesheet>`), so the server's first frame (ADR 0013: an origin's `body` with
// `firstFrame`, in `[data-bloom-first-frame]`) is read while the app loads. The entry turns the stylesheet on and draws once it has
// loaded (`pageStylesheet`); the app is laid out under the frame, out of sight, and the frame goes in the frame in which the app shows the
// same screen (`releaseFirstFrame`, called by `mount`), so nothing moves and nothing flashes.

/** The longest the first frame stays once the app has drawn, while the screen still shows placeholders or its pictures are loading. */
const FIRST_FRAME_LIMIT_MS = 4000;

/**
 * The page's stylesheet, turned on (`data-bloom-stylesheet`, asked for with the page): resolves once it has loaded, or failed (the app
 * draws anyway, as it did when the stylesheet held the page). A page whose stylesheet is already on resolves at once.
 */
export function pageStylesheet(): Promise<void> {
  const link = globalThis.document?.querySelector<HTMLLinkElement>('link[data-bloom-stylesheet]');
  if (!link || link.rel === 'stylesheet') return Promise.resolve();
  return new Promise((done) => {
    link.addEventListener('load', () => done(), { once: true });
    link.addEventListener('error', () => done(), { once: true });
    link.rel = 'stylesheet';
  });
}

/**
 * The placeholders (`Skeleton`) drawn while the page's first frame may still be up: what [`releaseFirstFrame`] waits for. Read by
 * identity, not by their class: a selector naming it would keep the placeholder's rules in every page's stylesheet (`prune_stylesheet`
 * keeps a node's rules when the code names its class). None are kept once the frame has gone, or when there was none.
 */
let tracking = true;
const placeholders = new Set<Element>();

/** A placeholder drawn (`Skeleton`): the first frame stays while it is in the window. */
export function notePlaceholder(node: Element): void {
  if (tracking) placeholders.add(node);
}

function stopTracking(): void {
  tracking = false;
  placeholders.clear();
}

/** Whether something in `root` that is in the window is still on its way: a placeholder, or a picture still loading. */
function waiting(root: Element): boolean {
  const height = globalThis.innerHeight ?? 0;
  const inView = (node: Element) => {
    const box = node.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < height;
  };
  for (const placeholder of placeholders) {
    if (!placeholder.isConnected) placeholders.delete(placeholder);
    else if (root.contains(placeholder) && inView(placeholder)) return true;
  }
  for (const picture of root.querySelectorAll('img'))
    if (!(picture as HTMLImageElement).complete && inView(picture)) return true;
  return false;
}

/**
 * The server's first frame goes once the app drawn in `root` shows the same screen: at the first animation frame in which nothing of the
 * screen in the window is a placeholder or a picture still loading, else after [`FIRST_FRAME_LIMIT_MS`]. The frame and the app's being
 * out of sight (`body:has(>[data-bloom-first-frame]) > #root`) end in the same frame. A page without one does nothing.
 */
export function releaseFirstFrame(root: Element): void {
  const doc = globalThis.document;
  if (!doc || root !== doc.getElementById('root')) return;
  const frames = Array.from(doc.querySelectorAll('[data-bloom-first-frame]'));
  if (frames.length === 0) {
    stopTracking();
    return;
  }
  const raf = globalThis.requestAnimationFrame?.bind(globalThis);
  const release = () => {
    for (const frame of frames) frame.remove();
    stopTracking();
  };
  if (!raf) {
    release();
    return;
  }
  const started = globalThis.performance?.now() ?? 0;
  const check = () => {
    const now = globalThis.performance?.now() ?? started;
    if (now - started < FIRST_FRAME_LIMIT_MS && (!root.firstElementChild || waiting(root)))
      return void raf(check);
    release();
  };
  raf(check);
}
