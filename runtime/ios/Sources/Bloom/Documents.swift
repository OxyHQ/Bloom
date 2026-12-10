// Bloom (I/O): Documents.bloom on iOS: picking documents with `UIDocumentPickerViewController` (ported from
// `Native/BloomDocuments/ios`: each picked file is copied into the app's temporary directory, `asCopy`, so the app reads it
// without a security scope), a file's SHA-256 read a slice at a time (`FileDigest`), and a text saved as a file the person keeps
// (`saveFile`, the document picker's export). `FileData` is Camera.swift's.
//
// Bloom's `UTType` is its own (a MIME type, what every platform's picker takes), not UniformTypeIdentifiers' (written out in full
// here where both are needed).
import Foundation

#if canImport(CryptoKit)
import CryptoKit
#endif
#if canImport(UIKit) && canImport(UniformTypeIdentifiers) && os(iOS)
import UIKit
import UniformTypeIdentifiers
#endif

/// A kind of document, as Uniform Type Identifiers name them: what a picker offers.
public struct UTType: Equatable, Hashable, Sendable {
  /// The MIME type, or a family of them (`image/*`), every platform's picker takes.
  public let preferredMIMEType: String

  public init(preferredMIMEType: String) { self.preferredMIMEType = preferredMIMEType }

  /// Any document.
  public static let item = UTType(preferredMIMEType: "*/*")
  /// Any document's bytes (as `item`: a picker offers every file).
  public static let data = UTType(preferredMIMEType: "*/*")
  public static let image = UTType(preferredMIMEType: "image/*")
  public static let movie = UTType(preferredMIMEType: "video/*")
  public static let video = UTType(preferredMIMEType: "video/*")
  public static let audio = UTType(preferredMIMEType: "audio/*")
  public static let text = UTType(preferredMIMEType: "text/*")
  public static let plainText = UTType(preferredMIMEType: "text/plain")
  public static let pdf = UTType(preferredMIMEType: "application/pdf")
  public static let json = UTType(preferredMIMEType: "application/json")
  public static let commaSeparatedText = UTType(preferredMIMEType: "text/csv")
  public static let zip = UTType(preferredMIMEType: "application/zip")

  /// The type of a MIME type (`"application/epub+zip"`); `none` when it is not one.
  public init?(mimeType: String) {
    let parts = mimeType.components(separatedBy: "/")
    if parts.count != 2 || parts[0].isEmpty || parts[1].isEmpty { return nil }
    self.init(preferredMIMEType: mimeType.lowercased())
  }
}

/// A document the person picked.
public struct PickedDocument: Equatable, Hashable, Sendable {
  /// Where it is read from: a `file:` URL of the app's copy on iOS. An upload sends it as a file part.
  public let url: BloomURL
  /// Its file name, as the person saw it.
  public let name: String
  /// Its size in bytes, when the provider says.
  public let size: Int?
  /// Its MIME type, when known.
  public let mimeType: String?

  public init(url: BloomURL, name: String, size: Int? = nil, mimeType: String? = nil) {
    self.url = url
    self.name = name
    self.size = size
    self.mimeType = mimeType
  }

  /// Lets go of what the platform holds for the document once the app is done with it: iOS's temporary copy needs nothing (the
  /// system clears it), as Android's grant does not.
  public func release() {}

  /// This document as a `data:` URL (see `FileData.dataURL`): none when it cannot be read.
  public func dataURL(maxSide: Int = 0, quality: Double = 0.85) async -> String? {
    await FileData.dataURL(of: url, mimeType: mimeType, maxSide: maxSide, quality: quality)
  }
}

/// The native side's four strings per document (URL, name, size, MIME type), as `PickedDocument`s (one whose URL does not parse
/// is left out): what the pickers (`DocumentPicker`, `PhotoPicker`) turn their platform's answer into.
public func pickedDocuments(_ flat: [String]) -> [PickedDocument] {
  var out: [PickedDocument] = []
  var i = 0
  while i + 3 < flat.count {
    if let url = BloomURL.parse(flat[i]) {
      let size = flat[i + 2].isEmpty ? nil : Int(flat[i + 2])
      let mime = flat[i + 3].isEmpty ? nil : flat[i + 3]
      out.append(PickedDocument(url: url, name: flat[i + 1], size: size, mimeType: mime))
    }
    i += 4
  }
  return out
}

/// Why a picker or a save could not run.
public enum DocumentsError: Error, Equatable, Sendable {
  /// No picker on this platform (macOS, a test).
  case unsupported
  /// Another picker is showing.
  case busy
  /// No window to show it from.
  case noWindow
}

/// A file's content hash, read a slice at a time and never held whole: what a large upload addresses a file by before it sends it.
public enum FileDigest {
  /// The SHA-256 of the file at `url` (a `PickedDocument`'s, a `CapturedPhoto`'s), as lowercase hex; `onProgress` hears how many
  /// bytes have been read (on the caller's actor). A file that cannot be read, or `cancellation`, throws.
  public static func sha256(
    of url: BloomURL, cancellation: TaskSignal? = nil, onProgress: ((Int) -> Void)? = nil,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> String {
    guard let file = HTTPClient.putRangeFileURL(url) else { throw URLError(.fileDoesNotExist) }
    #if canImport(CryptoKit)
    let reader = try FileHandle(forReadingFrom: file)
    defer { try? reader.close() }
    var hasher = SHA256()
    var read = 0
    while true {
      try cancellation?.checkCancellation()
      try Task.checkCancellation()
      // A slice at a time, off the caller's actor (a screen's main one): a video is hundreds of megabytes.
      let slice = try await Task.detached { try reader.read(upToCount: 1 << 20) ?? Data() }.value
      if slice.isEmpty { break }
      hasher.update(data: slice)
      read += slice.count
      onProgress?(read)
    }
    return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    #else
    throw DocumentsError.unsupported
    #endif
  }
}

/// The system's document picker.
public enum DocumentPicker {
  /// Shows the picker for `types` (one document, or several with `allowsMultiple`) and gives what the person picked: none when
  /// they cancel. It throws when the platform has no picker (macOS, a test).
  public static func pick(_ types: [UTType] = [.item], allowsMultiple: Bool = false) async throws -> [PickedDocument] {
    #if canImport(UIKit) && canImport(UniformTypeIdentifiers) && os(iOS)
    let mimes = types.map(\.preferredMIMEType)
    return pickedDocuments(try await BloomDocumentPicking.shared.pick(types: mimes, multiple: allowsMultiple))
    #else
    throw DocumentsError.unsupported
    #endif
  }
}

/// Saves `data` as a file the person keeps, named `name` and of the MIME type `type` (the document picker's export: the person
/// chooses where, in Files). True once it is saved, false when the person backs out; it throws when the platform has nowhere to save
/// it (macOS, a test) or the write fails.
public func saveFile(data: String, name: String, type: String) async throws -> Bool {
  #if canImport(UIKit) && canImport(UniformTypeIdentifiers) && os(iOS)
  let folder = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-save-\(UUID().uuidString.lowercased())")
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  defer { try? FileManager.default.removeItem(at: folder) }
  let safe = name.replacingOccurrences(of: "/", with: "-")
  let file = folder.appendingPathComponent(safe.isEmpty ? "file" : safe)
  try Data(data.utf8).write(to: file)
  return try await BloomDocumentPicking.shared.export(file)
  #else
  throw DocumentsError.unsupported
  #endif
}

#if canImport(UIKit) && canImport(UniformTypeIdentifiers) && os(iOS)
/// The picker itself (`Native/BloomDocuments/ios`'s `BloomDocuments`): one at a time, answered by its delegate.
@MainActor
final class BloomDocumentPicking: NSObject, UIDocumentPickerDelegate {
  static let shared = BloomDocumentPicking()

  private enum Pending {
    case pick(CheckedContinuation<[String], any Error>)
    case export(CheckedContinuation<Bool, any Error>)
  }

  private var pending: Pending?

  /// Shows the picker for `types` (MIME types or families, `image/*`; `*/*` for any): four strings per picked document (its
  /// `file:` URL, name, size in bytes or "", MIME type or ""), none on a cancel.
  func pick(types: [String], multiple: Bool) async throws -> [String] {
    guard pending == nil else { throw DocumentsError.busy }
    guard let presenter = bloomPresenter() else { throw DocumentsError.noWindow }
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: Self.contentTypes(types), asCopy: true)
    picker.allowsMultipleSelection = multiple
    picker.delegate = self
    return try await withCheckedThrowingContinuation { continuation in
      pending = .pick(continuation)
      presenter.present(picker, animated: true)
    }
  }

  /// Shows the picker exporting `file` (a copy the person places): true once placed, false on a cancel.
  func export(_ file: Foundation.URL) async throws -> Bool {
    guard pending == nil else { throw DocumentsError.busy }
    guard let presenter = bloomPresenter() else { throw DocumentsError.noWindow }
    let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
    picker.delegate = self
    return try await withCheckedThrowingContinuation { continuation in
      pending = .export(continuation)
      presenter.present(picker, animated: true)
    }
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [Foundation.URL]) {
    switch pending {
    case .pick(let continuation):
      pending = nil
      var out: [String] = []
      for url in urls {
        let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey, .nameKey])
        out.append(url.absoluteString)
        out.append(values?.name ?? url.lastPathComponent)
        out.append(values?.fileSize.map(String.init) ?? "")
        out.append(values?.contentType?.preferredMIMEType ?? "")
      }
      continuation.resume(returning: out)
    case .export(let continuation):
      pending = nil
      continuation.resume(returning: !urls.isEmpty)
    case nil:
      break
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    switch pending {
    case .pick(let continuation): continuation.resume(returning: [])
    case .export(let continuation): continuation.resume(returning: false)
    case nil: break
    }
    pending = nil
  }

  /// `image/*` is UTType's `.image`, `video/*` `.movie`, `audio/*` `.audio`, `text/*` `.text`, `*/*` `.item`; a full MIME type is
  /// its own type (`.data` when the system knows none).
  static func contentTypes(_ mimes: [String]) -> [UniformTypeIdentifiers.UTType] {
    let types = mimes.map { mime -> UniformTypeIdentifiers.UTType in
      switch mime {
      case "*/*": return .item
      case "image/*": return .image
      case "video/*": return .movie
      case "audio/*": return .audio
      case "text/*": return .text
      default: return UniformTypeIdentifiers.UTType(mimeType: mime) ?? .data
      }
    }
    return types.isEmpty ? [.item] : types
  }
}
#endif
