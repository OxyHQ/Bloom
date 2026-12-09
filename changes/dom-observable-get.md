---
package: '@oxy.so/bloom-language'
bump: patch
section: Added
---

- `Observable.$get(field)`: a field read the DOM runtime tracks where it runs (the computation around it draws again on the field's `$set`); bloomc emits it for a model read outside a view's `$observed`.
