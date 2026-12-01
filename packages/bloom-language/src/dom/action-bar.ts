// An action bar on the DOM (ADR 0004): Bloom's `EngagementBar` and `EngagementAction`
// (`engagement-bar/`) without React, a post's like, reply, repost, send and share. What they draw,
// as react-native-web draws Bloom's:
//
// - **The bar** (`ActionBar { … }`), a row of its actions bleeding 6 px each side, so the first and
//   last glyphs line up with the content edge; `.trailing { … }` is a group that fills what the
//   actions leave and packs its own at the far edge. `.size` (`md` by default, else what a
//   `.controlSize()` above sets) is the glyph and the count's size; `.tint(.onImage)` draws in white
//   with a white wash.
// - **An action** (`Action(glyph, label)`), react-native-web's pressable (a `<button>` named
//   `label`), a pill 6 px by 2 px in: the glyph, and its count 4 px after it when it has one (a 0
//   is hidden unless the bar's `.showZeroCounts()`), formatted by the bar's `.countFormat` or
//   compact in the reader's locale. At rest both are the theme's secondary text colour; while
//   `.active(true)` they are its tone's (`.tint`, `primary` by default) and the count is semibold,
//   and it says it is pressed. Under a pointer or held, its tone's wash fills the pill; a keyboard
//   focus rings it in the theme's primary. Its press is its own (react-native-web's pressable keeps
//   it from what holds it).
//
// The paints are `resolveEngagementPaint`'s, generated (`--bl-ab-*`, `--bl-act-*`). `Action`'s
// options (the pop, the count roll, the busy spinner, an active glyph) are B0960, and so is a bar's
// `.axis` (a vertical media rail).

import { el, insert, type Child } from './core';
import { taker } from './environment';
import { glyphSvg, type BloomElement, type Glyph } from './nodes';
import { $signal, $v, context, effect, isGetter, root, type Getter, type Value } from './reactive';

/** What a bar hands its actions: the count format and whether a 0 is shown. */
interface Bar {
  readonly format: Getter<((count: number) => string) | undefined>;
  readonly showZero: Getter<boolean>;
}

/** The context entry an action built inside a bar's branch reads its bar from. */
const BAR = '$actionBar';

/** An action that takes its bar (`$bar`), the actions a bar holds directly. */
type ActionElement = BloomElement & { $bar?: (bar: Bar) => void };

/** Bloom's default: `formatCompactNumber` in the runtime's locale (`locale/format-number.ts`). */
let compact: Intl.NumberFormat | null | undefined;
let integer: Intl.NumberFormat | null | undefined;
function formatCompact(count: number): string {
  const make = (options: Intl.NumberFormatOptions) => {
    try {
      return new Intl.NumberFormat(undefined, options);
    } catch {
      return null;
    }
  };
  if (Math.abs(count) < 1000) {
    integer ??= make({ maximumFractionDigits: 0 });
    const n = Math.round(count);
    return integer ? integer.format(n) : String(n);
  }
  compact ??= make({ notation: 'compact', maximumFractionDigits: 1 });
  if (compact) return compact.format(count);
  return `${Math.round(count / 100) / 10}K`.replace('.0K', 'K');
}

/** `Action(glyph, label)`: Bloom's `EngagementAction`, one glyph (and count) in an action bar. */
export function Action(glyph: Value<Glyph>, label: Value<string>): BloomElement {
  const e = el('button', 'bl-act') as ActionElement & HTMLButtonElement;
  e.type = 'button';
  e.setAttribute('role', 'button');
  e.tabIndex = 0;
  e.dataset.bloomEngagementAction = '';
  effect(() => e.setAttribute('aria-label', $v(label)));
  effect(() => {
    const svg = glyphSvg($v(glyph), 20);
    svg.removeAttribute('aria-hidden');
    const drawn = e.querySelector(':scope > svg');
    if (drawn) drawn.replaceWith(svg);
    else e.prepend(svg);
  });

  // The bar it is in: given by the bar (`$bar`), or by the branch it was built in.
  const [bar, setBar] = $signal<Bar | undefined>(context()?.env?.get(BAR) as Bar | undefined);
  e.$bar = setBar;
  const [count, setCount] = $signal<number | null | undefined>(undefined);
  let shown: HTMLElement | null = null;
  effect(() => {
    const n = count();
    const b = bar();
    const label =
      n != null && (n !== 0 || (b?.showZero() ?? false)) ? (b?.format() ?? formatCompact)(n) : null;
    if (label === null) {
      shown?.remove();
      shown = null;
      return;
    }
    if (!shown) {
      shown = el('div', 'bl-act-count');
      shown.setAttribute('dir', 'auto');
      e.appendChild(shown);
    }
    shown.textContent = label;
  });

  // Its press is its own: react-native-web's pressable stops a click (and Enter, or Space on a
  // button) where it is, pressed or not, and ignores a click with Alt held.
  let press: (() => unknown) | null = null;
  e.addEventListener('click', (event) => {
    event.stopPropagation();
    if (press && !event.altKey) void press();
  });
  e.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar')
      event.stopPropagation();
  });

  e.$own = {
    count: (v: Value<number | null | undefined>) => effect(() => setCount($v(v))),
    active: (v: Value<boolean | null | undefined>) =>
      effect(() => {
        const on = $v(v);
        // Said only when it is named (`aria-pressed`), as Bloom's.
        if (on == null) e.removeAttribute('aria-pressed');
        else e.setAttribute('aria-pressed', String(on));
      }),
    tint: (v: Value<string | null | undefined>) =>
      effect(() => {
        const tone = $v(v);
        if (tone) e.dataset.tone = tone;
        else delete e.dataset.tone;
      }),
    onPress: (action: (() => unknown) | null | undefined) => {
      press = action ?? null;
    },
  };
  return e;
}

/**
 * What a bar holds, each action given the bar: one it holds directly now, and one a branch or a
 * list inside it builds (now or later), through the context it is built under.
 */
function adopt(child: Child, bar: Bar): Child {
  if (Array.isArray(child)) return child.map((c) => adopt(c as Child, bar));
  if (typeof Element !== 'undefined' && child instanceof Element) {
    const actions = [child, ...child.querySelectorAll('.bl-act')] as ActionElement[];
    for (const a of actions) a.$bar?.(bar);
    return child;
  }
  const region = typeof child === 'object' && child !== null && '$region' in child;
  if (!region && !isGetter(child as Value<unknown>)) return child;
  return {
    $region: (parent: globalThis.Node, before: globalThis.Node | null) => {
      const around = context();
      const env = new Map(around?.env);
      env.set(BAR, bar as unknown as Value<unknown>);
      root(() => insert(parent, child, before), false, { ...around, env });
    },
  };
}

/** `ActionBar { … }`: Bloom's `EngagementBar`, its actions in reading order. */
export function ActionBar(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-ab bl-ab-md');
  const [format, setFormat] = $signal<((count: number) => string) | undefined>(undefined);
  const [showZero, setShowZero] = $signal(false);
  const bar: Bar = { format, showZero };
  insert(e, adopt(children, bar));
  let trailing: HTMLElement | null = null;
  const classed = (prefix: string, value: string) => {
    for (const c of [...e.classList]) if (c.startsWith(prefix)) e.classList.remove(c);
    e.classList.add(`${prefix}${value}`);
  };
  e.$own = {
    trailing: (...nodes: Child[]) => {
      trailing?.remove();
      trailing = el('div', 'bl-ab-trailing');
      insert(trailing, adopt(nodes, bar));
      e.appendChild(trailing);
    },
    countFormat: (v: Value<((count: number) => string) | null | undefined>) =>
      effect(() => setFormat($v(v) ?? undefined)),
    showZeroCounts: (v: Value<boolean> = true) => effect(() => setShowZero(!!$v(v))),
    size: (v: Value<string | null | undefined>) => effect(() => classed('bl-ab-', $v(v) ?? 'md')),
    tint: (v: Value<string | null | undefined>) =>
      effect(() => e.classList.toggle('bl-ab-onimage', $v(v) === 'onImage')),
  };
  // A `.controlSize()` above it is its size, as on the React path.
  return taker(e, 'actionBar');
}
