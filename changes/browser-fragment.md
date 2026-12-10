---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Browser.fragment`: the fragment of the page's address without its `#` (`location.hash` on the web, `none` on
  Android), for a page handed a secret in its fragment (a hosted checkout's `#cs=…`), which no server's log sees.
