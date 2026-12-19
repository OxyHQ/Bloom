// `Browser.bloom`'s externs (`extern module "./browser-window"`): the page's origin, the web's `window.open`
// and the `message` events of a window this page opened, the page around this one's frame (`window.parent`)
// and the page that opened this one as a popup (`window.opener`). Off the web (a test, Node, React Native)
// there is no window: nothing opens.

type Win = {
  closed: boolean;
  close(): void;
  location: { href: string };
};
type HostWindow = {
  open?: (url: string, target: string, features: string) => Win | null;
  addEventListener?: (type: 'message', listener: (event: MessageEvent) => void) => void;
  removeEventListener?: (type: 'message', listener: (event: MessageEvent) => void) => void;
  screenX?: number;
  screenY?: number;
  outerWidth?: number;
  outerHeight?: number;
};

/** How often a popup's `closed` is read (a cross-origin window fires nothing when it closes). */
const CLOSE_POLL_MS = 250;
/** How long a closed popup's last messages may take to arrive: a page posts, then closes. */
const CLOSE_GRACE_MS = 300;

type Popup = {
  win: Win;
  queue: string[];
  wake: (() => void) | undefined;
  listener: (event: MessageEvent) => void;
};

const popups = new Map<number, Popup>();
let nextId = 1;

function host(): HostWindow | undefined {
  const win = (globalThis as { window?: HostWindow }).window;
  return win && typeof win.open === 'function' ? win : undefined;
}

/** A message as `popupNext` hands it over; data JSON cannot hold is `null`. */
function messageText(origin: string, data: unknown): string {
  let json: unknown = null;
  try {
    json = data === undefined ? null : JSON.parse(JSON.stringify(data));
  } catch {
    json = null;
  }
  return JSON.stringify({ kind: 'message', origin, data: json });
}

type PhoneHints = { userAgent?: string; userAgentData?: { mobile?: boolean } };

/** The schemes a phone's own apps open: a call, a text. */
const PHONE_SCHEMES = new Set([
  'tel',
  'sms',
  'smsto',
  'mms',
  'mmsto',
  'facetime',
  'facetime-audio',
]);

/**
 * `Browser.canOpen`: whether something opens `url`, as far as a page can tell. A page sees no app, so: `http`, `https` and
 * `mailto` are true (the browser shows the one and hands the other to the system); a phone's schemes (`tel:`, `sms:`) are true
 * on a phone alone, by the browser's own word (`navigator.userAgentData.mobile`, Chromium's), else by a phone's user agent (an
 * iPhone, an Android one that says `Mobile`: Android tablets do not); never on a tablet or a computer, which may have no phone
 * app; any other scheme is false.
 */
export function browserCanOpen(url: string): boolean {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url.trim())?.[1]?.toLowerCase();
  if (!scheme) return false;
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto') return true;
  if (!PHONE_SCHEMES.has(scheme)) return false;
  const nav = (globalThis as { navigator?: PhoneHints }).navigator;
  if (typeof nav?.userAgentData?.mobile === 'boolean') return nav.userAgentData.mobile;
  return /iPhone|iPod|Android.+Mobile|Windows Phone/.test(nav?.userAgent ?? '');
}

/** Shows `url` in a new tab, with no way back to this page (`noopener`). */
export function browserOpen(url: string): boolean {
  const win = host();
  if (!win?.open) return false;
  try {
    win.open(url, '_blank', 'noopener,noreferrer');
    return true;
  } catch {
    return false;
  }
}

/** Sends this page to `url` (`location.assign`), leaving the app; false off the web or for an address it refuses. */
export function browserNavigate(url: string): boolean {
  const location = (globalThis as { location?: { assign?: (url: string) => void; href?: string } })
    .location;
  if (typeof location?.assign !== 'function') return false;
  try {
    const href = new URL(url, location.href).toString();
    // Never a script: only a web address or a mail or phone link leaves the page.
    if (!/^(https?|mailto|tel):/i.test(href)) return false;
    location.assign(href);
    return true;
  } catch {
    return false;
  }
}

type ParentWindow = { postMessage(message: unknown, targetOrigin: string): void };

/** The window around this page's frame; undefined off the web and for a page that is not framed. */
function parentWindow(): ParentWindow | undefined {
  const win = (globalThis as { window?: { parent?: unknown; self?: unknown } }).window;
  if (!win) return undefined;
  try {
    return win.parent && win.parent !== win.self ? (win.parent as ParentWindow) : undefined;
  } catch {
    return undefined;
  }
}

export function pageIsFramed(): boolean {
  return parentWindow() !== undefined;
}

/** `Browser.scrollPageToTop()`: the window back to its top, smoothly, when it is scrolled down; false at the top or with no window. */
export function pageScrollToTop(): boolean {
  const win = globalThis as { scrollY?: number; scrollTo?: (options: ScrollToOptions) => void };
  if (typeof win.scrollTo !== 'function' || (win.scrollY ?? 0) <= 0) return false;
  win.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}

/** The key a build's page reads before its first paint (the compiler's `PREPAINT`): the app said its reader is signed in. */
const SIGNED_IN_KEY = 'bloom.signed-in';

/**
 * `Browser.rememberSignedIn(_:)`: kept for the page's next first paint, which marks its root `data-bloom-signed-in` before anything
 * is drawn, so a server's first frame for signed-out readers is never shown to a reader who is signed in (ADR 0013). No cookie: the
 * server never sees it. With no page (a test, Node), nothing.
 */
export function pageSignedIn(signedIn: boolean): void {
  const page = globalThis as {
    localStorage?: Storage;
    document?: { documentElement?: Element };
  };
  try {
    if (signedIn) page.localStorage?.setItem(SIGNED_IN_KEY, '1');
    else page.localStorage?.removeItem(SIGNED_IN_KEY);
  } catch {}
  const root = page.document?.documentElement;
  if (signedIn) root?.setAttribute('data-bloom-signed-in', '');
  else root?.removeAttribute('data-bloom-signed-in');
}

/** `Browser.remembersSignedIn`: what `pageSignedIn` last kept; false with no page or no storage. */
export function pageRemembersSignedIn(): boolean {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage?.getItem(SIGNED_IN_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * `Browser.servedLanguage`: the root's `lang` while it is the server's (`data-bloom-lang="server"`, the Worker's mark, which the
 * runtime takes off once the page has left the address it was served for).
 */
export function pageServedLanguage(): string | undefined {
  const root = (globalThis as { document?: { documentElement?: Element } }).document
    ?.documentElement;
  if (root?.getAttribute('data-bloom-lang') !== 'server') return undefined;
  return root.getAttribute('lang') || undefined;
}

/**
 * `Browser.interfaceLanguage`: the language the reader asked the page's interface for (`data-bloom-ui-lang` on the root, the document
 * origin's `interfaceLang`: an explicit choice such as `?hl=es`). Never the content's `lang`.
 */
export function pageInterfaceLanguage(): string | undefined {
  const root = (globalThis as { document?: { documentElement?: Element } }).document
    ?.documentElement;
  return root?.getAttribute('data-bloom-ui-lang') || undefined;
}

/** `Browser.removeServedFrame()`: the Worker's box of the server's first frame (`data-bloom-origin-frame`), gone. */
export function pageRemoveServedFrame(): void {
  const page = (globalThis as { document?: Document }).document;
  page?.querySelector('[data-bloom-origin-frame]')?.remove();
}

/** An origin as a browser compares it, or undefined for anything else (`*` included). */
function originOf(text: string): string | undefined {
  try {
    const origin = new URL(text).origin;
    return origin === 'null' ? undefined : origin;
  } catch {
    return undefined;
  }
}

export function embedderPost(json: string, origin: string): boolean {
  const parent = parentWindow();
  const target = originOf(origin);
  if (!parent || !target) return false;
  try {
    parent.postMessage(JSON.parse(json), target);
    return true;
  } catch {
    return false;
  }
}

type OpenerWindow = { postMessage(message: unknown, targetOrigin: string): void; closed?: unknown };

/** The window that opened this page as a popup (`window.opener`); undefined off the web, with none, or once it closed. */
function openerWindow(): OpenerWindow | undefined {
  const win = (globalThis as { window?: { opener?: unknown } }).window;
  if (!win) return undefined;
  try {
    const opener = win.opener as OpenerWindow | null | undefined;
    if (!opener || typeof opener.postMessage !== 'function' || opener.closed === true)
      return undefined;
    return opener;
  } catch {
    return undefined;
  }
}

export function pageHasOpener(): boolean {
  return openerWindow() !== undefined;
}

/** Whether this page has given its opener its answer: a page opened as a popup answers once. */
let openerAnswered = false;

export function openerAnswer(json: string, origin: string): boolean {
  if (openerAnswered) return false;
  const opener = openerWindow();
  const target = originOf(origin);
  if (!opener || !target) return false;
  try {
    opener.postMessage(JSON.parse(json), target);
    openerAnswered = true;
    return true;
  } catch {
    return false;
  }
}

/** `window.close()`: a page a script opened closes; a browser leaves any other open. Nothing off the web. */
export function pageCloseWindow(): void {
  const win = (globalThis as { window?: { close?: () => void } }).window;
  try {
    win?.close?.();
  } catch {}
}

/** How many of the embedding page's messages wait to be read at most: older ones are dropped. */
const EMBEDDER_QUEUE = 100;

type Embedder = { queue: { origin: string; data: unknown }[]; wake: (() => void) | undefined };
let embedder: Embedder | undefined;

/** The parent window's messages, heard from the first ask on: only that window's, whatever their origin (read filters). */
function hearEmbedder(): Embedder {
  if (embedder) return embedder;
  const state: Embedder = { queue: [], wake: undefined };
  embedder = state;
  const parent = parentWindow();
  host()?.addEventListener?.('message', (event) => {
    if (!parent || event.source !== (parent as unknown)) return;
    state.queue.push({ origin: event.origin, data: event.data });
    if (state.queue.length > EMBEDDER_QUEUE) state.queue.shift();
    state.wake?.();
  });
  return state;
}

export function embedderNext(
  origins: readonly string[],
  signal: AbortSignal | undefined,
): Promise<string> {
  if (!parentWindow()) return Promise.resolve('');
  const state = hearEmbedder();
  const allowed = new Set(
    origins.map((o) => originOf(o)).filter((o): o is string => o !== undefined),
  );
  const take = (): string | undefined => {
    while (state.queue.length > 0) {
      const next = state.queue.shift();
      if (next && allowed.has(next.origin)) {
        const text = messageText(next.origin, next.data);
        return text.replace('{"kind":"message",', '{');
      }
    }
    return undefined;
  };
  const ready = take();
  if (ready !== undefined) return Promise.resolve(ready);
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancellation());
      return;
    }
    const onAbort = () => {
      state.wake = undefined;
      reject(cancellation());
    };
    state.wake = () => {
      const next = take();
      if (next === undefined) return;
      state.wake = undefined;
      signal?.removeEventListener('abort', onAbort);
      resolve(next);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * `share(url:title:text:)`: the browser's share sheet (`navigator.share`) where it has one and takes the link, else `text` and the link
 * copied (`navigator.clipboard`). `dismissed` when the person closes the sheet; a sheet that fails otherwise (no press around the call, a
 * refused permission) falls back to the clipboard.
 */
export async function shareOut(url: string, title: string, text: string): Promise<string> {
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  const data: ShareData = { url, ...(title ? { title } : {}), ...(text ? { text } : {}) };
  if (
    typeof nav?.share === 'function' &&
    (typeof nav.canShare !== 'function' || nav.canShare(data))
  ) {
    try {
      await nav.share(data);
      return 'shared';
    } catch (error) {
      if ((error as { name?: string } | undefined)?.name === 'AbortError') return 'dismissed';
    }
  }
  try {
    await nav?.clipboard?.writeText(text ? `${text}\n\n${url}` : url);
    return nav?.clipboard ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * The page's origin (`location.origin`); `undefined` off the web (no `location`) and for an opaque
 * origin, which a browser spells `"null"` (a `file:` page, a sandboxed frame).
 */
export function pageOrigin(): string | undefined {
  const origin = (globalThis as { location?: { origin?: unknown } }).location?.origin;
  return typeof origin === 'string' && origin !== '' && origin !== 'null' ? origin : undefined;
}

/**
 * The fragment of the page's address without its `#` (`location.hash`); `undefined` off the web and
 * when the address has none (an empty `#` included).
 */
export function pageFragment(): string | undefined {
  const hash = (globalThis as { location?: { hash?: unknown } }).location?.hash;
  if (typeof hash !== 'string') return undefined;
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  return fragment === '' ? undefined : fragment;
}

/**
 * Drops the fragment from the page's address: `history.replaceState` with the same path and query and the entry's own
 * state (the navigators' stamps), so nothing navigates, no entry is added and `popstate` never fires. Nothing off the
 * web, when the address has no fragment (not even a bare `#`), or when the browser refuses the address (a sandboxed page).
 */
export function pageClearFragment(): void {
  const win = globalThis as {
    location?: { href?: unknown; pathname?: unknown; search?: unknown };
    history?: {
      state?: unknown;
      replaceState?: (state: unknown, unused: string, url: string) => void;
    };
  };
  const at = win.location;
  // `location.hash` is empty for a bare `#` too: the address itself says whether it has one.
  if (typeof at?.href !== 'string' || !at.href.includes('#') || !win.history?.replaceState) return;
  try {
    win.history.replaceState(
      win.history.state,
      '',
      `${String(at.pathname ?? '')}${String(at.search ?? '')}`,
    );
  } catch {
    // an address the browser refuses leaves it as it was
  }
}

/** Opens an empty popup named `name`, centred over the page: its handle, or -1 when blocked. */
export function popupOpen(name: string, width: number, height: number): number {
  const win = host();
  if (!win?.open) return -1;
  const left = Math.round((win.screenX ?? 0) + ((win.outerWidth ?? 0) - width) / 2);
  const top = Math.round((win.screenY ?? 0) + ((win.outerHeight ?? 0) - height) / 2);
  const features = `popup=yes,width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no`;
  let opened: Win | null = null;
  try {
    opened = win.open('', name, features);
  } catch {
    opened = null;
  }
  if (!opened) return -1;
  const id = nextId++;
  const popup: Popup = {
    win: opened,
    queue: [],
    wake: undefined,
    // Only the window this page opened: another window's message is not this popup's.
    listener: (event) => {
      if (event.source !== (opened as unknown)) return;
      popup.queue.push(messageText(event.origin, event.data));
      popup.wake?.();
    },
  };
  win.addEventListener?.('message', popup.listener);
  popups.set(id, popup);
  return id;
}

export function popupNavigate(id: number, url: string): boolean {
  const popup = popups.get(id);
  if (!popup || popup.win.closed) return false;
  try {
    popup.win.location.href = url;
    return true;
  } catch {
    return false;
  }
}

export function popupClose(id: number): void {
  const popup = popups.get(id);
  if (!popup) return;
  try {
    if (!popup.win.closed) popup.win.close();
  } catch {}
  popup.wake?.();
}

export function popupIsClosed(id: number): boolean {
  const popup = popups.get(id);
  if (!popup) return true;
  try {
    return popup.win.closed;
  } catch {
    return true;
  }
}

function forget(id: number): void {
  const popup = popups.get(id);
  if (!popup) return;
  host()?.removeEventListener?.('message', popup.listener);
  popups.delete(id);
}

function cancellation(): Error {
  const error = new Error('The task was cancelled');
  error.name = 'CancellationError';
  return error;
}

const CLOSED = JSON.stringify({ kind: 'closed' });

/** The popup's next event: a message not read yet, the next one, or `closed` after the grace. */
export function popupNext(id: number, signal: AbortSignal | undefined): Promise<string> {
  const popup = popups.get(id);
  if (!popup) return Promise.resolve(CLOSED);
  const queued = popup.queue.shift();
  if (queued !== undefined) return Promise.resolve(queued);
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancellation());
      return;
    }
    let grace: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearInterval(poll);
      if (grace !== undefined) clearTimeout(grace);
      signal?.removeEventListener('abort', onAbort);
      popup.wake = undefined;
    };
    const check = () => {
      const next = popup.queue.shift();
      if (next !== undefined) {
        done();
        resolve(next);
        return;
      }
      if (grace === undefined && popupIsClosed(id)) {
        grace = setTimeout(() => {
          const late = popup.queue.shift();
          done();
          if (late !== undefined) {
            resolve(late);
            return;
          }
          forget(id);
          resolve(CLOSED);
        }, CLOSE_GRACE_MS);
      }
    };
    const onAbort = () => {
      done();
      reject(cancellation());
    };
    const poll = setInterval(check, CLOSE_POLL_MS);
    popup.wake = check;
    signal?.addEventListener('abort', onAbort, { once: true });
    check();
  });
}

/** How often an auth session's popup is read for its address (a cross-origin page can be read only once it is back). */
const AUTH_POLL_MS = 100;
/** The size of an auth session's popup, as a provider's sign-in page is drawn. */
const AUTH_WIDTH = 500;
const AUTH_HEIGHT = 680;
/**
 * Where the page that waits for an auth session keeps what takes its return, for the popup's own Bloom app to hand its
 * address over as it starts (`handToAuthSessionOpener` in the runtime's `mount`), before it draws or reads anything.
 */
const AUTH_SESSION_SLOT = '__bloomAuthSession';

/** `href` and `back` name one place: the same origin and path (a trailing `/` aside), whatever their query and fragment. */
function authSessionReturns(href: string, back: URL): boolean {
  let at: URL;
  try {
    at = new URL(href);
  } catch {
    return false;
  }
  const path = (p: string) => p.replace(/\/+$/, '') || '/';
  return at.origin === back.origin && path(at.pathname) === path(back.pathname);
}

/**
 * `Browser.openAuthSession`: `url` in a popup centred over the page, and the address the provider sends it back to when it
 * is `returnTo`'s (this page's origin: a popup of another origin cannot be read). It is read from the popup as soon as it
 * is back, and the popup's own app hands it over as it starts (`AUTH_SESSION_SLOT`), so the page there never finishes the
 * sign-in itself; the popup is closed. `undefined` when the popup is blocked or closed first, or off the web.
 */
export function authSessionOpen(
  url: string,
  returnTo: string,
  signal: AbortSignal | undefined,
): Promise<string | undefined> {
  if (signal?.aborted) return Promise.reject(cancellation());
  const win = host();
  const page = (globalThis as { location?: { href?: unknown } }).location?.href;
  if (!win?.open || typeof page !== 'string') return Promise.resolve(undefined);
  let back: URL;
  try {
    back = new URL(returnTo, page);
  } catch {
    return Promise.resolve(undefined);
  }
  const left = Math.round((win.screenX ?? 0) + ((win.outerWidth ?? 0) - AUTH_WIDTH) / 2);
  const top = Math.round((win.screenY ?? 0) + ((win.outerHeight ?? 0) - AUTH_HEIGHT) / 2);
  let opened: Win | null = null;
  try {
    opened = win.open(
      url,
      'bloom-auth-session',
      `popup=yes,width=${AUTH_WIDTH},height=${AUTH_HEIGHT},left=${left},top=${top}`,
    );
  } catch {
    opened = null;
  }
  if (!opened) return Promise.resolve(undefined);
  const popup = opened;
  const slot = win as unknown as Record<string, unknown>;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (value: string | undefined, error?: Error) => {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      signal?.removeEventListener('abort', onAbort);
      if (slot[AUTH_SESSION_SLOT] === take) delete slot[AUTH_SESSION_SLOT];
      try {
        if (!popup.closed) popup.close();
      } catch {}
      if (error) reject(error);
      else resolve(value);
    };
    const take = (href: unknown): boolean => {
      if (settled || typeof href !== 'string' || !authSessionReturns(href, back)) return false;
      finish(href);
      return true;
    };
    const read = () => {
      let closed = true;
      try {
        closed = popup.closed;
      } catch {}
      if (closed) {
        finish(undefined);
        return;
      }
      try {
        take(popup.location.href);
      } catch {
        // the provider's page: another origin, not readable until it sends the popup back
      }
    };
    const onAbort = () => finish(undefined, cancellation());
    // One session at a time: a newer one takes the slot, and the older one still ends when its popup closes.
    slot[AUTH_SESSION_SLOT] = take;
    const poll = setInterval(read, AUTH_POLL_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
