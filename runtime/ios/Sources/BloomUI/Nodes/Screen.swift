// A screen and its chrome: `struct Feeds: Screen` and the modifiers that set its top toolbar
// (`.title`, `.subtitle`, `.topToolbar(false)`). On iOS the top toolbar is the system's navigation bar,
// Liquid Glass on iOS 26, so a screen's title and visibility are SwiftUI's own preferences,
// read by the `NavigationStack` the screen is in. Its public system scroll-edge effect
// follows the scroll view as content moves beneath the toolbar. A modifier applied to the screen's root (`.modifier(Gate())`)
// that draws something else in its place drops the content's title, as on every backend.
#if canImport(SwiftUI)
import SwiftUI

/// A route's root view (Bloom's `Screen`): a `View` whose chrome the navigation draws.
@MainActor @preconcurrency
public protocol Screen: View {}

extension View {
  /// Scroll ownership is local to this screen. A child list must be given
  /// the viewport proposal, never the unbounded height of a second scroll.
  @ViewBuilder public func bloomScreenScroll(_ owner: Tokens.ScreenScroll) -> some View {
    switch owner {
    case .auto: SwiftUI.ScrollView { self }
    case .content: frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    case .none: frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).clipped()
    }
  }

  /// An immersive route owns the canvas and draws its own controls. Keep
  /// keyboard avoidance and the device insets provided by BloomThemeProvider.
  @ViewBuilder public func bloomOwnScreen(_ own: Bool = true) -> some View {
    if own {
      bloomTopToolbar(false).ignoresSafeArea(.container)
    } else {
      self
    }
  }

  /// The screen's title in its top toolbar.
  public func bloomTitle(_ text: String) -> some View {
    navigationTitle(text).modifier(FloatingTopToolbarEdge(edge: .auto))
  }

  /// Whether the screen's top toolbar is drawn (`.topToolbar(false)`: none, the content runs to the top).
  public func bloomTopToolbar(_ visible: Bool) -> some View {
    #if os(macOS)
    toolbar(visible ? .automatic : .hidden, for: .windowToolbar)
    #else
    toolbar(visible ? .automatic : .hidden, for: .navigationBar)
    #endif
  }

  /// The view's identifier for UI tests (XCUITest's `accessibilityIdentifier`, React Native's
  /// `testID`).
  public func bloomTestID(_ id: String) -> some View {
    accessibilityIdentifier(id)
  }
}
#endif
