import Foundation
import Testing
@testable import Bloom

private struct Refused: Error, Equatable {}

/// `SecureRandom`, `withTimeout` and `RawLocalStorage` (stdlib/Bloom/SecureRandom.bloom, Concurrency.bloom, Storage.bloom).
@Suite struct SignInPrimitives {
  @Test func secureRandomDrawsBytesAndStrings() {
    let bytes = SecureRandom.bytes(300)
    #expect(bytes.count == 300)
    #expect(bytes.allSatisfy { (0...255).contains($0) })
    #expect(SecureRandom.bytes(0).isEmpty)
    let verifier = SecureRandom.string(length: 64)
    #expect(verifier.count == 64)
    #expect(verifier.allSatisfy { SecureRandom.unreserved.contains($0) })
    #expect(verifier != SecureRandom.string(length: 64))
    #expect(SecureRandom.hex(byteCount: 32).count == 64)
    #expect(SecureRandom.base64URL(byteCount: 32).count == 43)
    #expect(base64URLEncoded([251, 255, 191]) == "-_-_")
    #expect(base64URLEncoded([102, 111]) == "Zm8")
  }

  @Test func withTimeoutGivesTheResultOrTimesOut() async throws {
    #expect(try await withTimeout(.milliseconds(500)) { _ in "done" } == "done")
    await #expect(throws: TimeoutError(duration: .milliseconds(30))) {
      try await withTimeout(.milliseconds(30)) { signal in
        try await sleep(for: .seconds(5), cancellation: signal)
        return "late"
      }
    }
    await #expect(throws: Refused.self) {
      try await withTimeout(.milliseconds(500)) { _ -> String in throw Refused() }
    }
  }

  @Test func rawLocalStorageIsTheKeyValueStoreBloomRaw() {
    let memory = MemoryStorage()
    BloomStorage.setBackend(memory, for: "kv")
    RawLocalStorage.set("{\"a\":1}", for: "oxy.auth.v1")
    #expect(RawLocalStorage.string("oxy.auth.v1") == "{\"a\":1}")
    #expect(memory.get("bloom.raw", "oxy.auth.v1") == "{\"a\":1}")
    RawLocalStorage.remove("oxy.auth.v1")
    #expect(RawLocalStorage.string("oxy.auth.v1") == nil)
  }
}
