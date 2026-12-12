#if canImport(SwiftUI)
import SwiftUI

private struct KeyboardPanelRequest: Identifiable {
  let shade: KeyboardPanelShade
  let id: Namespace.ID
  let content: AnyView
  let close: @MainActor () -> Void
}

private struct KeyboardPanelShade {
  let background: BloomRGBA
  let increasedContrast: Bool
  var veil: SwiftUI.Color { background.color.opacity(increasedContrast ? 0.82 : 0.54) }

  /// Controls sit over their full theme background even when the underlying page is a photograph.
  func stops(height: CGFloat) -> [SwiftUI.Gradient.Stop] {
    let h = max(1, height)
    return [.init(color: veil, location: 0),
            .init(color: veil, location: max(0, 1 - 264 / h)),
            .init(color: background.color, location: max(0, 1 - 132 / h)),
            .init(color: background.color, location: 1)]
  }
}

private struct KeyboardPanelRequests: PreferenceKey {
  static var defaultValue: KeyboardPanelRequest? { nil }
  static func reduce(value: inout KeyboardPanelRequest?, nextValue: () -> KeyboardPanelRequest?) {
    if let next = nextValue() { value = next }
  }
}

/// What the authored controls take from where they were written: the scheme, the text settings and
/// Bloom's theme and control values. Never the whole `EnvironmentValues`: it carries the source
/// hosting controller's own SwiftUI state into the panel's, whose controls then had no accessibility
/// elements (VoiceOver and XCUITest never found them).
private struct KeyboardPanelEnvironment: ViewModifier {
  let source: EnvironmentValues
  func body(content: Content) -> some View {
    content
      .environment(\.colorScheme, source.colorScheme)
      .environment(\.locale, source.locale)
      .environment(\.calendar, source.calendar)
      .environment(\.timeZone, source.timeZone)
      .environment(\.layoutDirection, source.layoutDirection)
      .environment(\.dynamicTypeSize, source.dynamicTypeSize)
      .environment(\.font, source.font)
      .environment(\.bloomPalette, source.bloomPalette)
      .environment(\.bloomRecipe, source.bloomRecipe)
      .environment(\.bloomInk, source.bloomInk)
      .environment(\.bloomLocale, source.bloomLocale)
      .environment(\.bloomControlSize, source.bloomControlSize)
      .environment(\.bloomButtonStyle, source.bloomButtonStyle)
      .environment(\.bloomCornerRadius, source.bloomCornerRadius)
      .environment(\.bloomHapticsEnabled, source.bloomHapticsEnabled)
      .environment(\.bloomCountFormat, source.bloomCountFormat)
  }
}

/// Presents the authored controls next to the current editor's keyboard. Publishing the request
/// from its slot lets a clipped toolbar present across its own window without replacing the editor.
public struct KeyboardOverlay<Content: View>: View {
  @Binding private var presented: Bool
  @Namespace private var id
  @Environment(\.self) private var environment
  private let content: () -> Content
  public init(_ presented: Binding<Bool>, @ViewBuilder content: @escaping () -> Content) {
    self._presented = presented
    self.content = content
  }
  public var body: some View {
    SwiftUI.Color.clear.frame(width: 0, height: 0).accessibilityHidden(true)
      .preference(key: KeyboardPanelRequests.self, value: presented ? KeyboardPanelRequest(
        shade: KeyboardPanelShade(background: environment.bloomPalette.rgba(.background),
          increasedContrast: environment.colorSchemeContrast == .increased),
        id: id, content: AnyView(content().modifier(KeyboardPanelEnvironment(source: environment))),
        close: { presented = false }
      ) : nil)
  }
}

extension View {
  public func bloomKeyboardOverlayHost() -> some View {
    overlayPreferenceValue(KeyboardPanelRequests.self) { request in
      if let request {
        #if canImport(UIKit)
        KeyboardPanelContainer(request: request).frame(width: 0, height: 0).id(request.id)
        #elseif canImport(AppKit)
        ZStack(alignment: .bottom) {
          GeometryReader { geometry in
            LinearGradient(stops: request.shade.stops(height: geometry.size.height), startPoint: .top, endPoint: .bottom)
          }.ignoresSafeArea()
            .contentShape(Rectangle()).onTapGesture(perform: request.close)
            .accessibilityHidden(true)
          request.content
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape, request.close)
        .background(PanelEscapeListener(close: request.close))
        .id(request.id)
        #endif
      }
    }
    .transformPreference(KeyboardPanelRequests.self) { $0 = nil }
  }
}

#if canImport(UIKit)
import UIKit

/// UIKit updates the constraint alongside the keyboard, including rotation, split view and a
/// hardware keyboard. Both layers remain in the existing scene, below the system keyboard.
private struct KeyboardPanelContainer: UIViewRepresentable {
  let request: KeyboardPanelRequest
  func makeUIView(context: Context) -> KeyboardPanelAnchor { KeyboardPanelAnchor(request) }
  func updateUIView(_ anchor: KeyboardPanelAnchor, context: Context) { anchor.update(request) }
  static func dismantleUIView(_ anchor: KeyboardPanelAnchor, coordinator: Void) { anchor.detach() }
}

/// Stay in the editor's key window. The source may be a clipped, button-sized Fabric island;
/// its bounds and its view hierarchy must never constrain the accessory or become its hit target.
private final class KeyboardPanelAnchor: UIView {
  private let panel: KeyboardPanelController
  private weak var installedWindow: UIWindow?

  init(_ request: KeyboardPanelRequest) {
    panel = KeyboardPanelController(request)
    super.init(frame: .zero)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
  }
  required init?(coder: NSCoder) { nil }
  func update(_ request: KeyboardPanelRequest) {
    panel.update(request)
    attach()
  }
  override func didMoveToWindow() {
    super.didMoveToWindow()
    attach()
  }
  func detach() {
    guard let surface = panel.viewIfLoaded, surface.superview != nil else { return }
    surface.removeFromSuperview()
    installedWindow = nil
  }
  private func attach() {
    guard let window, var top = window.rootViewController else { detach(); return }
    guard installedWindow !== window else { return }
    while let presented = top.presentedViewController, !presented.isBeingDismissed,
          presented.viewIfLoaded?.window === window {
      top = presented
    }
    // Over the top controller's view, beside it in the container that holds it (the window, a
    // presentation's), never inside it: in a SwiftUI app that controller is a `UIHostingController`,
    // whose view keeps its own accessibility tree and leaves a UIKit subview out of it, so the
    // accessory's controls were drawn but VoiceOver and XCUITest never found them (UIKit warns:
    // "Adding 'UIView' as a subview of UIHostingController.view is not supported"). The panel is no
    // child of that controller: UIKit raises when a child's view is outside its parent's view.
    guard let container = top.view.superview else { detach(); return }
    detach()
    let surface = panel.view!
    surface.translatesAutoresizingMaskIntoConstraints = false
    container.insertSubview(surface, aboveSubview: top.view)
    NSLayoutConstraint.activate([
      surface.topAnchor.constraint(equalTo: top.view.topAnchor),
      surface.bottomAnchor.constraint(equalTo: top.view.bottomAnchor),
      surface.leadingAnchor.constraint(equalTo: top.view.leadingAnchor),
      surface.trailingAnchor.constraint(equalTo: top.view.trailingAnchor),
    ])
    installedWindow = window
  }
}

private final class KeyboardShadeControl: UIControl {
  override class var layerClass: AnyClass { CAGradientLayer.self }
  var paint: KeyboardPanelShade? { didSet { setNeedsLayout() } }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let paint, let gradient = layer as? CAGradientLayer else { return }
    let stops = paint.stops(height: bounds.height)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradient.colors = stops.map { UIColor($0.color).cgColor }
    gradient.locations = stops.map { NSNumber(value: Double($0.location)) }
    CATransaction.commit()
  }
}

private final class KeyboardPanelController: UIViewController {
  private let hosted: UIHostingController<AnyView>
  private let shade = KeyboardShadeControl()
  private var close: @MainActor () -> Void
  init(_ request: KeyboardPanelRequest) {
    hosted = UIHostingController(rootView: request.content)
    close = request.close
    super.init(nibName: nil, bundle: nil)
    shade.paint = request.shade
  }
  required init?(coder: NSCoder) { nil }
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    view.accessibilityViewIsModal = true
    shade.translatesAutoresizingMaskIntoConstraints = false
    shade.addAction(UIAction { [weak self] _ in self?.close() }, for: .touchUpInside)
    shade.isAccessibilityElement = false
    view.addSubview(shade)
    addChild(hosted)
    hosted.view.backgroundColor = .clear
    hosted.view.translatesAutoresizingMaskIntoConstraints = false
    hosted.sizingOptions = .intrinsicContentSize
    view.addSubview(hosted.view)
    hosted.didMove(toParent: self)
    let safe = view.safeAreaLayoutGuide
    let keyboard = view.keyboardLayoutGuide
    NSLayoutConstraint.activate([
      shade.topAnchor.constraint(equalTo: view.topAnchor),
      shade.bottomAnchor.constraint(equalTo: keyboard.topAnchor),
      shade.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      shade.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      hosted.view.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
      hosted.view.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
      hosted.view.topAnchor.constraint(greaterThanOrEqualTo: safe.topAnchor),
      hosted.view.bottomAnchor.constraint(equalTo: keyboard.topAnchor),
    ])
  }
  func update(_ request: KeyboardPanelRequest) {
    close = request.close
    hosted.rootView = request.content
    shade.paint = request.shade
  }
  override func accessibilityPerformEscape() -> Bool { close(); return true }
}
#elseif canImport(AppKit)
import AppKit

/// The original field stays first responder. Intercept Escape only in this panel's own window.
private struct PanelEscapeListener: NSViewRepresentable {
  let close: @MainActor () -> Void
  func makeNSView(context: Context) -> PanelEscapeView { PanelEscapeView(close: close) }
  func updateNSView(_ view: PanelEscapeView, context: Context) { view.close = close }
  static func dismantleNSView(_ view: PanelEscapeView, coordinator: Void) { view.stop() }
}

private final class PanelEscapeView: NSView {
  var close: @MainActor () -> Void
  private var monitor: Any?
  init(close: @escaping @MainActor () -> Void) { self.close = close; super.init(frame: .zero) }
  required init?(coder: NSCoder) { nil }
  override func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    stop()
    guard window != nil else { return }
    monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
      guard let self, event.window === self.window, event.keyCode == 53 else { return event }
      self.close()
      return nil
    }
  }
  func stop() {
    if let monitor { NSEvent.removeMonitor(monitor); self.monitor = nil }
  }
  override func hitTest(_ point: NSPoint) -> NSView? { nil }
}
#endif
#endif
