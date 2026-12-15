// The top chrome stack on the DOM (ADR 0020, `chrome-stack-model.ts`): one per screen (`.bl-top-toolbar-screen`), the channel its members join and leave by.
//
// The members are the screen's top toolbar (its box holds its accessory, its search and a pull's stretch: `--bl-chrome-top` is its foot), the views pinned
// under it (a list's pinned row: `pinStack`) and the views declared as top content (`.floatingContentAnchor()`: `joinTopContent`). What follows the scroll is
// the stylesheet's, on the compositor (`design-tokens/chrome-stack.ts`): the live member's mark is the subject of the screen's view timeline, and the
// toolbar's fill, its edge, a bar's hairline and the member's own fill run on it. What CSS cannot know is this module's, and only that:
// - which pinned member is live: the first, in the page's order, that draws (in the tab in front, not folded by its `Collapsible`, not 0 high). A kept tab
//   behind the one in front is `display: none`, so its member is 0 high; a `Collapsible` that shuts says so at once (`chromeStackChanged`);
// - its height (`--bl-stack-pinned` on the screen, so `--bl-chrome-stack` is the stack's height while the member is held: the floating line, a row's scroll margin);
// - without scroll timelines (Firefox, still), whether content lies beneath it (`data-stuck` on the screen), which an observer of the live mark says.
// Each is written in the frame it changes: a ResizeObserver answers after layout and before paint, and a member that joins, leaves or folds updates the stack at once.

import {
  chromeStackState,
  type StackEdge,
  type StackMember,
  type StackState,
  type StackToolbar,
} from './chrome-stack-model';

/** The tag of a pinned member's mark: where the member is in the flow before it is held. An element of its own, so the browser says when it is put in a screen and taken out. */
export const DOCK_MARK = 'bl-dock-mark';
/** The screen's timeline (its scope is the screen), named on the live member's mark alone. */
export const DOCK_TIMELINE = '--bl-dock';
/** What the browser needs for the scroll-linked stack: the stylesheet's condition (`design-tokens/chrome-stack.ts`), kept equal by a test. */
export const SCROLL_LINKED = `(animation-timeline: view()) and (timeline-scope: ${DOCK_TIMELINE}) and (view-timeline-inset: 0px) and (animation-range: exit)`;
/** A shut `Collapsible` (`collapsible.ts`): a member that is one is folded. */
const SHUT = '.bl-collapsible:not([data-open])';

const linked = (): boolean =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports(SCROLL_LINKED);

/** A view pinned under the toolbar: its mark (in the flow, before it) and what sticks (the mark's next sibling). */
interface Pinned {
  readonly mark: HTMLElement;
}

/** A view declared as top content, and the row and list `nodes.css` reads it by (`data-chrome`). */
interface Content {
  readonly view: HTMLElement;
  readonly row: HTMLElement;
  readonly list: HTMLElement;
}

/** The view a member's mark rides: the sticky content after it. */
const stuckView = (p: Pinned): HTMLElement | null =>
  p.mark.nextElementSibling as HTMLElement | null;

/** Whether a member is folded: it is a shut `Collapsible`, or holds one as its only view (a row's wrappers around the strip). */
export function folded(view: Element): boolean {
  let at: Element | null = view;
  for (let depth = 0; at && depth < 4; depth++) {
    if (at.matches(SHUT)) return true;
    at = at.children.length === 1 ? at.firstElementChild : null;
  }
  return false;
}

/** The element a member sticks inside: the nearest ancestor that scrolls, or the window (`null`) where the document does. */
function scrollport(from: Element): Element | null {
  for (let up = from.parentElement; up && up !== from.ownerDocument.body; up = up.parentElement) {
    if (up === from.ownerDocument.documentElement) break;
    if (/auto|scroll|hidden|overlay/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/** One screen's stack. */
class Stack {
  readonly pinned: Pinned[] = [];
  readonly content: Content[] = [];
  live: Pinned | undefined;
  private sizes: ResizeObserver | undefined;
  private observer: IntersectionObserver | undefined;
  private observed: HTMLElement | undefined;
  private watched = new Set<HTMLElement>();

  readonly screen: HTMLElement;

  constructor(screen: HTMLElement) {
    this.screen = screen;
    if (typeof ResizeObserver !== 'undefined') this.sizes = new ResizeObserver(() => this.update());
  }

  join(p: Pinned): void {
    if (this.pinned.includes(p)) return;
    this.pinned.push(p);
    // Now, with what is in place, and again once the rest of this task's members and contents are.
    this.update();
    this.soon();
  }

  /** Once the members that joined in this task are all in place (a row's content is put after its mark, a tab's list after its strip): before the frame paints. */
  private queued = false;
  soon(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.update();
    });
  }

  leave(p: Pinned): void {
    const at = this.pinned.indexOf(p);
    if (at < 0) return;
    this.pinned.splice(at, 1);
    p.mark.style.removeProperty('view-timeline-name');
    this.update();
  }

  /** The members in the page's order (a tab built later may sit earlier in the page). */
  private ordered(): Pinned[] {
    return [...this.pinned].sort((a, b) =>
      a.mark === b.mark ? 0 : a.mark.compareDocumentPosition(b.mark) & 4 ? -1 : 1,
    );
  }

  /** What the model reads of a pinned member, live. */
  member(p: Pinned): StackMember {
    const view = stuckView(p);
    const shown = p.mark.isConnected && !!view && view.getClientRects().length > 0;
    const height = shown && view ? view.getBoundingClientRect().height : 0;
    const flow = shown ? p.mark.getBoundingClientRect().top - this.foot() : null;
    return { flow, height, shown, folded: !!view && folded(view) };
  }

  /** The toolbar's foot in the window: where pinned members are held (`--bl-chrome-top`, as their `top` says). */
  foot(): number {
    const toolbar = this.screen.querySelector<HTMLElement>(':scope > .bl-top-toolbar');
    return toolbar?.getBoundingClientRect().bottom ?? this.screen.getBoundingClientRect().top;
  }

  /** The stack's members and its toolbar as the model reads them, now. */
  input(): {
    toolbar: StackToolbar;
    edge: StackEdge;
    foot: number;
    offset: number;
    members: StackMember[];
    content: StackMember[];
  } {
    const toolbar = this.screen.querySelector<HTMLElement>(':scope > .bl-top-toolbar');
    const presentation = toolbar?.dataset.presentation;
    const kind: StackToolbar = !toolbar
      ? 'none'
      : presentation === 'bar' || presentation === 'navigation'
        ? 'bar'
        : presentation === 'content'
          ? 'content'
          : 'floating';
    const scrollEdge = toolbar?.dataset.scrollEdge;
    const edge: StackEdge =
      scrollEdge === 'always'
        ? 'always'
        : scrollEdge === 'none'
          ? 'none'
          : scrollEdge?.startsWith('soft')
            ? 'soft'
            : this.screen.dataset.topToolbarPlacement === 'overlay' ||
                toolbar?.dataset.tone === 'onImage'
              ? 'auto'
              : 'inset';
    const top = this.screen.getBoundingClientRect().top;
    const port = scrollport(this.screen);
    const doc = this.screen.ownerDocument;
    const offset = (port ?? doc.scrollingElement ?? doc.documentElement).scrollTop;
    const foot = this.foot();
    return {
      toolbar: kind,
      edge,
      foot: foot - top,
      offset,
      members: this.ordered().map((p) => this.member(p)),
      content: this.content.map((c) => {
        const r = c.row.getBoundingClientRect();
        const shown = c.row.isConnected && c.row.getClientRects().length > 0;
        return { flow: shown ? r.top - foot : null, height: shown ? r.height : 0, shown };
      }),
    };
  }

  /** The members changed (one joined, left, folded, was shown or hidden, or changed its height): the live one, its timeline, its height. */
  update(): void {
    const ordered = this.ordered();
    // What each member holds now is what is watched for its size (a strip handed from one kept tab's list to another's is the same view in another row).
    const views = new Set(ordered.map(stuckView).filter((v): v is HTMLElement => v !== null));
    for (const view of this.watched) if (!views.has(view)) this.sizes?.unobserve(view);
    for (const view of views) if (!this.watched.has(view)) this.sizes?.observe(view);
    this.watched = views;
    const live = ordered.find((p) => {
      const m = this.member(p);
      return m.shown && !m.folded && m.height > 0;
    });
    const timelines = linked();
    for (const p of ordered) {
      const on = p === live;
      if (timelines) p.mark.style.setProperty('view-timeline-name', on ? DOCK_TIMELINE : 'none');
      stuckView(p)?.toggleAttribute('data-stack-live', on);
    }
    this.live = live;
    // The screen links its toolbar to a timeline only while a member is live: with none, the toolbar is what its own edge says, transparent at rest.
    this.screen.toggleAttribute('data-dock', live !== undefined);
    const view = live && stuckView(live);
    const height = view ? view.getBoundingClientRect().height : 0;
    if (height > 0)
      this.screen.style.setProperty('--bl-stack-pinned', `${Math.round(height * 100) / 100}px`);
    else this.screen.style.removeProperty('--bl-stack-pinned');
    if (!timelines) this.watch(live?.mark);
  }

  /**
   * No scroll timelines: the browser says when the live mark has gone up past the line where its member is held (an observer whose root is the scroller, its top edge
   * moved down to that line): content lies beneath the member, the screen is `data-stuck`.
   */
  private watch(mark: HTMLElement | undefined): void {
    if (mark === this.observed) return;
    this.observer?.disconnect();
    this.observer = undefined;
    this.observed = mark;
    this.screen.removeAttribute('data-stuck');
    if (!mark || typeof IntersectionObserver === 'undefined') return;
    const view = mark.nextElementSibling;
    const held = view ? Number.parseFloat(getComputedStyle(view).top) || 0 : 0;
    this.observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const above = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);
        this.screen.toggleAttribute('data-stuck', !entry.isIntersecting && above);
      },
      { root: scrollport(mark), rootMargin: `-${held}px 0px 0px 0px` },
    );
    this.observer.observe(mark);
  }

  empty(): boolean {
    return this.pinned.length === 0 && this.content.length === 0;
  }

  dispose(): void {
    this.sizes?.disconnect();
    this.watched.clear();
    this.observer?.disconnect();
    this.screen.removeAttribute('data-dock');
    this.screen.removeAttribute('data-stuck');
    this.screen.style.removeProperty('--bl-stack-pinned');
  }
}

const stacks = new WeakMap<HTMLElement, Stack>();

/** The screen a view is part of the stack of: the screen whose content (its viewport) holds it. A view anywhere else (a shell's column, the toolbar itself) is in none. */
function screenOf(view: Element): HTMLElement | null {
  const screen = view.closest('.bl-top-toolbar-viewport')?.parentElement ?? null;
  return screen?.classList.contains('bl-top-toolbar-screen') ? (screen as HTMLElement) : null;
}

function stackFor(screen: HTMLElement): Stack {
  let stack = stacks.get(screen);
  if (!stack) stacks.set(screen, (stack = new Stack(screen)));
  return stack;
}

function release(stack: Stack): void {
  if (!stack.empty()) return;
  stack.dispose();
  stacks.delete(stack.screen);
}

/**
 * The stack's state now, as the model derives it from the screen's live geometry (ADR 0020): what the stylesheet draws, read back. None for a view in no screen.
 * The runtime draws from CSS; this is what a test, the devtools and the few readers that are scripts (`tab-transition.ts`, `list-keys.ts`) ask.
 */
export function chromeStackOf(view: Element): StackState | undefined {
  const screen = view.classList.contains('bl-top-toolbar-screen')
    ? (view as HTMLElement)
    : screenOf(view);
  if (!screen) return undefined;
  const stack = stacks.get(screen);
  if (!stack) {
    const toolbar = screen.querySelector(':scope > .bl-top-toolbar');
    if (!toolbar) return undefined;
  }
  return chromeStackState((stack ?? new Stack(screen)).input());
}

/** Something in `view` changed what the stack's members draw (a `Collapsible` shut or opened): the stack it is in updates now, not a frame later. */
export function chromeStackChanged(view: Element): void {
  const screen = screenOf(view);
  if (screen) stacks.get(screen)?.update();
}

/**
 * Where `scroller` is scrolled when a pinned member of the stack in `page` is held (its mark sits in the flow where it is before it is held, and it holds `top` px under
 * the scroller's edge); none for a page with no member that draws. `tab-transition.ts` keeps a tab's place under the strip by it.
 */
export function stackHeldAt(page: Element, scroller: HTMLElement): number | undefined {
  const mark = [...page.querySelectorAll<HTMLElement>(`.${DOCK_MARK}`)].find((m) => {
    const view = m.nextElementSibling;
    return !m.hidden && !!view && view.getClientRects().length > 0 && !folded(view);
  });
  if (!mark) return undefined;
  const view = mark.nextElementSibling;
  const held = view ? Number.parseFloat(getComputedStyle(view).top) || 0 : 0;
  const doc = scroller.ownerDocument;
  const edge =
    scroller === (doc.scrollingElement ?? doc.documentElement)
      ? 0
      : scroller.getBoundingClientRect().top;
  return Math.max(
    0,
    Math.round(mark.getBoundingClientRect().top - edge + scroller.scrollTop - held),
  );
}

/** The mark's class, made where there is a DOM to make it in (the module is imported where there is none). */
const stackMark = () =>
  class StackMark extends HTMLElement {
    private stack: Stack | undefined;
    private readonly member: Pinned = { mark: this };

    connectedCallback(): void {
      this.setAttribute('aria-hidden', 'true');
      const screen = screenOf(this);
      // Only a member held in a screen's own content is part of that screen's stack. A view held anywhere else (the shell's sticky columns, a rail) is in
      // none, and its mark is out of the way (`hidden`) until it is put in a screen (the shell moves stacks between layouts).
      this.hidden = !screen;
      if (!screen) return;
      this.stack = stackFor(screen);
      this.stack.join(this.member);
    }

    disconnectedCallback(): void {
      const stack = this.stack;
      this.stack = undefined;
      if (!stack) return;
      stack.leave(this.member);
      release(stack);
    }
  };

/**
 * A list's pinned row joins its screen's stack: the mark goes first in `pinned` (the row, `display: contents`, whose content is held at the stack's foot), a sibling of
 * what sticks in the flow, never inside it (a view timeline sees a sticky box's descendant stay put). Returns what takes it out of the stack.
 */
export function pinStack(pinned: Element): () => void {
  // An element that holds no child (an image, a field) cannot carry the mark, and an SVG mark does not draw an HTML one.
  if (
    typeof customElements === 'undefined' ||
    !(pinned instanceof HTMLElement) ||
    /^(?:br|hr|img|input|textarea)$/i.test(pinned.localName)
  ) {
    return () => {};
  }
  if (!customElements.get(DOCK_MARK)) customElements.define(DOCK_MARK, stackMark());
  const mark = pinned.ownerDocument.createElement(DOCK_MARK);
  // The stylesheet's rules (`design-tokens/chrome-stack.ts`) name it by this class: without it the mark has no box and no timeline inset.
  mark.className = DOCK_MARK;
  pinned.prepend(mark);
  return () => mark.remove();
}

/** How many views of each row, and of each list, are top content: each says so (`data-chrome`, `nodes.css`) while any is. */
const contentViews = new WeakMap<HTMLElement, number>();
const holds = (target: HTMLElement, by: number) => {
  const views = (contentViews.get(target) ?? 0) + by;
  contentViews.set(target, Math.max(0, views));
  target.toggleAttribute('data-chrome', views > 0);
};

/**
 * `.floatingContentAnchor()`: `view` joins the stack of its screen as top content once it is in a list's row (a row drawn in a later frame later still). The stylesheet
 * hangs the list's floating line from it (`nodes.css`, anchor positioning; the stack's held height, `--bl-stack-pinned`). Returns what takes it out.
 */
export function joinTopContent(view: HTMLElement): () => void {
  let joined: { content: Content; stack: Stack | undefined } | undefined;
  let gone = false;
  const join = (): boolean => {
    const row = view.closest<HTMLElement>('.bl-vlist-row');
    const list = row?.parentElement?.parentElement;
    if (!row || !list?.classList.contains('bl-vlist') || gone) return false;
    const content: Content = { view, row, list };
    const screen = screenOf(row);
    const stack = screen ? stackFor(screen) : undefined;
    stack?.content.push(content);
    joined = { content, stack };
    holds(row, 1);
    holds(list, 1);
    return true;
  };
  // In its row after the build that made it: a branch's arm is put in its slot after it is built, a row drawn in a later frame later still, so it looks again after the
  // next microtasks and then once a frame, as long as `marks.ts`'s climbers wait (an element built and never shown gives up).
  let tries = 0;
  const look = () => {
    if (gone || join()) return;
    tries++;
    if (tries < 3) queueMicrotask(look);
    else if (tries < 120 && typeof requestAnimationFrame === 'function')
      requestAnimationFrame(look);
  };
  queueMicrotask(look);
  return () => {
    gone = true;
    if (!joined) return;
    const { content, stack } = joined;
    holds(content.row, -1);
    holds(content.list, -1);
    if (stack) {
      const at = stack.content.indexOf(content);
      if (at >= 0) stack.content.splice(at, 1);
      release(stack);
    }
  };
}
