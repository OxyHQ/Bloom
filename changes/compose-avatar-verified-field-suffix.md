---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'Avatar(…).verified(), TextField(…).suffix(…)'
---

- Android: `Avatar(…).verified()` draws Bloom's verified mark at the avatar's bottom trailing corner and `TextField(…).suffix("%")`
  its words after the input, as the web does; the Kotlin backend reported both as not supported and drew neither.
