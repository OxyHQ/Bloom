---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Command`, `Kbd` and `Breadcrumb` on iOS'
---

- SwiftUI now renders `Command`, `CommandGroup` and `CommandItem`. The palette filters grouped or individual commands,
  accepts a bound query and custom filter, skips disabled commands during keyboard navigation and runs a choice after
  dismissal. `Kbd` displays Apple key symbols and a separate key cap for each step in a sequence.
- `Breadcrumb` and `BreadcrumbItem` support links, actions, custom titles, separators and context menus on iOS. Long trails
  scroll horizontally by default. With `.collapses()`, earlier pages move into a menu as the available width shrinks.
