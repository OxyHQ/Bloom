---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On Android a colour role held as a value (`let tint: ColorRole`, `LegalPolicy(tint: .success)` in a constant) is the role
  (`ColorRole`), as the DOM holds its token, and its colour is read where it is drawn (`.background(tint)`), in the scheme
  drawn there: a constant of the program can hold one outside any view.
- `.onLayout { event in … }` on Android: the view's frame in its parent after each layout that changes it
  (`event.nativeEvent.layout`), as the DOM measures it.
- The glyphs Oxy's trust center draws (`trophy`, `leaf`, `fire`, `flag`…), and the filled twins `star`, `mail`,
  `accountCircle` and `speedUp` select as on a tab.
