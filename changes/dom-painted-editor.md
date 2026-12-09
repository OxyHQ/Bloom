---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a `TextEditor` given a background of its own (`.background(.transparent)`, a post composer's body) draws no field fill, resting outline or focus ring, and outside a composer's pill no field insets, as on Android, where a declared background replaces the editor's fill.
