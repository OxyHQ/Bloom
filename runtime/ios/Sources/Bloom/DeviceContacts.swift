// Bloom (device): DeviceContacts.bloom on iOS, the people in the device's address book: the Contacts framework (`CNContactStore`)
// behind `Permissions.request(.contacts)`, with `NSContactsUsageDescription` in the app's Info.plist. A name is matched by
// `CNContact.predicateForContacts(matchingName:)`; an empty query lists the first contacts by name. Where there is no Contacts
// framework (Linux, a server) the module is `.unavailable`.
import Foundation

#if canImport(Contacts)
import Contacts
#endif

/// A person or a company in the device's address book.
public struct DeviceContact: Equatable, Hashable, Sendable {
  /// The name the address book shows for it.
  public let name: String
  /// Its phone numbers, as written.
  public let phoneNumbers: [String]
  /// Its email addresses.
  public let emails: [String]

  public init(name: String, phoneNumbers: [String], emails: [String]) {
    self.name = name
    self.phoneNumbers = phoneNumbers
    self.emails = emails
  }
}

/// Why `DeviceContacts.search` gave no contacts.
public enum DeviceContactsError: Error, Equatable, Hashable, Sendable {
  /// The person did not allow the contacts.
  case denied
  /// The platform has no address book an app may read.
  case unavailable
}

/// The device's address book.
public enum DeviceContacts {
  /// At most this many numbers and addresses a contact, as on Android.
  static let valuesPerContact = 5

  /// The contacts whose name matches `query` (all of them, by name, for an empty one), at most `limit` (1 to 100). Asks for the
  /// contacts permission first when the person can still be asked.
  public static func search(_ query: String, limit: Int = 10) async throws -> [DeviceContact] {
    #if canImport(Contacts)
    let answer = await Permissions.request(.contacts)
    if answer != .granted { throw DeviceContactsError.denied }
    let bounded = Swift.max(1, Swift.min(100, limit))
    let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
    return try await Task.detached(priority: .userInitiated) { try read(text, bounded) }.value
    #else
    _ = (query, limit)
    throw DeviceContactsError.unavailable
    #endif
  }

  #if canImport(Contacts)
  private static func read(_ query: String, _ limit: Int) throws -> [DeviceContact] {
    let keys: [CNKeyDescriptor] = [
      CNContactFormatter.descriptorForRequiredKeys(for: .fullName),
      CNContactPhoneNumbersKey as CNKeyDescriptor,
      CNContactEmailAddressesKey as CNKeyDescriptor,
    ]
    let request = CNContactFetchRequest(keysToFetch: keys)
    request.sortOrder = .userDefault
    if !query.isEmpty { request.predicate = CNContact.predicateForContacts(matchingName: query) }
    var out: [DeviceContact] = []
    do {
      try CNContactStore().enumerateContacts(with: request) { contact, stop in
        out.append(
          DeviceContact(
            name: CNContactFormatter.string(from: contact, style: .fullName) ?? "",
            phoneNumbers: distinct(contact.phoneNumbers.map { $0.value.stringValue }),
            emails: distinct(contact.emailAddresses.map { $0.value as String })
          )
        )
        if out.count >= limit { stop.pointee = true }
      }
    } catch let failure as CNError where failure.code == .authorizationDenied {
      throw DeviceContactsError.denied
    } catch {
      throw DeviceContactsError.unavailable
    }
    return out
  }
  #endif

  /// Each value once, in order, without blanks, at most `valuesPerContact`.
  static func distinct(_ values: [String]) -> [String] {
    var seen = Set<String>()
    var out: [String] = []
    for value in values {
      let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
      if trimmed.isEmpty || seen.contains(trimmed) { continue }
      seen.insert(trimmed)
      out.append(trimmed)
      if out.count == valuesPerContact { break }
    }
    return out
  }
}
