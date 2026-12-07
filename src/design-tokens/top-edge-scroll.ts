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
 * `always` keeps the whole effect and `none` has none: neither is linked.
 *
 * ONE rule set for every host: the toolbar is linked to the scroll of whatever scrolls its screen (`scroll(nearest)`: the window in the document, a bounded host's pane).
 * The timeline's range is the scroll offset, 0 to 20 px (`animation-range: 0px 20px`), as the original's. Where there are no scroll timelines (Firefox, still) there is
 * no animation, the number is its initial value, 1, and the effect is whole at rest as it was: nothing is hidden that the browser cannot bring back.
 */

/** The scroll over which the edge arrives, in px: the React kit's `scrollThreshold`, `DEFAULT_THRESHOLD`; Kotlin's `SCRIM_THRESHOLD`. */
export const TOP_EDGE_SCROLL = 20;

/** How much of the effect there is: 0 at rest, 1 once the page has scrolled `TOP_EDGE_SCROLL`. Not inherited (a number that moves with the scroll would restyle every row under the viewport): the toolbar and the viewport each run the animation and read their own. */
export const EDGE_PROGRESS = '--bl-edge-progress';

/** What the browser needs for the scroll-linked edge: scroll timelines, their scope and a length range. */
export const EDGE_SCROLL_LINKED = `(animation-timeline: scroll()) and (animation-range: 0px ${TOP_EDGE_SCROLL}px)`;

/**
 * What the rules leave alone, as one list: the toolbars with an edge of their own (`always`, `none`, `soft` and `softToolbar` do not arrive with the scroll; one with no
 * `.scrollEdge` or `auto` does) and the ones that are opaque (`bar`, `navigation`) or the app's own view (`content`).
 */
const AUTO =
  ':not([data-scroll-edge="always"],[data-scroll-edge="none"],[data-scroll-edge="soft"],[data-scroll-edge="softToolbar"],[data-presentation="bar"],[data-presentation="navigation"],[data-presentation="content"])';

/** The screen of such a toolbar. */
const SCREEN = `.bl-top-toolbar-screen:has(>.bl-top-toolbar${AUTO})`;

/** The rules of the scroll-linked edge: the toolbar runs one animation on the scroll of whatever scrolls its screen. */
export function topEdgeScrollRules(): string {
  return [
    `@property ${EDGE_PROGRESS}{syntax:"<number>";inherits:false;initial-value:1}`,
    // The toolbar's blur is the number's share of its radius.
    `.bl-top-toolbar${AUTO}{--bl-progressive-edge-radius:calc(${PROGRESSIVE_EDGE_RADIUS}px * var(${EDGE_PROGRESS},1))}`,
    `@supports ${EDGE_SCROLL_LINKED}{`,
    `@keyframes bl-edge-in{from{${EDGE_PROGRESS}:0}to{${EDGE_PROGRESS}:1}}`,
    `${SCREEN}>.bl-top-toolbar{animation:bl-edge-in linear both;animation-timeline:scroll(nearest block);animation-range:0px ${TOP_EDGE_SCROLL}px}`,
    '}',
    '',
  ].join('\n');
}
