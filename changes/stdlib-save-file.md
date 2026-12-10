---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `saveFile(data:name:type:)` (`Documents.bloom`, SwiftUI's `fileExporter`): text saved as a file the person keeps. The web downloads it (an `<a download>` over a `blob:` URL), Android asks where to put it (the Storage Access Framework's `ACTION_CREATE_DOCUMENT`, the name filled in, through `BloomResults`) and writes it there; false when the person backs out, a throw where there is nowhere to save.
