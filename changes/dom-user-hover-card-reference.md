---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `UserHoverCard` is the reference card: an optional banner across the top (`cover`; `""` is the popover fill) with the 64px avatar over its foot in a ring of the card's surface and the action on the right under it (without a banner, the avatar and the action share the top row), then the name (18, bold) with the badge after it, `@username`, the bio (text clamped to three lines, or the app's own view with its links), the counts in one row ("461 Following   11M Followers", each a button with `onPress`) and the footer. 300px wide, 16 on every side, in the flow; the activity footer and the stat tiles are gone. On its own, or in a bare hover card's panel, it is its own material surface in the colour it wears.
- `HoverCard`s with the same `.id` are one card: the pointer going from one trigger to another (an avatar, a name, a @handle) while it is open, or within its close delay, takes the same card there, sliding 180 ms by its transform, with nothing built or read again.
- A surface opened from inside a view with a colour or a scheme of its own (a menu, a popover, a hover card, a dialog, a sheet) lives inside that view, so the theme cascades to it by inheritance, live; at the end of the body otherwise, or when that view would hold a fixed surface wrong.
