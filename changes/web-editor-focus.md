---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep the active keyboard and draft in shared Bloom conversation inputs across apps'
---

- On the web, typing into an editor built by a view's helper keeps the same
  field, selection and on-screen keyboard. Changes read by the helper's
  children update those children in place, including when a toolbar asks
  for its editor through a view builder.
