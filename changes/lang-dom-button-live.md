---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM, a `Button`'s material is live, as Bloom's web button's is (not baked as a surface in
  the flow), and clipped 1px out as Bloom's: a button with something drawn near it (a face beside
  it, a row above it) paints as on React. Its hover and press fills are on the edge light's layer
  over the body at rest, as Bloom's; disabled, both layers take the disabled fill, with no shadow.
  Avatars, Menus and DialogControls are now 0 px against React at 412, hovered too.
- A node's own rules in the DOM's stylesheet (`nodes.css`'s Avatar, AvatarGroup and text field
  parts) keep their page-only markers through the generator, so a page that does not draw the node
  leaves them out of its `bloom.css` (about 5 KiB less on a page with none).
