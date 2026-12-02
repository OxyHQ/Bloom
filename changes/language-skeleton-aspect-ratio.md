---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Skeleton("box").aspectRatio(r)` hands Bloom's `Skeleton.Box` its aspect ratio
  (`style={{ aspectRatio }}`), its height from its width, as a TSX skeleton wrote it (Mention's
  media grid and video skeletons). The modifier was dropped: a skeleton drew only its frame and
  corner.
