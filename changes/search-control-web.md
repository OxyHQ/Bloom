---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, `Search` exposes an editable searchbox. Clear resets the bound text and keeps focus
  when the app supplies no handler. Escape clears a regular query before dismissing the dialog.
  A submitted query in a floating toolbar can be cleared without reopening the keyboard first.
- A field requesting focus as a drawer closes receives the caret once the panel becomes interactive.
- Extra-large text fields preserve their 56 px height on desktop and touch screens. The editor
  honors the field’s explicit text weight.
