---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Web: a view that fills the width or the height (`.frame(width: .full)`, `.frame(height: .full)`) keeps filling it with its
  `.overlay(…)`: the overlay's cell takes the view's room. It hugged the view, so a full-width box with an overlay was as narrow as
  its content and centred in its column: FileUpload's upload box, its progress round its edge, was 175 wide in a 363 column on the
  Pixel.
