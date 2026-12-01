---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AppLayout`'s `.navigationSidebar(Sidebar()…)` is Bloom's `AppShell` `sidebar`: the `Sidebar`'s
  surface, size, logo, search, theme toggle and footer, its rows still the destinations'. Below the
  sidebar's breakpoint Bloom draws it as the rail and the drawer, as it does any shell's sidebar.
- `Sidebar` takes `.contentAlignment(.start | .center)` and a footer drawn from whether it is
  folded to its icons: `.footer { collapsed in … }` (`.footer((collapsed) => …)` in TS), Bloom's
  `footer({ collapsed })`. `.footer { … }` without the parameter is a view, as before.
