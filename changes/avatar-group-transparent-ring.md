---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AvatarGroup(…).ringColor(.transparent)`: a stack with no ring, its faces the whole size and overlapping by a third with no gap
  between them (the old kit's `ringWidth={0}`), for a facepile over a picture where no surface colour is behind it (Mention's Clips
  "Following" tab). The DOM, Compose and SwiftUI draw it alike; every other ring colour keeps the 1 point ring.
