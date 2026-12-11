---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Item(…).avatar(picture, shape?)`: a menu row takes a `DestinationAvatar` and a silhouette (`ShapeName`, or a choice between two:
  `personal ? .circle : .squircle`), lowered to the DOM's `m$avatar` and to Compose's `Item(avatar:avatarShape:)`.
