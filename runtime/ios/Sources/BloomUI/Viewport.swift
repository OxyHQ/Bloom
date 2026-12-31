// Bloom (stdlib/Bloom/Viewport.bloom): the size class of the window the app is drawn in. A window 600 points wide or more is regular
// (a touch screen is the only pointer, so the width decides, as on Android), 1024 or more wide. Observed: a view that reads it is drawn
// again when the window crosses (a rotation, Split View, Stage Manager). `tv` is a TV driven by a remote from across the room
// (docs/tv.mdx): Apple TV (tvOS), never an iPhone, an iPad or a Mac.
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
  /// A TV (Apple TV): the remote drives the app from across the room. A device never changes it.
  public let tv: Bool = Viewport.isTV()
  /// Moves whenever the window's size changes, so a view that asked `fits` is drawn again.
  private var crossings: Int = 0

  public init() {}

  /// A window at least `width` points wide.
  public func fits(_ width: Double) -> Bool {
    _ = crossings
    return Viewport.width() >= width
  }

  /// A window at least `height` points tall.
  public func fitsHeight(_ height: Double) -> Bool {
    _ = crossings
    return Viewport.dimensions().height >= height
  }

  func update() {
    let w = Viewport.width()
    regular = w >= 600
    wide = w >= 1024
    crossings += 1
  }

  static func width() -> Double { dimensions().width }

  /// The key window's size in points (the screen's before a window exists).
  static func dimensions() -> (width: Double, height: Double) {
    #if canImport(UIKit)
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.first?.windows.first
    if let size = window?.bounds.size ?? scenes.first?.screen.bounds.size {
      return (Double(size.width), Double(size.height))
    }
    #endif
    return (390, 844)
  }

  /// Whether the device is a TV (tvOS, or a UIKit idiom of `.tv`).
  static func isTV() -> Bool {
    #if os(tvOS)
    return true
    #elseif canImport(UIKit)
    return UIDevice.current.userInterfaceIdiom == .tv
    #else
    return false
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
