// `.frame(width: "55%")`: a share of the room the parent offers (CSS's percentage width, Kotlin's `fillMaxWidth(0.55f)`), with a
// height in points or a token beside it. An app's `defineTokens` percentage (`space: { name: "55%" }`) is one too.
#if canImport(SwiftUI)
import SwiftUI

/// A share of the parent's room, 0…1 (`"55%"` is 0.55).
public struct BloomFraction: Sendable, Hashable {
  public let share: Double
  public init(_ share: Double) { self.share = share }
}

/// Proposes its child `width`/`height` shares of what it is offered; an axis without a share is the child's own.
struct FractionFrameLayout: Layout {
  let width: Double?
  let height: Double?

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let w: CGFloat? = width.flatMap { share in proposal.width.map { $0 * CGFloat(share) } }
    let h: CGFloat? = height.flatMap { share in proposal.height.map { $0 * CGFloat(share) } }
    let size = child.sizeThatFits(ProposedViewSize(width: w ?? proposal.width, height: h ?? proposal.height))
    return CGSize(width: w ?? size.width, height: h ?? size.height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
  }
}

extension View {
  public func bloomFrame(width: BloomFraction, height: Double? = nil) -> some View {
    FractionFrameLayout(width: width.share, height: nil) { self.frame(height: height.map { CGFloat($0) }) }
  }

  public func bloomFrame(width: BloomFraction, height: Tokens.Length) -> some View {
    FractionFrameLayout(width: width.share, height: nil) { self.bloomFrame(height: height) }
  }

  public func bloomFrame(width: Double? = nil, height: BloomFraction) -> some View {
    FractionFrameLayout(width: nil, height: height.share) { self.frame(width: width.map { CGFloat($0) }) }
  }

  public func bloomFrame(width: BloomFraction, height: BloomFraction) -> some View {
    FractionFrameLayout(width: width.share, height: height.share) { self }
  }
}
/// At most `share` of the room it is offered (`.frame(maxWidth: "4/5")`): the child takes what it needs up to that.
struct MaxFractionLayout: Layout {
  let share: Double

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let cap: CGFloat? = proposal.width.map { $0 * CGFloat(share) }
    return child.sizeThatFits(ProposedViewSize(width: cap ?? proposal.width, height: proposal.height))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
  }
}

extension View {
  /// `.frame(maxWidth: "4/5")`: no wider than that share of the parent.
  public func bloomFrame(minWidth: Double? = nil, maxWidth: BloomFraction) -> some View {
    MaxFractionLayout(share: maxWidth.share) { self.frame(minWidth: minWidth.map { CGFloat($0) }) }
  }
}
#endif
