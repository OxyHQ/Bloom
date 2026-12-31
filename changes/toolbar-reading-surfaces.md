---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the owner, 2026-12-29: share the reading gradient across toolbar layouts and keep compact tools opaque'
---

- `ShellPanel` shares one surface between its `PanelScroll` header and its
  bottom toolbar. Reading lists scroll behind both gradients by default.
  Use `surface: .opaque` to reserve compact tool rows at both edges. A photo
  cover fades to the same maximum coverage as a list on Android and iOS.
- Panel tabs, actions and editors share a single bottom edge. On Android a
  component can switch `.screenScroll` between a bounded canvas and a reading
  viewport without recreating the toolbar.
