---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Changed
---

- The codemod carries the vocabulary it writes (`language/`: the spec, the entries and the className table) and reads the app's own installed language only when the CLI names it (`BLOOM_LANGUAGE_FROM`). The parity proof (`bloom-parity`, `--fixtures` against the language's harness) is gone with the harness. It lives in `tools/codemod/` of the repository.
