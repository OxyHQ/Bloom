---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The web router keeps the address's fragment when the page opens at a screen (the stack's seeded entries) and when it
  writes the address it is at again: a link that hands a page a secret in its fragment (`/c/1#cs=…`) no longer loses it
  before the page reads `Browser.fragment`.
