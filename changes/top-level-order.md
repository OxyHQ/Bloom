---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A file's top-level `let`s are read in any order, as Swift reads a file's globals: `let doubled = base * 2` above `let base = 4` checks, and a function's body reads a `let` declared below it. The checker reads the file's `let`s first, each after the ones it reads (`analysis::item_order`; a view exported under another name stays where it is), and the TypeScript and Kotlin emitters declare each `const`/`val` after the ones it reads, where reading it earlier threw (a JS `const`'s dead zone) or gave zero (a Kotlin file's properties in order). A cycle is still an error.
