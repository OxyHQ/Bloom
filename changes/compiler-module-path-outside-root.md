---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A module whose `path:` leaves the package's directory (`.module("MentionTypes", path:
  "../types/Sources/MentionTypes")`) reads each of its files once. Before, a file was its own
  sibling under the `..` spelling, so every declaration was B0807 ("also declared in" itself).
