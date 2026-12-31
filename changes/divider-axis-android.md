---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a Divider in an HStack is upright on every platform, as the docs and the web already draw it (TV fixes)'
---

- On Android a `Divider()` or `Divider(Text("OR"))` directly in an `HStack` is a vertical line without `.axis(.vertical)`, as the web draws it; its own `.axis(.horizontal)` still lays it across. A vertical divider in a row is as tall as the row's other children, not the room the row is given. A vertical divider with a label draws the label centred on the line, the line above and below it (`.align()` drops one of them).
