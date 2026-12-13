---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a node's view a `let` holds (`let row = ListItem(title).padding(.vertical, .xs)`) given more of the node's own modifiers later (`row.prefix(image)`) is one chain, so they configure the node as in a chain written whole, instead of an `AnyView` that has none of them: Gemies' chat rich blocks stopped its iOS build.
