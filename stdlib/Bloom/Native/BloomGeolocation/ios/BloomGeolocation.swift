// Bloom's location (ADR 0004: Bloom's own platform API, no Expo module): the iOS side of `Geolocation.current`
// (stdlib/Bloom/Geolocation.bloom), over CoreLocation: `requestWhenInUseAuthorization` when the person has not been
// asked, then one `requestLocation`. The app's Info.plist carries `NSLocationWhenInUseUsageDescription`.
//
// Unbuilt until the iOS lane's `bloom build ios` (the Mac in hangar), as the other native modules' Swift is. Its answer
// is the module's: four strings (`ok`, latitude, longitude, accuracy in metres), or `denied`, `unavailable` or
// `timeout` alone.

import CoreLocation
import Foundation

@MainActor
public final class BloomGeolocation: NSObject, CLLocationManagerDelegate {
  public static let shared = BloomGeolocation()

  private let manager = CLLocationManager()
  private var authorizing: CheckedContinuation<CLAuthorizationStatus, Never>?
  private var locating: CheckedContinuation<[String], Never>?

  override private init() {
    super.init()
    manager.delegate = self
  }

  /// One fix: the last minute's when there is one, otherwise CoreLocation's next, within `timeoutMs`.
  public func current(highAccuracy: Bool, timeoutMs: Int) async -> [String] {
    guard CLLocationManager.locationServicesEnabled() else { return ["unavailable"] }
    var status = manager.authorizationStatus
    if status == .notDetermined {
      status = await withCheckedContinuation { continuation in
        authorizing = continuation
        manager.requestWhenInUseAuthorization()
      }
    }
    guard status == .authorizedWhenInUse || status == .authorizedAlways else { return ["denied"] }
    if let last = manager.location, -last.timestamp.timeIntervalSinceNow <= 60 {
      return Self.answer(last)
    }
    guard locating == nil else { return ["unavailable"] }
    manager.desiredAccuracy = highAccuracy ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
    return await withCheckedContinuation { continuation in
      locating = continuation
      manager.requestLocation()
      if timeoutMs > 0 {
        Task { @MainActor in
          try? await Task.sleep(nanoseconds: UInt64(timeoutMs) * 1_000_000)
          self.finish(["timeout"])
        }
      }
    }
  }

  nonisolated private static func answer(_ location: CLLocation) -> [String] {
    [
      "ok",
      String(location.coordinate.latitude),
      String(location.coordinate.longitude),
      String(max(location.horizontalAccuracy, 0)),
    ]
  }

  private func finish(_ answer: [String]) {
    guard let pending = locating else { return }
    locating = nil
    pending.resume(returning: answer)
  }

  nonisolated public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    let status = manager.authorizationStatus
    Task { @MainActor in
      guard status != .notDetermined, let pending = self.authorizing else { return }
      self.authorizing = nil
      pending.resume(returning: status)
    }
  }

  nonisolated public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let last = locations.last else { return }
    let answer = Self.answer(last)
    Task { @MainActor in self.finish(answer) }
  }

  nonisolated public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    let denied = (error as? CLError)?.code == .denied
    Task { @MainActor in self.finish([denied ? "denied" : "unavailable"]) }
  }
}
