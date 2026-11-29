---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom_lang::inferred_returns(source, filename, options)`: for each function declared without `-> T` whose result the checker infers (a hook's), the span of its name and the type as Bloom text that parses again, for example `{ name: String, press: (() -> Void)? }`. A type Bloom can't read comes back as `Foreign<"…">`, and an unsolved one is left out. The codemod uses it to write Swift's required return type.
