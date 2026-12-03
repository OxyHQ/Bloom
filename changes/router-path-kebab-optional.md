---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A `Routable` case's path segment is now its name in kebab-case: `case trendGraph` is
  `/trend-graph`, where it used to be `/trendGraph`. One-word names are unchanged.
  - This applies to every router table: the Bloom router, the Expo file routes, the tab bar's
    hrefs, and the Kotlin host.
  - No shipped app has a multi-word `Routable` case (core27 checked every Oxy repo).
- An Optional last associated value may be left off a path. `case search(query: String?)` matches
  both `/search` and `/search/<query>`:
  - `href` leaves off a `none`;
  - a link without the segment reads `none`;
  - the Expo path writes both route files.

  Every other value stays required.
