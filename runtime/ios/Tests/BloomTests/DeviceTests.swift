import Foundation
import Testing
@testable import Bloom

#if canImport(CoreGraphics) && canImport(ImageIO)
import CoreGraphics
import ImageIO
#endif

@Suite struct AudioLevelTests {
  @Test func levelIsDbfsOverASixtyFloor() {
    #expect(RecorderSession.level(fromDbfs: 0) == 1)
    #expect(RecorderSession.level(fromDbfs: -60) == 0)
    #expect(RecorderSession.level(fromDbfs: -30) == 0.5)
    #expect(RecorderSession.level(fromDbfs: -160) == 0)
    #expect(RecorderSession.level(fromDbfs: 3) == 1)
    #expect(RecorderSession.level(fromDbfs: -.infinity) == 0)
    #expect(RecorderSession.level(fromDbfs: .nan) == 0)
  }

  @Test func durationIsHeldAtTheLimit() {
    #expect(RecorderSession.durationMs(startedAt: 10, stoppedAt: 12.5, maxDurationMs: 300_000) == 2500)
    #expect(RecorderSession.durationMs(startedAt: 0, stoppedAt: 400, maxDurationMs: 300_000) == 300_000)
    #expect(RecorderSession.durationMs(startedAt: 5, stoppedAt: 4, maxDurationMs: 0) == 0)
  }

  @Test func clipIsAnM4a() {
    #expect(RecorderSession.fileName(millis: 1_700_000_000_123) == "REC_1700000000123.m4a")
  }
}

@Suite struct CameraTests {
  @Test func flipSwitchesTheFacing() {
    let camera = CameraController(facing: .front)
    #expect(camera.facing == .front)
    camera.flip()
    #expect(camera.facing == .back)
    #expect(camera.state == .starting)
    #expect(camera.flash == .off)
    #expect(camera.zoom == 1.0)
    #expect(!camera.isRecording)
  }

  @Test func zoomIsHeldInTheDevicesRange() {
    #expect(CameraSession.clampedZoom(0.5, least: 1, most: 10) == 1)
    #expect(CameraSession.clampedZoom(4, least: 1, most: 10) == 4)
    #expect(CameraSession.clampedZoom(40, least: 1, most: 10) == 10)
    #expect(CameraSession.clampedZoom(.nan, least: 1, most: 10) == 1)
  }

  @Test func filesAreStampedAsAndroidNamesThem() {
    let stamp = CameraSession.fileStamp(Date(timeIntervalSince1970: 1_765_000_000.5))
    let parts = stamp.split(separator: "_").map(String.init)
    #expect(parts.map(\.count) == [8, 6, 3])
    #expect(parts.allSatisfy { $0.allSatisfy(\.isNumber) })
    #expect(stamp.hasSuffix("_500"))
  }

  #if os(macOS) || os(Linux)
  @Test func thereIsNoCameraHere() async {
    let camera = CameraController()
    #expect(await camera.capture() == nil)
    #expect(await camera.startRecording() == false)
    #expect(await camera.stopRecording() == nil)
  }
  #endif
}

@Suite struct PermissionTests {
  @Test func eachPromptNeedsItsUsageDescription() {
    #expect(Permissions.usageKey(.camera) == "NSCameraUsageDescription")
    #expect(Permissions.usageKey(.microphone) == "NSMicrophoneUsageDescription")
    #expect(Permissions.usageKey(.photos) == "NSPhotoLibraryUsageDescription")
    #expect(Permissions.usageKey(.contacts) == "NSContactsUsageDescription")
    #expect(Permissions.usageKey(.calendar) == "NSCalendarsFullAccessUsageDescription")
    #expect(Permissions.usageKey(.notifications) == nil)
  }
}

@Suite struct DeviceDataTests {
  @Test func aContactKeepsEachNumberAndAddressOnceAndAtMostFive() {
    #expect(DeviceContacts.distinct([" +34 600 ", "+34 600", "", "a", "b", "c", "d", "e", "f"]) == ["+34 600", "a", "b", "c", "d"])
  }

  #if os(Linux)
  @Test func thereIsNoAddressBookOrCalendarHere() async {
    await #expect(throws: DeviceContactsError.unavailable) { try await DeviceContacts.search("Ana") }
    await #expect(throws: DeviceCalendarError.unavailable) {
      try await DeviceCalendar.events(from: Date(), to: Date().addingTimeInterval(3600))
    }
  }
  #endif
}

@Suite struct FileDataTests {
  private func temporaryFile(_ data: Data, _ ext: String) throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-device-test-\(UUID().uuidString).\(ext)")
    try data.write(to: url)
    return url
  }

  @Test func sniffsAnImageByItsFirstBytes() {
    #expect(FileData.sniffedType(Data([0xFF, 0xD8, 0xFF, 0xE0])) == "image/jpeg")
    #expect(FileData.sniffedType(Data([0x89, 0x50, 0x4E, 0x47, 0x0D])) == "image/png")
    #expect(FileData.sniffedType(Data("GIF89a".utf8)) == "image/gif")
    #expect(FileData.sniffedType(Data("RIFF\u{0}\u{0}\u{0}\u{0}WEBPVP8 ".utf8)) == "image/webp")
    #expect(FileData.sniffedType(Data("hello".utf8)) == "application/octet-stream")
    #expect(FileData.sniffedType(Data()) == "application/octet-stream")
  }

  @Test func aFileIsItsBytesInBase64() async throws {
    let file = try temporaryFile(Data("hi".utf8), "txt")
    defer { try? FileManager.default.removeItem(at: file) }
    let url = try #require(BloomURL.parse(file.absoluteString))
    #expect(await FileData.dataURL(of: url, mimeType: "text/plain") == "data:text/plain;base64,aGk=")
    #expect(await FileData.dataURL(of: url) == "data:application/octet-stream;base64,aGk=")
    // `maxSide` is for images: a text file is left as it is.
    #expect(await FileData.dataURL(of: url, mimeType: "text/plain", maxSide: 10) == "data:text/plain;base64,aGk=")
  }

  @Test func aMissingFileIsNone() async throws {
    let url = try #require(BloomURL.parse("file:///nonexistent/bloom-\(UUID().uuidString).jpg"))
    #expect(await FileData.dataURL(of: url) == nil)
  }

  #if canImport(CoreGraphics) && canImport(ImageIO)
  private func png(width: Int, height: Int) throws -> Data {
    let context = try ImageManipulator.context(width, height)
    context.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    let image = try #require(context.makeImage())
    return try ImageManipulator.encode(image, format: .png, quality: 1)
  }

  private func pixelSize(_ data: Data) -> (Int, Int)? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int
    else { return nil }
    return (width, height)
  }

  @Test func aLargeImageIsBroughtDownToMaxSideAsAJPEG() async throws {
    let file = try temporaryFile(try png(width: 400, height: 200), "png")
    defer { try? FileManager.default.removeItem(at: file) }
    let url = try #require(BloomURL.parse(file.absoluteString))
    let text = try #require(await FileData.dataURL(of: url, maxSide: 100, quality: 0.8))
    #expect(text.hasPrefix("data:image/jpeg;base64,"))
    let bytes = try #require(Data(base64Encoded: String(text.dropFirst("data:image/jpeg;base64,".count))))
    let size = try #require(pixelSize(bytes))
    #expect(size.0 == 100 && size.1 == 50)
  }

  @Test func aSmallUprightImageIsLeftAsItIs() async throws {
    let file = try temporaryFile(try png(width: 40, height: 20), "png")
    defer { try? FileManager.default.removeItem(at: file) }
    let url = try #require(BloomURL.parse(file.absoluteString))
    let text = try #require(await FileData.dataURL(of: url, maxSide: 100))
    #expect(text.hasPrefix("data:image/png;base64,"))
    let photo = CapturedPhoto(url: url, name: file.lastPathComponent, size: nil, mimeType: "image/png", thumbnail: nil)
    #expect(await photo.dataURL(maxSide: 100) == text)
  }

  @Test func aThumbnailIs256AcrossAtMost() throws {
    let wide = try #require(CameraSession.thumbnail(try png(width: 1024, height: 512)))
    let size = try #require(pixelSize(wide))
    #expect(size.0 == 256 && size.1 == 128)
    let small = try #require(CameraSession.thumbnail(try png(width: 100, height: 80)))
    let kept = try #require(pixelSize(small))
    #expect(kept.0 == 100 && kept.1 == 80)
    #expect(CameraSession.thumbnail(Data("not an image".utf8)) == nil)
  }
  #endif
}

@Suite struct FileRangeTests {
  private func source() throws -> URL {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-range-\(UUID().uuidString).bin")
    try Data((0..<100).map { UInt8($0) }).write(to: url)
    return url
  }

  @Test func copiesExactlyTheRange() throws {
    let from = try source()
    let to = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-range-out-\(UUID().uuidString)")
    defer {
      try? FileManager.default.removeItem(at: from)
      try? FileManager.default.removeItem(at: to)
    }
    try HTTPClient.copyRange(of: from, start: 10, end: 20, to: to)
    #expect(try Data(contentsOf: to) == Data((10..<20).map { UInt8($0) }))
    try HTTPClient.copyRange(of: from, start: 90, end: 100, to: to)
    #expect(try Data(contentsOf: to) == Data((90..<100).map { UInt8($0) }))
    try HTTPClient.copyRange(of: from, start: 5, end: 5, to: to)
    #expect(try Data(contentsOf: to).isEmpty)
  }

  @Test func aRangePastTheEndThrows() throws {
    let from = try source()
    let to = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-range-out-\(UUID().uuidString)")
    defer {
      try? FileManager.default.removeItem(at: from)
      try? FileManager.default.removeItem(at: to)
    }
    #expect(throws: (any Error).self) { try HTTPClient.copyRange(of: from, start: 95, end: 110, to: to) }
  }

  @Test func aCancelledCopyThrows() throws {
    let from = try source()
    let to = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-range-out-\(UUID().uuidString)")
    defer {
      try? FileManager.default.removeItem(at: from)
      try? FileManager.default.removeItem(at: to)
    }
    let signal = TaskSignal()
    signal.cancel()
    #expect(throws: CancellationError.self) { try HTTPClient.copyRange(of: from, start: 0, end: 50, to: to, cancellation: signal) }
  }

  @Test func readsFileURLsAndPaths() throws {
    #expect(HTTPClient.putRangeFileURL(try #require(BloomURL.parse("file:///tmp/a.bin")))?.path == "/tmp/a.bin")
    #expect(HTTPClient.putRangeFileURL(try #require(BloomURL.parse("https://example.com/a.bin"))) == nil)
  }

  @Test func putsTheRangeOverURLSession() async throws {
    guard let server = RangeServer.start() else {
      Issue.record("python3 http server did not start")
      return
    }
    defer { server.stop() }
    let from = try source()
    defer { try? FileManager.default.removeItem(at: from) }
    let file = try #require(BloomURL.parse(from.absoluteString))
    let target = try #require(BloomURL.parse("http://127.0.0.1:\(server.port)/part"))
    let sent = Locked(0)
    let reply = try await HTTPClient.putFileRange(target, file: file, start: 20, end: 30, onProgress: { bytes in sent.withLock { $0 = bytes } })
    #expect(reply.status == 200)
    #expect(reply.text == "PUT 10 " + (20..<30).map { String(format: "%02x", $0) }.joined())
    #expect(sent.withLock { $0 } == 10)
    let whole = try await HTTPClient.putFileRange(target, file: file, start: 0, end: 100)
    #expect(whole.text.hasPrefix("PUT 100 0001"))
    // A redirect is the caller's to read, not followed.
    let moved = try #require(BloomURL.parse("http://127.0.0.1:\(server.port)/moved"))
    #expect(try await HTTPClient.putFileRange(moved, file: file, start: 0, end: 10).status == 307)
  }

  @Test func anUnreadableFileThrowsBeforeSending() async throws {
    let target = try #require(BloomURL.parse("https://example.invalid/part"))
    let file = try #require(BloomURL.parse("https://example.com/not-a-file"))
    await #expect(throws: (any Error).self) { try await HTTPClient.putFileRange(target, file: file, start: 0, end: 10) }
  }
}

/// `python3`'s http.server answering a PUT with its method, its body's length and the body in hex; `/moved` with a redirect.
private struct RangeServer {
  let process: Process
  let port: Int

  static let script = #"""
import http.server
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_PUT(self):
        n = int(self.headers.get('content-length') or 0)
        body = self.rfile.read(n)
        if self.path == '/moved':
            self.send_response(307); self.send_header('Location', '/part'); self.send_header('Content-Length', '0'); self.end_headers(); return
        data = ('%s %d %s' % (self.command, n, body.hex())).encode()
        self.send_response(200)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)
s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
print(s.server_address[1], flush=True)
s.serve_forever()
"""#

  static func start() -> RangeServer? {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    p.arguments = ["python3", "-c", script]
    let out = Pipe()
    p.standardOutput = out
    p.standardError = FileHandle.nullDevice
    p.standardInput = FileHandle.nullDevice
    guard (try? p.run()) != nil else { return nil }
    var line = Data()
    while let byte = try? out.fileHandleForReading.read(upToCount: 1), let b = byte.first, b != 10 { line.append(b) }
    guard let port = Int(String(decoding: line, as: UTF8.self)) else {
      p.terminate()
      return nil
    }
    return RangeServer(process: p, port: port)
  }

  /// SIGKILL: the child inherits the test runner's blocked signals, so SIGTERM waits forever.
  func stop() {
    kill(process.processIdentifier, SIGKILL)
    process.waitUntilExit()
  }
}
