// Structural marks: the classes the runtime sets where the stylesheet would otherwise ask `:has()` of the structure it built. The runtime
// knows what it put where (a ZStack's one child, a stack's Spacer, a scroller under a stack, the root's view), so it says so once, after the
// build, and the stylesheet reads a class. A `:has()` costs every mutation of what its argument names, anywhere under the element it is asked
// of: an inline style written by an animation, a `hidden` toggled, a row inserted would restyle the whole document (measured on the Pixel:
// 81 recalcs and 327 ms of style in 5 s of an idle feed, 10x what the same page costs without them).
//
// Everything is settled in one microtask after the synchronous build that changed it (before the frame is drawn), and again when a region
// of a marked element is built again. What climbs to the ancestors (a Spacer, a scroller) waits until it is in the page.
import { onCleanup } from './reactive';

/** The stacks whose children changed: their marks are read again from their children. */
const stacks = new Set<HTMLElement>();
/** Spacers and scrollers whose ancestors are marked once they are in the page, and how many frames each has waited. */
const climbers = new Map<HTMLElement, number>();
let rootDirty = false;
let queued = false;
let framed = false;
/** How many frames a mark waits for its element to be put in the page before it gives up (an element built and never shown). */
const PATIENCE = 120;

function schedule(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(flush);
}

const isStack = (e: Element): boolean => {
  const l = e.classList;
  return l.contains('bl-v') || l.contains('bl-h') || l.contains('bl-z');
};

/**
 * A Group's box and `TabContent`'s (and each tab it keeps) draw no box (`bl-group-contents`, `display: contents`): the stack around them lays out what
 * they hold as its own children, so its marks are read from those, however deep, and a change inside one is a change of the stack's.
 */
const isGroup = (e: Element): boolean => e.classList.contains('bl-group-contents');

// At the window, the navigation host and its screens also use display: contents.
// A stack with its own tab bar is a real column and takes responsibility for its children.
function rootLayer(e: Element): boolean {
  const l = e.classList;
  return (
    isGroup(e) ||
    l.contains('bl-navigation-screens') ||
    (l.contains('bl-navigation-stack') && !l.contains('bl-navigation-tabs'))
  );
}

function* rootViews(parent: Element): Generator<Element> {
  for (let c = parent.firstElementChild; c; c = c.nextElementSibling) {
    if (c.hasAttribute(COVERED) || c.hasAttribute('hidden')) continue;
    if (rootLayer(c)) yield* rootViews(c);
    else yield c;
  }
}

/** The children `e` lays out: its own, and those of the Groups in it. */
function* laidOut(e: Element): Generator<Element> {
  for (let c = e.firstElementChild; c; c = c.nextElementSibling)
    if (isGroup(c)) yield* laidOut(c);
    else yield c;
}

/** `parent`'s children changed (a child put in it or taken out): its marks, and the root's when it is the root or the root's child, are read again. */
export function childrenChanged(parent: globalThis.Node | null): void {
  if (!(parent instanceof HTMLElement)) return;
  // A Group's children are the stack's around it.
  let stack: HTMLElement | null = parent;
  while (stack && isGroup(stack)) stack = stack.parentElement;
  if (stack && stack !== parent && isStack(stack)) {
    stacks.add(stack);
    schedule();
  }
  if (isStack(parent)) {
    stacks.add(parent);
    schedule();
  }
  let outer = stack;
  while (outer && rootLayer(outer)) outer = outer.parentElement;
  if (outer?.id === 'root' || outer?.parentElement?.id === 'root') rootChanged();
}

/** `e`'s own inline style changed: the marks of the stack it is in (and its own, a ZStack's) are read again. */
export function styleChanged(e: HTMLElement): void {
  childrenChanged(e.parentElement);
  if (e.classList.contains('bl-z')) childrenChanged(e);
}

/** `e`'s place in the root changed (`.frame(maxHeight: .full)` on the root's view): the host is read again. */
export function rootChanged(): void {
  rootDirty = true;
  schedule();
}

const SCREENS = ['bl-top-toolbar-screen', 'bl-bottom-toolbar-screen'];

/** A stack's marks, from its children: what its own rules in `nodes.css` would have asked `:has(> …)`. */
function settle(e: HTMLElement): void {
  let spacer = false;
  let grows = false;
  let fullWidth = false;
  const overlay = e.classList.contains('bl-z');
  let scroller = false;
  for (const c of laidOut(e)) {
    const l = c.classList;
    if (l.contains('bl-spacer')) spacer = true;
    // A bounded shell's viewport height is a fallback for content-sized hosts.
    // When a sibling takes space, the ZStack's track must fit its allocation.
    if (
      overlay &&
      !scroller &&
      (l.contains('bl-scroll') ||
        l.contains('bl-vlist') ||
        c.getAttribute('data-bl-id') === 'app-shell-bounded')
    )
      scroller = true;
    // A limit isn't a request to stretch. In particular, .lines(1) adds a
    // max-width so a timestamp can truncate, while its stack must still hug
    // the text. An explicit .frame(maxWidth: .full) carries bl-fill-w.
    if (c instanceof HTMLElement && c.hasAttribute('style')) {
      const style = c.style;
      if (style.flexGrow) grows = true;
      if (
        style.width === '100%' ||
        style.minWidth === '100%' ||
        (style.maxWidth === '100%' && l.contains('bl-fill-w'))
      )
        fullWidth = true;
    }
    if (c.hasAttribute('data-grows')) grows = true;
  }
  // What a ZStack gives way to is its own box's one child (a screen, a page with something under it), never a Group's.
  let count = 0;
  let only: Element | null = null;
  let screens = false;
  for (let c = e.firstElementChild; c; c = c.nextElementSibling) {
    count++;
    only = c;
    if (SCREENS.some((s) => c.classList.contains(s))) screens = true;
  }
  // The Deck shares its row with a sticky sidebar. Use AppShell's declared frame
  // for the room it reserves, including when it is folded to a rail.
  if (e.dataset.blId === 'app-shell-deck') {
    const side = e.querySelector<HTMLElement>(':scope > [data-bl-id="app-shell-column"]');
    e.style.setProperty('--bl-deck-sidebar', side?.style.width || '0px');
  }
  const l = e.classList;
  if (overlay) {
    // A ZStack with nothing of its own around one screen, one page with something under it, or one ZStack with nothing of its own gives way
    // (`display: contents`, one screen, one chrome); one that holds a screen is the size of its cell; one that holds a scroller is bounded by it.
    const one = count === 1 ? only : null;
    const through =
      !!one &&
      (SCREENS.some((s) => one.classList.contains(s)) ||
        one.classList.contains('bl-underlaid') ||
        (one.classList.contains('bl-z') && !one.hasAttribute('style')));
    l.toggle('bl-z-through', through);
    l.toggle('bl-z-screens', screens);
    l.toggle('bl-z-scroller', scroller);
  }
  l.toggle('bl-spaced', spacer);
  l.toggle('bl-holds-grow', grows);
  l.toggle('bl-holds-full-width', fullWidth);
}

/** The stacks that hold `e` somewhere below them are marked with `mark` while it is there: the class is read again when it goes. */
function climb(e: HTMLElement): boolean {
  if (!e.isConnected) return false;
  const marks = climbMarks(e);
  for (let up = e.parentElement; up && up !== document.body; up = up.parentElement)
    for (const [stack, mark] of marks) if (up.classList.contains(stack)) up.classList.add(mark);
  return true;
}

/**
 * What a climber marks: every stack above a scroller holds one; a column above a row's Spacer holds a row's Spacer, and the other way; every
 * ZStack above a cutout holds one.
 */
function climbMarks(e: HTMLElement): (readonly [string, string])[] {
  if (e.classList.contains('bl-cutout')) return [['bl-z', 'bl-holds-cutout']];
  if (!e.classList.contains('bl-spacer'))
    return [
      ['bl-v', 'bl-holds-scroll'],
      ['bl-h', 'bl-holds-scroll'],
    ];
  const parent = e.parentElement;
  if (parent?.classList.contains('bl-v')) return [['bl-h', 'bl-holds-column-spacer']];
  if (parent?.classList.contains('bl-h')) return [['bl-v', 'bl-holds-row-spacer']];
  return [];
}

/** The ancestors a climber left: each keeps its mark only while something else below it still asks for it. */
function unclimb(ancestors: HTMLElement[]): void {
  for (const up of ancestors) {
    if (up.classList.contains('bl-holds-scroll'))
      up.classList.toggle('bl-holds-scroll', !!up.querySelector('.bl-vlist, .bl-scroll'));
    if (up.classList.contains('bl-holds-column-spacer'))
      up.classList.toggle('bl-holds-column-spacer', !!up.querySelector('.bl-v > .bl-spacer'));
    if (up.classList.contains('bl-holds-row-spacer'))
      up.classList.toggle('bl-holds-row-spacer', !!up.querySelector('.bl-h > .bl-spacer'));
    if (up.classList.contains('bl-holds-cutout'))
      up.classList.toggle('bl-holds-cutout', !!up.querySelector('.bl-cutout'));
  }
}

/**
 * `e` (a Spacer, a scroll view, a list, a cutout) marks the stacks above it once it is in the page, and they are read again when the computation
 * that made it is disposed (`e` is taken out with it).
 */
export function marksAncestors(e: HTMLElement): void {
  climbers.set(e, 0);
  schedule();
  onCleanup(() => {
    climbers.delete(e);
    const ancestors: HTMLElement[] = [];
    for (let up = e.parentElement; up && up !== document.body; up = up.parentElement)
      ancestors.push(up);
    // The branch takes `e` out after it disposes it: what is left below each ancestor is read then.
    queueMicrotask(() => unclimb(ancestors));
  });
}

/** The ZStacks around the root's view that are the window's chat shell, and the host the page is drawn in. */
const html = (): HTMLElement | null => globalThis.document?.documentElement ?? null;
let bounded = 0;

/** A bounded host (the compact pane, `app-shell-bounded`): its pane scrolls the screens, not the window. */
export function boundedHost(): void {
  bounded++;
  rootDirty = true;
  schedule();
  onCleanup(() => {
    bounded--;
    rootChanged();
  });
}

function settleRoot(): void {
  const root = globalThis.document?.getElementById('root');
  const page = html();
  if (!page) return;
  let fills = false;
  let chat = false;
  if (root)
    for (const c of rootViews(root)) {
      if (c.classList.contains('bl-fill-h')) fills = true;
      if (c.classList.contains('bl-chat-shell')) chat = true;
      if (c.classList.contains('bl-z'))
        c.classList.toggle(
          'bl-root-chat-z',
          Array.from(c.children).some((g) => g.classList.contains('bl-chat-shell')),
        );
    }
  root?.classList.toggle('bl-root-fill', fills);
  root?.classList.toggle('bl-root-chat', chat);
  page.classList.toggle('bl-root-chat', chat);
  page.classList.toggle('bl-bounded', fills || bounded > 0);
}

/** The attribute of a screen a stack keeps under the one in front (`navigator.ts`): it is out of sight, and claims nothing of the page around it. */
export const COVERED = 'data-bl-covered';
/** Whether `e` is in a covered screen. */
export const isCovered = (e: Element): boolean => e.closest(`[${COVERED}]`) !== null;

/** What reads the page again when a screen is covered or uncovered (a screen's colour, `theme.ts`). */
const coverListeners = new Set<() => void>();
export function onCoveredChange(listener: () => void): void {
  coverListeners.add(listener);
}

/** A class on the page (`<html>`) while any of the elements that ask for it is there and in sight (an open drawer, a deck on the page's scroll); one in a covered screen asks nothing. */
const pageFlags = new Map<string, Set<Element>>();
function settleFlag(name: string, holders: ReadonlySet<Element>): void {
  let on = false;
  for (const holder of holders)
    if (!isCovered(holder)) {
      on = true;
      break;
    }
  html()?.classList.toggle(name, on);
}
export function pageFlag(name: string, e: Element, on: boolean): void {
  let holders = pageFlags.get(name);
  if (!holders) pageFlags.set(name, (holders = new Set()));
  if (on) holders.add(e);
  else holders.delete(e);
  settleFlag(name, holders);
}

/** A screen was covered or is in front again: the page's flags and what else reads the page say only what the screens in sight ask. */
export function coveredChanged(): void {
  rootChanged();
  for (const [name, holders] of pageFlags) settleFlag(name, holders);
  for (const listener of coverListeners) listener();
}

function flush(): void {
  queued = false;
  for (const e of stacks) settle(e);
  stacks.clear();
  for (const [e, waited] of climbers) {
    if (climb(e)) climbers.delete(e);
    else if (waited >= PATIENCE) climbers.delete(e);
    else climbers.set(e, waited + 1);
  }
  if (rootDirty) {
    rootDirty = false;
    settleRoot();
  }
  // An element built before it is put in the page (a dialog's content) is marked in the frame it is shown, before it is drawn.
  if (climbers.size > 0 && !framed && typeof requestAnimationFrame === 'function') {
    framed = true;
    requestAnimationFrame(() => {
      framed = false;
      schedule();
    });
  }
}
