---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android draws every glyph of Bloom's set, by every name the language gives it, as the web and SwiftUI do: `Icons.kt` is the whole set (`scripts/icons.py`), not a curated list that an app's new glyph (Watch's `playList`, `userFollow`, `pause`, `shuffle`, `skipBackFill`, `skipForwardFill`) left as an `Unresolved reference` in the generated Kotlin. A test holds every glyph of the set to be on Android. `scripts/glyphs/` is gone.
