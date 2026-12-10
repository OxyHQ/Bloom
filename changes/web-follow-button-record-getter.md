---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `FollowButton($following, { label:, followingLabel:, accessibilityLabel: … })` draws its labels on the DOM when a field reads state or the locale: the compiler hands that record as one getter, which the button read as a plain record, so every such button said `Follow` and `Following` (a pack's "Follow all", an Oxy button's "Subscribe") and was named by them. Each field is now read through the getter.
