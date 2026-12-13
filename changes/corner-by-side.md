---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.corner` by side on every runtime: a view's several `.corner`s are one shape, each setting the corners its side names over what an
  earlier one gave them (`.corner(.xl).corner(.xsPlus, .trailing)`: round outside, tight on one side). Android draws them as one
  `CornerRadii` (its clip, background, border, ring and focus look), iOS as one `UnevenRoundedRectangle` (`bloomCorners`); two clips
  had cut each corner by the larger radius. The web writes each corner's longhand (`corner-sides.test.ts`), where a side's `.corner`
  had rounded every corner.
