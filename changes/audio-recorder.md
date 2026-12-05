---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AudioRecorder` records the microphone to an m4a (the web's, a webm) with the voice's level as it goes (`onLevel`, 0 to 1), after asking for the permission; the build declares `RECORD_AUDIO` only for an app that uses it (Android and the DOM).
