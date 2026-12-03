---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view where TS takes a React element beside something else (`icon: ReactNode |
  IconComponent`, chart-cards' `ChartIcon`; `trailing?: ReactElement | string`) crosses as an
  element, `toElement(view)`, as where TS takes only an element. Before, it was handed over as
  the language's node, and TS or the screen failed.
- A `func … -> ReactElement` (or `-> ReactNode`, imported from `"react"`) returns its view as an
  element; before, it returned the language's node.
