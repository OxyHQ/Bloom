// BloomUI: `CameraPreview(camera:)` (Camera.bloom), the live preview of a `CameraController`, filling its frame cropped.
//
//     CameraPreview(camera: camera).corner(.xl).clipped()
//
// An `AVCaptureVideoPreviewLayer` (`.resizeAspectFill`, as Android's `FILL_CENTER`) in a UIKit view, showing the controller's
// capture session. Each time it draws it hands the controller's facing, flash, torch and zoom to the session (`CameraSession.update`),
// which opens the camera, and it writes the session's state back to `camera.state`. When a permission request ends it looks again
// (a camera just allowed starts). Leaving the screen stops the camera, as Android's preview stops with its lifecycle. It takes the
// container's corners (`.corner`, `.clipped`). On macOS it draws nothing.
#if canImport(SwiftUI)
import Foundation
import SwiftUI
import Bloom
#if os(iOS) && canImport(AVFoundation) && canImport(UIKit)
import AVFoundation
import Combine
import UIKit
#endif

/// The live preview of a `CameraController`, filling its frame cropped.
public struct CameraPreview: View {
  public let camera: CameraController
  /// Bumped when a permission request ends: the session looks at the permission again.
  @State private var permissionLook = 0

  public init(camera: CameraController) {
    self.camera = camera
  }

  public var body: some View {
    #if os(iOS) && canImport(AVFoundation) && canImport(UIKit)
    let camera = self.camera
    CameraPreviewLayerView(
      session: camera.session,
      facing: camera.facing,
      flash: camera.flash,
      torch: camera.torch,
      zoom: camera.zoom,
      look: permissionLook,
      onState: { state in
        if camera.state != state { camera.state = state }
      }
    )
    .onReceive(NotificationCenter.default.publisher(for: .bloomPermissionsChanged).receive(on: RunLoop.main)) { _ in
      permissionLook += 1
    }
    #else
    Color.clear
    #endif
  }
}

#if os(iOS) && canImport(AVFoundation) && canImport(UIKit)
/// The preview's layer in a UIKit view: made once, handed the program's values on each update, stopped when it leaves.
private struct CameraPreviewLayerView: UIViewRepresentable {
  let session: CameraSession
  let facing: CameraFacing
  let flash: CameraFlash
  let torch: Bool
  let zoom: Double
  let look: Int
  let onState: @MainActor @Sendable (CameraState) -> Void

  final class LayerView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    var session: CameraSession?
  }

  func makeUIView(context: Context) -> LayerView {
    let view = LayerView()
    view.backgroundColor = .clear
    view.clipsToBounds = true
    view.previewLayer.videoGravity = .resizeAspectFill
    view.session = session
    session.attachPreview(view.previewLayer)
    return view
  }

  func updateUIView(_ view: LayerView, context: Context) {
    _ = look
    if view.session !== session {
      view.session?.stopPreview()
      view.session = session
      session.attachPreview(view.previewLayer)
    }
    session.update(facing: facing, flash: flash, torch: torch, zoom: zoom, onState: onState)
  }

  static func dismantleUIView(_ view: LayerView, coordinator: ()) {
    view.session?.stopPreview()
    view.session = nil
  }
}
#endif
#endif
