---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TopToolbar(view).presentation(.media)`: the toolbar of a piece of media, drawn over it where it is written (a story's author, time,
  sound and menu over its picture), in the flow as a section's toolbar is. It speaks for no screen (no Back, no edge, no grabber, not the
  sheet's header), its title is the app's view as it is, its items keep their own look and change with the media at once, and it ends with
  the close of the sheet or dialog the media is shown in, drawn as the media's own controls are: the glyph alone, plain, white over the
  picture (toolbar contract §6). The DOM's `bl-media-toolbar`, Kotlin's `MediaToolbar` (the sheet's `LocalSheetDismiss`) and SwiftUI's
  `MediaToolbar`, whose sheets now hand what closes them to what they draw (`bloomSheetDismiss`); a `TopToolbar` of another presentation
  drawn where a view goes is still nothing on iOS.
