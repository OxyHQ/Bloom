// Bloom's document picker (ADR 0004: Bloom's own platform API, no Expo module): the iOS side of
// `extern native "BloomDocuments"` (stdlib/Bloom/Documents.bloom), over
// `UIDocumentPickerViewController`.
//
// Unbuilt until the iOS lane's `bloom build ios` (the Mac in hangar): it carries no React
// Native glue of its own. The TurboModule (or the Swift backend's direct call) calls
// `BloomDocuments.pick(types:multiple:)`, whose result is the interface's: four strings per
// document (its `file:` URL, name, size in bytes or "", MIME type or ""), none on a cancel.

import UIKit
import UniformTypeIdentifiers

@MainActor
public final class BloomDocuments: NSObject, UIDocumentPickerDelegate {
  public static let shared = BloomDocuments()

  private var pending: CheckedContinuation<[String], Error>?

  /// Shows the picker for `types` (MIME types or families, `image/*`; `*/*` for any) and gives
  /// the picked documents, each copied into the app's temporary directory (`asCopy`), so the
  /// app reads it without a security scope.
  public func pick(types: [String], multiple: Bool) async throws -> [String] {
    guard pending == nil else { throw BloomDocumentsError.busy }
    guard let presenter = Self.topViewController() else { throw BloomDocumentsError.noWindow }
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: Self.contentTypes(types), asCopy: true)
    picker.allowsMultipleSelection = multiple
    picker.delegate = self
    return try await withCheckedThrowingContinuation { continuation in
      pending = continuation
      presenter.present(picker, animated: true)
    }
  }

  public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    var out: [String] = []
    for url in urls {
      let values = try? url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey, .nameKey])
      out.append(url.absoluteString)
      out.append(values?.name ?? url.lastPathComponent)
      out.append(values?.fileSize.map(String.init) ?? "")
      out.append(values?.contentType?.preferredMIMEType ?? "")
    }
    finish(.success(out))
  }

  public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish(.success([]))
  }

  private func finish(_ result: Result<[String], Error>) {
    let continuation = pending
    pending = nil
    continuation?.resume(with: result)
  }

  /// `image/*` is UTType's `.image`, `video/*` `.movie`, `audio/*` `.audio`, `text/*` `.text`,
  /// `*/*` `.item`; a full MIME type is its own type (`.data` when the system knows none).
  static func contentTypes(_ mimes: [String]) -> [UTType] {
    let types = mimes.map { mime -> UTType in
      switch mime {
      case "*/*": return .item
      case "image/*": return .image
      case "video/*": return .movie
      case "audio/*": return .audio
      case "text/*": return .text
      default: return UTType(mimeType: mime) ?? .data
      }
    }
    return types.isEmpty ? [.item] : types
  }

  static func topViewController() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    var top = scene?.windows.first(where: \.isKeyWindow)?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
  }
}

public enum BloomDocumentsError: Error {
  case busy
  case noWindow
}
