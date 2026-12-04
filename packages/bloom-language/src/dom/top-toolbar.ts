// A screen owns the scroller; the top toolbar is its sibling, so its material can sample
// content and its controls never inherit the scroll or the material's mask.
import { bind, el, insert, type Child, type Node } from './core';
import { ownCall } from './environment';
import { RiArrowLeftLine } from './glyphs.generated';
import { Button, Icon, type BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';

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
  insert(heading, title);
  row.append(leading, heading, trailing);
  topToolbar.appendChild(row);

  let back: BloomElement | undefined;
  let backLabel = 'Back';
  topToolbar.$own = {
    title: (value: Child) => {
      heading.replaceChildren();
      insert(heading, value);
    },
    titleDisplay: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.titleDisplay = value;
      }),
    // Web top toolbars already live in their page.
    inPage: () => {},
    presentation: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.presentation = value;
      }),
    scrollEdge: (v: Value<string>) =>
      bind(v, (value) => {
        topToolbar.dataset.scrollEdge = value;
      }),
    safeArea: (v: Value<boolean> = true) =>
      bind(v, (value) => topToolbar.toggleAttribute('data-safe-area', value)),
    titleAlign: (v: Value<string>) =>
      bind(v, (value) => {
        heading.style.textAlign = value;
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
  if (node instanceof HTMLElement && node.dataset.topToolbarPlacement) {
    host.dataset.topToolbarPlacement = node.dataset.topToolbarPlacement;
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
