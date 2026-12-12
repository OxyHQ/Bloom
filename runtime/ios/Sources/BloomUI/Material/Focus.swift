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

  /// `.onFocusChange { focused in … }`: whether the focus is in the view. An iPhone has no D-pad to move it, so it hears nothing
  /// (tvOS, with iOS, draws it from the focus scope).
  public func bloomOnFocusChange(_ action: @escaping @MainActor (Bool) -> Void) -> some View { self }

  /// `.onExitCommand { … }`: the remote's Back (Escape on a Mac) while the focus is in the view.
  @ViewBuilder public func bloomOnExitCommand(_ action: @escaping @MainActor () -> Void) -> some View {
    #if os(macOS) || os(tvOS)
    onExitCommand { action() }
    #else
    self
    #endif
  }
}
#endif
