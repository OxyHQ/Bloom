// Bloom (I/O): `IsolatedKey` (stdlib/Bloom/IsolatedKey.bloom), a key the platform's key store holds, used to seal and open bytes.
// On Apple platforms the key is 256 random bits kept as a Keychain generic password through `SecretVault`'s backend (service
// `bloom.isolated-key`, account the key's name, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, never synchronizable), and
// used with CryptoKit's AES-GCM in the app's process, which is the boundary on iOS (there is no page to keep it from). The Secure
// Enclave holds only P-256 keys: wrapping this key with one is later, as for `SecretVault`. Without CryptoKit (Linux) every
// seal and open throws `.unavailable`. A sealed value is `[1, nonce (12 bytes), ciphertext, tag (16 bytes)]`, with additional
// data binding the key's name and the caller's context (the web's `isolatedKeyAdditionalData`).
import Foundation

#if canImport(CryptoKit)
import CryptoKit
#endif

/// Why an `IsolatedKey` call failed.
public enum IsolatedKeyError: Error, Equatable, Hashable, Sendable {
  /// This platform cannot keep keys here.
  case unavailable
  /// There is no key of this name.
  case absent
  /// The sealed value does not open under this key and context.
  case wrongKey
  /// `importKey` found a key of this name kept already.
  case exists
  /// `importKey` was given anything but 32 bytes, or a byte outside 0 to 255 was given.
  case invalidValue
  /// The store refused the call.
  case failed
}

/// A key the platform's key store holds under one name.
public struct IsolatedKey: Equatable, Hashable, Sendable {
  /// The key's name: keys with different names are different keys.
  public let name: String

  public init(name: String) { self.name = name }

  /// The Keychain service the keys are kept under (one generic password per key, its account the key's name).
  static let service = "bloom.isolated-key"
  static let version: UInt8 = 1

  /// What binds a sealed value to its key and context: `["bloom.isolated-key.v1",name,context]` as JSON, UTF-8.
  static func additionalData(_ name: String, _ context: String) -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.withoutEscapingSlashes]
    return (try? encoder.encode(["bloom.isolated-key.v1", name, context])) ?? Data()
  }

  private func run<T: Sendable>(_ work: @escaping @Sendable (any SecretVaultBackend) throws -> T) async throws -> T {
    let backend = SecretVaultStorage.backend
    return try await Task.detached { () async throws -> T in
      do {
        return try work(backend)
      } catch let failure as IsolatedKeyError {
        throw failure
      } catch SecretVaultError.unavailable {
        throw IsolatedKeyError.unavailable
      } catch {
        throw IsolatedKeyError.failed
      }
    }.value
  }

  /// Whether the key is kept.
  public func exists() async throws -> Bool {
    let name = self.name
    return try await run { try $0.get(IsolatedKey.service, name) != nil }
  }

  /// Makes the key (256 random bits) unless it is kept already, which stays.
  public func create() async throws {
    let name = self.name
    let fresh = Data(SecureRandom.bytes(32).map { UInt8($0) })
    try await run { backend in
      if try backend.get(IsolatedKey.service, name) != nil { return }
      try backend.put(IsolatedKey.service, name, fresh, .thisDeviceOnly)
    }
  }

  /// Keeps `bytes` (32, each 0 to 255) as the key (`.exists` when one is kept).
  public func importKey(_ bytes: [Int]) async throws {
    guard bytes.count == 32, bytes.allSatisfy({ (0...255).contains($0) }) else { throw IsolatedKeyError.invalidValue }
    let name = self.name
    let raw = Data(bytes.map { UInt8($0) })
    try await run { backend in
      if try backend.get(IsolatedKey.service, name) != nil { throw IsolatedKeyError.exists }
      try backend.put(IsolatedKey.service, name, raw, .thisDeviceOnly)
    }
  }

  /// `bytes` (each 0 to 255) sealed under the key for `context` (`.absent` when there is no key).
  public func seal(_ bytes: [Int], context: String) async throws -> [Int] {
    guard bytes.allSatisfy({ (0...255).contains($0) }) else { throw IsolatedKeyError.invalidValue }
    let name = self.name
    let plain = Data(bytes.map { UInt8($0) })
    return try await run { backend in
      guard let raw = try backend.get(IsolatedKey.service, name) else { throw IsolatedKeyError.absent }
      #if canImport(CryptoKit)
      let box = try AES.GCM.seal(plain, using: SymmetricKey(data: raw), authenticating: IsolatedKey.additionalData(name, context))
      guard let combined = box.combined else { throw IsolatedKeyError.failed }
      return [Int(IsolatedKey.version)] + combined.map { Int($0) }
      #else
      _ = raw
      throw IsolatedKeyError.unavailable
      #endif
    }
  }

  /// What `seal(_:context:)` sealed under this key and `context` (`.wrongKey` when it does not open).
  public func open(_ sealed: [Int], context: String) async throws -> [Int] {
    guard sealed.allSatisfy({ (0...255).contains($0) }) else { throw IsolatedKeyError.invalidValue }
    let name = self.name
    let stored = Data(sealed.map { UInt8($0) })
    return try await run { backend in
      guard let raw = try backend.get(IsolatedKey.service, name) else { throw IsolatedKeyError.absent }
      guard stored.count >= 1 + 12 + 16, stored.first == IsolatedKey.version else { throw IsolatedKeyError.wrongKey }
      #if canImport(CryptoKit)
      do {
        let box = try AES.GCM.SealedBox(combined: Data(stored.dropFirst()))
        let plain = try AES.GCM.open(box, using: SymmetricKey(data: raw), authenticating: IsolatedKey.additionalData(name, context))
        return plain.map { Int($0) }
      } catch {
        throw IsolatedKeyError.wrongKey
      }
      #else
      _ = raw
      throw IsolatedKeyError.unavailable
      #endif
    }
  }

  /// Removes the key (nothing when there is none): what it sealed can never be opened again.
  public func delete() async throws {
    let name = self.name
    try await run { try $0.delete(IsolatedKey.service, name) }
  }
}
