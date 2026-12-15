/** An explicit title reveal stays quick even when the gradient takes longer. */
const TITLE_REVEAL_SCROLL = 20;

/**
 * A top toolbar over media (`TopToolbar(…).tone(.onImage)`, the original kit's `PageHeader tone="onImage"`): a video's page whose player runs under the
 * toolbar from the window's top, a reel. While a video of its screen is under the toolbar's row (`data-over-media`, set by the runtime's `watchMedia`
 * from an IntersectionObserver: nothing runs as the page scrolls) its controls keep their glass and the theme's ink (there is no clear material,
 * ADR 0015), the edge is gone and a title that waits for the scroll (`.titleReveal(.onScroll)`) is not there. Once no video is under it (the
 * player has scrolled away) the edge and the title come back. They come and go on opacity, which the compositor plays.
 *
 * `.titleReveal(.onScroll)` on a toolbar that is not over media: the title arrives with the scroll, over the first `TITLE_REVEAL_SCROLL` px, on a scroll-driven animation; a browser without scroll timelines shows it from the start.
 *
 * Kotlin draws the same (`TopToolbar(tone = TopToolbarTone.onImage)`, `Chrome.kt`).
 */

/** How long the toolbar takes to change its look as the media goes under it or leaves, in ms. */
export const TOOLBAR_MEDIA_DURATION = 200;

const OVER = '.bl-top-toolbar[data-tone="onImage"][data-over-media]';
const MEDIA = '.bl-top-toolbar[data-tone="onImage"]';

/** The rules of a toolbar over media (the stylesheet keeps them for a page whose runtime draws a top toolbar). */
export function toolbarMediaRules(): string {
  return [
    // Over the picture the controls keep their glass and the theme's ink (there is no clear material, ADR 0015); only the edge goes, and a
    // title that waits for the scroll.
    `${OVER}::before,${OVER}::after{opacity:0}`,
    // The title's controls with it: they take the pointer back from the strip (`nodes.css`), and a title that is not there is pressed by nobody.
    `${OVER}[data-title-reveal="onScroll"] .bl-top-toolbar-title{opacity:0;pointer-events:none}`,
    `${OVER}[data-title-reveal="onScroll"] .bl-top-toolbar-title *{pointer-events:none}`,
    `@media (prefers-reduced-motion:no-preference){${MEDIA} .bl-top-toolbar-title,${MEDIA}::before,${MEDIA}::after{transition:opacity ${TOOLBAR_MEDIA_DURATION}ms ease-out}}`,
    // A title that waits for the scroll, on a toolbar that is not over media.
    `@supports (animation-timeline: scroll()) and (animation-range: 0px ${TITLE_REVEAL_SCROLL}px){`,
    '@keyframes bl-title-in{from{opacity:0}to{opacity:1}}',
    `.bl-top-toolbar[data-title-reveal="onScroll"]:not([data-tone="onImage"]) .bl-top-toolbar-title{animation:bl-title-in linear both;animation-timeline:scroll(nearest block);animation-range:0px ${TITLE_REVEAL_SCROLL}px}`,
    '}',
    '',
  ].join('\n');
}
