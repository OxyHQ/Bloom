// Bloom (I/O): ParentWindow.bloom on iOS. An app has no parent window: nothing frames it, nothing is heard, nothing is posted.
import Foundation

/// One message the framing page posted.
public struct ParentMessage: Sendable, Hashable {
  public let origin: String
  public let data: JSONValue
}

/// The page that frames this one: none on iOS.
public struct ParentWindow: Sendable {
  public static var isFramed: Bool { false }

  public static func listen(allowedOrigins: [String], _ onMessage: @escaping (ParentMessage) -> Void) -> () -> Void {
    {}
  }

  public static func post(_ message: JSONValue, to origin: String) -> Bool {
    false
  }
}
