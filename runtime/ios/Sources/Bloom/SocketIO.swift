// Bloom (I/O): SocketIO.bloom on iOS, ported from the .bloom file: `SocketIOClient`, a Socket.IO client over `WebSocket` with no
// dependency: Engine.IO v4 on the WebSocket transport, falling back to HTTP long-polling (and upgrading from it) where a WebSocket
// cannot open, namespaces multiplexed over one connection, events and their acknowledgements, the handshake's `auth` asked anew on
// every connection, the server's heartbeat watched, reconnection with a backoff, rooms joined while a view wants them and joined
// again after every reconnection, a pause while the app is in the background and a wait while the device is offline, and binary
// attachments (Socket.IO's binary events and acks: bytes beside an event's JSON, each in its own frame): `emit(name, data,
// attachments: [bytes])` with `socketIOPlaceholder(0)` in `data`, and `onBinary(name)` hears an event with the attachments it carried.
// A transport carries Engine.IO's frames as text, a binary frame in Engine.IO's own text form (`b` and its base64, as long-polling
// sends it); the WebSocket transport sends and reads those as binary messages.
//
// The client and its transports live on the main actor, where the program's code runs and where `WebSocket` delivers its events;
// the frame codec (`decodeSocketIOFrame`, `encodeSocketIOEvent`, …) is pure.
import Foundation
import Observation

/// A frame of the Engine.IO v4 / Socket.IO v5 protocol, as the client reads it.
public enum SocketIOPacket: Equatable, Hashable, Sendable {
  /// Engine.IO's open (`0{…}`): the server's heartbeat, in milliseconds.
  case open(pingInterval: Int, pingTimeout: Int)
  /// The server's heartbeat (`2`), answered with `3`.
  case ping
  /// Engine.IO's close (`1`).
  case close
  /// The namespace accepted the connection (`40{…}`).
  case connect
  /// The namespace refused the connection (`44{…}`), with the server's message.
  case connectError(message: String)
  /// The server left the namespace (`41`).
  case disconnect
  /// An event (`42[id][name, …args]`): its name, its first argument (`null` without one) and the ack id it asks for.
  case event(name: String, data: JSONValue, ack: Int?)
  /// The answer to an emit that asked for one (`43id[…args]`): its first argument.
  case ack(id: Int, data: JSONValue)
  /// Anything else (a pong, an upgrade, a noop): ignored.
  case other
}

/// A frame and the namespace it belongs to (`/`, the default one, for Engine.IO's own frames), with the binary attachments that follow
/// it: a binary event (`451-["name",{"_placeholder":true,"num":0}]`) is an `.event`, and a binary ack (`461-3[…]`) an `.ack`, whose
/// `attachments` frames come next, each one binary.
public struct SocketIOFrame: Equatable, Hashable, Sendable {
  public let namespace: String
  public let packet: SocketIOPacket
  /// How many binary frames follow this one (0 for a frame with none).
  public let attachments: Int

  public init(namespace: String, packet: SocketIOPacket, attachments: Int = 0) {
    self.namespace = namespace
    self.packet = packet
    self.attachments = attachments
  }
}

/// Where an attachment sits in an event's data: `{"_placeholder":true,"num":index}`, the `index`th of the `attachments` an `emit` sends
/// (Socket.IO's binary placeholder; a server's socket.io reads the attachment's bytes there).
public func socketIOPlaceholder(_ index: Int) -> JSONValue {
  JSON.parse("{\"_placeholder\":true,\"num\":\(index)}")
}

/// Engine.IO's text form of a binary frame (`b` and the bytes' base64, as long-polling carries one): what a transport hands over for a
/// binary message and takes to send one.
public func engineIOBinaryFrame(_ bytes: [Int]) -> String {
  "b" + engineIOBase64(bytes)
}

/// The bytes of a binary frame in Engine.IO's text form (`b…`), or `none` for a text frame or a base64 that does not read.
public func engineIOFrameBytes(_ frame: String) -> [Int]? {
  guard frame.hasPrefix("b") else { return nil }
  return engineIOBase64Bytes(frame.dropFirst())
}

private let ENGINE_IO_BASE64 = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")

/// `bytes` (each 0 to 255) as base64 with its padding (RFC 4648 section 4), as SocketIO.bloom writes it.
private func engineIOBase64(_ bytes: [Int]) -> String {
  var out = ""
  var i = 0
  while i + 2 < bytes.count {
    let n = ((bytes[i] & 255) << 16) | ((bytes[i + 1] & 255) << 8) | (bytes[i + 2] & 255)
    for shift in [18, 12, 6, 0] { out.append(ENGINE_IO_BASE64[(n >> shift) & 63]) }
    i += 3
  }
  let rest = bytes.count - i
  if rest == 1 {
    let n = (bytes[i] & 255) << 16
    out.append(ENGINE_IO_BASE64[(n >> 18) & 63])
    out.append(ENGINE_IO_BASE64[(n >> 12) & 63])
    out += "=="
  } else if rest == 2 {
    let n = ((bytes[i] & 255) << 16) | ((bytes[i + 1] & 255) << 8)
    out.append(ENGINE_IO_BASE64[(n >> 18) & 63])
    out.append(ENGINE_IO_BASE64[(n >> 12) & 63])
    out.append(ENGINE_IO_BASE64[(n >> 6) & 63])
    out += "="
  }
  return out
}

/// The bytes of a base64 text (padded or not, read up to its first `=`), or `none` when a character is not base64's.
private func engineIOBase64Bytes(_ text: Substring) -> [Int]? {
  var out: [Int] = []
  var buffer = 0
  var bits = 0
  for character in text {
    if character == "=" { break }
    guard let value = ENGINE_IO_BASE64.firstIndex(of: character) else { return nil }
    buffer = ((buffer << 6) | value) & 16_777_215
    bits += 6
    if bits >= 8 {
      bits -= 8
      out.append((buffer >> bits) & 255)
    }
  }
  return out
}

/// The WebSocket URL of a Socket.IO server: `https://host` and `/socket.io/` become
/// `wss://host/socket.io/?EIO=4&transport=websocket`. `none` for a base that is not http(s) or ws(s).
public func socketIOURL(_ base: String, path: String = "/socket.io/") -> String? {
  var origin = base
  while origin.hasSuffix("/") { origin = String(origin.dropLast()) }
  if origin.hasPrefix("https://") {
    origin = "wss://" + String(origin.dropFirst(8))
  } else if origin.hasPrefix("http://") {
    origin = "ws://" + String(origin.dropFirst(7))
  } else if !origin.hasPrefix("wss://") && !origin.hasPrefix("ws://") {
    return nil
  }
  var route = path.hasPrefix("/") ? path : "/" + path
  if !route.hasSuffix("/") { route += "/" }
  return "\(origin)\(route)?EIO=4&transport=websocket"
}

/// Reads one text frame of the default namespace; a frame of another namespace is `.other`.
public func decodeSocketIOPacket(_ text: String) -> SocketIOPacket {
  let frame = decodeSocketIOFrame(text)
  return frame.namespace == "/" ? frame.packet : .other
}

/// Reads one text frame with its namespace: `42/rooms,["room:ended",{…}]` is an event of `/rooms`.
public func decodeSocketIOFrame(_ text: String) -> SocketIOFrame {
  let root = "/"
  guard let engine = text.first else { return SocketIOFrame(namespace: root, packet: .other) }
  if engine == "0" {
    let open = JSON.parse(String(text.dropFirst()))
    return SocketIOFrame(
      namespace: root,
      packet: .open(pingInterval: open["pingInterval"].int ?? 25000, pingTimeout: open["pingTimeout"].int ?? 20000))
  }
  if engine == "1" { return SocketIOFrame(namespace: root, packet: .close) }
  if engine == "2" { return SocketIOFrame(namespace: root, packet: .ping) }
  let chars = Array(text)
  if engine != "4" || chars.count < 2 { return SocketIOFrame(namespace: root, packet: .other) }
  let kind = chars[1]
  var rest = Substring(text.dropFirst(2))
  // A binary event or ack (`5`, `6`) says first how many attachments follow it, up to its dash (`451-…`).
  var attachments = 0
  if kind == "5" || kind == "6" {
    let count = rest.prefix { $0 >= "0" && $0 <= "9" }
    rest = rest.dropFirst(count.count)
    guard rest.hasPrefix("-") else { return SocketIOFrame(namespace: root, packet: .other) }
    rest = rest.dropFirst()
    attachments = Int(count) ?? 0
  }
  var namespace = root
  // A namespace other than the default one comes first, up to its comma (`/rooms,…`, or a bare `/rooms`).
  if rest.hasPrefix("/") {
    let end = rest.firstIndex(of: ",") ?? rest.endIndex
    namespace = String(rest[rest.startIndex..<end])
    rest = end < rest.endIndex ? rest[rest.index(after: end)...] : rest[end...]
  }
  let digits = rest.prefix { $0 >= "0" && $0 <= "9" }
  rest = rest.dropFirst(digits.count)
  let id = Int(digits)
  switch kind {
  case "0":
    return SocketIOFrame(namespace: namespace, packet: .connect)
  case "1":
    return SocketIOFrame(namespace: namespace, packet: .disconnect)
  case "4":
    let refusal = rest.isEmpty ? JSONValue.null : JSON.parse(String(rest))
    return SocketIOFrame(namespace: namespace, packet: .connectError(message: refusal["message"].string ?? "connection refused"))
  case "2", "5":
    guard let args = JSON.parse(String(rest)).array, let name = args.first?.string else {
      return SocketIOFrame(namespace: namespace, packet: .other)
    }
    return SocketIOFrame(
      namespace: namespace, packet: .event(name: name, data: args.count > 1 ? args[1] : .null, ack: id), attachments: attachments)
  case "3", "6":
    guard let ackId = id else { return SocketIOFrame(namespace: namespace, packet: .other) }
    let args = JSON.parse(String(rest)).array ?? []
    return SocketIOFrame(namespace: namespace, packet: .ack(id: ackId, data: args.first ?? .null), attachments: attachments)
  default:
    return SocketIOFrame(namespace: namespace, packet: .other)
  }
}

/// An event frame: `42["name",data]`, `42<ack>["name",data]` when it asks for an answer, `42/rooms,…` on another namespace. With
/// `attachments`, a binary event (`45<attachments>-…`), its `data` holding their placeholders (`socketIOPlaceholder`): the attachments
/// follow it, each in its own binary frame.
public func encodeSocketIOEvent(
  _ name: String, _ data: JSONValue, ack: Int? = nil, namespace: String = "/", attachments: Int = 0
) -> String {
  let args = JSON.stringify(.array([.string(name), data == .absent ? .null : data]))
  let space = socketIONamespacePrefix(namespace)
  let head = attachments > 0 ? "45\(attachments)-" : "42"
  if let id = ack { return "\(head)\(space)\(id)\(args)" }
  return "\(head)\(space)\(args)"
}

/// The frame that connects a namespace, with the handshake's `auth` when there is one: `40{"token":"…"}`, `40/rooms,{…}`.
public func encodeSocketIOConnect(namespace: String = "/", auth: JSONValue? = nil) -> String {
  let space = socketIONamespacePrefix(namespace)
  if let payload = auth { return "40\(space)\(JSON.stringify(payload))" }
  return "40\(space)"
}

/// The frame that leaves a namespace: `41`, `41/rooms,`.
public func encodeSocketIODisconnect(namespace: String = "/") -> String { "41\(socketIONamespacePrefix(namespace))" }

private func socketIONamespacePrefix(_ namespace: String) -> String {
  namespace.isEmpty || namespace == "/" ? "" : "\(namespace),"
}

/// One open connection as a transport hands it over: what sends a text frame (`false` when it is not open) and what closes it.
public struct SocketIOLink {
  public let send: (String) -> Bool
  public let close: () -> Void

  public init(send: @escaping (String) -> Bool, close: @escaping () -> Void) {
    self.send = send
    self.close = close
  }
}

/// How a client opens its connection: `open(url, onMessage, onClose)` hands over the link, calls `onMessage` with each text frame
/// and `onClose` once, when the connection ends (also after the link's own `close`). A test hands its own and plays the server.
public struct SocketIOTransport: Sendable {
  public let open: @MainActor @Sendable (String, @escaping (String) -> Void, @escaping () -> Void) -> SocketIOLink

  public init(open: @escaping @MainActor @Sendable (String, @escaping (String) -> Void, @escaping () -> Void) -> SocketIOLink) {
    self.open = open
  }

  /// The platform's WebSocket (`WebSocket.connect`): a binary message is a binary frame in its text form (`engineIOBinaryFrame`), and
  /// such a frame is sent as a binary message.
  public static var webSocket: SocketIOTransport {
    SocketIOTransport(open: { url, onMessage, onClose in
      let socket = WebSocket.connect(
        url, onOpen: {}, onMessage: { text in onMessage(text) }, onBinary: { bytes in onMessage(engineIOBinaryFrame(bytes)) },
        onClose: { _, _ in onClose() }, onError: { _ in })
      return SocketIOLink(send: { text in engineIOSend(socket, text) }, close: { socket.close() })
    })
  }

  /// Engine.IO's transports as the standard client uses them: a WebSocket first, HTTP long-polling when it cannot open, upgraded
  /// to a WebSocket on the same session when the server offers one.
  public static func engine(socket: EngineIOSocket = .webSocket, polling: EngineIOPolling = .http) -> SocketIOTransport {
    let memory = EngineIOMemory()
    return SocketIOTransport(open: { url, onMessage, onClose in
      let session = EngineIOSession(url: url, socket: socket, polling: polling, memory: memory, deliver: onMessage, ended: onClose)
      session.begin()
      return SocketIOLink(send: { text in session.send(text) }, close: { session.shut() })
    })
  }
}

/// The HTTP side of Engine.IO's polling transport: `get(url, signal)` is a long-poll (its body, the frames the server held, joined
/// by a record separator) and `post(url, frames)` sends frames, joined the same way.
public struct EngineIOPolling: Sendable {
  public let get: @Sendable (String, TaskSignal?) async throws -> String
  public let post: @Sendable (String, String) async throws -> Void

  public init(
    get: @escaping @Sendable (String, TaskSignal?) async throws -> String, post: @escaping @Sendable (String, String) async throws -> Void
  ) {
    self.get = get
    self.post = post
  }

  /// Over `HTTPClient`: a long-poll waits up to a minute, a frame is posted as text.
  public static var http: EngineIOPolling {
    EngineIOPolling(
      get: { url, signal in
        guard let target = BloomURL.parse(url) else { throw RuntimeError(message: "not a URL: \(url)") }
        return try await HTTPClient(baseURL: target, timeoutSeconds: 60.0).send(.get, "", cancellation: signal).text
      },
      post: { url, frames in
        guard let target = BloomURL.parse(url) else { throw RuntimeError(message: "not a URL: \(url)") }
        try await HTTPClient(baseURL: target).send(.post, "", text: frames)
      })
  }
}

/// A WebSocket as Engine.IO's transports open it: `open(url, onOpen, onMessage, onClose)` hands over the link and calls `onClose`
/// once, last (also when it never opened).
public struct EngineIOSocket: Sendable {
  public let open: @MainActor @Sendable (String, @escaping () -> Void, @escaping (String) -> Void, @escaping () -> Void) -> SocketIOLink

  public init(
    open: @escaping @MainActor @Sendable (String, @escaping () -> Void, @escaping (String) -> Void, @escaping () -> Void) -> SocketIOLink
  ) {
    self.open = open
  }

  /// The platform's WebSocket (`WebSocket.connect`), its binary messages read and sent as `SocketIOTransport.webSocket`'s are.
  public static var webSocket: EngineIOSocket {
    EngineIOSocket(open: { url, onOpen, onMessage, onClose in
      let socket = WebSocket.connect(
        url, onOpen: { onOpen() }, onMessage: { text in onMessage(text) }, onBinary: { bytes in onMessage(engineIOBinaryFrame(bytes)) },
        onClose: { _, _ in onClose() }, onError: { _ in })
      return SocketIOLink(send: { text in engineIOSend(socket, text) }, close: { socket.close() })
    })
  }
}

/// Sends one Engine.IO frame on a WebSocket: a binary one (`b…`) as a binary message of its bytes, any other as text.
@MainActor
private func engineIOSend(_ socket: WebSocket, _ frame: String) -> Bool {
  if let bytes = engineIOFrameBytes(frame) { return socket.sendBytes(bytes) }
  return socket.send(frame)
}

/// Engine.IO's separator between the frames of one polling body.
let ENGINE_IO_SEPARATOR = "\u{1E}"

/// The polling URL of a connection's WebSocket URL: `wss://host/socket.io/?EIO=4&transport=websocket` is
/// `https://host/socket.io/?EIO=4&transport=polling`, with the session's `sid` and `t`, a stamp that keeps a cache from answering.
public func engineIOPollingURL(_ url: String, sid: String? = nil, stamp: String = "") -> String {
  var out = url
  if out.hasPrefix("wss://") {
    out = "https://" + String(out.dropFirst(6))
  } else if out.hasPrefix("ws://") {
    out = "http://" + String(out.dropFirst(5))
  }
  out = out.replacingOccurrences(of: "transport=websocket", with: "transport=polling")
  if let id = sid { out += "&sid=" + id }
  if !stamp.isEmpty { out += "&t=" + stamp }
  return out
}

/// The frames of one polling body, in order (`2␞42["a",1]` is a ping and an event); an empty body has none.
public func engineIOFrames(_ body: String) -> [String] {
  if body.isEmpty { return [] }
  return body.components(separatedBy: ENGINE_IO_SEPARATOR).filter { !$0.isEmpty }
}

/// What a transport remembers between its connections: a WebSocket that could not open goes straight to polling next time.
@MainActor
final class EngineIOMemory {
  var webSocketFailed = false
  var stamps = 0
  nonisolated init() {}
}

/// One Engine.IO connection over the standard client's transports: a WebSocket first; when it closes before the server said
/// anything, HTTP long-polling, which then probes a WebSocket on the same session and moves to it once the poll in flight is back.
@MainActor
final class EngineIOSession {
  let url: String
  let socket: EngineIOSocket
  let polling: EngineIOPolling
  let memory: EngineIOMemory
  let deliver: (String) -> Void
  let ended: () -> Void
  var finished = false
  var carrier: SocketIOLink?
  var onSocket = false
  var probe: SocketIOLink?
  var probing = false
  var sid: String?
  var outbox: [String] = []
  var posting = false
  var pollActive = false
  var pollLoop = false
  var poller: Task<Void, Never>?
  var pollSignal: TaskSignal?

  init(
    url: String, socket: EngineIOSocket, polling: EngineIOPolling, memory: EngineIOMemory, deliver: @escaping (String) -> Void,
    ended: @escaping () -> Void
  ) {
    self.url = url
    self.socket = socket
    self.polling = polling
    self.memory = memory
    self.deliver = deliver
    self.ended = ended
  }

  func begin() {
    if memory.webSocketFailed {
      startPolling()
      return
    }
    var heard = false
    carrier = socket.open(
      url, {},
      { text in
        heard = true
        if !self.finished { self.deliver(text) }
      },
      {
        if self.finished || self.sid != nil { return }
        if heard {
          self.finish()
          return
        }
        // It never carried a frame: this server or network has no WebSocket for us. Polling, from now on first.
        self.memory.webSocketFailed = true
        self.carrier = nil
        self.startPolling()
      })
    onSocket = true
  }

  func send(_ text: String) -> Bool {
    if finished { return false }
    if onSocket { return carrier?.send(text) ?? false }
    outbox.append(text)
    flush()
    return true
  }

  func shut() {
    if finished { return }
    if !onSocket, let id = sid {
      let target = engineIOPollingURL(url, sid: id, stamp: stamp())
      let post = polling.post
      Task { try? await post(target, "1") }
    }
    finish()
  }

  private func stamp() -> String {
    memory.stamps += 1
    return "\(Int(Date().timeIntervalSince1970 * 1000))-\(memory.stamps)"
  }

  private func finish() {
    if finished { return }
    finished = true
    pollSignal?.cancel()
    poller?.cancel()
    poller = nil
    let held = carrier
    let probed = probe
    carrier = nil
    probe = nil
    held?.close()
    probed?.close()
    ended()
  }

  private func startPolling() {
    onSocket = false
    pollLoop = true
    let signal = TaskSignal()
    pollSignal = signal
    let get = polling.get
    poller = Task { @MainActor in
      do {
        if self.sid == nil {
          let body = try await get(engineIOPollingURL(self.url, stamp: self.stamp()), signal)
          let frames = engineIOFrames(body)
          guard let open = frames.first, open.hasPrefix("0") else { return self.finish() }
          let handshake = JSON.parse(String(open.dropFirst()))
          guard let id = handshake["sid"].string else { return self.finish() }
          self.sid = id
          for frame in frames { self.received(frame) }
          self.flush()
          if let upgrades = handshake["upgrades"].array, upgrades.contains(where: { $0.string == "websocket" }) {
            self.startProbe(id)
          }
        }
        while !self.finished && !self.onSocket && !self.probing {
          guard let id = self.sid else { return }
          self.pollActive = true
          let body = try await get(engineIOPollingURL(self.url, sid: id, stamp: self.stamp()), signal)
          self.pollActive = false
          for frame in engineIOFrames(body) { self.received(frame) }
        }
        self.pollLoop = false
        self.upgradeWhenIdle()
      } catch {
        self.pollActive = false
        self.pollLoop = false
        if !self.onSocket { self.finish() }
      }
    }
  }

  /// A frame that polling carried: a noop (`6`) is nothing, a close ends the session.
  private func received(_ frame: String) {
    if finished || frame == "6" { return }
    if frame == "1" { return finish() }
    deliver(frame)
  }

  private func flush() {
    if finished || onSocket || posting || probing || outbox.isEmpty { return }
    guard let id = sid else { return }
    posting = true
    let body = outbox.joined(separator: ENGINE_IO_SEPARATOR)
    outbox = []
    let target = engineIOPollingURL(url, sid: id, stamp: stamp())
    let post = polling.post
    _ = Task { @MainActor in
      do {
        try await post(target, body)
        self.posting = false
        if self.probing { self.upgradeWhenIdle() } else { self.flush() }
      } catch {
        self.posting = false
        if !self.onSocket { self.finish() }
      }
    }
  }

  /// Probes a WebSocket on the session: its `3probe` pauses polling, and the move happens once nothing is in flight on it.
  private func startProbe(_ id: String) {
    probe = socket.open(
      url + "&sid=" + id,
      { _ = self.probe?.send("2probe") },
      { text in
        if self.finished { return }
        if self.onSocket { return self.deliver(text) }
        if text == "3probe" {
          self.probing = true
          self.upgradeWhenIdle()
        }
      },
      {
        if self.finished { return }
        if self.onSocket { return self.finish() }
        // The probe failed: polling goes on (again, if it had paused for it).
        self.probe = nil
        let paused = self.probing
        self.probing = false
        if paused {
          self.flush()
          if !self.pollLoop { self.startPolling() }
        }
      })
  }

  private func upgradeWhenIdle() {
    if finished || onSocket || !probing || pollActive || posting { return }
    guard let link = probe else { return }
    onSocket = true
    carrier = link
    probe = nil
    probing = false
    _ = link.send("5")
    let waiting = outbox
    outbox = []
    for frame in waiting { _ = link.send(frame) }
  }
}

/// Where a client's connection is.
public enum SocketIOState: String, Sendable, Hashable {
  case idle
  case connecting
  case connected
  case waiting
  case paused
  case offline
  case closed
}

/// A room on the server that this app wants while a view shows what it carries: the key that names it here (`post:123`), its
/// namespace, the event that joins it and the one that leaves it, with their payload. Two views that want the same key share one
/// join; it is left when the last of them goes, and joined again after every reconnection.
public struct SocketIORoom: Equatable, Hashable, Sendable {
  public let key: String
  public var namespace: String = "/"
  public let join: String
  public var leave: String? = nil
  public var payload: JSONValue = .null

  public init(key: String, namespace: String = "/", join: String, leave: String? = nil, payload: JSONValue = .null) {
    self.key = key
    self.namespace = namespace
    self.join = join
    self.leave = leave
    self.payload = payload
  }
}

@MainActor
private final class SocketIOListener {
  let id: Int
  let namespace: String
  let event: String
  /// It hears events that carried attachments (`onBinary`); an `on` listener hears only those that carried none.
  let binary: Bool
  let call: (JSONValue, [[Int]]) -> Void

  init(id: Int, namespace: String, event: String, binary: Bool, call: @escaping (JSONValue, [[Int]]) -> Void) {
    self.id = id
    self.namespace = namespace
    self.event = event
    self.binary = binary
    self.call = call
  }
}

/// A binary event or ack being read: its frame, and the attachments that have arrived of those it said follow it.
@MainActor
private final class SocketIOAssembly {
  let frame: SocketIOFrame
  var attachments: [[Int]] = []

  init(frame: SocketIOFrame) {
    self.frame = frame
  }
}

@MainActor
private final class SocketIOHook {
  let id: Int
  let namespace: String
  let connected: (Bool) -> Void
  let disconnected: () -> Void

  init(id: Int, namespace: String, connected: @escaping (Bool) -> Void, disconnected: @escaping () -> Void) {
    self.id = id
    self.namespace = namespace
    self.connected = connected
    self.disconnected = disconnected
  }
}

@MainActor
private final class SocketIOWanted {
  let id: Int
  let room: SocketIORoom
  var holders = 1
  var active = false
  var since = 0.0

  init(id: Int, room: SocketIORoom) {
    self.id = id
    self.room = room
  }
}

/// The milliseconds of `seconds`, for a sleep.
private func socketIOSleep(_ seconds: Double) async throws {
  try await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000))
}

/// One connection to a Socket.IO server, its namespaces multiplexed over it, reconnecting by itself until `close()`.
@MainActor
@Observable
public final class SocketIOClient {
  /// The server's base URL (`https://api.example.com`).
  public let base: String
  /// The server's path (`/socket.io/` by default).
  public let path: String
  /// The waits between reconnections.
  public let backoff: WebSocketBackoff
  /// Where the connection is.
  public private(set) var state: SocketIOState = .idle

  /// Runs on every connection the default namespace accepts.
  @ObservationIgnored public var onConnect: () -> Void = {}
  /// Runs when an accepted connection of the default namespace is lost.
  @ObservationIgnored public var onDisconnect: () -> Void = {}
  /// The handshake's `auth`, asked anew for each namespace's connection; none sends none.
  @ObservationIgnored public var auth: (() async -> JSONValue?)? = nil
  /// How the connection is made: Engine.IO's WebSocket with its polling fallback, the WebSocket alone, or a test's own.
  @ObservationIgnored public var transport: SocketIOTransport = .engine()
  /// Seconds in the background before the connection pauses (none: it never does). Coming back connects again at once.
  @ObservationIgnored public var backgroundPause: Double? = 10.0
  /// Seconds the connection stays once nothing uses it.
  @ObservationIgnored public var idleGrace: Double = 10.0
  /// The rooms joined at most per namespace: past it the oldest is left.
  @ObservationIgnored public var roomLimit: Int = 18

  @ObservationIgnored private var link: SocketIOLink?
  @ObservationIgnored private var generation = 0
  @ObservationIgnored private var listeners: [SocketIOListener] = []
  @ObservationIgnored private var hooks: [SocketIOHook] = []
  @ObservationIgnored private var wanted: [SocketIOWanted] = []
  @ObservationIgnored private var asked: [String] = []
  @ObservationIgnored private var accepted: [String] = []
  @ObservationIgnored private var everAccepted: [String] = []
  /// What waits for each namespace's connection: each emit's frames together (a binary event's attachments follow its own frame).
  @ObservationIgnored private var waiting: [String: [[String]]] = [:]
  @ObservationIgnored private var acks: [Int: (JSONValue, [[Int]]) -> Void] = [:]
  /// The binary event or ack whose attachments are arriving, on the current link.
  @ObservationIgnored private var assembling: SocketIOAssembly?
  @ObservationIgnored private var nextId = 0
  @ObservationIgnored private var attempt = 0
  @ObservationIgnored private var refusals: [String: Int] = [:]
  @ObservationIgnored private var heartbeat = 45000.0
  @ObservationIgnored private var lastHeard = 0.0
  @ObservationIgnored private var legacy = false
  @ObservationIgnored private var closed = false
  @ObservationIgnored private var away = 0
  @ObservationIgnored private var idleCheck = 0
  @ObservationIgnored private var opened = false
  @ObservationIgnored private var stopLifecycle: (() -> Void)?
  @ObservationIgnored private var stopNetwork: (() -> Void)?

  private static var connections: [String: SocketIOClient] = [:]

  public init(_ base: String, path: String = "/socket.io/", backoff: WebSocketBackoff = .realtime) {
    self.base = base
    self.path = path
    self.backoff = backoff
  }

  /// The app's one connection to `base` at `path`: every screen that listens to that server shares it.
  public static func shared(_ base: String, path: String = "/socket.io/") -> SocketIOClient {
    let key = "\(base)|\(path)"
    if let held = connections[key] { return held }
    let made = SocketIOClient(base, path: path)
    connections[key] = made
    return made
  }

  /// Whether the default namespace has accepted the current connection.
  public var isConnected: Bool { accepted.contains("/") }

  /// Whether `namespace` has accepted the current connection.
  public func connected(_ namespace: String) -> Bool { accepted.contains(namespace) }

  /// Calls `listener` with the first argument of every `event` the server sends on `namespace`; returns the call that stops it. An
  /// event that carried binary attachments reaches `onBinary`'s listeners, not this one.
  public func on(_ event: String, namespace: String = "/", _ listener: @escaping (JSONValue) -> Void) -> () -> Void {
    listen(event, namespace, false, { data, _ in listener(data) })
  }

  /// Calls `listener` with the first argument of every `event` the server sends on `namespace` and the binary attachments it carried,
  /// in order (none for an event without): the bytes a server's socket.io sent as a `Buffer`, each placeholder's `num` an index into
  /// them. Returns the call that stops it.
  public func onBinary(
    _ event: String, namespace: String = "/", _ listener: @escaping (JSONValue, [[Int]]) -> Void
  ) -> () -> Void {
    listen(event, namespace, true, listener)
  }

  private func listen(
    _ event: String, _ namespace: String, _ binary: Bool, _ listener: @escaping (JSONValue, [[Int]]) -> Void
  ) -> () -> Void {
    nextId += 1
    let id = nextId
    listeners.append(SocketIOListener(id: id, namespace: namespace, event: event, binary: binary, call: listener))
    use(namespace)
    return {
      MainActor.assumeIsolated {
        self.listeners = self.listeners.filter { $0.id != id }
        self.released()
      }
    }
  }

  /// Calls `connected` on every connection `namespace` accepts, with whether it follows a drop or a pause, and `disconnected`
  /// when one is lost; returns the call that stops it.
  public func onConnection(
    namespace: String = "/", connected: @escaping (Bool) -> Void, disconnected: @escaping () -> Void = {}
  ) -> () -> Void {
    nextId += 1
    let id = nextId
    hooks.append(SocketIOHook(id: id, namespace: namespace, connected: connected, disconnected: disconnected))
    use(namespace)
    return {
      MainActor.assumeIsolated {
        self.hooks = self.hooks.filter { $0.id != id }
        self.released()
      }
    }
  }

  /// Wants `room` until the call it returns: joined once it has been wanted `settle` seconds, shared with every other view that
  /// wants the same key, left when the last of them goes.
  public func subscribe(_ room: SocketIORoom, settle: Double = 0.0) -> () -> Void {
    let entry: SocketIOWanted
    if let held = wanted.first(where: { $0.room.key == room.key && $0.room.namespace == room.namespace }) {
      held.holders += 1
      entry = held
    } else {
      nextId += 1
      entry = SocketIOWanted(id: nextId, room: room)
      wanted.append(entry)
      use(room.namespace)
      if settle <= 0.0 {
        activate(entry)
      } else {
        _ = Task { @MainActor in
          try await socketIOSleep(settle)
          if entry.holders > 0 && !entry.active { self.activate(entry) }
        }
      }
    }
    var done = false
    return {
      MainActor.assumeIsolated {
        if done { return }
        done = true
        self.unwant(entry)
      }
    }
  }

  /// The room keys joined now (wanted and settled), oldest first.
  public func joinedRooms(namespace: String = "/") -> [String] {
    wanted.filter { $0.active && $0.room.namespace == namespace }.map(\.room.key)
  }

  /// Sends an event on `namespace`, now when it is connected, else on its next connection. With `ack`, the server's answer reaches it
  /// (one that carried binary attachments reaches `binaryAck`, with them, and not `ack`). With `attachments`, a binary event: `data`
  /// holds their placeholders (`socketIOPlaceholder(0)`…) and each attachment's bytes follow in a binary frame, all of it sent together.
  public func emit(
    _ event: String,
    _ data: JSONValue,
    attachments: [[Int]] = [],
    namespace: String = "/",
    ack: ((JSONValue) -> Void)? = nil,
    binaryAck: ((JSONValue, [[Int]]) -> Void)? = nil
  ) {
    var id: Int?
    if let answer = binaryAck {
      nextId += 1
      acks[nextId] = answer
      id = nextId
    } else if let answer = ack {
      nextId += 1
      // An answer that carried attachments is `binaryAck`'s, as a binary event is `onBinary`'s.
      acks[nextId] = { reply, attachments in if attachments.isEmpty { answer(reply) } }
      id = nextId
    }
    var frames = [encodeSocketIOEvent(event, data, ack: id, namespace: namespace, attachments: attachments.count)]
    for bytes in attachments { frames.append(engineIOBinaryFrame(bytes)) }
    if accepted.contains(namespace), let open = link, sendAll(open, frames) { return }
    waiting[namespace, default: []].append(frames)
    use(namespace)
  }

  /// Sends one emit's frames in order; `false` when the link took none of them, the emit then waits whole for the next connection. A
  /// link that fails partway is dropping, and a server reads nothing of a binary event whose attachments did not all arrive.
  private func sendAll(_ open: SocketIOLink, _ frames: [String]) -> Bool {
    for frame in frames where !open.send(frame) { return false }
    return true
  }

  /// Opens the connection with the default namespace. Calling it again does nothing.
  public func connect() {
    legacy = true
    use("/")
  }

  /// Connects again now, with a fresh `auth`: the signed-in account changed.
  public func reconnect() {
    if closed { return }
    drop(reconnecting: false)
    attempt = 0
    start()
  }

  /// Leaves the connection until `resume()`.
  public func pause() {
    if closed || state == .idle { return }
    drop(reconnecting: false)
    state = .paused
  }

  /// Connects again at once after a pause, a drop or a network that came back.
  public func resume() {
    if closed { return }
    if link != nil && (state == .connecting || state == .connected) { return }
    attempt = 0
    start()
  }

  /// Closes the connection for good: no reconnection, no `onDisconnect`.
  public func close() {
    closed = true
    drop(reconnecting: false)
    waiting = [:]
    state = .closed
    stopLifecycle?()
    stopNetwork?()
    stopLifecycle = nil
    stopNetwork = nil
  }

  private func used() -> [String] {
    var names: [String] = legacy ? ["/"] : []
    for item in listeners where !names.contains(item.namespace) { names.append(item.namespace) }
    for item in hooks where !names.contains(item.namespace) { names.append(item.namespace) }
    for item in wanted where !names.contains(item.room.namespace) { names.append(item.room.namespace) }
    for (name, emits) in waiting where !emits.isEmpty && !names.contains(name) { names.append(name) }
    return names
  }

  private func use(_ namespace: String) {
    if closed { return }
    idleCheck += 1
    if link == nil {
      if state == .idle || (state == .waiting && attempt == 0) { start() }
      return
    }
    if opened && !asked.contains(namespace) { ask(namespace) }
  }

  private func start() {
    if closed { return }
    observe()
    if used().isEmpty {
      state = .idle
      return
    }
    if !AppLifecycle.isForeground && backgroundPause != nil {
      state = .paused
      return
    }
    if !NetworkStatus.isOnline {
      state = .offline
      return
    }
    if link != nil { return }
    guard let url = socketIOURL(base, path: path) else { return }
    generation += 1
    let mine = generation
    state = .connecting
    opened = false
    asked = []
    accepted = []
    link = transport.open(
      url,
      { text in if mine == self.generation { self.receive(text) } },
      { if mine == self.generation { self.dropped() } })
  }

  private func ask(_ namespace: String) {
    asked.append(namespace)
    let mine = generation
    guard let provider = auth else {
      _ = link?.send(encodeSocketIOConnect(namespace: namespace))
      return
    }
    _ = Task { @MainActor in
      let payload = await provider()
      if mine == self.generation { _ = self.link?.send(encodeSocketIOConnect(namespace: namespace, auth: payload)) }
    }
  }

  private func receive(_ text: String) {
    lastHeard = Date().timeIntervalSince1970 * 1000
    // A binary frame is the next attachment of the event or ack being read; one nothing waits for is dropped.
    if let bytes = engineIOFrameBytes(text) {
      guard let assembly = assembling else { return }
      assembly.attachments.append(bytes)
      if assembly.attachments.count >= assembly.frame.attachments {
        assembling = nil
        deliver(assembly.frame, assembly.attachments)
      }
      return
    }
    let frame = decodeSocketIOFrame(text)
    if frame.attachments > 0 {
      assembling = SocketIOAssembly(frame: frame)
      return
    }
    deliver(frame, [])
  }

  /// A frame read whole, with its attachments (none for a frame that carried none).
  private func deliver(_ frame: SocketIOFrame, _ attachments: [[Int]]) {
    let namespace = frame.namespace
    switch frame.packet {
    case .open(let interval, let timeout):
      heartbeat = Double(interval + timeout)
      opened = true
      for name in used() where !asked.contains(name) { ask(name) }
      watch(generation)
    case .ping:
      _ = link?.send("3")
    case .connect:
      admitted(namespace)
    case .event(let name, let data, _):
      for item in listeners where item.namespace == namespace && item.event == name && (item.binary || frame.attachments == 0) {
        item.call(data, attachments)
      }
    case .ack(let id, let data):
      if let answer = acks.removeValue(forKey: id) { answer(data, attachments) }
    case .connectError:
      refused(namespace)
    case .disconnect:
      let was = accepted.contains(namespace)
      accepted = accepted.filter { $0 != namespace }
      if was { lost(namespace) }
      refused(namespace)
    case .close:
      drop(reconnecting: true)
    case .other:
      return
    }
  }

  private func admitted(_ namespace: String) {
    if !accepted.contains(namespace) { accepted.append(namespace) }
    attempt = 0
    refusals[namespace] = 0
    state = .connected
    let resumed = everAccepted.contains(namespace)
    if !resumed { everAccepted.append(namespace) }
    let emits = waiting[namespace] ?? []
    waiting[namespace] = []
    for frames in emits {
      if let open = link, !sendAll(open, frames) { waiting[namespace, default: []].append(frames) }
    }
    for entry in wanted where entry.active && entry.room.namespace == namespace {
      emit(entry.room.join, entry.room.payload, namespace: namespace)
    }
    for hook in hooks where hook.namespace == namespace { hook.connected(resumed) }
    if namespace == "/" { onConnect() }
  }

  private func refused(_ namespace: String) {
    asked = asked.filter { $0 != namespace }
    let count = refusals[namespace] ?? 0
    refusals[namespace] = count + 1
    let mine = generation
    let wait = backoff.delay(afterAttempt: count + 2, unit: Double.random(in: 0.0...1.0))
    _ = Task { @MainActor in
      try await socketIOSleep(wait)
      if mine == self.generation && self.opened && !self.asked.contains(namespace) && self.used().contains(namespace) {
        self.ask(namespace)
      }
    }
  }

  private func lost(_ namespace: String) {
    for hook in hooks where hook.namespace == namespace { hook.disconnected() }
    if namespace == "/" { onDisconnect() }
  }

  private func dropped() { drop(reconnecting: true) }

  private func drop(reconnecting: Bool) {
    generation += 1
    let had = accepted
    let open = link
    link = nil
    opened = false
    asked = []
    accepted = []
    acks = [:]
    assembling = nil
    open?.close()
    for name in had { lost(name) }
    if !reconnecting || closed { return }
    if used().isEmpty {
      state = .idle
      return
    }
    if !NetworkStatus.isOnline {
      state = .offline
      return
    }
    state = .waiting
    let wait = backoff.delay(afterAttempt: attempt, unit: Double.random(in: 0.0...1.0))
    attempt += 1
    let mine = generation
    _ = Task { @MainActor in
      try await socketIOSleep(wait)
      if mine == self.generation && self.state == .waiting { self.start() }
    }
  }

  private func watch(_ mine: Int) {
    _ = Task { @MainActor in
      while mine == self.generation {
        try await socketIOSleep(self.heartbeat / 1000)
        if mine != self.generation { return }
        if Date().timeIntervalSince1970 * 1000 - self.lastHeard > self.heartbeat {
          self.drop(reconnecting: true)
          return
        }
      }
    }
  }

  private func activate(_ entry: SocketIOWanted) {
    entry.active = true
    entry.since = Date().timeIntervalSince1970 * 1000
    let namespace = entry.room.namespace
    if accepted.contains(namespace) { emit(entry.room.join, entry.room.payload, namespace: namespace) }
    let active = wanted.filter { $0.active && $0.room.namespace == namespace }
    if active.count <= roomLimit { return }
    // Past the limit, the room joined longest ago is left (its views keep it wanted).
    guard let oldest = active.min(by: { $0.since < $1.since }) else { return }
    leave(oldest)
  }

  private func leave(_ entry: SocketIOWanted) {
    if !entry.active { return }
    entry.active = false
    if let event = entry.room.leave, accepted.contains(entry.room.namespace) {
      emit(event, entry.room.payload, namespace: entry.room.namespace)
    }
  }

  private func unwant(_ entry: SocketIOWanted) {
    entry.holders -= 1
    if entry.holders > 0 { return }
    leave(entry)
    let gone = entry.id
    wanted = wanted.filter { $0.id != gone }
    let namespace = entry.room.namespace
    if wanted.filter({ $0.active && $0.room.namespace == namespace }).count < roomLimit {
      if let next = wanted.last(where: { !$0.active && $0.room.namespace == namespace && $0.since > 0.0 }) { activate(next) }
    }
    released()
  }

  private func released() {
    idleCheck += 1
    let mine = idleCheck
    _ = Task { @MainActor in
      try await socketIOSleep(self.idleGrace)
      if mine == self.idleCheck { self.trim() }
    }
  }

  private func trim() {
    let names = used()
    if names.isEmpty {
      drop(reconnecting: false)
      state = closed ? .closed : .idle
      return
    }
    for name in asked where !names.contains(name) {
      _ = link?.send(encodeSocketIODisconnect(namespace: name))
      asked = asked.filter { $0 != name }
      accepted = accepted.filter { $0 != name }
    }
  }

  private func observe() {
    if stopLifecycle != nil { return }
    stopLifecycle = AppLifecycle.onChange { [weak self] front in self?.moved(front) }
    stopNetwork = NetworkStatus.onChange { [weak self] in self?.networkChanged() }
  }

  private func moved(_ front: Bool) {
    away += 1
    if front {
      if state == .paused { resume() }
      return
    }
    guard let wait = backgroundPause else { return }
    let mine = away
    _ = Task { @MainActor in
      try await socketIOSleep(wait)
      if mine == self.away && !AppLifecycle.isForeground { self.pause() }
    }
  }

  private func networkChanged() {
    if closed { return }
    if NetworkStatus.isOnline {
      if state == .offline || state == .waiting { resume() }
      return
    }
    if state == .idle || state == .paused { return }
    drop(reconnecting: false)
    state = .offline
  }
}
