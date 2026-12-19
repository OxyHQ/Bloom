---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
opt-in: '`PhotoLibrary.save(bytes:name:mimeType:)`'
---

- `PhotoLibrary.save(bytes:name:mimeType:)` saves a picture or a video the app holds as bytes (a canvas's render) into the device's
  photos, and `PhotoLibrary.save(_:name:mimeType:)` also takes an `https:` address, downloaded first: Android writes it into
  `MediaStore` (no permission on Android 10 and later), iOS adds it through Photos (asking only to add; the Info.plist gets
  `NSPhotoLibraryAddUsageDescription` when the app saves), the web downloads it (another origin's image fetched first, as a
  browser downloads only its own). iOS had no `PhotoLibrary.save` before. A remote address passed to `save` used to fail on
  Android and download nothing on the web for another origin.
