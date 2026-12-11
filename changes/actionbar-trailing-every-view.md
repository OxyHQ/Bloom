---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `ActionBar { … }.trailing { … }` (and a `TabItem`'s trailing) draws every view its builder gives on the web, not only the first: a post's
  bar wrote `.trailing { Save; if canTranslate { Translate }; if owner { Insights } }`, and Translate and Insights were dropped, so Mention's
  "Translate post" never showed.
