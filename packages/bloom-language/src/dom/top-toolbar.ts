// A screen owns the scroller; the top toolbar is its sibling, so its material can sample
// content and its controls never inherit the scroll or the material's mask.
import { bind, el, insert, type Child, type Node } from './core';
import { ownCall } from './environment';
import { RiArrowLeftLine } from './glyphs.generated';
import { Button, Icon, type BloomElement } from './nodes';
import { isGetter, onCleanup, type Value } from './reactive';

// Chrome is outside the scroller. Publish its size only on layout changes; scrolling needs no JS.
export function measureReadingEdge(chrome: HTMLElement, side: 'top' | 'bottom') {
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const height =
      entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
    chrome.parentElement?.style.setProperty(`--bl-reading-${side}`, `${height}px`);
  });
  observer.observe(chrome, { box: 'border-box' });
  onCleanup(() => observer.disconnect());
}

export function TopToolbar(title?: Child): BloomElement {
  const topToolbar: BloomElement = el('header', 'bl-top-toolbar');
  measureReadingEdge(topToolbar, 'top');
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
  // A toolbar with nothing in it (no control, no title, no visual: a docked sidebar's screen has no menu button) draws no veil, blur or fade:
  // there is nothing to read under, so the content is whole to the window's edge.
  if (typeof MutationObserver !== 'undefined') {
    const sync = () => {
      const empty =
        !row.querySelector('button, a, input, [role="button"], .bl-top-toolbar-visual') &&
        !(name.textContent ?? '').trim();
      topToolbar.toggleAttribute('data-empty', empty);
    };
    const watch = new MutationObserver(sync);
    watch.observe(row, { childList: true, subtree: true, characterData: true });
    queueMicrotask(sync);
    onCleanup(() => watch.disconnect());
  }

  let back: BloomElement | undefined;
  let backLabel = 'Back';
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
    safeArea: (v: Value<boolean> = true) =>
      bind(v, (value) => topToolbar.toggleAttribute('data-safe-area', value)),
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
    toolbar: (...views: Child[]) => insert(trailing, views),
    backLabel: (v: Value<string | undefined>) =>
      bind(v, (value) => {
        backLabel = value ?? 'Back';
        back?.setAttribute('aria-label', backLabel);
      }),
    onBack: (action: (() => void) | undefined) => {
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
