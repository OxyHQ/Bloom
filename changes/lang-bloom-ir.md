---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom IR v1.0 and Bloom Updates' compiler half (ADR 0004, D4; [docs/bloom-ir.mdx](../docs/bloom-ir.mdx)):
  `bloom ir` lowers a package to Bloom IR, a register bytecode whose registers each have one kind,
  for the Bloom VM. It reports what it does not cover yet (`--text` prints the IR, `--out` writes
  `.blir` modules). `bloom abi` writes a store build's ABI record: its functions, heat, types'
  layouts, views' states, natives and capabilities, identified by its hash. `bloom patch --abi
  <record>` compiles what changed into a package of a canonical manifest ready for an Ed25519
  signature, zstd modules and deltas. It flags patched code that runs per render, per row or per
  frame, and refuses new natives, permissions, URL schemes and native modules, changed native
  signatures, and new layouts outside `--cold-start`.
