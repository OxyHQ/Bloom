---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- `Image`, `Avatar`'s picture, a `Video`'s poster and a chat's photos load once they are near the viewport and decode off the main thread (`loading="lazy"`, `decoding="async"`): a feed's pictures below the fold no longer compete with the first screen's.
