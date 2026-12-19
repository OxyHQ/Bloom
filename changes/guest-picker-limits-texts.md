---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'GuestPicker(limits:titles:descriptions:) (import HomeSearch)'
---

- BloomUI's `GuestPicker` takes a cap for each kind of guest (`limits: GuestLimits(pets: 2)`, over `max`) and the app's own title
  and line for any kind (`titles:`, `descriptions:` as `GuestTexts`); a kind left out keeps BloomUI's.
