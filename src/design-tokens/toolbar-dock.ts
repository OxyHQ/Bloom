import { TOP_EDGE_TIMELINE } from './top-edge-scroll';

/**
 * A top toolbar that docks with the row pinned under it (owner rule, 2026-12: "if there are tabs, it makes sense that the
 * header stops being transparent when it joins the sticky tabs").
 *
 * A screen's top toolbar floats over its content: transparent, with the edge effect (blur and fade) under it. A screen can pin a row
 * under it (`VirtualList.stickyIndices([0])`, a profile's tab strip; `.sticky(.top)`), and that row paints the surface fill so the
 * rows pass under it. Once the row is held under the toolbar, the toolbar is the SAME surface as the row: its fill is the surface
 * fill and the edge effect is gone, so the toolbar and the row read as one block, whose foot (the row's own edge) is the only
 * edge. Before the row reaches the toolbar the toolbar keeps its transparent look.
 *
 * The original is Bloom's `ToolbarDockProvider` (`layout/toolbar-dock.tsx`): the toolbar's scrim is `1 - progress`, its docked
 * fill (the surface fill) is `progress`, and `progress` runs 0 to 1 over the last 12 before the row is pinned, linked to the scroll
 * with no time in it. Mention's own search did the same by hand (`TAB_DOCK_FADE_DISTANCE`). The Kotlin runtime does it from the list's
 * state, per frame (`LazyVirtualList`, `ScreenScroll.docked`: 12dp). The DOM does it with a scroll-driven animation, so the fill
 * runs with the scroll on the compositor and a fling cannot get ahead of it: there is no state, no callback and no transition between the
 * scroll and the pixels, in either direction.
 *
 * ONE rule set for every host. A screen is the same in the document, in a Deck's panel, in the compact pane and in a sheet; the host
 * says where its scroller is and where its toolbar ends, and nothing here forks on it:
 * - the pinned row's mark is the subject of a view timeline, measured against the row's own nearest scroll container (the one the row
 *   sticks in, whatever the host makes it: the window, a panel's column) with its start edge inset by `--bl-chrome-top`, the
 *   toolbar's foot in that scrollport's coordinates (the host's variable, `nodes.css`);
 * - the timeline's name is the same for every screen and its scope is the screen (`timeline-scope` on `.bl-top-toolbar-screen[data-dock]`), so two
 *   panels of a Deck, each a screen, never share one; only the first mark a screen has is named (`dom/dock.ts`), since a name two marks of
 *   a scope took would resolve to no timeline;
 * - the toolbar's fill (its `::after`) and its edge effect (its `::before`) are animated by that timeline over the same range, the mark's
 *   own height (`TOOLBAR_DOCK_LEAD`), so at every frame the fill is `p` and the edge effect `1 - p`: never both, never neither. Only opacity
 *   moves, which the compositor does without the main thread.
 * The scroll-linked change is no motion by time, so reduced motion leaves it as it is.
 *
 * A browser without scroll timelines (Firefox, still) keeps the observer: the mark crosses the top of the scroller and the browser says
 * so (`data-docked` on the row), the toolbar's layers follow it. It can only be as good as a callback: the lead is longer
 * (`TOOLBAR_DOCK_FALLBACK_LEAD`) so it flips before the row arrives, the fill comes in at once and leaves over `TOOLBAR_DOCK_DURATION`
 * (none under reduced motion). A fast fling can still show a frame behind a toolbar that has not flipped yet there: only a timeline fixes that.
 */

/** Where the toolbar starts to dock: this far (px) before the row is held under it, the range of the scroll-linked change. Bloom's `TAB_DOCK_FADE_DISTANCE`, Kotlin's `12.dp`. */
export const TOOLBAR_DOCK_LEAD = 12;

/** Without scroll timelines: where the toolbar flips, before the row is held under it (the observer answers a frame or two late). */
export const TOOLBAR_DOCK_FALLBACK_LEAD = 24;

/** Without scroll timelines: how long the fill takes to leave when the row is released, in ms (the motion of a screen's own fade-in). It comes in at once. */
export const TOOLBAR_DOCK_DURATION = 150;

/** The timeline the screen's toolbar is linked to; its scope is the screen. */
export const TOOLBAR_DOCK_TIMELINE = '--bl-dock';

/** What the browser needs for the scroll-linked change: view timelines, their scope, their inset and the named range. */
export const SCROLL_LINKED = `(animation-timeline: view()) and (timeline-scope: ${TOOLBAR_DOCK_TIMELINE}) and (view-timeline-inset: 0px) and (animation-range: exit)`;

/** What the rules below leave alone: a bar that is opaque already (`bar`, `navigation`) and one that is the app's own view (`content`). */
const FLOATING =
  ':not([data-presentation="bar"],[data-presentation="navigation"],[data-presentation="content"])';

/** The screen whose content holds a docked row (the fallback's state). A screen inside it (a view that wraps another's) is covered too: only the toolbar that is drawn shows. */
const DOCKED = '.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-docked])';

/** Where a pinned row holds, as the row's own `top` says (`modifiers.ts`'s `.sticky`, the list's pinned row): the chrome's foot, else the frame's gap. */
export const PINNED_TOP = 'var(--bl-chrome-top,var(--bl-frame-top,0px))';

/** The surface a pinned row paints (`surfaceFill`). */
const SURFACE = 'var(--bloom-surface,var(--background))';

/** The range of the change: the lead before the mark crosses the scrollport's start (the toolbar's foot), to the moment it does. A mark with no height has no `exit` range (the browser answers the end of it for the whole scroll, measured on the Pixel): its `cover` range ends where it crosses, and the lead is the offset from that end. */
const DOCK_RANGE = `cover calc(100% - ${TOOLBAR_DOCK_LEAD}px) cover 100%`;
const FILL = `.bl-top-toolbar${FLOATING}::after`;
/** The title of a toolbar that reveals it on the dock (`titleReveal(.onDock)`: a profile's name by Back): hidden at rest, and there as the toolbar fuses with the row, on the same timeline. */
const TITLE = '.bl-top-toolbar[data-title-reveal="onDock"] .bl-top-toolbar-title';
const EDGE = `.bl-top-toolbar${FLOATING}::before`;

/**
 * A screen that has a timeline (`data-dock`, set by the runtime on the screen whose content holds a named mark): the only screen whose toolbar is linked to one. A toolbar of a
 * screen with nothing pinned (or one whose name nothing resolves) has no animation at all, so what it draws is the base style, the screen at rest, whatever a browser does
 * with an animation on a timeline that does not exist.
 */
const LINKED = '.bl-top-toolbar-screen[data-dock]';

/**
 * What a row's dock is at `distance` from the toolbar's foot (the row's top less the foot, in the scrollport the row sticks in): 0 where it is `TOOLBAR_DOCK_LEAD` or more
 * below, 1 where it is held. The timeline's range is exactly this (the mark's own height); Kotlin's `(ramp - at.offset) / ramp` is the same line. A row that is the
 * list's first, resting at the toolbar's foot, has distance 0: it is docked at rest, as the original's `ToolbarDockProvider` is (its progress is 1 there too).
 */
export function dockProgress(distance: number): number {
  return Math.min(1, Math.max(0, (TOOLBAR_DOCK_LEAD - distance) / TOOLBAR_DOCK_LEAD));
}

/**
 * The rules of the dock (the stylesheet keeps them for a page whose runtime holds `bl-dock-mark`, the tag it gives the mark). The mark is the row's own child, out of its
 * flow (no room, no gap, nothing for the page's scroll) and as wide as the row. The fill is the toolbar's own box, from the window's top (or the panel's) to the toolbar's
 * foot, behind the controls, transparent until the dock moves it.
 */
export function toolbarDockRules(): string {
  return [
    // The mark sits in the flow just before the row's content, with no height and so no room: it is where the content is before it is held, and it scrolls away. It is never inside what
    // sticks: a view timeline sees a sticky box's descendant stay put, and its range then runs to the end of the list. The lead (`TOOLBAR_DOCK_LEAD`) is in the animation's range.
    `.bl-dock-mark{display:block;flex:none;height:0;pointer-events:none}`,
    `${FILL}{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-color:${SURFACE};opacity:0}`,
    // Scroll timelines: the mark is the row's `TOOLBAR_DOCK_LEAD` above its top, and the scrollport the timeline measures starts at the toolbar's foot (the `view-timeline-inset`), so the mark's
    // exit (its top at that edge to its foot there) is the row's last `TOOLBAR_DOCK_LEAD` before it holds. Both layers take that one range.
    `@supports ${SCROLL_LINKED}{`,
    // One property holds every name the screen scopes: the dock's and the edge's (`top-edge-scroll.ts`), which every toolbar screen scopes.
    `${LINKED}{timeline-scope:${TOOLBAR_DOCK_TIMELINE},${TOP_EDGE_TIMELINE}}`,
    `.bl-dock-mark{view-timeline-inset:${PINNED_TOP} 0px}`,
    '@keyframes bl-dock-in{to{opacity:1}}',
    '@keyframes bl-dock-out{to{opacity:0}}',
    `${LINKED}>${FILL}{animation:bl-dock-in linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:${DOCK_RANGE}}`,
    `${LINKED}>${EDGE}{animation:bl-dock-out linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:${DOCK_RANGE}}`,
    // The title is revealed by the same `p`, in a screen that has a row to dock with (a screen with nothing pinned keeps its title: it has nothing to wait for).
    `${LINKED}>${TITLE}{opacity:0;animation:bl-dock-in linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:${DOCK_RANGE}}`,
    '}',
    // No scroll timelines: the observer's state (`dock.ts`): the mark is the same one, and the screen's toolbar follows the row's `data-docked`.
    `@supports not (${SCROLL_LINKED}){`,
    `.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-pinned])>${TITLE}{opacity:0}`,
    `@media (prefers-reduced-motion:no-preference){${FILL},${EDGE},.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-pinned])>${TITLE}{transition:opacity ${TOOLBAR_DOCK_DURATION}ms ease-out}}`,
    `${DOCKED}>${FILL}{opacity:1;transition:none}`,
    `${DOCKED}>${EDGE}{opacity:0;transition:none}`,
    `${DOCKED}>${TITLE}{opacity:1;transition:none}`,
    '}',
    '',
  ].join('\n');
}
