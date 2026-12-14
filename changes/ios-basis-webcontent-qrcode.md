---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- iOS: `.basis(length)` (BloomUI's `bloomBasis`: a stack child's length before the room left is shared, over a flex's own basis), as the web and Android have it; oxy's account dialog stopped Gemies' iOS build on it.
- iOS: `WebContent` in BloomUI, a `WKWebView` with Android's rules: the page's origin and the allowed ones only (another opens in the browser), the `{"bloom":"connect"}` port after each load while the app listens, messages from allowed origins only, the app's messages at the page's origin once it has loaded, `autoplay` and `pictureInPicture` permissions.
- iOS: `QRCode.encode(text)` is no longer cast to `JSONValue` (the cast is a JSON codec's only), so `if let code = QRCode.encode(…)` compiles.
