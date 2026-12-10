---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a text of several runs (`Text("a") + Text("b")`, a mention or a link inside a post) under `.lineLimit(1)` keeps one line with its ellipsis: each run wrapped on its own (`white-space: pre-wrap`) inside the text's `nowrap`, so the line broke into several and the text's box cut them mid-line. A run inside a text now wraps as the text does (`white-space: inherit`).
