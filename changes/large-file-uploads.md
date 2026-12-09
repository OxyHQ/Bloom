---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- What a large upload and a video upload need, on the DOM and Android: `HTTPClient.putFileRange` PUTs bytes `start..<end` of a picked file straight to a presigned URL (a storage multipart part) with nothing of the caller's, no header and no credentials, streamed with the bytes sent reported, its status the caller's to read (a 403 is an expired URL); `FileDigest.sha256(of:)` hashes a file a slice at a time, never whole (an incremental SHA-256 on the web, `MessageDigest` on Android), as an upload addresses a file before it sends it; and `VideoProbe.metadata(of:)` reads a video file's upright frame and length before it is played or uploaded (a detached `<video>` reading only its metadata on the web, `MediaMetadataRetriever` on Android), what tells a vertical clip from a wide video.
