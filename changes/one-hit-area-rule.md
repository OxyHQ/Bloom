---
package: '@oxy.so/bloom'
bump: minor
section: Changed
---

- One hit-area rule for `Button`, `Switch`, `Checkbox` and `SegmentedControl` (`styles/hit-target`): under a finger a control's target reaches 44pt (48dp on Android), its drawing unchanged; under a fine pointer (a desktop browser, an OxyOS window) the control is its own target, never below WCAG 2.5.8's 24px; in a track the gap between two controls goes half to each, so their targets meet. Each family had its own rule: Button's tables reached 44, Checkbox took at least 8 all round, Switch a fixed 8 and a segment none. Native applies it as `hitSlop`; the web, which drops `hitSlop`, as an invisible box around the control (`data-bloom-hit-target`), so a switch, a checkbox and a segment now reach 44 under a finger on the web too, without moving the layout. In an OxyOS window (a pointer) a native `Button` no longer takes the touch slack.
