// Bloom (media): `Camera.bloom` on iOS, the live camera inside the app, as a controller the program drives and BloomUI's
// `CameraPreview(camera:)` draws.
//
//     @State private var camera = CameraController()
//     CameraPreview(camera: camera).corner(.xl).clipped()
//     Button(Icon(.camera)).onPress { Task.run { _ in if let photo = await camera.capture() { attach(photo) } } }
//     camera.flip()            // front <-> back
//     camera.torch = true      // the torch (the flash held on)
//     await camera.startRecording()   // a video, until…
//     let clip = await camera.stopRecording()
//
// The camera is AVFoundation's: one `AVCaptureSession` per controller (the preview's `AVCaptureVideoPreviewLayer` holds it), a
// wide-angle camera at the `.high` preset (16:9, as Android frames a story), an `AVCapturePhotoOutput` for photos and an
// `AVCaptureMovieFileOutput` for videos beside it. A photo is a JPEG in the temporary directory's `bloom-camera` (a front camera's
// mirrored as its preview is, as Android's), with a copy 256 across at most for a strip of thumbnails; a video is a QuickTime
// movie there (`video/quicktime`: AVFoundation's movie output writes no other container). The preview starts when it is drawn and
// stops when it leaves, which is when a sheet that holds it closes; it follows the device's rotation (iOS 17's rotation
// coordinator). Until `Permissions.request(.camera)` is answered with `.granted` the state is `.needsPermission` and the preview is
// empty; it starts once the request ends. On macOS and Linux there is no camera: `capture` gives none.
//
// `FileData.dataURL` (Documents.bloom) is here too, as `CapturedPhoto.dataURL` reads a photo through it.
import Foundation
import Observation

#if canImport(AVFoundation)
import AVFoundation
#endif
#if canImport(CoreGraphics) && canImport(ImageIO)
import CoreGraphics
import ImageIO
#endif

/// The camera that faces away from the person, or toward them.
public enum CameraFacing: Equatable, Hashable, Sendable {
  case back
  case front
}

/// The flash a photo is taken with.
public enum CameraFlash: Equatable, Hashable, Sendable {
  case off
  case on
  case auto
}

/// Whether the preview is showing.
public enum CameraState: Equatable, Hashable, Sendable {
  /// The camera is opening.
  case starting
  /// The preview is live and `capture` takes photos.
  case ready
  /// The person has not allowed the camera: ask with `Permissions.request(.camera)`.
  case needsPermission
  /// This device has no such camera, or it is in use.
  case unavailable
}

/// A photo the camera took, as a file the app owns.
public struct CapturedPhoto: Equatable, Hashable, Sendable {
  /// Where it is read from: a `file:` URL in the app's temporary directory.
  public let url: BloomURL
  /// Its file name.
  public let name: String
  /// Its size in bytes.
  public let size: Int?
  /// Its MIME type (`image/jpeg`).
  public let mimeType: String
  /// A small copy of it (256 across at most), for a strip of the photos taken.
  public let thumbnail: BloomURL?

  public init(url: BloomURL, name: String, size: Int?, mimeType: String, thumbnail: BloomURL?) {
    self.url = url
    self.name = name
    self.size = size
    self.mimeType = mimeType
    self.thumbnail = thumbnail
  }
}

extension CapturedPhoto {
  /// The photo as a `data:` URL for a request (see `FileData.dataURL`): its longer side is brought down to `maxSide` and written as
  /// a JPEG at `quality`; none when the file cannot be read.
  public func dataURL(maxSide: Int = 2048, quality: Double = 0.85) async -> String? {
    await FileData.dataURL(of: url, mimeType: mimeType, maxSide: maxSide, quality: quality)
  }
}

/// A video the camera recorded, as a file the app owns.
public struct RecordedVideo: Equatable, Hashable, Sendable {
  /// Where it is read from: a `file:` URL in the app's temporary directory.
  public let url: BloomURL
  /// Its file name.
  public let name: String
  /// Its size in bytes.
  public let size: Int?
  /// Its MIME type (`video/quicktime`).
  public let mimeType: String
  /// Its length in seconds.
  public let duration: Double

  public init(url: BloomURL, name: String, size: Int?, mimeType: String, duration: Double) {
    self.url = url
    self.name = name
    self.size = size
    self.mimeType = mimeType
    self.duration = duration
  }
}

/// The camera the program drives: which one, the flash, the torch and the zoom are values it sets, and `capture()` takes a
/// photo. Hold it in a `@State`; give it to `CameraPreview`.
@Observable
public final class CameraController: @unchecked Sendable {
  /// Which camera is open.
  public var facing: CameraFacing = .back
  /// The flash a photo is taken with.
  public var flash: CameraFlash = .off
  /// The torch: the light held on for the preview.
  public var torch: Bool = false
  /// The zoom ratio (1 is none); the device's own limits apply.
  public var zoom: Double = 1.0
  /// Whether the preview is showing.
  public var state: CameraState = .starting
  /// A video is being recorded (`startRecording` until `stopRecording`).
  public var isRecording: Bool = false
  /// The runtime's camera.
  public let session: CameraSession

  public init(facing: CameraFacing = .back) {
    self.facing = facing
    self.session = CameraSession()
  }

  /// Switches between the back and the front camera.
  public func flip() { facing = facing == .back ? .front : .back }

  /// Takes a photo now: none when the preview is not showing.
  public func capture() async -> CapturedPhoto? {
    guard let parts = try? await session.capture(), parts.count >= 5, let url = BloomURL.parse(parts[0]) else { return nil }
    return CapturedPhoto(url: url, name: parts[1], size: Int(parts[2]), mimeType: parts[3], thumbnail: BloomURL.parse(parts[4]))
  }

  /// Starts recording a video, with sound when `audio` is true and the microphone is allowed (`Permissions.request(.microphone)`
  /// first; without it the video is silent): false when the preview is not showing or a recording is running.
  public func startRecording(audio: Bool = true) async -> Bool {
    if isRecording { return false }
    let started = (try? await session.startRecording(audio: audio)) ?? false
    await MainActor.run { self.isRecording = started }
    return started
  }

  /// Stops the recording and hands back its video: none when nothing was recording or the file could not be written.
  public func stopRecording() async -> RecordedVideo? {
    if !isRecording { return nil }
    await MainActor.run { self.isRecording = false }
    guard let parts = try? await session.stopRecording(), parts.count >= 5, let url = BloomURL.parse(parts[0]) else { return nil }
    return RecordedVideo(url: url, name: parts[1], size: Int(parts[2]), mimeType: parts[3], duration: Double(parts[4]) ?? 0)
  }

  /// Lets go of the camera: call it when the controller is no longer used (leaving the view does it for the preview).
  public func release() { session.stopPreview() }
}

/// Why the camera could not take a photo or a video.
public struct CameraError: Error, Equatable, Sendable {
  public let message: String
}

extension CameraSession {
  /// The directory the camera writes its photos and videos to: the temporary directory's `bloom-camera`.
  static var directory: Foundation.URL {
    FileManager.default.temporaryDirectory.appendingPathComponent("bloom-camera", isDirectory: true)
  }

  /// A file's stamp (`20261210_174501_042`), as Android names the camera's files.
  static func fileStamp(_ date: Date) -> String {
    let format = DateFormatter()
    format.locale = Foundation.Locale(identifier: "en_US_POSIX")
    format.dateFormat = "yyyyMMdd_HHmmss_SSS"
    return format.string(from: date)
  }

  /// The zoom a device takes: `zoom` held between its least and its most.
  static func clampedZoom(_ zoom: Double, least: Double, most: Double) -> Double {
    if !zoom.isFinite { return least }
    return min(max(zoom, least), max(least, most))
  }

  #if canImport(CoreGraphics) && canImport(ImageIO)
  /// `data` (an image) upright and scaled to `maxSide` across at most, as a JPEG at `quality`; none when it is no image.
  static func thumbnail(_ data: Data, maxSide: Int = 256, quality: Double = 0.8) -> Data? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int
    else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: min(max(width, height), maxSide),
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return try? ImageManipulator.encode(image, format: .jpeg, quality: quality)
  }
  #else
  static func thumbnail(_ data: Data, maxSide: Int = 256, quality: Double = 0.8) -> Data? { nil }
  #endif
}

#if os(iOS) && canImport(AVFoundation)
/// The runtime's camera: the capture session and its outputs, configured on a queue of its own.
public final class CameraSession: NSObject, @unchecked Sendable {
  /// The capture session, made once so a preview layer can hold it before it runs.
  public let captureSession = AVCaptureSession()
  private let queue = DispatchQueue(label: "so.oxy.bloom.camera")

  // On `queue`.
  private var device: AVCaptureDevice?
  private var input: AVCaptureDeviceInput?
  private var audioInput: AVCaptureDeviceInput?
  private var photoOutput: AVCapturePhotoOutput?
  private var movieOutput: AVCaptureMovieFileOutput?
  private var facing: CameraFacing?
  private var flash: CameraFlash = .off
  private var appliedTorch: Bool?
  private var appliedZoom: Double?
  private var reported: CameraState?
  private var onState: (@MainActor @Sendable (CameraState) -> Void)?
  private var recording: CameraMovieRecording?
  /// Each photo's delegate, alive until its photo is written.
  private let photos = Locked<[ObjectIdentifier: CameraPhotoCapture]>([:])

  // On the main actor.
  private weak var previewLayer: AVCaptureVideoPreviewLayer?
  private var rotation: AVCaptureDevice.RotationCoordinator?
  private var rotationWatch: NSKeyValueObservation?

  override init() { super.init() }

  /// The preview's layer: it shows this session (`CameraPreview`'s `AVCaptureVideoPreviewLayer`).
  @MainActor
  public func attachPreview(_ layer: AVCaptureVideoPreviewLayer) {
    layer.session = captureSession
    previewLayer = layer
  }

  /// The program's values for the camera, from the preview each time it draws: a new facing (or a camera not yet open, or a
  /// permission just given) opens the camera, the torch and the zoom go to the open one, the flash waits for the next photo.
  /// `onState` hears each change of the preview's state, on the main actor.
  public func update(
    facing: CameraFacing,
    flash: CameraFlash,
    torch: Bool,
    zoom: Double,
    onState: @escaping @MainActor @Sendable (CameraState) -> Void
  ) {
    queue.async { [self] in
      self.onState = onState
      self.flash = flash
      if AVCaptureDevice.authorizationStatus(for: .video) != .authorized {
        if self.facing != nil { teardown() }
        report(.needsPermission)
        return
      }
      if self.facing != facing { open(facing) }
      guard self.facing != nil else { return }
      apply(torch: torch, zoom: zoom)
    }
  }

  /// Stops the preview and lets go of the camera (the preview left; `CameraController.release()`).
  public func stopPreview() {
    queue.async { [self] in teardown() }
  }

  // MARK: On `queue`

  private func report(_ state: CameraState) {
    if reported == state { return }
    reported = state
    guard let onState else { return }
    Task { @MainActor in onState(state) }
  }

  private func open(_ facing: CameraFacing) {
    report(.starting)
    let position: AVCaptureDevice.Position = facing == .front ? .front : .back
    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
      let input = try? AVCaptureDeviceInput(device: device)
    else {
      teardown()
      report(.unavailable)
      return
    }
    captureSession.beginConfiguration()
    if let old = self.input { captureSession.removeInput(old) }
    self.input = nil
    if captureSession.canSetSessionPreset(.high) { captureSession.sessionPreset = .high }
    guard captureSession.canAddInput(input) else {
      captureSession.commitConfiguration()
      teardown()
      report(.unavailable)
      return
    }
    captureSession.addInput(input)
    if photoOutput == nil {
      let output = AVCapturePhotoOutput()
      if captureSession.canAddOutput(output) {
        captureSession.addOutput(output)
        photoOutput = output
      }
    }
    if movieOutput == nil {
      // Beside the photo output where the device takes both; else photos alone.
      let output = AVCaptureMovieFileOutput()
      if captureSession.canAddOutput(output) {
        captureSession.addOutput(output)
        movieOutput = output
      }
    }
    captureSession.commitConfiguration()
    self.device = device
    self.input = input
    self.facing = facing
    appliedTorch = nil
    appliedZoom = nil
    if !captureSession.isRunning { captureSession.startRunning() }
    guard photoOutput != nil, captureSession.isRunning else {
      teardown()
      report(.unavailable)
      return
    }
    report(.ready)
    let held = CameraDeviceRef(device: device)
    Task { @MainActor in self.watchRotation(held.device) }
  }

  private func apply(torch: Bool, zoom: Double) {
    guard let device, appliedTorch != torch || appliedZoom != zoom else { return }
    guard (try? device.lockForConfiguration()) != nil else { return }
    let mode: AVCaptureDevice.TorchMode = torch ? .on : .off
    if device.hasTorch, device.isTorchModeSupported(mode) { device.torchMode = mode }
    let most = min(Double(device.maxAvailableVideoZoomFactor), Double(device.activeFormat.videoMaxZoomFactor))
    device.videoZoomFactor = CGFloat(Self.clampedZoom(zoom, least: Double(device.minAvailableVideoZoomFactor), most: most))
    device.unlockForConfiguration()
    appliedTorch = torch
    appliedZoom = zoom
  }

  private func teardown() {
    if let movie = movieOutput, movie.isRecording { movie.stopRecording() }
    if captureSession.isRunning { captureSession.stopRunning() }
    captureSession.beginConfiguration()
    for input in captureSession.inputs { captureSession.removeInput(input) }
    captureSession.commitConfiguration()
    input = nil
    audioInput = nil
    device = nil
    facing = nil
    appliedTorch = nil
    appliedZoom = nil
    reported = nil
  }

  // MARK: On the main actor

  @MainActor
  private func watchRotation(_ device: AVCaptureDevice) {
    guard let layer = previewLayer else { return }
    let coordinator = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: layer)
    rotation = coordinator
    rotationWatch = coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.initial, .new]) { [weak self] c, _ in
      let angle = c.videoRotationAngleForHorizonLevelPreview
      Task { @MainActor in self?.turnPreview(angle) }
    }
  }

  /// The preview turned to `angle`, level with the horizon.
  @MainActor
  private func turnPreview(_ angle: CGFloat) {
    if let connection = previewLayer?.connection, connection.isVideoRotationAngleSupported(angle) {
      connection.videoRotationAngle = angle
    }
  }

  /// The angle a photo or a video is taken at, level with the horizon (portrait before the coordinator is made).
  @MainActor
  private func captureAngle() -> CGFloat {
    rotation?.videoRotationAngleForHorizonLevelCapture ?? 90
  }

  // MARK: Photos and videos

  /// A photo taken now: its URL, file name, size in bytes, MIME type and the thumbnail's URL (empty when none was made).
  func capture() async throws -> [String] {
    let angle = await MainActor.run { self.captureAngle() }
    let data: Data = try await withCheckedThrowingContinuation { continuation in
      queue.async { [self] in
        guard let output = photoOutput, facing != nil, captureSession.isRunning else {
          continuation.resume(throwing: CameraError(message: "the camera is not running"))
          return
        }
        if let connection = output.connection(with: .video) {
          if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
          if connection.isVideoMirroringSupported {
            connection.automaticallyAdjustsVideoMirroring = false
            connection.isVideoMirrored = facing == .front
          }
        }
        let settings =
          output.availablePhotoCodecTypes.contains(.jpeg)
          ? AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg]) : AVCapturePhotoSettings()
        let mode: AVCaptureDevice.FlashMode = flash == .on ? .on : flash == .auto ? .auto : .off
        if output.supportedFlashModes.contains(mode) { settings.flashMode = mode }
        let photos = self.photos
        let delegate = CameraPhotoCapture(continuation: continuation) { id in photos.withLock { _ = $0.removeValue(forKey: id) } }
        photos.withLock { $0[ObjectIdentifier(delegate)] = delegate }
        output.capturePhoto(with: settings, delegate: delegate)
      }
    }
    let directory = Self.directory
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let stamp = Self.fileStamp(Date())
    let file = directory.appendingPathComponent("IMG_\(stamp).jpg")
    try data.write(to: file, options: .atomic)
    var thumbnail = ""
    if let small = Self.thumbnail(data) {
      let thumb = directory.appendingPathComponent("IMG_\(stamp)_thumb.jpg")
      if (try? small.write(to: thumb, options: .atomic)) != nil { thumbnail = thumb.absoluteString }
    }
    return [file.absoluteString, file.lastPathComponent, String(data.count), "image/jpeg", thumbnail]
  }

  /// Starts a recording into the temporary directory (with the microphone when `audio` and it is allowed); false when it cannot.
  func startRecording(audio: Bool) async throws -> Bool {
    let angle = await MainActor.run { self.captureAngle() }
    let hears = audio && AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
    let directory = Self.directory
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let file = directory.appendingPathComponent("VID_\(Self.fileStamp(Date())).mov")
    return await withCheckedContinuation { continuation in
      queue.async { [self] in
        guard let movie = movieOutput, facing != nil, captureSession.isRunning, recording == nil, !movie.isRecording else {
          continuation.resume(returning: false)
          return
        }
        captureSession.beginConfiguration()
        if hears, audioInput == nil, let mic = AVCaptureDevice.default(for: .audio),
          let input = try? AVCaptureDeviceInput(device: mic), captureSession.canAddInput(input)
        {
          captureSession.addInput(input)
          audioInput = input
        }
        if !hears, let input = audioInput {
          captureSession.removeInput(input)
          audioInput = nil
        }
        captureSession.commitConfiguration()
        if let connection = movie.connection(with: .video), connection.isVideoRotationAngleSupported(angle) {
          connection.videoRotationAngle = angle
        }
        let take = CameraMovieRecording()
        recording = take
        movie.startRecording(to: file, recordingDelegate: take)
        continuation.resume(returning: true)
      }
    }
  }

  /// Stops the recording: the video's URL, file name, size in bytes, MIME type and length in seconds; empty when nothing was written.
  func stopRecording() async throws -> [String] {
    let take: CameraMovieRecording? = await withCheckedContinuation { continuation in
      queue.async { [self] in
        let take = recording
        recording = nil
        if take != nil, let movie = movieOutput, movie.isRecording { movie.stopRecording() }
        continuation.resume(returning: take)
      }
    }
    guard let take, let file = await take.finished() else { return [] }
    let size = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int) ?? 0
    if size <= 0 { return [] }
    var seconds = 0.0
    if let length = try? await AVURLAsset(url: file).load(.duration) {
      let value = CMTimeGetSeconds(length)
      if value.isFinite { seconds = value }
    }
    return [file.absoluteString, file.lastPathComponent, String(size), "video/quicktime", String(seconds)]
  }
}

/// A capture device handed to the main actor (the rotation coordinator reads it there).
private struct CameraDeviceRef: @unchecked Sendable {
  let device: AVCaptureDevice
}

/// One photo's delegate: the photo's bytes, or the error, once.
private final class CameraPhotoCapture: NSObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
  private let continuation: CheckedContinuation<Data, any Error>
  private let done: @Sendable (ObjectIdentifier) -> Void

  init(continuation: CheckedContinuation<Data, any Error>, done: @escaping @Sendable (ObjectIdentifier) -> Void) {
    self.continuation = continuation
    self.done = done
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: (any Error)?) {
    if let error {
      continuation.resume(throwing: error)
    } else if let data = photo.fileDataRepresentation() {
      continuation.resume(returning: data)
    } else {
      continuation.resume(throwing: CameraError(message: "the photo has no data"))
    }
    done(ObjectIdentifier(self))
  }
}

/// One recording's delegate: its file once AVFoundation has finished writing it (none when it failed), whenever it is asked.
private final class CameraMovieRecording: NSObject, AVCaptureFileOutputRecordingDelegate, @unchecked Sendable {
  private struct State {
    var ended = false
    var file: Foundation.URL?
    var waiters: [CheckedContinuation<Foundation.URL?, Never>] = []
  }

  private let state = Locked(State())

  func finished() async -> Foundation.URL? {
    await withCheckedContinuation { continuation in
      let ready = state.withLock { s -> (Bool, Foundation.URL?) in
        if s.ended { return (true, s.file) }
        s.waiters.append(continuation)
        return (false, nil)
      }
      if ready.0 { continuation.resume(returning: ready.1) }
    }
  }

  func fileOutput(
    _ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: Foundation.URL, from connections: [AVCaptureConnection],
    error: (any Error)?
  ) {
    // A recording stopped by a limit or an interruption still finished its file: the error says so.
    let finished = error == nil
      || ((error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool) == true
    let file = finished && FileManager.default.fileExists(atPath: outputFileURL.path) ? outputFileURL : nil
    let waiters = state.withLock { s -> [CheckedContinuation<Foundation.URL?, Never>] in
      s.ended = true
      s.file = file
      defer { s.waiters = [] }
      return s.waiters
    }
    for waiter in waiters { waiter.resume(returning: file) }
  }
}
#else
/// The runtime's camera: none on this platform (`capture` gives none, the preview says `.unavailable`).
public final class CameraSession: @unchecked Sendable {
  init() {}

  /// The program's values for the camera: there is none here, so `onState` hears `.unavailable`.
  public func update(
    facing: CameraFacing,
    flash: CameraFlash,
    torch: Bool,
    zoom: Double,
    onState: @escaping @MainActor @Sendable (CameraState) -> Void
  ) {
    _ = (facing, flash, torch, zoom)
    Task { @MainActor in onState(.unavailable) }
  }

  public func stopPreview() {}

  func capture() async throws -> [String] { [] }

  func startRecording(audio: Bool) async throws -> Bool {
    _ = audio
    return false
  }

  func stopRecording() async throws -> [String] { [] }
}
#endif

// MARK: - FileData (Documents.bloom)

/// A file read into the text a request carries it in: the picked or captured file as a `data:` URL.
public enum FileData {
  /// The file at `url` (a `PickedDocument`'s, a `CapturedPhoto`'s) as a `data:` URL (`data:image/jpeg;base64,…`), none when it cannot be read.
  ///
  /// `maxSide` is for an image: one longer than that (its longer side, in pixels) is scaled down to it, turned upright by its
  /// orientation and written as a JPEG at `quality` (0 to 1); 0 leaves the file as it is, whatever it is.
  public static func dataURL(of url: BloomURL, mimeType: String? = nil, maxSide: Int = 0, quality: Double = 0.85) async -> String? {
    guard let bytes = try? await ImageManipulator.bytes(of: url) else { return nil }
    let given = mimeType ?? ""
    let type = given.isEmpty ? sniffedType(bytes) : given
    if maxSide > 0, type.hasPrefix("image/"),
      let resized = downscaled(bytes, maxSide: maxSide, quality: Double(min(100, max(1, Int(quality * 100)))) / 100)
    {
      return encoded(resized, mimeType: "image/jpeg")
    }
    return encoded(bytes, mimeType: type)
  }

  /// `data:<type>;base64,<bytes>`.
  static func encoded(_ bytes: Data, mimeType: String) -> String {
    "data:\(mimeType);base64,\(bytes.base64EncodedString())"
  }

  /// The type of a file nobody named (a `file:` URL has none): an image by its first bytes, else the file's own bytes.
  static func sniffedType(_ bytes: Data) -> String {
    let head = [UInt8](bytes.prefix(12))
    func starts(_ prefix: [UInt8]) -> Bool { head.count >= prefix.count && Array(head[0..<prefix.count]) == prefix }
    if starts([0xFF, 0xD8, 0xFF]) { return "image/jpeg" }
    if starts([0x89, 0x50, 0x4E, 0x47]) { return "image/png" }
    if starts([0x47, 0x49, 0x46, 0x38]) { return "image/gif" }
    if starts([0x52, 0x49, 0x46, 0x46]), head.count >= 12, String(decoding: head[8..<12], as: UTF8.self) == "WEBP" { return "image/webp" }
    return "application/octet-stream"
  }

  #if canImport(CoreGraphics) && canImport(ImageIO)
  /// `bytes` scaled so that its longer side is `maxSide` and upright, as a JPEG; none when it is no longer than that and already
  /// upright, or is not an image.
  static func downscaled(_ bytes: Data, maxSide: Int, quality: Double) -> Data? {
    guard let source = CGImageSourceCreateWithData(bytes as CFData, nil),
      let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int,
      width > 0, height > 0
    else { return nil }
    let orientation = props[kCGImagePropertyOrientation] as? UInt32 ?? 1
    let longest = max(width, height)
    if longest <= maxSide && orientation <= 1 { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: min(longest, maxSide),
      kCGImageSourceShouldCacheImmediately: true,
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return try? ImageManipulator.encode(image, format: .jpeg, quality: quality)
  }
  #else
  static func downscaled(_ bytes: Data, maxSide: Int, quality: Double) -> Data? { nil }
  #endif
}
