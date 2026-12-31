---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- Import `CameraUI` and place a button or menu in `CameraSheet(presented:onCapture:)`
  to take a photo in the app. The same source opens a bottom sheet on a phone
  and a bounded dialog in a wide workspace. Use `CameraView` inside your own host.
- Choose `.menuStyle(.prominent)` for a short list of actions with larger icons.
  A `BottomSheet` can set its backdrop independently of its own fill.
