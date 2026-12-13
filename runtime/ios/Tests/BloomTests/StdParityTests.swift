// What the Swift `Bloom` module adds to match the standard library's `.bloom` declarations (HTTP.bloom's streams, uploads and
// authorizer; JSON.bloom's reads; Live, Documents, Geolocation, Media, Haptics, Bundle, Browser, SocketIO and WebSocket, Core's
// character kinds, Math's currency). None of these touches `HTTPClient.transport` (HTTPTests owns the global one).
import Foundation
import Testing
@testable import Bloom

/// A transport that answers from a closure (the protocol's default `stream` and `upload` over its `send`).
private final class AnsweringTransport: HTTPTransport, @unchecked Sendable {
  let sent = Locked([HTTPRequest]())
  let answer: @Sendable (HTTPRequest) -> HTTPReply
  init(_ answer: @escaping @Sendable (HTTPRequest) -> HTTPReply) { self.answer = answer }
  func send(_ request: HTTPRequest, cancellation: TaskSignal?) async throws -> HTTPReply {
    sent.withLock { $0.append(request) }
    return answer(request)
  }
}

private func temporaryFile(_ text: String) throws -> Foundation.URL {
  let file = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-std-\(UUID().uuidString.lowercased()).txt")
  try Data(text.utf8).write(to: file)
  return file
}

/// What a fake Socket.IO server heard and how it speaks back.
@MainActor
private final class FakeSocketIOServer {
  var sent: [String] = []
  var deliver: ((String) -> Void)?
}

@Suite struct StdParityTests {
  // MARK: JSON.bloom

  @Test func jsonParseDoesNotThrow() throws {
    #expect(JSON.parse("{\"a\":1}") == ["a": 1])
    #expect(JSON.parse("not json") == .absent)
    #expect(JSON.parse("not json")["a"].string == nil)
    #expect(throws: JSONSyntaxError.self) { try JSON.parseStrict("{") }
    #expect(throws: (any Error).self) { try HTTPResponse(status: 200, headers: [:], text: "{").json() }
  }

  @Test func jsonLenientReads() {
    let value: JSONValue = ["b": 2, "a": nil]
    #expect(jsonIsObject(value) && !jsonIsObject([1]))
    #expect(jsonIsAbsentOrNull(.absent) && jsonIsAbsentOrNull(.null) && !jsonIsAbsentOrNull(0))
    #expect(jsonIsAbsent(value["zzz"]) && !jsonIsAbsent(value["a"]))
    #expect(jsonKeysOf(value) == ["b", "a"])
    #expect(jsonKeysOf("text") == [])
    #expect(jsonMemberOf(value, "b") == 2 && jsonMemberOf(3, "b") == .absent)
  }

  // MARK: HTTP.bloom

  @Test func lineSplitterJoinsChunks() {
    let splitter = HTTPLineSplitter()
    var lines: [String] = []
    splitter.push("data: a\r\ndata: b", { lines.append($0) })
    splitter.push("c\n\ndata: d", { lines.append($0) })
    splitter.finish { lines.append($0) }
    #expect(lines == ["data: a", "data: bc", "", "data: d"])
  }

  @Test func utf8ChunksNeverSplitACharacter() {
    var chunker = HTTPUTF8Chunker()
    let bytes = Array("aé😀z".utf8)
    var text = ""
    for byte in bytes { text += chunker.push(Data([byte])) }
    text += chunker.finish()
    #expect(text == "aé😀z")
    var cut = HTTPUTF8Chunker()
    #expect(cut.push(Data(bytes[0..<4])) == "aé")  // the emoji's first byte waits
    #expect(cut.push(Data(bytes[4...])) == "😀z")
    #expect(HTTPUTF8Chunker.completeLength([]) == 0)
  }

  @Test func defaultStreamHandsTheBodyAsOneChunk() async throws {
    let ok = AnsweringTransport { _ in HTTPReply(status: 200, text: "data: hi\n\n", headers: [:]) }
    let request = HTTPClient(baseURL: BloomURL.parse("https://x.test")!).request(.post, "v1/chat", json: ["a": 1])
    var chunks: [String] = []
    let reply = try await ok.stream(request, cancellation: nil, onChunk: { chunks.append($0) }, isolation: nil)
    #expect(chunks == ["data: hi\n\n"] && reply.text == "" && reply.status == 200)
    let failing = AnsweringTransport { _ in HTTPReply(status: 500, text: "boom", headers: [:]) }
    chunks = []
    let failed = try await failing.stream(request, cancellation: nil, onChunk: { chunks.append($0) }, isolation: nil)
    #expect(chunks.isEmpty && failed.text == "boom" && failed.status == 500)
  }

  @Test func sendCarriesPlainText() {
    let request = HTTPClient(baseURL: BloomURL.parse("https://x.test")!).request(.post, "poll", text: "40")
    #expect(request.body == "40")
    #expect(request.headers["content-type"] == "text/plain;charset=UTF-8")
  }

  @Test func authorizerReplacesTheAuthorizationHeader() async throws {
    let client = HTTPClient(baseURL: BloomURL.parse("https://x.test")!)
      .adding(header: "Authorization", value: "Bearer stale")
      .adding(header: "accept", value: "*/*")
      .authorizing { info in info.method == "GET" ? "Bearer fresh" : nil }
    let get = try await client.authorized(client.request(.get, "me"))
    #expect(get.headers["authorization"] == "Bearer fresh" && get.headers["Authorization"] == nil && get.headers["accept"] == "*/*")
    let post = try await client.authorized(client.request(.post, "me"))
    #expect(post.headers["Authorization"] == "Bearer stale")
    // The authorizer survives the other builders, and two clients sharing it are equal.
    #expect(client.timeout(.seconds(5)).authorization == client.authorization)
    #expect(client.whenUnauthorized { true }.authorization?.authorizer != nil)
  }

  @Test func oneRefreshForEvery401() async {
    let runs = Locked(0)
    let authorization = HTTPAuthorization(onUnauthorized: {
      runs.withLock { $0 += 1 }
      try? await Task.sleep(nanoseconds: 50_000_000)
      return true
    })
    let seen = authorization.generation
    async let a = authorization.singleFlight(seen)
    async let b = authorization.singleFlight(seen)
    async let c = authorization.singleFlight(seen)
    let answers = await [a, b, c]
    #expect(answers == [true, true, true])
    #expect(runs.withLock { $0 } == 1)
    #expect(authorization.generation == seen + 1)
    // A request sent before that refresh succeeded needs none.
    #expect(await authorization.singleFlight(seen) == true)
    #expect(runs.withLock { $0 } == 1)
    #expect(await HTTPAuthorization().singleFlight(0) == false)
  }

  @Test func multipartFormIsWrittenAroundTheFile() throws {
    let source = try temporaryFile("hello")
    let form = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-form-test-\(UUID().uuidString)")
    defer {
      try? FileManager.default.removeItem(at: source)
      try? FileManager.default.removeItem(at: form)
    }
    let (prefix, length) = try HTTPClient.writeMultipart(
      to: form, boundary: "B", fields: ["language": "es", "say": "a\"b\nc"], field: "file", fileName: "voice.m4a",
      mimeType: "audio/mp4", source: source)
    let body = String(decoding: try Data(contentsOf: form), as: UTF8.self)
    let head =
      "--B\r\nContent-Disposition: form-data; name=\"language\"\r\n\r\nes\r\n"
      + "--B\r\nContent-Disposition: form-data; name=\"say\"\r\n\r\na\"b\nc\r\n"
      + "--B\r\nContent-Disposition: form-data; name=\"file\"; filename=\"voice.m4a\"\r\nContent-Type: audio/mp4\r\n\r\n"
    #expect(body == head + "hello\r\n--B--\r\n")
    #expect(prefix == head.utf8.count && length == 5)
    #expect(HTTPClient.multipartQuoted("a\"b\r\nc") == "a%22bc")
  }

  @Test func defaultUploadSendsTheFormFile() async throws {
    let fake = AnsweringTransport { r in HTTPReply(status: 201, text: r.body ?? "", headers: [:]) }
    let form = try temporaryFile("--B--")
    defer { try? FileManager.default.removeItem(at: form) }
    let request = HTTPRequest(method: "POST", url: "https://x.test/up", headers: ["content-type": "multipart/form-data; boundary=B"], body: nil, timeoutSeconds: 5)
    var sent: [Int] = []
    let reply = try await fake.upload(request, fromFile: form, cancellation: nil, onProgress: { sent.append($0) }, isolation: nil)
    #expect(reply.status == 201 && reply.text == "--B--" && sent == [5])
  }

  // MARK: Live.bloom

  @Test func liveCountersTakeTheServersOrder() {
    let counters = LiveCounters()
    #expect(counters.count("p1", "likes", shown: 3) == 3)
    #expect(counters.set("p1", "likes", 5, version: 10))
    #expect(!counters.set("p1", "likes", 4, version: 9))
    #expect(!counters.set("p1", "likes", nil, version: 11))
    #expect(!counters.set("", "likes", 1, version: 12))
    #expect(counters.count("p1", "likes", shown: 3) == 5)
    // A newer read of the row replaces the event's number.
    #expect(counters.count("p1", "likes", shown: 7) == 7)
    #expect(counters.set("p1", "likes", 8, version: 20))
    #expect(counters.count("p1", "likes", shown: 3) == 8)
    counters.forget("p1")
    #expect(counters.values.isEmpty && counters.count("p1", "likes", shown: 2) == 2)
  }

  @Test func liveVersionReadsTheServersStamp() {
    #expect(liveVersion(.number(42)) == 42)
    #expect(liveVersion("2026-12-10T08:00:00.000Z") == (try? Date("2026-12-10T08:00:00.000Z", strategy: .iso8601))?.millisecondsSince1970)
    let now = Date.now.millisecondsSince1970
    #expect(liveVersion(nil) >= now && liveVersion("later") >= now)
  }

  // MARK: Documents.bloom, Media.bloom, Geolocation.bloom

  @Test func documentsTypesAndPickedFiles() async throws {
    #expect(UTType(mimeType: "Application/EPUB+zip")?.preferredMIMEType == "application/epub+zip")
    #expect(UTType(mimeType: "nope") == nil && UTType(mimeType: "a/") == nil)
    #expect(UTType.image.preferredMIMEType == "image/*" && UTType.item == UTType.data)
    let picked = pickedDocuments(["file:///tmp/a.pdf", "a.pdf", "12", "application/pdf", "::", "bad", "", "", "file:///tmp/b", "b", "", ""])
    #expect(picked.count == 2)
    #expect(picked[0] == PickedDocument(url: BloomURL.parse("file:///tmp/a.pdf")!, name: "a.pdf", size: 12, mimeType: "application/pdf"))
    #expect(picked[1].size == nil && picked[1].mimeType == nil)
    let file = try temporaryFile("abc")
    defer { try? FileManager.default.removeItem(at: file) }
    var read: [Int] = []
    let sha = try await FileDigest.sha256(of: BloomURL.parse(file.absoluteString)!, onProgress: { read.append($0) })
    #expect(sha == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    #expect(read == [3])
  }

  @Test func geolocationAnswers() throws {
    #expect(try Geolocation.position(["ok", "40.4", "-3.7", "12"]) == GeoPosition(latitude: 40.4, longitude: -3.7, accuracy: 12))
    #expect(throws: GeolocationError.denied) { try Geolocation.position(["denied"]) }
    #expect(throws: GeolocationError.timeout) { try Geolocation.position(["timeout"]) }
    #expect(throws: GeolocationError.unavailable) { try Geolocation.position([]) }
  }

  @Test func videoMetadataShape() {
    let clip = VideoMetadata(width: 1080, height: 1920, duration: 12)
    #expect(clip.isPortrait && abs(clip.aspectRatio - 0.5625) < 1e-9)
    #expect(VideoMetadata(width: 0, height: 0, duration: 0).aspectRatio == 1)
  }

  // MARK: Haptics, Bundle, Browser

  @Test func smallDeviceFacts() {
    #expect(Haptics.isEnabled)
    Haptics.setEnabled(false)
    #expect(!Haptics.isEnabled)
    Haptics.selection()
    Haptics.setEnabled(true)
    #expect(Haptics.isEnabled)
    #expect(Browser.origin == nil && Browser.fragment == nil)
    #expect(ShareOutcome(rawValue: "copied") == .copied)
    #expect(!Bundle.main.version.isEmpty && Bundle.main.build >= 0)
  }

  // MARK: Core.bloom character kinds, Math.bloom currency

  @Test func characterKindsAsAndroid() {
    #expect("a".isLetter && "é".isLetter && "e\u{301}".isLetter && "語".isLetter && !"1".isLetter && !"ab".isLetter && !"".isLetter)
    #expect("7".isNumber && "٣".isNumber && !"a".isNumber)
    #expect(" ".isWhitespace && "\n".isWhitespace && "\u{3000}".isWhitespace && !"a".isWhitespace && !"  ".isWhitespace)
    #expect("A".isUppercase && !"a".isUppercase && "a".isLowercase && !"A".isLowercase)
    #expect("!".isPunctuation && "¿".isPunctuation && !"$".isPunctuation)
  }

  @Test func numbersInACurrency() {
    #expect(1234.5.formatted(currency: "USD", locale: "en-US") == "$1,234.50")
    #expect(1234.5.formatted(fractionDigits: 0...1, locale: "en-US") == "1,234.5")
    #expect(1234.0.formatted(fractionDigits: 0...1, locale: "en-US") == "1,234")
    #expect(1234.5.formatted(digits: 2, locale: "en-US") == "1,234.50")
    #expect(1234.5.formatted(locale: "en-US") == "1,235")
    #expect(1234.formatted(currency: "EUR", locale: "en-US") == "€1,234.00")
    #expect(1234.formatted(locale: "en-US") == "1,234")
  }

  // MARK: SocketIO.bloom, WebSocket.bloom

  @Test func socketIOFrames() {
    #expect(socketIOURL("https://api.test/") == "wss://api.test/socket.io/?EIO=4&transport=websocket")
    #expect(socketIOURL("http://h:3000", path: "io") == "ws://h:3000/io/?EIO=4&transport=websocket")
    #expect(socketIOURL("ftp://x") == nil)
    #expect(decodeSocketIOFrame("0{\"sid\":\"s\",\"pingInterval\":100,\"pingTimeout\":50}").packet == .open(pingInterval: 100, pingTimeout: 50))
    #expect(decodeSocketIOPacket("2") == .ping && decodeSocketIOPacket("1") == .close && decodeSocketIOPacket("3") == .other)
    #expect(decodeSocketIOFrame("40/rooms,{\"sid\":\"x\"}") == SocketIOFrame(namespace: "/rooms", packet: .connect))
    #expect(decodeSocketIOFrame("44{\"message\":\"no\"}").packet == .connectError(message: "no"))
    #expect(decodeSocketIOFrame("42[\"post:liked\",{\"n\":1}]").packet == .event(name: "post:liked", data: ["n": 1], ack: nil))
    #expect(decodeSocketIOFrame("42/rooms,7[\"x\"]") == SocketIOFrame(namespace: "/rooms", packet: .event(name: "x", data: .null, ack: 7)))
    #expect(decodeSocketIOFrame("433[\"ok\"]").packet == .ack(id: 3, data: "ok"))
    #expect(decodeSocketIOPacket("41/rooms,") == .other)
    #expect(encodeSocketIOEvent("join", "p1") == "42[\"join\",\"p1\"]")
    #expect(encodeSocketIOEvent("join", "p1", ack: 4, namespace: "/rooms") == "42/rooms,4[\"join\",\"p1\"]")
    #expect(encodeSocketIOConnect(auth: ["token": "t"]) == "40{\"token\":\"t\"}")
    #expect(encodeSocketIOConnect(namespace: "/n") == "40/n," && encodeSocketIODisconnect(namespace: "/n") == "41/n,")
    #expect(engineIOPollingURL("wss://h/socket.io/?EIO=4&transport=websocket", sid: "s", stamp: "1") == "https://h/socket.io/?EIO=4&transport=polling&sid=s&t=1")
    #expect(engineIOFrames("2\u{1E}42[\"a\",1]") == ["2", "42[\"a\",1]"] && engineIOFrames("") == [])
    let room = SocketIORoom(key: "post:1", join: "joinPost", leave: "leavePost", payload: "1")
    #expect(room.namespace == "/" && room.leave == "leavePost")
  }

  @Test func backoffDoublesToItsCeiling() {
    let backoff = WebSocketBackoff.realtime
    #expect(backoff.delay(afterAttempt: 0) == 1 && backoff.delay(afterAttempt: 3) == 8 && backoff.delay(afterAttempt: 10) == 30)
    #expect(backoff.delay(afterAttempt: 0, unit: 0) == 0.5 && backoff.delay(afterAttempt: 0, unit: 1) == 1.5)
  }

  @MainActor @Test func socketIOClientOverAFakeServer() async throws {
    let server = FakeSocketIOServer()
    let client = SocketIOClient("https://api.test")
    client.backgroundPause = nil
    client.transport = SocketIOTransport(open: { _, onMessage, _ in
      server.deliver = onMessage
      return SocketIOLink(send: { frame in server.sent.append(frame); return true }, close: {})
    })
    func deliver(_ text: String) { server.deliver?(text) }
    var sent: [String] { server.sent }
    var events: [JSONValue] = []
    var connections: [Bool] = []
    let stop = client.on("post:liked") { events.append($0) }
    let stopHook = client.onConnection(connected: { connections.append($0) })
    let leave = client.subscribe(SocketIORoom(key: "post:1", join: "joinPost", leave: "leavePost", payload: "1"))
    guard NetworkStatus.isOnline else { return stop() }  // a machine with no network never opens the link
    #expect(client.state == .connecting)
    deliver("0{\"sid\":\"s\",\"pingInterval\":25000,\"pingTimeout\":20000}")
    #expect(sent == ["40"])
    deliver("40{\"sid\":\"x\"}")
    #expect(client.isConnected && client.state == .connected && connections == [false])
    #expect(sent.last == "42[\"joinPost\",\"1\"]")
    deliver("42[\"post:liked\",{\"n\":2}]")
    deliver("2")
    #expect(events == [["n": 2]] && sent.last == "3")
    var answered: JSONValue?
    client.emit("ask", "q", ack: { answered = $0 })
    #expect(sent.last == "421[\"ask\",\"q\"]" || sent.last?.hasPrefix("42") == true)
    let id = sent.last.flatMap { frame in Int(frame.dropFirst(2).prefix { $0.isNumber }) } ?? 0
    deliver("43\(id)[\"yes\"]")
    #expect(answered == "yes")
    leave()
    #expect(sent.last == "42[\"leavePost\",\"1\"]" && client.joinedRooms().isEmpty)
    stop()
    stopHook()
    client.close()
    #expect(client.state == .closed)
  }
}
