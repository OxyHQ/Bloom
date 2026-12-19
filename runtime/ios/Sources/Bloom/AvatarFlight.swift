// `AvatarFlight.bloom`'s types on iOS: the flights a screen launches. SwiftUI flies nothing yet: `launch` is false, as with reduced
// motion, so the anchors stay drawn where they are (the web's `avatar-flight.ts` and Android's `AvatarFlightExterns.kt` fly them).
import Foundation

/// How a flight travels: `arc` bows above the straight line and eases in and out; `straight` follows its `ease` alone.
public enum AvatarFlightPath: Equatable, Hashable, Sendable {
  case arc
  case straight
}

/// How a flight's time runs: `linear`, or `out`, decelerating into the target.
public enum AvatarFlightEase: Equatable, Hashable, Sendable {
  case linear
  case out
}

/// A joining avatar's journey, in milliseconds.
public let AVATAR_JOIN_DURATION = 950
/// Several joining together leave one after another, this far apart (ms).
public let AVATAR_JOIN_STAGGER = 120
/// The square a joining avatar shrinks into at the centre of the target, as it merges.
public let AVATAR_JOIN_LANDING_SIZE = 14.0

/// One avatar's journey from an anchor to another.
public struct AvatarFlightSpec: Equatable, Hashable, Sendable {
  public let key: String
  public let from: String
  public let to: String
  public var path: AvatarFlightPath
  public var ease: AvatarFlightEase
  public var duration: Int
  public var delay: Int
  public var merge: Bool
  public var landingSize: Double?

  public init(
    key: String, from: String, to: String, path: AvatarFlightPath = .arc, ease: AvatarFlightEase = .linear, duration: Int = 800,
    delay: Int = 0, merge: Bool = false, landingSize: Double? = nil
  ) {
    self.key = key
    self.from = from
    self.to = to
    self.path = path
    self.ease = ease
    self.duration = duration
    self.delay = delay
    self.merge = merge
    self.landingSize = landingSize
  }
}

/// The flights of avatars joining something: each leaves `from(key)`, shrinks into the centre of `to` and merges into it.
public func avatarJoinFlights(_ keys: [String], from: (String) -> String, to: String) -> [AvatarFlightSpec] {
  keys.enumerated().map { index, key in
    AvatarFlightSpec(
      key: "join:\(key)", from: from(key), to: to, duration: AVATAR_JOIN_DURATION, delay: index * AVATAR_JOIN_STAGGER, merge: true,
      landingSize: AVATAR_JOIN_LANDING_SIZE)
  }
}

/// A screen's avatar flights. SwiftUI flies nothing yet: `launch` is false and the anchors stay drawn.
public final class AvatarFlights: @unchecked Sendable {
  public init() {}

  public func launch(_ specs: [AvatarFlightSpec]) async -> Bool { false }

  public func cancel() {}
}
