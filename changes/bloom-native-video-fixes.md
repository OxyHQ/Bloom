---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A video bundled with the app plays in a release `bloom build android`: React Native names it
  in `res/raw` (`assets_videos_intro`, no scheme), which Bloom's player now opens as the APK's
  resource instead of a file of that name.
- `useVideoPlayer` (the `expo-video` shim) under Strict Mode: the player React's effect replay
  released is replaced by a new one for the same source, so the video shown can play.
- After a fatal playback error the player keeps reporting `error`, not `idle`.
