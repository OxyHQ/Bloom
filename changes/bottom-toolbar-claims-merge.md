---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- The web and Android: a screen's bottom toolbar declarations merge, as SwiftUI's already did. A screen inside an app's foot bar
  (`.bottomToolbar(AppFoot, { tabs: … })` around every screen) keeps the mode it declares (`.reply(…)`, `.docked`, `.hidden`): on
  Android the foot bar's chrome composed again (a sign-in change) took it away, and on the web the foot bar's declaration replaced it.
  A bar of the screen's own still takes the tabs' place under `.tabs` and `.docked`, unless every such bar keeps them.
