---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ImageManipulator` in the standard library, expo-image-manipulator's `manipulateAsync` in Bloom's shape and the same on every platform: `try await ImageManipulator.manipulate(url, [.crop(x:y:width:height:), .resize(width:height:), .fit(maxSide:), .rotate(degrees:), .flip(.horizontal)], format: .jpeg | .png | .webp, quality: 0.85)` reads an image from a URL (a picker's `content:`, `file:` or `blob:`, an `https:` or `data:` one), turns it upright by its EXIF orientation, applies each action in order and writes a file the app owns (`ManipulatedImage`: its `url`, `name`, `width`, `height`, `size` and `mimeType`, ready for `HTTPClient.upload(file:)`; `release()` lets it go). `ImageManipulator.size(of:)` reads an image's upright size. The web draws into a canvas (`createImageBitmap`, `OffscreenCanvas` or `<canvas>`, `toBlob`), Android into a `Bitmap` through a `Matrix` (`compress`), iOS through ImageIO and Core Graphics; the geometry (crops clamped to the image, a missing side keeping the aspect ratio, a turn growing to its bounds) is one table every platform checks (`runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt`). A JPEG lays what is clear on white, and where WebP cannot be written the image is a JPEG.
