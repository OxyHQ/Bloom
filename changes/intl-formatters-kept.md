---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the web a number, a date and a relative time are formatted with one `Intl` formatter per locale and options, made once and kept,
  instead of a new one per call: a feed formats a count and a time on every row (a compact count 8 µs → 0.4 µs, a relative time 5.4 µs →
  0.7 µs in Node).
