---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- `docs/bloom-language-guide.mdx`, "The Bloom Language": a tour of `.bloom` in the order of Swift's book, from constants and optionals to protocols, generics, errors, concurrency, Codable and views. Each of its 41 examples is compiled by `tests/guide.rs` with the standard library in scope, and must produce no diagnostic; a block marked `fails B0403` must report that code.
