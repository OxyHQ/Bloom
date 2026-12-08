---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })` draws on the DOM
  (was B0960): a switch on the app's own button, `subtle` and `support` at `sm` by default, its two labels in one cell so it never
  jumps, the shown one sliding in 8 and fading over 180 ms (none under reduced motion), the pressed paint while following. Its
  press writes the binding's opposite and never reaches a pressable around it; loading or disabled, it takes none. As Android's.
