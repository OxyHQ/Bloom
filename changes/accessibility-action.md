---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.accessibilityAction("Refresh") { … }` (SwiftUI's `accessibilityAction(named:)`): an action a screen reader offers by its
  name beside the view's press, for what a gesture does that a screen reader cannot (a double tap). Each one of a chain is one
  more, in its order, and a name that changes is followed. iOS lists them in VoiceOver's actions rotor; Android in TalkBack's
  actions menu (`bloomAccessibilityActions`, one list of custom actions for the chain); ARIA has no named actions, so the web
  says the names after the view's `.hint` in its `aria-description`.
