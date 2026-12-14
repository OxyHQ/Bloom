---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `KeyValueStore.onExternalChange(key) { value in … }`: told the value at `key` each time another tab of the same web origin writes it
  (the browser's `storage` event; `none` when it is removed, and a `clear()` elsewhere is told as the value now there); returns the call
  that stops it. A tab keeps what it read when it was opened, so state made from a store follows the tab that changed it instead of
  writing its old copy back over the change. Android and iOS run one process whose writes are its own: nothing is told there.
