---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.headingLevel(n)` on any view (a `Text`, a stack) is a heading for assistive technology and nothing drawn: `role="heading"` with its
  `aria-level` on the DOM, `.accessibilityHeading(.hN)` with the header trait on SwiftUI (`bloomHeadingLevel`). A top toolbar keeps it as
  its title's level, and a screen gives it to its top toolbar. It no longer warns "does nothing on this node".
- A modifier a node does not take warns once for each modifier and kind of node, never once a build: a view built again and again cannot
  flood the console.
