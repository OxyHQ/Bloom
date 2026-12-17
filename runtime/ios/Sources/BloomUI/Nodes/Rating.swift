// `Rating(4.9)` on iOS, as the DOM's `rating.ts` and Compose's `Rating.kt` draw it (the kit's `Rating`): a rating on a 5 scale, a star,
// the value and an optional review count on one line, 4 apart. `sm` a 14 star over body 2 (13/18); `md` a 16 star over body (14/20).
// One element with one name ("Rated 4.9 out of 5, 128 reviews"); `.style(.stars)` draws five stars 2 apart, each filled to its share from
// the line's start; `.countStyle(.reviews)` draws `· 128 reviews` for `(128)`; `.showsValue(false)` hides the number, which the name keeps.

#if canImport(SwiftUI)
import Foundation
import SwiftUI

/// 5 → "5.0", 4.9 → "4.9", 4.923 → "4.92".
func formatRatingValue(_ value: Double) -> String {
  if value == value.rounded() { return String(format: "%.1f", value) }
  var text = String((value * 100).rounded() / 100)
  while text.hasSuffix("0") { text.removeLast() }
  if text.hasSuffix(".") { text.removeLast() }
  return text
}

/// The number a drawn value stands for: without its bidi marks, a comma or the Arabic separator as the point, Arabic-Indic digits as
/// digits. Anything unreadable is NaN: no fill.
func parseRatingValue(_ text: String) -> Double {
  var out = ""
  for scalar in text.unicodeScalars {
    switch scalar.value {
    case 0x2066...0x2069, 0x200E, 0x200F, 0x061C: continue
    case 0x0660...0x0669: out.append(String(scalar.value - 0x0660))
    case 0x06F0...0x06F9: out.append(String(scalar.value - 0x06F0))
    default: out.unicodeScalars.append(scalar)
    }
  }
  let trimmed = out.trimmingCharacters(in: .whitespaces)
  if let at = trimmed.firstIndex(where: { $0 == "," || $0 == "\u{066B}" }) {
    var copy = trimmed
    copy.replaceSubrange(at...at, with: ".")
    return Double(copy) ?? .nan
  }
  return trimmed.isEmpty ? .nan : Double(trimmed) ?? .nan
}

/// How much of star `index` (0-based) a rating fills, 0…1.
func ratingStarFill(_ rating: Double, _ index: Int) -> Double {
  guard rating.isFinite else { return 0 }
  return Swift.max(0, Swift.min(1, Swift.min(5, rating) - Double(index)))
}

public struct Rating: View {
  let text: String?
  let number: Double?
  var reviewCount: String?
  var countStyle: Tokens.RatingCountStyle = .parenthesis
  var side: Tokens.RatingSize = .md
  var appearance: Tokens.RatingStyle = .compact
  var showsNumber = true
  var starEdge: Double?
  var ink: BloomColor?
  var starInk: BloomColor?
  var countInk: BloomColor?
  var emptyInk: BloomColor?
  var fill: Double?
  @Environment(\.bloomPalette) private var palette
  @Environment(\.layoutDirection) private var direction

  public init(_ value: Double?) { text = value.map(formatRatingValue); number = value }
  public init(_ value: Int) { text = formatRatingValue(Double(value)); number = Double(value) }
  public init(_ value: String?) {
    text = (value?.isEmpty ?? true) ? nil : value
    number = value.map(parseRatingValue)
  }

  var rated: Bool { text != nil }
  var shown: String { text ?? "New" }
  var reviews: String? {
    guard rated, let count = reviewCount, !count.isEmpty else { return nil }
    return count == "1" ? "\(count) review" : "\(count) reviews"
  }
  var name: String {
    guard rated else { return shown }
    if let reviews { return "Rated \(shown) out of 5, \(reviews)" }
    return "Rated \(shown) out of 5"
  }

  public var body: some View {
    let small = side == .sm
    let edge = starEdge ?? (small ? 14 : 16)
    let foreground = ink ?? BloomColor(.foreground)
    let star = starInk ?? foreground
    let empty = emptyInk ?? BloomColor(.border)
    SwiftUI.HStack(spacing: 4) {
      if appearance == .stars {
        if rated {
          let rating = fill ?? number ?? .nan
          SwiftUI.HStack(spacing: 2) {
            ForEach(0..<5, id: \.self) { index in
              let share = ratingStarFill(rating, index)
              ZStack(alignment: direction == .rightToLeft ? .trailing : .leading) {
                Icon(.starFill).size(edge).bloomForeground(empty)
                Icon(.starFill).size(edge).bloomForeground(star)
                  .mask(alignment: direction == .rightToLeft ? .trailing : .leading) {
                    Rectangle().frame(width: CGFloat(edge * share))
                  }
              }
              .frame(width: CGFloat(edge), height: CGFloat(edge))
            }
          }
        }
      } else {
        Icon(.starFill).size(edge).bloomForeground(star)
      }
      if showsNumber || !rated {
        Text(shown).bloomFont(small ? 13 : 14).bloomLeading(small ? 18 : 20).bloomWeight(.semibold).monospacedDigit().lines(1)
          .bloomForeground(foreground)
      }
      if let reviews, let count = reviewCount {
        Text(countStyle == .reviews ? "· \(reviews)" : "(\(count))").bloomFont(small ? 13 : 14).bloomLeading(small ? 18 : 20).lines(1)
          .bloomForeground(countInk ?? ink ?? BloomColor(.muted))
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(name)
  }

  public func count(_ value: Int?) -> Self { var r = self; r.reviewCount = value.map(String.init); return r }
  public func count(_ value: String?) -> Self { var r = self; r.reviewCount = value; return r }
  public func countStyle(_ value: Tokens.RatingCountStyle) -> Self { var r = self; r.countStyle = value; return r }
  public func size(_ value: Tokens.RatingSize) -> Self { var r = self; r.side = value; return r }
  public func style(_ value: Tokens.RatingStyle) -> Self { var r = self; r.appearance = value; return r }
  public func showsValue(_ value: Bool = true) -> Self { var r = self; r.showsNumber = value; return r }
  public func starSize(_ value: Tokens.Space) -> Self { var r = self; r.starEdge = value.value; return r }
  public func tint(_ value: BloomColor) -> Self { var r = self; r.ink = value; return r }
  public func starTint(_ value: BloomColor) -> Self { var r = self; r.starInk = value; return r }
  public func countTint(_ value: BloomColor) -> Self { var r = self; r.countInk = value; return r }
  public func emptyTint(_ value: BloomColor) -> Self { var r = self; r.emptyInk = value; return r }
  public func fillValue(_ value: Double?) -> Self { var r = self; r.fill = value; return r }
  /// The words come from the runtime until a `RatingLabels` exists for an app to give (as on the DOM).
  public func labels(_ value: Any?) -> Self { self }
}
#endif
