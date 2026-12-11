---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `QueryContent` (BloomUI's `QueryContent` module): what a screen that reads data shows, in one order: its skeleton while the first answer
  is read (never a spinner), the failure with Try again, the empty answer, else the content. It takes `loading`, `failed`, `isEmpty`,
  `retry`, the screen's `skeleton` and, when the screen has its own words, `failure` and `empty`; without a failure of its own it says
  Bloom's "Something went wrong" over Try again in the person's language. A `@Query`'s and a `@PagedQuery`'s `isFailed` is the read
  failed with nothing to show. One `.bloom` source draws it on the web, Android and iOS.
