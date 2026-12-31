// Documents.bloom's `FileBytes` and `FileWriter`, and BlurHash.bloom, on iOS: the same cases the `.bloom` tests run on the web
// (compiler/crates/bloomc/tests/media-package), the vectors the BlurHash reference implementation's (TypeScript), run in node.
import Foundation
import Testing
@testable import Bloom

/// An 8 × 6 picture, four numbers a pixel: a gradient with a block of one colour in it.
private func picture(_ width: Int, _ height: Int) -> [Int] {
  var out: [Int] = []
  for y in 0..<height {
    for x in 0..<width {
      let block = x >= 2 && x < 5 && y >= 1 && y < 4
      out += [block ? 230 : (x * 31) % 256, block ? 40 : (y * 47) % 256, ((x + y) * 19) % 256, 255]
    }
  }
  return out
}

@Suite struct FileBytesTests {
  @Test func blurHashOfPixelsIsTheReferenceEncoders() {
    let p = picture(8, 6)
    #expect(BlurHash.encodePixels(p, width: 8, height: 6) == "LnIqZEBxF=K$.si~ODNIJ6Shr]w1")
    #expect(BlurHash.encodePixels(p, width: 8, height: 6, componentsX: 1, componentsY: 1) == "00IqZE")
    #expect(BlurHash.encodePixels(p, width: 8, height: 6, componentsX: 5, componentsY: 2) == "DnIqZEBxF=K$Jh.si~ODNIWq")
    let black = (0..<16).flatMap { _ in [0, 0, 0, 255] }
    #expect(BlurHash.encodePixels(black, width: 4, height: 4) == "L00000fQfQfQfQfQfQfQfQfQfQfQ")
    #expect(BlurHash.encodePixels(p, width: 8, height: 5) == nil)
    #expect(BlurHash.encodePixels(p, width: 8, height: 6, componentsX: 0) == nil)
  }

  @Test func blurHashDrawsTheReferenceDecodersPixels() {
    let hash = "LEHV6nWB2yk8pyo0adR*.7kCMdnj"
    #expect(
      BlurHash.pixels(hash, width: 4, height: 3) == [
        135, 164, 177, 255, 161, 173, 177, 255, 181, 180, 171, 255, 160, 172, 174, 255, 124, 154, 169, 255, 148, 148, 154, 255,
        164, 145, 134, 255, 146, 152, 155, 255, 124, 144, 154, 255, 144, 134, 132, 255, 163, 130, 104, 255, 148, 140, 134, 255,
      ])
    #expect(BlurHash.pixels("L0000") == nil)
    #expect(BlurHash.pixels("LEHV6nWB2yk8pyo0adR*.7kCMdn") == nil)
    #expect(
      BlurHash.image(hash, width: 4, height: 3)
        == "data:image/bmp;base64,Qk1aAAAAAAAAADYAAAAoAAAABAAAAAMAAAABABgAAAAAACQAAAATCwAAEwsAAAAAAAAAAAAAmpB8hIaQaIKjhoyUqZp8mpSUhpGkm5iSsaSHsa2hq7S1rqyg"
    )
  }

  @Test func aFileWrittenASliceAtATimeReadsBackASliceAtATime() async throws {
    let writer = try await FileWriter.create(name: "sealed.bin", mimeType: "application/octet-stream")
    try await writer.append("AAEC")
    try await writer.append("AwQFBgc=")
    await #expect(throws: FileBytesError.self) { try await writer.append("not base64!") }
    let file = try await writer.finish()
    #expect(file.size == 8 && file.name == "sealed.bin" && file.mimeType == "application/octet-stream")
    await #expect(throws: FileBytesError.self) { try await writer.append("AAEC") }
    #expect(try await FileBytes.size(of: file.url) == 8)
    #expect(try await FileBytes.read(file.url, offset: 2, length: 4) == "AgMEBQ==")
    #expect(try await FileBytes.read(file.url, offset: 6, length: 10) == "Bgc=")
    #expect(try await FileBytes.read(file.url, offset: 8, length: 4) == "")
    var heard: [Int] = []
    let copy = try await FileBytes.fetch(file.url, name: "copy.bin", mimeType: "application/x-copy", onProgress: { heard.append($0) })
    #expect(try await FileBytes.read(copy.url, offset: 0, length: 8) == "AAECAwQFBgc=")
    #expect(heard.first == 0 && heard.last == 8)
    copy.release()
    file.release()
    await #expect(throws: (any Error).self) { _ = try await FileBytes.read(file.url, offset: 0, length: 1) }
    let discarded = try await FileWriter.create(name: "a", mimeType: "")
    await discarded.discard()
    await #expect(throws: FileBytesError.self) { _ = try await discarded.finish() }
  }

  @Test func aFileMixesUTF8TextAndBinarySlicesInOrder() async throws {
    let writer = try await FileWriter.create(name: "guide.bin", mimeType: "application/octet-stream")
    try await writer.appendText("Café\n")
    try await writer.append("AP8=")
    try await writer.appendText("")
    try await writer.appendText("e\u{301}駅🌍")
    let file = try await writer.finish()
    defer { file.release() }
    // No BOM, newline conversion or normalization of the combining accent. The binary slice is 00 FF.
    let expected = Data([
      0x43, 0x61, 0x66, 0xC3, 0xA9, 0x0A, 0x00, 0xFF,
      0x65, 0xCC, 0x81, 0xE9, 0xA7, 0x85, 0xF0, 0x9F, 0x8C, 0x8D,
    ])
    #expect(file.size == expected.count)
    #expect(try await FileBytes.read(file.url, offset: 0, length: expected.count) == expected.base64EncodedString())
    await #expect(throws: FileBytesError.self) { try await writer.appendText("late") }
    let discarded = try await FileWriter.create(name: "discarded.txt", mimeType: "text/plain")
    await discarded.discard()
    await #expect(throws: FileBytesError.self) { try await discarded.appendText("") }
  }

  @Test func aDataURLIsFetchedIntoAFileOfTheApps() async throws {
    let url = BloomURL.parse("data:application/octet-stream;base64,AAECAwQ=")!
    let file = try await FileBytes.fetch(url, name: "five.bin", mimeType: "")
    #expect(file.size == 5 && file.mimeType == "application/octet-stream")
    #expect(try await FileBytes.read(url, offset: 3, length: 2) == "AwQ=")
    #expect(try await FileBytes.read(file.url, offset: 0, length: 100) == "AAECAwQ=")
    file.release()
  }
}
