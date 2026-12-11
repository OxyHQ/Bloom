---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Browser.rememberSignedIn(_:)`: whether the reader is signed in, kept for the page's next first paint (no cookie), so a server's
  first frame for signed-out readers is never shown to someone signed in. Nothing off the web.
