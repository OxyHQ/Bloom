// A row pinned under the top toolbar docks the screen's toolbar: the toolbar becomes the row's surface (`design-tokens/toolbar-dock.ts` has the why and the rules).
// One mark sits just before the row, in the flow, where the row is before it is held. In a browser with scroll timelines the mark IS the timeline the screen's toolbar is linked to (CSS, on the compositor, nothing here runs per
// frame); in one without them (Firefox) the browser tells this module when the mark crosses the top of the screen's scroller, and it sets one attribute.

/** The tag of the mark: an element of its own, so the browser says when it is put in a screen (`connectedCallback`), or taken out of it (the shell moving a stack between layouts). */
export const DOCK_MARK = 'bl-dock-mark';
/** Without scroll timelines: how far before the row holds the toolbar docks (the observer answers a frame or two late), `design-tokens/toolbar-dock.ts`'s. */
const TOOLBAR_DOCK_FALLBACK_LEAD = 24;
/** The timeline the screen's toolbar is linked to, and the condition under which the browser has the pieces of it: the same as the stylesheet's (`toolbar-dock.ts`), kept equal by a test. */
export const DOCK_TIMELINE = '--bl-dock';
export const SCROLL_LINKED = `(animation-timeline: view()) and (timeline-scope: ${DOCK_TIMELINE}) and (view-timeline-inset: 0px) and (animation-range: exit)`;

/** The marks of each screen, in the order they came into it: the first names the screen's timeline (a name that two marks of a scope took would resolve to no timeline at all). */
const marks = new WeakMap<Element, Set<HTMLElement>>();

const linked = (): boolean =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports(SCROLL_LINKED);

/** The element a pinned row sticks inside: the nearest ancestor that scrolls, or the window (`null`) where the document does. */
function scrollport(from: Element): Element | null {
  for (let up = from.parentElement; up && up !== from.ownerDocument.body; up = up.parentElement) {
    if (up === from.ownerDocument.documentElement) break;
    if (/auto|scroll|hidden|overlay/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/** The mark's class, made where there is a DOM to make it in (the module is imported where there is none). */
const dockMark = () =>
  class DockMark extends HTMLElement {
    private screen: Element | null = null;
    /** The row the mark rides, kept: a mark that is taken out of the page has no parent to read. */
    private row: Element | null = null;
    private observer: IntersectionObserver | undefined;

    connectedCallback(): void {
      this.setAttribute('aria-hidden', 'true');
      this.row = this.parentElement;
      // Only a row held in a screen's own content docks that screen's toolbar: the viewport the screen's toolbar sits beside. A view held anywhere else (the shell's sticky
      // columns, a rail, the toolbar's own controls) docks nothing, and its mark is out of the way (`hidden`) until it is put in a screen (the shell moves stacks between layouts).
      const screen = this.closest('.bl-top-toolbar-viewport')?.parentElement ?? null;
      this.screen = screen?.classList.contains('bl-top-toolbar-screen') ? screen : null;
      this.hidden = !this.screen;
      if (!this.screen) return;
      if (linked()) {
        this.name(true);
        return;
      }
      this.watch();
    }

    disconnectedCallback(): void {
      this.name(false);
      this.observer?.disconnect();
      this.observer = undefined;
      this.row?.removeAttribute('data-docked');
    }

    /**
     * Scroll timelines: this mark is its screen's timeline if it is the first the screen has; when it goes, the next one is. The screen says it has one (`data-dock`): only
     * then is its toolbar linked to a timeline and the name in scope in it, so a screen with nothing pinned (or a name nothing resolves) has no animation at all and its toolbar
     * is what the base style says, transparent with its edge effect.
     */
    private name(on: boolean): void {
      const screen = this.screen;
      if (!screen) return;
      let all = marks.get(screen);
      if (on) {
        if (!all) marks.set(screen, (all = new Set()));
        all.add(this);
      } else all?.delete(this);
      const first = all?.values().next().value as HTMLElement | undefined;
      for (const mark of all ?? [])
        mark.style.setProperty('view-timeline-name', mark === first ? DOCK_TIMELINE : 'none');
      if (!on) this.style.removeProperty('view-timeline-name');
      screen.toggleAttribute('data-dock', first !== undefined);
    }

    /**
     * No scroll timelines: the browser says when the mark has gone up past the line where the row holds (an observer whose root is the scroller, its top edge moved down to
     * that line plus the fallback lead): the mark is out of the root and above it, the row is docked. The mark is in the flow, so it leaves the root upward as the row is
     * reached and never comes back until the content scrolls back.
     */
    private watch(): void {
      if (typeof IntersectionObserver === 'undefined') return;
      const root = scrollport(this);
      const content = this.nextElementSibling ?? this.row;
      // Where the row holds, in px from the scroller's top (`top` of a sticky box computes to a length), and the lead before it.
      const held = content ? Number.parseFloat(getComputedStyle(content).top) || 0 : 0;
      this.observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          const above = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);
          this.row?.toggleAttribute('data-docked', !entry.isIntersecting && above);
        },
        { root, rootMargin: `-${held + TOOLBAR_DOCK_FALLBACK_LEAD}px 0px 0px 0px` },
      );
      this.observer.observe(this);
    }
  };

/**
 * Puts the mark in `pinned` (a list's pinned row, `display: contents`, whose content is held at the chrome's foot) and returns what takes it away. Where the browser has no scroll
 * timelines the row also says when it is docked (`data-docked`, read by the screen's toolbar with `:has`).
 */
export function watchDock(pinned: Element): () => void {
  // An element that holds no child (an image, a field) cannot carry the mark, and an SVG mark does not draw an HTML one.
  if (
    typeof customElements === 'undefined' ||
    !(pinned instanceof HTMLElement) ||
    /^(?:br|hr|img|input|textarea)$/i.test(pinned.localName)
  ) {
    return () => {};
  }
  if (!customElements.get(DOCK_MARK)) customElements.define(DOCK_MARK, dockMark());
  const mark = pinned.ownerDocument.createElement(DOCK_MARK);
  // The stylesheet's rules (`design-tokens/toolbar-dock.ts`) name it by this class: without it the mark has no box and no timeline inset, and its screen's toolbar sits half docked at rest.
  mark.className = DOCK_MARK;
  // First in the pinned row, which is `display: contents`: the mark is a sibling of the row's content in the flow, not inside what sticks.
  pinned.prepend(mark);
  return () => mark.remove();
}
