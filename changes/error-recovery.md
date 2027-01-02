---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- `ErrorBoundary` uses the surrounding theme and compact `EmptyState` inside a page. Outside the theme provider, built-in recovery follows the system appearance. Custom fallbacks still take precedence.
