import BloomTheme
import Foundation

/// A semantic colour resolves in the local theme. An explicit app colour retains its sRGB channels.
public struct BloomColor: Sendable, Hashable, ExpressibleByStringLiteral, Codable {
  public var role: Tokens.Color { didSet { literal = nil } }
  public var opacity: Double?
  private(set) var literal: SRGB?

  public init(_ role: Tokens.Color, opacity: Double? = nil) {
    self.role = role
    self.opacity = opacity
  }

  private init(_ literal: SRGB) {
    self.role = .foreground
    self.literal = literal
  }

  public init(stringLiteral value: String) {
    self = BloomColor(token: value) ?? BloomColor(.foreground)
  }

  /// CSS hex (3, 4, 6 or 8 digits, alpha last). Invalid data paints transparent as on the web.
  public init(hex: String) {
    self.init(Self.hex(hex) ?? SRGB(r: 0, g: 0, b: 0, a: 0))
  }

  public init(red: Double, green: Double, blue: Double, opacity: Double = 1) {
    func byte(_ fraction: Double) -> Double { (min(1, max(0, fraction.isNaN ? 0 : fraction)) * 255).rounded() }
    self.init(SRGB(r: byte(red), g: byte(green), b: byte(blue), a: byte(opacity) / 255))
  }

  /// A colour resolved by the embedding app, for example the ink on a sent message.
  public init?(css: String) {
    if css == "transparent" { self.init(hex: "#0000"); return }
    guard let value = css.hasPrefix("#") ? Self.hex(css) : parseRgba(css) else { return nil }
    self.init(value)
  }

  private static func hex(_ text: String) -> SRGB? {
    guard text.first == "#" else { return nil }
    var digits = String(text.dropFirst())
    if digits.count == 3 || digits.count == 4 { digits = digits.map { "\($0)\($0)" }.joined() }
    guard digits.count == 6 || digits.count == 8, digits.allSatisfy(\.isHexDigit), let bits = UInt32(digits, radix: 16) else { return nil }
    let rgba = digits.count == 6 ? bits << 8 | 255 : bits
    return SRGB(r: Double(rgba >> 24), g: Double(rgba >> 16 & 255),
                b: Double(rgba >> 8 & 255), a: Double(rgba & 255) / 255)
  }

  public func opacity(_ opacity: Double) -> BloomColor {
    var result = self
    result.opacity = opacity
    return result
  }

  private init?(token: String) {
    let pair = token.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
    if let first = pair.first, let role = Tokens.Color(rawValue: String(first)) {
      if pair.count == 1 { self.init(role); return }
      guard let percent = Double(pair[1]), (0...100).contains(percent) else { return nil }
      self.init(role, opacity: percent / 100)
    } else {
      self.init(css: token)
    }
  }

  private enum AppToken: String, CodingKey { case scale, value, name, key }

  public init(from decoder: Decoder) throws {
    let scalar = try decoder.singleValueContainer()
    if let name = try? scalar.decode(String.self), let color = Self(token: name) {
      self = color
      return
    }
    let app = try decoder.container(keyedBy: AppToken.self)
    let value = try app.decode(String.self, forKey: .value)
    guard try app.decode(String.self, forKey: .scale) == "color", let color = Self(css: value) else {
      throw DecodingError.dataCorruptedError(forKey: .value, in: app, debugDescription: "Expected an app colour.")
    }
    self = color
  }

  public func encode(to encoder: Encoder) throws {
    if let c = literal {
      var app = encoder.container(keyedBy: AppToken.self)
      let value = "rgba(\(c.r),\(c.g),\(c.b),\(c.a * (opacity ?? 1)))"
      try app.encode("color", forKey: .scale)
      try app.encode(value, forKey: .value)
      try app.encode(value, forKey: .name)
      try app.encode(value, forKey: .key)
    } else {
      var scalar = encoder.singleValueContainer()
      try scalar.encode(role.rawValue + (opacity.map { "/" + String(format: "%g", $0 * 100) } ?? ""))
    }
  }
}
