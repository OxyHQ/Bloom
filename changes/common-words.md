---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Bloom's own words (Back, Cancel, Close, Try again, Done, Save, Delete, Edit, Share, More, Remove, Search, Send, Copy, Add, OK, Next,
  Loading…), translated in Mention's fifteen languages (`runtime/assets/strings.json`) and registered under `bloom.` in each language a
  build ships, after the app's and its packages' catalogs: `String.common(.cancel)` reads one (`CommonString`). A `TopToolbar` that names
  no `.backLabel` is named with Bloom's "Back" on every host, and `Button(icon: .close)` without a label is named by its glyph's word
  (close, more, share, edit, delete, add, search, copy, back, send).
