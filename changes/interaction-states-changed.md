---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A `ListItem`'s press, a `DataTable` row's hover and press, a `NavigationLink`'s press and BloomUI's sidebar and settings rows are
  the shared interaction states: the wash in place of the selected fill (a list row), the muted fill (a table row), a scale and a
  fade (a link) and the popover fill (a sidebar row). A `SidebarRail` item's hover is still its indicator's, and a `TreeSection` row's
  its whole line's.
