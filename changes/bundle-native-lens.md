---
package: '@oxy.so/bloom'
bump: minor
section: Changed
---

- Bloom now includes its Android lens menu, material engine and native module. Apps upgrading from the separate `@oxy.so/bloom-lens` package should remove that dependency and rebuild their native binary. Direct JavaScript consumers can use `@oxy.so/bloom/lens`.
