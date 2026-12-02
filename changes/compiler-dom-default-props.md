---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The DOM renderer: a view whose props all have a default, called with none (`Badge()`), drew a
  blank page, because its function read `props.label` off `undefined`. Its props now default to none
  (`props: BadgeProps = {}`), by the same rule as the React path's `props?`.
