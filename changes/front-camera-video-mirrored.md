---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android the front camera's video is mirrored as its preview and its photos are (CameraX's `MIRROR_MODE_ON_FRONT_ONLY`): a
  recording, a clip's part and a boomerang came out flipped against what the person saw.
