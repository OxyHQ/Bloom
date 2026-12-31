---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'VideoCallStage, CallScreen(largeControls:) and CallControlsRow(largeControls:)'
---

- BloomUI's `VideoCallStage` displays a remote participant and an optional local preview.
  With `tiled: true`, it reserves space above and below the app's participant grid for the
  title and controls.
- `CallScreen` and `CallControlsRow` accept `largeControls: true` for 56-point buttons with
  24-point glyphs. In this mode the voice screen adapts to short windows and keeps the
  running timer readable without announcing every tick.
