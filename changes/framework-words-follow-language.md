---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
existing: changed
approved: 'the owner (Nate), CTO-78, 2026-12-16: a language picked in an app must show the whole interface in it, so the framework's own names follow the language in every app'
---

- The framework's own accessible names and labels follow the interface language instead of being English literals: a text
  field's "Show password", "Hide password" and "Clear search query", a search's "Search" and "Close", a toast's "Close" and
  "Notifications", a code block's "Copy" and "Copied", a task's "Done" and "To do", a breadcrumb's "Breadcrumb" and "Show more",
  a menu's "Menu", a skeleton's "Loading", a chip's "Remove", a dialog's "Dismiss dialog", the "Resize panels" separator, a
  chat's "Typing", "Photo" and "Album of N photos", a deck's "Reorder", an avatar group's "N more", and the sidebar's
  "Sidebar", "Collapse sidebar", "Expand sidebar", "Close sidebar", "Mode", "Switch to X" and "X menu" and the drawer's
  "Close menu". Android's and SwiftUI's own defaults ("Clear search query", "Show password", "Close media viewer", "Loading"…)
  say the same words. A label the app gives (`.label(…)`, `SidebarMessages`) still wins.
- `CommonString` gains 28 words and `String.common(_:args:)` takes the `{name}`s of a word that has them (`.switchTo`'s `{label}`);
  `runtime/assets/strings.json` has them in all fifteen languages. The web runtime's generated `TEXT_FIELD_WORDS` and
  `COMMON_WORDS` English tables are gone: `bloomWord` reads the catalogs.
