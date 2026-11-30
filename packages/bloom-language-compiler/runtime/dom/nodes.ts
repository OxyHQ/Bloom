// BloomUI on the DOM (ADR 0004): each node is a function that builds its element once. An
// argument is a value, or a getter where the view's body reads state, bound with one
// computation. Layout and paint are classes from Bloom's tokens (`bloom.css`). A node's own
// modifiers (`.title`, `.size`, `.trailing`…) are its element's `$own` handlers, which the
// modifier functions (`modifiers.ts`) call; a universal one applies to any element.

import { bind, bindClass, type Child, doc, el, insert, type Node } from './core';
import { $v, type Value } from './reactive';

/** An element a node built, with its own modifiers. */
export interface BloomElement extends HTMLElement {
  $own?: Record<string, (...args: never[]) => void>;
  /** A paint (background, glass, border) is applied: a padding after it wraps the element. */
  $painted?: boolean;
}

function own(e: BloomElement, handlers: Record<string, (...args: never[]) => void>): BloomElement {
  e.$own = { ...e.$own, ...handlers };
  return e;
}

/** `Text` runs: strings, numbers, nested texts (spans), each a value or a getter. */
function runs(e: HTMLElement, parts: readonly Child[]): void {
  for (const part of parts) {
    if (typeof part === 'function') {
      const t = doc().createTextNode('');
      e.appendChild(t);
      bind(part as Value<unknown>, (v) => {
        t.data = v == null || v === false ? '' : String(v);
      });
    } else {
      insert(e, part);
    }
  }
}

function stack(axis: 'v' | 'h', children: readonly Child[]): BloomElement {
  const e: BloomElement = el('div', `bl-${axis}`);
  insert(e, children);
  return e;
}

/** Children top to bottom. */
export function VStack(...children: Child[]): BloomElement {
  return stack('v', children);
}

/** Children side by side, in reading order. */
export function HStack(...children: Child[]): BloomElement {
  return stack('h', children);
}

/** Children over one another, later ones on top. */
export function ZStack(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-z');
  insert(e, children);
  return e;
}

/** Takes the free space along its stack's axis. */
export function Spacer(): BloomElement {
  return el('div', 'bl-spacer');
}

/** A hairline between siblings. */
export function Divider(): BloomElement {
  const e: BloomElement = el('div', 'bl-divider');
  e.setAttribute('role', 'separator');
  return e;
}

/** Its children, in its parent's layout (`display: contents`). */
export function Group(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-group-contents');
  insert(e, children);
  return e;
}

/** Text: its runs joined in order; a nested `Text` is an inline span. */
export function Text(...parts: Child[]): BloomElement {
  const e: BloomElement = el('span', 'bl-text');
  runs(e, parts);
  return e;
}

/** React Native's own `Text`: no Bloom family or size, only what its chain names. */
export function RawText(...parts: Child[]): BloomElement {
  const e: BloomElement = el('span', 'bl-raw');
  runs(e, parts);
  return e;
}

/** The platform's spinner. */
export function Loading(): BloomElement {
  const e: BloomElement = el('div', 'bl-progress');
  e.setAttribute('role', 'progressbar');
  e.setAttribute('aria-busy', 'true');
  bindClass(e, 'bl-progress-', 'md');
  return own(e, {
    controlSize: (size: Value<string>) => {
      e.classList.remove('bl-progress-md');
      bindClass(e, 'bl-progress-', size);
    },
    size: (size: Value<string>) => {
      e.classList.remove('bl-progress-md');
      bindClass(e, 'bl-progress-', size);
    },
  });
}

/** A scrolling region; the page's own scroll restores where it was (`history`). */
export function ScrollView(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-scroll');
  insert(e, children);
  return e;
}

/** A button: its content (a text, an icon and a text), a press, a size, a style. */
export function Button(...content: Child[]): BloomElement {
  const e: BloomElement = el('button', 'bl-button');
  (e as HTMLButtonElement).type = 'button';
  insert(e, content);
  let size: string | null = null;
  let style: string | null = null;
  const setSize = (v: string) => {
    if (size) e.classList.remove(`bl-button-${size}`);
    size = v;
    e.classList.add(`bl-button-${v}`);
  };
  const setStyle = (v: string) => {
    if (style) e.classList.remove(`bl-button-${style}`);
    style = v;
    e.classList.add(`bl-button-${v}`);
  };
  setSize('md');
  setStyle('solid');
  return own(e, {
    size: (v: Value<string>) => bind(v, setSize),
    controlSize: (v: Value<string>) => bind(v, setSize),
    style: (v: Value<string>) => bind(v, setStyle),
    tint: (v: Value<string>) => bindClass(e, 'bl-tint-', v),
    shape: (v: Value<string>) => bindClass(e, 'bl-shape-', v),
    loading: (v: Value<boolean>) =>
      bind(v, (on) => {
        e.toggleAttribute('aria-busy', !!on);
        e.classList.toggle('bl-loading', !!on);
      }),
  });
}

/** A switch over a binding `[get, set]`: `get` is read where it is drawn. */
export function Toggle(binding: readonly [Value<boolean>, (on: boolean) => unknown]): BloomElement {
  const e: BloomElement = el('button', 'bl-switch');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('role', 'switch');
  e.appendChild(el('span', 'bl-switch-thumb'));
  let on = false;
  bind(binding[0], (v) => {
    on = !!v;
    e.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  e.addEventListener('click', () => {
    if (!(e as HTMLButtonElement).disabled) void binding[1](!on);
  });
  return e;
}

/** A titled group of rows. */
export function GroupedSection(...children: Child[]): BloomElement {
  const e: BloomElement = el('section', 'bl-section');
  const group = el('div', 'bl-grouped');
  insert(group, children);
  e.appendChild(group);
  return own(e, {
    title: (title: Value<string | null | undefined>) => {
      const h = el('h2', 'bl-section-title');
      bind(title, (t) => {
        h.textContent = t ?? '';
        h.hidden = t == null || t === '';
      });
      e.insertBefore(h, group);
    },
  });
}

/** A row of a grouped section: its title, what it does, and a control at its end. */
export function GroupedSectionItem(title: Value<string>): BloomElement {
  const e: BloomElement = el('div', 'bl-item');
  const text = el('div', 'bl-item-text');
  const t = el('div', 'bl-item-title');
  bind(title, (v) => {
    t.textContent = v ?? '';
  });
  text.appendChild(t);
  e.appendChild(text);
  let trailing: HTMLElement | null = null;
  return own(e, {
    description: (description: Value<string | null | undefined>) => {
      const d = el('div', 'bl-item-description');
      bind(description, (v) => {
        d.textContent = v ?? '';
        d.hidden = v == null || v === '';
      });
      text.appendChild(d);
    },
    trailing: (control: Node) => {
      trailing = el('div', 'bl-item-trailing');
      insert(trailing, control);
      e.appendChild(trailing);
    },
    // `.wrapControl()`: a press anywhere on the row presses its control.
    wrapControl: () => {
      e.classList.add('bl-item-wraps');
      e.addEventListener('click', (event) => {
        const control = trailing?.querySelector<HTMLElement>(
          'button, [role=switch], input, select',
        );
        if (control && !control.contains(event.target as globalThis.Node)) control.click();
      });
    },
  });
}

export { $v };
