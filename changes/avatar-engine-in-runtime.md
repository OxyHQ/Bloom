---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The agent avatar renderer is the runtime's own: the character resolution, the composer and `renderVectorFrame` are
  ported from the React kit to `src/dom/agent-avatar-engine/`, its vector assets are in `assets/avatar-vectors/`, and the
  presets' frames are baked by `scripts/avatars/bake.ts` (it was the root `scripts/generate-agent-avatars.mjs`, over the
  kit). The baked frames are unchanged byte for byte.
