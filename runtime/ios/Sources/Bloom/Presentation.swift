// Bloom (presentation): Presentation.bloom on iOS: the heights a `BottomSheet` rests at. Named `BloomPresentationDetent` here
// (`Renames.swift`): SwiftUI's `PresentationDetent` is opaque, and BloomUI, which imports SwiftUI whole, draws Bloom's as it.
import Foundation

/// A height a sheet rests at: half the window (`.medium`), the whole of it (`.large`), a share of it (`.fraction(0.3)`) or a height
/// in points (`.height(240)`). Each is at most `.large`.
public struct BloomPresentationDetent: Hashable, Sendable {
  /// `medium`, `large`, `fraction` or `height`.
  public let kind: String
  /// The share of the window (`fraction`, and `medium`'s 0.5 and `large`'s 1), or the height in points (`height`).
  public let value: Double

  public init(kind: String, value: Double) {
    self.kind = kind
    self.value = value
  }

  /// Half the window's height.
  public static let medium = BloomPresentationDetent(kind: "medium", value: 0.5)
  /// The whole room a sheet has.
  public static let large = BloomPresentationDetent(kind: "large", value: 1)
  /// `share` of the window's height, at most `.large`.
  public static func fraction(_ share: Double) -> BloomPresentationDetent { BloomPresentationDetent(kind: "fraction", value: share) }
  /// `points` tall, at most `.large`.
  public static func height(_ points: Double) -> BloomPresentationDetent { BloomPresentationDetent(kind: "height", value: points) }
}
