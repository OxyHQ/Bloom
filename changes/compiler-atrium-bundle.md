---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Atrium's bundle (ADR 0005, D6): `bloom_ir::atrium` builds a whole project as Bloom IR under a
  `bloom-atrium/1` manifest (canonical JSON, the SHA-256 of every module, the runtime catalog
  `atriumRuntime`) and verifies one as a device does: shape, runtime, size, hash, IR decoding and
  verification, with a refusal for a tampered or missing module, a path that is not its hash, a
  newer runtime ("update Atrium") and another format. The dev server and QR (`bloom run atrium`)
  come next.
