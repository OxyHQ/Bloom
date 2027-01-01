// iOS has no linked LiveKit frame-encryption provider. Preserve the same
// contract without requesting capture or attempting an unencrypted join.
private enum GroupMediaError: Error { case unavailable }

public final class GroupMediaHandle: Sendable {
  fileprivate init() {}
}

public struct GroupMedia: Sendable {
  public let handle: GroupMediaHandle

  public static var supported: Bool { false }

  public static func open(
    onState: @escaping (PeerState) -> Void,
    onVideo: @escaping (String, String) -> Void
  ) -> GroupMedia {
    GroupMedia(handle: GroupMediaHandle())
  }

  public func capture(video: Bool) async throws { throw GroupMediaError.unavailable }

  public func connect(
    url: String, token: String, identity: String, key: String, servers: String, relayOnly: Bool
  ) async throws {
    throw GroupMediaError.unavailable
  }

  public func allow(_ identity: String, key: String) async throws { throw GroupMediaError.unavailable }
  public func deny(_ identity: String) {}
  public func setMuted(_ muted: Bool) {}
  public func setCamera(_ enabled: Bool) async throws { throw GroupMediaError.unavailable }
  public func setOutputMuted(_ muted: Bool) {}
  public func setSpeaker(_ enabled: Bool) -> Bool { false }
  public func close() {}
}
