---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Swift now implements the off-web contract of `Browser`'s first-frame, language and page scroll APIs. In particular a session can read `Browser.interfaceLanguage` on startup without treating the system locale as an explicit request by a web host.
