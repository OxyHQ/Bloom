// Bloom (media): LiveAudio.bloom's API on iOS. A live audio room is WebRTC on a LiveKit server: the web joins through
// livekit-client and Android through LiveKit's Android SDK, and iOS needs LiveKit's Swift SDK (`client-sdk-swift`), which the Bloom
// runtime does not carry (it has no package dependencies). Until a build adds it, `join` says so through `onError` and ends the room
// (`onState(.disconnected)`, once and last, as a room that could not connect does), so an app's live room keeps its control plane
// and shows no audio, and `setMicrophone` answers `.unavailable` (after the permission, as on every platform).
import Foundation

/// The runtime's handle of a room.
public final class LiveAudioHandle: @unchecked Sendable {
  let state = Locked(LiveAudioState.connecting)
  init() {}
}

/// Where a room's connection is.
public enum LiveAudioState: String, Sendable, Hashable {
  case connecting
  case connected
  /// The connection dropped and is being made again: the room is still the program's.
  case reconnecting
  /// The room is over (left, ended by the server, or lost for good). Said once, last.
  case disconnected
}

/// How `setMicrophone` ended.
public enum LiveAudioMicrophone: String, Sendable, Hashable {
  /// The microphone is published: the room hears it.
  case on
  /// The microphone is closed.
  case off
  /// The person said no, and can be asked again.
  case denied
  /// The person said no for good: only the system's settings can allow it (`Permissions.openSettings()`).
  case blocked
  /// The room is not connected, or there is no microphone.
  case unavailable
}

/// A live audio room the program has joined.
public struct LiveAudioRoom: Sendable {
  public let handle: LiveAudioHandle

  /// Joins the room on the LiveKit server at `url` (`wss://…`) as the participant `token` names. Without LiveKit's Swift SDK in
  /// the build, the room ends at once: `onError` says why and `onState` hears `.disconnected`.
  @MainActor
  public static func join(
    _ url: String,
    token: String,
    cancellation: TaskSignal? = nil,
    onState: @escaping (LiveAudioState) -> Void = { _ in },
    onParticipants: @escaping ([String]) -> Void = { _ in },
    onSpeakers: @escaping ([String]) -> Void = { _ in },
    onError: @escaping (String) -> Void = { _ in }
  ) -> LiveAudioRoom {
    let handle = LiveAudioHandle()
    Task { @MainActor in
      onError("live audio is not available on iOS in this build (LiveKit's Swift SDK is not linked)")
      handle.state.withLock { $0 = .disconnected }
      onState(.disconnected)
    }
    return LiveAudioRoom(handle: handle)
  }

  /// Publishes the microphone (`true`, asking for its permission first) or closes it (`false`).
  public func setMicrophone(_ on: Bool) async -> LiveAudioMicrophone {
    if on {
      let answer = await Permissions.request(.microphone)
      if answer == .blocked { return .blocked }
      if answer != .granted { return .denied }
    }
    return state == .connected ? (on ? .on : .off) : .unavailable
  }

  /// Leaves the room: its audio stops, the microphone closes, and `onState` hears `.disconnected`.
  public func leave() { handle.state.withLock { $0 = .disconnected } }

  /// Where the room's connection is now.
  public var state: LiveAudioState { handle.state.withLock { $0 } }
}
