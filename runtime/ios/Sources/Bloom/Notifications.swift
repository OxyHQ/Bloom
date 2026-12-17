// Bloom (stdlib/Bloom/Notifications.bloom) on iOS. APNs comes later (iOS is paused): until then this platform has no push token and
// no notification is opened through it. The icon's badge is the system's (`UNUserNotificationCenter.setBadgeCount`).
import Foundation

#if canImport(UserNotifications)
import UserNotifications
#endif

/// Who delivers a device's pushes, as a server that sends them names it.
public enum PushService: String, Sendable, Hashable {
  case fcm
  case apns
  case webpush
}

/// A browser's Web Push subscription: where a server posts its pushes and the keys it encrypts them with (RFC 8291).
public struct WebPushSubscription: Sendable, Hashable {
  public let endpoint: String
  public let p256dh: String
  public let auth: String

  public init(endpoint: String, p256dh: String, auth: String) {
    self.endpoint = endpoint
    self.p256dh = p256dh
    self.auth = auth
  }
}

/// What a server sends a device's pushes to, by who delivers them.
public enum PushAddress: Sendable, Hashable {
  case fcm(token: String)
  case apns(token: String)
  case webPush(WebPushSubscription)
}

/// The address a server sends this device's pushes to.
public struct PushToken: Sendable, Hashable {
  @available(*, deprecated, message: "read `address`, the token by service (a Web Push subscription's endpoint and keys)")
  public var value: String { token }
  public let service: PushService
  private let token: String

  public init(value: String, service: PushService) {
    self.token = value
    self.service = service
  }

  /// The token by who delivers it. iOS hands out none yet; a Web Push token's parts are its JSON's.
  public var address: PushAddress {
    switch service {
    case .fcm: return .fcm(token: token)
    case .apns: return .apns(token: token)
    case .webpush:
      let json = (try? JSONSerialization.jsonObject(with: Data(token.utf8))) as? [String: Any]
      let keys = json?["keys"] as? [String: Any]
      return .webPush(
        WebPushSubscription(
          endpoint: json?["endpoint"] as? String ?? "",
          p256dh: keys?["p256dh"] as? String ?? "",
          auth: keys?["auth"] as? String ?? ""
        )
      )
    }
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

  /// Puts `count` on the app's icon (0 takes it off): the system draws it once the person allowed notifications with badges
  /// (`Permissions.request(.notifications)` asks for them), and ignores it before.
  public static func setBadge(_ count: Int) async {
    #if canImport(UserNotifications) && !os(watchOS)
    try? await UNUserNotificationCenter.current().setBadgeCount(max(0, count))
    #endif
  }
}
