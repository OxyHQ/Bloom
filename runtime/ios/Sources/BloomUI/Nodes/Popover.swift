// `.popover($open, Popover { … }.side(.top, .start))`: a floating panel beside what it is attached to (an editor's suggestions, a
// hover's card), as Android's and the DOM's draw it on Bloom's popover surface. SwiftUI presents it as a popover on every size
// class (`bloomPopover`), never as a sheet on a phone. Its side and offsets say where it prefers to stand; SwiftUI places it.
#if canImport(SwiftUI)
import SwiftUI

public struct Popover<Content: View>: View {
  let content: Content
  private(set) var preferredSide: Tokens.FloatingSide = .bottom
  private(set) var preferredAlign: Tokens.FloatingAlign = .center
  private(set) var name: String?
  @Environment(\.bloomPalette) private var palette

  public init(@ViewBuilder content: () -> Content) { self.content = content() }
  public init(_ content: Content) { self.content = content }

  public var body: some View {
    content
      .padding(4)
      .background(palette.color(.popover))
      .accessibilityElement(children: .contain)
      .accessibilityLabel(name ?? "")
  }

  /// The edge it prefers to stand at, and its alignment along it.
  public func side(_ side: Tokens.FloatingSide, _ align: Tokens.FloatingAlign = .center) -> Self {
    var copy = self; copy.preferredSide = side; copy.preferredAlign = align; return copy
  }
  public func sideOffset(_ points: Double) -> Self { self }
  public func alignOffset(_ points: Double) -> Self { self }
  public func bloomLabel(_ text: String) -> Self { var copy = self; copy.name = text; return copy }

  /// The arrow edge SwiftUI points it from: the opposite of the side it stands at.
  var arrowEdge: SwiftUI.Edge {
    switch preferredSide {
    case .top: .bottom
    case .bottom: .top
    case .left: .trailing
    case .right: .leading
    }
  }
}
#endif
