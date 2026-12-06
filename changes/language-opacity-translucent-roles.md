---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The translucent colours of the theme are language colours: `primarySubtle`, `secondarySubtle`, `tertiarySubtle`, `successSubtle`, `warningSubtle`, `errorSubtle` and
  `infoSubtle` (the 13% light / 24% dark tints behind a pill or a badge, the pair of `primaryText`, `successText`...).
- Fixed: `.opacity(token)` over a colour that is already translucent. The React host set the alpha (`withAlpha`: a 13% tint at 5% was 5%), where the DOM and CSS multiply it
  (0.65%); the host now multiplies (`withOpacity`), the same for an opaque colour. `list-paint.web.test.tsx` holds every role at every named opacity.
