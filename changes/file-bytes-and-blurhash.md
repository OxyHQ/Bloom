---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `FileBytes` and `FileWriter` (Documents): a file's bytes a slice at a time, never held whole, as standard base64, for an app
  that seals a file itself (end-to-end encrypted attachments). `FileBytes.read(_:offset:length:)` and `size(of:)` read a picked,
  written or fetched file (`blob:`/`data:` on the web; `content:`/`file:` on Android, seeking where the provider gives a file
  descriptor; `file:`/`data:` on iOS); `FileBytes.fetch(_:headers:name:mimeType:cancellation:onProgress:)` streams a GET into a file
  the app owns (a `blob:` URL; `cacheDir/bloom-files`; the temporary directory's `bloom-files`), throwing on a non-2xx answer or a
  cancel; `FileBytes.save(_:name:mimeType:)` keeps a file as `saveFile(data:)` keeps text (`<a download>`, `ACTION_CREATE_DOCUMENT`
  copied streaming, the document picker's export). `FileWriter.create(name:mimeType:)`, `append(_:)`, `finish()` and `discard()`
  write one a slice at a time into a `PickedDocument`; `PickedDocument.release()` deletes an app-owned file on Android and iOS (only
  one inside `bloom-files`) and revokes the `blob:` URL on the web. Android's reads and writes run on `Dispatchers.IO`.
- `BlurHash` (a module of its own): `encode(_:componentsX:componentsY:)` hashes the image at a URL (read as `ImageManipulator` reads
  it, scaled down to at most 32 px on its longer side: the web's canvas, Android's `Bitmap`, iOS's Core Graphics),
  `encodePixels(_:width:height:componentsX:componentsY:)` hashes RGBA pixels, `pixels(_:width:height:)` decodes a hash, and
  `image(_:width:height:)` draws one as a 24-bit BMP `data:` URL an `Image` shows as a placeholder. The hash, its base 83 and the
  BMP are written in Bloom, the same on every platform, and give the reference implementation's hashes and pixels.
