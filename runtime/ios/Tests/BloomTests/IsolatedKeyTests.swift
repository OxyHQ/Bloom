// IsolatedKey.swift: the key over an installed memory backend (the calls the Keychain backend answers): sealed bytes open only
// under their key and context, a deleted key opens nothing, an import never replaces a key.
import Foundation
import Testing
@testable import Bloom

extension VaultBackendSuites {
  @Suite(.serialized) struct IsolatedKeyTests {
    @Test func keysAreMadeOnceAndImportedNeverOverAnother() async throws {
      let backend = MemoryVaultBackend()
      SecretVaultStorage.setBackend(backend)
      let key = IsolatedKey(name: "kit.state")
      #expect(try await key.exists() == false)
      try await key.create()
      let made = backend.values.withLock { $0[IsolatedKey.service]?["kit.state"] }
      try await key.create()
      #expect(backend.values.withLock { $0[IsolatedKey.service]?["kit.state"] } == made)
      #expect(try await key.exists())
      await #expect(throws: IsolatedKeyError.exists) { try await key.importKey(SecureRandom.bytes(32)) }
      await #expect(throws: IsolatedKeyError.invalidValue) { try await IsolatedKey(name: "kit.short").importKey([1, 2]) }
      try await key.delete()
      #expect(try await key.exists() == false)
    }

    #if canImport(CryptoKit)
    @Test func sealedBytesOpenOnlyUnderTheirKeyAndContext() async throws {
      SecretVaultStorage.setBackend(MemoryVaultBackend())
      let key = IsolatedKey(name: "kit.state")
      let other = IsolatedKey(name: "kit.other")
      try await key.create()
      try await other.importKey(Array(repeating: 7, count: 32))
      let sealed = try await key.seal([1, 2, 3, 255], context: "state")
      #expect(sealed.first == 1)
      // A version byte, the 12-byte nonce, the 4 bytes sealed and the 16-byte tag (one constant: the sum written in the macro took the type
      // checker past its time limit, and macOS' `swift test` stopped before any test ran).
      let sealedCount: Int = 33
      #expect(sealed.count == sealedCount)
      #expect(try await key.open(sealed, context: "state") == [1, 2, 3, 255])
      await #expect(throws: IsolatedKeyError.wrongKey) { try await key.open(sealed, context: "other") }
      await #expect(throws: IsolatedKeyError.wrongKey) { try await other.open(sealed, context: "state") }
      var altered = sealed
      altered[20] ^= 1
      await #expect(throws: IsolatedKeyError.wrongKey) { try await key.open(altered, context: "state") }
      try await key.delete()
      await #expect(throws: IsolatedKeyError.absent) { try await key.open(sealed, context: "state") }
    }
    #endif
  }
}
