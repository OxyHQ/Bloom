---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Minor fixes from Devin's review of #1017:
  - A view a TS callback returns with `return` (early, or as its last line) crosses as an element,
    as its last expression did (`presentSheet { s in return Text("…") }` gave a raw node).
  - A list literal with an item that may be `none` is a list of optionals wherever that item is
    (`[title, c ? title : none]`, as `[c ? title : none, title]`).
  - An async TS function that returns another's promise gives that promise's value
    (`Promise<String>`, never `Promise<Promise<String>>`).
  - A TS function that returns a value on one path and may reach its end (`if (ready) return
    'Ready';`) returns `T?`, as TS's `string | undefined`, where Bloom read it as `T`.
