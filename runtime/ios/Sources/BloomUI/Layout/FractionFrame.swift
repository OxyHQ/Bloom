// A length that is a share of the parent (`.frame(width: "55%")`, `"3/4"`, an app's `defineTokens` percentage
// `space: { name: "55%" }`): CSS's percentage width, Kotlin's `fillMaxWidth(0.55f)`. `Tokens.Length` carries the share
// (Length.swift); these layouts draw it.
#if canImport(SwiftUI)
import SwiftUI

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

/// At most (`maxWidth`, `maxHeight`) or at least (`minWidth`, `minHeight`) a share of the room it is offered
/// (`.frame(maxWidth: "4/5")`): the child takes what it needs within those bounds.
struct BoundFractionLayout: Layout {
  var minWidth: Double? = nil
  var maxWidth: Double? = nil
  var minHeight: Double? = nil
  var maxHeight: Double? = nil

  private func clamp(_ length: CGFloat, offered: CGFloat?, min: Double?, max: Double?) -> CGFloat {
    guard let offered, offered.isFinite else { return length }
    var out = length
    if let max { out = Swift.min(out, offered * CGFloat(max)) }
    if let min { out = Swift.max(out, offered * CGFloat(min)) }
    return out
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let capW: CGFloat? = maxWidth.flatMap { share in proposal.width.map { $0 * CGFloat(share) } }
    let capH: CGFloat? = maxHeight.flatMap { share in proposal.height.map { $0 * CGFloat(share) } }
    let size = child.sizeThatFits(ProposedViewSize(width: capW ?? proposal.width, height: capH ?? proposal.height))
    return CGSize(
      width: clamp(size.width, offered: proposal.width, min: minWidth, max: maxWidth),
      height: clamp(size.height, offered: proposal.height, min: minHeight, max: maxHeight))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
  }
}

extension View {
  /// A share of the parent on either axis, when there is one; the view as it is otherwise.
  @ViewBuilder func bloomFractionFrame(width: Double?, height: Double?) -> some View {
    if width != nil || height != nil {
      FractionFrameLayout(width: width, height: height) { self }
    } else {
      self
    }
  }

  /// Bounds that are shares of the parent, when there are any; the view as it is otherwise.
  @ViewBuilder func bloomFractionBounds(minWidth: Double? = nil, maxWidth: Double? = nil, minHeight: Double? = nil, maxHeight: Double? = nil)
    -> some View
  {
    if minWidth != nil || maxWidth != nil || minHeight != nil || maxHeight != nil {
      BoundFractionLayout(minWidth: minWidth, maxWidth: maxWidth, minHeight: minHeight, maxHeight: maxHeight) { self }
    } else {
      self
    }
  }

  /// `.frame(maxWidth: "4/5")` beside a minimum in points: no wider than that share of the parent, no narrower than the minimum.
  public func bloomFrame(minWidth: Double? = nil, maxWidth: Tokens.Length) -> some View {
    frame(minWidth: minWidth.map { CGFloat($0) }).bloomFrame(maxWidth: maxWidth, maxHeight: nil)
  }
}
#endif
