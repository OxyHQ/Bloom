---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- TS's `ComposedView` (from `@oxy.so/bloom-language`, what a `view()` factory returns) is read as a
  view, where it was the `ViewModifiers` interface it is spelled with: a `(props: P) =>
  ComposedView` slot takes a view function, and a `ComposedView` result is a view. A Bloom view
  given for such a slot (`drawName(Name, …)`) fits it: its factory takes the props object.
