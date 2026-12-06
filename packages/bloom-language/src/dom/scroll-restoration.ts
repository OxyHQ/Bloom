/**
 * Scroll restoration of the panels. A panel is a bounded viewport that scrolls inside itself (`nodes.css`), so the browser's own restoration, which is the
 * document's, has nothing to restore: the navigator keeps the place of each screen instead, by the route that draws it (`key`, one entry of the history).
 *
 * Declarative, with no measuring while the content scrolls: the place is read once, when the screen is left (or the page is hidden), and written once, when the
 * screen is drawn again. It is kept in memory for the session's back and forward and in `history.state` (`bloomScroll`) so a reload comes back to it too.
 *
 * A panel's stack (`NavigationPanel`) has places of its own, apart from the page's and from every other panel's, by the panel's id and the entry's key: they are kept in memory
 * and in the session's storage under the panel (the page's history entry is the address bar's owner's, not the panel's), so a panel remade (a reload, a Deck that restores) comes back to them.
 */
type Places = Record<string, readonly number[]>;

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

export function scrollPlaces(scope?: string): ScrollPlaces {
  let places: Places;
  if (scope === undefined) places = shared ??= held();
  else {
    let found = byPanel.get(scope);
    if (!found) byPanel.set(scope, (found = heldByPanel(scope)));
    places = found;
  }
  const place = (screen: Element) => scrollers(screen).map((e) => Math.round(e.scrollTop));
  return {
    leave(screen, key) {
      if (screen && key !== undefined) places[key] = place(screen);
    },
    enter(screen, key) {
      const tops = places[key];
      if (!tops || tops.every((top) => top === 0)) return;
      let frames = 0;
      const restore = () => {
        const boxes = scrollers(screen);
        let done = true;
        tops.forEach((top, i) => {
          const box = boxes[i];
          if (!box) return;
          box.scrollTop = top;
          if (Math.abs(box.scrollTop - top) > 1) done = false;
        });
        // Rows off screen are laid out as they are reached: write again while the place is still out of what the box can scroll to.
        if (!done && frames++ < 6) requestAnimationFrame(restore);
      };
      requestAnimationFrame(restore);
    },
    persist(screen, key) {
      if (screen && key !== undefined) places[key] = place(screen);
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
