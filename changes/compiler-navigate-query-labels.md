---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `navigate(path, label: v)`: a label that is not one of the route's `[param]`s is the URL's query
  (`navigate("/search", q: text)` is `/search?q=…`), a string or a number as a `[param]` is. B0702
  stays for a `[param]` not given, and for a label one edit from a `[param]` the call leaves out
  (`ids:` for `[id]`: "did you mean `id`?"), reported once.
