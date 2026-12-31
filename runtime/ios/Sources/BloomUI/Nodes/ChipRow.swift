#if canImport(SwiftUI)
import SwiftUI

/// A horizontal group of chips. The inset belongs to the scrollable content
/// so the first and last chip have room for the system focus ring.
public struct ChipRow<Content: View>: View {
  private let content: Content
  private var gap: CGFloat = 8
  private var inset: CGFloat = 0
  private var ring: CGFloat = 4
  private var taps: Tokens.KeyboardTaps = .handled

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public func spacing(_ value: Tokens.Space) -> Self { var r = self; r.gap = CGFloat(value.value); return r }
  public func contentInset(_ value: Tokens.Space) -> Self { var r = self; r.inset = CGFloat(value.value); return r }
  public func ringInset(_ value: Tokens.Space) -> Self { var r = self; r.ring = CGFloat(value.value); return r }
  public func keyboardTaps(_ value: Tokens.KeyboardTaps) -> Self { var r = self; r.taps = value; return r }

  public var body: some View {
    ScrollArea {
      SwiftUI.HStack(spacing: gap) { content }
        .padding(.horizontal, inset + ring)
        .padding(.vertical, ring)
    }
    .axis(.horizontal)
    .keyboardTaps(taps)
    .scrollbar(false)
    .fixedSize(horizontal: false, vertical: true)
    .accessibilityElement(children: .contain)
  }
}
#endif
