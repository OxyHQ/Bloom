---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `GuestPicker` node is gone, with the `guestPickerSize` tokens only it took: no renderer drew it. It is BloomUI's now,
  `GuestPicker` in `import HomeSearch`, on BloomUI's Stepper.
