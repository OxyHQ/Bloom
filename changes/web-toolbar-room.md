---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: keep toolbar controls aligned and within the panel throughout transitions'
---

- A web toolbar keeps a lone title visual centred. When the panel narrows,
  a button reading its available room fits beside the title even during a
  width animation. Fixed commands still fold into the overflow menu.
