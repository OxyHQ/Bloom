// `Segmented($value, Option(a, "A"), Option(b, "B"))` on the DOM: a ButtonGroup of Buttons (ADR 0015), one Button an option, the chosen one
// `.selected` (it stands on the island's selected pill, `nodes.css`). `.style(.plain)` draws no island. It is a radio group: the arrow keys
// move the choice, and only the chosen segment is in the tab order. Its sizes are the Button's: `xs` and `sm` a compact group, `md` (the
// default) a regular one, `lg` a large one.

import { choice } from './choice';
import { bind, type Child, el, insert } from './core';
import { glass } from './glass';
import { color, m$style } from './modifiers';
import { Button, type BloomElement, own } from './nodes';
import { ButtonGroup } from './rows';
import { $v, isGetter, untrack, type Value } from './reactive';

export interface OptionBody {
  value: Value<unknown>;
  label: Value<string>;
  /** `.description(…)`: a line under the label (a radio option's; `forms.ts`). */
  description?: Value<string | null | undefined>;
  /** `.disabled()`: the option cannot be chosen (a radio's or a picker's row; `forms.ts`). */
  disabled?: Value<boolean>;
  /** `.tint(…)`: a swatch radio's colour (`forms.ts`). */
  tint?: Value<string | null | undefined>;
  /** `.foreground(…)`: the option's ink: a segment's label and glyph, a radio row's label (`forms.ts`). */
  foreground?: Value<string | null | undefined>;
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
    foreground: (v: Value<string | null | undefined>) => {
      body.foreground = v;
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

/**
 * The options among `children` (a segmented control's, a radio group's, a picker's), in order. Options written in a `for` are its rows
 * as its list is now: read in a computation, the options follow the list.
 */
export function optionsOf(children: readonly Child[]): OptionBody[] {
  const out: OptionBody[] = [];
  const walk = (child: Child) => {
    if (Array.isArray(child)) child.forEach(walk);
    else if (
      child &&
      typeof child === 'object' &&
      '$rows' in child &&
      typeof child.$rows === 'function'
    ) {
      child.$rows().forEach((row) => walk(row as Child));
    }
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
  const root = ButtonGroup();
  root.classList.add('bl-segmented', 'bl-group-flush');
  root.setAttribute('role', 'radiogroup');
  const groupSize = root.$own!.size as (v: Value<string>) => void;
  const items = optionsOf(children);
  // A press (or an arrow) shows the choice in the frame after it; the app has it once that is painted (`choice.ts`).
  const pick = choice(selection);
  const segments = items.map((option) => {
    const text = el('span', 'bl-segment-label');
    bind(option.label, (label) => {
      text.textContent = label ?? '';
    });
    const content: Child[] = [];
    if (option.leading) {
      const leading = el('span', 'bl-segment-leading');
      leading.setAttribute('aria-hidden', 'true');
      insert(leading, option.leading);
      content.push(leading);
    }
    content.push(text);
    const segment = m$style(Button(...content), 'plain') as HTMLButtonElement;
    segment.classList.add('bl-segment');
    segment.setAttribute('role', 'radio');
    if (option.foreground !== undefined) {
      bind(option.foreground, (ink) => {
        segment.style.color = color(ink) ?? '';
      });
    }
    if (option.iconOnly !== undefined) {
      bind(option.iconOnly, (only) => {
        text.hidden = !!only;
        segment.classList.toggle('bl-button-icon-only', !!only);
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
  // A radio's state is `aria-checked`; a tab's (`.tabs()`) `aria-selected`. The chosen one is the Button's `.selected`.
  let state = 'aria-checked';
  const mark = () => {
    const at = chosenIndex();
    segments.forEach((segment, i) => {
      segment.classList.toggle('bl-pressed', i === at);
      segment.setAttribute(state, i === at ? 'true' : 'false');
      segment.tabIndex = i === at || (at < 0 && i === 0) ? 0 : -1;
    });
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
  const sizeOf = (size: string | null | undefined) =>
    size === 'xs' || size === 'sm'
      ? 'compact'
      : size === 'lg' || size === 'xl'
        ? 'large'
        : 'regular';
  return own(root, {
    size: (size: Value<string>) => bind(size, (value) => groupSize(sizeOf(value))),
    // `.style(.plain)`: no island, the segments on what is under them.
    style: (style: Value<string>) => bind(style, (value) => glass(root, value !== 'plain')),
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
