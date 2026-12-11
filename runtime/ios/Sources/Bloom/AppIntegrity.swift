// Bloom (I/O): AppIntegrity.bloom on iOS. App Attest comes later (iOS is paused): until then this platform has no proof to give,
// `method` is `.unsupported` and a Play Integrity token is unsupported, as on the web.
import Foundation

/// How this platform proves the app.
public enum AppIntegrityMethod: Sendable, Hashable {
  /// Google Play Integrity (Android).
  case playIntegrity
  /// Apple App Attest (iOS, later).
  case appAttest
  /// None here: the web (its `Origin` is the proof), or a platform without one yet.
  case unsupported
}

/// Why a token could not be had.
public enum AppIntegrityError: Error, Sendable, Hashable {
  /// This platform has no such proof.
  case unsupported
  /// The proof cannot be asked for now.
  case unavailable(String)
  /// The platform refused this app or this request.
  case refused(String)
}

/// The platform's proof of the genuine app.
public struct AppIntegrity: Sendable {
  /// `.unsupported` until App Attest lands here.
  public static var method: AppIntegrityMethod { .unsupported }

  /// Play Integrity is Android's: unsupported here.
  public static func playIntegrityToken(cloudProjectNumber: String, requestHash: String) async throws -> String {
    throw AppIntegrityError.unsupported
  }
}
