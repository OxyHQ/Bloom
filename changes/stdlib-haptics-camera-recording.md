---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Haptics.selection()` and `Haptics.impact(.light | .medium | .heavy)`: a short tap of the vibration motor (Android's predefined
  effects with the app's `vibrate` permission, `navigator.vibrate` on the web where the browser has it), held off by
  `Haptics.isEnabled`.
- The camera records videos: `CameraController.startRecording(audio:)`, `stopRecording() -> RecordedVideo?` and `isRecording`
  (CameraX's `VideoCapture` bound beside the photo use case where the device takes the three, `camera-video` added to an app
  that compiles `Camera`; `MediaRecorder` over the preview's stream on the web, silent there).
- BloomUI's `CameraShutter` (MediaParts): a tap takes a photo, a press held records, the disc becoming a red square and the ring
  filling over the recording's limit (`cameraShutterFill`, `cameraShutterDone`).
