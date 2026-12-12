---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomSocial's `StoriesTray` takes live rooms (`rooms: [StoryRoom]`, `roomColors`, `onRoom`), drawn after the reader's own tile and
  before the people as Twitter's Spaces sat in its fleets row: `StoryRoomTile`, a capsule in the live colour with the room's first two
  people's faces overlapping (`StoryRoomFaces`, on `AvatarGroup`), "+N" for the others, the room glyph on a disc cut into its corner
  and the room's name under it (`storyRoomName`: the title, else "Alex", "Alex + Sara", "Alex +3"); `storyRoomLabel` reads
  "<name>, live with N people".
