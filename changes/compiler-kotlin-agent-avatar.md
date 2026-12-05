---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `AgentAvatar({ preset: "blue_beret" })` as the preset's still portrait, from
  Bloom's own renderer (`scripts/generate-agent-portraits.mjs`). A character that paints a part of its
  own, `.mood`, `.paused` and `.interactive` are reported when the file is emitted.
