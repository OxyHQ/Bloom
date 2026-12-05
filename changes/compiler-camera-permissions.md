---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library has `Permissions` (`status` and `request` for `.camera`, `.microphone`, `.photos`, `.location`,
  `.contacts` and `.notifications`, answering `.undetermined`, `.granted`, `.denied` or `.blocked`), `PhotoPicker`, and the
  live camera: `CameraController` (`facing`, `flash`, `torch`, `zoom`, `flip()`, `capture()` giving a `CapturedPhoto` with its
  thumbnail) and `CameraPreview(camera:)`, on CameraX on Android and `getUserMedia` on the web. An Android app that uses the
  camera gets the CAMERA permission, a non-required camera feature and CameraX in its build, and no other app does.
- `DocumentPicker.pick` links on Android (the Storage Access Framework).
- `BottomSheet` takes `.presentationCornerRadius(_:)` and `.bleed()`, on Kotlin and the DOM: an attached panel with the corner and
  the edge-to-edge content of a camera.
