---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`sanitizeHTML(…)` and `HTMLContent(content:label:)` on iOS"
---

- iOS: the standard library's `HTML` works on iOS. Its sanitizer is HTML.bloom itself, compiled by the Swift backend into the
  runtime (`runtime/ios/Sources/Bloom/HTML.generated.swift`, which a test keeps equal to what the backend writes), so the web,
  Android and iOS read and clean a stranger's markup with one source; BloomUI's `HTMLContent` draws a `SafeHTML` in a `WKWebView`
  with the page's JavaScript off, a store of its own, a content rule list that blocks every load but the routed pictures (in place
  before the document loads) and every link opened outside.
