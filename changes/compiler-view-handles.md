---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A view's handle: its `public func`s are what a parent holding a `ViewRef` of it calls
  (`@State private var field = ViewRef<MentionTextInput>()`, `.ref(field)` in the body,
  `field?.focus()` in a handler). A view that forwards its caller's ref declares
  `@Forwarded let ref: ViewRef<T>?` and passes it on with `.ref(ref)`; its handle is `T`'s. On TS
  a view with a handle compiles to `handleView` (`forwardRef` + `useImperativeHandle`, whose
  functions read the latest state), and its `.d.bloom.ts` exports `<View>Handle` for TSX callers.
  The DOM renderer reports B0960 for one; Kotlin's is to come.
