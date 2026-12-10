// `Segmented($value, Option(a, "A"), Option(b, "B"))` on the DOM (ADR 0004): the kit's `SegmentedControl`
// (`src/segmented-control/SegmentedControl.tsx`). A full-pill track (`backgroundSecondary`, 4 of padding, 2 between the segments)
// with the chosen segment on a card-coloured thumb that slides under it over 200 ms; a chosen label is medium in the text's
// colour, the others regular in the secondary text. `.style(.plain)` draws neither track nor thumb. It is a radio group: the
// arrow keys move the choice, and only the chosen segment is in the tab order.
//
//              xs         sm       md       lg
//   segment h  16         24       28       36
//   padding-x  6          8        10       12
//   text       caption-1  body-2   body     body
//   control h  24         32       36       44

import { choice } from './choice';
import { bind, type Child, el, insert } from './core';
import { type BloomElement, own } from './nodes';
import { $v, isGetter, onCleanup, untrack, type Value } from './reactive';

export interface OptionBody {
  value: Value<unknown>;
  label: Value<string>;
  /** `.description(…)`: a line under the label (a radio option's; `forms.ts`). */
  description?: Value<string | null | undefined>;
  /** `.disabled()`: the option cannot be chosen (a radio's or a picker's row; `forms.ts`). */
  disabled?: Value<boolean>;
  /** `.tint(…)`: a swatch radio's colour (`forms.ts`). */
  tint?: Value<string | null | undefined>;
  /** `.leadingView(…)`: what the segment draws before its label (the kit's item takes any children: a glyph). */
  leading?: Child[];
  /** `.iconOnly()`: the segment draws its leading view alone, the label its name (an item with a glyph and an `accessibilityLabel`). */
  iconOnly?: Value<boolean>;
}
const options = new WeakMap<BloomElement, OptionBody>();

/** `Option(value, label)`: one choice of a segmented control. Outside one its template paints nothing. */
export function Option(value: Value<unknown>, label: Value<string>): BloomElement {
  const node: BloomElement = el('template');
  const body: OptionBody = { value, label };
  options.set(node, body);
  node.$own = {
    description: (v: Value<string | null | undefined>) => {
      body.description = v;
    },
    disabled: (v: Value<boolean> = true) => {
      body.disabled = v;
    },
    tint: (v: Value<string | null | undefined>) => {
      body.tint = v;
    },
    leadingView: (...views: Child[]) => {
      body.leading = views;
    },
    iconOnly: (v: Value<boolean> = true) => {
      body.iconOnly = v;
    },
  };
  return node;
}

/** The options among `children` (a segmented control's, a radio group's, a picker's), in order. */
export function optionsOf(children: readonly Child[]): OptionBody[] {
  const out: OptionBody[] = [];
  const walk = (child: Child) => {
    if (Array.isArray(child)) child.forEach(walk);
    // An option a function of the program builds (`modeOption(.all, …)`) comes as a getter: the option it gives, read once.
    else if (isGetter(child as Value<Node>)) walk(untrack(child as () => Node));
    else if (child instanceof HTMLElement) {
      const body = options.get(child as BloomElement);
      if (body) out.push(body);
    }
  };
  children.forEach(walk);
  return out;
}

/** `Segmented($value, Option(…)…)`: the choice is the option whose value the binding holds. */
export function Segmented<V>(
  selection: readonly [Value<V>, (value: V) => unknown],
  ...children: Child[]
): BloomElement {
  const root: BloomElement = el('div', 'bl-segmented bl-segmented-md');
  root.setAttribute('role', 'radiogroup');
  const thumb = el('span', 'bl-segmented-thumb');
  thumb.setAttribute('aria-hidden', 'true');
  root.appendChild(thumb);
  const items = optionsOf(children);
  // A press (or an arrow) moves the thumb in the frame after it; the app has the choice once that is painted (`choice.ts`).
  const pick = choice(selection);
  const segments = items.map((option) => {
    const segment = el('button', 'bl-segment') as HTMLButtonElement;
    segment.type = 'button';
    segment.setAttribute('role', 'radio');
    if (option.leading) {
      const leading = el('span', 'bl-segment-leading');
      leading.setAttribute('aria-hidden', 'true');
      insert(leading, option.leading);
      segment.appendChild(leading);
    }
    const text = el('span', 'bl-segment-label');
    segment.appendChild(text);
    bind(option.label, (label) => {
      text.textContent = label ?? '';
    });
    if (option.iconOnly !== undefined) {
      bind(option.iconOnly, (only) => {
        text.hidden = !!only;
        if (only) bind(option.label, (label) => segment.setAttribute('aria-label', label ?? ''));
        else segment.removeAttribute('aria-label');
      });
    }
    segment.addEventListener('click', () => {
      if (!segment.disabled) pick.choose($v(option.value) as V);
    });
    root.appendChild(segment);
    return segment;
  });
  const chosenIndex = () => items.findIndex((option) => Object.is($v(option.value), pick.shown()));
  // The thumb sits under the chosen segment: its offset and width, measured once the row is laid out and again when it resizes.
  const place = () => {
    const chosen = segments[chosenIndex()];
    thumb.hidden = !chosen;
    if (!chosen) return;
    thumb.style.width = `${chosen.offsetWidth}px`;
    thumb.style.transform = `translateX(${chosen.offsetLeft}px)`;
  };
  // A radio's state is `aria-checked`; a tab's (`.tabs()`) `aria-selected`.
  let state = 'aria-checked';
  const mark = () => {
    const at = chosenIndex();
    segments.forEach((segment, i) => {
      segment.setAttribute(state, i === at ? 'true' : 'false');
      segment.tabIndex = i === at || (at < 0 && i === 0) ? 0 : -1;
    });
    place();
  };
  bind(pick.shown, mark);
  root.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step || segments.length === 0) return;
    event.preventDefault();
    const rtl =
      getComputedStyle(root).direction === 'rtl' &&
      (event.key === 'ArrowRight' || event.key === 'ArrowLeft');
    const from = Math.max(chosenIndex(), 0);
    const next = (from + (rtl ? -step : step) + segments.length) % segments.length;
    pick.choose($v(items[next]!.value) as V);
    segments[next]!.focus();
  });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      place();
      // The first placement does not slide: the thumb starts where the choice is.
      requestAnimationFrame(() => root.classList.add('bl-segmented-placed'));
    });
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  }
  const setSize = (size: Value<string>) =>
    bind(size, (value) => {
      for (const rung of ['xs', 'sm', 'md', 'lg', 'xl'])
        root.classList.toggle(`bl-segmented-${rung}`, rung === (value ?? 'md'));
    });
  return own(root, {
    size: setSize,
    style: (style: Value<string>) =>
      bind(style, (value) => root.classList.toggle('bl-segmented-plain', value === 'plain')),
    tabs: () => {
      root.setAttribute('role', 'tablist');
      for (const segment of segments) {
        segment.setAttribute('role', 'tab');
        segment.removeAttribute('aria-checked');
      }
      state = 'aria-selected';
      mark();
    },
    disabled: (value: Value<boolean> = true) =>
      bind(value, (off) => {
        root.classList.toggle('bl-disabled', !!off);
        for (const segment of segments) segment.disabled = !!off;
      }),
  });
}
