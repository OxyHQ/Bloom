---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Browser.servedLanguage`, `Browser.remembersSignedIn` and `Browser.removeServedFrame()`: what a screen needs to draw, for a
  signed-out reader, what the document origin's first frame says (its language, whether to hold it back while the session is
  read, and the hidden frame taken out once the app has its own).
