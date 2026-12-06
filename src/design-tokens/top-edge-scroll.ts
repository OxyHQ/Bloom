import { PROGRESSIVE_EDGE_RADIUS } from './progressive-edge';

/**
 * A top toolbar's `auto` edge arrives with the scroll (owner report, 2026-12-07: "I go to a profile and the header is still semi-transparent",
 * with no scroll). The edge effect (the blur of what is under the toolbar, and the soft fade of the content) is for content that scrolls under the
 * toolbar; a screen whose first thing under it is a hero (a profile's banner, a photo) at rest is not content under a toolbar, and the toolbar there
 * is its buttons and nothing else. The original is the React kit's `scrim="auto"` (`TopToolbarBase`: the scrim is `interpolate(scrollY, [0, threshold], [0, 1])`,
 * `scrim="always"` is the one that "keeps the gradient visible at rest", `docs/top-toolbar.mdx`), whose threshold is `scrollThreshold`, 20 (`DEFAULT_THRESHOLD`),
 * and the language says the same of its value (`.scrollEdge(.auto)`: "fades in as it scrolls"). A toolbar that docks with a pinned row (a profile's tab strip) goes
 * on to hand the effect over to the row's surface (`toolbar-dock.ts`): at every frame the edge is what the scroll has brought in times what the dock has not taken.
 *
 * One number says how much of the effect there is, `--bl-edge-progress` (0 at rest, 1 from `TOP_EDGE_SCROLL` px of scroll on), and a scroll-driven animation moves it,
 * on the compositor's schedule, linked to the scroll with no time in it, in both directions. What reads it:
 * - the blur of the toolbar's own layer (`--bl-progressive-edge-radius`), 0 at rest, which is no blur;
 * - the soft fade of the content of an overlay screen on a touch screen (`nodes.css`, which scales each stop's cover by it).
 * `always` keeps the whole effect and `none` has none: neither is linked.
 *
 * ONE rule set for every host. The host says where the screen's scroller is; nothing here names a mode except the one the page's own rules already name:
 * - a screen whose scroller is an element (a Deck panel's column, the compact pane, a sheet) has its outermost scroller named (`scroll-timeline`), and the screen is
 *   the name's scope (`timeline-scope`, so two panels of a Deck never share a timeline); a screen with two outermost scrollers (a split) names a timeline that two
 *   elements took, which resolves to none, and draws the effect whole;
 * - a screen the document scrolls (`.bl-navigation-screens` in the document's mode) is linked to the root's scroll instead (`scroll(root)`), the only host that is
 *   not an element.
 * The timeline's range is the scroll offset, 0 to 20 px (`animation-range: 0px 20px`), as the original's. Where there are no scroll timelines (Firefox, still) there is
 * no animation, the number is its initial value, 1, and the effect is whole at rest as it was: nothing is hidden that the browser cannot bring back.
 */

/** The scroll over which the edge arrives, in px: the React kit's `scrollThreshold`, `DEFAULT_THRESHOLD`; Kotlin's `SCRIM_THRESHOLD`. */
export const TOP_EDGE_SCROLL = 20;

/** How much of the effect there is: 0 at rest, 1 once the page has scrolled `TOP_EDGE_SCROLL`. Not inherited (a number that moves with the scroll would restyle every row under the viewport): the toolbar and the viewport each run the animation and read their own. */
export const EDGE_PROGRESS = '--bl-edge-progress';

/** The timeline a screen's toolbar is linked to when the screen's scroller is an element; its scope is the screen. */
export const TOP_EDGE_TIMELINE = '--bl-edge';

/** What the browser needs for the scroll-linked edge: scroll timelines, their scope and a length range. */
export const EDGE_SCROLL_LINKED = `(animation-timeline: scroll()) and (timeline-scope: ${TOP_EDGE_TIMELINE}) and (animation-range: 0px ${TOP_EDGE_SCROLL}px)`;

/**
 * What the rules leave alone, as one list: the toolbars with an edge of their own (`always`, `none`, `soft` and `softToolbar` do not arrive with the scroll; one with no
 * `.scrollEdge` or `auto` does) and the ones that are opaque (`bar`, `navigation`) or the app's own view (`content`).
 */
const AUTO =
  ':not([data-scroll-edge="always"],[data-scroll-edge="none"],[data-scroll-edge="soft"],[data-scroll-edge="softToolbar"],[data-presentation="bar"],[data-presentation="navigation"],[data-presentation="content"])';

/** The screen of such a toolbar. */
const SCREEN = `.bl-top-toolbar-screen:has(>.bl-top-toolbar${AUTO})`;

/** The screen the document scrolls: the page's own rule (`nodes.css`, `html:not(:has(#root > .bl-fill-h, [data-bl-id="app-shell-bounded"]))`). */
export const PAGE_SCREEN =
  'html:not(:has(#root > .bl-fill-h, [data-bl-id="app-shell-bounded"])) .bl-navigation-screens';

/** The scrollers that are not inside another: a screen's own, and not a list a row holds. */
const SCROLLER = ':is(.bl-scroll,.bl-vlist)';
const OUTERMOST = `.bl-top-toolbar-viewport ${SCROLLER}:not(${SCROLLER} ${SCROLLER})`;

/**
 * The rules of the scroll-linked edge. The toolbar and the viewport beside it (whose mask the soft edge of an overlay screen is) each run the one animation on
 * the one timeline, so the number is the same on both at every frame.
 */
export function topEdgeScrollRules(): string {
  const both = `${SCREEN}>.bl-top-toolbar,${SCREEN}>.bl-top-toolbar-viewport`;
  return [
    `@property ${EDGE_PROGRESS}{syntax:"<number>";inherits:false;initial-value:1}`,
    // The toolbar's blur is the number's share of its radius.
    `.bl-top-toolbar${AUTO}{--bl-progressive-edge-radius:calc(${PROGRESSIVE_EDGE_RADIUS}px * var(${EDGE_PROGRESS},1))}`,
    `@supports ${EDGE_SCROLL_LINKED}{`,
    `.bl-top-toolbar-screen{timeline-scope:${TOP_EDGE_TIMELINE}}`,
    `${OUTERMOST}{scroll-timeline:${TOP_EDGE_TIMELINE} block}`,
    `@keyframes bl-edge-in{from{${EDGE_PROGRESS}:0}to{${EDGE_PROGRESS}:1}}`,
    `${both}{animation:bl-edge-in linear both;animation-timeline:${TOP_EDGE_TIMELINE};animation-range:0px ${TOP_EDGE_SCROLL}px}`,
    `${PAGE_SCREEN} ${SCREEN}>.bl-top-toolbar,${PAGE_SCREEN} ${SCREEN}>.bl-top-toolbar-viewport{animation-timeline:scroll(root block)}`,
    '}',
    '',
  ].join('\n');
}
