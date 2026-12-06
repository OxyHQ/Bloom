/**
 * Scroll restoration of the panels. A panel is a bounded viewport that scrolls inside itself (`nodes.css`), so the browser's own restoration, which is the
 * document's, has nothing to restore: the navigator keeps the place of each screen instead, by the route that draws it (`key`, one entry of the history).
 *
 * Declarative, with no measuring while the content scrolls: the place is read once, when the screen is left (or the page is hidden), and written once, when the
 * screen is drawn again. It is kept in memory for the session's back and forward and in `history.state` (`bloomScroll`) so a reload comes back to it too.
 *
 * A panel's stack (`NavigationPanel`) has places of its own, apart from the page's and from every other panel's, by the panel's id and the entry's key: they are kept in memory
 * and in the session's storage under the panel (the page's history entry is the address bar's owner's, not the panel's), so a panel remade (a reload, a Deck that restores) comes back to them.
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
const scrollers = (screen: Element) =>
  [...screen.querySelectorAll<HTMLElement>('.bl-scroll, .bl-vlist')].filter((e) =>
    /auto|scroll/.test(getComputedStyle(e).overflowY),
  );

/** The places the history entry holds (a reload, a restored session), or none. */
function held(): Places {
  const state = globalThis.history?.state as { [KEY]?: Places } | null | undefined;
  return { ...(state?.[KEY] ?? {}) };
}

export interface ScrollPlaces {
  /** Remember where what the box holds (the screen in front) was left, under `key`. */
  leave(screen: Element | null, key: string | undefined): void;
  /** Put a screen back where it was left, once it is drawn: the rows it holds are laid out over the next frames. */
  enter(screen: Element, key: string): void;
  /** Write the places into the history entry (the page is being hidden or reloaded). */
  persist(screen: Element | null, key: string | undefined): void;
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

function heldByPanel(scope: string): Places {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(storageKey(scope)) ?? '{}') as Places;
  } catch {
    return {};
  }
}

/** How long a place waits for content that is still arriving (a feed being read) before it is given up, in milliseconds. */
const RESTORE_WAIT = 8000;

/**
 * Writes a screen's places into its scrollers. A list may not be there yet or may still be loading, and rows off screen are laid out as they are reached, so a place the box
 * cannot hold yet is written again, one frame after the screen's tree changes (event driven: nothing is polled while it scrolls), until the box holds it, the person takes the scroll
 * (the wheel, a touch, a key, a press), the screen goes, or `RESTORE_WAIT` has passed.
 */
function restore(screen: Element, tops: readonly number[]): void {
  const write = (): boolean => {
    const boxes = scrollers(screen);
    let done = true;
    tops.forEach((top, i) => {
      const box = boxes[i];
      if (!box) {
        done = false;
        return;
      }
      box.scrollTop = top;
      if (Math.abs(box.scrollTop - top) > 1) done = false;
    });
    return done;
  };
  if (write()) return;
  let frame = 0;
  const taken = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const observer = new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!screen.isConnected || write()) stop();
    });
  });
  const timer = setTimeout(() => stop(), RESTORE_WAIT);
  function stop(): void {
    observer.disconnect();
    clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
    for (const type of taken) screen.removeEventListener(type, stop);
  }
  for (const type of taken) screen.addEventListener(type, stop, { passive: true, once: true });
  observer.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
}

export function scrollPlaces(scope?: string, host?: PlaceHost): ScrollPlaces {
  let places: Places;
  if (scope === undefined) places = shared ??= held();
  else {
    let found = byPanel.get(scope);
    if (!found) byPanel.set(scope, (found = heldByPanel(scope)));
    places = found;
  }
  const place = (screen: Element) => scrollers(screen).map((e) => Math.round(e.scrollTop));
  // A screen's place is written here and told to the host: which, when it holds the places, adds it to the ones it holds (not to what another workspace left in this session).
  const write = (screen: Element, key: string) => {
    const tops = place(screen);
    places[key] = tops;
    host?.changed?.(host.places ? { ...(host.places() ?? {}), [key]: tops } : { ...places });
  };
  return {
    leave(screen, key) {
      if (screen && key !== undefined) write(screen, key);
    },
    enter(screen, key) {
      // The host's places, when it keeps them, are the only ones: they are what its workspace holds, whatever this session left.
      const tops = (host?.places ? host.places() ?? {} : places)[key];
      if (!tops || tops.every((top) => top === 0)) return;
      requestAnimationFrame(() => restore(screen, tops));
    },
    persist(screen, key) {
      if (screen && key !== undefined) write(screen, key);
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
  };
}

/** The event a stack's host sends itself when it is put back in the page after it was taken out (the shell moved it to another layout). */
export const MOVED = 'bl-moved';
/** The tag of a stack's host: an element of its own, so the browser says when it is put back in the page (`connectedCallback`) and nothing has to look for it. */
export const STACK_HOST = 'bl-stack';

/** Defines the stack host once, where there is a DOM to define it in. */
export function defineStackHost(): void {
  if (typeof customElements === 'undefined' || typeof HTMLElement === 'undefined' || customElements.get(STACK_HOST)) return;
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
 * the host is listens to as well: a screen's colour).
 */
export function keepPlace(host: HTMLElement): void {
  const tops = new WeakMap<Element, number>();
  host.addEventListener(
    'scroll',
    (event) => {
      const box = event.target;
      if (box instanceof HTMLElement) tops.set(box, box.scrollTop);
    },
    { capture: true, passive: true },
  );
  host.addEventListener(MOVED, () => {
    let frames = 0;
    const write = () => {
      let done = true;
      for (const box of scrollers(host)) {
        const top = tops.get(box);
        if (top === undefined) continue;
        box.scrollTop = top;
        if (Math.abs(box.scrollTop - top) > 1) done = false;
      }
      if (!done && frames++ < 6) requestAnimationFrame(write);
    };
    requestAnimationFrame(write);
  });
}
