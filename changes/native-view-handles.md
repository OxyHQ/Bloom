---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: a view's handle. A view's `public func`s are an `interface <View>Handle` and a
  `ref: BloomRef<<View>Handle>? = null` parameter, bound while the view is drawn (`BindHandle`, each
  function's latest form); `@State private var field = ViewRef<Field>()` is a remembered
  `BloomRef`, `.ref(field)` passes it, `field?.focus()` calls what it holds, and
  `@Forwarded let ref: ViewRef<Inner>?` passes the caller's on. A ref forwarded to a node's
  instance (`TextInputInstance`) is reported for now.
