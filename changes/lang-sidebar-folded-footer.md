---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Sidebar` takes `.contentAlignment(.start | .center)` and a footer drawn from whether it is
  folded to its icons: `.footer { collapsed in … }` (`.footer((collapsed) => …)` in TS), Bloom's
  `footer({ collapsed })`. `.footer { … }` without the parameter is a view, as before. As an
  `AppLayout`'s `.sidebar(Sidebar()…)`, Bloom's `AppShell` draws it as the sidebar, and below the
  sidebar's breakpoint as the rail and the drawer, its rows still the destinations'.
