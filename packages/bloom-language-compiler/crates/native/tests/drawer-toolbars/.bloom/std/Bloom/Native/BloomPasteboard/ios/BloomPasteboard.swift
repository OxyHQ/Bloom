// Bloom's pasteboard (ADR 0004: Bloom's own platform API, no Expo module): the iOS side of
// `extern native "BloomPasteboard"` (stdlib/Bloom/Pasteboard.bloom), over
// `UIPasteboard.general`.
//
// Unbuilt until the iOS lane's `bloom build ios` (the Mac in hangar): the TurboModule (or the
// Swift backend's direct call) calls these.

import UIKit

@MainActor
public enum BloomPasteboard {
  public static func setString(_ text: String) -> Bool {
    UIPasteboard.general.string = text
    return true
  }

  /// The text on the pasteboard (reading it may show the system's paste notice).
  public static func string() -> String? { UIPasteboard.general.string }

  /// Whether it holds text, without reading it (no paste notice).
  public static func hasStrings() -> Bool { UIPasteboard.general.hasStrings }
}
