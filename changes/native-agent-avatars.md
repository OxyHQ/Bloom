---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The language's `AgentAvatar` is alive and painted on Kotlin and in the DOM: `{ preset, color, bodyColor, accessory }`
  are all read (it drew the preset's own blue and ignored the rest), it idles, `{ reactionKey, workingKey, idleKey,
  entranceKey, workingCycles }` play its clips, `.portrait()` and `.paused()` hold it still and `.interactive()` plays
  the reaction on a tap. The frames are baked from Bloom's own renderer (`scripts/generate-agent-avatars.mjs`).
- `AvatarGroup` takes gemies (`preset`, `color`, `bodyColor`, `accessory` on the app's member struct) and has the
  `.conversation` layout and `.motion` on Kotlin and in the DOM.
- `AgentAvatarSelection(character, $selected, label)` with `.size`, `.selecting`, `.revealOnHover` and `.onToggle`: the
  character that is also a checkbox, on Kotlin and in the DOM.
