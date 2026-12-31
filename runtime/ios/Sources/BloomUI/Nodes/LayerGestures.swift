// Two generic pieces of the SwiftUI runtime, as the DOM's `gestures.ts` draws them: a press told as it goes down and comes up
// (`.onPressingChanged`), and a layer placed by a fraction of its stack (`.layerAlignment(x:y:)`).
#if canImport(SwiftUI)
import SwiftUI

extension View {
  /// `.onPressingChanged { pressing in … }`: `true` when a finger goes down on the view, `false` when it comes up. It runs beside the
  /// view's own press (a simultaneous gesture), so a hold that pauses and a tap that steps are one view.
  public func bloomOnPressingChanged(_ action: @escaping @MainActor (Bool) -> Void) -> some View {
    modifier(PressingChanged(action: action))
  }

  /// `.layerAlignment(x:y:)`: in a ZStack the layer fills the stack and the view sits at that fraction of it, its own point at the
  /// same fractions meeting it (0 the leading or top edge, 1 the trailing or bottom one), so it never leaves the stack. The empty
  /// room of the layer takes no press.
  /// With centered, a map or drawing anchors the view's centre at the projected point, including beyond the edges.
  public func bloomLayerAlignment(x: Double, y: Double, centered: Bool = false) -> some View {
    FractionLayer(x: x, y: y, centered: centered) { self }
  }
}

private struct PressingChanged: ViewModifier {
  let action: @MainActor (Bool) -> Void
  @GestureState private var down = false

  func body(content: Content) -> some View {
    content
      .simultaneousGesture(DragGesture(minimumDistance: 0).updating($down) { _, state, _ in state = true })
      .onChange(of: down) { _, pressed in action(pressed) }
  }
}

/// The layer: as large as its proposal, its one view at the fractions of the room it leaves.
private struct FractionLayer: Layout {
  let x: Double
  let y: Double

  let centered: Bool

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let child = subviews.first?.sizeThatFits(proposal) ?? .zero
    return CGSize(width: proposal.width ?? child.width, height: proposal.height ?? child.height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let child = subviews.first else { return }
    let size = child.sizeThatFits(ProposedViewSize(width: bounds.width, height: bounds.height))
    if centered {
      let point = CGPoint(x: bounds.minX + bounds.width * x, y: bounds.minY + bounds.height * y)
      child.place(at: point, anchor: .center, proposal: ProposedViewSize(size))
      return
    }
    let origin = CGPoint(
      x: bounds.minX + (bounds.width - size.width) * min(max(x, 0), 1),
      y: bounds.minY + (bounds.height - size.height) * min(max(y, 0), 1)
    )
    child.place(at: origin, anchor: .topLeading, proposal: ProposedViewSize(size))
  }
}
#endif
