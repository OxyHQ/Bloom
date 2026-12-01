---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@path("@{username}/{tab}")` on a `Routable` case writes its path: `case profile(username: String,
  tab: String?)` is `/@nate` and `/@nate/likes`. mention.org's profile links open their route.
  - A template's segments are `/`-separated. Each is literal text with at most one `{label}`,
    which literal text may surround (`@{username}`).
  - Every associated value appears once and in order. An Optional last value's segment is left off
    when it is `none`.
  - The checker reports B0703 to B0707: an unknown attribute on a case, `@path` outside a
    `Routable` enum, a malformed template, the case's values not as written, and two cases on the
    same URLs.
  - `routePath` and `routeOfPath` (TS) fill and match templates. Of two matches, the one with more
    literal text wins.
  - On expo-router, `@{username}` is the route file `[username]`, which checks and strips the `@`.
    A URL without it is expo-router's not-found screen.
  - The Bloom router reads the table's new `paths` too.
- A run of capitals is one word in a case's default path: `openURL` is `/open-url`, where it was
  `/open-u-r-l`. This applies to the TS tables, bloomc and Kotlin's `routeSegment`.
