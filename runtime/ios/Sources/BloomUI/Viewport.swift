// Bloom (stdlib/Bloom/Viewport.bloom): the size class of the window the app is drawn in. A window 600 points wide or more is regular
// (a touch screen is the only pointer, so the width decides, as on Android), 1024 or more wide. Observed: a view that reads it is drawn
// again when the window crosses (a rotation, Split View, Stage Manager).
#if canImport(UIKit)
import UIKit
#endif
import Observation

@Observable
@MainActor public final class Viewport {
  /// The app's one window.
  public static let shared: Viewport = Viewport.launch()

  /// A window at least 600 points wide.
  public private(set) var regular: Bool = Viewport.width() >= 600
  /// A window at least 1024 points wide: room for panels side by side.
  public private(set) var wide: Bool = Viewport.width() >= 1024
  /// Moves whenever the window's width changes, so a view that asked `fits` is drawn again.
  private var crossings: Int = 0

  public init() {}

  /// A window at least `width` points wide.
  public func fits(_ width: Double) -> Bool {
    _ = crossings
    return Viewport.width() >= width
  }

  func update() {
    let w = Viewport.width()
    regular = w >= 600
    wide = w >= 1024
    crossings += 1
  }

  /// The key window's width in points (the screen's before a window exists).
  static func width() -> Double {
    #if canImport(UIKit)
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    if let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.first?.windows.first {
      return window.bounds.width
    }
    return scenes.first.map { Double($0.screen.bounds.width) } ?? 390
    #else
    return 390
    #endif
  }

  static func launch() -> Viewport {
    let window = Viewport()
    #if canImport(UIKit)
    for name in [UIDevice.orientationDidChangeNotification, UIScene.didActivateNotification, UIWindow.didBecomeKeyNotification] {
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in
        MainActor.assumeIsolated { window.update() }
      }
    }
    #endif
    return window
  }
}
