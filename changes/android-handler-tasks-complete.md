---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android completes a handler's async work after its view leaves, as the language says ("handlers' async closures complete") and
  as the web and SwiftUI do: `Task { }` in a view and a press that waits ran on the view's coroutine scope, and a handler that
  closed its own sheet first was cancelled at its first suspension. Oxy's account menu's "Sign out" (`close()`, then
  `Task { await account.signOut() }`) and the sign-in dialog's `didSignIn()` stopped half way, and Mention showed the old account,
  or a profile that never loaded, until a restart. The handler scope keeps the composition's dispatcher and frame clock; work tied
  to the view's life stays `.task { }`. CI's Android job now runs the runtime's Compose tests on Robolectric (`native_robolectric`).
