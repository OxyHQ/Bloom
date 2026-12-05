---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `@Environment(\.locale)`: the standard library's `Locale` of the language strings are
  shown in (`Locale.prefer`, else the device's), observed as `String(localized:)` is, so a change of language
  draws again the places that read it. It was B0960. Kotlin already drew it.
- The DOM renderer draws an `@Observable` model bound where the view draws, not only one a member holds: a body
  `let` (`let session = MentionSession.shared`), an `if let` and a `for` row's item subscribe to the fields the
  view reads of it, where they are bound. A model only a handler or a method reads (`if let p = player { p.pause() }`
  in a function) is read when it runs and needs no subscription: it no longer stops the build. It was B0960.
