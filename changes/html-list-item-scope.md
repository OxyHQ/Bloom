---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- `parseHTML` reads a nested list as a browser does: an item of an inner `ul`/`ol` (or a `dt`/`dd` of an inner `dl`) closes only up to
  its own list, where it closed the outer item and list too.
