import Foundation
import Testing
@testable import Bloom

#if canImport(CoreGraphics) && canImport(ImageIO)
import CoreGraphics
import ImageIO
#endif

/// `ImageManipulator`: the geometry every platform reads (`Fixtures/image-geometry.txt`, the TS runtime's `nextFrame` answers), and on
/// Apple platforms the pixels: a 2 by 2 picture (red, green over blue, yellow) cropped, mirrored, turned and scaled, written as a PNG
/// and read back.
@Suite struct ImageManipulatorTests {
  @Test func geometryAsEveryPlatform() throws {
    let text = String(decoding: Fixtures.data("image-geometry.txt"), as: UTF8.self)
    let lines = text.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !$0.hasPrefix("#") }
    #expect(lines.count > 20)
    for line in lines {
      let parts = line.split(separator: "|").map { $0.split(separator: " ").map(String.init) }
      let action = parts[0].compactMap(Double.init)
      let size = parts[1].compactMap(Int.init)
      let got: String
      do {
        let frame = try ImageGeometry.next(kind: Int(action[0]), values: Array(action.dropFirst()), width: size[0], height: size[1])
        got = ([frame.width, frame.height] + (frame.crop ?? [])).map(String.init).joined(separator: " ")
      } catch {
        got = "throws"
      }
      #expect(got == parts[2].joined(separator: " "), "\(line)")
    }
  }

  #if canImport(CoreGraphics) && canImport(ImageIO)
  typealias Pixel = [UInt8]
  static let red: Pixel = [255, 0, 0, 255]
  static let green: Pixel = [0, 255, 0, 255]
  static let blue: Pixel = [0, 0, 255, 255]
  static let yellow: Pixel = [255, 255, 0, 255]

  /// The 2 by 2 picture as a PNG in a `data:` URL.
  static func quadrants() throws -> BloomURL {
    let context = try ImageManipulator.context(2, 2)
    // A context's origin is its bottom left.
    for (pixel, x, y) in [(red, 0, 1), (green, 1, 1), (blue, 0, 0), (yellow, 1, 0)] {
      context.setFillColor(CGColor(srgbRed: CGFloat(pixel[0]) / 255, green: CGFloat(pixel[1]) / 255, blue: CGFloat(pixel[2]) / 255, alpha: 1))
      context.fill(CGRect(x: x, y: y, width: 1, height: 1))
    }
    let png = try ImageManipulator.encode(try #require(context.makeImage()), format: .png, quality: 1)
    return try #require(BloomURL.parse("data:image/png;base64,\(png.base64EncodedString())"))
  }

  /// The pixels of the image at `url`, rows from the top.
  static func pixels(_ url: BloomURL) throws -> [[Pixel]] {
    let data = try Data(contentsOf: try #require(url.foundationURL))
    let source = try #require(CGImageSourceCreateWithData(data as CFData, nil))
    let image = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
    let context = try ImageManipulator.context(image.width, image.height)
    context.interpolationQuality = .none
    context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
    let bytes = try #require(context.data).assumingMemoryBound(to: UInt8.self)
    return (0..<image.height).map { row in
      (0..<image.width).map { column in
        let at = row * context.bytesPerRow + column * 4
        return Array(UnsafeBufferPointer(start: bytes + at, count: 4))
      }
    }
  }

  @Test func readsTheSizeUpright() async throws {
    #expect(try await ImageManipulator.size(of: try Self.quadrants()) == ImageSize(width: 2, height: 2))
  }

  @Test func cropsMirrorsTurnsAndScales() async throws {
    let source = try Self.quadrants()
    let crop = try await ImageManipulator.manipulate(source, [.crop(x: 1, y: 0, width: 5, height: 1)], format: .png)
    #expect(crop.width == 1 && crop.height == 1 && crop.mimeType == "image/png" && crop.name.hasSuffix(".png"))
    #expect(try Self.pixels(crop.url) == [[Self.green]])
    let flipped = try await ImageManipulator.manipulate(source, [.flip(.horizontal)], format: .png)
    #expect(try Self.pixels(flipped.url) == [[Self.green, Self.red], [Self.yellow, Self.blue]])
    let upside = try await ImageManipulator.manipulate(source, [.flip(.vertical)], format: .png)
    #expect(try Self.pixels(upside.url) == [[Self.blue, Self.yellow], [Self.red, Self.green]])
    let turned = try await ImageManipulator.manipulate(source, [.rotate(degrees: 90)], format: .png)
    #expect(try Self.pixels(turned.url) == [[Self.blue, Self.red], [Self.yellow, Self.green]])
    let scaled = try await ImageManipulator.manipulate(source, [.resize(width: 6)], format: .png)
    #expect(scaled.width == 6 && scaled.height == 6)
    let fitted = try await ImageManipulator.manipulate(source, [.resize(width: 400, height: 200), .fit(maxSide: 100)], format: .jpeg, quality: 0.5)
    #expect(fitted.width == 100 && fitted.height == 50 && fitted.mimeType == "image/jpeg" && (fitted.size ?? 0) > 0)
    #expect(fitted.url.scheme == "file")
    for image in [crop, flipped, upside, turned, scaled, fitted] {
      let file = try #require(image.url.foundationURL)
      #expect(FileManager.default.fileExists(atPath: file.path))
      image.release()
      #expect(!FileManager.default.fileExists(atPath: file.path))
    }
  }

  @Test func throwsOnACropOutsideTheImage() async throws {
    await #expect(throws: ImageManipulatorError.self) {
      _ = try await ImageManipulator.manipulate(try Self.quadrants(), [.crop(x: 5, y: 5, width: 1, height: 1)])
    }
  }
  #endif
}
