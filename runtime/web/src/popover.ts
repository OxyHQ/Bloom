// `.popover($open, Popover { … })` on the DOM (ADR 0004): a panel anchored on the view the modifier is chained on, presented while the
// binding holds, without React.
//
// ```swift
// TextEditor($text, "What's new?")
//   .popover($suggesting, Popover {
//     for user in users { Text(user.name) }
//   }.side(.top).sideOffset(.xs))
// ```
//
// - **Presented by its binding.** The binding alone opens and closes it; a press of the view it hangs from does neither (the view is
//   where its owner works: a text a suggestion list is shown over). A press outside the panel and Escape write the binding `false`.
// - **Placement** (`floating.ts`'s anchored presentation): on `.side` of the view (`bottom` unless it says `top`), aligned to its start,
//   centre or end (`.side(.top, .end)`, which may change while it is shown: it is placed again), `.sideOffset` away from it (4 by
//   default) and shifted `.alignOffset` along it; flipped to the other side when it does not fit there, clamped 8px inside the viewport,
//   as wide as its content (SwiftUI's popover; at most the viewport less 8px each side) unless `.frame` gives it a width: points of its
//   own, or `.frame(width: .full)`, as wide as the view (a select's list under its field), and placed again once a frame while anything
//   scrolls or the viewport changes. A panel over its view hangs from its bottom edge,
//   so one whose rows change grows away from it.
// - **Focus stays where it is.** Opening takes no focus, Tab goes on as it would, and a press on the panel's rows does not move focus out
//   of the text field that has it (the press's default is prevented, except on a field inside the panel): the keyboard stays up and the
//   person keeps typing. Nothing is laid over the page: the page keeps its scroll and its presses.
// - **Stacking**: the menus' surface (`bl-floating`, the menu palette's material), in a modal's layer inside one, a ranked surface outside.
// - The content is built with the view (a `Popover` is a descriptor, like `BottomSheet`), kept while it is closed, and shown each time it opens.

import { glass } from './glass';
import { bind, type Child, el, insert, type Node } from './core';
import { type Floating, openFloating } from './floating';
import { ownCall } from './environment';
import { m$frame, space } from './modifiers';
import { type BloomElement, own } from './nodes';
import { onCleanup, type Value, $v } from './reactive';

/** `DEFAULT_SIDE_OFFSET`: the gap between the view and its popover. */
const SIDE_OFFSET = 4;

interface PopoverBody {
  readonly content: HTMLElement;
  side: 'top' | 'bottom';
  align: 'start' | 'center' | 'end';
  sideOffset: number;
  alignOffset: number;
  label?: string;
  testID?: string;
  frame?: readonly [Value<unknown>, Value<string | number> | undefined];
  /** Places the shown panel again: its side, alignment or offsets changed while it is open. */
  moved?: () => void;
}
const bodies = new WeakMap<BloomElement, PopoverBody>();

/** A length token or number as points (`xs`, `-sm`, `"6"`, 6); `fallback` for anything else. */
function points(v: unknown, fallback: number): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v !== 'string') return fallback;
  const negative = v.startsWith('-');
  const parsed = parseFloat(space(negative ? v.slice(1) : v) ?? '');
  if (!Number.isFinite(parsed)) return fallback;
  return negative ? -parsed : parsed;
}

/** `Popover(...content)`: what `.popover` presents. Outside a popover its template paints nothing. */
export function Popover(...children: Child[]): BloomElement {
  const node: BloomElement = el('template');
  const content = el('div', 'bl-popover-content');
  insert(content, children);
  const body: PopoverBody = {
    content,
    side: 'bottom',
    align: 'start',
    sideOffset: SIDE_OFFSET,
    alignOffset: 0,
  };
  bodies.set(node, body);
  return own(node, {
    side: (side: Value<string>, align?: Value<string>) => {
      bind(side, (s) => {
        body.side = s === 'top' ? 'top' : 'bottom';
        body.moved?.();
      });
      if (align !== undefined)
        bind(align, (a) => {
          body.align =
            a === 'end' || a === 'trailing' ? 'end' : a === 'center' ? 'center' : 'start';
          body.moved?.();
        });
    },
    sideOffset: (v: Value<string | number>) =>
      bind(v, (o) => {
        body.sideOffset = points(o, SIDE_OFFSET);
        body.moved?.();
      }),
    alignOffset: (v: Value<string | number>) =>
      bind(v, (o) => {
        body.alignOffset = points(o, 0);
        body.moved?.();
      }),
    label: (v: Value<string | null | undefined>) =>
      bind(v, (l) => {
        body.label = l ?? undefined;
      }),
    testID: (v: Value<string>) =>
      bind(v, (t) => {
        body.testID = t;
      }),
    frame: (a: Value<unknown>, b?: Value<string | number>) => {
      body.frame = [a, b];
    },
  });
}

/** An own modifier of `Popover` (the spec lists them on the node), applied where the node takes it. */
function popoverModifier(name: string) {
  return (node: Node, ...args: unknown[]): Node => {
    if (node instanceof HTMLElement) ownCall(node as BloomElement, name, args);
    return node;
  };
}
export const m$sideOffset = /* @__PURE__ */ popoverModifier('sideOffset');
export const m$alignOffset = /* @__PURE__ */ popoverModifier('alignOffset');

/** `.popover($open, Popover { … })`: while the binding holds, the popover is presented against the view. */
export function m$popover(
  node: Node,
  presented: readonly [Value<boolean>, (open: boolean) => unknown] | Value<boolean>,
  popover: Node,
): Node {
  const anchor = node instanceof HTMLElement ? node : null;
  const body = popover instanceof HTMLElement ? bodies.get(popover as BloomElement) : undefined;
  if (!anchor || !body) return node;
  const [open, write] = Array.isArray(presented)
    ? (presented as readonly [Value<boolean>, (open: boolean) => unknown])
    : [presented as Value<boolean>, undefined];
  const panel = el('div', 'bl-floating bl-popover bl-surface');
  glass(panel, true, 'overlay');
  panel.setAttribute('role', 'dialog');
  panel.appendChild(body.content);
  // A press on the panel keeps focus where it is (the text field typing under it); a field of the panel's own takes it.
  panel.addEventListener('mousedown', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target?.closest?.('input, textarea, select, [contenteditable="true"]'))
      event.preventDefault();
  });
  // `.frame(width: .full)` is the view's width, which placement gives it; any other frame is the panel's own.
  const viewWide = body.frame !== undefined && isViewWide($v(body.frame[0]));
  if (body.frame && !viewWide) m$frame(panel, body.frame[0] as Value<string>, body.frame[1]);
  else if (body.frame && viewWide) {
    // Its other lengths (`.frame(width: .full, minHeight: 120)`) are still its own.
    const frame = $v(body.frame[0]);
    const { width: _view, ...rest } =
      typeof frame === 'object' && frame !== null ? (frame as Record<string, unknown>) : {};
    if (Object.keys(rest).length > 0)
      m$frame(panel, rest as unknown as Value<string>, body.frame[1]);
  }
  let floating: Floating | null = null;
  const dismiss = () => {
    if (write) void write(false);
    else retract();
  };
  const present = () => {
    if (floating || !anchor.isConnected) return;
    if (body.label !== undefined) panel.setAttribute('aria-label', body.label);
    else panel.removeAttribute('aria-label');
    if (body.testID !== undefined) panel.setAttribute('data-testid', body.testID);
    floating = openFloating({
      anchor,
      trigger: anchor,
      panel,
      minWidth: 0,
      // Read at each placing, so a side or an alignment that changes while it is shown (a search bar's panel moving under the
      // segment opened next) places it there, and one that changes in the same update as its binding is never a step behind.
      anchored: {
        get side() {
          return body.side;
        },
        get align() {
          return body.align;
        },
        get offset() {
          return body.sideOffset;
        },
        get alignOffset() {
          return body.alignOffset;
        },
        matchWidth: viewWide,
      },
      dismiss,
      closeWithOwner: dismiss,
    });
  };
  const retract = () => {
    floating?.close();
    floating = null;
  };
  body.moved = () => floating?.place();
  bind(open, (wanted) => (wanted ? present() : retract()));
  // Its rows changed (a new query's suggestions): it is placed again, still against its side.
  const resize =
    typeof ResizeObserver === 'function' ? new ResizeObserver(() => floating?.place()) : null;
  resize?.observe(body.content);
  // The view going away takes it down (the binding is left as it is).
  onCleanup(() => {
    resize?.disconnect();
    retract();
  });
  return node;
}

/** `.frame(width: .full)` (or `.frame(.full)`): the popover as wide as the view it hangs from. */
function isViewWide(frame: unknown): boolean {
  if (frame === 'full') return true;
  return (
    typeof frame === 'object' &&
    frame !== null &&
    (frame as Record<string, unknown>).width === 'full'
  );
}
