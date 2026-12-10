---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `ButtonGroup` only arranges Buttons: its island is exactly as high as a Button alone where it stands, and a group of one is the Button
  alone. In a top toolbar the island was a fixed 44 while the bar's glass circles are the floating size (36 under a fine pointer), so Mention
  Home's notifications in a one-button group stood 8 px taller than Search and the menu beside it. The group now stands at the control
  scale's size (`--bl-group-h`: `md`, the floating size in a top toolbar, `.size` otherwise), and a Button in it keeps all its own geometry
  (its width, square or circle, padding, label inset, glyph): the segment rules that redrew it (a width of the group's height, a labelled
  segment's 12 with no label inset, a second copy of the body rule for a menu's button) are gone; the group takes only the body (one island
  for all) and the target's edges segments share. The video player's grouped controls are the same glass Button as its play island.
