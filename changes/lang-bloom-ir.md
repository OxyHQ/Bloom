---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom IR v1.1 and Bloom Updates' compiler half (ADR 0004, D4; [docs/bloom-ir.mdx](../docs/bloom-ir.mdx)):
  `bloom ir` lowers a package to Bloom IR, a register bytecode whose registers each have one kind,
  for the Bloom VM. It reports what it does not cover yet (`--text` prints the IR, `--out` writes
  `.blir` modules). `bloom abi` writes a store build's ABI record: its functions, heat, types'
  layouts, views' states, natives and capabilities, identified by its hash. `bloom patch --abi
  <record>` compiles what changed into a package of a canonical manifest ready for an Ed25519
  signature, zstd modules and deltas. It flags patched code that runs per render, per row or per
  frame, and refuses new natives, permissions, URL schemes and native modules, changed native
  signatures, and new layouts outside `--cold-start`.
- The patch compiler keeps startup loops AOT: a function that runs in a loop while the app draws
  its first frames (a state initializer's `map`, a constant's, an effect's, and what they call) has
  the heat `startup`, and a patch that changes one is refused (P060), since in the Bloom VM it would
  slow the cold start the patch gates hold to the store build's. IR 1.1 adds `IS` (a `catch` of a type's errors tests the error's type first) and `SPAWN_LET`: an
  `async let` child starts on the running task's executor, in order, and `SPAWN` stays a
  `Task { }`'s task of its own.
