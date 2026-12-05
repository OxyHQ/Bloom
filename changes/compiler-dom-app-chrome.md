---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A file of a package the app depends on by path sees the standard library and BloomUI's nodes as the app's own do (it was checked
  with neither, so `VStack(alignment:spacing:)` and `Codable` failed in a library's module), using the app's copy of the library.
- A view with its own `init` is no view with a handle (`B0960 … a view with a handle` for `public init() {}`).
- The DOM draws `.tabBarStyle`, `.replacesBottomBar`, `.navigationBarBackButtonHidden`, `.offset` and the top toolbar's `.titleVisual`,
  `.titleLayout`, `.titleAppearance` and `.titleReveal`.
