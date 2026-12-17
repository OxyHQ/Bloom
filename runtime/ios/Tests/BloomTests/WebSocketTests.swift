import Foundation
import Testing
@testable import Bloom

/// What a `nonisolated` value of a program (Gemies' `VoiceTransport`, as the Swift backend writes a struct) does with a socket: open it,
/// send on it, ask whether it is open and close it, with no actor of its own (the iOS apps job, 2026-12-17).
private struct Link {
  let open: (String) -> WebSocket

  nonisolated static var plain: Link {
    Link(open: { url in
      WebSocket.connect(url, onOpen: {}, onMessage: { _ in }, onBinary: { _ in }, onClose: { _, _ in }, onError: { _ in })
    })
  }
}

@Suite struct WebSocketTests {
  @MainActor @Test func aSocketIsUsedFromAnyCode() async {
    var closed: [Int] = []
    var errors = 0
    // Not a WebSocket address: it ends at once, 1006, with an error.
    let socket = WebSocket.connect(
      "http://example.invalid", onOpen: {}, onMessage: { _ in }, onBinary: { _ in }, onClose: { code, _ in closed.append(code) },
      onError: { _ in errors += 1 })
    #expect(closed == [1006] && errors == 1)
    #expect(!socket.isOpen && !socket.send("x"))
    // Off the main thread (a capture's `onFrame`): a send on a socket that is not open says so, and nothing traps.
    let (open, sent) = await Task.detached { (socket.isOpen, socket.sendBytes([1, 2, 3])) }.value
    #expect(!open && !sent)
    socket.close()
    let other = Link.plain.open("ws://127.0.0.1:9/")
    #expect(!other.isOpen)
    other.close()
  }
}
