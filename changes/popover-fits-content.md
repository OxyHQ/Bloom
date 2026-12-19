---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
existing: changed
approved: 'the coordinator, 2026-12-18: a content popover (a picker, a calendar, a card) sizes to its content as SwiftUI''s does; one as wide as its trigger cut off DateRangePicker''s months and Apply, and every popover wider than its view the same way'
---

- A `Popover` with no width of its own is as wide as its content on the web and Android, as SwiftUI's is on iOS (at most the window
  less 8 each side); it was as wide as the view it hangs from and clipped what was wider. `.frame(width: .full)` keeps the old width
  for a list that belongs under its field (Mention's composer suggestions), and `.frame(width: N)` is still N.
  `.frame(width: .fit)` (BloomUI's HomeSearchBar panel) is what every popover now is; it still compiles and asks for nothing more.
