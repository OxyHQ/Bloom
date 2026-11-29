---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A string's character boundaries are segmented once for a run of offsets into it (the last
  string's are kept), so `regexMatches` over a long non-ASCII string is linear, not quadratic.
