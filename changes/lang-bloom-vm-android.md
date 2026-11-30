---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Bloom VM on Android (ADR 0004 D4, Bloom Updates): `bloom-native emit --patchable` writes a
  store build Bloom Updates can patch. Each patchable function, getter and view body gets an entry
  guard, and the build gets its VM bindings (type tables, AOT adapters, standard library natives and
  globals, with the ABI's signature hashes). The VM itself (`so.oxy.bloom.vm`) runs Bloom IR 1.0
  over unboxed registers, quickened at load. A patch binds at a safe point between frames, a
  layout change waits for a cold start, and a patched view body draws under Compose through
  BloomUI's own composables, keeping its state.
- A patchable build binds the standard library's natives through Bloom wrappers it generates from
  the ABI's typed call-site signatures, compiled by the Kotlin backend like the app's own calls,
  and gives classes type tables (fields read and set in place). `bloom-native read-patch` reads a
  `bloom patch` package as a device does; `scripts/vm-gate-android.sh` and `vm-gate-device.sh` run
  a patched build through the store build's Pixel 8a gates.
- A safe-point patch loads off the main thread at a cold start (`BloomPatch.loadInBackground`) and
  binds at the first safe point; a cold-start patch still boots before `setContent`. The VM's
  dispatch is one dense switch (its opcodes numbered first), adapters cover bounded generic
  functions, extension members and protocol defaults, `async let` children start in order
  (`SPAWN_LET`), and conformance's behaviour and actor-reentrancy programs run on the VM.
- A cold-start patch can link lazily (`VmPatch.load(…, lazy = true)`): each function is inlined
  and quickened at its first call, with what its code reaches. Natives are bound per concrete
  signature (a generic function's natives typed at its calls), a VM closure has its function's
  arity for Kotlin's `is` tests, a `lazy var` is read and set through its named delegate, and
  arrays slice by ranges: all six JVM conformance programs pass on the VM, eager and lazy.
