// Bloom (I/O): `SecretVault` (stdlib/Bloom/SecretVault.bloom), bytes kept secret on the device. On Apple platforms each value is
// a Keychain generic password: service the vault's name, account the key, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`
// (readable in the background after the first unlock, never restored to another device) and never synchronizable (iCloud
// Keychain never sees it); on macOS the data protection keychain, as on iOS. Elsewhere (Linux) the values are kept in memory: a
// stand-in for tests, never for secrets. A test installs its own backend with `SecretVaultStorage.setBackend(_:)`.
//
// Later: a shared access group (`SecretVaultStorage.accessGroup`, for a Notification Service Extension reading the vault) once the
// app's entitlements name one, and a Secure Enclave P-256 key wrapping each item where the device has one.
import Foundation

#if canImport(Security)
import Security
#endif

/// Where a secret may go beyond this app on this device.
public enum SecretPolicy: Equatable, Hashable, Sendable {
  /// Only this device: never synchronised or backed up to another device. The default, and today the only policy.
  case thisDeviceOnly
}

/// Why a `SecretVault` call failed.
public enum SecretVaultError: Error, Equatable, Hashable, Sendable {
  /// This platform cannot keep secrets here (the Keychain refuses the app, or the device has not been unlocked since it started).
  case unavailable
  /// The value is there but does not open.
  case unreadable
  /// A byte outside 0 to 255 was given to `put`.
  case invalidValue
  /// The store refused the read or the write.
  case failed
}

/// Where the vaults' values live: the Keychain on Apple platforms, memory elsewhere (or a test's).
public protocol SecretVaultBackend: Sendable {
  func put(_ vault: String, _ key: String, _ value: Data, _ policy: SecretPolicy) throws
  func get(_ vault: String, _ key: String) throws -> Data?
  func delete(_ vault: String, _ key: String) throws
  /// Removes every key of `vault`.
  func wipe(_ vault: String) throws
  /// The keys of `vault`, in order.
  func keys(_ vault: String) throws -> [String]
}

/// The vaults' backend.
public enum SecretVaultStorage {
  private static let installed = Locked<(any SecretVaultBackend)?>(nil)

  /// The Keychain access group the items are written in: `nil`, the app's default group. A shared group (an extension reading
  /// the vault) needs the app's `keychain-access-groups` entitlement first.
  public static let accessGroup: String? = nil

  /// Installs `backend` (a test's).
  public static func setBackend(_ backend: any SecretVaultBackend) { installed.withLock { $0 = backend } }

  static var backend: any SecretVaultBackend {
    installed.withLock { current in
      if let current { return current }
      #if canImport(Security)
      let made: any SecretVaultBackend = KeychainVaultBackend(accessGroup: accessGroup)
      #else
      let made: any SecretVaultBackend = MemoryVaultBackend()
      #endif
      current = made
      return made
    }
  }
}

/// Bytes kept secret on the device, under one name: never readable at rest.
public struct SecretVault: Equatable, Hashable, Sendable {
  /// The vault's namespace: vaults with different names never see each other's keys.
  public let name: String

  public init(name: String) { self.name = name }

  /// Runs `work` on the backend away from the caller's actor (the Keychain blocks).
  private func run<T: Sendable>(_ work: @escaping @Sendable (any SecretVaultBackend) throws -> T) async throws -> T {
    let backend = SecretVaultStorage.backend
    return try await Task.detached { try work(backend) }.value
  }

  /// Stores `bytes` (each 0 to 255) at `key`, replacing what was there.
  public func put(_ bytes: [Int], for key: String, policy: SecretPolicy = .thisDeviceOnly) async throws {
    guard bytes.allSatisfy({ (0...255).contains($0) }) else { throw SecretVaultError.invalidValue }
    let name = self.name
    let value = Data(bytes.map { UInt8($0) })
    try await run { try $0.put(name, key, value, policy) }
  }

  /// The bytes at `key`, or `nil` when there are none.
  public func get(_ key: String) async throws -> [Int]? {
    let name = self.name
    return try await run { try $0.get(name, key) }.map { data in data.map { Int($0) } }
  }

  /// Removes `key` (nothing when it is absent).
  public func delete(_ key: String) async throws {
    let name = self.name
    try await run { try $0.delete(name, key) }
  }

  /// Removes every key of the vault.
  public func wipe() async throws {
    let name = self.name
    try await run { try $0.wipe(name) }
  }

  /// Every key of the vault, in order.
  public func keys() async throws -> [String] {
    let name = self.name
    return try await run { try $0.keys(name) }
  }
}

/// Values in memory (tests; the vaults off Apple platforms). `values` is what a disk would hold.
public final class MemoryVaultBackend: SecretVaultBackend, @unchecked Sendable {
  let values = Locked([String: [String: Data]]())

  public init() {}

  public func put(_ vault: String, _ key: String, _ value: Data, _ policy: SecretPolicy) throws {
    values.withLock { $0[vault, default: [:]][key] = value }
  }

  public func get(_ vault: String, _ key: String) throws -> Data? { values.withLock { $0[vault]?[key] } }

  public func delete(_ vault: String, _ key: String) throws { values.withLock { _ = $0[vault]?.removeValue(forKey: key) } }

  public func wipe(_ vault: String) throws { values.withLock { _ = $0.removeValue(forKey: vault) } }

  public func keys(_ vault: String) throws -> [String] { values.withLock { ($0[vault].map { Array($0.keys) } ?? []).sorted() } }
}

#if canImport(Security)
/// The Keychain: each value a generic password, service the vault's name, account the key.
public final class KeychainVaultBackend: SecretVaultBackend, @unchecked Sendable {
  let accessGroup: String?

  public init(accessGroup: String? = nil) { self.accessGroup = accessGroup }

  /// What finds the vault's items (`key` one of them): never a synchronizable item.
  func query(_ vault: String, _ key: String?) -> [String: Any] {
    var q: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: vault,
      kSecAttrSynchronizable as String: false,
      kSecUseDataProtectionKeychain as String: true,
    ]
    if let key { q[kSecAttrAccount as String] = key }
    if let accessGroup { q[kSecAttrAccessGroup as String] = accessGroup }
    return q
  }

  /// The attributes a value is written with under `policy`.
  func attributes(_ value: Data, _ policy: SecretPolicy) -> [String: Any] {
    switch policy {
    case .thisDeviceOnly:
      return [kSecValueData as String: value, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
    }
  }

  private func failure(_ status: OSStatus) -> SecretVaultError {
    switch status {
    case errSecMissingEntitlement, errSecNotAvailable, errSecInteractionNotAllowed: return .unavailable
    case errSecDecode: return .unreadable
    default: return .failed
    }
  }

  public func put(_ vault: String, _ key: String, _ value: Data, _ policy: SecretPolicy) throws {
    let q = query(vault, key)
    let written = attributes(value, policy)
    var status = SecItemUpdate(q as CFDictionary, written as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(q.merging(written) { _, new in new } as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw failure(status) }
  }

  public func get(_ vault: String, _ key: String) throws -> Data? {
    var q = query(vault, key)
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &out)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess else { throw failure(status) }
    guard let data = out as? Data else { throw SecretVaultError.unreadable }
    return data
  }

  public func delete(_ vault: String, _ key: String) throws {
    let status = SecItemDelete(query(vault, key) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw failure(status) }
  }

  public func wipe(_ vault: String) throws {
    let status = SecItemDelete(query(vault, nil) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw failure(status) }
  }

  public func keys(_ vault: String) throws -> [String] {
    var q = query(vault, nil)
    q[kSecReturnAttributes as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitAll
    var out: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &out)
    if status == errSecItemNotFound { return [] }
    guard status == errSecSuccess, let items = out as? [[String: Any]] else { throw failure(status) }
    return items.compactMap { $0[kSecAttrAccount as String] as? String }.sorted()
  }
}
#endif
