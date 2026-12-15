import { STACK_EDGE_SCROLL, EDGE_SCROLL_LINKED } from '../src/chrome-stack-model';

/**
 * Link the coverage of each toolbar to its own nearest scroller. Overlay artwork
 * starts clear. Inset titles keep a reading gradient. A docking row takes over
 * on its own timeline in chrome-stack.ts. Only coverage changes during a scroll,
 * so neither the title nor the reading edge moves when opacity reaches one.
 */
export const TOP_EDGE_SCROLL = STACK_EDGE_SCROLL;

/** How much of the effect there is: 0 at rest, 1 once the page has scrolled `TOP_EDGE_SCROLL`. Not inherited (a number that moves with the scroll would restyle every row under the viewport): only the toolbar reads it. */
export const EDGE_PROGRESS = '--bl-edge-progress';

export { EDGE_SCROLL_LINKED };

/**
 * What the rules leave alone, as one list: the toolbars with an edge of their own (`always`, `none`, `soft` and `softToolbar` do not arrive with the scroll; one with no
 * `.scrollEdge` or `auto` does) and the app's own view (`content`).
 */
const AUTO =
  ':not([data-scroll-edge="always"],[data-scroll-edge="none"],[data-scroll-edge="soft"],[data-scroll-edge="softToolbar"],[data-presentation="content"])';

/** The screen of such a toolbar. */
const SCREEN = `.bl-top-toolbar-screen:has(>.bl-top-toolbar${AUTO})`;

/** The rules of the scroll-linked edge: the toolbar runs one animation on the scroll of whatever scrolls its screen. */
export function topEdgeScrollRules(): string {
  return [
    // A page with no overflow has an inactive timeline. It is at rest.
    `@property ${EDGE_PROGRESS}{syntax:"<number>";inherits:false;initial-value:0}`,
    `.bl-top-toolbar${AUTO}{--bl-edge-fade-alpha:var(${EDGE_PROGRESS},0)}`,
    // At rest, inset titles keep a reading gradient. A hero starts clear.
    `.bl-top-toolbar-screen:not([data-top-toolbar-placement="overlay"])>.bl-top-toolbar${AUTO}:not([data-tone="onImage"]){--bl-edge-fade-alpha:calc(0.65 + 0.35 * var(${EDGE_PROGRESS},0))}`,
    `@supports ${EDGE_SCROLL_LINKED}{`,
    `@keyframes bl-edge-in{from{${EDGE_PROGRESS}:0}to{${EDGE_PROGRESS}:1}}`,
    `${SCREEN}>.bl-top-toolbar{animation:bl-edge-in linear both;animation-timeline:scroll(nearest block);animation-range:0px ${TOP_EDGE_SCROLL}px}`,
    '}',
    '',
  ].join('\n');
}
