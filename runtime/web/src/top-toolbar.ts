// A screen owns the scroller; the top toolbar is its sibling, so its material can sample
// content and its controls never inherit the scroll or the material's mask.
import { bind, el, insert, presence, type Child, type Node, type Presence } from './core';
import { $env, environmentValues, ownCall } from './environment';
import { RiArrowLeftLine, RiCloseLine } from './glyphs.generated';
import { Button, Icon, type BloomElement } from './nodes';
import { $v, context, isGetter, onCleanup, untrack, type Value, callback } from './reactive';

// Chrome is outside the scroller. Its size is published only where CSS cannot know it: a bottom toolbar (a composer grows with its text, a banner with its lines) and a
// toolbar that is the app's own view (`presentation(.content)`). A top toolbar's row is exactly one row (`nodes.css`: `--bl-reading-top` is the token), so nothing is measured.
export function measureReadingEdge(chrome: HTMLElement, side: 'top' | 'bottom'): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const height =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
    chrome.parentElement?.style.setProperty(`--bl-reading-${side}`, `${height}px`);
  });
  observer.observe(chrome, { box: 'border-box' });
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

export function TopToolbar(title?: Child): BloomElement {
  const topToolbar: BloomElement = el('header', 'bl-top-toolbar');
  const row = el('div', 'bl-top-toolbar-row');
  const leading = el('div', 'bl-top-toolbar-leading');
  const trailing = el('div', 'bl-top-toolbar-trailing');
  const heading = el('div', 'bl-top-toolbar-title');
  heading.setAttribute('role', 'heading');
  heading.setAttribute('aria-level', '1');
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
  // The items an `if` brings and takes appear and leave (`itemPresence`), in the row and in a button group of it.
  presence(leading, itemPresence);
  presence(trailing, itemPresence);
  // A toolbar with nothing in it (no control, no title, no visual: a docked sidebar's screen has no menu button) draws no veil, blur or fade:
  // there is nothing to read under, so the content is whole to the window's edge.
  if (typeof MutationObserver !== 'undefined') {
    const sync = () => {
      for (const group of row.querySelectorAll(
        ':is(.bl-top-toolbar-leading, .bl-top-toolbar-trailing) > .bl-button-group',
      ))
        presence(group, itemPresence);
      const empty =
        !row.querySelector('button, a, input, [role="button"], .bl-top-toolbar-visual') &&
        !(name.textContent ?? '').trim();
      topToolbar.toggleAttribute('data-empty', empty);
      // A text title: a floating one is a capsule as tall as a control, so the bar is the control-high row (`nodes.css`).
      topToolbar.toggleAttribute('data-titled', (name.textContent ?? '').trim() !== '');
      // What the screen's toolbar has to draw: nothing, only Back (the one the navigator gives a pushed screen) or something of its own. A view that
      // wraps another screen's view does not stack its toolbar on it: one of the two is the screen (`nodes.css`, one screen, one chrome).
      const own =
        (name.textContent ?? '').trim() !== '' ||
        row.querySelector(
          'button:not(.bl-top-toolbar-back, .bl-top-toolbar-close), a, input, [role="button"], .bl-top-toolbar-visual',
        ) !== null;
      // Written only when it changes: a launcher that changes its phrase rewrites the row, and the screens read this attribute.
      const has = empty ? 'none' : own ? 'content' : 'back';
      const screen = topToolbar.parentElement;
      if (screen && screen.getAttribute('data-toolbar') !== has)
        screen.setAttribute('data-toolbar', has);
    };
    const watch = new MutationObserver(sync);
    watch.observe(row, { childList: true, subtree: true, characterData: true });
    queueMicrotask(sync);
    onCleanup(() => watch.disconnect());
  }

  let back: BloomElement | undefined;
  let backLabel = 'Back';
  // The close of the sheet the toolbar is drawn in (the sheet gives it, `sheetDismiss`): the last control of the row, after the screen's own actions.
  let close: BloomElement | undefined;
  let stopMeasuring: (() => void) | undefined;
  topToolbar.$own = {
    title: (value: Child) => {
      name.replaceChildren();
      insert(name, value);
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
      }),
    // The title's own parts (`.titleVisual { … }` over or beside its text, `.titleLayout`, `.titleAppearance`): data the rules of
    // `nodes.css` draw (a capsule is the title and its visual on one pill).
    titleReveal: (v: Value<string>) => bind(v, (value) => (topToolbar.dataset.titleReveal = value)),
    titleLayout: (v: Value<string>) => bind(v, (value) => (topToolbar.dataset.titleLayout = value)),
    titleAppearance: (v: Value<string>) =>
      bind(v, (value) => (topToolbar.dataset.titleAppearance = value)),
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
      if (!on) {
        heading.removeAttribute('role');
        heading.removeAttribute('tabindex');
        heading.removeAttribute('aria-label');
        heading.onclick = null;
        heading.onkeydown = null;
        return;
      }
      heading.setAttribute('role', 'button');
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
        // The app's own view is as tall as it is: only that one is measured.
        stopMeasuring?.();
        stopMeasuring = value === 'content' ? measureReadingEdge(topToolbar, 'top') : undefined;
        // `content`: the bar is the app's own view (a drawer's header), not a heading: no title role, and CSS draws it across the row.
        if (value === 'content') {
          heading.removeAttribute('role');
          heading.removeAttribute('aria-level');
        } else {
          heading.setAttribute('role', 'heading');
          heading.setAttribute('aria-level', '1');
        }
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
    headingLevel: (v: Value<number>) =>
      bind(v, (value) => heading.setAttribute('aria-level', String(value))),
    search: (value: Child) => {
      const slot = el('div', 'bl-top-toolbar-search');
      insert(slot, value);
      row.appendChild(slot);
    },
    toolbarLeading: (...views: Child[]) => insert(leading, views),
    toolbar: (...views: Child[]) => {
      insert(trailing, views);
      if (close) trailing.appendChild(close);
    },
    backLabel: (v: Value<string | undefined>) =>
      bind(v, (value) => {
        backLabel = value ?? 'Back';
        back?.setAttribute('aria-label', backLabel);
      }),
    onBack: (given: (() => void) | undefined) => {
      const action = callback(given);
      back?.remove();
      back = undefined;
      if (!action) return;
      back = Button(Icon(RiArrowLeftLine));
      ownCall(back, 'style', ['glass']);
      ownCall(back, 'shape', ['circle']);
      back.classList.add('bl-top-toolbar-back');
      back.setAttribute('aria-label', backLabel);
      back.onclick = action;
      leading.prepend(back);
    },
  };
  // A toolbar drawn in a screen pushed over another has its Back (the navigator gives it, `navigationBack`): a later `.onBack` replaces or removes it.
  const pushedBack = untrack($env(environmentValues.navigationBack));
  if (pushedBack) (topToolbar.$own.onBack as (action: () => void) => void)(pushedBack);
  // A toolbar drawn in a Deck's panel carries the panel's own controls (its grip, its menu): the Deck gives a builder, `deckPanelActions`, and each toolbar of the
  // panel (the screen's, a pushed screen's) builds its own set at the end of its actions, so the controls are in the header as the panel's screens draw it.
  const panelActions = context()?.env?.get('deckPanelActions');
  if (panelActions !== undefined) {
    const build = $v(panelActions) as (() => Child) | undefined;
    if (typeof build === 'function') insert(trailing, untrack(build));
  }
  // A toolbar drawn in a sheet is the sheet's chrome: the sheet gives what closes it (`sheetDismiss`, `sheet.ts`) and the toolbar ends with its close, as a
  // pushed screen's toolbar starts with its Back. The screen declares its title and actions the same way in every host; the host adds its own control.
  const sheetClose = untrack($env(environmentValues.sheetDismiss));
  if (sheetClose) {
    close = Button(Icon(RiCloseLine));
    ownCall(close, 'style', ['glass']);
    ownCall(close, 'shape', ['circle']);
    close.classList.add('bl-top-toolbar-close');
    close.setAttribute('aria-label', 'Close');
    close.onclick = () => sheetClose();
    trailing.appendChild(close);
  }
  return topToolbar;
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
    const placement =
      node.dataset.topToolbarPlacement ?? (content as HTMLElement).dataset.topToolbarPlacement;
    if (placement) host.dataset.topToolbarPlacement = placement;
  }
  host.appendChild(viewport);
  if (value === true || typeof value === 'string') {
    const topToolbar = TopToolbar();
    if (typeof value === 'string') ownCall(topToolbar, 'presentation', [value]);
    host.appendChild(topToolbar);
  } else {
    insert(host, value);
  }
  return host;
}
