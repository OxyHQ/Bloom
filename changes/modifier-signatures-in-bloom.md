---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- Every modifier's `Signature:` line in the modifiers reference is Bloom (`.corner(_ value: Corner, _ side: CornerSide? = none)`),
  no longer the deleted TypeScript package's types, and written from the spec by `compiler/scripts/generate-modifier-signatures.mjs`:
  the spec gives each parameter's place, whether it may be left out and the type of each token set and object, and
  `compiler/spec/modifier-signatures.json` the names (and the Bloom type of what the spec leaves untyped). Its `--check` runs in CI
  (`scripts/check-generated.mjs`) and fails when the spec, the names file and the page disagree; the page's modifier count is the
  spec's (771, not 743).
