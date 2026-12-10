---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- `docs/glass-material.md`: the one glass material on each runtime, its budget (nothing runs at rest, one backdrop an island, GPU only),
  how it is measured on a phone, what was taken from Kyant's Backdrop, Kotlin's Liquid Glass page and Liquid Glass UI, and the options
  proposed for it (lens refraction, a 45° rim, a press light, a light sweep). A test holds that no glass schedules frames or animates
  forever at rest (`glass-idle.test.ts`).
