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
      .environment(\.bloomControlSize, floating ? .lg : inheritedSize)
  }
}

/// One glass capsule owns the paint. Each child remains an individual button.
public struct ToolbarGroup<Content: View>: View {
  let content: Content
  public init(@ViewBuilder content: () -> Content) { self.content = content() }
  public var body: some View {
    SwiftUI.HStack(spacing: 0) { content }
      .environment(\.bloomFloatingBottomToolbarInput, false)
      .environment(\.bloomButtonStyle, .plain).bloomGlass()
  }
}

public enum BloomBottomToolbarPlacement { case inset, overlay }
public enum BloomBottomToolbarKeyboard { case hide, visible, follow }

private struct ScreenBottomToolbarDock<Bar: View>: ViewModifier {
  let placement: BloomBottomToolbarPlacement
  let keyboard: BloomBottomToolbarKeyboard
  let scrollEdge: Tokens.ScrollEdge
  @ViewBuilder let bar: () -> Bar
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  @State private var keyboardVisible = false
  @ViewBuilder private var visibleBar: some View {
    if keyboard != .hide || !keyboardVisible { bar() }
  }

  @ViewBuilder private func dock(_ content: Content) -> some View {
    switch placement {
    case .inset:
      content.safeAreaInset(edge: .bottom, spacing: 0) { visibleBar }
    case .overlay:
      if #available(iOS 26.0, macOS 26.0, *) {
        // The system extends the scroll view's own material up to the controls.
        // The bar sets the end inset from its intrinsic height, including during IME changes.
        content
          .safeAreaBar(edge: .bottom, spacing: 0) { visibleBar }
          .scrollEdgeEffectStyle(.soft, for: .bottom)
          .scrollEdgeEffectHidden(scrollEdge == .none || reduceTransparency, for: .bottom)
      } else {
        content.safeAreaInset(edge: .bottom, spacing: 0) { visibleBar }
      }
    }
  }

  @ViewBuilder func body(content: Content) -> some View {
    if keyboard == .visible {
      dock(content).ignoresSafeArea(.keyboard, edges: .bottom)
    } else {
      #if canImport(UIKit)
      if keyboard == .hide {
        dock(content).background(BottomToolbarKeyboardVisibility(visible: $keyboardVisible))
      } else { dock(content) }
      #else
      dock(content)
      #endif
    }
  }
}

extension View {
  public func bloomScreenBottomToolbar<Bar: View>(placement: BloomBottomToolbarPlacement, keyboard: BloomBottomToolbarKeyboard,
    scrollEdge: Tokens.ScrollEdge = .auto, @ViewBuilder content: @escaping () -> Bar) -> some View {
    modifier(ScreenBottomToolbarDock(placement: placement, keyboard: keyboard, scrollEdge: scrollEdge, bar: content))
  }
}

#if canImport(UIKit)
import UIKit

private struct BottomToolbarKeyboardVisibility: UIViewRepresentable {
  @Binding var visible: Bool
  func makeUIView(context: Context) -> UIView {
    let view = GuideProbe()
    view.changed = { visible = $0 }
    return view
  }
  func updateUIView(_ view: UIView, context: Context) {}
  private final class GuideProbe: UIView {
    var changed: ((Bool) -> Void)?
    private let marker = KeyboardHeightMarker()
    private var anchors: [NSLayoutConstraint] = []
    override func didMoveToWindow() {
      super.didMoveToWindow()
      NSLayoutConstraint.deactivate(anchors)
      anchors = []
      marker.removeFromSuperview()
      guard let window else { return }
      marker.translatesAutoresizingMaskIntoConstraints = false
      marker.isUserInteractionEnabled = false
      marker.isAccessibilityElement = false
      marker.changed = { [weak self] visible in self?.changed?(visible) }
      addSubview(marker)
      // The window keeps its physical extent while SwiftUI shrinks its content for the IME.
      anchors = [
        marker.leadingAnchor.constraint(equalTo: leadingAnchor),
        marker.widthAnchor.constraint(equalToConstant: 1),
        marker.topAnchor.constraint(equalTo: window.keyboardLayoutGuide.topAnchor),
        marker.bottomAnchor.constraint(equalTo: window.bottomAnchor),
      ]
      NSLayoutConstraint.activate(anchors)
    }
  }
  private final class KeyboardHeightMarker: UIView {
    var changed: ((Bool) -> Void)?
    private var visible: Bool?
    override func layoutSubviews() {
      super.layoutSubviews()
      guard let window else { return }
      let now = bounds.height > window.safeAreaInsets.bottom + 1
      guard visible != now else { return }
      visible = now
      Task { @MainActor [weak self] in
        if let self, self.visible == now, self.window != nil { self.changed?(now) }
      }
    }
  }
}
#endif
#endif
