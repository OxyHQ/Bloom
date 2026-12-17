// A destination's mark on its glyph (a tab's badge, `.glyphBadge`): where it sits and how it is drawn, one rule on every host (Android's
// `badgeFrame` in `BadgePlacement.kt`, the DOM's `.bl-glyph-badge`). Its leading round is centred on the glyph's top end, `anchor` of the glyph
// in from its corner (0.86 of the glyph's half out from its centre), and a tab's number grows from there toward the end. In a row the outer edge stays fixed.
// It hangs past the glyph's box into the room of what holds it (a tab, a row), which clips nothing of it.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public enum GlyphBadgePlacement {
  /// A dot's side.
  public static let dot = 6.5
  /// A number's pill: its height, and the room each side of its digits (a single digit's pill is round).
  public static let pill = 16.0
  public static let pad = 4.0
  /// The anchor's inset from the glyph's top end corner, as a share of the glyph's side.
  public static let anchor = 0.07
  /// The ring of what is under the mark, round it, so that it never touches the glyph.
  public static let ring = 1.5
  /// A glyph whose side the mark is not told (a sidebar row's icon): 22, the DOM's `--bl-glyph`.
  public static let glyph = 22.0

  /// What a count's pill says: its number, `99+` past 99; none for a dot.
  public static func label(_ count: Int) -> String? {
    count <= 0 ? nil : count > 99 ? "99+" : String(count)
  }

  /// What a screen reader says after the destination's name.
  public static func announcement(_ badge: TabBadge) -> String {
    label(badge.count).map { "\($0) new" } ?? "New activity"
  }

  /// The mark's box on a `glyph` square, from its top leading corner: a dot when `textWidth` is none, else a pill as wide as its digits ask.
  public static func frame(glyph: Double, textWidth: Double?) -> CGRect {
    let height = textWidth == nil ? dot : pill
    let width = textWidth.map { max(pill, $0 + 2 * pad) } ?? dot
    let inset = glyph * anchor
    return CGRect(x: glyph - inset - height / 2, y: inset - height / 2, width: width, height: height)
  }
}

/// The mark itself: a dot, or its number on a pill as wide as its digits, in its tone (or `fill`), its number in `ink`, a ring of `ring` round it.
struct GlyphBadgeMark: View {
  let badge: TabBadge
  let ring: BloomColor
  var fill: BloomColor? = nil
  var ink: BloomColor? = nil
  @Environment(\.bloomPalette) private var palette

  private var tone: BloomColor {
    if let fill { return fill }
    return switch badge.tone {
    case .accent: BloomColor(.primary)
    case .success: BloomColor(.success)
    case .warning: BloomColor(.warning)
    case .danger: BloomColor(.error)
    case .info: BloomColor(.info)
    }
  }

  var body: some View {
    let P = GlyphBadgePlacement.self
    Group {
      if let label = P.label(badge.count) {
        SwiftUI.Text(verbatim: label)
          .font(.system(size: 10, weight: .bold))
          .foregroundStyle(palette.color(ink ?? BloomColor(.onPrimary)))
          .lineLimit(1)
          .fixedSize()
          .padding(.horizontal, CGFloat(P.pad))
          .frame(minWidth: CGFloat(P.pill), minHeight: CGFloat(P.pill), maxHeight: CGFloat(P.pill))
      } else {
        SwiftUI.Color.clear.frame(width: CGFloat(P.dot), height: CGFloat(P.dot))
      }
    }
    .background(Capsule().fill(palette.color(tone)))
    .background(Capsule().fill(palette.color(ring)).padding(CGFloat(-P.ring)))
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

extension View {
  /// `badge` at this glyph's top end (a `glyph` square), where `GlyphBadgePlacement` puts it: a layer of the glyph, aligned by its guides (no
  /// offset), so a right-to-left layout mirrors it; none draws nothing and leaves the glyph as it is.
  public func bloomBadgeMark(
    _ badge: TabBadge?, glyph: Double = GlyphBadgePlacement.glyph, ring: BloomColor = BloomColor(.background),
    fill: BloomColor? = nil, ink: BloomColor? = nil, besideLabel: Bool = false
  ) -> some View {
    overlay(alignment: .topTrailing) {
      if let badge {
        let frame = GlyphBadgePlacement.frame(glyph: glyph, textWidth: GlyphBadgePlacement.label(badge.count) == nil ? nil : 0)
        GlyphBadgeMark(badge: badge, ring: ring, fill: fill, ink: ink)
          // The frame is a dot or a single digit. Fix its outer edge beside a label and its inner edge on a tab.
          .alignmentGuide(.trailing) { d in
            if besideLabel { return d[.trailing] + CGFloat(glyph) - frame.maxX }
            return d[.leading] + CGFloat(glyph) - frame.minX
          }
          .alignmentGuide(.top) { d in d[.top] - frame.minY }
      }
    }
  }
}
#endif
