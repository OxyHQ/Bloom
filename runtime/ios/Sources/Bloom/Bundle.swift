// Bloom (app): Bundle.bloom on iOS: the running app's own version and build, as `App(version:, build:)` declares them (the build
// writes them into Info.plist as `CFBundleShortVersionString` and `CFBundleVersion`). Bloom's `Bundle` is Foundation's, whose
// `main` is the app; a bundle without them (a test) has the version "0.0.0" and the build 0.
import Foundation

extension Bundle {
  /// `App(version: "1.2.0")`: the version people read (major.minor.patch).
  public var version: String { (object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "0.0.0" }

  /// `App(build: 1200)`: the number a store orders releases by.
  public var build: Int { (object(forInfoDictionaryKey: "CFBundleVersion") as? String).flatMap { Int($0) } ?? 0 }
}
