// SecretVault.swift: the vault over an installed memory backend (the same calls the Keychain backend answers), and the Keychain
// attributes each value is written with. The tests never touch the real Keychain: an unsigned `swift test` binary has no
// keychain entitlement for the data protection keychain.
import Foundation
import Testing
@testable import Bloom

extension VaultBackendSuites {
  @Suite(.serialized) struct SecretVaultTests {
    @Test func keepsBytesByKeyApartFromOtherVaults() async throws {
      let backend = MemoryVaultBackend()
      SecretVaultStorage.setBackend(backend)
      let vault = SecretVault(name: "kit.vault")
      let other = SecretVault(name: "kit.other")
      try await vault.put([0, 1, 254, 255], for: "seed")
      try await vault.put(SecureRandom.bytes(32), for: "signing", policy: .thisDeviceOnly)
      try await other.put([7], for: "seed")
      #expect(try await vault.get("seed") == [0, 1, 254, 255])
      #expect(try await vault.get("nothing") == nil)
      #expect(try await vault.keys() == ["seed", "signing"])
      #expect(backend.values.withLock { $0["kit.vault"]?["seed"] } == Data([0, 1, 254, 255]))
      try await vault.put([9, 9], for: "seed")
      #expect(try await vault.get("seed") == [9, 9])
      try await vault.delete("seed")
      try await vault.delete("seed")
      #expect(try await vault.get("seed") == nil)
      #expect(try await other.get("seed") == [7])
      try await vault.wipe()
      #expect(try await vault.keys().isEmpty)
      #expect(try await vault.get("signing") == nil)
      #expect(try await other.keys() == ["seed"])
      try await vault.put([], for: "empty")
      #expect(try await vault.get("empty") == [])
    }

    @Test func refusesAByteOutsideARange() async throws {
      SecretVaultStorage.setBackend(MemoryVaultBackend())
      let vault = SecretVault(name: "kit.bad")
      await #expect(throws: SecretVaultError.invalidValue) { try await vault.put([256], for: "k") }
      await #expect(throws: SecretVaultError.invalidValue) { try await vault.put([-1], for: "k") }
      #expect(try await vault.keys().isEmpty)
    }

    #if canImport(Security)
    @Test func keychainItemsStayOnThisDeviceAndNeverSync() throws {
      let keychain = KeychainVaultBackend()
      let query = keychain.query("allo.account", "instance-signing")
      #expect(query[kSecClass as String] as? String == kSecClassGenericPassword as String)
      #expect(query[kSecAttrService as String] as? String == "allo.account")
      #expect(query[kSecAttrAccount as String] as? String == "instance-signing")
      #expect((query[kSecAttrSynchronizable as String] as? Bool) == false)
      #expect(query[kSecAttrAccessGroup as String] == nil)
      let written = keychain.attributes(Data([1, 2]), .thisDeviceOnly)
      #expect(written[kSecAttrAccessible as String] as? String == kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)
      #expect(written[kSecValueData as String] as? Data == Data([1, 2]))
      // The whole vault's query names no account, so `wipe` and `keys` reach every key of it and no other vault's.
      #expect(keychain.query("allo.account", nil)[kSecAttrAccount as String] == nil)
      #expect(KeychainVaultBackend(accessGroup: "TEAM.group").query("v", "k")[kSecAttrAccessGroup as String] as? String == "TEAM.group")
    }
    #endif
  }
}
