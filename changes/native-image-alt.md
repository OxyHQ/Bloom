---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Image(url, "Ada's avatar")` passes its second argument as the image's alternative text
  (`alt`, `""` for a decorative image) instead of its content fit, and `.onError { _ in … }` reaches
  the runtime's `Image(onError:)` (Mention's profile link favicons and community icons).
