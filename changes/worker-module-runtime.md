---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `@oxy.so/bloom-language/dom/worker`: the two sides of a module that runs in a worker (`workerModule`, `serveWorkerModule`), which
  the builds of a `@worker extern module` use. A call in flight keeps Bun's process alive; a worker that fails rejects the calls in
  flight and the next call starts a new one. In `bloom test` (Bun, no IndexedDB) a worker's vault records are the test's.
- `@oxy.so/bloom-language/dom/secret-vault`: `SecretVault`'s web store, now in the runtime (the standard library's `secret-vault.ts`
  re-exports it, unchanged), so a worker's module opens the app's vaults there and a key it unwraps stays in the worker.
