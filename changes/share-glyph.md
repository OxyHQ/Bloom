---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.share`, `.share2` and `.shareForward` draw a share glyph again (Remix Icon 4.5.0's share-2, a box with its arrow out, and
  share-forward), not Meta's paper plane, which is send's (`.sendPlane`, Chat): a post's share, a clip's, a feed's or a list's
  showed the send glyph. A test holds a post's actions and send to a glyph each.
