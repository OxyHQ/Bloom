---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- BloomSocial's seen ring and a highlight's ring are cut, not stroked or painted: `StoryMutedRing`, the border role filling the ring's box with all but its outer `STORY_RING_SEEN_WIDTH` (1) cut out, the same box as the unseen gradient's 2.5 stroke, so nothing moves when a ring turns grey; a highlight's cover no longer paints the page's colour round its face.
