#if canImport(SwiftUI)
import SwiftUI

private struct FloatingBottomToolbarInputKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
  var bloomFloatingBottomToolbarInput: Bool {
    get { self[FloatingBottomToolbarInputKey.self] }
    set { self[FloatingBottomToolbarInputKey.self] = newValue }
  }
}

/// The bottom toolbar arranges its controls. Screen.bottom toolbar owns the keyboard and safe-area placement.
public struct BottomToolbar<Content: View>: View {
  let content: Content
  private var floating = false
  private var actions: [AnyView] = []
  @Environment(\.bloomButtonStyle) private var inheritedStyle
  @Environment(\.bloomControlSize) private var inheritedSize

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public func presentation(_ presentation: Tokens.SettingsPresentation) -> Self {
    var copy = self
    copy.floating = presentation == .floating
    return copy
  }

  public func bloomToolbar<each Item: View>(_ items: repeat each Item) -> Self {
    var copy = self
    repeat copy.actions.append(AnyView(each items))
    return copy
  }

  public var body: some View {
    SwiftUI.HStack(spacing: 8) {
      content
      if !actions.isEmpty {
        SwiftUI.Spacer(minLength: 0)
        ForEach(actions.indices, id: \.self) { actions[$0] }
      }
    }
      .frame(maxWidth: .infinity, alignment: .leading)
      .environment(\.bloomFloatingBottomToolbarInput, floating)
      .environment(\.bloomButtonStyle, floating ? .glass : inheritedStyle)
      .environment(\.bloomControlSize, floating ? .md : inheritedSize)
  }
}

/// One glass capsule owns the paint. Each child remains an individual button.
public struct ToolbarGroup<Content: View>: View {
  let content: Content
  public init(@ViewBuilder content: () -> Content) { self.content = content() }
  public var body: some View {
    SwiftUI.HStack(spacing: 0) { content }
      // The group paints one plate. A search inside it must not add a second floating plate.
      .environment(\.bloomFloatingBottomToolbarInput, false)
      .environment(\.isInButtonGroup, true)
      .environment(\.bloomButtonStyle, .plain).bloomGlass()
  }
}

/// A text in a `ToolbarGroup`: a pill of words (a time, a count), 12 in from each side, the body's medium weight at 14, figures of
/// one width (the DOM's `.bl-button-group > .bl-text`, Android's `GroupText`).
public struct ToolbarText: View {
  let text: String
  @Environment(\.bloomPalette) private var palette
  public init(_ text: String) { self.text = text }
  public var body: some View {
    SwiftUI.Text(text)
      .font(.system(size: 14, weight: .medium).monospacedDigit())
      .foregroundStyle(palette.color(.foreground))
      .lineLimit(1)
      .padding(.horizontal, 12)
  }
}

/// A toolbar control's badge (`.bloomBadge("4K")`): the tint's capsule of 9/700 words, 14 high, over the control's top trailing
/// corner, out of the layout (the DOM's `.bl-button-badge`, Android's `ChromeBadge`).
private struct ToolbarBadge: ViewModifier {
  let text: String?
  @Environment(\.bloomPalette) private var palette
  func body(content: Content) -> some View {
    content.overlay(alignment: .topTrailing) {
      if let text, !text.isEmpty {
        SwiftUI.Text(text)
          .font(.system(size: 9, weight: .bold))
          .foregroundStyle(palette.color(.onPrimary))
          .padding(.horizontal, 3)
          .frame(minWidth: 14, minHeight: 14)
          .background(palette.color(.primary), in: Capsule())
          .offset(x: 9, y: -7)
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      }
    }
  }
}

extension View {
  /// A few words on a toolbar control's top trailing corner (a glyph's quality, a count); none or empty draws nothing.
  public func bloomBadge(_ text: String?) -> some View { modifier(ToolbarBadge(text: text)) }
}

public enum BloomBottomToolbarPlacement { case inset, overlay }
public enum BloomBottomToolbarKeyboard { case hide, visible, follow }

/// A screen's own bottom toolbar (`.bottomToolbar(view, options)`, a composer's Publish row): it stands in the app toolbar's place, which
/// gives way to it (`tabs: true`, `{ tabs: true }`, keeps the tabs under it, Gemies' chat composer over its tab bar). A bar around a view
/// that declares `.hidden` (an app's foot bar around a full-screen route) steps aside with the toolbar.
private struct ScreenBottomToolbarDock<Bar: View>: ViewModifier {
  let placement: BloomBottomToolbarPlacement
  let keyboard: BloomBottomToolbarKeyboard
  let scrollEdge: Tokens.ScrollEdge
  let keepsTabs: Bool
  @ViewBuilder let bar: () -> Bar
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  /// The host of the toasts around the screen (`.toastHost()`): the bar draws its stack above itself.
  @Environment(\.bloomToastHost) private var toastHost
  @State private var keyboardFrame = BloomKeyboardFrame()
  /// What the view inside asks of the app's toolbar is `.hidden` (a full-screen route inside an app's foot bar or a shell's footer): the
  /// bar steps aside with the toolbar, so the route needs no list of its own.
  @State private var asideForInner = false
  private var showsBar: Bool { !asideForInner && (keyboard != .hide || !keyboardFrame.up) }

  @ViewBuilder private var visibleBar: some View {
    if showsBar {
      bar()
        // The host's toasts over the bar, their foot above its top: they ride the bar, the keyboard under it included.
        .overlay(alignment: .top) {
          if let toastHost { BloomToastsAboveBar(host: toastHost) }
        }
        .environment(\.bloomToastHost, nil)
    }
  }

  @ViewBuilder private func dock(_ content: Content) -> some View {
    // A bar inside the screen's content is not the host's: only this one draws the host's toasts.
    let screen = content.environment(\.bloomToastHost, nil)
    switch placement {
    case .inset:
      // Propose the pane's width, but measure the bar at its natural height.
      // A flexible search field can otherwise claim the entire scroll viewport.
      SwiftUI.VStack(spacing: 0) {
        screen.bloomInsetEdge(.bottom, enabled: showsBar && scrollEdge == .soft && !reduceTransparency)
        visibleBar.fixedSize(horizontal: false, vertical: true)
      }
    case .overlay:
      if #available(iOS 26.0, macOS 26.0, *) {
        // The system extends the scroll view's own material up to the controls.
        // The bar sets the end inset from its intrinsic height, including during IME changes.
        screen
          .safeAreaBar(edge: .bottom, spacing: 0) { visibleBar }
          .scrollEdgeEffectStyle(.soft, for: .bottom)
          .scrollEdgeEffectHidden(scrollEdge == .none || reduceTransparency, for: .bottom)
      } else {
        screen.safeAreaInset(edge: .bottom, spacing: 0) { visibleBar }
      }
    }
  }

  @ViewBuilder private func keyboarded(_ content: Content) -> some View {
    switch keyboard {
    case .visible: dock(content).ignoresSafeArea(.keyboard, edges: .bottom)
    case .hide: dock(content).background(BloomKeyboardProbe(frame: $keyboardFrame, motion: nil))
    case .follow: dock(content)
    }
  }

  func body(content: Content) -> some View {
    keyboarded(content)
      .preference(key: BloomToastBarDraws.self, value: toastHost != nil && showsBar)
      .onPreferenceChange(BloomBottomToolbarKey.self) { inner in
        let aside = inner.mode?.kind == .hidden
        if aside != asideForInner { asideForInner = aside }
      }
      .transformPreference(BloomBottomToolbarKey.self) { request in
        request.ownBar = true
        request.keepsTabs = request.keepsTabs || keepsTabs
      }
  }
}

extension View {
  /// `.bottomToolbar(view, options)`: the screen's own bottom toolbar, in the app toolbar's place; `tabs: true` keeps the tabs under it.
  public func bloomScreenBottomToolbar<Bar: View>(placement: BloomBottomToolbarPlacement, keyboard: BloomBottomToolbarKeyboard,
    scrollEdge: Tokens.ScrollEdge = .auto, tabs: Bool = false, @ViewBuilder content: @escaping () -> Bar) -> some View {
    modifier(ScreenBottomToolbarDock(placement: placement, keyboard: keyboard, scrollEdge: scrollEdge, keepsTabs: tabs, bar: content))
  }
}

#endif
