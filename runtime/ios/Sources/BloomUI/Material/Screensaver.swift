// The app's screensaver on iOS (`docs/screensaver.mdx`): the in-app host the generated `@main` puts around the app when bloom.json
// declares `app.screensaver`, `\.screensaver`, `.keepAwake()` and `.burnInDrift()`. iOS has no system screensaver an app can be, so
// `system: true` changes nothing here.
//
// - **Idle:** no touch or key in the window for the app's idle while the scene is active and no keep-awake hold.
// - **Showing:** the app's `Screensaver` over everything the app draws, the page's colour under it, with `\.screensaver` set to `.app`.
//   The app's tree stays as it is under it.
// - **Waking:** the first touch takes it away and lands on it, never on the app. A hardware key wakes it too.
// - **Keep awake:** while a hold is held the idle waits and the screen stays on (`isIdleTimerDisabled`).
#if canImport(SwiftUI)
import SwiftUI
import Observation
import Bloom
#if canImport(UIKit)
import UIKit
#endif

private struct ScreensaverKey: EnvironmentKey { static let defaultValue: ScreensaverContext? = nil }

extension EnvironmentValues {
  /// `@Environment(\.screensaver)`: inside the app's screensaver, which host draws it; `nil` anywhere else.
  public var bloomScreensaver: ScreensaverContext? {
    get { self[ScreensaverKey.self] }
    set { self[ScreensaverKey.self] = newValue }
  }
}

/// Whether the app's own screensaver may show (`Bloom/ScreensaverSettings.bloom` of the standard library): the person's choice, kept for
/// the app on the device, on where they made none. Off, the in-app host never starts.
@MainActor
@Observable
public final class ScreensaverSettings {
  public static let shared = ScreensaverSettings(store: KeyValueStore(name: "bloom.screensaver"))

  private let store: KeyValueStore
  /// Whether the app's own screensaver may show after its idle.
  public private(set) var isEnabled: Bool

  public init(store: KeyValueStore) {
    self.store = store
    isEnabled = store.string("enabled") != "false"
  }

  /// The in-app screensaver on or off, kept for the next launch; off while it shows takes it away.
  public func setEnabled(_ enabled: Bool) {
    guard enabled != isEnabled else { return }
    isEnabled = enabled
    store.set(enabled ? "true" : "false", for: "enabled")
    BloomScreensaver.shared.enabledChanged()
  }
}

/// The app's screensaver: its clock, whether it shows, and the keep-awake holds. One for the app.
@MainActor
public final class BloomScreensaver: ObservableObject {
  public static let shared = BloomScreensaver()

  /// Whether it shows now.
  @Published public private(set) var showing = false

  /// Seconds without input before it shows.
  var idle: TimeInterval = ScreensaverSpec.idle
  /// Whether the scene is active: the idle counts only then.
  var active = false
  private var last = Date()
  private var timer: Timer?
  private var holds = 0

  /// Input: it wakes, and the idle counts from now.
  func input() {
    showing = false
    last = Date()
    schedule()
  }

  /// Shows it now (a development build's).
  public func show() {
    showing = true
    timer?.invalidate()
  }

  /// A keep-awake hold, or one let go: while any is held the idle waits and the screen stays on; the idle counts again from the last one's end.
  func hold(_ on: Bool) {
    holds = max(0, holds + (on ? 1 : -1))
    #if canImport(UIKit)
    UIApplication.shared.isIdleTimerDisabled = holds > 0
    #endif
    if holds == 0, !showing {
      last = Date()
      schedule()
    }
  }

  func schedule() {
    timer?.invalidate()
    timer = nil
    guard active, !showing else { return }
    let left = max(0, idle - Date().timeIntervalSince(last))
    timer = Timer.scheduledTimer(withTimeInterval: left, repeats: false) { _ in
      Task { @MainActor in BloomScreensaver.shared.check() }
    }
  }

  /// The person's setting changed: off takes it away, on counts the idle from now.
  func enabledChanged() {
    if !ScreensaverSettings.shared.isEnabled { showing = false }
    last = Date()
    schedule()
  }

  private func check() {
    guard active, !showing else { return }
    if holds > 0 || !ScreensaverSettings.shared.isEnabled { last = Date() }
    if Date().timeIntervalSince(last) >= idle { showing = true } else { schedule() }
  }
}

#if canImport(UIKit)
/// Sees every touch and key of the window without taking any: the screensaver's input.
private final class IdleInputRecognizer: UIGestureRecognizer, UIGestureRecognizerDelegate {
  override init(target: Any?, action: Selector?) {
    super.init(target: target, action: action)
    cancelsTouchesInView = false
    delaysTouchesBegan = false
    delaysTouchesEnded = false
    requiresExclusiveTouchType = false
    delegate = self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    MainActor.assumeIsolated { BloomScreensaver.shared.input() }
    state = .failed
  }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent) {
    MainActor.assumeIsolated { BloomScreensaver.shared.input() }
    state = .failed
  }

  func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}

/// Puts the input recognizer on the window the host is drawn in.
private struct IdleInputInstaller: UIViewRepresentable {
  final class Probe: UIView {
    override func didMoveToWindow() {
      super.didMoveToWindow()
      guard let window, !(window.gestureRecognizers ?? []).contains(where: { $0 is IdleInputRecognizer }) else { return }
      window.addGestureRecognizer(IdleInputRecognizer(target: nil, action: nil))
    }
  }

  func makeUIView(context: Context) -> Probe {
    let probe = Probe()
    probe.isUserInteractionEnabled = false
    return probe
  }

  func updateUIView(_ view: Probe, context: Context) {}
}
#endif

private struct ScreensaverHost<Saver: View>: ViewModifier {
  let idle: Double
  /// The one of the build's form factors it runs on (`"phone"`, `"tablet"`, `app.screensaver.on`); nil, both.
  let formFactor: String?
  let screensaver: () -> Saver
  @ObservedObject private var model = BloomScreensaver.shared
  @Environment(\.scenePhase) private var phase

  /// Whether this device is one it runs on: an iPad is a tablet.
  private var runsHere: Bool {
    guard let formFactor else { return true }
    #if canImport(UIKit)
    return (UIDevice.current.userInterfaceIdiom == .pad) == (formFactor == "tablet")
    #else
    return formFactor == "tablet"
    #endif
  }

  func body(content: Content) -> some View {
    content
      #if canImport(UIKit)
      .background(IdleInputInstaller().allowsHitTesting(false))
      #endif
      .overlay {
        if model.showing {
          screensaver()
            .environment(\.bloomScreensaver, ScreensaverContext(host: .app))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .bloomBackground(.page)
            .contentShape(Rectangle())
            .onTapGesture {}
            .ignoresSafeArea()
            #if os(iOS)
            .statusBarHidden()
            .persistentSystemOverlays(.hidden)
            #endif
        }
      }
      .onAppear {
        model.idle = idle
        model.active = runsHere && phase == .active
        model.input()
      }
      .onChange(of: phase) { _, now in
        model.active = runsHere && now == .active
        if now == .active { model.input() } else { model.schedule() }
      }
  }
}

extension View {
  /// The app's in-app screensaver host (the generated `@main` puts it around the app): [screensaver] over everything after [idle]
  /// seconds without input while the scene is active and nothing keeps it awake.
  public func bloomScreensaverHost<Saver: View>(
    idle: Double, formFactor: String? = nil, @ViewBuilder _ screensaver: @escaping () -> Saver
  ) -> some View {
    modifier(ScreensaverHost(idle: idle, formFactor: formFactor, screensaver: screensaver))
  }

  /// `.keepAwake(value)`: while the view is drawn and [value] holds, the screen stays on and the screensaver waits.
  public func bloomKeepAwake(_ value: Bool = true) -> some View { modifier(KeepAwake(on: value)) }

  /// `.burnInDrift()`: the view moves a few points along a slow figure eight through its place (`ScreensaverSpec`), in its layer.
  public func bloomBurnInDrift() -> some View { modifier(BurnInDrift()) }
}

private struct KeepAwake: ViewModifier {
  let on: Bool
  @State private var held = false

  func body(content: Content) -> some View {
    content
      .onAppear { set(on) }
      .onDisappear { set(false) }
      .onChange(of: on) { _, now in set(now) }
  }

  private func set(_ now: Bool) {
    guard now != held else { return }
    held = now
    BloomScreensaver.shared.hold(now)
  }
}

private struct BurnInDrift: ViewModifier {
  @State private var looping = false

  func body(content: Content) -> some View {
    content
      .modifier(DriftEffect(phase: looping ? 1 : 0))
      .onAppear {
        withAnimation(.linear(duration: ScreensaverSpec.driftPeriod).repeatForever(autoreverses: false)) { looping = true }
      }
  }
}

/// `.burnInDrift()`'s path at [phase] of its loop: the reach's sine across, half of it at twice the pace down (Android's `burnInDrift`, the
/// web's `bl-burn-in-drift`).
private struct DriftEffect: GeometryEffect {
  var phase: CGFloat
  var animatableData: CGFloat {
    get { phase }
    set { phase = newValue }
  }

  func effectValue(size: CGSize) -> ProjectionTransform {
    let turn = phase * 2 * .pi
    let reach = ScreensaverSpec.driftAmplitude
    return ProjectionTransform(CGAffineTransform(translationX: sin(turn) * reach, y: sin(2 * turn) / 2 * reach))
  }
}
#endif
