// Bloom (app): `Permissions.bloom` on iOS, the platform's runtime permissions as the person answers them.
//
//     if await Permissions.status(.camera) == .undetermined {
//       let answer = await Permissions.request(.camera)
//       if answer == .blocked { await Permissions.openSettings() }
//     }
//
// `status` never asks; `request` shows the system's prompt while the person has not been asked and answers without one
// otherwise. iOS asks once: a permission the person declined (or that is restricted on the device) can only be changed in the
// system's settings, so it is `.blocked`, never `.denied`. A permission whose usage description the app's Info.plist lacks
// (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSPhotoLibraryUsageDescription`,
// `NSLocationWhenInUseUsageDescription`, `NSContactsUsageDescription`, `NSCalendarsFullAccessUsageDescription`) is `.blocked`
// too, as Android's undeclared permission is: iOS ends an app that asks without one. Where none of the platform's frameworks exist
// (Linux, a server) every permission is `.denied`.
import Foundation

#if canImport(AVFoundation)
import AVFoundation
#endif
#if canImport(Photos)
import Photos
#endif
#if canImport(CoreLocation)
import CoreLocation
#endif
#if canImport(Contacts)
import Contacts
#endif
#if canImport(EventKit)
import EventKit
#endif
#if canImport(UserNotifications)
import UserNotifications
#endif
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// What a program can ask the person for.
public enum Permission: Equatable, Hashable, Sendable, CaseIterable {
  case camera
  case microphone
  case photos
  case location
  case contacts
  /// The device's calendars, read (`DeviceCalendar.events`): EventKit's full access to events.
  case calendar
  case notifications
}

/// The answer to a permission.
public enum PermissionStatus: Equatable, Hashable, Sendable {
  /// The person has not been asked: a `request` will ask.
  case undetermined
  /// The app may use it.
  case granted
  /// The person said no, and can be asked again.
  case denied
  /// The person said no for good: only the system's settings can grant it.
  case blocked
}

extension Notification.Name {
  /// Posted after `Permissions.request` answers: a view that waits on a permission (`CameraPreview`) looks again.
  public static let bloomPermissionsChanged = Notification.Name("so.oxy.bloom.permissionsChanged")
}

/// The platform's runtime permissions.
public enum Permissions {
  /// Where `permission` stands now, without asking.
  public static func status(_ permission: Permission) async -> PermissionStatus {
    if !declared(permission) { return .blocked }
    return await current(permission)
  }

  /// Asks for `permission` (the system's prompt, when the person can still be asked) and gives the answer.
  public static func request(_ permission: Permission) async -> PermissionStatus {
    if !declared(permission) { return .blocked }
    let before = await current(permission)
    if before != .undetermined { return before }
    let answer = await ask(permission)
    NotificationCenter.default.post(name: .bloomPermissionsChanged, object: nil)
    return answer
  }

  /// Opens the app's page in the system's settings, where a `.blocked` permission can be allowed.
  public static func openSettings() async {
    #if canImport(UIKit) && !os(watchOS)
    await MainActor.run {
      if let url = Foundation.URL(string: UIApplication.openSettingsURLString) {
        UIApplication.shared.open(url)
      }
    }
    #elseif canImport(AppKit)
    await MainActor.run {
      if let url = Foundation.URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy") {
        _ = NSWorkspace.shared.open(url)
      }
    }
    #endif
  }

  /// The Info.plist key iOS requires before it asks for `permission`; none for one that needs no key.
  static func usageKey(_ permission: Permission) -> String? {
    switch permission {
    case .camera: return "NSCameraUsageDescription"
    case .microphone: return "NSMicrophoneUsageDescription"
    case .photos: return "NSPhotoLibraryUsageDescription"
    case .location: return "NSLocationWhenInUseUsageDescription"
    case .contacts: return "NSContactsUsageDescription"
    case .calendar: return "NSCalendarsFullAccessUsageDescription"
    case .notifications: return nil
    }
  }

  /// Whether the app may ask for `permission` here: its usage description is in the app's Info.plist. A process that is no app
  /// (a test runner, a command-line tool) is not held to it.
  static func declared(_ permission: Permission) -> Bool {
    #if os(iOS)
    guard let key = usageKey(permission) else { return true }
    guard Bundle.main.bundleURL.pathExtension == "app" else { return true }
    return (Bundle.main.object(forInfoDictionaryKey: key) as? String).map { !$0.isEmpty } ?? false
    #else
    _ = permission
    return true
    #endif
  }

  // MARK: - Each framework's answer

  static func current(_ permission: Permission) async -> PermissionStatus {
    switch permission {
    case .camera:
      #if canImport(AVFoundation)
      return captureStatus(AVCaptureDevice.authorizationStatus(for: .video))
      #else
      return .denied
      #endif
    case .microphone:
      #if canImport(AVFoundation) && (os(iOS) || os(macOS))
      return recordStatus(AVAudioApplication.shared.recordPermission)
      #else
      return .denied
      #endif
    case .photos:
      #if canImport(Photos)
      return photosStatus(PHPhotoLibrary.authorizationStatus(for: .readWrite))
      #else
      return .denied
      #endif
    case .location:
      #if canImport(CoreLocation)
      return await MainActor.run { locationStatus(CLLocationManager().authorizationStatus) }
      #else
      return .denied
      #endif
    case .contacts:
      #if canImport(Contacts)
      return contactsStatus(CNContactStore.authorizationStatus(for: .contacts))
      #else
      return .denied
      #endif
    case .calendar:
      #if canImport(EventKit)
      return eventsStatus(EKEventStore.authorizationStatus(for: .event))
      #else
      return .denied
      #endif
    case .notifications:
      #if canImport(UserNotifications)
      let settings = await UNUserNotificationCenter.current().notificationSettings()
      return notificationStatus(settings.authorizationStatus)
      #else
      return .denied
      #endif
    }
  }

  static func ask(_ permission: Permission) async -> PermissionStatus {
    switch permission {
    case .camera:
      #if canImport(AVFoundation)
      _ = await AVCaptureDevice.requestAccess(for: .video)
      return captureStatus(AVCaptureDevice.authorizationStatus(for: .video))
      #else
      return .denied
      #endif
    case .microphone:
      #if canImport(AVFoundation) && (os(iOS) || os(macOS))
      _ = await AVAudioApplication.requestRecordPermission()
      return recordStatus(AVAudioApplication.shared.recordPermission)
      #else
      return .denied
      #endif
    case .photos:
      #if canImport(Photos)
      return photosStatus(await PHPhotoLibrary.requestAuthorization(for: .readWrite))
      #else
      return .denied
      #endif
    case .location:
      #if canImport(CoreLocation)
      return locationStatus(await LocationPermissionAsker.ask())
      #else
      return .denied
      #endif
    case .contacts:
      #if canImport(Contacts)
      _ = try? await CNContactStore().requestAccess(for: .contacts)
      return contactsStatus(CNContactStore.authorizationStatus(for: .contacts))
      #else
      return .denied
      #endif
    case .calendar:
      #if canImport(EventKit)
      _ = try? await EKEventStore().requestFullAccessToEvents()
      return eventsStatus(EKEventStore.authorizationStatus(for: .event))
      #else
      return .denied
      #endif
    case .notifications:
      #if canImport(UserNotifications)
      _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
      return await current(.notifications)
      #else
      return .denied
      #endif
    }
  }

  #if canImport(AVFoundation)
  static func captureStatus(_ status: AVAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    case .authorized: return .granted
    case .denied, .restricted: return .blocked
    @unknown default: return .blocked
    }
  }
  #endif

  #if canImport(AVFoundation) && (os(iOS) || os(macOS))
  static func recordStatus(_ status: AVAudioApplication.recordPermission) -> PermissionStatus {
    switch status {
    case .undetermined: return .undetermined
    case .granted: return .granted
    case .denied: return .blocked
    @unknown default: return .blocked
    }
  }
  #endif

  #if canImport(Photos)
  static func photosStatus(_ status: PHAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    // The photos the person chose: the app may read those.
    case .authorized, .limited: return .granted
    case .denied, .restricted: return .blocked
    @unknown default: return .blocked
    }
  }
  #endif

  #if canImport(CoreLocation)
  static func locationStatus(_ status: CLAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    case .denied, .restricted: return .blocked
    case .authorizedAlways: return .granted
    #if os(iOS)
    case .authorizedWhenInUse: return .granted
    #endif
    @unknown default: return .granted
    }
  }
  #endif

  #if canImport(Contacts)
  static func contactsStatus(_ status: CNAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    case .authorized: return .granted
    case .denied, .restricted: return .blocked
    // iOS 18's `.limited` (the contacts the person chose), and any later answer.
    default: return .granted
    }
  }
  #endif

  #if canImport(EventKit)
  static func eventsStatus(_ status: EKAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    case .fullAccess: return .granted
    // `.writeOnly` reads nothing: the app may add events but not see them.
    default: return .blocked
    }
  }
  #endif

  #if canImport(UserNotifications)
  static func notificationStatus(_ status: UNAuthorizationStatus) -> PermissionStatus {
    switch status {
    case .notDetermined: return .undetermined
    case .denied: return .blocked
    case .authorized, .provisional: return .granted
    #if os(iOS)
    case .ephemeral: return .granted
    #endif
    @unknown default: return .granted
    }
  }
  #endif
}

#if canImport(CoreLocation)
/// One location prompt: Core Location answers through a delegate, on the main thread, and only while its manager lives.
@MainActor
private final class LocationPermissionAsker: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  private var continuation: CheckedContinuation<CLAuthorizationStatus, Never>?
  /// Each prompt alive until it is answered.
  private static var asking: [LocationPermissionAsker] = []

  static func ask() async -> CLAuthorizationStatus {
    let asker = LocationPermissionAsker()
    asking.append(asker)
    defer { asking.removeAll { $0 === asker } }
    return await withCheckedContinuation { continuation in
      asker.continuation = continuation
      asker.manager.delegate = asker
      #if os(iOS)
      asker.manager.requestWhenInUseAuthorization()
      #else
      asker.manager.requestAlwaysAuthorization()
      #endif
    }
  }

  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = manager.authorizationStatus
    // The manager reports where it stands as soon as it has a delegate: the prompt's answer is the first change from that.
    if status == .notDetermined { return }
    MainActor.assumeIsolated {
      continuation?.resume(returning: status)
      continuation = nil
    }
  }
}
#endif
