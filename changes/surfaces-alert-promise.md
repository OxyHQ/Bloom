---
package: '@oxy.so/bloom'
bump: minor
section: Changed
---

- `alert()` returns a promise that resolves once the alert closes, however it closes (a button,
  the backdrop, Escape, back), so `await alert(...)` waits for it. A caller that does not wait is
  unchanged.
