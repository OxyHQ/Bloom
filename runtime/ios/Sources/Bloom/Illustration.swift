// Bloom (stdlib/Bloom/Illustration.bloom): a vector illustration as data (paths and groups, each painted in a hex colour that may
// lean towards a theme role). BloomUI's `IllustrationView` draws it; this is the data, as the .bloom declares it.
import Foundation

/// The theme colour an illustration colour leans towards.
public enum IllustrationRole: String, Sendable, Equatable, Hashable {
  case surface
  case vivid
  case secondary
  case primary
}

/// A colour of the art: `hex`, blended `strength` percent towards `role`'s colour of the theme that draws it.
public struct IllustrationColor: Sendable, Equatable, Hashable {
  public let hex: String
  public var role: IllustrationRole?
  public var strength: Int

  public init(hex: String, role: IllustrationRole? = nil, strength: Int = 0) {
    self.hex = hex
    self.role = role
    self.strength = strength
  }
}

public struct IllustrationStop: Sendable, Equatable, Hashable {
  public let offset: Double
  public let color: IllustrationColor

  public init(offset: Double, color: IllustrationColor) {
    self.offset = offset
    self.color = color
  }
}

public enum IllustrationPaint: Sendable, Equatable, Hashable {
  case solid(IllustrationColor)
  case linear(x1: Double, y1: Double, x2: Double, y2: Double, stops: [IllustrationStop])
}

public struct IllustrationStroke: Sendable, Equatable, Hashable {
  public let paint: IllustrationPaint
  public let width: Double

  public init(paint: IllustrationPaint, width: Double) {
    self.paint = paint
    self.width = width
  }
}

/// SVG's `matrix(a b c d e f)`: (x, y) is drawn at (a·x + c·y + e, b·x + d·y + f).
public struct IllustrationTransform: Sendable, Equatable, Hashable {
  public let a: Double
  public let b: Double
  public let c: Double
  public let d: Double
  public let e: Double
  public let f: Double

  public init(a: Double, b: Double, c: Double, d: Double, e: Double, f: Double) {
    self.a = a; self.b = b; self.c = c; self.d = d; self.e = e; self.f = f
  }
}

public struct IllustrationPath: Sendable, Equatable, Hashable {
  public let d: String
  public var fill: IllustrationPaint?
  public var stroke: IllustrationStroke?
  public var transform: IllustrationTransform?

  public init(d: String, fill: IllustrationPaint? = nil, stroke: IllustrationStroke? = nil, transform: IllustrationTransform? = nil) {
    self.d = d
    self.fill = fill
    self.stroke = stroke
    self.transform = transform
  }
}

public struct IllustrationGroup: Sendable, Equatable, Hashable {
  public var transform: IllustrationTransform?
  public var clip: [String]
  public let children: [IllustrationNode]

  public init(transform: IllustrationTransform? = nil, clip: [String] = [], children: [IllustrationNode]) {
    self.transform = transform
    self.clip = clip
    self.children = children
  }
}

public indirect enum IllustrationNode: Sendable, Equatable, Hashable {
  case path(IllustrationPath)
  case group(IllustrationGroup)
}

public struct Illustration: Sendable, Equatable, Hashable {
  public let width: Double
  public let height: Double
  public let nodes: [IllustrationNode]

  public init(width: Double, height: Double, nodes: [IllustrationNode]) {
    self.width = width
    self.height = height
    self.nodes = nodes
  }
}

/// How tall `art` draws at `width`, at its own aspect (a square where it has no area).
public func illustrationHeight(_ art: Illustration, width: Double) -> Double {
  art.width > 0 && art.height > 0 ? width * art.height / art.width : width
}

/// `#rgb`, `#rrggbb` or `#rrggbbaa` as `0xRRGGBB` (alpha dropped); nil for anything else.
public func illustrationRgb(_ hex: String) -> Int? {
  let t = hex.trimmingCharacters(in: .whitespaces)
  guard t.hasPrefix("#") else { return nil }
  let digits = String(t.dropFirst())
  let full: String
  switch digits.count {
  case 3: full = digits.map { "\($0)\($0)" }.joined()
  case 6: full = digits
  case 8: full = String(digits.prefix(6))
  default: return nil
  }
  return Int(full, radix: 16)
}

/// The drawn colour as `0xRRGGBB`: `hex` itself without a role, else blended `strength` percent towards `roleRgb` per channel,
/// rounded (a tie up), as the web's `color-mix` in sRGB and Kotlin's `illustrationBlend`. Nil when `hex` does not parse.
public func illustrationBlend(_ hex: String, _ roleRgb: Int?, _ strength: Int) -> Int? {
  guard let base = illustrationRgb(hex) else { return nil }
  guard let role = roleRgb else { return base }
  let w = Double(strength) / 100
  func channel(_ shift: Int) -> Int {
    let b = Double((base >> shift) & 0xff), r = Double((role >> shift) & 0xff)
    return min(255, max(0, Int((b * (1 - w) + r * w + 0.5).rounded(.down))))
  }
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}
