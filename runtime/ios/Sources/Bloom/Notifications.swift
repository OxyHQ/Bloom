// Bloom (stdlib/Bloom/Notifications.bloom) on iOS. APNs comes later (iOS is paused): until then this platform has no push token,
// no notification is opened through it and the icon's badge is left alone, as on the web without the Badging API.
import Foundation

/// Who delivers a device's pushes, as a server that sends them names it.
public enum PushService: String, Sendable, Hashable {
  case fcm
  case apns
  case webpush
}

/// The address a server sends this device's pushes to.
public struct PushToken: Sendable, Hashable {
  public let value: String
  public let service: PushService

  public init(value: String, service: PushService) {
    self.value = value
    self.service = service
  }
}

/// The device's push notifications.
public enum Notifications {
  /// No token until APNs lands here.
  public static func pushToken() async -> PushToken? { nil }

  /// No token changes until APNs lands here.
  @discardableResult
  public static func onPushTokenChange(_ action: @escaping @MainActor (PushToken) -> Void) -> () -> Void { {} }

  /// No notification opens through this until APNs lands here.
  @discardableResult
  public static func onOpen(_ action: @escaping @MainActor ([String: String]) -> Void) -> () -> Void { {} }

  /// The badge waits for APNs' permission flow: nothing yet.
  public static func setBadge(_ count: Int) async {}
}
