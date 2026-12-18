// Bloom (I/O): `SecureRandom` (stdlib/Bloom/SecureRandom.bloom), random bytes and strings from the
// system's cryptographically secure generator: `SecRandomCopyBytes` on Apple platforms, Swift's
// `SystemRandomNumberGenerator` (the kernel's) elsewhere.
import Foundation

#if canImport(Security)
import Security
#endif

/// The platform's cryptographically secure random generator.
public enum SecureRandom {
  /// RFC 3986's unreserved characters, what a PKCE verifier (RFC 7636) is made of.
  public static let unreserved = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"

  /// `count` random bytes, each 0 to 255.
  public static func bytes(_ count: Int) -> [Int] {
    guard count > 0 else { return [] }
    var raw = [UInt8](repeating: 0, count: count)
    #if canImport(Security)
    let status = SecRandomCopyBytes(kSecRandomDefault, count, &raw)
    precondition(status == errSecSuccess, "SecureRandom: SecRandomCopyBytes failed (\(status))")
    #else
    var generator = SystemRandomNumberGenerator()
    for i in 0..<count { raw[i] = generator.next() }
    #endif
    return raw.map { Int($0) }
  }

  /// `length` characters drawn uniformly from `alphabet` (bytes that would favour some are drawn again).
  public static func string(length: Int, alphabet: String = SecureRandom.unreserved) -> String {
    let characters = Array(alphabet)
    let n = characters.count
    guard length > 0, n > 0 else { return "" }
    precondition(n <= 256, "SecureRandom.string: an alphabet of more than 256 characters")
    let limit = 256 - 256 % n
    var out = ""
    while out.count < length {
      for byte in bytes(length - out.count + 8) where byte < limit && out.count < length {
        out.append(characters[byte % n])
      }
    }
    return out
  }

  /// `byteCount` random bytes as lowercase hex.
  public static func hex(byteCount: Int) -> String {
    bytes(byteCount).map { String(format: "%02x", $0) }.joined()
  }

  /// `byteCount` random bytes as base64url without padding.
  public static func base64URL(byteCount: Int) -> String { base64URLEncoded(bytes(byteCount)) }
}

/// `bytes` (each 0 to 255) as base64url without padding (RFC 4648 section 5).
/// `bytes` (each 0 to 255) as standard base64, with padding (RFC 4648 section 4): SecureRandom.bloom's `base64Encoded`.
public func base64Encoded(_ bytes: [Int]) -> String {
  Data(bytes.map { UInt8(truncatingIfNeeded: $0) }).base64EncodedString()
}

public func base64URLEncoded(_ bytes: [Int]) -> String {
  Data(bytes.map { UInt8(truncatingIfNeeded: $0) }).base64EncodedString()
    .replacingOccurrences(of: "+", with: "-")
    .replacingOccurrences(of: "/", with: "_")
    .replacingOccurrences(of: "=", with: "")
}
