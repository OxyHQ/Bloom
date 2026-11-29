---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An extensionless import through the `paths` map (`@/components/AccountBadge`) of a `.bloom`
  module, with no TS module there but the module's own declarations (`.d.bloom.ts`), reads the
  `.bloom` module, as a build does: it was a foreign (unchecked) import with TS imports allowed,
  so `bloom migrate`'s check passed a call the build then rejected.
