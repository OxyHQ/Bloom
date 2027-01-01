// This target does not link WebRTC. Do not request permissions or advertise
// a call action until it has a provider for the whole media session.
public enum PeerState: String, Sendable, Hashable {
  case connecting, connected, disconnected, failed, closed
}

private enum PeerMediaError: Error { case unavailable }

public final class PeerHandle: Sendable {
  fileprivate init() {}
}

public struct PeerMedia: Sendable {
  public let handle: PeerHandle

  public static var supported: Bool { false }

  public static func open(
    onState: @escaping (PeerState) -> Void,
    onVideo: @escaping (String, String) -> Void
  ) -> PeerMedia {
    PeerMedia(handle: PeerHandle())
  }

  public func capture(video: Bool) async throws { throw PeerMediaError.unavailable }
  public func connect(servers: String, relayOnly: Bool) async throws { throw PeerMediaError.unavailable }
  public func offer() async throws -> String { throw PeerMediaError.unavailable }
  public func answer(_ offer: String) async throws -> String { throw PeerMediaError.unavailable }
  public func accept(_ answer: String) async throws { throw PeerMediaError.unavailable }
  public func setMuted(_ muted: Bool) {}
  public func setCamera(_ enabled: Bool) async throws { throw PeerMediaError.unavailable }
  public func setOutputMuted(_ muted: Bool) {}
  public func setSpeaker(_ enabled: Bool) -> Bool { false }
  public func close() {}
}
