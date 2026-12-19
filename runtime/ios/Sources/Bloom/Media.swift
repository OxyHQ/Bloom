// Bloom (I/O): Media.bloom on iOS: the system's photo picker (`PHPickerViewController`, which needs no permission), the system's
// camera taking a photo or recording a video now (`UIImagePickerController`), the device's newest photos and videos
// (`PhotoLibrary`, Photos, behind the photos permission) and what a video file is (`VideoProbe`, AVFoundation). Each picked or taken
// file is copied into the app's temporary directory and given as a `PickedDocument` (its `file:` URL, name, size, MIME type).
import Foundation

#if canImport(AVFoundation)
import AVFoundation
#endif
#if canImport(UIKit) && canImport(PhotosUI) && os(iOS)
import Photos
import PhotosUI
import UIKit
import UniformTypeIdentifiers
#endif

/// Where `PhotoPicker.pick` takes media from.
public enum MediaSource: Sendable, Hashable {
  /// The person's photos and videos, in the system's photo picker.
  case library
  /// A photo the system's camera takes now.
  case camera
  /// A video the system's camera records now.
  case videoCamera
}

/// What the photo picker offers from the library.
public enum MediaFilter: Sendable, Hashable {
  /// Photos and videos.
  case imagesAndVideos
  /// Photos only.
  case images
  /// Videos only.
  case videos
}

/// The system's photo picker, and the system's camera.
public enum PhotoPicker {
  /// Shows the picker for up to `limit` photos and videos (`nil`: as many as the person picks), only photos with `filter: .images` or
  /// only videos with `.videos`, or with `source: .camera` (`.videoCamera`) the system's camera for one photo (video), and gives what
  /// they picked or took: none when they cancel.
  public static func pick(limit: Int? = 1, source: MediaSource = .library, filter: MediaFilter = .imagesAndVideos) async -> [PickedDocument] {
    #if canImport(UIKit) && canImport(PhotosUI) && os(iOS)
    do {
      if source == .library {
        return pickedDocuments(try await BloomMediaPicking.shared.pick(limit: max(0, limit ?? 0), filter: filter))
      }
      return pickedDocuments(try await BloomMediaPicking.shared.capture(video: source == .videoCamera))
    } catch {
      return []
    }
    #else
    return []
    #endif
  }
}

/// The device's own photos and videos, newest first, read in place (a camera's gallery tile, an in-app picker's grid). It needs
/// the photos permission (`Permissions.request(.photos)`); without it it gives none.
public enum PhotoLibrary {
  /// The newest `limit` photos and videos, newest first; none without the permission or where there is no library.
  public static func recent(limit: Int = 30) async -> [PickedDocument] {
    #if canImport(UIKit) && canImport(PhotosUI) && os(iOS)
    return pickedDocuments(await BloomMediaPicking.recent(limit: limit))
    #else
    return []
    #endif
  }

  /// Saves the picture or the video at `url` (a file the app made, or an `https:` address, downloaded first) into the device's photos.
  /// iOS asks the person once to let the app add photos (add-only: it reads none). False when it could not be read or saved.
  public static func save(_ url: BloomURL, name: String, mimeType: String) async -> Bool {
    guard let address = url.foundationURL else { return false }
    let data: Data
    do {
      if address.isFileURL {
        data = try Data(contentsOf: address)
      } else {
        let (body, answer) = try await URLSession.shared.data(from: address)
        if let http = answer as? HTTPURLResponse, !(200..<300).contains(http.statusCode) { return false }
        data = body
      }
    } catch {
      return false
    }
    return await saveData(data, name: name, mimeType: mimeType)
  }

  /// Saves a picture or a video the app holds as bytes (a canvas's render) as `save(_:name:mimeType:)` saves a file.
  public static func save(bytes: [Int], name: String, mimeType: String) async -> Bool {
    await saveData(Data(bytes.map { UInt8(truncatingIfNeeded: $0) }), name: name, mimeType: mimeType)
  }

  private static func saveData(_ data: Data, name: String, mimeType: String) async -> Bool {
    #if canImport(UIKit) && canImport(PhotosUI) && os(iOS)
    guard !data.isEmpty else { return false }
    let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
    guard status == .authorized || status == .limited else { return false }
    do {
      try await PHPhotoLibrary.shared().performChanges {
        let options = PHAssetResourceCreationOptions()
        options.originalFilename = name
        PHAssetCreationRequest.forAsset().addResource(
          with: mimeType.hasPrefix("video/") ? .video : .photo, data: data, options: options)
      }
      return true
    } catch {
      return false
    }
    #else
    return false
    #endif
  }
}

/// A video file as it plays: its frame upright (a phone's rotation applied) and its length.
public struct VideoMetadata: Equatable, Hashable, Sendable {
  /// The frame's width and height in pixels, upright.
  public let width: Int
  public let height: Int
  /// Its length in seconds; 0 when the file does not say.
  public let duration: Double

  public init(width: Int, height: Int, duration: Double) {
    self.width = width
    self.height = height
    self.duration = duration
  }

  /// Taller than wide: a vertical video (a clip, a reel, a short).
  public var isPortrait: Bool { height > width }

  /// Width over height; 1 when the frame is unknown.
  public var aspectRatio: Double { height > 0 ? Double(width) / Double(height) : 1.0 }
}

/// What a video file is before it is played or uploaded: its frame and length, read from the file's own header.
public enum VideoProbe {
  /// The metadata of the video at `url` (a `PickedDocument`'s `file:` URL): AVFoundation's tracks. None when it cannot be read
  /// within `timeout` seconds (not a video, a codec the platform cannot open).
  public static func metadata(of url: BloomURL, timeout: Double = 15.0) async -> VideoMetadata? {
    #if canImport(AVFoundation)
    guard let file = HTTPClient.putRangeFileURL(url) ?? Foundation.URL(string: url.absoluteString) else { return nil }
    let read = Task { () -> [Double]? in
      let asset = AVURLAsset(url: file)
      guard let track = try await asset.loadTracks(withMediaType: .video).first else { return nil }
      let (size, transform) = try await track.load(.naturalSize, .preferredTransform)
      let duration = try await asset.load(.duration)
      let upright = size.applying(transform)
      let seconds = duration.seconds
      return [abs(upright.width), abs(upright.height), seconds.isFinite ? seconds : 0]
    }
    let deadline = Task {
      try await Task.sleep(nanoseconds: UInt64(max(timeout, 0) * 1_000_000_000))
      read.cancel()
    }
    defer { deadline.cancel() }
    guard let values = try? await read.value, values.count >= 3, values[0] > 0, values[1] > 0 else { return nil }
    return VideoMetadata(width: Int(values[0].rounded()), height: Int(values[1].rounded()), duration: values[2])
    #else
    return nil
    #endif
  }
}

#if canImport(UIKit) && canImport(PhotosUI) && os(iOS)
/// The photo picker and the camera, one at a time, each answered by its delegate with four strings per file.
@MainActor
final class BloomMediaPicking: NSObject, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate,
  UINavigationControllerDelegate
{
  static let shared = BloomMediaPicking()

  private var pending: CheckedContinuation<[String], any Error>?

  /// The system's photo picker for up to `limit` items (0: no limit, PHPicker's own), photos, videos or both.
  func pick(limit: Int, filter: MediaFilter) async throws -> [String] {
    guard pending == nil else { throw DocumentsError.busy }
    guard let presenter = bloomPresenter() else { throw DocumentsError.noWindow }
    var configuration = PHPickerConfiguration()
    configuration.selectionLimit = limit
    switch filter {
    case .imagesAndVideos: configuration.filter = .any(of: [.images, .videos])
    case .images: configuration.filter = .images
    case .videos: configuration.filter = .videos
    }
    configuration.preferredAssetRepresentationMode = .compatible
    let picker = PHPickerViewController(configuration: configuration)
    picker.delegate = self
    return try await withCheckedThrowingContinuation { continuation in
      pending = continuation
      presenter.present(picker, animated: true)
    }
  }

  /// The system's camera, taking one photo (or recording one video).
  func capture(video: Bool) async throws -> [String] {
    guard UIImagePickerController.isSourceTypeAvailable(.camera) else { return [] }
    guard pending == nil else { throw DocumentsError.busy }
    guard let presenter = bloomPresenter() else { throw DocumentsError.noWindow }
    let camera = UIImagePickerController()
    camera.sourceType = .camera
    camera.mediaTypes = [video ? UniformTypeIdentifiers.UTType.movie.identifier : UniformTypeIdentifiers.UTType.image.identifier]
    if video { camera.cameraCaptureMode = .video }
    camera.delegate = self
    return try await withCheckedThrowingContinuation { continuation in
      pending = continuation
      presenter.present(camera, animated: true)
    }
  }

  private func finish(_ answer: [String]) {
    let continuation = pending
    pending = nil
    continuation?.resume(returning: answer)
  }

  nonisolated func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    // The providers are only read on the main actor from here on.
    let providers = BloomUncheckedBox(results.map(\.itemProvider))
    Task { @MainActor in
      picker.dismiss(animated: true)
      var out: [String] = []
      for provider in providers.value {
        if let file = await Self.copy(provider) { out += file }
      }
      self.finish(out)
    }
  }

  nonisolated func imagePickerController(
    _ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
  ) {
    let movie = info[.mediaURL] as? Foundation.URL
    let jpeg = (info[.originalImage] as? UIImage)?.jpegData(compressionQuality: 0.9)
    Task { @MainActor in
      picker.dismiss(animated: true)
      if let movie, let kept = Self.keep(movie, name: "VID_\(Self.stamp()).\(movie.pathExtension.isEmpty ? "mov" : movie.pathExtension)") {
        self.finish(Self.describe(kept, mime: "video/quicktime"))
      } else if let jpeg, let kept = Self.write(jpeg, name: "IMG_\(Self.stamp()).jpg") {
        self.finish(Self.describe(kept, mime: "image/jpeg"))
      } else {
        self.finish([])
      }
    }
  }

  nonisolated func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    Task { @MainActor in
      picker.dismiss(animated: true)
      self.finish([])
    }
  }

  /// A picked item copied out of the provider's temporary file (which goes away when its callback returns).
  private static func copy(_ provider: NSItemProvider) async -> [String]? {
    let wanted = [UniformTypeIdentifiers.UTType.movie, .image].first { provider.hasItemConformingToTypeIdentifier($0.identifier) }
    guard let type = wanted else { return nil }
    let name = provider.suggestedName
    return await withCheckedContinuation { (done: CheckedContinuation<[String]?, Never>) in
      _ = provider.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
        guard let url else { return done.resume(returning: nil) }
        let ext = url.pathExtension
        let file = (name.map { ext.isEmpty ? $0 : "\($0).\(ext)" }) ?? url.lastPathComponent
        let kept = keep(url, name: file)
        let mime = UniformTypeIdentifiers.UTType(filenameExtension: ext)?.preferredMIMEType ?? (type == .movie ? "video/quicktime" : "image/jpeg")
        done.resume(returning: kept.map { describe($0, mime: mime) })
      }
    }
  }

  /// A folder of the app's own for picked and taken media.
  nonisolated private static func folder() -> Foundation.URL {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-media", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  nonisolated private static func unique(_ name: String) -> Foundation.URL {
    folder().appendingPathComponent(UUID().uuidString.lowercased(), isDirectory: true).appendingPathComponent(name)
  }

  nonisolated private static func keep(_ source: Foundation.URL, name: String) -> Foundation.URL? {
    let target = unique(name)
    do {
      try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
      try FileManager.default.copyItem(at: source, to: target)
      return target
    } catch {
      return nil
    }
  }

  nonisolated private static func write(_ data: Data, name: String) -> Foundation.URL? {
    let target = unique(name)
    do {
      try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
      try data.write(to: target)
      return target
    } catch {
      return nil
    }
  }

  nonisolated private static func describe(_ file: Foundation.URL, mime: String) -> [String] {
    let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int).map(String.init) ?? ""
    return [file.absoluteString, file.lastPathComponent, size, mime]
  }

  nonisolated private static func stamp() -> String {
    let format = DateFormatter()
    format.locale = Locale(identifier: "en_US_POSIX")
    format.dateFormat = "yyyyMMdd_HHmmss"
    return format.string(from: Date())
  }

  /// The newest `limit` photos and videos: images written out once (by the asset's id) as the library holds them, videos read in
  /// place where the library gives a file. None without the photos permission.
  nonisolated static func recent(limit: Int) async -> [String] {
    let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    guard status == .authorized || status == .limited else { return [] }
    let options = PHFetchOptions()
    options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
    options.fetchLimit = max(0, limit)
    let assets = PHAsset.fetchAssets(with: options)
    var list: [PHAsset] = []
    assets.enumerateObjects { asset, _, _ in list.append(asset) }
    var out: [String] = []
    for asset in list {
      if let file = await export(asset) { out += file }
    }
    return out
  }

  nonisolated private static func export(_ asset: PHAsset) async -> [String]? {
    let id = asset.localIdentifier.replacingOccurrences(of: "/", with: "_")
    let resource = PHAssetResource.assetResources(for: asset).first
    let original = resource?.originalFilename ?? id
    let mime = resource.flatMap { UniformTypeIdentifiers.UTType($0.uniformTypeIdentifier)?.preferredMIMEType }
    if asset.mediaType == .video {
      let video = PHVideoRequestOptions()
      video.isNetworkAccessAllowed = true
      return await withCheckedContinuation { (done: CheckedContinuation<[String]?, Never>) in
        PHImageManager.default().requestAVAsset(forVideo: asset, options: video) { avAsset, _, _ in
          guard let url = (avAsset as? AVURLAsset)?.url else { return done.resume(returning: nil) }
          let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize).flatMap { $0 }.map(String.init) ?? ""
          done.resume(returning: [url.absoluteString, original, size, mime ?? "video/quicktime"])
        }
      }
    }
    let cached = folder().appendingPathComponent("recent-\(id)", isDirectory: true).appendingPathComponent(original)
    if FileManager.default.fileExists(atPath: cached.path) { return describe(cached, mime: mime ?? "image/jpeg") }
    let image = PHImageRequestOptions()
    image.isNetworkAccessAllowed = true
    image.version = .current
    return await withCheckedContinuation { (done: CheckedContinuation<[String]?, Never>) in
      PHImageManager.default().requestImageDataAndOrientation(for: asset, options: image) { data, type, _, _ in
        guard let data else { return done.resume(returning: nil) }
        do {
          try FileManager.default.createDirectory(at: cached.deletingLastPathComponent(), withIntermediateDirectories: true)
          try data.write(to: cached)
        } catch {
          return done.resume(returning: nil)
        }
        let kind = type.flatMap { UniformTypeIdentifiers.UTType($0)?.preferredMIMEType } ?? mime ?? "image/jpeg"
        done.resume(returning: describe(cached, mime: kind))
      }
    }
  }
}
#endif
