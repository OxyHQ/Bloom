---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: `ListItem` and `GroupedSectionItem` take `.onLongPress { … }`, a hold on the row as one gesture with its press (a hold runs it and not the tap); `ListItem`'s `.compactPadding` is a length of the space scale (a token, points or an app's length token), as the spec types it, not a whole number. Gemies' sidebar builds on Android again.
