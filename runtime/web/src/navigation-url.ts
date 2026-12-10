// The browser's address bar and history, for the navigators of a page (`docs/panel-navigation.mdx`).
//
// One navigator at a time OWNS the URL: the active panel of a Deck, or the page's own stack when no panel is active. The address bar shows the
// entry in front of the owner; the other navigators never read or write it. What the owner does reaches the browser, and what the browser does reaches the owner:
//
//   push / replace            `pushState` / `replaceState`, the address of the new entry
//   Back and Forward (button) the owner moves on its own tape: it takes the snapshot the browser entry holds when that entry is its own,
//                             else it moves by as many entries as the browser did (a Deck's active panel goes back one screen)
//   go(delta) of the page     `history.go(delta)`: for a page of one stack the browser's tape and the stack's are the same tape
//   an address with no state  (a typed hash, a link followed by hand) opens that address in the owner
//
// Every browser entry a navigator writes holds `{ seq, owner, tape }`: a number that grows with each entry (how far apart two entries are), the navigator that wrote it, and
// its history at that point (paths and keys). A reload reads it back.
import { type NavigationState, serializeHistory } from './navigation-history';
import { addressChanged } from './page-address';
import { watchServerHead } from './server-head';

/** What the URL layer needs of a navigator. */
export interface UrlClient {
  readonly id: string;
  /** A panel's stack is not the page's: it owns the URL only while it is active. */
  readonly panel: boolean;
  /** Whether it may own the URL: a panel while it is the active one; the page's stack always (it owns it when no panel does). */
  active(): boolean;
  state(): NavigationState;
  /** The address of the entry in front, under the page's base. */
  path(): string;
  /** The browser went to an entry this navigator wrote: take that history. */
  restore(state: NavigationState): void;
  /** The browser went `delta` entries on and the entry is another's: move as far on this tape. */
  move(delta: number): void;
  /** An address with no state of ours: open it (it is under the page's base already removed). */
  open(path: string): void;
}

interface Stamp {
  readonly seq: number;
  readonly owner: string;
  readonly tape: NavigationState;
}

const KEY = 'bloomNav';
const clients: UrlClient[] = [];
let seq = 0;
let listening = false;

const heldBy = (state: unknown): Stamp | undefined =>
  (state as { [KEY]?: Stamp } | null | undefined)?.[KEY];

/** The history a reload finds under the page's own entry: the page's stack as it was, or none. */
export function savedPageTape(): NavigationState | undefined {
  const stamp = heldBy(globalThis.history?.state);
  return stamp?.owner === 'page' ? stamp.tape : undefined;
}

const stamped = (client: UrlClient, at: number) => ({
  ...(globalThis.history?.state as object | null),
  [KEY]: { seq: at, owner: client.id, tape: serializeHistory(client.state()) } satisfies Stamp,
});

/** The navigator that owns the URL now: the most recent active panel, else the page's stack. */
export function urlOwner(): UrlClient | undefined {
  for (let i = clients.length - 1; i >= 0; i--) {
    const client = clients[i]!;
    if (client.panel && client.active()) return client;
  }
  return clients.find((client) => !client.panel);
}

const popstate = (event: PopStateEvent) => {
  follow(event);
  addressChanged();
};

function follow(event: PopStateEvent): void {
  const owner = urlOwner();
  if (!owner) return;
  const stamp = heldBy(event.state);
  if (!stamp) {
    owner.open(location.pathname);
    return;
  }
  if (stamp.owner === owner.id) {
    seq = stamp.seq;
    owner.restore(stamp.tape);
    return;
  }
  const delta = stamp.seq - seq;
  seq = stamp.seq;
  owner.move(delta);
  // The address shows the owner's entry in front, whatever the browser's entry said.
  write(owner, 'replace');
}

function write(client: UrlClient, how: 'push' | 'replace'): void {
  const history = globalThis.history;
  if (!history) return;
  if (how === 'push') seq += 1;
  // Writing the address the page is at again keeps its fragment (a secret a link handed the page, `Browser.fragment`).
  const path = client.path();
  const at = globalThis.location;
  const address =
    how === 'replace' && at && at.hash !== '' && path === `${at.pathname}${at.search}`
      ? `${path}${at.hash}`
      : path;
  try {
    (how === 'push' ? history.pushState : history.replaceState).call(
      history,
      stamped(client, seq),
      '',
      address,
    );
  } catch {
    // an address the browser refuses (a file page, a sandbox) leaves the history as it was
  }
  addressChanged();
}

/** A navigator is on the page: it can own the URL, and the browser's Back and Forward reach it. */
export function registerUrlClient(client: UrlClient): () => void {
  clients.push(client);
  if (!listening) {
    listening = true;
    seq = heldBy(globalThis.history?.state)?.seq ?? 0;
    globalThis.addEventListener?.('popstate', popstate);
    // The head the server wrote for the first address is let go at the next (ADR 0013), whether or not a view claims any.
    watchServerHead();
  }
  return () => {
    clients.splice(clients.indexOf(client), 1);
    if (clients.length === 0) {
      listening = false;
      globalThis.removeEventListener?.('popstate', popstate);
    }
  };
}

/**
 * The page opened at an address deeper than the stack's root (a link, a typed address): the stack has the screens under it (`[root, screen]`) and the browser's tape holds
 * only the one entry, so Back would leave the app. The tape is made the stack's, as the Back of an app that was opened at a screen goes to its root: the entry the page
 * stands on becomes the first screen's, and each screen above it is pushed. `addresses` are the stack's entries' addresses, under the page's base. A reload (an entry that
 * already holds its tape) is left as it is. The entry the page was opened at keeps the address's fragment (`#cs=…`): it is the page's, a secret a link hands
 * it there included, and `Browser.fragment` reads it after this.
 */
export function urlSeed(client: UrlClient, addresses: readonly string[]): void {
  const history = globalThis.history;
  if (!history || client.panel || urlOwner() !== client || heldBy(history.state)) return;
  const { entries, index } = client.state();
  if (index === 0 || addresses.length !== entries.length) return;
  const fragment = globalThis.location?.hash ?? '';
  try {
    for (let at = 0; at <= index; at++) {
      const state = {
        ...(history.state as object | null),
        [KEY]: {
          seq: at === 0 ? seq : ++seq,
          owner: client.id,
          tape: serializeHistory({ entries, index: at }),
        } satisfies Stamp,
      };
      const address =
        at === index && fragment !== '' && !(addresses[at] ?? '').includes('#')
          ? `${addresses[at]}${fragment}`
          : addresses[at];
      (at === 0 ? history.replaceState : history.pushState).call(history, state, '', address);
    }
  } catch {
    // an address the browser refuses (a file page, a sandbox) leaves the history as it was
  }
}

/** `client` pushed an entry: the address bar shows it, and Back returns to the one before. */
export function urlPush(client: UrlClient): void {
  if (urlOwner() === client) write(client, 'push');
}

/** `client` replaced the entry in front, or its history changed under it (it was restored, a tab was chosen). */
export function urlReplace(client: UrlClient): void {
  if (urlOwner() === client) write(client, 'replace');
}

/** The page's stack goes `delta` entries: the browser's own `go`, whose `popstate` the stack follows. False when the client is not the page's owner. */
export function urlGo(client: UrlClient, delta: number): boolean {
  if (client.panel || urlOwner() !== client) return false;
  globalThis.history?.go(delta);
  return true;
}
