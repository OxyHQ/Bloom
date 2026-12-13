---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.focused($on)` on any view (SwiftUI's `.focused`), not only a field: whether the D-pad's or the keyboard's focus is on the view or
  inside it, both ways; setting it true moves the focus there (a TV page's Back to its first card, the card a person came from), on
  Android (`bloomFocused`) and the web.
- A `Menu` on a TV is the anchored panel under its control, never the engine's glass menu: opened from the D-pad its first row has the
  focus, its rows wear the focus look and Back closes it.
- BloomUI's `TVTabs` (the `TVShell` module): a TV page's tabs as pills, the one in front filled, chosen as the D-pad's focus moves onto
  them; one focus section, entered at the tab in front.
