---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `$reactView(View)` (`/dom/react`): a DOM view as a React component, mounted through
  `BloomDomHost`, with the view itself as its `$dom`. `$dom(View)` (`/dom`) is that function for
  another DOM module's view, and an error naming a view built for React. The host injects the
  runtime's stylesheet once, following the app's mode (the root's `dark` class).
- `BloomDomHost` reads each prop when the view first reads it, so a prop React gives only later
  (an optional one), or stops giving, updates the view like any other.
