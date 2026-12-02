---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library's `Dialogs`: `confirm(title:message:confirmLabel:cancelLabel:destructive:)
  async -> Bool` (true only on confirm; cancel or any dismissal is false) and
  `alert(title:message:) async` (returns once the alert closes). On React Native and the web they
  are Bloom's surfaces (`@oxy.so/bloom/surfaces`, stacked over whatever is open); on Kotlin, the
  host's dialogs (`bloomDialogs`, which the app's host installs; with none, `confirm` is false
  and `alert` returns at once).
