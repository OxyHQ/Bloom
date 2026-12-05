---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Tab(...).badge(.dot)` and `.badge(TabBadge.count(3).tinted(.danger))` on a `NavigationStack`'s tabs: a mark on the tab that something new is there (ChatGPT's green dot on its dot tab). A dot is 6.5 dp across, a count a 16 dp pill (`99+` past 99), both in a tone (`TabBadgeTone`: accent, success, warning, danger, info) over a cut in the glyph; the tab is announced as `<title>, New activity` or `<title>, 3 new`. Kotlin and the DOM.
