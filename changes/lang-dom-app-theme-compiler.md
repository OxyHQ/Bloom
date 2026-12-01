---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Package.bloom`'s `App(theme: .blue, themeStorageKey: "app.bloom.theme")`: the app's colour preset
  (one of Bloom's; another name is B0811) and where Bloom's theme provider persists the reader's
  theme.
- `bloom build web --renderer dom` bakes `bloom.css` from the app's preset, with the page's
  installed `@oxy.so/bloom`. With a storage key it also writes `bloom-theme-<preset>.css` for each
  other preset (what that preset draws differently), and the page links the reader's saved one
  before it mounts, so the page draws the theme the reader chose, as the React app does once it
  runs.
