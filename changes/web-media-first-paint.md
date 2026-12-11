---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- The web's first paint keeps its pictures and videos in order: an `Image` or a video's poster at the address the page
  preloads (`<link rel="preload" as="image">`, a document origin's LCP hint) loads eagerly with `fetchpriority="high"`
  instead of lazily, so the preload is the request it uses; a video that plays on its own (`.autoplay()`) starts only
  once the page's first load is done and the browser is idle, never competing with the first screen (mention.org's
  feed downloaded a 9 MB file with it, LCP 9–12 s on Lighthouse mobile); and for a reader who saves data (Save-Data,
  `prefers-reduced-data`, a 2G connection) a video does not start on its own and a paging list's warm player loads
  nothing ahead: its poster stays until they play it.
