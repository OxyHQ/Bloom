---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- `NavigationStack(action:)` takes the bar's primary action as a view, Bloom's `FAB` (`action: FAB(Icon(.quillPen)).label("New post").onPress { … }`), the
  same slot `BottomBar(…).action(…)` fills, on the web and on Android: an app whose wide shell draws `BottomBar` and whose phone shell draws the stack's
  tabs declares its FAB once (its glyph, label and press, which may follow the screen in front). It was a `Tab` the runtime drew as a FAB of its own,
  which ignored the tab's `onSelect` and could not take a screen's action; no app passed one, and Mention's Android drew no FAB at all. The FAB folds
  with the bar as before. iOS draws no bar action yet.
