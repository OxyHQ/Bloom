// Bloom (I/O): Device.bloom on iOS: `Device.current`, what the app runs on, read once: iOS (iPadOS on an iPad), `UIDevice`'s system
// version ("18.2") and model ("iPhone", "iPad"); no browser. Where there is no UIKit (a test on macOS) it is macOS, its version and
// no model.
import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// Where the app runs.
public enum DevicePlatform: String, Sendable, Hashable, CaseIterable {
  case web
  case android
  case ios
}

/// The operating system the app runs on (on the web, the browser's).
public enum OperatingSystem: String, Sendable, Hashable, CaseIterable {
  case android
  case ios
  case ipados
  case macos
  case windows
  case linux
  case chromeos
  /// One Bloom does not name (or a test's runtime).
  case other

  /// Its name as people write it, the same in every language; "Unknown" for `.other`.
  public var displayName: String {
    switch self {
    case .android: return "Android"
    case .ios: return "iOS"
    case .ipados: return "iPadOS"
    case .macos: return "macOS"
    case .windows: return "Windows"
    case .linux: return "Linux"
    case .chromeos: return "ChromeOS"
    case .other: return "Unknown"
    }
  }
}

/// A browser's family (the web's; never on iOS).
public enum BrowserFamily: String, Sendable, Hashable, CaseIterable {
  case chrome
  case edge
  case firefox
  case safari
  case samsungInternet
  case opera
  /// One Bloom does not name.
  case other

  /// Its name as people write it, the same in every language; "Browser" for `.other`.
  public var displayName: String {
    switch self {
    case .chrome: return "Chrome"
    case .edge: return "Edge"
    case .firefox: return "Firefox"
    case .safari: return "Safari"
    case .samsungInternet: return "Samsung Internet"
    case .opera: return "Opera"
    case .other: return "Browser"
    }
  }
}

/// The browser a web app runs in.
public struct BrowserIdentity: Sendable, Hashable {
  public let family: BrowserFamily
  /// Its major version, or none where it does not say it.
  public let version: String?

  public init(family: BrowserFamily, version: String?) {
    self.family = family
    self.version = version
  }
}

/// What the app runs on: `Device.current`.
public struct DeviceIdentity: Sendable, Hashable {
  public let platform: DevicePlatform
  public let os: OperatingSystem
  /// The operating system's version ("18.2").
  public let osVersion: String?
  /// The device's model ("iPhone", "iPad").
  public let model: String?
  /// The name the person gave the device (`UIDevice.name`). From iOS 16 the system says the model ("iPhone") unless the app holds
  /// Apple's user-assigned device name entitlement.
  public let name: String?
  /// None on iOS: the app is no page in a browser.
  public let browser: BrowserIdentity?

  public init(
    platform: DevicePlatform, os: OperatingSystem, osVersion: String?, model: String?, name: String? = nil, browser: BrowserIdentity?
  ) {
    self.platform = platform
    self.os = os
    self.osVersion = osVersion
    self.model = model
    self.name = name
    self.browser = browser
  }
}

/// The device the app runs on.
public enum Device {
  /// What the app runs on, read once when it is first asked for.
  public static let current: DeviceIdentity = read()

  static func read() -> DeviceIdentity {
    #if canImport(UIKit) && !os(watchOS)
    let ask: @MainActor @Sendable () -> (String, String, Bool, String) = {
      let device = UIDevice.current
      return (device.systemVersion, device.model, device.userInterfaceIdiom == .pad, device.name)
    }
    let (version, model, pad, name) =
      Thread.isMainThread ? MainActor.assumeIsolated { ask() } : DispatchQueue.main.sync { MainActor.assumeIsolated { ask() } }
    return DeviceIdentity(
      platform: .ios,
      os: pad ? .ipados : .ios,
      osVersion: version.isEmpty ? nil : version,
      model: model.isEmpty ? nil : model,
      name: name.isEmpty ? nil : name,
      browser: nil
    )
    #else
    let version = ProcessInfo.processInfo.operatingSystemVersion
    return DeviceIdentity(
      platform: .ios,
      os: .macos,
      osVersion: version.patchVersion == 0
        ? "\(version.majorVersion).\(version.minorVersion)"
        : "\(version.majorVersion).\(version.minorVersion).\(version.patchVersion)",
      model: nil,
      browser: nil
    )
    #endif
  }
}
