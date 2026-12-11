---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A field no longer loses its focus after the first key when its model is an `@Observable` a parent view observes too (oxy's
  sign-in on mention.org kept only the first character of "Email or username"): a view's `$observed` held the model through the
  parent's getter, so every write to a field only the parent reads ran again what the view built from the model (its
  `switch flow.stage`), with a new input. The DOM now holds the model by its identity: a view runs again on its own fields, and
  on a new model.
