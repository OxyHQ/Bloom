// Bloom's type on iOS, as today's Bloom draws it (src/typography): Inter for text steps,
// BlomusModernus for display and title steps, the type ramp's size, line height, tracking and
// weight, and a line height applied as React Native applies it on iOS (the extra space split
// above and below the glyphs).
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

enum BloomLeading: Sendable, Equatable {
  case points(Double)
  case multiple(Double)

  func resolved(for size: Double) -> Double {
    switch self {
    case .points(let points): points
    case .multiple(let ratio): (size * ratio * 100).rounded() / 100
    }
  }
}

/// Named tracking steps are relative to each run's font size. Explicit pixel steps are points on iOS.
public enum BloomTracking: Sendable, Equatable {
  case em(Double)
  case points(Double)

  func resolved(for size: Double) -> Double {
    switch self {
    case .em(let ratio): size * ratio
    case .points(let points): points
    }
  }
}

/// A resolved text style: what a `Text` draws with.
public struct BloomTextStyle: Sendable, Equatable {
  public var family: String
  public var size: Double
  /// `nil`: the font's natural line height (a `Text` with no font).
  public var lineHeight: Double?
  public var tracking: Double
  public var weight: Int

  /// No font set: 13 pt Inter, its natural line height, regular (Typography.tsx).
  public static let `default` = BloomTextStyle(family: "Inter", size: 13, lineHeight: nil, tracking: 0, weight: 400)

  /// A ramp step at a weight (`headline` at 600 is `headline-semibold`), as tokens.ts picks it:
  /// a weight with no entry takes the regular entry and overrides only the weight.
  public static func step(_ font: Tokens.Font, weight: Int? = nil) -> BloomTextStyle {
    let family = font.rawValue
    let suffix: String = switch weight ?? defaultWeight(family) {
    case 500: "medium"
    case 600: "semibold"
    case 700: "bold"
    default: "regular"
    }
    if let step = Tokens.typeRamp["\(family)-\(suffix)"] ?? Tokens.typeRamp["\(family)-regular"] {
      return BloomTextStyle(
        family: face(family, weight: weight ?? step.weight), size: step.size, lineHeight: step.lineHeight,
        tracking: step.tracking, weight: weight ?? step.weight)
    }
    // A size rung (`.font(.lg)`): the size alone.
    var style = BloomTextStyle.default
    if let size = Double(fontSizeRung(family)) { style.size = size }
    if let weight { style.weight = weight }
    return style
  }

  /// The weight a step is written at when `.weight()` is not given (the ramp's first entry).
  static func defaultWeight(_ family: String) -> Int {
    for suffix in ["regular", "semibold", "medium", "bold"] {
      if let s = Tokens.typeRamp["\(family)-\(suffix)"] { return s.weight }
    }
    return 400
  }

  static func fontSizeRung(_ token: String) -> String {
    switch token {
    case "2xs": "10"
    case "xs": "12"
    case "sm": "13"
    case "md": "15"
    case "lg": "17"
    case "xl": "20"
    case "2xl": "22"
    case "3xl": "26"
    case "4xl": "32"
    case "5xl": "40"
    default: token
    }
  }

  /// The face of a step: display and title steps are BlomusModernus (its Bold above 500).
  static func face(_ family: String, weight: Int) -> String {
    let display = family.hasPrefix("large-title") || family.hasPrefix("display") || family.hasPrefix("title")
    if !display { return "Inter" }
    return weight > 500 ? "BlomusModernus-Bold" : "BlomusModernus-Regular"
  }

  /// Bloom's monospaced face (JetBrains Mono, one variable file whose weight is the axis), and the system's.
  static let monoFamily = "JetBrainsMono-Regular"
  static let systemMonoFamily = "system-mono"
  /// Bloom's handwritten face (`.font(.hand)`: Caveat, one variable file whose weight is the axis, 400 to 700).
  static let handFamily = "Caveat-Regular"

  /// The style in `face` (`.font(.mono)` and the like keep the size): Bloom's monospaced face, the system's, the handwritten
  /// one, or the display face at the style's weight; the style as it is for no face.
  public func inFace(_ face: Tokens.Font?) -> BloomTextStyle {
    var style = self
    switch face {
    case .mono?: style.family = Self.monoFamily
    case .systemMono?: style.family = Self.systemMonoFamily
    case .hand?: style.family = Self.handFamily
    case .display?: style.family = Self.face("display", weight: weight)
    default: break
    }
    return style
  }

  /// The native file advertises this PostScript name. The "Inter" alias belongs to
  /// the React Native font registry and Core Text otherwise falls back to Helvetica.
  public static let interPostScriptName = "InterVariable"
  public var postScriptName: String {
    switch family {
    case "Inter": return Self.interPostScriptName
    case "BlomusModernus-Regular": return "BlomusModernus-Reg"
    default: return family
    }
  }

  /// SwiftUI's font for the style. Inter is one variable file: its weight is the axis.
  public var font: SwiftUI.Font {
    if family == Self.systemMonoFamily {
      return SwiftUI.Font.system(size: size, weight: Self.swiftWeight(weight), design: .monospaced)
    }
    let base = SwiftUI.Font.custom(postScriptName, size: size)
    return family == "Inter" || family == Self.monoFamily || family == Self.handFamily ? base.weight(Self.swiftWeight(weight)) : base
  }

  /// The face's cap height at the style's size, in points (`UIFont.capHeight`: how far a capital's flat top rises above the
  /// baseline), for `.textBoxTrim(.cap)`; nil where the face is not loaded.
  public var capHeight: Double? {
    #if canImport(UIKit)
    let face: UIFont? = family == Self.systemMonoFamily
      ? UIFont.monospacedSystemFont(ofSize: CGFloat(size), weight: .regular) : UIFont(name: postScriptName, size: CGFloat(size))
    #elseif canImport(AppKit)
    let face: NSFont? = family == Self.systemMonoFamily
      ? NSFont.monospacedSystemFont(ofSize: CGFloat(size), weight: .regular) : NSFont(name: postScriptName, size: CGFloat(size))
    #endif
    return face.map { Double($0.capHeight) }
  }

  static func swiftWeight(_ w: Int) -> SwiftUI.Font.Weight {
    switch w {
    case ..<150: .ultraLight
    case ..<250: .thin
    case ..<350: .light
    case ..<450: .regular
    case ..<550: .medium
    case ..<650: .semibold
    case ..<750: .bold
    case ..<850: .heavy
    default: .black
    }
  }

  /// Inter's natural line height per point of size (hhea ascender 1984 + descender 494 over
  /// 2048 units per em). Measured against UIFont on the Mac lane before it is relied on.
  static let interLineRatio = (1984.0 + 494.0) / 2048.0

  /// The space added between lines, and above and below the text, so a line is `lineHeight`
  /// tall with the glyphs centred, as React Native's iOS text layout does it.
  public var leading: (between: Double, around: Double) {
    guard let lineHeight else { return (0, 0) }
    let natural = size * Self.interLineRatio
    let extra = max(0, lineHeight - natural)
    return (extra, extra / 2)
  }
}

extension Tokens.Font {
  /// A face rather than a size or a step (the spec's `fontFamily`: `mono`, `display`, `system-mono`, `hand`): it keeps the size it is set in.
  var isFace: Bool { self == .mono || self == .display || self == .systemMono || self == .hand }
}
#endif
