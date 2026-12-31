// `.when(condition) { v in v.background(.popover) }`: the variant's modifiers while the condition holds (the emitter writes the
// variant's chain with BloomUI's modifiers). A Bool is the app's own condition; a state is the view's: `.dark` and `.light` the
// scheme it is drawn in, `.hovered` a pointer over it (an iPad's trackpad, a Mac's mouse), `.disabled` the environment's, `.focused`
// and `.pressed` what a hardware keyboard and a press would say (not followed here: a touch screen's control draws its own press).
#if canImport(SwiftUI)
import SwiftUI

/// A state of the view a `.when` reads.
public enum BloomWhen: Sendable {
  case dark, light, hovered, focused, pressed, disabled
}

struct BloomWhenView<Base: View, Variant: View>: View {
  let base: Base
  let state: BloomWhen
  let variant: (Base) -> Variant
  @Environment(\.colorScheme) private var scheme
  @Environment(\.isEnabled) private var enabled
  @State private var hovered = false

  var body: some View {
    let on = switch state {
    case .dark: scheme == .dark
    case .light: scheme == .light
    case .hovered: hovered
    case .disabled: !enabled
    case .focused, .pressed: false
    }
    Group {
      if on { variant(base) } else { base }
    }
    .onHover { inside in if state == .hovered { hovered = inside } }
  }
}

extension View {
  /// A breakpoint that only configures the node (axis, spacing, …) keeps its
  /// type and identity, even when the expression has more node modifiers.
  public func bloomConfigured(_ on: Bool, _ configure: (Self) -> Self) -> Self {
    on ? configure(self) : self
  }

  /// The variant while `on` holds.
  @ViewBuilder public func bloomWhen<Variant: View>(_ on: Bool, _ variant: (Self) -> Variant) -> some View {
    if on { variant(self) } else { self }
  }

  /// The variant while the view is in `state`.
  public func bloomWhen<Variant: View>(_ state: BloomWhen, _ variant: @escaping (Self) -> Variant) -> some View {
    BloomWhenView(base: self, state: state, variant: variant)
  }
}
#endif
