// Bloom (screensaver): `Core.bloom`'s `ScreensaverHost` and `ScreensaverContext`, what `@Environment(\.screensaver)` holds inside the
// app's screensaver (docs/screensaver.mdx). BloomUI's host sets it; it is `nil` anywhere else.
import Foundation

/// Who draws a screensaver: the app's own host, after the app's idle time without input, or the system's, which owns its own timeout.
public enum ScreensaverHost: String, Hashable, Sendable, Codable {
  case app
  case system
}

/// Inside the app's screensaver: which host draws it.
public struct ScreensaverContext: Hashable, Sendable, Codable {
  public let host: ScreensaverHost
  public init(host: ScreensaverHost) { self.host = host }
}
