---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`HapticsPreference.shared` (`enabled`, `setEnabled(_:)`, `reset()`) and `Haptics.isAvailable`'
---

- `HapticsPreference`: whether presses vibrate, as the person chose it, kept across launches in a `KeyValueStore`
  (`bloom.haptics`) as `Appearance` keeps the appearance. A settings screen's Haptics row reads `HapticsPreference.shared.enabled`
  (observed) and writes `setEnabled(_:)`, which keeps the choice and applies it to `Haptics.isEnabled` at once; `reset()` forgets
  it. `Haptics.isEnabled` starts from the kept choice (true when there is none), so an app starts with it without naming the
  preference. `Haptics.setEnabled(_:)` stays the moment's switch and keeps nothing.
- `Haptics.isAvailable`: whether presses can vibrate on this platform, from the runtime: true on Android and iOS, false on the
  web and in a test, so a settings screen greys its Haptics row where it cannot (no app-local `hapticsAvailable()`).
