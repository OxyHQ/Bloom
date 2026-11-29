---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- `LinkPreviewCard`'s cover image is decorative: it has `alt=""` on the web and is hidden from
  VoiceOver and TalkBack, since the card is a link named by its title drawn beside it. The
  cover had no `alt` at all, which Lighthouse's `image-alt` audit flagged.
