---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The language's `toast(m, type: "error")` calls Bloom's `toast.error(m)`, as the TSX it replaces
  did, and not the callable with a `type`. It's the same toast, and an app's tests that mock Bloom's
  toast as an object of members (`toast: { error: jest.fn() }`) keep working.
