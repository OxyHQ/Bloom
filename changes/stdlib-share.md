---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `share(url:title:text:) async -> ShareOutcome` (`Browser.bloom`, SwiftUI's `ShareLink`): a link handed to the system's share sheet, the web's `navigator.share` and Android's `ACTION_SEND` in the chooser (the text before the link, the title as the subject); where there is no sheet, or it fails, the text and the link are copied and the answer is `.copied` for the caller to say so; `.dismissed` when the person closes the web's sheet, `.failed` when neither could take it.
