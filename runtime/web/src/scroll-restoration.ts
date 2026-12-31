/**
 * Scroll restoration of the stacks: Back and Forward put every scroller of a screen where the person left it. A stack keeps the screens under the one in front (`navigator.ts`),
 * out of the page's layout while they are covered, which loses where their scrollers were (the document is shared by every screen, and a box out of the layout keeps no
 * offset), so what a screen scrolled to is kept apart, by the entry that drew it (`key`, one entry of the history), and written back the moment the screen is in sight again,
 * before the page is painted; a screen drawn again (Forward to a screen Back took away, a reload) gets it once its content can hold it. Every kind of scroller is one place of
 * the same list:
 *
 * - the **document** (single column: the page scrolls, `docs/dom-web-app/README.md`), always the first;
 * - each **box** that scrolls by itself (a panel's `ScrollView`, a `VirtualList` in a bounded panel or a sheet), in the order they are in the screen.
 *
 * A place is two integers, `[row, offset]`. A `VirtualList` is remembered by the row at its top and how far that row's top is from the scroller's edge: its rows far from the top skip their
 * layout and are only estimated until they are seen (`nodes.css`), and a screen drawn again has all of them estimated, so a pixel offset would land on another row; the row is where
 * the person was. Any other scroller is `[-1, top]`, its pixel offset. `[-1, 0]` is the top.
 *
 * Declarative, with no measuring while the content scrolls: the place is read once, when the screen is left (or the page is hidden), and written when the screen is drawn again, as soon
 * as its content can hold it (a feed that arrives later is waited for: `restore`). The browser's own restoration is the document's and works on what is there when the entry is
 * reached, which is the screen that is leaving, so the page's stack takes it over (`history.scrollRestoration = 'manual'`), as it takes the places: in memory for the session's back and
 * forward and in `history.state` (`bloomScroll`) so a reload comes back to them too. A screen with no place starts at the top, as a native screen does, or at its end
 * when its list starts there (`.defaultScrollAnchor(.bottom)`, a conversation), which is also where it is put back when it was left at its end.
 *
 * A panel's stack (`NavigationPanel`) has places of its own, apart from the page's and from every other panel's, by the panel's id and the entry's key: they are kept in memory
 * and in the session's storage under the panel (the page's history entry is the address bar's owner's, not the panel's), so a panel remade (a reload, a Deck that restores) comes back to them.
 * The places of an entry that left the history (a push drops what was ahead) are dropped with it (`keep`).
 *
 * A host that keeps the panel (a Deck's workspace, saved for each viewer and synced) owns the places instead (`PlaceHost`): it is told each time they are written (a screen left,
 * the page hidden) and is where a screen is put back from, so what a reload, another device or another viewer's workspace holds is what is restored.
 */
export type Places = Record<string, readonly number[]>;

/** A host that keeps a panel's places (`NavigationPanel`'s `scroll:` and `onScroll:`). */
export interface PlaceHost {
  /** The places the host holds for the panel, read each time a screen is drawn (the host's own state, so a workspace swapped for another's is the places restored); `undefined`: none held. */
  readonly places?: (() => Places | undefined) | undefined;
  /** The places were written (a screen was left, the page is being hidden): what the host saves. */
  readonly changed?: ((places: Places) => void) | undefined;
}

const KEY = 'bloomScroll';
/** A scroller at its top. */
const TOP = [-1, 0] as const;
/** A screen at the end of its list that starts from the end (`.defaultScrollAnchor(.bottom)`, a conversation): where it starts, and where it is put back
 * when it was left there, however much arrived meanwhile. */
const END = [-2, 0] as const;
/** The end of a screen's list that starts from its end, when it has one. */
const endOf = (screen: Element): Element | null =>
  screen.querySelector(".bl-vlist[data-anchor='bottom'] > .bl-vlist-end");
/** Where a screen starts when it has no place: at its end when its list starts there, else at its top. */
const startOf = (screen: Element): readonly number[] => (endOf(screen) ? END : TOP);
/** How long a place waits for content that is still arriving (a feed being read) before it is given up, in milliseconds. */
const RESTORE_WAIT = 8000;
/** How long a list is kept on its row after it was reached, in milliseconds without a change of layout: the rows near it are laid out, over a few frames, as they come into sight. */
const SETTLE = 250;
/** How many panels' places are kept in memory: the oldest goes (a closed panel has no use for them). */
const PANELS = 32;
/** What the person does that takes the scroll from a restoration: it never fights a finger, a wheel or a key. */
export const TAKEN = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

const scrolls = (box: Element) => /auto|scroll/.test(getComputedStyle(box).overflowY);
const page = (): HTMLElement =>
  (document.scrollingElement ?? document.documentElement) as HTMLElement;
/** Writes a place at once, whatever the scroller's `scroll-behavior` (a smooth restoration is a scroll the person watches). */
const put = (box: HTMLElement, place: ScrollToOptions): void =>
  box.scrollTo({ ...place, behavior: 'instant' as ScrollBehavior });

/**
 * The boxes of a screen that scroll by themselves, vertically and in the order they are drawn. Not the ones inside a row of a list (a post's carousel is no place of the screen), nor a
 * row of chips that scrolls across.
 */
function boxesOf(screen: Element): HTMLElement[] {
  return [...screen.querySelectorAll<HTMLElement>('.bl-scroll, .bl-vlist')].filter(
    (e) =>
      !e.closest('.bl-vlist-row') &&
      !e.classList.contains('bl-scroll-area-horizontal') &&
      // a box out of the page's layout (a tab kept out of sight, `TabContent`) is no place of the screen in sight
      !e.closest('[hidden]') &&
      scrolls(e),
  );
}

/** One place of a screen: the box (or the document) that scrolls, the edge its content is seen from, and the list it scrolls, if it scrolls one. */
interface Scroller {
  readonly view: HTMLElement;
  readonly edge: () => number;
  readonly list: () => HTMLElement | undefined;
}

/** The screen's scrollers: the document first (the list that flows with it, when there is one), then each box. */
/** What scrolls a screen: the nearest ancestor that scrolls (a bounded host's pane), or the page. */
function hostOf(screen: Element): HTMLElement {
  for (
    let up = screen.parentElement;
    up && up !== document.body && up !== document.documentElement;
    up = up.parentElement
  ) {
    if (scrolls(up)) return up;
  }
  return page();
}

function scrollersOf(screen: Element): Scroller[] {
  const flowing = () =>
    [...screen.querySelectorAll<HTMLElement>('.bl-vlist')].find(
      (list) => !scrolls(list) && list.getClientRects().length > 0,
    );
  const scroller = (view: HTMLElement, list: Scroller['list']): Scroller => ({
    view,
    edge: () => (view === page() ? 0 : view.getBoundingClientRect().top),
    list,
  });
  return [
    scroller(hostOf(screen), flowing),
    ...boxesOf(screen).map((view) =>
      scroller(view, () => (view.classList.contains('bl-vlist') ? view : undefined)),
    ),
  ];
}

const rowsOf = (list: HTMLElement): HTMLCollection | undefined =>
  list.querySelector(':scope > .bl-vlist-body')?.children;

/** The first row that is not above `edge`, and where its top is from it: the list's place. `undefined` when the list has no rows. A pinned row (`data-pinned`) is held in sight and is no place. */
function anchor(list: HTMLElement, edge: number): readonly [number, number] | undefined {
  const rows = rowsOf(list);
  if (!rows || rows.length === 0) return undefined;
  const below = (row: Element) =>
    !row.hasAttribute('data-pinned') && row.getBoundingClientRect().bottom > edge;
  // The rows are in order, so the first one in sight is found by halving: a long list is never walked.
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (below(rows[middle]!)) high = middle;
    else low = middle + 1;
  }
  return [low, Math.round(rows[low]!.getBoundingClientRect().top - edge)];
}

function read({ view, edge, list }: Scroller): readonly [number, number] {
  const top = Math.round(view.scrollTop);
  if (top < 1) return TOP;
  const rows = list();
  return (rows && anchor(rows, edge())) ?? [-1, top];
}

/** Writes one scroller's place; whether it holds (a row that is not drawn yet, or content too short to scroll that far, does not). */
function write(scroller: Scroller, row: number, offset: number): boolean {
  const { view, edge, list } = scroller;
  if (row < 0) {
    if (Math.round(view.scrollTop) !== offset) put(view, { top: offset });
    return Math.abs(view.scrollTop - offset) <= 1;
  }
  const rows = list();
  const target = rows && rowsOf(rows)?.[row];
  if (!target) return false;
  const missed = () => target.getBoundingClientRect().top - (edge() + offset);
  const delta = missed();
  if (Math.abs(delta) > 1) put(view, { top: view.scrollTop + delta });
  return Math.abs(missed()) <= 1;
}

/**
 * Runs `attempt` until it holds, without polling: one frame after the screen's tree changes (rows or a scroller that arrive), or its content changes size (an image that loads, rows
 * that are laid out), until it holds, the person takes the scroll, the screen goes, or `RESTORE_WAIT` has passed. With `steady` it is kept after it held, until the layout has been still
 * for `SETTLE`: a list reached by its row has the rows around it laid out as they come into sight, which move it.
 */
/** The restoration each screen is following, by its screen: a newer one (a kept screen shown again) or the screen being left ends it, so two never fight. */
const following = new WeakMap<Element, () => void>();
/** The screens a restoration is following now, for a request of the app to end theirs (`yieldScroll`). */
const followed = new Set<Element>();

/**
 * A request of the app's own takes the scroll (`@Environment(\.scrollTo)`, `list.ts`): the restoration following the screen `view` is in, or a
 * screen inside it, ends, as it does for a finger, a wheel or a key, so a conversation held at its end does not pull the row asked for back down.
 */
export function yieldScroll(view: Element): void {
  for (const screen of [...followed]) {
    if (screen.contains(view) || view.contains(screen)) following.get(screen)?.();
  }
}

function follow(
  screen: Element,
  attempt: () => boolean,
  steady: boolean,
  taking: EventTarget = screen,
): void {
  following.get(screen)?.();
  following.delete(screen);
  if (attempt() && !steady) return;
  let frame = 0;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const sized =
    typeof ResizeObserver === 'function' ? new ResizeObserver(() => changed()) : undefined;
  const watching = new Set<Element>();
  const watch = (target: Element | null | undefined) => {
    if (!sized || !target || watching.has(target)) return;
    watching.add(target);
    sized.observe(target);
  };
  const mutated = new MutationObserver(() => changed());
  const timer = setTimeout(() => stop(), RESTORE_WAIT);
  following.set(screen, stop);
  followed.add(screen);
  function stop(): void {
    if (following.get(screen) === stop) {
      following.delete(screen);
      followed.delete(screen);
    }
    mutated.disconnect();
    sized?.disconnect();
    clearTimeout(timer);
    clearTimeout(quiet);
    if (frame) cancelAnimationFrame(frame);
    for (const type of TAKEN) taking.removeEventListener(type, stop);
  }
  function changed(): void {
    clearTimeout(quiet);
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!screen.isConnected) return stop();
      watch(document.documentElement);
      for (const child of screen.querySelectorAll('.bl-scroll > *, .bl-vlist > *')) watch(child);
      if (!attempt()) return;
      if (steady) quiet = setTimeout(stop, SETTLE);
      else stop();
    });
  }
  for (const type of TAKEN) taking.addEventListener(type, stop, { passive: true, once: true });
  mutated.observe(screen, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style'],
  });
  changed();
}

/**
 * Writes a screen's saved place into its scrollers (the document's included: a screen that has none starts at the top, as the document keeps the offset of the screen it replaced).
 */
function restore(screen: Element, saved: readonly number[]): void {
  if (saved[0] === END[0]) {
    followEnd(screen);
    return;
  }
  const held = saved.length % 2 === 0 ? saved : TOP;
  // Where the document is scrolled, any wheel or key of the page is the person's; a box's is taken by what happens inside the screen.
  const pageMoves = held[0] !== -1 || held[1] !== 0;
  const attempt = (): boolean => {
    const scrollers = scrollersOf(screen);
    let done = true;
    for (let i = 0; i < Math.max(1, held.length / 2); i++) {
      const [row, offset] = [held[i * 2] ?? -1, held[i * 2 + 1] ?? 0];
      const scroller = scrollers[i];
      if (!scroller) done = false;
      else if (!write(scroller, row, offset)) done = false;
    }
    return done;
  };
  follow(
    screen,
    attempt,
    held.some((value, i) => i % 2 === 0 && value >= 0),
    pageMoves ? document : screen,
  );
}

/** The screen's list end in view (the browser brings it, `block: 'end'`), held once it is in sight; nothing moves when it already is. */
function followEnd(screen: Element): void {
  follow(
    screen,
    () => {
      const end = endOf(screen);
      if (!end) return false;
      // A list in a bounded conversation ends above its composer. Its last
      // row can be inside the window and still below the list's visible edge.
      const sight = () => {
        const windowEdge = end.ownerDocument.defaultView?.innerHeight ?? 0;
        const list = end.parentElement;
        const edge =
          list && scrolls(list)
            ? Math.min(windowEdge, list.getBoundingClientRect().bottom)
            : windowEdge;
        return end.getBoundingClientRect().bottom <= edge + 1;
      };
      if (sight()) return true;
      end.scrollIntoView({
        block: 'end',
        inline: 'nearest',
        behavior: 'instant' as ScrollBehavior,
      });
      return sight();
    },
    // Kept until the screen has been still a moment: its rows arrive and are laid out over the next frames.
    true,
    document,
  );
}

/**
 * A list that starts from its end (`.defaultScrollAnchor(.bottom)`) put in a screen that was already drawn (an app's own navigation, rows that
 * arrive after the screen), or grown past the window while its reader was at its end: the screen is placed at the end as a screen is put back where
 * it was, since the document's first place (`scroll-initial-target`) is only the page's first, and the browser keeps no anchor at the very top. It
 * never fights the reader (a finger, a wheel or a key takes the scroll from it).
 */
export function holdListEnd(list: Element): void {
  followEnd(list.closest('.bl-top-toolbar-screen, .bl-bottom-toolbar-screen') ?? list);
}

export interface ScrollPlaces {
  /** Remember where what the box holds (the screen in front) was left, under `key`. */
  leave(screen: Element | null, key: string | undefined): void;
  /**
   * Put a screen back where it was left, once it is drawn: the rows it holds are laid out over the next frames. A screen that is `drawn` already (a kept screen in sight
   * again, its rows where they were) is put back at once, before the page is painted.
   */
  enter(screen: Element, key: string, drawn?: boolean): void;
  /** Write the places into the history entry (the page is being hidden or reloaded). */
  persist(screen: Element | null, key: string | undefined): void;
  /** Forget the places of every entry that is not in `keys`: the entries the history still holds. */
  keep(keys: readonly string[]): void;
  /** The place left under `from` is `to`'s too: a kept screen drawn for another entry (a tab bar's page chosen again) comes back where it was left. */
  carry(from: string, to: string): void;
}

/** For a test: forget the places of the page. */
export function resetScrollPlaces(): void {
  shared = undefined;
  byPanel.clear();
}

/** One set of places for the page: a navigator drawn again (a root that rebuilds) finds what the last one kept. */
let shared: Places | undefined;
/** The places of each panel, by its id. */
const byPanel = new Map<string, Places>();
const storageKey = (scope: string) => `bloom.scroll.${scope}`;
let claimed = false;

/** The places the history entry holds (a reload, a restored session), or none. */
function held(): Places {
  const state = globalThis.history?.state as { [KEY]?: Places } | null | undefined;
  return { ...(state?.[KEY] ?? {}) };
}

function heldByPanel(scope: string): Places {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(storageKey(scope)) ?? '{}') as Places;
  } catch {
    return {};
  }
}

const LEFT = 'bloom.scroll.left';

/**
 * The document's place is ours from the first stack on: the browser restores it for the entry it reaches, when that is still the screen that is leaving and when a feed has not arrived,
 * and its restoration of a reload is a one-shot too. Vertically that is the places of the stacks (`restore`); the one thing left to the document is how far a Deck wider than the window
 * is scrolled across (it is no place of any entry), which a reload brings back, as the browser's would have, once the page is wide enough.
 */
function claimDocument(): void {
  if (claimed || typeof document === 'undefined') return;
  claimed = true;
  try {
    globalThis.history.scrollRestoration = 'manual';
  } catch {
    // a browser that does not take it keeps its own restoration: the places are still written after it
  }
  const reached = globalThis.performance?.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  let left = 0;
  try {
    left = reached?.type === 'reload' ? Number(globalThis.sessionStorage?.getItem(LEFT)) || 0 : 0;
  } catch {
    left = 0;
  }
  if (left > 0)
    requestAnimationFrame(() =>
      follow(
        document.body,
        () => {
          put(page(), { left });
          return Math.abs(page().scrollLeft - left) <= 1;
        },
        false,
        document,
      ),
    );
  globalThis.addEventListener?.('pagehide', () => {
    try {
      globalThis.sessionStorage?.setItem(LEFT, String(Math.round(page().scrollLeft)));
    } catch {
      // storage that cannot be written leaves a reload at the left
    }
  });
}

export function scrollPlaces(scope?: string, host?: PlaceHost): ScrollPlaces {
  claimDocument();
  let places: Places;
  if (scope === undefined) places = shared ??= held();
  else {
    let found = byPanel.get(scope);
    if (!found) {
      byPanel.set(scope, (found = heldByPanel(scope)));
      if (byPanel.size > PANELS) byPanel.delete(byPanel.keys().next().value as string);
    }
    places = found;
  }
  // A screen's place is written here and told to the host: which, when it holds the places, adds it to the ones it holds (not to what another workspace left in this session).
  const save = (screen: Element, key: string) => {
    // The person is leaving the screen: a restoration still waiting for its content is over.
    following.get(screen)?.();
    // A list that starts from its end, left at it, is put back at its end (lines may have arrived meanwhile).
    const end = endOf(screen);
    const saved = end?.parentElement?.hasAttribute('data-at-end')
      ? [...END]
      : scrollersOf(screen).flatMap((scroller) => [...read(scroller)]);
    places[key] = saved;
    host?.changed?.(host.places ? { ...(host.places() ?? {}), [key]: saved } : { ...places });
  };
  return {
    leave(screen, key) {
      if (screen && key !== undefined) save(screen, key);
    },
    enter(screen, key, drawn = false) {
      // The host's places, when it keeps them, are the only ones: they are what its workspace holds, whatever this session left.
      const saved = (host?.places ? (host.places() ?? {}) : places)[key];
      if (drawn) restore(screen, saved ?? startOf(screen));
      else {
        // Waiting for the frame is a restoration of the screen too: one that comes first (the screen shown again, or left) ends it.
        const frame = requestAnimationFrame(() => {
          following.delete(screen);
          // A screen that went before its frame (its tree unmounted) has no place to take: the document is the screen in front's.
          if (screen.isConnected) restore(screen, saved ?? startOf(screen));
        });
        following.get(screen)?.();
        following.set(screen, () => cancelAnimationFrame(frame));
      }
    },
    persist(screen, key) {
      if (screen && key !== undefined) save(screen, key);
      if (scope !== undefined) {
        try {
          globalThis.sessionStorage?.setItem(storageKey(scope), JSON.stringify(places));
        } catch {
          // storage that cannot be written keeps the session's places in memory only
        }
        return;
      }
      const state = (globalThis.history?.state ?? {}) as Record<string, unknown>;
      try {
        globalThis.history?.replaceState({ ...state, [KEY]: places }, '');
      } catch {
        // a history entry that cannot be written keeps the session's places only
      }
    },
    carry(from, to) {
      const saved = places[from];
      if (saved) places[to] = saved;
    },
    keep(keys) {
      const alive = new Set(keys);
      const only = (all: Places): Places =>
        Object.fromEntries(Object.entries(all).filter(([key]) => alive.has(key)));
      for (const key of Object.keys(places)) if (!alive.has(key)) delete places[key];
      const hosted = host?.places?.();
      if (hosted && Object.keys(only(hosted)).length !== Object.keys(hosted).length)
        host?.changed?.(only(hosted));
    },
  };
}

/** The event a stack's host sends itself when it is put back in the page after it was taken out (the shell moved it to another layout). */
export const MOVED = 'bl-moved';
/** The tag of a stack's host: an element of its own, so the browser says when it is put back in the page (`connectedCallback`) and nothing has to look for it. */
export const STACK_HOST = 'bl-stack';

/** Defines the stack host once, where there is a DOM to define it in. */
export function defineStackHost(): void {
  if (
    typeof customElements === 'undefined' ||
    typeof HTMLElement === 'undefined' ||
    customElements.get(STACK_HOST)
  )
    return;
  customElements.define(
    STACK_HOST,
    class extends HTMLElement {
      private left = false;
      disconnectedCallback(): void {
        this.left = true;
      }
      connectedCallback(): void {
        if (!this.left) return;
        this.left = false;
        this.dispatchEvent(new Event(MOVED));
      }
    },
  );
}

/**
 * A stack the shell moves (a layout change takes its host out of the page and puts it back somewhere else: the Deck, the standard shell, the compact one) is the same stack with
 * the same screens, and keeps where they were scrolled to: a box that is taken out of the page loses its place, so the place of each scroller is kept as it is scrolled (one write
 * per scroll event, nothing is read) and written back, with the same retries as a screen's own restoration, when the host is in the page again (`MOVED`, which what depends on where
 * the host is listens to as well: a screen's colour). What scrolls the stack from outside it (a Deck card, the page: its screens' lists are in their host's flow) is kept the same
 * way and its place given to what scrolls the stack where it is put (the page with the Deck off, the next Deck card): a screen at 700 in a Deck panel is at 700 in the document.
 * Answers the cleanup.
 */
export function keepPlace(host: HTMLElement): () => void {
  const tops = new WeakMap<Element, number>();
  /** The nearest box around the stack that was scrolled, and where to: the place its screens are at when nothing inside the stack scrolls them. */
  let outer: { box: HTMLElement; top: number } | undefined;
  host.addEventListener(
    'scroll',
    (event) => {
      const box = event.target;
      if (box instanceof HTMLElement) tops.set(box, box.scrollTop);
    },
    { capture: true, passive: true },
  );
  // A scroll does not bubble, but every one passes the document's capture: one that scrolled a box around the stack (or the page) is that box's place.
  const around = (event: Event) => {
    const box = event.target === document ? page() : event.target;
    if (!(box instanceof HTMLElement) || !host.isConnected) return;
    if (box !== page() && (box === host || !box.contains(host))) return;
    // The page holds the stack too while a nearer box scrolls it: the nearer one is the place.
    if (outer && outer.box !== box && box.contains(outer.box) && outer.box.contains(host)) return;
    outer = { box, top: box.scrollTop };
  };
  document.addEventListener('scroll', around, { capture: true, passive: true });
  // A deferred shell can put the same page into its placeholder and then the loaded
  // column before the first frame. Only the final host should receive the saved place.
  let move = 0;
  const moved = () => {
    const mine = ++move;
    const kept = outer;
    let frames = 0;
    const write = () => {
      if (mine !== move || !host.isConnected) return;
      let done = true;
      for (const box of boxesOf(host)) {
        const top = tops.get(box);
        if (top === undefined) continue;
        put(box, { top });
        if (Math.abs(box.scrollTop - top) > 1) done = false;
      }
      if (kept && kept.top > 0) {
        const now = hostOf(host);
        put(now, { top: kept.top });
        if (Math.abs(now.scrollTop - kept.top) > 1) done = false;
        else outer = { box: now, top: now.scrollTop };
      }
      if (!done && frames++ < 6) requestAnimationFrame(write);
    };
    // Apply it in the same rendering turn, even if the stack moved inside an animation
    // frame. Only content that cannot hold it yet needs to wait for the next frame.
    queueMicrotask(write);
  };
  host.addEventListener(MOVED, moved);
  return () => {
    move++;
    document.removeEventListener('scroll', around, { capture: true });
    host.removeEventListener(MOVED, moved);
  };
}
