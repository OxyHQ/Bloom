// The D-pad's focus (`docs/tv.mdx` §2): Bloom's names are SwiftUI's, so each is SwiftUI's own where the platform has it. A focus
// section and the remote's keys are tvOS's and macOS's; an iPhone has no D-pad, so there they draw nothing (tvOS follows iOS, which is
// paused). `.defaultFocus()` waits for tvOS, where it is `prefersDefaultFocus` in the screen's focus scope.
#if canImport(SwiftUI)
import SwiftUI

extension View {
  /// `.focusable()`: a stop of the keyboard's focus that is not a press.
  public func bloomFocusable(_ enabled: Bool = true) -> some View { focusable(enabled) }

  /// `.focusSection()`: a group the focus enters as one.
  @ViewBuilder public func bloomFocusSection() -> some View {
    #if os(macOS) || os(tvOS)
    focusSection()
    #else
    self
    #endif
  }

  /// `.defaultFocus()`: where the focus starts (tvOS, with iOS).
  public func bloomDefaultFocus(_ enabled: Bool = true) -> some View { self }

  /// `.onMoveCommand { direction in … }`: a move of the remote or an arrow key while the focus is in the view.
  @ViewBuilder public func bloomOnMoveCommand(
    _ action: @escaping @MainActor (Tokens.MoveCommandDirection) -> Void
  ) -> some View {
    #if os(macOS) || os(tvOS)
    onMoveCommand { direction in
      switch direction {
      case .up: action(.up)
      case .down: action(.down)
      case .left: action(.left)
      case .right: action(.right)
      @unknown default: break
      }
    }
    #else
    self
    #endif
  }

  /// `.onPlayPauseCommand { … }`: the remote's play/pause while the focus is in the view.
  @ViewBuilder public func bloomOnPlayPauseCommand(_ action: @escaping @MainActor () -> Void) -> some View {
    #if os(tvOS)
    onPlayPauseCommand { action() }
    #else
    self
    #endif
  }

  /// `.onFocusChange { focused in … }`: whether the focus is in the view, each time that changes. SwiftUI has no
  /// `onFocusChange` (its `focusable(_:onFocusChange:)` is macOS's and tvOS's, deprecated, and none on iOS): the view's own
  /// focus state is read and told on.
  public func bloomOnFocusChange(_ action: @escaping @MainActor (Bool) -> Void) -> some View {
    modifier(BloomFocusChange(action: action))
  }

  /// `.focused($on)` on a view that is not a field: whether the focus is in the view, written to `on` as it moves and moved there
  /// when the app sets it (a field's `.focused` is its text input's, the field's own `focused(_:)`).
  public func bloomFocused(_ on: Binding<Bool>) -> some View {
    modifier(BloomFocusBinding(on: on))
  }

  /// `.onExitCommand { … }`: the remote's Back (Escape on a Mac) while the focus is in the view.
  @ViewBuilder public func bloomOnExitCommand(_ action: @escaping @MainActor () -> Void) -> some View {
    #if os(macOS) || os(tvOS)
    onExitCommand { action() }
    #else
    self
    #endif
  }
}

/// What `.focused($on)` holds: the view's focus state and the app's binding, each following the other.
private struct BloomFocusBinding: ViewModifier {
  @Binding var on: Bool
  @FocusState private var focused: Bool

  func body(content: Content) -> some View {
    content
      .focused($focused)
      .onAppear { focused = on }
      .onChange(of: focused) { _, now in if on != now { on = now } }
      .onChange(of: on) { _, now in if focused != now { focused = now } }
  }
}

/// What `.onFocusChange` reads: the view's focus state, told on each change.
private struct BloomFocusChange: ViewModifier {
  let action: @MainActor (Bool) -> Void
  @FocusState private var focused: Bool

  func body(content: Content) -> some View {
    content
      .focused($focused)
      .onChange(of: focused) { _, now in action(now) }
  }
}
#endif
