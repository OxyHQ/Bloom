---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android reads a view call as the checker does: a view of a module the file cannot see under a node's name (Mention's route
  `Search` beside Bloom's) leaves the file's `Search(…)` the node, with its `.label`, `.onClearText` and `.onSubmit`.
- Android draws a view a value holds (`slide.content`), an optional one with its fallback (`header ?? VStack {}`), a view chosen
  by a condition handed to a node (`Button(open ? Icon(.close) : Icon(.menu))`), and `.foregroundStyle` on a view of the app.
- `SettingsSelect` takes choices whose `value` is any value its binding holds (`{ value: order, label: order.label }` of an
  enum), and a `defineTokens` space token may be a share of the parent (`"55%"`), on Android.
