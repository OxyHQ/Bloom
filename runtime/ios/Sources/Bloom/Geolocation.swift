// Bloom (device): Geolocation.bloom on iOS: where the device is now, once: CoreLocation's `requestLocation` behind
// `Permissions.request(.location)` (ported from `Native/BloomGeolocation/ios`), with `NSLocationWhenInUseUsageDescription` in the
// app's Info.plist. A fix of the last minute is reused rather than waited for.
import Foundation

#if canImport(CoreLocation)
import CoreLocation
#endif

/// A position on the Earth: WGS 84 degrees, and how far from it the device may be, in metres.
public struct GeoPosition: Equatable, Hashable, Sendable {
  public let latitude: Double
  public let longitude: Double
  /// The radius, in metres, the device is within (68% confidence).
  public let accuracy: Double

  public init(latitude: Double, longitude: Double, accuracy: Double) {
    self.latitude = latitude
    self.longitude = longitude
    self.accuracy = accuracy
  }
}

/// Why `Geolocation.current` gave no position.
public enum GeolocationError: Error, Equatable, Hashable, Sendable {
  /// The person did not allow the location.
  case denied
  /// The device has no fix to give: the location is off, or there is no signal.
  case unavailable
  /// No fix came within the time allowed.
  case timeout
}

/// The device's location service.
public enum Geolocation {
  /// Where the device is now. Asks for the location permission first when the person can still be asked; `timeout` is in seconds.
  public static func current(highAccuracy: Bool = false, timeout: Double = 15) async throws -> GeoPosition {
    let answer = await Permissions.request(.location)
    if answer != .granted { throw GeolocationError.denied }
    return try position(await locate(highAccuracy, Int(timeout * 1000.0)))
  }

  /// The platform's answer (`ok`, latitude, longitude, accuracy; or `denied`, `unavailable`, `timeout` alone) as a position or
  /// the error it names.
  static func position(_ parts: [String]) throws -> GeoPosition {
    if parts.count >= 4 && parts[0] == "ok", let latitude = Double(parts[1]), let longitude = Double(parts[2]) {
      return GeoPosition(latitude: latitude, longitude: longitude, accuracy: Double(parts[3]) ?? 0.0)
    }
    switch parts.first ?? "" {
    case "denied": throw GeolocationError.denied
    case "timeout": throw GeolocationError.timeout
    default: throw GeolocationError.unavailable
    }
  }

  private static func locate(_ highAccuracy: Bool, _ timeoutMs: Int) async -> [String] {
    #if canImport(CoreLocation) && !os(watchOS)
    return await BloomLocating.shared.current(highAccuracy: highAccuracy, timeoutMs: timeoutMs)
    #else
    return ["unavailable"]
    #endif
  }
}

#if canImport(CoreLocation) && !os(watchOS)
/// One location manager for the app, answering one request at a time.
@MainActor
final class BloomLocating: NSObject, CLLocationManagerDelegate {
  static let shared = BloomLocating()

  private let manager = CLLocationManager()
  private var locating: CheckedContinuation<[String], Never>?

  override private init() {
    super.init()
    manager.delegate = self
  }

  /// One fix: the last minute's when there is one, otherwise CoreLocation's next, within `timeoutMs`.
  func current(highAccuracy: Bool, timeoutMs: Int) async -> [String] {
    let status = manager.authorizationStatus
    #if os(macOS)
    let allowed = status == .authorizedAlways || status == .authorized
    #else
    let allowed = status == .authorizedWhenInUse || status == .authorizedAlways
    #endif
    guard allowed else { return ["denied"] }
    if let last = manager.location, -last.timestamp.timeIntervalSinceNow <= 60 { return Self.answer(last) }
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
    ["ok", String(location.coordinate.latitude), String(location.coordinate.longitude), String(max(location.horizontalAccuracy, 0))]
  }

  private func finish(_ answer: [String]) {
    guard let pending = locating else { return }
    locating = nil
    pending.resume(returning: answer)
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let last = locations.last else { return }
    let answer = Self.answer(last)
    Task { @MainActor in self.finish(answer) }
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
    let denied = (error as? CLError)?.code == .denied
    Task { @MainActor in self.finish([denied ? "denied" : "unavailable"]) }
  }
}
#endif
