---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Bloom.Illustration`: SVG art as a typed tree in the standard library (groups with a transform
  matrix and a clip, paths filled and stroked with a solid colour or a user-space linear gradient,
  colours blended `strength` percent towards a theme role: `surface` is `primaryLight`, `vivid`
  is `vivid` (else `tint`), `secondary` is `secondary`), drawn by `IllustrationView(art, size:)`
  with react-native-svg on TS, painted once per theme. The DOM renderer reports it (B0960).
- `bloom gen illustrations <dir>… --out <dir> [--check]`: one `.bloom` view per SVG (an `.svg`, or
  an app's `.svg.json`), `<Name>Illustration(size:)`, each its own module so a web build loads only
  the art it draws. Art outside the subset fails, naming the file, the element and the attribute.
