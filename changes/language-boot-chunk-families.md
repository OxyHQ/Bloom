---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A web bundle that tree-shakes keeps only the inputs a page draws. Each input constructor
  declares its own renderer (`defineControl`), and `Checkbox`, `RadioGroup`, `Segmented` and
  `Picker` are modules of their own, so a page with a `TextField` no longer carries Bloom's radio,
  segmented control, select or checkbox. `screen()` is likewise a module apart from `layout()`, so
  a screen route carries none of the navigators (`AppLayout`, `TabView`, `Stack`). The subpaths are
  unchanged.
