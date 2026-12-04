// A screen owns the scroller; the header is its sibling, so its material can sample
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
    const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
    chrome.parentElement?.style.setProperty(`--bl-reading-${side}`, `${height}px`);
  });
  observer.observe(chrome, { box: 'border-box' });
  onCleanup(() => observer.disconnect());
}

export function Header(title?: Child): BloomElement {
  const header: BloomElement = el('header', 'bl-page-header');
  measureReadingEdge(header, 'top');
  const row = el('div', 'bl-header-row');
  const leading = el('div', 'bl-header-leading');
  const trailing = el('div', 'bl-header-trailing');
  const heading = el('div', 'bl-header-title');
  heading.setAttribute('role', 'heading');
  heading.setAttribute('aria-level', '1');
  insert(heading, title);
  row.append(leading, heading, trailing);
  header.appendChild(row);

  let back: BloomElement | undefined;
  let backLabel = 'Back';
  header.$own = {
    title: (value: Child) => {
      heading.replaceChildren();
      insert(heading, value);
    },
    titleDisplay: (v: Value<string>) =>
      bind(v, (value) => {
        header.dataset.titleDisplay = value;
      }),
    // Web headers already live in their page.
    inPage: () => {},
    presentation: (v: Value<string>) =>
      bind(v, (value) => {
        header.dataset.presentation = value;
      }),
    scrollEdge: (v: Value<string>) =>
      bind(v, (value) => {
        header.dataset.scrollEdge = value;
      }),
    safeArea: (v: Value<boolean> = true) =>
      bind(v, (value) => header.toggleAttribute('data-safe-area', value)),
    titleAlign: (v: Value<string>) =>
      bind(v, (value) => {
        heading.style.textAlign = value;
      }),
    headingLevel: (v: Value<number>) =>
      bind(v, (value) => heading.setAttribute('aria-level', String(value))),
    search: (value: Child) => {
      const slot = el('div', 'bl-header-search');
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
      back.classList.add('bl-header-back');
      back.setAttribute('aria-label', backLabel);
      back.onclick = action;
      leading.prepend(back);
    },
  };
  return header;
}

/** The panel is still useful for a conditional header; turning it off returns the space immediately. */
export function attachHeader(node: Node, value: Child | true): BloomElement {
  const host = el('div', 'bl-header-screen');
  const viewport = el('div', 'bl-header-viewport');
  insert(viewport, node);
  if (node instanceof HTMLElement && node.dataset.headerPlacement) {
    host.dataset.headerPlacement = node.dataset.headerPlacement;
  }
  host.appendChild(viewport);
  if (value === true || typeof value === 'string') {
    const header = Header();
    if (typeof value === 'string') ownCall(header, 'presentation', [value]);
    host.appendChild(header);
  } else {
    insert(host, value);
  }
  return host;
}
