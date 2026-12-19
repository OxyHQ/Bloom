---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android draws `HoverCard`'s card (`BloomHoverCard`, the DOM's `hover-card.ts`): the trigger as it is, and the card against it
  while `.presented($open)` holds or a mouse or a pen rests on the trigger 400 ms (150 ms to leave), never on a touch; `.padded(false)`
  leaves the card's own surface bare, `.side`, `.align`, `.disabled`, `.label` and `.testID` are read. It drew the trigger alone.
- A `Group`'s screen chrome (`.title`, `.toolbar`, `.subtitle`, `.onBack`…) is its screen's on Android, as a stack's is, and its
  `.testID` each of its views' (SwiftUI's); both were reported.
- `BottomSheet { … }.id(v)` makes what the sheet draws a new view for a new `v` on Android (`key`) and iOS (`.id`); it was refused.
  `.keyboardAvoiding()` writes its `true` on Android, and `.keyboardAvoiding(false)` lets the keyboard rise over the sheet's
  content on iOS, as Android does.
- `Option(…).foreground(…)` is the option's ink on Android: a segment's label and glyph, a radio row's label.
- `TopToolbar(…).headingLevel(none)` takes the heading off the bar's title on Android, as the web does; a level keeps it one
  (TalkBack has no levels).
