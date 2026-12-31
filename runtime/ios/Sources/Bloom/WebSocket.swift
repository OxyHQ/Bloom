// Bloom (I/O): WebSocket.bloom on iOS: a connection to a server that talks both ways, over `URLSessionWebSocketTask`. Text and
// binary messages reach closures as they arrive, on the main actor (where the program's code runs), and `send` writes while the
// connection is open. A connection that ends is over: reconnecting is the program's decision, with the wait it chooses
// (`WebSocketBackoff`). `cancellation:` closes it when its signal fires.
import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The runtime's handle of a connection.
public typealias SocketHandle = BloomSocketConnection

/// A connection to a WebSocket server: a value any code may hold and send on.
public struct WebSocket: Sendable {
  public let handle: SocketHandle

  /// Opens `url` (`ws://` or `wss://`). `onOpen` runs when the handshake completes, `onMessage` for each text message and
  /// `onBinary` for each binary one (its bytes as numbers 0 to 255), `onError` with what went wrong, and `onClose` once, last, with
  /// the closing code (1006 when the connection dropped) and reason. Callable from any code, as on Android and the web: the program's
  /// own (the main thread) opens it there at once, and the events always arrive on the main thread.
  public static func connect(
    _ url: String,
    headers: OrderedDictionary<String, String> = [:],
    protocols: [String] = [],
    cancellation: TaskSignal? = nil,
    onOpen: @escaping () -> Void,
    onMessage: @escaping (String) -> Void,
    onBinary: @escaping ([Int]) -> Void,
    onClose: @escaping (Int, String) -> Void,
    onError: @escaping (String) -> Void
  ) -> WebSocket {
    // The program's closures go to the main thread with the connection, which calls them there (as the program's code runs): carried
    // across unchecked, since Swift cannot see that the caller is the main thread too.
    let handlers = BloomUncheckedBox((
      open: onOpen, text: onMessage, binary: onBinary, close: onClose, error: onError, headers: headers
    ))
    let open = { @MainActor () -> WebSocket in
      let callbacks = handlers.value
      let connection = BloomSocketConnection(
        onOpen: callbacks.open, onText: callbacks.text, onBinary: callbacks.binary,
        onClose: callbacks.close, onError: callbacks.error)
      connection.open(url, headers: callbacks.headers, protocols: protocols, cancellation: cancellation)
      return WebSocket(handle: connection)
    }
    if Thread.isMainThread { return MainActor.assumeIsolated(open) }
    return DispatchQueue.main.sync { MainActor.assumeIsolated(open) }
  }

  /// Sends a text message; `false` when the connection is not open. Callable from any thread (a capture's `onFrame`, as Android's).
  @discardableResult
  public func send(_ text: String) -> Bool { handle.sendAnywhere(.string(text)) }

  /// Sends a binary message (each number a byte, 0 to 255); `false` when the connection is not open. Callable from any thread.
  @discardableResult
  public func sendBytes(_ bytes: [Int]) -> Bool { handle.sendAnywhere(.data(Data(bytes.map { UInt8(truncatingIfNeeded: $0) }))) }

  /// Starts closing with `code` (1000, a normal closing, by default) and `reason`; `onClose` runs when it ends (on the main thread).
  public func close(code: Int = 1000, reason: String = "") {
    let handle = self.handle
    if Thread.isMainThread {
      MainActor.assumeIsolated { handle.close(code: code, reason: reason) }
    } else {
      DispatchQueue.main.async { MainActor.assumeIsolated { handle.close(code: code, reason: reason) } }
    }
  }

  /// Whether messages can be sent now. Readable from any thread.
  public var isOpen: Bool { handle.openTask.withLock { $0 != nil } }
}

/// How long to wait before connecting again after the `attempt`th failure in a row (0 for the first): the base doubling to a
/// ceiling, spread by a jitter.
public struct WebSocketBackoff: Equatable, Hashable, Sendable {
  /// The first wait, in seconds.
  public let base: Double
  /// What each wait is multiplied by.
  public let factor: Double
  /// No wait is longer, in seconds.
  public let ceiling: Double
  /// The share of a wait that varies: 0.5 is ±50 %.
  public let jitter: Double

  public init(base: Double, factor: Double, ceiling: Double, jitter: Double) {
    self.base = base
    self.factor = factor
    self.ceiling = ceiling
    self.jitter = jitter
  }

  /// Gemies' realtime: 1 s doubling to 30 s, ±50 %.
  public static let realtime = WebSocketBackoff(base: 1.0, factor: 2.0, ceiling: 30.0, jitter: 0.5)

  /// The wait after the `attempt`th failure in a row (0 is the first), in seconds. `unit` (0 to 1) places the wait within its
  /// jitter (0.5 is the exact wait).
  public func delay(afterAttempt attempt: Int, unit: Double = 0.5) -> Double {
    var wait = base
    var step = 0
    while step < attempt && wait < ceiling {
      wait = wait * factor
      step += 1
    }
    if wait > ceiling { wait = ceiling }
    let spread = wait * jitter
    return wait - spread + 2.0 * spread * unit
  }
}

/// One WebSocket connection over `URLSessionWebSocketTask`, its events delivered on the main actor; `onClose` runs once, last.
@MainActor
public final class BloomSocketConnection: NSObject, URLSessionWebSocketDelegate {
  /// 0 connecting, 1 open, 2 closing, 3 closed (the web's `readyState`).
  public private(set) var state = 0
  private var session: URLSession?
  private var task: URLSessionWebSocketTask?
  private var unsubscribe: (@Sendable () -> Void)?
  /// The task while the connection is open (state 1), for a send from any thread; none before it opens and from its closing on.
  nonisolated let openTask = Locked<URLSessionWebSocketTask?>(nil)
  private let onOpen: () -> Void
  private let onText: (String) -> Void
  private let onBinary: ([Int]) -> Void
  private let onClose: (Int, String) -> Void
  private let onError: (String) -> Void

  init(
    onOpen: @escaping () -> Void, onText: @escaping (String) -> Void, onBinary: @escaping ([Int]) -> Void,
    onClose: @escaping (Int, String) -> Void, onError: @escaping (String) -> Void
  ) {
    self.onOpen = onOpen
    self.onText = onText
    self.onBinary = onBinary
    self.onClose = onClose
    self.onError = onError
  }

  func open(_ address: String, headers: OrderedDictionary<String, String>, protocols: [String], cancellation: TaskSignal?) {
    guard let url = Foundation.URL(string: address), let scheme = url.scheme?.lowercased(), scheme == "ws" || scheme == "wss" else {
      onError("not a WebSocket URL: \(address)")
      ended(1006, "")
      return
    }
    var request = URLRequest(url: url)
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
    if !protocols.isEmpty { request.setValue(protocols.joined(separator: ", "), forHTTPHeaderField: "Sec-WebSocket-Protocol") }
    let session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
    let task = session.webSocketTask(with: request)
    self.session = session
    self.task = task
    if let cancellation {
      unsubscribe = cancellation.onCancel { [weak self] in
        Task { @MainActor in self?.close(code: 1000, reason: "") }
      }
    }
    task.resume()
    receive()
  }

  func send(_ message: URLSessionWebSocketTask.Message) -> Bool { sendAnywhere(message) }

  /// Sends `message` while the connection is open, from any thread (URLSessionWebSocketTask's send is).
  nonisolated func sendAnywhere(_ message: URLSessionWebSocketTask.Message) -> Bool {
    guard let task = openTask.withLock({ $0 }) else { return false }
    task.send(message) { _ in }
    return true
  }

  func close(code: Int, reason: String) {
    guard state < 2, let task else { return }
    state = 2
    openTask.withLock { $0 = nil }
    task.cancel(with: URLSessionWebSocketTask.CloseCode(rawValue: code) ?? .normalClosure, reason: Data(reason.utf8))
  }

  private func receive() {
    task?.receive { [weak self] result in
      let box = BloomUncheckedBox(result)
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.received(box.value) } }
    }
  }

  private func received(_ result: Result<URLSessionWebSocketTask.Message, any Error>) {
    guard state < 3 else { return }
    switch result {
    case .success(.string(let text)):
      onText(text)
      receive()
    case .success(.data(let data)):
      onBinary(data.map { Int($0) })
      receive()
    case .success:
      receive()
    case .failure:
      // The task's end (`didCompleteWithError`) reports the close.
      break
    }
  }

  private func ended(_ code: Int, _ reason: String) {
    guard state != 3 else { return }
    state = 3
    openTask.withLock { $0 = nil }
    unsubscribe?()
    unsubscribe = nil
    session?.invalidateAndCancel()
    session = nil
    task = nil
    onClose(code, reason)
  }

  nonisolated public func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
  ) {
    MainActor.assumeIsolated {
      guard state == 0 else { return }
      state = 1
      openTask.withLock { $0 = task }
      onOpen()
    }
  }

  nonisolated public func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
    reason: Data?
  ) {
    let text = reason.map { String(decoding: $0, as: UTF8.self) } ?? ""
    MainActor.assumeIsolated { ended(closeCode.rawValue, text) }
  }

  nonisolated public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    let message = error.map { String(describing: $0) }
    MainActor.assumeIsolated {
      if let message, state < 2 { onError(message) }
      let code = (task as? URLSessionWebSocketTask)?.closeCode.rawValue ?? 0
      ended(code > 0 ? code : (state == 2 ? 1000 : 1006), "")
    }
  }
}
