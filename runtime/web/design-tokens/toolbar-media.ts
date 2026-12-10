import { TOP_EDGE_SCROLL } from './top-edge-scroll';

/**
 * A top toolbar over media (`TopToolbar(…).tone(.onImage)`, the original kit's `PageHeader tone="onImage"`): a video's page whose player runs under the
 * toolbar from the window's top, a reel. While a video of its screen is under the toolbar's row (`data-over-media`, set by the runtime's `watchMedia`
 * from an IntersectionObserver: nothing runs as the page scrolls) the toolbar is only its glyphs, light over the picture: its controls lose their
 * glass, the edge effect and the docked fill are gone, and a title that waits for the scroll (`.titleReveal(.onScroll)`) is not there. Once no video
 * is under it (the player has scrolled away) it is the toolbar it always is: the glass, the edge, the title. The title, the glass's layers and the
 * edge come and go on opacity, which the compositor plays; the glyphs' colour changes with them.
 *
 * `.titleReveal(.onScroll)` on a toolbar that is not over media: the title arrives with the scroll, over the first `TOP_EDGE_SCROLL` px (the edge's own
 * range, `top-edge-scroll.ts`), on a scroll-driven animation; a browser without scroll timelines shows it from the start.
 *
 * Kotlin draws the same (`TopToolbar(tone = TopToolbarTone.onImage)`, `Chrome.kt`).
 */

/** How long the toolbar takes to change its look as the media goes under it or leaves, in ms. */
export const TOOLBAR_MEDIA_DURATION = 200;

/** The glyphs' colour over the picture. */
export const TOOLBAR_MEDIA_INK = '#fff';

const OVER = '.bl-top-toolbar[data-tone="onImage"][data-over-media]';
const MEDIA = '.bl-top-toolbar[data-tone="onImage"]';

/** The rules of a toolbar over media (the stylesheet keeps them for a page whose runtime draws a top toolbar). */
export function toolbarMediaRules(): string {
  return [
    // Only the glyphs, light: a control keeps its glyph and its room, and loses its fill, its edge and its shadow; a press shows on a white wash.
    `${OVER}{color:${TOOLBAR_MEDIA_INK}}`,
    `${OVER} .bl-button{--bl-btn-fg:${TOOLBAR_MEDIA_INK};--bl-btn-bg:transparent;--bl-btn-h:rgb(255 255 255/.14);--bl-btn-a:rgb(255 255 255/.22);--bl-btn-bd:transparent;--bl-btn-sh:none;filter:drop-shadow(0 1px 2px rgb(0 0 0/.35))}`,
    `${OVER} .bl-glass{box-shadow:none}`,
    `${OVER} .bl-button::before,${OVER} .bl-button::after,${OVER} .bl-glass::before,${OVER} .bl-glass::after,${OVER}::before,${OVER}::after{opacity:0}`,
    `${OVER}[data-title-reveal="onScroll"] .bl-top-toolbar-title{opacity:0;pointer-events:none}`,
    `@media (prefers-reduced-motion:no-preference){${MEDIA} .bl-top-toolbar-title,${MEDIA} .bl-button::before,${MEDIA} .bl-button::after,${MEDIA} .bl-glass::before,${MEDIA} .bl-glass::after,${MEDIA}::before,${MEDIA}::after{transition:opacity ${TOOLBAR_MEDIA_DURATION}ms ease-out}}`,
    // A title that waits for the scroll, on a toolbar that is not over media.
    `@supports (animation-timeline: scroll()) and (animation-range: 0px ${TOP_EDGE_SCROLL}px){`,
    '@keyframes bl-title-in{from{opacity:0}to{opacity:1}}',
    `.bl-top-toolbar[data-title-reveal="onScroll"]:not([data-tone="onImage"]) .bl-top-toolbar-title{animation:bl-title-in linear both;animation-timeline:scroll(nearest block);animation-range:0px ${TOP_EDGE_SCROLL}px}`,
    '}',
    '',
  ].join('\n');
}
