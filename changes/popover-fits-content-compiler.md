---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the coordinator, 2026-12-18: the Compose backend draws a Popover as wide as its content, with `.frame(width: .full)` as wide as its view (`BloomPopover(viewWide = true)`)'
---

- Kotlin: `Popover(…).frame(width: .full)` is `BloomPopover(viewWide = true)`, as wide as the view; with no width the popover is as
  wide as its content.
