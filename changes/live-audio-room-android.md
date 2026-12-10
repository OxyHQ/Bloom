---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `LiveAudioRoom` joins its rooms on Android: an app that compiles `LiveAudio` declares LiveKit's Android SDK (`io.livekit:livekit-android:2.31.0`, its audio routing read from JitPack for the `com.github.davidliu` group alone), `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`, and takes out the SDK's camera permission (unless the app's own `Camera` asks for it), its screen-capture permission and service, and keeps the JNI glue WebRTC loads by name from R8. The room connects with the token, plays every other participant, tells its state (`.disconnected` once and last), who is in it and who is speaking on the main thread, and publishes the microphone only when asked, as the web's does.
