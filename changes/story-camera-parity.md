---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The camera frames a story as it is shown: its preview and its photos are 16:9 (portrait 9:16), so a photo fills a story's frame
  as it was framed, and a front camera's photo is mirrored as its preview is (Instagram's and the system camera's way), its
  thumbnail too.
- `PhotoLibrary.recent(limit:)`: the device's newest photos and videos, newest first, read in place (`MediaStore` on Android, with
  the photos permission; none on the web): a camera's gallery tile, an in-app picker's grid.
- `CameraShutter(onZoomDrag:)`: while a video records, a slide up from the shutter says how far (Instagram's zoom), and
  `cameraShutterZoom(rise:)` turns it into a zoom from 1 to 8.
