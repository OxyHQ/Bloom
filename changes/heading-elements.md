---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.environment(headingElements, true)`: on the web, a `Text` with `.headingLevel(n)` under it has its words in the page's own
  `<h1>` to `<h6>` as well (drawing nothing, announced once), so the document has the outline a search engine reads. Off by
  default: without it a heading is its role alone, as before.
