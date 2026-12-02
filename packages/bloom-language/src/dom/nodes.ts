// BloomUI on the DOM (ADR 0004): each node is a function that builds its element once. An
// argument is a value, or a getter where the view's body reads state, bound with one
// computation. Layout and paint are classes from Bloom's tokens (`bloom.css`). A node's own
// modifiers (`.title`, `.size`, `.trailing`…) are its element's `$own` handlers, which the
// modifier functions (`modifiers.ts`) call; a universal one applies to any element.

import { bind, bindClass, type Child, doc, el, insert, type Node } from './core';
import { ownCall, taker } from './environment';
import { GLYPHS } from './icons.generated';
import { colors, iconSize, opacity as tokenOpacity, space } from './tokens.generated';
import { type Listbox, openListbox } from './listbox';
import {
  closeLayer,
  initialFocusWithin,
  type Layer,
  mountSurface,
  openLayer,
  restoreFocus,
} from './overlay';
import { length } from './modifiers';
import { $r, $signal, $v, onCleanup, type Value } from './reactive';

/** An element a node built, with its own modifiers. */
export interface BloomElement extends HTMLElement {
  $own?: Record<string, (...args: never[]) => void>;
  /** A paint (background, glass, border) is applied: a padding after it wraps the element. */
  $painted?: boolean;
  /** The edges `.border()` drew (`top`, `inline-start`…), which `.borderStyle()` restyles. */
  $borderSides?: readonly string[];
  /** `.borderStyle()`'s line, which a `.border()` applied after it draws with. */
  $borderStyle?: string;
  /** The node's kind, when it takes a built-in environment value (`taker` in `modifiers.ts`). */
  $kind?: string;
  /** The control a layout wrapper holds (a padding after a paint): its chain's own modifiers reach it. */
  $control?: BloomElement;
  /** What it took from the environment, by own modifier: each stops when its chain names its own. */
  $inherited?: Record<string, () => void>;
}

/** Gives `e` its own modifiers; a node of `kind` then takes the built-in values set above it. */
function own(
  e: BloomElement,
  handlers: Record<string, (...args: never[]) => void>,
  kind?: string,
): BloomElement {
  e.$own = { ...e.$own, ...handlers };
  return kind === undefined ? e : taker(e, kind);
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
  return taker(e, 'stack');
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
  own(e, {
    // `.alignment(.bottomTrailing)`: where each child sits (Bloom's `DepthStack`), across and down.
    alignment: (v: Value<string | null | undefined>) =>
      bind(v, (a) => {
        const [across, down] = halves(a ?? 'center');
        e.style.justifyItems = PLACE[across] ?? 'center';
        e.style.alignItems = PLACE[down] ?? 'center';
      }),
  });
  return taker(e, 'zstack');
}

/** An alignment's halves, across (leading, center, trailing) and down (top, center, bottom). */
function halves(alignment: string): readonly [string, string] {
  if (alignment.includes('-')) {
    const [down = 'center', across = 'center'] = alignment.split('-');
    return [across, down];
  }
  if (alignment === 'top' || alignment === 'bottom') return ['center', alignment];
  return [alignment, 'center'];
}

const PLACE: Readonly<Record<string, string>> = {
  leading: 'start',
  top: 'start',
  center: 'center',
  trailing: 'end',
  bottom: 'end',
};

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
  let current = 'md';
  e.classList.add('bl-progress-md');
  const sized = (size: string) => {
    e.classList.remove(`bl-progress-${current}`);
    current = size;
    e.classList.add(`bl-progress-${size}`);
  };
  return own(e, { size: (size: Value<string>) => bind(size, sized) }, 'loading');
}

/**
 * Bloom `Skeleton.Region` (`skeleton/Skeleton.tsx`): the shapes of what is loading, announced once,
 * a busy group named "Loading" (its `.label` names it otherwise). Its shapes shimmer in one phase:
 * they are drawn in the same frame, where React's region hands them its start.
 */
export function SkeletonGroup(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-v');
  e.setAttribute('role', 'group');
  e.setAttribute('aria-label', 'Loading');
  e.setAttribute('aria-busy', 'true');
  insert(e, children);
  return e;
}

/** A frame's width and height, as `.frame(width:height:)` or `.frame(w, h)` gives them. */
function frameSides(
  a: Record<string, string | number> | string | number,
  b?: string | number,
): { width?: string; height?: string } {
  if (typeof a !== 'object' || a === null) return { width: length(a), height: length(b) };
  return { width: length(a.width), height: length(a.height) };
}

/**
 * A Bloom skeleton shape (`Skeleton.Text`, `.Circle`, `.Pill`, `.Box`), muted and shimmering,
 * hidden from assistive technology, sized by its frame as the React path's `drawSkeleton` reads it:
 *
 * - `circle`: its height (else its width) is its size; `pill`: that size high, 1.618 of it wide;
 *   both stay round whatever their corner.
 * - `box`: its width and height; its corner, else 8.
 * - `text`: a line of the text around it (its leading, else 14), the bar 0.7 of it with 0.15
 *   above and below; its frame's width is its widest.
 */
export function Skeleton(shape: Value<string>): BloomElement {
  const kind = $v(shape);
  const shaped = (e: HTMLElement) => e.setAttribute('data-bloom-skeleton-motion', 'animated');
  if (kind === 'text') {
    const e: BloomElement = el('div', 'bl-v bl-skeleton-line');
    e.setAttribute('aria-hidden', 'true');
    const bar = el('div', 'bl-v bl-skeleton bl-skeleton-text');
    shaped(bar);
    e.appendChild(bar);
    return own(e, {
      frame: (
        a: Value<Record<string, string | number> | string | number>,
        b?: Value<string | number>,
      ) =>
        bind(a, (f) => {
          e.style.maxWidth = frameSides(f, $v(b)).width ?? '';
        }),
      corner: () => {},
    });
  }
  const e: BloomElement = el('div', `bl-v bl-skeleton bl-skeleton-${kind}`);
  e.setAttribute('aria-hidden', 'true');
  shaped(e);
  if (kind === 'box') return e;
  return own(e, {
    frame: (
      a: Value<Record<string, string | number> | string | number>,
      b?: Value<string | number>,
    ) =>
      bind(a, (f) => {
        const { width, height } = frameSides(f, $v(b));
        const size = height ?? width;
        e.style.height = size ?? '';
        e.style.width = size === undefined ? '' : kind === 'pill' ? `calc(${size} * 1.618)` : size;
      }),
    corner: () => {},
  });
}

/** The slots of an empty state, top to bottom (`empty-state/EmptyState.tsx`). */
const EMPTY_SLOTS = ['mark', 'text', 'content', 'actions', 'footer'] as const;
type EmptySlot = (typeof EMPTY_SLOTS)[number];

/** Its name: the title, then the explanation, as one utterance (`joinEmptyStateName`). */
const emptyName = (parts: readonly unknown[]) =>
  parts.filter((part) => typeof part === 'string' && part !== '').join('. ') || null;

/**
 * Bloom `EmptyState` (`empty-state/EmptyState.tsx`): nothing to show, said once. One named group,
 * centred: its `.illustration` (a view, as given), its title (a level-3 heading) and
 * `.description`, what it holds (stretched), its `.action` and `.secondaryAction` (each the
 * `Button` given, drawn as Bloom's: solid accent, then outline neutral) and its `.caption`.
 * `.style(.compact)` is the compact rung. Its name is the title and the description, unless its
 * `.label` names it.
 */
export function EmptyState(title?: Value<string | undefined>, ...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-v bl-empty');
  e.setAttribute('role', 'group');
  const slots = new Map<EmptySlot, HTMLElement>();
  /** The slot's element, placed before the slots after it that are already there. */
  const slot = (name: EmptySlot, className: string): HTMLElement => {
    const found = slots.get(name);
    if (found) return found;
    const made = el('div', className);
    slots.set(name, made);
    const after = EMPTY_SLOTS.slice(EMPTY_SLOTS.indexOf(name) + 1)
      .map((n) => slots.get(n))
      .find((s) => s !== undefined);
    e.insertBefore(made, after ?? null);
    return made;
  };
  const text = () => slot('text', 'bl-v bl-empty-text');
  if (title !== undefined) {
    const heading = el('div', 'bl-empty-title');
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '3');
    runs(heading, [title]);
    text().appendChild(heading);
  }
  if (children.length > 0) insert(slot('content', 'bl-v bl-empty-content'), children);
  const [description, setDescription] = $signal<Value<string | undefined>>(undefined);
  let labelled = false;
  bind(
    $r(() => emptyName([$v(title), $v(description())])),
    (name) => {
      if (labelled) return;
      if (name === null) e.removeAttribute('aria-label');
      else e.setAttribute('aria-label', name);
    },
  );
  const actions: BloomElement[] = [];
  let size = 'md';
  const action = (button: BloomElement, primary: boolean) => {
    const row = slot('actions', 'bl-h bl-empty-actions');
    ownCall(button, 'style', [primary ? 'solid' : 'outline']);
    ownCall(button, 'tint', [primary ? 'accent' : 'neutral']);
    ownCall(button, 'size', [size]);
    actions.push(button);
    // The primary action first, whichever is set first.
    if (primary) row.insertBefore(button, row.firstChild);
    else row.appendChild(button);
  };
  return own(e, {
    description: (v: Value<string>) => {
      const line = el('div', 'bl-empty-description');
      runs(line, [v]);
      text().appendChild(line);
      setDescription(v);
    },
    illustration: (v: Child) => insert(slot('mark', 'bl-v bl-empty-mark'), v),
    action: (button: Node) => action(button as BloomElement, true),
    secondaryAction: (button: Node) => action(button as BloomElement, false),
    caption: (v: Child) => insert(slot('footer', 'bl-v bl-empty-footer'), v),
    style: (v: Value<string>) =>
      bind(v, (style) => {
        e.classList.toggle('bl-empty-compact', style === 'compact');
        size = style === 'compact' ? 'sm' : 'md';
        for (const button of actions) ownCall(button, 'size', [size]);
      }),
    label: (v: Value<string | null | undefined>) => {
      labelled = true;
      bind(v, (l) =>
        l == null ? e.removeAttribute('aria-label') : e.setAttribute('aria-label', l),
      );
    },
  });
}

/** A scrolling region; the page's own scroll restores where it was (`history`). */
export function ScrollView(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-scroll');
  insert(e, children);
  return e;
}

/** Padding edges as a scroll's `contentMargins` names them (the React path's `EDGE_PADDING`). */
const MARGIN_EDGES: Record<string, readonly string[]> = {
  all: ['top', 'right', 'bottom', 'left'],
  horizontal: ['inline-start', 'inline-end'],
  vertical: ['top', 'bottom'],
  top: ['top'],
  bottom: ['bottom'],
  leading: ['inline-start'],
  trailing: ['inline-end'],
  left: ['left'],
  right: ['right'],
};

const points = (v: unknown): string | undefined => {
  if (v == null) return undefined;
  const t = typeof v === 'number' ? v : space[String(v)];
  if (t !== undefined) return typeof t === 'number' ? `${t}px` : t;
  return /^\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : String(v);
};

/**
 * Bloom's scroll area (`layout/ScrollArea.web.tsx`): react-native-web's scroll view in a frame,
 * vertical or `.axis(.horizontal)`, its own content in a stack that takes `.spacing` and
 * `.contentMargins`. The browser's scrollbar is hidden on both paths. Bloom's own bar (drawn over
 * the content while it scrolls) is not drawn yet: a chain without `.scrollbar(.never)` says so.
 */
export function ScrollArea(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-sa');
  const viewport = el('div', 'bl-sa-viewport');
  const content = el('div', 'bl-sa-content');
  insert(content, children);
  viewport.appendChild(content);
  e.appendChild(viewport);
  let bar = 'scroll';
  queueMicrotask(() => {
    if (bar !== 'never' && globalThis.console) {
      console.warn(`Bloom DOM: a ScrollArea's bar (.scrollbar(.${bar})) is not drawn yet`);
    }
  });
  return own(
    e,
    {
      axis: (axis: Value<string>) =>
        bind(axis, (a) => e.classList.toggle('bl-sa-h', a === 'horizontal')),
      spacing: (gap: Value<string | number>) =>
        bind(gap, (g) => {
          const length = points(g);
          if (length === undefined) content.style.removeProperty('gap');
          else content.style.setProperty('gap', length);
        }),
      contentMargins: (a: Value<unknown>, b?: Value<unknown>) => {
        const edge = b === undefined ? 'all' : String($v(a));
        const value = b === undefined ? a : b;
        const sides = MARGIN_EDGES[edge] ?? MARGIN_EDGES.all;
        bind(value, (v) => {
          for (const side of sides ?? []) {
            const length = points(v);
            if (length === undefined) content.style.removeProperty(`padding-${side}`);
            else content.style.setProperty(`padding-${side}`, length);
          }
        });
      },
      scrollbar: (visibility: Value<string>) =>
        bind(visibility, (v) => {
          bar = v;
        }),
    },
    'scrollArea',
  );
}

/**
 * A button (`button/Button.web.tsx`): its content in a label, the material in its palette's fill
 * (`bl-button-<style>`, `bl-tone-<tone>`, `bl-button-<size>`, the generated paints). The glass
 * styles are the button on glass: a surface of its own, the neutral tone unless it names one.
 * Its material is live, as Bloom's web button's is (not baked as a surface in the flow): what is
 * drawn near it shows through its blur.
 */
export function Button(...content: Child[]): BloomElement {
  const e: BloomElement = el('button', 'bl-button bl-material bl-live');
  (e as HTMLButtonElement).type = 'button';
  const label = el('span', 'bl-button-label');
  insert(label, content);
  e.appendChild(label);
  const swap = (prefix: string) => {
    let current: string | null = null;
    return (v: string) => {
      if (current) e.classList.remove(`${prefix}${current}`);
      current = v;
      e.classList.add(`${prefix}${v}`);
    };
  };
  const setSize = swap('bl-button-');
  const setStyleClass = swap('bl-button-');
  const setTone = swap('bl-tone-');
  let toned = false;
  let glass = false;
  let size = 'md';
  const setStyle = (v: string) => {
    setStyleClass(v);
    // A plain button is no surface (`button/shared.ts`: `appearance !== 'plain'`): its fill, when
    // it has one (hovered, pressed), is flat.
    e.classList.toggle('bl-material', v !== 'plain');
    glass = v === 'glass' || v === 'glassProminent';
    e.classList.toggle('bl-surface', glass);
    // A button on glass is at the input's size, whatever its chain says (`render.tsx`).
    setSize(glass ? 'md' : size);
    if (!toned) setTone(v === 'glass' ? 'neutral' : 'accent');
  };
  const sized = (v: string) => {
    size = v;
    if (!glass) setSize(v);
  };
  setSize('md');
  setStyle('solid');
  return own(
    e,
    {
      size: (v: Value<string>) => bind(v, sized),
      style: (v: Value<string>) => bind(v, setStyle),
      tint: (v: Value<string>) => {
        toned = true;
        bind(v, setTone);
      },
      shape: (v: Value<string>) => bindClass(e, 'bl-shape-', v),
      loading: (v: Value<boolean>) =>
        bind(v, (on) => {
          e.toggleAttribute('aria-busy', !!on);
          e.classList.toggle('bl-loading', !!on);
        }),
    },
    'button',
  );
}

/** A switch over a binding `[get, set]` (`switch/Switch.tsx`): `get` is read where it is drawn. */
export function Toggle(binding: readonly [Value<boolean>, (on: boolean) => unknown]): BloomElement {
  // The pressable a column stretches (React Native's), the track at its start.
  const e: BloomElement = el('button', 'bl-switch');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('role', 'switch');
  const track = el('span', 'bl-switch-track bl-material');
  track.appendChild(el('span', 'bl-switch-thumb'));
  e.appendChild(track);
  let on = false;
  bind(binding[0], (v) => {
    on = !!v;
    e.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  e.addEventListener('click', () => {
    if (!(e as HTMLButtonElement).disabled) void binding[1](!on);
  });
  let tone: string | null = null;
  const setTone = (v: string) => {
    if (tone) e.classList.remove(`bl-tone-${tone}`);
    tone = v;
    e.classList.add(`bl-tone-${v}`);
  };
  setTone('accent');
  return own(e, { tint: (v: Value<string>) => bind(v, setTone) }, 'toggle');
}

/** A titled group of rows. */
export function GroupedSection(...children: Child[]): BloomElement {
  const e: BloomElement = el('section', 'bl-section');
  // The rows' card: a surface one step up, in the material (`Card`, radius-28).
  const group = el('div', 'bl-grouped bl-surface bl-material');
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
  return own(
    e,
    {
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
    },
    'groupedSectionItem',
  );
}

export { $v };

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * How much of an `EdgeScrim`'s colour survives down its ramp, 17 stops from its solid edge:
 * smoothstep, as Bloom's `EdgeScrim` draws it (`SCRIM_STOPS`, rounded to 4 places).
 */
const SCRIM_STOPS: readonly (readonly [number, number])[] = Array.from({ length: 17 }, (_, i) => {
  const t = i / 16;
  return [t, Math.round((1 - t * t * (3 - 2 * t)) * 1e4) / 1e4] as const;
});
/** The fill of the surface a scrim is drawn on: what a Bloom container publishes, else the page's. */
const SURFACE_FILL = 'var(--bloom-surface, var(--background))';
let scrims = 0;

/**
 * A colour token as a scrim's stops paint it: the colour (a role, the surface's fill) and the
 * opacity it is at (`primary/60`), which multiplies each stop's own, as an `rgba()` stop colour
 * does under Bloom's `stopOpacity`.
 */
function scrimColor(token: string | null | undefined): readonly [string, number] {
  if (token == null) return [SURFACE_FILL, 1];
  const [name, opacity] = token.split('/') as [string, string | undefined];
  const color = name === 'surfaceFill' ? SURFACE_FILL : (colors[name] ?? name);
  return [color, opacity === undefined ? 1 : Number(tokenOpacity[opacity] ?? opacity)];
}

/**
 * Bloom's `EdgeScrim`: its colour solid at `edge` and fading to nothing at the other edge, an
 * SVG gradient over its whole box as Bloom draws it on the web (the same stops, the colour and
 * its opacity apart). It stretches across its stack; its height is its `.frame(height:)`, and
 * it takes no presses. `.color(…)` names its colour; by default it is the surface's fill.
 */
export function EdgeScrim(edge: Value<string>): BloomElement {
  const e: BloomElement = el('div');
  e.style.setProperty('position', 'relative');
  e.style.setProperty('align-self', 'stretch');
  e.style.setProperty('pointer-events', 'none');
  const id = `bl-scrim-${++scrims}`;
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', '100%');
  s.setAttribute('height', '100%');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('style', 'position:absolute;inset:0');
  const gradient = doc().createElementNS(SVG_NS, 'linearGradient');
  gradient.setAttribute('id', id);
  gradient.setAttribute('x1', '0');
  gradient.setAttribute('x2', '0');
  const stops = SCRIM_STOPS.map(([offset]) => {
    const stop = doc().createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', String(offset));
    gradient.appendChild(stop);
    return stop;
  });
  const defs = doc().createElementNS(SVG_NS, 'defs');
  defs.appendChild(gradient);
  const rect = doc().createElementNS(SVG_NS, 'rect');
  for (const [k, v] of [
    ['x', '0'],
    ['y', '0'],
    ['width', '100%'],
    ['height', '100%'],
    ['fill', `url(#${id})`],
  ]) {
    rect.setAttribute(k as string, v as string);
  }
  s.append(defs, rect);
  e.appendChild(s);
  bind(edge, (v) => {
    const bottom = v === 'bottom';
    gradient.setAttribute('y1', bottom ? '1' : '0');
    gradient.setAttribute('y2', bottom ? '0' : '1');
  });
  const paint = (token: string | null | undefined) => {
    const [color, alpha] = scrimColor(token);
    stops.forEach((stop, i) => {
      stop.style.setProperty('stop-color', color);
      stop.setAttribute('stop-opacity', String((SCRIM_STOPS[i]?.[1] ?? 0) * alpha));
    });
  };
  paint(undefined);
  return own(e, { color: (v: Value<string>) => bind(v, paint) });
}

/** An SVG of one path: a glyph (`fill`) or a stroke. */
function svg(
  size: number,
  viewBox: number,
  path: string,
  stroke?: { color: string; width: number },
): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', `0 0 ${viewBox} ${viewBox}`);
  s.setAttribute('fill', 'none');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  if (stroke) {
    p.setAttribute('stroke', stroke.color);
    p.setAttribute('stroke-width', String(stroke.width));
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
  } else {
    p.setAttribute('fill', 'currentColor');
    p.setAttribute('fill-rule', 'evenodd');
    p.setAttribute('clip-rule', 'evenodd');
  }
  s.appendChild(p);
  return s;
}

/**
 * A settings page's section (`settings-modal`'s `SettingsSection`): its title (and description)
 * above what it holds.
 */
export function SettingsSection(
  title: Value<string | null | undefined>,
  ...children: Child[]
): BloomElement {
  const e: BloomElement = el('div', 'bl-settings-section');
  const head = el('div', 'bl-ss-head');
  const text = el('div', 'bl-ss-text');
  const t = el('div', 'bl-ss-title');
  bind(title, (v) => {
    t.textContent = v ?? '';
    head.hidden = v == null || v === '';
  });
  text.appendChild(t);
  head.appendChild(text);
  e.appendChild(head);
  insert(e, children);
  return own(e, {
    description: (description: Value<string | null | undefined>) => {
      const d = el('div', 'bl-ss-description');
      bind(description, (v) => {
        d.textContent = v ?? '';
        d.hidden = v == null || v === '';
        if (v) head.hidden = false;
      });
      text.appendChild(d);
    },
    trailing: (node: Node) => {
      const at = el('div', 'bl-ss-trailing');
      insert(at, node);
      head.appendChild(at);
    },
  });
}

/** An admonition (`admonition/Admonition.tsx`): its type's glyph, tint and edge, then its text. */
export function Admonition(...children: Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-admonition bl-material');
  e.appendChild(el('div', 'bl-adm-edge'));
  const row = el('div', 'bl-adm-row');
  const icon = el('div', 'bl-adm-icon');
  const content = el('div', 'bl-adm-content');
  const text = el('div', 'bl-adm-text');
  insert(text, children);
  content.appendChild(text);
  row.append(icon, content);
  e.appendChild(row);
  let type = '';
  const setType = (v: string) => {
    if (type) e.classList.remove(`bl-admonition-${type}`);
    type = v;
    e.classList.add(`bl-admonition-${v}`);
    icon.replaceChildren(svg(20, 24, GLYPHS[v] ?? GLYPHS.info ?? ''));
  };
  setType('info');
  return own(
    e,
    {
      style: (v: Value<string>) => bind(v, setType),
      size: (v: Value<string>) => bindClass(e, 'bl-adm-', v),
    },
    'admonition',
  );
}

const CHECK_PATH =
  'M4 7.7002L6.64645 10.3466C6.84171 10.5419 7.15829 10.5419 7.35355 10.3466L12 5.7002';
const DASH_PATH = 'M4.5 8H8H11.5';

/** A checkbox (`checkbox/Checkbox.tsx`, md) over a binding, with its label beside the box. */
export function Checkbox(
  binding: readonly [Value<boolean>, (on: boolean) => unknown],
  label?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-checkbox');
  e.setAttribute('role', 'checkbox');
  e.tabIndex = 0;
  const ring = el('div', 'bl-cb-ring');
  const box = el('div', 'bl-cb-box bl-material');
  ring.appendChild(box);
  e.appendChild(ring);
  const text = el('div', 'bl-cb-text');
  if (label !== undefined) {
    const l = el('div', 'bl-cb-label');
    bind(label, (v) => {
      l.textContent = v ?? '';
      if (v) e.setAttribute('aria-label', v);
    });
    text.appendChild(l);
  }
  e.appendChild(text);
  let on = false;
  let indeterminate = false;
  const draw = () => {
    e.setAttribute('aria-checked', indeterminate ? 'mixed' : on ? 'true' : 'false');
    box.replaceChildren(
      ...(indeterminate
        ? [svg(16, 16, DASH_PATH, { color: 'var(--bl-cb-mark)', width: 2 })]
        : on
          ? [svg(16, 16, CHECK_PATH, { color: 'var(--bl-cb-mark)', width: 2 })]
          : []),
    );
  };
  bind(binding[0], (v) => {
    on = !!v;
    draw();
  });
  let readOnly = false;
  const toggle = () => {
    if (readOnly || e.getAttribute('aria-disabled') === 'true') return;
    void binding[1](!on);
  };
  e.addEventListener('click', toggle);
  e.addEventListener('keydown', (event) => {
    if (event.key === ' ') {
      event.preventDefault();
      toggle();
    }
  });
  return own(
    e,
    {
      description: (description: Value<string | null | undefined>) => {
        const d = el('div', 'bl-cb-description');
        bind(description, (v) => {
          d.textContent = v ?? '';
          d.hidden = v == null || v === '';
        });
        text.appendChild(d);
      },
      size: (v: Value<string>) => bindClass(e, 'bl-cb-', v),
      tint: (v: Value<string>) => bindClass(e, 'bl-tone-', v),
      readOnly: (v: Value<boolean> = true) =>
        bind(v, (r) => {
          readOnly = !!r;
          e.toggleAttribute('aria-readonly', readOnly);
          e.tabIndex = readOnly ? -1 : 0;
        }),
      indeterminate: (v: Value<boolean> = true) =>
        bind(v, (i) => {
          indeterminate = !!i;
          draw();
        }),
    },
    'checkbox',
  );
}

const CHEVRON_PATH = 'M4 7L7.29289 10.2929C7.68342 10.6834 8.31658 10.6834 8.70711 10.2929L12 7';

/**
 * A settings row's select (`select/Select.web.tsx`'s trigger): a pill with the chosen value and
 * a chevron. Its list is the platform's own (a `<select>` over the pill, the control assistive
 * technology and the keyboard reach) until Bloom's menu is drawn on the DOM.
 */
export function SettingsSelect(
  label: Value<string>,
  binding: readonly [Value<string>, (value: string) => unknown],
  options: Value<readonly { readonly value: string; readonly label: string }[]>,
): BloomElement {
  // The trigger (`SelectTrigger`): a button that toggles the list, its field inside it.
  const e: BloomElement = el('button', 'bl-select');
  (e as HTMLButtonElement).type = 'button';
  e.setAttribute('aria-haspopup', 'listbox');
  e.setAttribute('aria-expanded', 'false');
  const field = el('span', 'bl-select-field bl-material');
  const value = el('span', 'bl-select-value');
  field.append(value, svg(18, 16, CHEVRON_PATH, { color: 'var(--bl-select-chevron)', width: 2 }));
  e.append(field);
  bind(label, (l) => e.setAttribute('aria-label', l));
  let current = '';
  let list: readonly { readonly value: string; readonly label: string }[] = [];
  const show = () => {
    value.textContent = list.find((o) => o.value === current)?.label ?? '';
  };
  bind(options, (o) => {
    list = o;
    show();
  });
  bind(binding[0], (v) => {
    current = v;
    show();
  });
  let open: Listbox | null = null;
  let keyboard = false;
  const close = () => {
    open?.close();
    open = null;
    e.setAttribute('aria-expanded', 'false');
  };
  const openList = (fromKeyboard: boolean) => {
    if (open) return;
    open = openListbox({
      anchor: e,
      label: e.getAttribute('aria-label') ?? '',
      options: list,
      selected: current,
      keyboard: fromKeyboard,
      choose: (v) => void binding[1](v),
      dismiss: close,
    });
    e.setAttribute('aria-expanded', 'true');
  };
  // A dropdown trigger toggles. Enter and Space press it (a keyboard open focuses the list);
  // ArrowDown and ArrowUp open it too, and move focus into a list the pointer opened.
  e.addEventListener('click', () => {
    const fromKeyboard = keyboard;
    keyboard = false;
    if (open) close();
    else openList(fromKeyboard);
  });
  e.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (!open) keyboard = true;
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (open) open.focus();
    else openList(true);
  });
  onCleanup(close);
  return own(
    e,
    {
      disabled: (v: Value<boolean> = true) =>
        bind(v, (d) => {
          (e as HTMLButtonElement).disabled = !!d;
          e.classList.toggle('bl-disabled', !!d);
          if (d) close();
        }),
      size: (v: Value<string>) => bindClass(e, 'bl-select-', v),
    },
    'settingsSelect',
  );
}

/**
 * A glyph of Bloom's set (`Icon(.edit)` is `Icon(RiEditLine)`, its path from `glyphs`), in the
 * current foreground, at an icon size (md, 20).
 */
export function Icon(glyph: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-icon');
  e.setAttribute('aria-hidden', 'true');
  bind(glyph, (path) => e.replaceChildren(svg(24, 24, path)));
  const sized = (size: string | number) => {
    const px = typeof size === 'number' ? size : (iconSize[size] ?? Number(size));
    e.style.setProperty('--bl-icon', `${px}px`);
  };
  return own(e, { size: (v: Value<string | number>) => bind(v, sized) });
}

/** Bloom's close glyph (`RiCloseLine`), the dialog bar's. */
const CLOSE_PATH =
  'M11.9997 10.5865L16.9495 5.63672L18.3637 7.05093L13.4139 12.0007L18.3637 16.9504L16.9495 18.3646L11.9997 13.4149L7.04996 18.3646L5.63574 16.9504L10.5855 12.0007L5.63574 7.05093L7.04996 5.63672L11.9997 10.5865Z';

/** A dialog's header (Bloom's `DialogHeaderConfig`): what the DOM draws of it. */
interface DialogHeader {
  readonly title?: string;
  readonly largeTitle?: boolean;
}

/** A dialog's button (Bloom's `DialogAction`, the spec's `dialogButton`). */
interface DialogButton {
  readonly label: string;
  readonly color?: 'default' | 'cancel' | 'destructive';
  readonly onPress?: () => unknown;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly shouldCloseOnPress?: boolean;
  readonly initialFocus?: boolean;
  readonly testID?: string;
}

/** `ACTION_APPEARANCE`: each colour's button style and tone. */
const ACTION_APPEARANCE: Readonly<Record<string, readonly [string, string]>> = {
  default: ['solid', 'accent'],
  cancel: ['subtle', 'neutral'],
  destructive: ['solid', 'danger'],
};

let dialogIds = 0;

/**
 * `Dialog(content)` (Bloom's `Dialog`, `dialog/Dialog.web.tsx`): a modal card centred over the
 * page, presented while its binding holds (`.presented($open)`). In the flow it is nothing (an
 * anchor that takes no space); open, it is a layer at the end of the body (`overlay.ts`): the
 * backdrop (the page frosted and dimmed), and the panel, Bloom's floating material, with its
 * header (a bar with the close button over a large title that collapses into it as the body
 * scrolls) and the content, which scrolls inside the panel's height cap.
 *
 * The page under it is inert and still; Escape (not an IME's), the close button and a press on
 * the backdrop (`.dismissOnBackdrop(false)` turns that off) write the binding false; focus moves
 * into the panel and back to the opener when it closes. The content is built once, with the view,
 * and kept while closed.
 */
export function Dialog(...content: Child[]): BloomElement {
  const anchor: BloomElement = el('div', 'bl-dialog-anchor');
  const id = `bl-dialog-${++dialogIds}`;
  const root = el('div', 'bl-dialog-root');
  // The backdrop is a button (Bloom's `Backdrop`): "Dismiss <the dialog's name>".
  const backdrop = el('button', 'bl-dialog-backdrop');
  (backdrop as HTMLButtonElement).type = 'button';
  const panel = el('div', 'bl-dialog bl-material bl-live');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.tabIndex = -1;
  const body = el('div', 'bl-dialog-body');
  const inner = el('div', 'bl-dialog-content');
  insert(inner, content);
  body.appendChild(inner);
  panel.appendChild(body);
  root.append(backdrop, panel);

  let binding: readonly [Value<boolean>, (value: boolean) => unknown] | null = null;
  let dismissOnBackdrop = true;
  let onDismissed: (() => unknown) | null = null;
  let open = false;
  let opener: Element | null = null;
  let leaving: ReturnType<typeof setTimeout> | null = null;
  /** What a closing action runs once the dialog has closed (`DialogContext.close(cb)`). */
  let afterExit: (() => unknown)[] = [];
  /** The action that asks for the initial focus (`DialogAction.initialFocus`). */
  let initial: HTMLElement | null = null;
  const dismiss = () => binding?.[1](false);
  const layer: Layer = { root, panel, dismiss };

  const show = () => {
    if (leaving !== null) clearTimeout(leaving);
    leaving = null;
    root.classList.remove('bl-leaving');
    opener = doc().activeElement;
    mountSurface(root);
    openLayer(layer);
    body.scrollTop = 0;
    (initial ?? initialFocusWithin(panel)).focus({ preventScroll: true });
  };
  // A dismissal (the binding turned false): the layer closes, the card fades out, then
  // `onDismissed`, as Bloom's `DialogView` calls it.
  const hide = () => {
    closeLayer(layer);
    restoreFocus(opener, panel);
    opener = null;
    // Bloom's centred card fades out in 150 ms (`CENTER_FADE_OUT_DURATION`), taking no input
    // (inline, over the one `mountSurface` may have set).
    root.classList.add('bl-leaving');
    root.style.pointerEvents = 'none';
    leaving = setTimeout(() => {
      leaving = null;
      root.remove();
      onDismissed?.();
      // Then each closing action's own work, in the order they were pressed.
      const queued = afterExit;
      afterExit = [];
      for (const run of queued) {
        try {
          void run();
        } catch (error) {
          globalThis.console?.error('Dialog close callback error:', error);
        }
      }
    }, 150);
  };
  // The view going away is no dismissal: the layer and its root go, the page gets its inertness,
  // scroll and keys back, and `onDismissed` is not called (its binding never turned false).
  onCleanup(() => {
    if (leaving !== null) clearTimeout(leaving);
    leaving = null;
    if (open) {
      closeLayer(layer);
      restoreFocus(opener, panel);
      opener = null;
    }
    root.remove();
  });

  backdrop.addEventListener('click', () => {
    if (dismissOnBackdrop) dismiss();
  });
  // Its name follows the dialog's label (`dismissNamed`), else it is "Dismiss dialog"
  // (`dismissDialog`): a title does not name it, as on Bloom's web Dialog.
  let label: string | null = null;
  const named = () => {
    backdrop.setAttribute('aria-label', label ? `Dismiss ${label}` : 'Dismiss dialog');
  };
  named();

  // The header: the bar (its small title, faded in as the large one scrolls under it, and the
  // close button) over the body's large title.
  let bar: HTMLElement | null = null;
  const header = (config: Value<DialogHeader>) => {
    bar = el('div', 'bl-dialog-bar');
    const small = el('h2', 'bl-dialog-bar-title');
    small.id = `${id}-title`;
    // The close action (`DialogHeader`'s, through `HeaderActions`): an icon button in a group
    // whose material is a surface one level up from the panel's.
    const group = el('div', 'bl-dialog-actions bl-material bl-live');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'More actions');
    const close = el('button', 'bl-dialog-close');
    (close as HTMLButtonElement).type = 'button';
    group.appendChild(close);
    close.setAttribute('aria-label', 'Close');
    const glyph = el('span', 'bl-icon');
    glyph.setAttribute('aria-hidden', 'true');
    glyph.appendChild(svg(24, 24, CLOSE_PATH));
    close.appendChild(glyph);
    close.addEventListener('click', dismiss);
    bar.append(small, group);
    const large = el('div', 'bl-dialog-title-block');
    const heading = el('h1', 'bl-dialog-title');
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '1');
    small.setAttribute('role', 'heading');
    small.setAttribute('aria-level', '2');
    large.appendChild(heading);
    body.insertBefore(large, inner);
    panel.insertBefore(bar, body);
    panel.classList.add('bl-dialog-headed');
    bind(config, (c) => {
      const title = c?.title ?? '';
      small.textContent = title;
      heading.textContent = title;
      large.hidden = !title || c?.largeTitle === false;
      if (title) panel.setAttribute('aria-labelledby', small.id);
      else panel.removeAttribute('aria-labelledby');
    });
    // The collapse (`DialogHeader`): the bar's title fades in from 35% to 55% of the large one's
    // height scrolled, the bar's own paint with it.
    body.addEventListener(
      'scroll',
      () => {
        const h = heading.offsetHeight || 44;
        const t = Math.min(1, Math.max(0, (body.scrollTop - h * 0.35) / (h * 0.2)));
        bar?.style.setProperty('--bl-dialog-collapse', String(t));
      },
      { passive: true },
    );
  };

  /** A text of the dialog's chrome, made once, before `before` in the content. */
  const chrome = (
    tag: 'h2' | 'p',
    cls: string,
    elementId: string,
    before: globalThis.Node | null,
  ) => {
    const t = el(tag, cls);
    t.id = elementId;
    inner.insertBefore(t, before);
    return t;
  };
  // An action (`ActionButton`): Bloom's own Button, full width at `lg`, in its colour's recipe.
  // A press closes the dialog and runs the action once it has closed, unless the action says
  // otherwise (`shouldCloseOnPress: false`), when it runs at once. A loading one takes no press.
  const actionButton = (action: DialogButton): BloomElement => {
    const button = Button(Text(action.label));
    const [style, tone] = ACTION_APPEARANCE[action.color ?? 'default'] ?? ['solid', 'accent'];
    button.$own?.size?.('lg' as never);
    button.$own?.style?.(style as never);
    button.$own?.tint?.(tone as never);
    button.classList.add('bl-dialog-action');
    button.setAttribute('aria-label', action.label);
    if (action.testID) button.setAttribute('data-testid', action.testID);
    if (action.disabled) (button as HTMLButtonElement).disabled = true;
    if (action.loading) button.$own?.loading?.(true as never);
    if (action.initialFocus) initial = button;
    button.addEventListener('click', () => {
      if (action.loading || (button as HTMLButtonElement).disabled) return;
      if (action.shouldCloseOnPress === false) {
        void action.onPress?.();
        return;
      }
      if (action.onPress) afterExit.push(action.onPress);
      dismiss();
    });
    return button;
  };

  return own(anchor, {
    presented: (b: readonly [Value<boolean>, (value: boolean) => unknown]) => {
      binding = b;
      bind(b[0], (v) => {
        if (!!v === open) return;
        open = !!v;
        if (open) show();
        else hide();
      });
    },
    header,
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        label = l ?? null;
        if (l == null) panel.removeAttribute('aria-label');
        else panel.setAttribute('aria-label', l);
        named();
      }),
    frame: (v: Value<{ readonly width?: string | number; readonly maxWidth?: string | number }>) =>
      bind(v, (f) => {
        const len = (x: string | number | undefined) =>
          x === undefined ? '' : typeof x === 'number' || /^\d+(\.\d+)?$/.test(x) ? `${x}px` : x;
        const width = len(f?.width);
        if (width) panel.style.setProperty('--bl-dialog-width', width);
        else panel.style.removeProperty('--bl-dialog-width');
        panel.style.setProperty('--bl-dialog-max-width', len(f?.maxWidth) || '480px');
      }),
    padding: (v: Value<string | number>) =>
      bind(v, (p) => {
        const px = typeof p === 'number' ? p : Number(space[p] ?? p);
        panel.style.setProperty('--bl-dialog-padding', `${px}px`);
      }),
    dismissOnBackdrop: (v: Value<boolean> = true) =>
      bind(v, (d) => {
        dismissOnBackdrop = d !== false;
        (backdrop as HTMLButtonElement).disabled = !dismissOnBackdrop;
      }),
    onDismissed: (fn: () => unknown) => {
      onDismissed = fn;
    },
    // `DialogContent`'s declarative chrome: the title and the message over the content, the
    // action row under it.
    title: (v: Value<string | null | undefined>) => {
      const t = chrome('h2', 'bl-dialog-chrome-title', `${id}-heading`, inner.firstChild);
      bind(v, (text) => {
        t.textContent = text ?? '';
        t.hidden = !text;
        panel.classList.toggle('bl-dialog-titled', !!text);
        if (text && !panel.hasAttribute('aria-labelledby'))
          panel.setAttribute('aria-labelledby', t.id);
      });
    },
    message: (v: Value<string | null | undefined>) => {
      const title = inner.querySelector(':scope > .bl-dialog-chrome-title');
      const m = chrome(
        'p',
        'bl-dialog-message',
        `${id}-message`,
        title?.nextSibling ?? inner.firstChild,
      );
      bind(v, (text) => {
        m.textContent = text ?? '';
        m.hidden = !text;
        if (text) panel.setAttribute('aria-describedby', m.id);
        else panel.removeAttribute('aria-describedby');
      });
    },
    buttons: (v: Value<readonly DialogButton[] | null | undefined>) => {
      const row = el('div', 'bl-dialog-actions-row');
      inner.appendChild(row);
      bind(v, (buttons) => {
        row.replaceChildren();
        initial = null;
        for (const action of buttons ?? []) row.appendChild(actionButton(action));
        row.hidden = !buttons || buttons.length === 0;
      });
    },
  });
}
