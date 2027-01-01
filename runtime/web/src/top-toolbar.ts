// A screen owns the scroller; the top toolbar is its sibling, so its material can sample
// content and its controls never inherit the scroll or the material's mask.
import { bind, el, insert, presence, type Child, type Node, type Presence } from './core';
import { watchBrowserChrome } from './browser-chrome';
import { EDGE_SCROLL_LINKED, toolbarEdgeCoverage } from './chrome-stack-model';
import { scrollerOf } from './tab-transition';
import { declareToolbarSource, fullScreenPresented } from './bottom-toolbar-mode';
import {
  $env,
  $provide,
  applyAdaptiveControls,
  environmentValues,
  ownCall,
  stopInherited,
} from './environment';
import { glass } from './glass';
import { GlyphMetaChevronrightpano, GlyphMetaFbArrowleft, GlyphMetaFbCross } from './glyphs';
import { Button, Icon, type BloomElement } from './nodes';
import { nameWithWord } from './bloom-words';
import {
  $v,
  context,
  effect,
  isGetter,
  onCleanup,
  untrack,
  type Value,
  callback,
} from './reactive';
import * as tokens from './tokens.generated';

// Chrome is outside the scroller. Its size is published only where CSS cannot know it: a bottom toolbar (a composer grows with its text, a banner with its lines), a
// toolbar that is the app's own view (`presentation(.content)`) and one whose title is stacked (a portrait over the name, as tall as the app's portrait). Any other top
// toolbar's row is exactly one row (`nodes.css`: `--bl-reading-top` is the token), so nothing is measured.
export function measureReadingEdge(chrome: HTMLElement, side: 'top' | 'bottom'): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const height =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
    chrome.parentElement?.style.setProperty(`--bl-reading-${side}`, `${height}px`);
  });
  const watch = () => observer.observe(chrome, { box: 'border-box' });
  const adaptive =
    side === 'bottom'
      ? (context()?.env?.get('adaptiveControls') as Value<boolean> | undefined)
      : undefined;
  if (adaptive) {
    // An opaque cover temporarily hides the bar. Keep the last reading
    // inset so the page underneath cannot clamp its scroll position or
    // move the source of a returning photo. Resume with a fresh measurement
    // even when the underlying route changed while the cover was shown.
    effect(() => {
      if ($v(adaptive) && fullScreenPresented()) observer.disconnect();
      else watch();
    });
  } else watch();
  const stop = () => {
    observer.disconnect();
    chrome.parentElement?.style.removeProperty(`--bl-reading-${side}`);
  };
  onCleanup(stop);
  return stop;
}

/**
 * A toolbar item that appears or leaves with its context (an `if` in `.toolbar { … }`) grows in from 0.7 and fades in, or shrinks to 0.7 and fades
 * out, over 300 ms on `withTiming`'s curve: the old kit's ScaleAndFadeIn and ScaleAndFadeOut, as Kotlin's `ToolbarItemPresence` plays them. The
 * row keeps its layout for the items that are left; a leaving item is out of reach while it goes. Under reduced motion it is at once.
 */
const ITEM_MOTION = { duration: 300, easing: 'cubic-bezier(0.455, 0.03, 0.515, 0.955)' } as const;
const still = (node: Element) =>
  !node.animate ||
  !!node.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const itemPresence: Presence = {
  enter(node) {
    if (still(node)) return;
    node.animate(
      [
        { opacity: 0, scale: '0.7' },
        { opacity: 1, scale: '1' },
      ],
      ITEM_MOTION,
    );
  },
  leave(node, done) {
    (node as HTMLElement).inert = true;
    if (still(node)) return done();
    node
      .animate(
        [
          { opacity: 1, scale: '1' },
          { opacity: 0, scale: '0.7' },
        ],
        { ...ITEM_MOTION, fill: 'forwards' },
      )
      .finished.then(done, done);
  },
};

/**
 * Whether a video of the toolbar's screen is under the toolbar's row (`.tone(.onImage)`): `data-over-media` on the toolbar while one covers the line of its foot. The
 * browser says so (an IntersectionObserver whose root is that line: the viewport less what is above the foot and below it), so nothing runs as the page scrolls; the
 * look it switches is opacity and colour (`design-tokens/toolbar-media.ts`). The videos are the screen's own (`<video>`, whatever drew them: a player, a reel's
 * pages), found again as the screen's content changes; a picture that is not a video (a thumbnail) is not one. Kotlin's `TopToolbar` reads the same line from the
 * videos of its screen (`ScreenScroll.media`).
 */
export function watchMedia(toolbar: HTMLElement): () => void {
  const win = toolbar.ownerDocument.defaultView;
  if (!win || typeof win.IntersectionObserver === 'undefined') return () => {};
  const covering = new Set<Element>();
  const watched = new Set<Element>();
  let io: IntersectionObserver | undefined;
  let mutations: MutationObserver | undefined;
  let sizes: ResizeObserver | undefined;
  let frame = 0;
  let stopped = false;
  const show = () => toolbar.toggleAttribute('data-over-media', covering.size > 0);
  const viewport = () =>
    toolbar.parentElement?.querySelector(':scope > .bl-top-toolbar-viewport') ?? null;
  const scan = () => {
    frame = 0;
    const content = viewport();
    if (!io || !content) return;
    for (const media of [...watched]) {
      if (media.isConnected && content.contains(media)) continue;
      io.unobserve(media);
      watched.delete(media);
      covering.delete(media);
    }
    for (const media of content.querySelectorAll('video')) {
      if (watched.has(media)) continue;
      watched.add(media);
      io.observe(media);
    }
    show();
  };
  const later = () => {
    if (!frame && !stopped) frame = win.requestAnimationFrame(scan);
  };
  // The root is the line of the toolbar's foot, in the window's coordinates (a panel's toolbar too: the observer clips by every scroller the video is in).
  const observe = () => {
    io?.disconnect();
    watched.clear();
    covering.clear();
    const foot = Math.round(toolbar.getBoundingClientRect().bottom);
    const below = Math.max(0, win.innerHeight - foot);
    io = new win.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) covering.add(entry.target);
          else covering.delete(entry.target);
        }
        show();
      },
      { rootMargin: `${-Math.max(0, foot - 1)}px 0px ${-below}px 0px` },
    );
    scan();
  };
  // The toolbar is built before it is placed in its screen: start once it is.
  const start = () => {
    if (stopped) return;
    if (!toolbar.isConnected || !viewport()) {
      frame = win.requestAnimationFrame(start);
      return;
    }
    frame = 0;
    observe();
    const content = viewport();
    if (content && typeof MutationObserver !== 'undefined') {
      mutations = new MutationObserver(later);
      mutations.observe(content, { childList: true, subtree: true });
    }
    if (typeof ResizeObserver !== 'undefined') {
      sizes = new ResizeObserver(observe);
      sizes.observe(toolbar);
    }
    win.addEventListener('resize', observe, { passive: true });
  };
  start();
  return () => {
    stopped = true;
    if (frame) win.cancelAnimationFrame(frame);
    io?.disconnect();
    mutations?.disconnect();
    sizes?.disconnect();
    win.removeEventListener('resize', observe);
    toolbar.removeAttribute('data-over-media');
  };
}

/**
 * What the large title's fade needs from the browser (`nodes.css`, `.bl-top-toolbar-large-title`): view timelines, their scope, their inset and a range
 * offset in a calc. The same condition as the stylesheet's `@supports`, kept equal by a test.
 */
export const LARGE_TITLE_LINKED =
  '(animation-timeline: view()) and (timeline-scope: --bl-large-title) and (view-timeline-inset: 0px) and (animation-range: exit calc(35% - 20px))';
const largeTitleLinked = (): boolean =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports(LARGE_TITLE_LINKED);

export function TopToolbar(title?: Child): BloomElement {
  const topToolbar: BloomElement = el('header', 'bl-top-toolbar');
  applyAdaptiveControls(topToolbar);
  const row = el('div', 'bl-top-toolbar-row');
  const leading = el('div', 'bl-top-toolbar-leading');
  const trailing = el('div', 'bl-top-toolbar-trailing');
  const heading = el('div', 'bl-top-toolbar-title');
  // The title's text is its own element: a capsule is drawn round the text, and a visual (an avatar) sits over or beside it.
  // Inside it the name, and under the name the second line (`.subtitle`): a status that changes ("Typing…") or a handle, which opens and closes
  // in height and is a polite live region. A change of it touches that line's text and nothing else of the bar.
  const text = el('span', 'bl-top-toolbar-title-text');
  const name = el('span', 'bl-top-toolbar-title-name');
  const subtitle = el('span', 'bl-top-toolbar-title-subtitle');
  const subtitleLine = el('span', 'bl-top-toolbar-title-subtitle-line');
  subtitle.setAttribute('aria-live', 'polite');
  subtitle.setAttribute('aria-hidden', 'true');
  subtitle.appendChild(subtitleLine);
  text.append(name, subtitle);
  heading.appendChild(text);
  insert(name, title);
  row.append(leading, heading, trailing);
  topToolbar.appendChild(row);
  // `.titleDisplay(.large)`: the large title (the old kit's `DialogLargeTitle`, iOS's): the title, and the second line under it, are the screen's first
  // row (`attachTopToolbar` puts it under the toolbar, in the flow of what scrolls the screen), and the bar's title fades in as the large one passes under the
  // bar: from 35 % of the large title's height scrolled, over the next 55 %. The large title is the screen's heading; the bar's is the second. The fade is
  // `nodes.css`'s, a scroll-driven animation on the large title's view timeline: nothing here runs as the page scrolls. Only a browser without view timelines
  // (`LARGE_TITLE_LINKED`: Firefox, still) keeps `revealTitle`, a scroll listener that measures both boxes.
  const large = el('div', 'bl-top-toolbar-large');
  const largeTitle = el('div', 'bl-top-toolbar-large-title');
  largeTitle.setAttribute('role', 'heading');
  largeTitle.setAttribute('aria-level', '1');
  const largeSubtitle = el('div', 'bl-top-toolbar-large-subtitle');
  large.append(largeTitle, largeSubtitle);
  large.hidden = true;
  (topToolbar as BloomElement & { $large?: HTMLElement }).$large = large;
  let largeOn = false;
  let headingLevel: number | undefined;
  // A later presentation, heading level or large-title change must not turn
  // a focusable chat action back into a heading. A removed action restores it.
  function syncTitleRole() {
    const mode = topToolbar.dataset.presentation;
    if (heading.classList.contains('bl-top-toolbar-title-action')) {
      heading.setAttribute('role', 'button');
      heading.removeAttribute('aria-level');
    } else if (mode === 'content' || mode === 'media') {
      heading.removeAttribute('role');
      heading.removeAttribute('aria-level');
    } else {
      heading.setAttribute('role', 'heading');
      heading.setAttribute(
        'aria-level',
        String(headingLevel ?? (largeOn || mode === 'section' ? 2 : 1)),
      );
    }
  }
  syncTitleRole();
  // A toolbar with no title draws no large one: the content starts under the bar.
  const mirrorLarge = () => {
    if (!largeOn) return;
    const text = (name.textContent ?? '').trim();
    largeTitle.textContent = text;
    const line = subtitle.hasAttribute('data-open') ? (subtitleLine.textContent ?? '') : '';
    largeSubtitle.textContent = line;
    largeSubtitle.hidden = line === '';
    large.hidden = text === '';
  };
  const revealTitle = () => {
    if (large.hidden || !topToolbar.isConnected) return;
    const h = largeTitle.offsetHeight || 44;
    const passed = topToolbar.getBoundingClientRect().bottom - large.getBoundingClientRect().top;
    heading.style.opacity = String(Math.min(1, Math.max(0, (passed - h * 0.35) / (h * 0.55))));
  };
  // One fallback for both timelines. A CSS-capable browser needs no listener.
  const needsEdge =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    !CSS.supports(EDGE_SCROLL_LINKED);
  const titleLinked = largeTitleLinked();
  let stopScroll: (() => void) | undefined;
  const syncScroll = () => {
    const needsTitle = largeOn && !titleLinked;
    if (!needsEdge && !needsTitle) {
      stopScroll?.();
      stopScroll = undefined;
      return;
    }
    if (stopScroll) return;
    const doc = topToolbar.ownerDocument;
    let port: HTMLElement | undefined;
    let stopped = false;
    const update = (event?: Event) => {
      if (stopped || !topToolbar.isConnected) return;
      if (
        event?.type === 'scroll' &&
        event.target instanceof Element &&
        !event.target.contains(topToolbar)
      )
        return;
      if (largeOn && !titleLinked) revealTitle();
      if (!needsEdge) return;
      // Re-resolve on a change of scroll owner, e.g. a pane becoming a page.
      const target = event?.target === doc ? doc.scrollingElement : event?.target;
      if (!port || port !== target) port = scrollerOf(topToolbar);
      const next = String(toolbarEdgeCoverage(port.scrollTop));
      if (topToolbar.style.getPropertyValue('--bl-edge-progress') !== next)
        topToolbar.style.setProperty('--bl-edge-progress', next);
    };
    queueMicrotask(update);
    doc.addEventListener('scroll', update, { capture: true, passive: true });
    stopScroll = () => {
      stopped = true;
      doc.removeEventListener('scroll', update, true);
    };
  };
  syncScroll();
  onCleanup(() => stopScroll?.());
  let stopMedia: (() => void) | undefined;
  onCleanup(() => stopMedia?.());
  // The items an `if` brings and takes appear and leave (`itemPresence`), in the row and in a button group of it. A media's items follow the
  // media under them (a story's sound for the item that has one) and change with it, at once.
  const items: Presence = {
    enter(node) {
      if (topToolbar.dataset.presentation !== 'media') itemPresence.enter(node);
    },
    leave(node, done) {
      if (topToolbar.dataset.presentation === 'media') done();
      else itemPresence.leave(node, done);
    },
  };
  presence(leading, items);
  presence(trailing, items);
  // The row owns its controls through stacks, dynamic branches and menu
  // triggers. Joined controls share their group's material. Commands moved
  // out of the row recover their normal appearance without being recreated.
  const controls = new Set<BloomElement>();
  const islands = () => {
    const mode = topToolbar.dataset.presentation;
    const floating = !mode || mode === 'floating';
    for (const button of controls) {
      if (
        floating &&
        (leading.contains(button) || trailing.contains(button)) &&
        !button.closest('.bl-button-group, .bl-toolbar-group')
      )
        continue;
      controls.delete(button);
      ownCall(button, 'toolbarControl', [false]);
    }
    if (!floating) return;
    for (const slot of [leading, trailing]) {
      for (const button of slot.querySelectorAll<BloomElement>('.bl-button')) {
        if (controls.has(button) || button.closest('.bl-button-group, .bl-toolbar-group')) continue;
        if (ownCall(button, 'toolbarControl', [true])) controls.add(button);
      }
    }
  };
  // A toolbar with nothing in it (no control, no title, no visual: a docked sidebar's screen has no menu button) draws no veil, blur or fade:
  // there is nothing to read under, so the content is whole to the window's edge.
  // What the toolbar has, told again (below): its row's changes, and its accessory's.
  let resync: (() => void) | undefined;
  if (typeof MutationObserver !== 'undefined') {
    const sync = () => {
      islands();
      for (const group of row.querySelectorAll(
        ':is(.bl-top-toolbar-leading, .bl-top-toolbar-trailing) > .bl-button-group',
      ))
        presence(group, items);
      // A row under the bar (`.accessory { … }`: a page's tabs) is something of the toolbar's own, whatever its row holds, while it draws something
      // (`data-accessory`, which `nodes.css` draws it and its insets by).
      const slot = topToolbar.querySelector(':scope > .bl-top-toolbar-accessory');
      const accessory =
        slot !== null &&
        [...slot.childNodes].some((n) => n.nodeType === 1 || (n.textContent ?? '') !== '');
      topToolbar.toggleAttribute('data-accessory', accessory);
      const empty =
        !accessory &&
        !row.querySelector('button, a, input, [role="button"], .bl-top-toolbar-visual') &&
        !(name.textContent ?? '').trim();
      topToolbar.toggleAttribute('data-empty', empty);
      // A text title: a floating one is a capsule as tall as a control, so the bar is the control-high row (`nodes.css`).
      topToolbar.toggleAttribute('data-titled', (name.textContent ?? '').trim() !== '');
      // What the screen's toolbar has to draw: nothing, only Back (the one the navigator gives a pushed screen) or something of its own. A view that
      // wraps another screen's view does not stack its toolbar on it: one of the two is the screen (`nodes.css`, one screen, one chrome).
      // The shell's controls at a screen's start and end (`rootToolbarLeading`, `rootToolbarTrailing`) are the host's, as Back and the close are: not
      // something of the screen's own.
      const own =
        accessory ||
        (name.textContent ?? '').trim() !== '' ||
        [
          ...row.querySelectorAll(
            'button:not(.bl-top-toolbar-back, .bl-top-toolbar-close), a, input, [role="button"], .bl-top-toolbar-visual',
          ),
        ].some(
          (node) => !node.closest('.bl-top-toolbar-root-leading, .bl-top-toolbar-root-trailing'),
        );
      // Written only when it changes: a launcher that changes its phrase rewrites the row, and the screens read this attribute.
      const has = empty ? 'none' : own ? 'content' : 'back';
      mirrorLarge();
      // A section's toolbar speaks for its section, and a media's for its media, not for the screen they are drawn in.
      if (
        topToolbar.dataset.presentation === 'section' ||
        topToolbar.dataset.presentation === 'media'
      )
        return;
      const screen = topToolbar.parentElement;
      if (screen && screen.getAttribute('data-toolbar') !== has)
        screen.setAttribute('data-toolbar', has);
    };
    resync = sync;
    const watch = new MutationObserver(sync);
    watch.observe(row, { childList: true, subtree: true, characterData: true });
    queueMicrotask(sync);
    onCleanup(() => watch.disconnect());
  }

  let back: BloomElement | undefined;
  /** What leads a root screen's toolbar, from the shell around it (`rootToolbarLeading`: its menu button): in Back's place, there while no Back shows. */
  let rootLeading: HTMLElement | undefined;
  /** A sheet's or a dialog's toolbar leads with no shell's control, for good: the slot is not drawn again when its value changes. */
  let rootDropped = false;
  /** What ends a screen's toolbar, from the shell around it (`rootToolbarTrailing`: its notification bell): after the screen's own actions. */
  let rootTrailing: HTMLElement | undefined;
  const dropRootLeading = () => {
    rootDropped = true;
    rootLeading?.remove();
    rootLeading = undefined;
    rootTrailing?.remove();
    rootTrailing = undefined;
  };
  let backLabel = 'Back';
  // The close of the sheet the toolbar is drawn in (the sheet gives it, `sheetDismiss`): the last control of the row, after the screen's own actions.
  let close: BloomElement | undefined;
  /** What the close does: kept, so a toolbar that becomes a media's draws its close again as a media's (`closeButton`). */
  let closeAction: (() => unknown) | undefined;
  let stopMeasuring: (() => void) | undefined;
  let stopStacked: (() => void) | undefined;
  let stopAccessory: (() => void) | undefined;
  // The controls its place gives a screen's toolbar (a Deck panel's grip and menu), taken away again when it is a section's.
  let panelControls: ChildNode[] = [];
  topToolbar.$own = {
    title: (value: Child) => {
      name.replaceChildren();
      insert(name, value);
      mirrorLarge();
    },
    // `.subtitle(text)`: the line under the name, in the capsule. A string (or a getter of one) opens it and sets its text; none closes it, the
    // last text staying until it has left. A view is drawn there as it is.
    subtitle: (v: Value<Child | undefined>) =>
      bind(v, (value) => {
        if (value === undefined || value === null || value === '') {
          subtitle.removeAttribute('data-open');
          subtitle.setAttribute('aria-hidden', 'true');
          return;
        }
        if (typeof value === 'string') subtitleLine.textContent = value;
        else {
          subtitleLine.replaceChildren();
          insert(subtitleLine, value);
        }
        subtitle.setAttribute('data-open', '');
        subtitle.removeAttribute('aria-hidden');
        mirrorLarge();
      }),
    // `.frame(maxWidth: mainWidth)`: the bar is as wide as the column under it and sits in the middle of the scroller, so its title is centred on the
    // column (a screen whose scroller is the window's width has a centred column), not on the window. Content, toolbar and composer name the same width.
    frame: (v: Value<{ maxWidth?: string | number }>) =>
      bind(v, (f) => {
        const max = typeof f === 'object' && f !== null ? f.maxWidth : undefined;
        row.style.maxWidth =
          max === undefined ? '' : typeof max === 'number' ? `${max}px` : String(max);
        row.style.marginInline = max === undefined ? '' : 'auto';
        row.style.boxSizing = max === undefined ? '' : 'border-box';
      }),
    titleDisplay: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.titleDisplay = value;
        const on = value === 'large';
        largeOn = on;
        large.hidden = !on;
        syncTitleRole();
        syncScroll();
        if (!on) {
          heading.style.removeProperty('opacity');
          return;
        }
        mirrorLarge();
        if (titleLinked) return;
        heading.style.opacity = '0';
      }),
    // The title's own parts (`.titleVisual { … }` over or beside its text, `.titleLayout`, `.titleAppearance`): data the rules of
    // `nodes.css` draw (a capsule is the title and its visual on one pill).
    titleReveal: (v: Value<string>) => bind(v, (value) => (topToolbar.dataset.titleReveal = value)),
    // `.tone(.onImage)`: the toolbar floats over a picture (a video's page, a reel). While a video of its screen is under its row its edge is gone and its
    // controls keep their glass; once none is, the edge is back (`watchMedia`, `design-tokens/toolbar-media.ts`).
    tone: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.tone = value;
        stopMedia?.();
        stopMedia = value === 'onImage' ? watchMedia(topToolbar) : undefined;
        if (!stopMedia) topToolbar.removeAttribute('data-over-media');
        // Over a video, the browser's chrome is the video's black (`browser-chrome.ts` hears `data-over-media`).
        else watchBrowserChrome();
      }),
    titleLayout: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.titleLayout = value;
        // A stacked title is as tall as it is (the row holds it, `nodes.css`): its room is measured, as the app's own view's is.
        stopStacked?.();
        stopStacked = value === 'stacked' ? measureReadingEdge(topToolbar, 'top') : undefined;
      }),
    titleAppearance: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.titleAppearance = value;
        glass(text, value === 'capsule');
      }),
    titleVisual: (...views: Child[]) => {
      const visual = el('div', 'bl-top-toolbar-visual');
      insert(visual, views);
      heading.prepend(visual);
    },
    // `.titleAction(action)`: the whole title (the visual and the text, in the capsule or not) is one button: a role, a place in the tab order, Enter and Space
    // to press it, named by its label, or by its own text when the program gives none.
    titleAction: (
      labelOrAction: Value<string | undefined> | (() => void) | undefined,
      given?: () => void,
    ) => {
      // The label of a program that computes it is a getter (`$r(() => name)`), which is a function too: it names the button, it is not
      // what the button does (the trailing closure is).
      const named = typeof labelOrAction === 'string' || isGetter(labelOrAction as Value<string>);
      const action =
        typeof labelOrAction === 'function' && !named ? (labelOrAction as () => void) : given;
      const label = named ? (labelOrAction as Value<string | undefined>) : undefined;
      const on = action !== undefined;
      heading.classList.toggle('bl-top-toolbar-title-action', on);
      syncTitleRole();
      text.querySelector('.bl-title-disclosure')?.remove();
      if (on) {
        const chevron = Icon(GlyphMetaChevronrightpano);
        chevron.classList.add('bl-title-disclosure');
        chevron.setAttribute('aria-hidden', 'true');
        text.append(chevron);
      }
      if (!on) {
        heading.removeAttribute('tabindex');
        heading.removeAttribute('aria-label');
        heading.onclick = null;
        heading.onkeydown = null;
        return;
      }
      heading.setAttribute('tabindex', '0');
      if (label !== undefined)
        bind(label, (value) => {
          if (value) heading.setAttribute('aria-label', value);
          else heading.removeAttribute('aria-label');
        });
      heading.onclick = () => action();
      heading.onkeydown = (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          action();
        }
      };
    },
    // Web top toolbars already live in their page.
    inPage: () => {},
    presentation: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.presentation = value;
        syncTitleRole();
        islands();
        // `section`: the toolbar of a section of the content (a feed band's "Who to follow" and its "See more", a profile section's title and
        // its "Edit"), in the flow where it is written, as SwiftUI's section header with its trailing button. It speaks for no screen, sheet,
        // dialog or panel: it is not one of their toolbars (`bl-section-toolbar`, which none of them looks for), so it has no Back, no close,
        // no panel controls and no edge, and its title is a heading of the second level; its items are the Buttons as written, not islands.
        if (value === 'section') {
          topToolbar.classList.remove('bl-top-toolbar', 'bl-media-toolbar');
          topToolbar.classList.add('bl-section-toolbar');
          back?.remove();
          back = undefined;
          dropRootLeading();
          close?.remove();
          close = undefined;
          for (const node of panelControls) node.remove();
          panelControls = [];
          return;
        }
        // `media`: the toolbar of a piece of media, drawn over it where it is written (a story's head over its picture: its author, its
        // time, its sound and menu), in the flow as a section's is. It speaks for no screen (no Back, no panel controls, no edge, no grabber), and
        // its title is the app's view as it is, not a heading. It still ends with the close of the sheet or dialog the media is shown in, drawn
        // as the media's own controls are: the glyph alone, plain, white over the picture (`closeButton`).
        if (value === 'media') {
          topToolbar.classList.remove('bl-top-toolbar', 'bl-section-toolbar');
          topToolbar.classList.add('bl-media-toolbar');
          back?.remove();
          back = undefined;
          dropRootLeading();
          for (const node of panelControls) node.remove();
          panelControls = [];
          if (closeAction) giveClose(closeAction, true);
          return;
        }
        const wasMedia = topToolbar.classList.contains('bl-media-toolbar');
        topToolbar.classList.remove('bl-section-toolbar', 'bl-media-toolbar');
        topToolbar.classList.add('bl-top-toolbar');
        if (wasMedia && closeAction) giveClose(closeAction, true);
        // The app's own view is as tall as it is: only that one is measured.
        stopMeasuring?.();
        stopMeasuring = value === 'content' ? measureReadingEdge(topToolbar, 'top') : undefined;
      }),
    scrollEdge: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.scrollEdge = value;
      }),
    // `.safeArea(false)` pads by nothing, `.safeArea(true)` by the device's whole safe area; without it the toolbar pads by what its place owes (`--bl-top-inset`,
    // `design-tokens/top-edge-inset.ts`: the safe area at the window's top, nothing in a panel that is a gap from the edge). `nodes.css` reads the attribute.
    safeArea: (v: Value<boolean> = true) =>
      bind(v, (value) => {
        topToolbar.dataset.safeArea = value ? 'on' : 'off';
      }),
    titleAlign: (v: Value<string>) =>
      bind(v, (value) => {
        heading.style.textAlign = value === 'start' ? 'start' : value;
        topToolbar.dataset.titleAlign = value;
      }),
    // `.titleWeight(.bold)`: the bar's title in a weight of Text's `.weight` set, over its own (500, a capsule's 600). It is the name's own, so a
    // capsule round it keeps its look; the large title (`.titleDisplay(.large)`) keeps its bold.
    titleWeight: (v: Value<string>) =>
      bind(v, (value) => {
        name.style.fontWeight = String(tokens.weight[value] ?? value);
      }),
    headingLevel: (v: Value<number>) =>
      bind(v, (value) => {
        headingLevel = value;
        syncTitleRole();
      }),
    search: (value: Child) => {
      const slot = el('div', 'bl-top-toolbar-search');
      insert(slot, value);
      // Search occupies the principal slot between the two control groups. A
      // collapsible search remains an action until it replaces the row.
      row.insertBefore(slot, slot.querySelector('[data-search-collapsible]') ? null : trailing);
    },
    // `.accessory { … }` (the old kit's `accessory`): a row under the bar's row, across the bar, for a page's tabs or a toolbar of its own. It is in the
    // toolbar's box, after its row in the flow: the bar's edge, veil and border cover it, it stays with the bar as the screen scrolls, and the content
    // starts under it. The bar is then as tall as it is, so the room it reserves (`--bl-reading-top`, where a sticky row docks) is measured (`nodes.css`
    // draws its insets).
    accessory: (...views: Child[]) => {
      const slot = el('div', 'bl-top-toolbar-accessory');
      insert(slot, views);
      topToolbar.appendChild(slot);
      // An accessory the program shows only at times (`.accessory { if filters { … } }`): while it draws nothing the bar is as it is without one.
      if (typeof MutationObserver !== 'undefined') {
        const watch = new MutationObserver(() => resync?.());
        watch.observe(slot, { childList: true });
        onCleanup(() => watch.disconnect());
      }
      stopAccessory?.();
      stopAccessory = measureReadingEdge(topToolbar, 'top');
    },
    toolbarLeading: (...views: Child[]) => insert(leading, views),
    toolbar: (...views: Child[]) => {
      insert(trailing, views);
      // The shell's control comes after the screen's own actions, and a sheet's close after everything.
      if (rootTrailing) trailing.appendChild(rootTrailing);
      if (close) trailing.appendChild(close);
    },
    backLabel: (v: Value<string | undefined>) =>
      bind(v, (value) => {
        backLabel = value ?? 'Back';
        back?.setAttribute('aria-label', backLabel);
      }),
    // `.onBack(action)`: Back runs it; `none` draws none. An action the program computes (a getter: Back only while there is a way back) shows and
    // removes Back as it changes, not a Back that does nothing.
    onBack: (given: Value<(() => void) | null | undefined>) => {
      const place = (action: (() => void) | null | undefined) => {
        back?.remove();
        back = undefined;
        const own = topToolbar.dataset.presentation;
        if (!action || own === 'section' || own === 'media') return;
        back = Button(Icon(GlyphMetaFbArrowleft));
        ownCall(back, 'style', ['glass']);
        ownCall(back, 'shape', ['circle']);
        back.classList.add('bl-top-toolbar-back');
        back.setAttribute('aria-label', backLabel);
        back.onclick = () => action();
        leading.prepend(back);
      };
      if (given != null && isGetter(given))
        bind(given, (action) => place(action ? callback(given as never) : undefined));
      else place(given as (() => void) | undefined);
    },
  };
  // A toolbar drawn in a screen pushed over another has its Back (the navigator gives it, `navigationBack`): a later `.onBack` replaces or removes it.
  const pushedBack = untrack($env(environmentValues.navigationBack));
  if (pushedBack) (topToolbar.$own.onBack as (action: () => void) => void)(pushedBack);
  // A dialog mounts a prebuilt view. Remember the parent route's control
  // so only that inherited action is removed, never an explicit onBack.
  const inheritedBack = back;
  // A toolbar drawn in a Deck's panel carries the panel's own controls (its grip, its menu): the Deck gives a builder, `deckPanelActions`, and each toolbar of the
  // panel (the screen's, a pushed screen's) builds its own set at the end of its actions, so the controls are in the header as the panel's screens draw it.
  const panelActions = context()?.env?.get('deckPanelActions');
  if (panelActions !== undefined) {
    const build = $v(panelActions) as (() => Child) | undefined;
    if (typeof build === 'function') {
      const before = new Set(trailing.childNodes);
      insert(trailing, untrack(build));
      panelControls = [...trailing.childNodes].filter((node) => !before.has(node));
    }
  }
  // A toolbar drawn in a sheet is the sheet's chrome: the sheet gives what closes it (`sheetDismiss`, `sheet.ts`) and the toolbar ends with its close, as a
  // pushed screen's toolbar starts with its Back. The screen declares its title and actions the same way in every host; the host adds its own control.
  // A dialog's content is built before the dialog is (`Dialog(content)`), out of reach of what it provides: the dialog gives its close to the
  // toolbars of its screens when it opens and when a screen comes in (`hostClose`, `nodes.ts`), the same close a sheet's toolbar ends with.
  let handleDismisses = false;
  const giveClose = (dismiss: () => unknown, again = false) => {
    if ((close && !again) || topToolbar.dataset.presentation === 'section') return;
    // A sheet's or a dialog's toolbar ends with its close and leads with no shell's control: what is in it is not a root screen of the shell.
    dropRootLeading();
    if (inheritedBack && back === inheritedBack) {
      inheritedBack.remove();
      back = undefined;
    }
    closeAction = dismiss;
    if (handleDismisses) return;
    const next = closeButton(topToolbar.dataset.presentation === 'media');
    next.onclick = () => dismiss();
    if (close) close.replaceWith(next);
    else trailing.appendChild(next);
    close = next;
  };
  topToolbar.$own.hostClose = giveClose;
  // The grabber of the sheet the toolbar is drawn in (`sheet.ts`): the toolbar's top, above its row, so the sheet's handle and its title are one
  // header (the sheet's drag starts on it). The sheet gives it to the one toolbar that speaks for it (its screen's, or its own bare one) and takes it
  // back; `data-grabber` says the toolbar holds it, and the room the toolbar reserves grows by its strip (`dialog.css`).
  topToolbar.$own.hostGrabber = (grabber: HTMLElement | null) => {
    handleDismisses = grabber?.hasAttribute('data-dismiss') ?? false;
    if (handleDismisses && close) {
      close.remove();
      close = undefined;
    } else if (!handleDismisses && !close && closeAction) {
      giveClose(closeAction);
    }
    if (grabber) {
      topToolbar.prepend(grabber);
      topToolbar.setAttribute('data-grabber', '');
    } else {
      topToolbar.querySelector(':scope > .bl-top-toolbar-grabber')?.remove();
      topToolbar.removeAttribute('data-grabber');
    }
  };
  const sheetClose = untrack($env(environmentValues.sheetDismiss));
  if (sheetClose) giveClose(sheetClose);
  // A toolbar drawn inside a shell that gives its root screens a leading control (`.rootToolbarLeading { … }`: `AppShell(menuButton: true)`'s menu button) builds
  // its own, first in the row, where a pushed screen's Back is: the root screen's toolbar leads with it, as the pushed one leads with Back. A toolbar that shows
  // a Back draws it not (`nodes.css`: Back and the shell's control are never both drawn; `.navigationBarBackButtonHidden()` hides the Back and shows it), and
  // a sheet's or a dialog's has none. The view says itself where it shows (a `.when(.md)` variant: a media query), decided before the first frame.
  // The value is followed, not read once: a state of the screen's own takes the shell's place while it lasts and gives it back
  // (`.replacesRootToolbarLeading(active) { … }`), each change building the control again in the same slot, first in the row.
  const rootBuild = $env(environmentValues.rootToolbarLeading);
  const drawnAs = topToolbar.dataset.presentation;
  if (!sheetClose && drawnAs !== 'section' && drawnAs !== 'media') {
    const slot = el('div', 'bl-top-toolbar-root-leading');
    effect(() => {
      const build = rootBuild();
      slot.replaceChildren();
      // A sheet or a dialog that gave its close since takes the slot away for good (`dropRootLeading`).
      if (rootDropped) return;
      if (typeof build !== 'function') {
        slot.remove();
        rootLeading = undefined;
        return;
      }
      insert(slot, untrack(build as () => Child));
      if (slot.parentNode !== leading) leading.prepend(slot);
      rootLeading = slot;
    });
    // A shell that gives its screens a trailing control (`.rootToolbarTrailing { … }`: an app's notification bell) has every screen's toolbar inside end
    // with its own, root and pushed alike, after the screen's actions (`toolbar` moves it there as they come). A sheet's or a dialog's draws none: what is
    // in it ends with its close.
    const trailingBuild = $env(environmentValues.rootToolbarTrailing);
    const end = el('div', 'bl-top-toolbar-root-trailing');
    effect(() => {
      const build = trailingBuild();
      end.replaceChildren();
      if (rootDropped) return;
      if (typeof build !== 'function') {
        end.remove();
        rootTrailing = undefined;
        return;
      }
      insert(end, untrack(build as () => Child));
      if (end.parentNode !== trailing) trailing.appendChild(end);
      if (close) trailing.appendChild(close);
      rootTrailing = end;
    });
  }
  return topToolbar;
}

/** Standalone presentations share the toolbar's slots, material and metrics, without
 * projecting Back, the sheet's close or app-level actions from the screen behind. */
export function presentationToolbar(title?: Child): BloomElement {
  return $provide(
    [
      [environmentValues.sheetDismiss, undefined],
      [environmentValues.navigationBack, undefined],
      [environmentValues.rootToolbarLeading, undefined],
      [environmentValues.rootToolbarTrailing, undefined],
    ],
    () => TopToolbar(title),
  );
}

/**
 * The close a toolbar ends with in a sheet or a dialog: a glass island, as Back is; a media's (`.presentation(.media)`) is the media's own
 * control, the glyph alone, plain and white over the picture, as its items are drawn.
 */
function closeButton(media: boolean): BloomElement {
  const glyph = Icon(GlyphMetaFbCross);
  if (media) glyph.style.color = tokens.colors.white ?? '#ffffff';
  const button = Button(glyph);
  const look: [string, unknown[]][] = media
    ? [
        ['iconOnly', [true]],
        ['style', ['plain']],
        ['tint', ['neutral']],
      ]
    : [
        ['style', ['glass']],
        ['shape', ['circle']],
      ];
  for (const [name, args] of look) {
    // The media's controls name their look in their chains, which stops what the scope would hand them: so does its close.
    if (media) stopInherited(button, name);
    ownCall(button, name, args);
  }
  button.classList.add('bl-top-toolbar-close');
  nameWithWord(button, 'close');
  return button;
}

/** The scrolling view and its toolbar are siblings. An explicit opaque canvas
 * belongs to both. Read the inline CSSOM colour, never a sampled frame of artwork
 * or a nested card. Glass, clear and unresolved colours keep the panel surface. */
export function setToolbarCanvas(screen: HTMLElement, view: HTMLElement): void {
  const paint = view.style.backgroundColor;
  if (/^rgb\([^/]+\)$/.test(paint)) screen.style.setProperty('--bl-edge-canvas', paint);
  else screen.style.removeProperty('--bl-edge-canvas');
}

/** The panel is still useful for a conditional top toolbar; turning it off returns the space immediately. */
export function attachTopToolbar(node: Node, value: Child | true): BloomElement {
  const host = el('div', 'bl-top-toolbar-screen');
  const viewport = el('div', 'bl-top-toolbar-viewport');
  insert(viewport, node);
  // The placement is set on the content (`.topToolbarPlacement(.overlay)`), which a later modifier may have wrapped (`.underlay(…)` puts
  // the content in a box of its own): look through the wrapper, or the content would start under the toolbar's row instead of under it.
  if (node instanceof HTMLElement) {
    const content =
      (node as BloomElement).$control instanceof HTMLElement
        ? (node as BloomElement).$control!
        : node;
    for (const name of ['topToolbarPlacement', 'screenScroll'] as const) {
      const option = node.dataset[name] ?? (content as HTMLElement).dataset[name];
      if (option) host.dataset[name] = option;
    }
    setToolbarCanvas(host, node);
  }
  host.appendChild(viewport);
  declareToolbarSource(node instanceof HTMLElement ? node : host);
  if (value === true || typeof value === 'string') {
    const topToolbar = TopToolbar();
    if (typeof value === 'string') ownCall(topToolbar, 'presentation', [value]);
    host.appendChild(topToolbar);
  } else {
    insert(host, value);
    // A large title (`.titleDisplay(.large)`) is the screen's first row, under the toolbar.
    const large = (value as { $large?: HTMLElement } | null)?.$large;
    if (large) host.appendChild(large);
  }
  return host;
}
