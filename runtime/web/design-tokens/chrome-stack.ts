/**
 * The top chrome stack's fill (ADR 0020; owner, 2026-12-14: "one top chrome stack, its fill follows what lies beneath").
 *
 * A screen's top toolbar floats over its content: transparent at rest, its edge (the gradient of the surface) arriving with the page's scroll
 * (`top-edge-scroll.ts`). A view pinned under it (a list's pinned row: a feed's tab strip) is a member of the same stack, and the stack is filled exactly
 * when scrolled content lies beneath it: at rest, with the strip resting at the toolbar's foot, nothing is under either, so both are transparent; once
 * content goes up under the strip, the toolbar and the strip take the surface together, over `STACK_RAMP`, and read as one block whose foot (the strip's own
 * line) is its only edge; a bar's own hairline (`bar`, `navigation`) gives way to it. The derivation is `chromeStackState` (`src/chrome-stack-model.ts`,
 * the one Kotlin and Swift run on the same cases); this is the same ramp on the compositor, so a fling never gets ahead of it.
 *
 * - The live member's mark (`src/chrome-stack.ts` names it: the first member that draws, never a kept tab behind the one in front nor a folded strip) is the
 *   subject of a view timeline, measured against the scroller the member sticks in, its start edge inset to `STACK_RAMP` above the toolbar's foot
 *   (`--bl-chrome-top`). Its `cover` range ends where the mark crosses that inset edge: the range from `STACK_RAMP` before that end to the end is the
 *   member's flow place going from the toolbar's foot (at rest: 0) to `STACK_RAMP` above it (1).
 * - The timeline's name is the same for every screen and its scope is the screen (`timeline-scope` on `.bl-top-toolbar-screen[data-dock]`, which the runtime
 *   sets while a member is live), so two panels of a Deck never share one.
 * - The toolbar's fill (its `::after`), its edge (its `::before`), a bar's hairline and the live member's own fill run on that one range: at every frame the
 *   fill is `stuck` and the edge `covered × (1 − stuck)`. Only opacity and colour move. The scroll-linked change is no motion by time: reduced motion leaves it.
 *
 * A browser without scroll timelines (Firefox, still) keeps an observer of the live mark (`data-stuck` on the screen); the fill comes in at once and leaves
 * over `STACK_FALLBACK_DURATION` (none under reduced motion).
 */

import { STACK_RAMP } from '../src/chrome-stack-model';

export { STACK_RAMP };

/** Without scroll timelines: how long the fill takes to leave when the content goes back out from under the member, in ms. It comes in at once. */
export const STACK_FALLBACK_DURATION = 150;

/** The timeline of the live member; its scope is the screen. */
export const STACK_TIMELINE = '--bl-dock';

/** What the browser needs for the scroll-linked stack: view timelines, their scope, their inset and the named range. */
export const SCROLL_LINKED = `(animation-timeline: view()) and (timeline-scope: ${STACK_TIMELINE}) and (view-timeline-inset: 0px) and (animation-range: exit)`;

/** What the toolbar's own fill and edge leave alone: the app's own view (`content`) and an explicitly clear edge. */
const TOOLBAR = ':not([data-presentation="content"],[data-scroll-edge="none"])';

/** Where a pinned member holds, as its own `top` says (`modifiers.ts`'s `.sticky`, the list's pinned row): the toolbar's foot, else the frame's gap. */
export const PINNED_TOP = 'var(--bl-chrome-top,var(--bl-frame-top,0px))';

/** The surface a member paints (`surfaceFill`). */
const SURFACE = 'var(--bloom-surface-raised,var(--bloom-surface,var(--background)))';
const INSET = '.bl-top-toolbar-screen[data-dock]:not([data-top-toolbar-placement="overlay"])';

/** The range: the member's flow place at the toolbar's foot (rest) to `STACK_RAMP` above it. The mark has no height, so its `cover` range ends where it crosses the inset edge. */
const STACK_RANGE = `cover calc(100% - ${STACK_RAMP}px) cover 100%`;
const FILL = `.bl-top-toolbar${TOOLBAR}::after`;
const EDGE = `.bl-top-toolbar${TOOLBAR}::before`;
/** A bar's own hairline (`nodes.css`: its `border-bottom`). */
const HAIRLINE = '.bl-top-toolbar:is([data-presentation="bar"],[data-presentation="navigation"])';
/** The title of a toolbar that reveals it as the stack fills (`titleReveal(.onDock)`: a profile's name by Back). */
const TITLE = '.bl-top-toolbar[data-title-reveal="onDock"] .bl-top-toolbar-title';
/** The live member: what sticks after the live mark (`data-stack-live`, `src/chrome-stack.ts`). */
const MEMBER = '.bl-top-toolbar-viewport [data-sticky][data-stack-live]';

/** A screen with a live member: the only one whose chrome is linked to the timeline. */
const LINKED = '.bl-top-toolbar-screen[data-dock]';
/** Without timelines: the screen whose live member has content beneath it. */
const STUCK = '.bl-top-toolbar-screen[data-dock][data-stuck]';

/** How far the stack is filled when the live member's flow place is `distance` px below the toolbar's foot (negative once content is under it): `chromeStackState`'s `stuck`. */
export function stackStuck(distance: number): number {
  return Math.min(1, Math.max(0, -distance / STACK_RAMP));
}

/**
 * The rules of the stack (the stylesheet keeps them for a page whose runtime holds `bl-dock-mark`, the tag of a member's mark). The mark is the member's own sibling,
 * with no height (no room, no gap, nothing for the page's scroll) and as wide as the member. The fill is the toolbar's own box, from the window's top (or the panel's)
 * to the toolbar's foot, behind the controls, transparent until the stack fills.
 */
export function chromeStackRules(): string {
  return [
    `.bl-dock-mark{display:block;flex:none;height:0;pointer-events:none}`,
    `${FILL}{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-color:${SURFACE};opacity:0}`,
    // The live member is transparent at rest: it paints the surface as the stack fills.
    `${MEMBER}{background-color:transparent}`,
    // The visible, inset strip and toolbar share a tint even before scrolling.
    // The same timeline takes both to the opaque level when the strip pins.
    `${INSET}>${FILL}{opacity:0.65}`,
    `${INSET} ${MEMBER}{background-color:color-mix(in srgb,${SURFACE} 65%,transparent)}`,
    // A list can put content between the toolbar and its first pinned row.
    // Carry the group through that content while the row is visible.
    `${INSET} [data-stack-prefix]{background-color:color-mix(in srgb,${SURFACE} 65%,transparent)}`,
    `@supports ${SCROLL_LINKED}{`,
    `${LINKED}{timeline-scope:${STACK_TIMELINE}}`,
    `.bl-dock-mark{view-timeline-inset:max(0px,calc(${PINNED_TOP} - ${STACK_RAMP}px)) 0px}`,
    '@keyframes bl-stack-in{to{opacity:1}}',
    '@keyframes bl-stack-out{to{opacity:0}}',
    `@keyframes bl-stack-fill{to{background-color:${SURFACE}}}`,
    '@keyframes bl-stack-hairline{to{border-bottom-color:transparent}}',
    `${LINKED}>${FILL}{animation:bl-stack-in linear both;animation-timeline:${STACK_TIMELINE};animation-range:${STACK_RANGE}}`,
    `${LINKED}>${EDGE}{animation:bl-stack-out linear both;animation-timeline:${STACK_TIMELINE};animation-range:${STACK_RANGE}}`,
    `${LINKED}>${HAIRLINE}{animation:bl-stack-hairline linear both;animation-timeline:${STACK_TIMELINE};animation-range:${STACK_RANGE}}`,
    `${LINKED} ${MEMBER}{animation:bl-stack-fill linear both;animation-timeline:${STACK_TIMELINE};animation-range:${STACK_RANGE}}`,
    // The title is revealed by the same `stuck`, in a screen that has a member to fill with (a screen with nothing pinned keeps its title).
    `${LINKED}>${TITLE}{opacity:0;animation:bl-stack-in linear both;animation-timeline:${STACK_TIMELINE};animation-range:${STACK_RANGE}}`,
    '}',
    // No scroll timelines: the observer's state (`src/chrome-stack.ts`).
    `@supports not (${SCROLL_LINKED}){`,
    `${LINKED}>${TITLE}{opacity:0}`,
    `@media (prefers-reduced-motion:no-preference){${FILL},${EDGE},${MEMBER},${LINKED}>${TITLE}{transition:opacity ${STACK_FALLBACK_DURATION}ms ease-out,background-color ${STACK_FALLBACK_DURATION}ms ease-out}}`,
    `${STUCK}>${FILL}{opacity:1;transition:none}`,
    `${STUCK}>${EDGE}{opacity:0;transition:none}`,
    `${STUCK}>${HAIRLINE}{border-bottom-color:transparent}`,
    `${STUCK} ${MEMBER}{background-color:${SURFACE};transition:none}`,
    `${STUCK}>${TITLE}{opacity:1;transition:none}`,
    '}',
    '',
  ].join('\n');
}
