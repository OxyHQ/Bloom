---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Kind(rawValue: $0)` inside a closure (`raw.flatMap { Kind(rawValue: $0) }`,
  `names.compactMap { … }`) finds the case again. The lookup's implicit `it` shadowed the closure's
  `$0`, so it compared each case with itself and returned no case, without an error. The lookup now
  names its parameter (`firstOrNull { entry1 -> entry1.rawValue == it }`).
