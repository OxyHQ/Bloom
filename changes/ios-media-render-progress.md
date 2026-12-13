---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `MediaRender`'s `compose`, `join` and `transcode` hear `onProgress` on their caller's actor, as the runtime's other progress does (`HTTPClient.putRange`, `Documents.fetch`): an app function that is no actor's hands its own progress on with nothing sent (oxy's `encodedForUpload` stopped Gemies' iOS build).
