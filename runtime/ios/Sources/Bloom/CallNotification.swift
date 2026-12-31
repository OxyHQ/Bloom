// A simulated session must never be reported to CallKit. Use the app's own controls on iOS.
import Foundation

public struct CallNotification: Sendable {
  public static var isSupported: Bool { false }

  public static func show(
    title: String, channel: String, startedAt: Date, returnToCall: String, endCall: String,
    onReturn: () -> Void, onEnd: () -> Void
  ) -> String? { nil }

  public static func hide(_ id: String) {}
}
