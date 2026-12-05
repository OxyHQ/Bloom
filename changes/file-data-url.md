---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `FileData.dataURL(of:mimeType:maxSide:quality:)`, `CapturedPhoto.dataURL(maxSide:quality:)` and `PickedDocument.dataURL(maxSide:quality:)` read a picked or captured file into a `data:` URL, optionally scaled down and written as a JPEG (Android and the DOM).
