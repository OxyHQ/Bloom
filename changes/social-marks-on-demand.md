---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- `SocialButton` ships Oxy's mark and every provider's name and colour; the other marks (`social-marks.ts`, 46 KB) load the first time a
  button draws one, its glyph's square held at its size until then, so a page whose only social button is Oxy's never carries them.
