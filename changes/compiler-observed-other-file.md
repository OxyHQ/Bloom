---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view draws again when an `@Observable` model's computed property changes, when the model's
  class is declared in another file (of the view's module or an imported one), whether the view
  holds the model as a prop or reads it through `@Environment`. Such a member subscribed the view
  to nothing; read while the view draws it now reads every field, as its body is not checked in
  the view's file (`auth.isAuthenticated` on `OxyAuthState`, a toggle's `model.binding(for:)`);
  called only in a handler, an effect or a task it still subscribes to nothing.
