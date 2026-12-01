---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `AvatarGroup(items)`, Bloom's `AvatarGroup` without React, its members drawn by
  the DOM's `Avatar`: a stack of rings, a `row`, a `cluster` (Bloom's packing, ported and checked
  against it) and a `conversation`'s grid; past `.max` a `+N` disc (`.total`, `.overflow`);
  `.initials()`, `.ringColor`, `.shape`, `.spacing`, `.size`, `.label`, `.variant`. Its stylesheet
  is kept only on a page that draws one.
- The DOM's `Avatar` draws a ring over its edge for a group's shaped member, and `.spacing` reaches
  a node's own spacing first.
