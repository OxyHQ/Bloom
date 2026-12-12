// Bloom (stdlib/Bloom/BlurHash.bloom) on iOS: a picture's few colours in a short string (the standard BlurHash algorithm), and the picture a
// string draws (a 24-bit BMP as a `data:` URL). The image is read and turned upright as `ImageManipulator` reads it and drawn by Core
// Graphics at most 32 px on its longer side; the hash, its base 83 and the BMP are the same arithmetic as the `.bloom` file's.
import Foundation

#if canImport(CoreGraphics) && canImport(ImageIO)
import CoreGraphics
import ImageIO
#endif

/// What `BlurHash.encode` throws when it has no hash to give.
public struct BlurHashError: Error, Equatable, Hashable, Sendable {
  public let message: String

  public init(message: String) { self.message = message }
}

/// A picture's few colours in a short string, and the picture a string draws.
public enum BlurHash {
  static let digits = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~")

  /// The BlurHash of the image at `url` (any URL `ImageManipulator` reads, `data:` included), `componentsX` × `componentsY` (1…9 each,
  /// default 4 × 3), computed from the image scaled down to at most 32 px on its longer side. Throws when it is no image, or when a count
  /// of components is outside 1…9.
  public static func encode(_ url: BloomURL, componentsX: Int = 4, componentsY: Int = 3) async throws -> String {
    if !(1...9).contains(componentsX) || !(1...9).contains(componentsY) {
      throw BlurHashError(message: "the components are 1 to 9 each")
    }
    #if canImport(CoreGraphics) && canImport(ImageIO)
    let image = try ImageManipulator.upright(try await ImageManipulator.bytes(of: url))
    let longest = max(image.width, image.height)
    let scale = longest > 32 ? 32.0 / Double(longest) : 1.0
    let width = max(1, Int((Double(image.width) * scale).rounded()))
    let height = max(1, Int((Double(image.height) * scale).rounded()))
    let context = try ImageManipulator.context(width, height)
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let data = context.data else { throw BlurHashError(message: "the image could not be read") }
    let bytes = data.bindMemory(to: UInt8.self, capacity: context.bytesPerRow * height)
    var pixels: [Int] = []
    pixels.reserveCapacity(width * height * 4)
    for y in 0..<height {
      for x in 0..<width {
        let at = y * context.bytesPerRow + x * 4
        let alpha = Int(bytes[at + 3])
        // The context is premultiplied: a pixel's own colour is its share of its alpha.
        for c in 0..<3 {
          let value = Int(bytes[at + c])
          pixels.append(alpha == 0 ? 0 : min(255, (value * 255 + alpha / 2) / alpha))
        }
        pixels.append(alpha)
      }
    }
    guard let hash = encodePixels(pixels, width: width, height: height, componentsX: componentsX, componentsY: componentsY) else {
      throw BlurHashError(message: "the image could not be read")
    }
    return hash
    #else
    _ = url
    throw BlurHashError(message: "no image decoder here")
    #endif
  }

  /// The BlurHash of `width` × `height` pixels given as four numbers each (red, green, blue, alpha; 0 to 255), row by row from the top
  /// left; alpha is not read. None when the counts do not match or a count of components is outside 1…9.
  public static func encodePixels(_ pixels: [Int], width: Int, height: Int, componentsX: Int = 4, componentsY: Int = 3) -> String? {
    if !(1...9).contains(componentsX) || !(1...9).contains(componentsY) { return nil }
    if width < 1 || height < 1 || pixels.count != width * height * 4 { return nil }
    let linear = (0..<(width * height)).flatMap { p in (0..<3).map { srgbToLinear(pixels[p * 4 + $0]) } }
    let scale = 1.0 / Double(width * height)
    var factors: [Double] = []
    for y in 0..<componentsY {
      for x in 0..<componentsX {
        let normalisation = x == 0 && y == 0 ? 1.0 : 2.0
        let columns = (0..<width).map { cos(Double.pi * Double(x) * Double($0) / Double(width)) }
        let rows = (0..<height).map { cos(Double.pi * Double(y) * Double($0) / Double(height)) }
        var r = 0.0
        var g = 0.0
        var b = 0.0
        for i in 0..<width {
          for j in 0..<height {
            let basis = normalisation * columns[i] * rows[j]
            let at = (i + j * width) * 3
            r += basis * linear[at]
            g += basis * linear[at + 1]
            b += basis * linear[at + 2]
          }
        }
        factors += [r * scale, g * scale, b * scale]
      }
    }
    var hash = base83(componentsX - 1 + (componentsY - 1) * 9, 1)
    var maximum = 1.0
    if factors.count > 3 {
      let largest = factors[3...].map(abs).max() ?? 0
      let quantised = Int(max(0, min(82, (largest * 166 - 0.5).rounded(.down))))
      maximum = Double(quantised + 1) / 166
      hash += base83(quantised, 1)
    } else {
      hash += base83(0, 1)
    }
    hash += base83(linearToSrgb(factors[0]) * 65536 + linearToSrgb(factors[1]) * 256 + linearToSrgb(factors[2]), 4)
    var k = 3
    while k + 2 < factors.count {
      let q = (0..<3).map { Int(max(0, min(18, (signPow(factors[k + $0] / maximum, 0.5) * 9 + 9.5).rounded(.down)))) }
      hash += base83(q[0] * 361 + q[1] * 19 + q[2], 2)
      k += 3
    }
    return hash
  }

  /// The `width` × `height` pixels `hash` draws, four numbers each (red, green, blue, and alpha 255), row by row from the top left; none
  /// when `hash` is not a BlurHash.
  public static func pixels(_ hash: String, width: Int = 32, height: Int = 32) -> [Int]? {
    if width < 1 || height < 1 { return nil }
    let characters = Array(hash)
    if characters.count < 6 { return nil }
    guard let sizeFlag = base83Value(characters[0..<1]) else { return nil }
    let componentsY = sizeFlag / 9 + 1
    let componentsX = sizeFlag % 9 + 1
    if characters.count != 4 + 2 * componentsX * componentsY { return nil }
    guard let quantisedMaximum = base83Value(characters[1..<2]) else { return nil }
    let maximum = Double(quantisedMaximum + 1) / 166
    var colors: [Double] = []
    for c in 0..<(componentsX * componentsY) {
      if c == 0 {
        guard let value = base83Value(characters[2..<6]) else { return nil }
        colors += [srgbToLinear(value / 65536), srgbToLinear((value / 256) % 256), srgbToLinear(value % 256)]
      } else {
        guard let value = base83Value(characters[(4 + c * 2)..<(6 + c * 2)]) else { return nil }
        colors += [value / 361, (value / 19) % 19, value % 19].map { signPow(Double($0 - 9) / 9, 2) * maximum }
      }
    }
    let columns = (0..<width).flatMap { x in (0..<componentsX).map { cos(Double.pi * Double(x) * Double($0) / Double(width)) } }
    let rows = (0..<height).flatMap { y in (0..<componentsY).map { cos(Double.pi * Double(y) * Double($0) / Double(height)) } }
    var out: [Int] = []
    out.reserveCapacity(width * height * 4)
    for y in 0..<height {
      for x in 0..<width {
        var r = 0.0
        var g = 0.0
        var b = 0.0
        for j in 0..<componentsY {
          for i in 0..<componentsX {
            let basis = columns[x * componentsX + i] * rows[y * componentsY + j]
            let at = (i + j * componentsX) * 3
            r += colors[at] * basis
            g += colors[at + 1] * basis
            b += colors[at + 2] * basis
          }
        }
        out += [linearToSrgb(r), linearToSrgb(g), linearToSrgb(b), 255]
      }
    }
    return out
  }

  /// A `data:` URL of a small picture (`width` × `height`, default 32 × 32) drawing `hash`, for an `Image` to show until the picture
  /// itself is there; none when `hash` is not a BlurHash.
  public static func image(_ hash: String, width: Int = 32, height: Int = 32) -> String? {
    guard let drawn = pixels(hash, width: width, height: height) else { return nil }
    return "data:image/bmp;base64," + Data(bmp(drawn, width, height)).base64EncodedString()
  }

  static func srgbToLinear(_ value: Int) -> Double {
    let v = Double(value) / 255
    return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4)
  }

  static func linearToSrgb(_ value: Double) -> Int {
    let v = max(0, min(1, value))
    if v <= 0.0031308 { return Int((v * 12.92 * 255 + 0.5).rounded(.towardZero)) }
    return Int(((1.055 * pow(v, 1 / 2.4) - 0.055) * 255 + 0.5).rounded(.towardZero))
  }

  static func signPow(_ value: Double, _ exponent: Double) -> Double {
    let magnitude = pow(abs(value), exponent)
    return value < 0 ? -magnitude : magnitude
  }

  static func base83(_ value: Int, _ length: Int) -> String {
    var out = ""
    var power = 1
    for _ in 1..<max(1, length) { power *= 83 }
    for _ in 0..<length {
      out.append(digits[(value / power) % 83])
      power /= 83
    }
    return out
  }

  static func base83Value(_ characters: ArraySlice<Character>) -> Int? {
    var value = 0
    for character in characters {
      guard let digit = digits.firstIndex(of: character) else { return nil }
      value = value * 83 + digit
    }
    return value
  }

  /// `rgba` as an uncompressed 24-bit BMP: its rows from the bottom, each pixel blue, green, red, each row padded to four bytes.
  static func bmp(_ rgba: [Int], _ width: Int, _ height: Int) -> [UInt8] {
    let rowSize = (width * 3 + 3) / 4 * 4
    let imageSize = rowSize * height
    var out: [UInt8] = [66, 77]
    func le(_ value: Int, _ count: Int) {
      var rest = value
      for _ in 0..<count {
        out.append(UInt8(rest % 256))
        rest /= 256
      }
    }
    for (value, count) in [
      (54 + imageSize, 4), (0, 4), (54, 4), (40, 4), (width, 4), (height, 4), (1, 2), (24, 2), (0, 4), (imageSize, 4), (2835, 4),
      (2835, 4), (0, 4), (0, 4),
    ] {
      le(value, count)
    }
    for y in stride(from: height - 1, through: 0, by: -1) {
      for x in 0..<width {
        let at = (y * width + x) * 4
        out += [UInt8(rgba[at + 2]), UInt8(rgba[at + 1]), UInt8(rgba[at])]
      }
      out += [UInt8](repeating: 0, count: rowSize - width * 3)
    }
    return out
  }
}
