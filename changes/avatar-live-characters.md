---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AgentAvatar` on the DOM draws every character, as the kit's `VectorCharacterAvatar` did: a look built from its parts
  (`shape`, `eyes`, `eyewear`, `accessory`, `eyeSpacing`, no preset; a gemie's own) is drawn live by the runtime's engine
  (`agent-avatar-engine/live.ts`) over its catalogue (`src/agent-avatar-catalog/`, one module per asset and payload, written by
  `scripts/avatars/catalog.ts`), both loaded the first time a page draws such a character. Each frame of a clip is made the
  first time it plays and kept, shared by every avatar of the same look and mood. `.mood(.sad)` (the kit's `vector-mood.ts`)
  shakes the head once and leaves the character dejected over every clip; under reduced motion it is the settled still.
  `AvatarGroup` draws a member built from parts as a character too.
