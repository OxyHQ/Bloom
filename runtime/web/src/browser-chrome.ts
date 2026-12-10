// The browser's own chrome: `<meta name="theme-color">` (Chrome Android's address and status bar, Safari's tab bar, an installed app's title bar) and
// `<meta name="color-scheme">` (the form controls, the scrollbars and the overscroll Chrome draws), set by Bloom for every app, with nothing in the app.
//
// - **The colour is what is behind the chrome.** The page's background in the scheme it is drawn in (the app's colour: its preset, its seed, a
//   screen's claim of one, `theme.ts`), in each of the system's schemes when the app follows it: the head always has the two
//   `media="(prefers-color-scheme: light|dark)"` tags the build wrote (`site.rs`), so the browser switches with the system and nothing runs.
// - **A screen over media is black.** A top toolbar `.tone(.onImage)` that is over a video of its screen (`data-over-media`, `top-toolbar.ts`), in front
//   (not covered), at the top of the window and across it, is a screen whose top is the video: a reel, a video's page before it is scrolled past.
// - **A screen may say its own.** `.documentMeta("theme-color", colour)` is the colour while the view is drawn (`document-head.ts` claims it here).
// - **A modal dims it.** While a dialog or a sheet is open with its backdrop, the colour is the one under it seen through the backdrop (`dialog.css`), as
//   Material and YouTube dim the status bar with the scrim.
//
// What reads it again: the page's colour or scheme changing (`theme.ts`), a modal opening or closing (`overlay.ts`), a screen covered or in front
// (`marks.ts`), a toolbar going over or off a video. Each is one recount in the next microtask. A page that has none of these keeps the static head.

import { isCovered, onCoveredChange } from './marks';
import { scrim } from './tokens.generated';

type Mode = 'light' | 'dark';
type Pair = readonly [light: string, dark: string];

const LIGHT_MEDIA = '(prefers-color-scheme: light)';
const DARK_MEDIA = '(prefers-color-scheme: dark)';
/** What is behind a reel or a video's page. */
const MEDIA_BLACK = '#000000';
/** The backdrop of a dialog and a sheet (`.bl-backdrop`, `spec.glass.scrim`): its colour at its share over the page. */
export const BACKDROP_DIM = {
  rgb: [1, 3, 5].map((i) => Number.parseInt(scrim.color.slice(i, i + 2), 16)) as readonly number[],
  alpha: scrim.alpha,
};

/** The page's background, light then dark, once the app has a colour of its own (`theme.ts`); the static head's until then. */
let page: Pair | undefined;
/** The scheme the app chose for the page (`.colorScope`), or none when it follows the system. */
let scheme: Mode | undefined;
/** What the head said before Bloom wrote anything (`App(themeColor:)`, the build's colour of the theme). */
let initial: Pair | undefined;
/** The colours screens claim (`.documentMeta("theme-color", …)`), newest last. */
const claims: { value: string | null }[] = [];

let installed = false;
let queued = false;
/** Whether Bloom has written the tags: from then on it keeps them, the static head's colours included. */
let written = false;

function doc(): Document | undefined {
  return globalThis.document;
}

function readInitial(head: HTMLHeadElement): Pair | undefined {
  const content = (selector: string) =>
    head.querySelector(selector)?.getAttribute('content') || undefined;
  const light = content(`meta[name="theme-color"][media="${LIGHT_MEDIA}"]`);
  const dark = content(`meta[name="theme-color"][media="${DARK_MEDIA}"]`);
  const any = content('meta[name="theme-color"]');
  if (light || dark) return [light ?? dark!, dark ?? light!];
  return any ? [any, any] : undefined;
}

/** Starts listening, once: before anything is written, what the head said is kept as the page's colour of last resort. */
export function watchBrowserChrome(): void {
  if (installed) return;
  const d = doc();
  if (!d?.head) return;
  installed = true;
  initial = readInitial(d.head);
  onCoveredChange(browserChromeChanged);
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(browserChromeChanged).observe(d.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-over-media'],
    });
  }
}

/** Something behind the chrome may have changed: it is read again in the next microtask. */
export function browserChromeChanged(): void {
  watchBrowserChrome();
  if (queued || !installed) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    sync();
  });
}

/** The page's background in each scheme (none: the static head's) and the scheme the app chose (`theme.ts`). */
export function setPageChrome(background: Pair | undefined, chosen: Mode | undefined): void {
  watchBrowserChrome();
  const same = scheme === chosen && page?.[0] === background?.[0] && page?.[1] === background?.[1];
  page = background;
  scheme = chosen;
  // Written now, not in a microtask: the page's colour is settled in the frame it is chosen.
  if (!same || !written) sync();
}

/** A screen's own colour for the chrome while the view is drawn (`.documentMeta("theme-color", …)`); the returned function sets it again, `null` lets it go. */
export function claimBrowserChrome(): { set(value: string | null): void; release(): void } {
  const held = { value: null as string | null };
  claims.push(held);
  return {
    set(value) {
      held.value = value;
      browserChromeChanged();
    },
    release() {
      const at = claims.indexOf(held);
      if (at >= 0) claims.splice(at, 1);
      browserChromeChanged();
    },
  };
}

/** The colour of a screen's own claim, the newest that has one. */
function claimed(): string | undefined {
  for (let at = claims.length - 1; at >= 0; at -= 1) {
    const value = claims[at]?.value;
    if (value) return value;
  }
  return undefined;
}

/** Whether a toolbar over a video is the top of the window: in front, at the top, and across at least half of it (a column, not a deck's panel). */
function mediaOnTop(d: Document): boolean {
  const win = d.defaultView;
  for (const bar of d.querySelectorAll<HTMLElement>('.bl-top-toolbar[data-over-media]')) {
    if (!bar.isConnected || isCovered(bar) || bar.closest('.bl-dialog-root')) continue;
    const box = bar.getBoundingClientRect();
    if (box.top > 1) continue;
    if (win && box.width < win.innerWidth / 2) continue;
    return true;
  }
  return false;
}

/** Whether a dialog or a sheet is open with its backdrop (one that is closing has given it up). */
function dimmed(d: Document): boolean {
  return d.querySelector('.bl-dialog-root:not(.bl-leaving) > .bl-dialog-backdrop') !== null;
}

/** `#rgb`, `#rrggbb`, `rgb(r g b)` or `rgb(r, g, b)` as its three channels; another form is not read. */
export function channels(colour: string): [number, number, number] | undefined {
  const text = colour.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as [
      number,
      number,
      number,
    ];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/][^)]*)?\)$/.exec(text);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return undefined;
}

const hex = (rgb: readonly number[]) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** `colour` seen through the backdrop; a colour that is not read stays as it is. */
export function throughBackdrop(colour: string): string {
  const rgb = channels(colour);
  if (!rgb) return colour;
  const { rgb: dim, alpha } = BACKDROP_DIM;
  return hex(rgb.map((c, i) => c * (1 - alpha) + dim[i]! * alpha));
}

/** The chrome's colour in `mode`. */
function colourIn(d: Document, mode: Mode): string {
  const background = page ?? initial ?? ['#ffffff', '#000000'];
  const behind = claimed() ?? (mediaOnTop(d) ? MEDIA_BLACK : background[mode === 'dark' ? 1 : 0]);
  return dimmed(d) ? throughBackdrop(behind) : behind;
}

function meta(head: HTMLHeadElement, name: string, media?: string): HTMLMetaElement {
  const selector = media
    ? `meta[name="${name}"][media="${media}"]`
    : `meta[name="${name}"]:not([media])`;
  let tag = head.querySelector<HTMLMetaElement>(selector);
  if (!tag) {
    tag = head.ownerDocument.createElement('meta');
    tag.setAttribute('name', name);
    if (media) tag.setAttribute('media', media);
    head.appendChild(tag);
  }
  return tag;
}

function put(tag: Element, content: string): void {
  if (tag.getAttribute('content') !== content) tag.setAttribute('content', content);
}

/** Writes the two `theme-color` tags (one per system scheme; both the chosen scheme's when the app chose one) and `color-scheme`. */
function sync(): void {
  const d = doc();
  const head = d?.head;
  if (!d || !head) return;
  // Nothing of the app's behind the chrome yet: the static head stays as the build wrote it (an app that names no colour never changes it).
  if (!written && !page && !scheme && !claimed() && !mediaOnTop(d) && !dimmed(d)) return;
  written = true;
  const light = meta(head, 'theme-color', LIGHT_MEDIA);
  const dark = meta(head, 'theme-color', DARK_MEDIA);
  // A tag for every scheme (an app's own, an older runtime's) would stand beside the two and win in a browser that reads the first.
  for (const other of head.querySelectorAll('meta[name="theme-color"]')) {
    if (other !== light && other !== dark) other.remove();
  }
  put(light, colourIn(d, scheme ?? 'light'));
  put(dark, colourIn(d, scheme ?? 'dark'));
  put(meta(head, 'color-scheme'), scheme ?? 'light dark');
}

/** Forgets everything (a test's fresh page). */
export function resetBrowserChrome(): void {
  page = undefined;
  scheme = undefined;
  initial = undefined;
  claims.length = 0;
  installed = false;
  queued = false;
  written = false;
}
