// The top chrome stack (ADR 0020): ONE model of what is at the top of a screen, the same on the web, Android and iOS. Its members are the screen's top
// toolbar (with what is inside its box: its accessory row, its search field, a pull's stretch) and every view that sticks under it (a list's pinned row:
// a feed's tab strip, folded or not), and the views declared as top content between them (`.floatingContentAnchor()`: Home's "What's new?" composer).
// From live inputs (never a snapshot kept from before) it derives one state, and every piece of the chrome reads that state and nothing else:
//
// - which pinned member is live: the first one that is shown (in the tab in front, not folded by its `Collapsible`, not 0 high);
// - how far scrolled content lies beneath the stack (`stuck`, 0 at rest to 1 once `STACK_RAMP` of content has gone under the live member; `covered`, the
//   toolbar alone, over `STACK_EDGE_SCROLL` of the page's scroll);
// - the fill of the toolbar and of the live member (filled exactly when scrolled content lies beneath, transparent at rest), the toolbar's edge and a
//   bar's own hairline;
// - the stack's live height (where the content under it starts to show: the floating line of an "N new posts" pill, a focused row's place, the floating
//   chips' top safe area).
//
// This file is that derivation, pure (no DOM): the web's stylesheet runs the same ramps on the compositor (`design-tokens/chrome-stack.ts`), the runtime
// feeds this with what CSS cannot know (`chrome-stack.ts`), and Kotlin's `chromeStackState` and Swift's `bloomChromeStackState` are the same function,
// held to the same cases (`runtime/conformance/chrome-stack.cases`).

/** How much content goes under the live member before the stack is whole filled, px (Bloom's `TAB_DOCK_FADE_DISTANCE`, Kotlin's 12.dp). */
export const STACK_RAMP = 12;
/** How much the page scrolls before a lone toolbar's edge is whole, px. Independent of title reveal and docking. */
export const STACK_EDGE_SCROLL = 72;
/** A cover reveals the same reading gradient as a list. A pinned row owns its solid fill. */
export const TOOLBAR_EDGE_ALPHA = 0.65;
export function toolbarEdgeCoverage(offset: number): number {
  return TOOLBAR_EDGE_ALPHA * clamp01(offset / STACK_EDGE_SCROLL);
}

/** The same support condition selects the CSS timeline or its scroll fallback. */
export const EDGE_SCROLL_LINKED = `(animation-timeline: scroll()) and (animation-range: 0px ${STACK_EDGE_SCROLL}px)`;

/** The toolbar's presentation as the stack reads it: `floating` (transparent over the content), `bar` (`bar`, `navigation`), `content` (the app's own view), `none`. */
export type StackToolbar = 'floating' | 'bar' | 'content' | 'none';
/** The toolbar's `.scrollEdge`: `auto` arrives with the scroll, `always` is there at rest, `soft` and `none` draw no edge of the toolbar's own. */
export type StackEdge = 'auto' | 'inset' | 'always' | 'soft' | 'none';

/** A view of the stack under the toolbar: a pinned row (or top content), where it is and whether it draws anything. */
export interface StackMember {
  /** Its top in the flow, from the toolbar's foot (px): where it is before it is held, so less than 0 once content has gone up under it. None: not laid out (scrolled away, or not built). */
  readonly flow: number | null;
  /** Its height (px). */
  readonly height: number;
  /** Shown: in the page, in the tab in front, in a layer that is drawn. */
  readonly shown: boolean;
  /** Folded away by the `Collapsible` it is (Home's strip under the logo's tap). */
  readonly folded?: boolean;
}

export interface StackInput {
  readonly toolbar: StackToolbar;
  readonly edge: StackEdge;
  /** The toolbar's foot from the screen's top (px): its inset, its row, its accessory and its search, and a pull's stretch. */
  readonly foot: number;
  /** How far the screen's live scroller has scrolled from its top (px; an overscroll counts as 0). */
  readonly offset: number;
  /** The views pinned under the toolbar, in the order of the page. */
  readonly members: readonly StackMember[];
  /** The views declared as top content (`.floatingContentAnchor()`), in the order of the page. */
  readonly content?: readonly StackMember[];
}

export interface StackState {
  /** The live pinned member's index among `members`, -1 when none is shown. */
  readonly live: number;
  /** 0 at rest to 1 once `STACK_RAMP` of content lies beneath the live member. */
  readonly stuck: number;
  /** The toolbar's opaque fill (its `::after` on the web), 0 to 1. */
  readonly fill: number;
  /** The toolbar's own edge (the gradient of the surface), 0 to 1. */
  readonly edge: number;
  /** The live member's own fill (the surface it paints), 0 to 1: the toolbar's fill and the member's are the same, so the stack reads as one block. */
  readonly memberFill: number;
  /** A bar's own hairline at its foot (`bar`, `navigation`): it gives way to the stack's foot (the live member's own line) as the member is held. */
  readonly hairline: number;
  /** The stack's live height from the screen's top (px): the toolbar's foot, and the live member's height while it is held at that foot. */
  readonly height: number;
  /** Where a floating view of the content hangs (an "N new posts" pill), from the toolbar's foot (px): under the live member wherever it is, under top content while it is on screen. */
  readonly line: number;
}

const clamp01 = (n: number) => (n <= 0 ? 0 : n >= 1 ? 1 : n);
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Whether a member draws anything: shown, not folded, not 0 high. */
export function memberDraws(m: StackMember): boolean {
  return m.shown && !m.folded && m.height > 0;
}

/** The stack's state for `input`. */
export function chromeStackState(input: StackInput): StackState {
  const live = input.members.findIndex(memberDraws);
  const member = live >= 0 ? input.members[live] : undefined;
  // Content beneath the live member: how far its flow place has gone up past the toolbar's foot. Not laid out (scrolled far away above): all of it.
  const under = member ? (member.flow === null ? STACK_RAMP : -member.flow) : 0;
  const stuck = member ? clamp01(under / STACK_RAMP) : 0;
  const offset = Math.max(0, input.offset);
  const covered =
    input.edge === 'inset' || input.edge === 'always'
      ? TOOLBAR_EDGE_ALPHA
      : input.edge === 'auto'
        ? toolbarEdgeCoverage(offset)
        : 0;
  const draws = (input.toolbar === 'bar' || input.toolbar === 'floating') && input.edge !== 'none';
  const fill = draws ? stuck : 0;
  // The fill already hides this layer by source-over compositing. Fading
  // both would let content flash through a fully covered title at half dock.
  const edge = draws && stuck < 1 ? covered : 0;
  const hairline = input.toolbar === 'bar' ? 1 - stuck : 0;
  // Held at the foot (or resting on it): the member is part of the stack's height.
  const held = member !== undefined && member.flow !== null && member.flow <= 0;
  const scrolledAway = member !== undefined && member.flow === null;
  const height = input.foot + (held || scrolledAway ? (member?.height ?? 0) : 0);
  // The floating line: under the live member where it is drawn (held at the foot once stuck), never above the foot; under the first top content on screen.
  const drawnTop = member ? Math.max(0, member.flow ?? 0) : null;
  let line = drawnTop === null ? 0 : Math.max(0, drawnTop + (member?.height ?? 0));
  const top = (input.content ?? []).find((c) => memberDraws(c) && c.flow !== null);
  if (top && top.flow !== null) line = Math.max(line, top.flow + top.height);
  return {
    live,
    stuck: round(stuck),
    fill: round(fill),
    edge: round(edge),
    memberFill: round(stuck),
    hairline: round(hairline),
    height: round(height),
    line: round(line),
  };
}
