---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `GroupedSection { … }.caption("…")` draws its note under the rows on the web, as on Android (caption-1 in the secondary text, 20 in
  from the card's edges, 6 under it); the web dropped it, so a settings section's footer (Mention's channel byline, the upload quality
  choice) never showed.
