// Bloom (media): `ImageManipulator`, an image changed and written again (ImageManipulator.bloom), as the web's canvas
// (`image-manipulator.ts`) and Android's Bitmap (`ImageManipulatorExterns.kt`) do it. The image is read from its URL (`file:`, `https:`,
// `data:`), decoded upright by ImageIO (its EXIF orientation applied), each action drawn by Core Graphics into a bitmap of the size
// `ImageGeometry.next` gives (the same geometry every platform reads, `Fixtures/image-geometry.txt`), and the last written with
// ImageIO as a JPEG, PNG or WebP (a JPEG where ImageIO writes no WebP) into the app's temporary directory. Apple platforms only: elsewhere (Linux) `manipulate` throws, and
// the geometry is all there is.
import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(CoreGraphics) && canImport(ImageIO)
import CoreGraphics
import ImageIO
#endif

/// Which way `ImageAction.flip` mirrors an image.
public enum FlipDirection: Equatable, Hashable, Sendable {
  /// Left and right swap.
  case horizontal
  /// Top and bottom swap.
  case vertical
}

/// What an image is written as.
public enum ImageFormat: Equatable, Hashable, Sendable {
  case jpeg
  case png
  case webp

  /// Its MIME type (`image/jpeg`).
  public var mimeType: String {
    switch self {
    case .jpeg: return "image/jpeg"
    case .png: return "image/png"
    case .webp: return "image/webp"
    }
  }

  var fileExtension: String {
    switch self {
    case .jpeg: return "jpg"
    case .png: return "png"
    case .webp: return "webp"
    }
  }
}

/// One change to an image (expo-image-manipulator's `Action`), in the pixels the change before it left.
public struct ImageAction: Equatable, Hashable, Sendable {
  /// 1 crop, 2 resize, 3 fit, 4 rotate, 5 flip.
  let kind: Int
  /// The action's four numbers, -1 where one is not given.
  let values: [Double]

  /// The rectangle at `x`, `y` (from the top left), `width` by `height`: what of it is outside the image is left out, and one wholly
  /// outside it throws.
  public static func crop(x: Double, y: Double, width: Double, height: Double) -> ImageAction {
    ImageAction(kind: 1, values: [x, y, width, height])
  }

  /// Scaled to `width` by `height`; given one, the other keeps the image's aspect ratio (neither leaves it as it is).
  public static func resize(width: Double? = nil, height: Double? = nil) -> ImageAction {
    ImageAction(kind: 2, values: [width ?? -1, height ?? -1, -1, -1])
  }

  /// Scaled down, its aspect ratio kept, so that its longer side is at most `maxSide`; one already within it is left as it is.
  public static func fit(maxSide: Double) -> ImageAction {
    ImageAction(kind: 3, values: [maxSide, -1, -1, -1])
  }

  /// Turned `degrees` clockwise. A quarter turn swaps the sides; any other angle grows the image to the turned one's bounds.
  public static func rotate(degrees: Double) -> ImageAction {
    ImageAction(kind: 4, values: [degrees, -1, -1, -1])
  }

  /// Mirrored `direction`.
  public static func flip(_ direction: FlipDirection) -> ImageAction {
    ImageAction(kind: 5, values: [direction == .horizontal ? 1 : 2, -1, -1, -1])
  }
}

/// The pixel size of an image, upright.
public struct ImageSize: Equatable, Hashable, Sendable {
  public let width: Int
  public let height: Int

  public init(width: Int, height: Int) {
    self.width = width
    self.height = height
  }
}

/// An image `ImageManipulator.manipulate` wrote: a file the app owns.
public struct ManipulatedImage: Equatable, Hashable, Sendable {
  /// Where it is read from: a `file:` URL in the app's temporary directory. An upload sends it as a file part.
  public let url: BloomURL
  /// Its file name (`image-….jpg`).
  public let name: String
  /// Its size in pixels.
  public let width: Int
  public let height: Int
  /// Its size in bytes.
  public let size: Int?
  /// Its MIME type (`image/jpeg`, `image/png`, `image/webp`).
  public let mimeType: String

  /// Deletes the file once the app is done with it (it was uploaded, shown or discarded). Call it only after every read of `url` has
  /// ended.
  public func release() {
    guard let file = url.foundationURL, file.isFileURL,
      file.deletingLastPathComponent().standardizedFileURL == ImageManipulator.directory.standardizedFileURL
    else { return }
    try? FileManager.default.removeItem(at: file)
  }
}

/// What `ImageManipulator` throws when it has no image to give.
public struct ImageManipulatorError: Error, Equatable, Hashable, Sendable {
  public let message: String

  public init(message: String) {
    self.message = message
  }
}

/// Where an action puts the image: its new size, and for a crop the rectangle it keeps of the image before it.
public struct ImageFrame: Equatable, Sendable {
  public let width: Int
  public let height: Int
  /// A crop's rectangle (`[x, y, width, height]`) in the image before it.
  public let crop: [Int]?
}

/// `ImageManipulator`'s geometry, the same on every platform (the web's `nextFrame`, Android's `nextImageFrame`).
public enum ImageGeometry {
  /// JS's `Math.round`: half rounds up.
  static func round(_ value: Double) -> Int { Int((value + 0.5).rounded(.down)) }

  /// The frame an action of `kind` (1 crop, 2 resize, 3 fit, 4 rotate, 5 flip) with its four `values` (-1 where one is not given)
  /// leaves an image of `width` by `height` at. A crop keeps what of its rectangle is inside the image, and throws when none is.
  public static func next(kind: Int, values: [Double], width: Int, height: Int) throws -> ImageFrame {
    let v = values + Array(repeating: -1, count: max(0, 4 - values.count))
    let (a, b, c, d) = (v[0], v[1], v[2], v[3])
    let w = Double(width)
    let h = Double(height)
    switch kind {
    case 1:
      let x0 = max(0, round(a))
      let y0 = max(0, round(b))
      let x1 = min(width, round(a + c))
      let y1 = min(height, round(b + d))
      if x1 <= x0 || y1 <= y0 { throw ImageManipulatorError(message: "the crop is outside the image") }
      return ImageFrame(width: x1 - x0, height: y1 - y0, crop: [x0, y0, x1 - x0, y1 - y0])
    case 2:
      if a <= 0 && b <= 0 { return ImageFrame(width: width, height: height, crop: nil) }
      let nw = a > 0 ? a : w * b / h
      let nh = b > 0 ? b : h * a / w
      return ImageFrame(width: max(1, round(nw)), height: max(1, round(nh)), crop: nil)
    case 3:
      let longest = max(w, h)
      if a <= 0 || longest <= a { return ImageFrame(width: width, height: height, crop: nil) }
      let scale = a / longest
      return ImageFrame(width: max(1, round(w * scale)), height: max(1, round(h * scale)), crop: nil)
    case 4:
      let turn = (a.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
      if turn == 0 || turn == 180 { return ImageFrame(width: width, height: height, crop: nil) }
      if turn == 90 || turn == 270 { return ImageFrame(width: height, height: width, crop: nil) }
      let radians = turn * Double.pi / 180
      let cosine = abs(cos(radians))
      let sine = abs(sin(radians))
      return ImageFrame(
        width: max(1, round(w * cosine + h * sine)),
        height: max(1, round(w * sine + h * cosine)),
        crop: nil
      )
    default:
      return ImageFrame(width: width, height: height, crop: nil)
    }
  }
}

/// Changes images and writes them again.
public enum ImageManipulator {
  /// Where the images it writes are: the app's temporary directory's `bloom-images`.
  static var directory: Foundation.URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("bloom-images", isDirectory: true)
  }

  /// The bytes at `url`: a `data:` URL's own, anything else read through Foundation (`file:`, `https:`).
  static func bytes(of url: BloomURL) async throws -> Data {
    let text = url.absoluteString
    if text.hasPrefix("data:") {
      guard let comma = text.range(of: ",") else { throw ImageManipulatorError(message: "not a data: URL") }
      let head = String(text[text.startIndex..<comma.lowerBound])
      let body = String(text[comma.upperBound..<text.endIndex])
      if head.hasSuffix(";base64") {
        guard let data = Data(base64Encoded: body.removingPercentEncoding ?? body) else {
          throw ImageManipulatorError(message: "the data: URL is not base64")
        }
        return data
      }
      return Data((body.removingPercentEncoding ?? body).utf8)
    }
    guard let foundation = url.foundationURL else { throw ImageManipulatorError(message: "the image could not be read") }
    if foundation.isFileURL { return try Data(contentsOf: foundation) }
    let (data, response) = try await URLSession.shared.data(from: foundation)
    if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
      throw ImageManipulatorError(message: "the image could not be read (\(http.statusCode))")
    }
    return data
  }

  /// The image at `url` (upright), changed by `actions` in order and written as `format` at `quality` (0 to 1; a PNG is lossless and
  /// leaves it unread). It throws when the image cannot be read or written, and on a crop wholly outside the image.
  public static func manipulate(
    _ url: BloomURL,
    _ actions: [ImageAction] = [],
    format: ImageFormat = .jpeg,
    quality: Double = 0.9
  ) async throws -> ManipulatedImage {
    #if canImport(CoreGraphics) && canImport(ImageIO)
    var image = try upright(try await bytes(of: url))
    for action in actions {
      image = try draw(image, action)
    }
    let directory = Self.directory
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    // Where WebP cannot be written (ImageIO writes none before it learns to), a JPEG at the same quality.
    let written = canWrite(format) ? format : .jpeg
    let file = directory.appendingPathComponent("image-\(UUID().uuidString.lowercased()).\(written.fileExtension)")
    let data = try encode(image, format: written, quality: min(1, max(0, quality)))
    try data.write(to: file, options: .atomic)
    guard let url = BloomURL.parse(file.absoluteString) else {
      throw ImageManipulatorError(message: "the image was not written")
    }
    return ManipulatedImage(
      url: url,
      name: file.lastPathComponent,
      width: image.width,
      height: image.height,
      size: data.count,
      mimeType: written.mimeType
    )
    #else
    _ = (url, actions, format, quality)
    throw ImageManipulatorError(message: "no image decoder here")
    #endif
  }

  /// The pixel size of the image at `url`, upright (as `manipulate` reads it). It throws when the image cannot be read.
  public static func size(of url: BloomURL) async throws -> ImageSize {
    #if canImport(CoreGraphics) && canImport(ImageIO)
    let data = try await bytes(of: url)
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int
    else { throw ImageManipulatorError(message: "the image could not be read") }
    let orientation = props[kCGImagePropertyOrientation] as? UInt32 ?? 1
    return orientation >= 5 ? ImageSize(width: height, height: width) : ImageSize(width: width, height: height)
    #else
    _ = url
    throw ImageManipulatorError(message: "no image decoder here")
    #endif
  }

  #if canImport(CoreGraphics) && canImport(ImageIO)
  /// A bitmap context of `width` by `height`, RGBA, clear.
  static func context(_ width: Int, _ height: Int) throws -> CGContext {
    guard
      let context = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      )
    else { throw ImageManipulatorError(message: "the image could not be drawn") }
    context.interpolationQuality = .high
    return context
  }

  /// `data` decoded and turned upright by its EXIF orientation (ImageIO's thumbnail of the whole image applies it).
  static func upright(_ data: Data) throws -> CGImage {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int
    else { throw ImageManipulatorError(message: "the image could not be read") }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: max(width, height),
      kCGImageSourceShouldCacheImmediately: true,
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
      throw ImageManipulatorError(message: "the image could not be read")
    }
    return image
  }

  /// `image` with one action drawn: a bitmap of the size `ImageGeometry.next` gives. A crop is in the image's own pixels (from its top
  /// left); a context's origin is its bottom left, so a clockwise turn there is a negative angle.
  static func draw(_ image: CGImage, _ action: ImageAction) throws -> CGImage {
    let frame = try ImageGeometry.next(kind: action.kind, values: action.values, width: image.width, height: image.height)
    if let crop = frame.crop {
      guard let cropped = image.cropping(to: CGRect(x: crop[0], y: crop[1], width: crop[2], height: crop[3])) else {
        throw ImageManipulatorError(message: "the crop is outside the image")
      }
      return cropped
    }
    if action.kind != 2 && action.kind != 3 && action.kind != 4 && action.kind != 5 { return image }
    if (action.kind == 2 || action.kind == 3) && frame.width == image.width && frame.height == image.height { return image }
    let context = try context(frame.width, frame.height)
    let w = CGFloat(image.width)
    let h = CGFloat(image.height)
    switch action.kind {
    case 4:
      context.translateBy(x: CGFloat(frame.width) / 2, y: CGFloat(frame.height) / 2)
      context.rotate(by: -CGFloat(action.values[0]) * .pi / 180)
      context.draw(image, in: CGRect(x: -w / 2, y: -h / 2, width: w, height: h))
    case 5:
      if action.values[0] == 1 {
        context.translateBy(x: w, y: 0)
        context.scaleBy(x: -1, y: 1)
      } else {
        context.translateBy(x: 0, y: h)
        context.scaleBy(x: 1, y: -1)
      }
      context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    default:
      context.draw(image, in: CGRect(x: 0, y: 0, width: frame.width, height: frame.height))
    }
    guard let out = context.makeImage() else { throw ImageManipulatorError(message: "the image could not be drawn") }
    return out
  }

  /// The ImageIO type `format` is written as.
  static func typeIdentifier(_ format: ImageFormat) -> String {
    switch format {
    case .jpeg: return "public.jpeg"
    case .png: return "public.png"
    case .webp: return "org.webmproject.webp"
    }
  }

  /// Whether ImageIO writes `format` here.
  static func canWrite(_ format: ImageFormat) -> Bool {
    let types = CGImageDestinationCopyTypeIdentifiers() as? [String] ?? []
    return types.contains(typeIdentifier(format))
  }

  /// `image` written as `format` at `quality`. A JPEG has no transparency: what is clear is white.
  static func encode(_ image: CGImage, format: ImageFormat, quality: Double) throws -> Data {
    var image = image
    if format == .jpeg {
      let context = try context(image.width, image.height)
      let all = CGRect(x: 0, y: 0, width: image.width, height: image.height)
      context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
      context.fill(all)
      context.draw(image, in: all)
      if let flat = context.makeImage() { image = flat }
    }
    let data = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(data as CFMutableData, typeIdentifier(format) as CFString, 1, nil) else {
      throw ImageManipulatorError(message: "this platform cannot write \(format.mimeType)")
    }
    let options: [CFString: Any] = format == .png ? [:] : [kCGImageDestinationLossyCompressionQuality: quality]
    CGImageDestinationAddImage(destination, image, options as CFDictionary)
    guard CGImageDestinationFinalize(destination) else {
      throw ImageManipulatorError(message: "the image could not be written as \(format.mimeType)")
    }
    return data as Data
  }
  #endif
}
