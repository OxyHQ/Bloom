// A length, the spec's `lengths`: one type for a token of the length sets (`.md`, `"2xl"`, `"-sm"`, `.full`, `"1/2"`), a
// percentage of the parent (`"55%"`) or points (`12`, `"44"`), as the DOM reads a CSS length and Compose a `Dp`, a
// `LengthFraction` or `LengthFit`. `Tokens.Space`, `Tokens.Padding`, `Tokens.Margin`… are its aliases (generated), so a
// `Space` an app declares holds `"55%"` as Android and the web do, and a frame reads it as a share of the parent.
import Foundation
#if canImport(UIKit)
  import UIKit
#endif

extension Tokens {
  ///
  /// A string literal makes one (`"md"`, `"55%"`, `"44"`), and so does a float literal (`12.0`, points), which is what the
  /// compiler writes for a number; an integer literal does not, so `.padding(8)` and `VStack(spacing: 0)` keep meaning the
  /// `Double` overload beside each length one (Swift ranks no integer literal type above another, and would find them
  /// ambiguous).
  public struct Length: RawRepresentable, Sendable, Hashable, CustomStringConvertible, ExpressibleByStringLiteral,
    ExpressibleByFloatLiteral
  {
    /// What the length measures.
    public enum Measure: Sendable, Hashable {
      /// Points.
      case points(Double)
      /// A share of the room the parent offers, 0…1 (`"55%"` is 0.55, `.full` 1).
      case fraction(Double)
      /// What the view holds, within the room it has (CSS's `fit-content`).
      case fit
      /// The view's own length (what it draws with no length; a margin's free room).
      case auto
    }

    /// The length as written (`"md"`, `"55%"`, `"44"`).
    public let rawValue: String
    public let measure: Measure

    init(token: String, measure: Measure) {
      rawValue = token
      self.measure = measure
    }

    /// A named size in an app scale can store points or a percentage.
    /// A conditional with a built-in token needs one length on both sides.
    public init(resolving points: Double) { self.init(points: points) }
    public init(resolving length: Self) { self = length }

    /// Points.
    public init(points: Double) {
      self.init(token: points.rounded() == points && abs(points) < 1e15 ? String(Int(points)) : String(points), measure: .points(points))
    }

    /// A share of the parent, 0…1.
    public init(fraction: Double) {
      self.init(token: "\(fraction * 100)%", measure: .fraction(fraction))
    }

    /// A token (a leading `-` negates a space token's points), a percentage (`"55%"`), a share (`"3/4"`) or points (`"44"`).
    public init?(rawValue: String) {
      let text = rawValue.trimmingCharacters(in: .whitespaces)
      if let measure = Tokens.lengthTokens[text] {
        self.init(token: text, measure: measure)
      } else if text.hasPrefix("-"), case .points(let p)? = Tokens.lengthTokens[String(text.dropFirst())] {
        self.init(token: text, measure: .points(-p))
      } else if text.hasSuffix("%"), let percent = Double(text.dropLast()), percent.isFinite {
        self.init(token: text, measure: .fraction(percent / 100))
      } else if case let parts = text.split(separator: "/", maxSplits: 1), parts.count == 2, let a = Double(String(parts[0])),
        let b = Double(String(parts[1])), b != 0
      {
        self.init(token: text, measure: .fraction(a / b))
      } else if let points = Double(text.hasSuffix("px") ? String(text.dropLast(2)) : text), points.isFinite {
        self.init(token: text, measure: .points(points))
      } else {
        return nil
      }
    }

    /// A length written as its string (`"md"`, `"55%"`), which the checker has validated; anything else is no room.
    public init(stringLiteral value: String) { self = Self(rawValue: value) ?? Self.none }

    public init(floatLiteral value: Double) { self.init(points: value) }

    /// Its points; a share, `fit` and `auto` are none (0), as the room they take is the parent's or the content's.
    public var value: Double {
      if case .points(let p) = measure { return p }
      return 0
    }

    /// Its share of the parent, when it is one (`"55%"` is 0.55, `.full` 1).
    public var fraction: Double? {
      if case .fraction(let f) = measure { return f }
      return nil
    }

    /// All of the parent's room (`.full`, `"100%"`).
    public var isFull: Bool { fraction == 1 }

    /// A share of the parent that is not all of it (`"55%"`, `"1/2"`): what a fraction frame lays out.
    var partialFraction: Double? { fraction.flatMap { $0 == 1 ? nil : $0 } }

    public var description: String { rawValue }

    /// Two lengths are equal when they measure the same (`"100%" == .full`, `"none" == 0`).
    public static func == (a: Length, b: Length) -> Bool { a.measure == b.measure }

    public func hash(into hasher: inout Hasher) { hasher.combine(measure) }
  }
}

extension Tokens.Length {
  /// A share of the window's height (`.frame(height: .window(0.75))`, the web's `75dvh`, Android's `LengthWindow`): that many points of
  /// the screen's height, read as the view is drawn. TODO(ios): follow the window's own height (an iPad's split view, a rotation) as
  /// SwiftUI's `containerRelativeFrame` does, not the screen's.
  @MainActor
  public static func window(_ share: Double) -> Tokens.Length {
    #if canImport(UIKit)
      return Tokens.Length(points: UIScreen.main.bounds.height * share)
    #else
      return Tokens.Length(fraction: share)
    #endif
  }
}
