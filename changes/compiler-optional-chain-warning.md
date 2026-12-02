---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `?.` on a value that is never `none` (`post?.title` of a `Post`) is a warning, no longer an error:
  it is read as `.`, and its fix (`?.` → `.`) is one `bloom fmt --fix` and `bloom migrate` write
  (B0951, as a deprecated spelling's). A function value called with `f?()` that is always there is
  still an error. The Kotlin backend writes such a read as `.`, so its type stays the member's.
