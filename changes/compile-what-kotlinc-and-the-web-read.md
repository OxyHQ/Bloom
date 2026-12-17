---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Kotlin: a function that gives back a theme colour (`func fill(_ t: Tone) -> Color { .error }`) is
  `@Composable @ReadOnlyComposable`, as the theme's colour getters are: a view's body calls it, where kotlinc refused the call of a
  composable getter from a plain function.
- Kotlin: a parameter that gives back a view or none (`row: (Item) -> View?`) is a composable lambda giving back the lambda that draws
  the view (or `null`), and a closure passed for it that draws a view hands that lambda back: its closure may call the view's own
  functions, which compose; kotlinc refused them from a plain lambda.
- Web: a `Set` or dictionary field defaulted to an empty `[]` or `[:]` is the declaring file's own default where another module builds
  the struct, not a bare array or object literal (`hidden.has is not a function` on a `Set<String> = []` field).
