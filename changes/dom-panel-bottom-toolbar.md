---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- DOM: `.bottomToolbar(view, { foot: "bleed" })` (the bar pads its own foot, as Android's host reads it) and `{ scope: "panel" }` (the bar belongs to a panel around its whole stack of screens, not to one screen: an app shell's sign-in banner). A panel's bar is held by the page's own rule (the last row of the host's grid over the screen when bounded, `sticky` at the window's foot in the document) and its scroller keeps the original's 16 of clearance past it. `AppShell(footer:)` is this one toolbar in every layout.
