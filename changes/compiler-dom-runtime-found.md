---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The DOM runtime the compiler embeds is every module of the language's `src/dom/`, found at build time (`build.rs`), as a bundler finds what it imports: a new runtime module needs no entry in a list. Before, a module missing from the list broke `bloom dev web` and `bloom build web` with "not found".
