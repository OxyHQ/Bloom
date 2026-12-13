---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android applies a `Group`'s modifiers as the web and SwiftUI do: its `.task` (`.task(id:)` too), `.onAppear` and `.onChange` run beside
  its views, what it presents (`.sheet`, `.dialog`, `.fullScreenCover`) is drawn after them, and its scopes (a colour, `.environment`,
  `.haptics`, `.id`) are around them. The Compose backend dropped every modifier of a group but its sheet, so a gate's load never ran
  (Mention's search, lists and feeds waited on their skeleton, Explore's trends never loaded, Oxy's follow button spun forever). What a
  group lets the language say but has no box for on Android (`.testID`) is reported by `bloom check`, rather than lost.
