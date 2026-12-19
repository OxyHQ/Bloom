---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'an iOS app that uses AudioStream, LiveAudio or Notifications.pushToken'
---

- The iOS project writes `UIBackgroundModes` from what the app uses, as Android's manifest permissions are, and no key for an
  app that needs none: `audio` for an app that uses `AudioStream` (a call) or `LiveAudio` (a live room), so the call keeps
  sounding and listening when the person leaves the app or locks the phone, and `remote-notification` for an app that
  registers for pushes (`Notifications.pushToken`, `.onPushTokenChange`). `voip` is written by nothing: it is PushKit's VoIP
  push, which no Bloom API receives yet.
