// Bloom (I/O): InstalledApps.bloom on iOS: whether an app that opens a URL scheme is on this device (`UIApplication.canOpenURL`).
// iOS answers false for a scheme the app's Info.plist does not list in `LSApplicationQueriesSchemes`, which the manifest's
// `queries` (`.scheme("allo")`) writes. False where there is no UIKit (macOS, a test).
import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// The other apps on this device.
public struct InstalledApps: Sendable {
  /// Whether an app that opens the URL scheme `ios` is installed; `android` is Android's application id, unused here.
  public static func isInstalled(android: String, ios: String) -> Bool {
    #if canImport(UIKit) && os(iOS)
    guard !ios.isEmpty, let url = Foundation.URL(string: "\(ios)://") else { return false }
    let ask: @MainActor @Sendable () -> Bool = { UIApplication.shared.canOpenURL(url) }
    if Thread.isMainThread {
      return MainActor.assumeIsolated { ask() }
    }
    return DispatchQueue.main.sync { MainActor.assumeIsolated { ask() } }
    #else
    return false
    #endif
  }
}
