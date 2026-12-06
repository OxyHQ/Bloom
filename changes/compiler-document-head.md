---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.documentTitle`, `.documentMeta`, `.documentLink`, `.documentLanguage` and `.documentStructuredData` on the DOM. Android: `.documentTitle` sets the activity's title while the view is composed (`BloomDocumentTitle`) and puts the previous one back; the other four draw nothing there. SwiftUI drops all five (no document).
