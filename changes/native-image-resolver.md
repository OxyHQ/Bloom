---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: an image source that is not a URL (an Oxy file id) loads through the app's resolver, as
  Bloom's `ImageResolverProvider` does on React Native. The host registers one before its first
  frame with `registerImageResolver { id, variant -> … }` (Mention: `cloud.oxy.so/<id>?variant=…`).
  `Avatar` (and so each `AvatarGroup` face) resolves at its `variant`, `thumb` by default, and
  `Image` at full size. An id with no resolver, or one it has no URL for, is no picture: the avatar
  draws its initials. `isImageUrl` matches Bloom's (http(s), `data:`, `blob:`, `file:`, a
  root-relative path).
