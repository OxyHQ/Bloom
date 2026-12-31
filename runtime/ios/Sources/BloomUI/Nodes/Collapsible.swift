// `Collapsible(open) { … }` on iOS, as the DOM's `collapsible.ts` and Android's `Collapsible.kt` draw it: its content, shown while
// `open` is true. What opens it is the screen's: it draws no trigger. It opens by its height, from nothing to what it holds, while
// its content fades in over the same timing (the kit's 300 ms ease-in-out, or a `.revealMotion`), so what is under it follows in
// flow from the first frame; under Reduce Motion it opens and shuts at once. Shut, it takes no room and nothing in it is reached by
// VoiceOver or a touch; open and at rest it stops clipping. `.revealsOnAppear()`: drawn open, it opens from nothing.
// `.keepsMounted(false)`: its content goes once it has shut (it stays, its state with it, by default). A Collapsible that is a sticky row of
// its screen's top chrome stack (ADR 0020) tells the stack the moment it shuts or opens, before its height moves: shut, the row is folded and
// never the stack's live member (Home's strip under the logo's tap leaves the toolbar transparent).

import SwiftUI

public struct Collapsible<Content: View>: View {
  let open: Bool
  let content: Content
  var appears = false
  var mounted = true
  var motion: Tokens.TimedMotion?

  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  /// The stack's member this is (a list's first sticky row), told whether it is shut.
  @Environment(\.bloomChromeMember) private var member
  /// How far open it is drawn, 0 to 1: what the layout and the fade read, moved on the timing.
  @State private var progress: Double?
  /// It has finished opening (it stops clipping) or shutting (a content not kept goes).
  @State private var settled = true

  public init(_ open: Bool, @ViewBuilder content: () -> Content) {
    self.open = open
    self.content = content()
  }

  public func revealsOnAppear(_ on: Bool = true) -> Self { var c = self; c.appears = on; return c }
  public func keepsMounted(_ on: Bool) -> Self { var c = self; c.mounted = on; return c }
  public func revealMotion(_ token: Tokens.TimedMotion) -> Self { var c = self; c.motion = token; return c }

  /// The kit's reveal (300 ms over CSS's ease-in-out), or the named motion's timing.
  private var timing: (seconds: Double, curve: [Double]) {
    guard let motion else { return (0.3, [0.42, 0, 0.58, 1]) }
    return (motion.timing.duration / 1000, motion.timing.curve)
  }

  public var body: some View {
    let shown = progress ?? (open && !appears ? 1 : 0)
    VStack(spacing: 0) {
      // Shut and settled, a content not kept goes; one kept stays, its state with it.
      if mounted || open || !settled {
        CollapsibleReveal(progress: shown) {
          // A Collapsible inside it folds nothing of the stack: only the outermost is the row.
          VStack(alignment: .leading, spacing: 0) { content }.environment(\.bloomChromeMember, nil)
        }
        .clipShape(RevealClip(clips: !(settled && shown == 1)))
        .opacity(shown)
      }
    }
    .accessibilityHidden(!open)
    .allowsHitTesting(open)
    .onAppear {
      member?.folded = !open
      if progress == nil { move(to: open ? 1 : 0, from: open && !appears ? 1 : 0) }
    }
    .onDisappear { member?.folded = false }
    .onChange(of: open) { _, now in
      member?.folded = !now
      move(to: now ? 1 : 0, from: shown)
    }
  }

  private func move(to target: Double, from start: Double) {
    if start == target {
      progress = target
      settled = true
      return
    }
    progress = start
    settled = false
    let (seconds, c) = timing
    if reduceMotion || seconds <= 0 {
      progress = target
      settled = true
      return
    }
    withAnimation(.timingCurve(c[0], c[1], c[2], c[3], duration: seconds)) {
      progress = target
    } completion: {
      if progress == target { settled = true }
    }
  }
}

/// Its content at its own height, the box that height times `progress`: what is under it moves with the box, in flow.
struct CollapsibleReveal: Layout {
  var progress: Double
  var fromTop = false

  var animatableData: Double {
    get { progress }
    set { progress = newValue }
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let size = child.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
    return CGSize(width: size.width, height: size.height * min(max(progress, 0), 1))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(
      at: fromTop ? CGPoint(x: bounds.minX, y: bounds.maxY) : bounds.origin,
      anchor: fromTop ? .bottomLeading : .topLeading,
      proposal: ProposedViewSize(width: bounds.width, height: nil))
  }
}

/// The box's clip while it opens or shuts; none at rest open, so what reaches past it (a focus ring) is drawn.
struct RevealClip: Shape {
  var clips: Bool

  func path(in rect: CGRect) -> Path {
    Path(clips ? rect : rect.insetBy(dx: -rect.width - 10_000, dy: -rect.height - 10_000))
  }
}
