// The server's head of the first address (ADR 0013). A page served with a document origin (`bloom build web`'s Worker) arrives with the
// head the server wrote for the address it was asked for, its tags marked `data-bloom-head="server"`: the title, the description, robots,
// the canonical, Open Graph, the structured data. The server knows what the app cannot (whether the page may be indexed, its canonical),
// so that head is the page's while the page is at that address: a view's claim of something it says is held (`document-head.ts`).
//
// A screen's title is the one claim the server's head does not hold: the app and the server write it by the same rule, and the screen in
// front says it as the page changes (`document-head.ts`). While no screen says one, the server's title stays.
//
// The root's `lang` is the server's too when it says its content's language (`data-bloom-lang="server"`, a Spanish post's page in an
// English app): the app's locale does not replace it while the page is at that address, and is the page's again once it has left.
//
// When the page is at another address (a navigator wrote one, the browser went Back) the server's tags go: they were that address's. The
// document keeps its one `<title>`, whose text is the app's own (`appTitle`, `App(title:)` from the build's entry) unless a view claims
// one, and what the views held shows.
//
// The router watches from the first navigator (`navigation-url.ts`), so a page whose views claim nothing still lets the head go.

import { onAddressChange } from './page-address';

const SERVER = '[data-bloom-head="server"]';
/** The root's mark for the server's `lang` (the content's language, the Worker's `lang` part). */
const SERVER_LANG = 'data-bloom-lang';

function serverLang(): boolean {
  return document.documentElement.getAttribute(SERVER_LANG) === 'server';
}
/** The claim name structured data is held under while the server's is in the head. */
export const STRUCTURED = 'ld';

/** The address the page was served for, as the router reads it (decoded, without a trailing slash). */
let servedFor = typeof location === 'undefined' ? '' : addressKey(location.pathname);
/** Whether the server's head has gone (or there was none); undefined until it is first asked. */
let gone: boolean | undefined;
let stop: (() => void) | undefined;
const goneListeners = new Set<(ownTitle: string | null) => void>();

function addressKey(pathname: string): string {
  return pathname
    .replace(/\/+$/, '')
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/');
}

function quoted(text: string): string {
  return text.replace(/["\\]/g, '\\$&');
}

/** Whether the server's head is still the page's: there is one, and the page has not left the address it was served for. */
export function watchServerHead(): boolean {
  if (typeof document === 'undefined') return false;
  if (gone === undefined) {
    gone = document.head.querySelector(SERVER) === null && !serverLang();
    if (!gone) {
      const moved = () => {
        if (addressKey(location.pathname) !== servedFor) letServerHeadGo();
      };
      const stopAddress = onAddressChange(moved);
      globalThis.addEventListener?.('popstate', moved);
      stop = () => {
        stopAddress();
        globalThis.removeEventListener?.('popstate', moved);
      };
    }
  }
  return !gone;
}

/** The server tag that says what the claim `name` (`title`, `meta:name:description`, `link:canonical`, `ld`) would. */
function selectorOf(name: string): string | null {
  if (name === 'lang') return null;
  if (name === 'title') return `title${SERVER}`;
  if (name === STRUCTURED) return `script${SERVER}[type="application/ld+json"]`;
  if (name.startsWith('meta:')) {
    const [, attribute, ...rest] = name.split(':');
    return `meta${SERVER}[${attribute}="${quoted(rest.join(':'))}"]`;
  }
  if (name.startsWith('link:')) return `link${SERVER}[rel="${quoted(name.slice(5))}"]`;
  return null;
}

/** Whether a server tag says what the claim `name` would, while the server's head is the page's. */
export function serverSays(name: string): boolean {
  if (!watchServerHead()) return false;
  // The page's language (`.documentLanguage`, the app's locale): the server's while the root carries its mark.
  if (name === 'lang') return serverLang();
  const selector = selectorOf(name);
  return selector !== null && document.head.querySelector(selector) !== null;
}

/** The app's own title (`App(title:)`, which the build writes into the entry as `__bloomApp.title`), or null when the build says none. */
export function appTitle(): string | null {
  const title = (globalThis as { __bloomApp?: { title?: unknown } }).__bloomApp?.title;
  return typeof title === 'string' ? title : null;
}

/** `listener` runs once the server's head has gone, with the app's own title (or null). */
export function onServerHeadGone(listener: (ownTitle: string | null) => void): void {
  goneListeners.add(listener);
}

/** The page is at another address: the server's head goes. */
function letServerHeadGo(): void {
  if (gone !== false) return;
  gone = true;
  stop?.();
  stop = undefined;
  const title = document.head.querySelector(`title${SERVER}`);
  const own = appTitle();
  for (const tag of document.head.querySelectorAll(SERVER)) {
    if (tag === title) tag.removeAttribute('data-bloom-head');
    else tag.remove();
  }
  if (title) document.title = own ?? '';
  document.documentElement.removeAttribute(SERVER_LANG);
  for (const listener of [...goneListeners]) listener(own);
}

/** Tests: read the server's head again, as a page served for the address it is at now. */
export function resetServerHead(): void {
  stop?.();
  stop = undefined;
  gone = undefined;
  servedFor = typeof location === 'undefined' ? '' : addressKey(location.pathname);
  watchServerHead();
}
