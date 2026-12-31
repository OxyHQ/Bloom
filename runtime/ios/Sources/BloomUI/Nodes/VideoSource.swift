// `Video(url: "https://…")`: a video by its address as text (an upload's local file, a post's media), as Android and the web take it.
// An address that does not parse plays nothing.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

enum PackedVideo {
  static func source(_ url: BloomURL, in bundle: Bundle = .main) -> String {
    guard url.scheme == "resource", url.host.isEmpty, url.pathComponents.count == 1,
      url.lastPathComponent.hasSuffix(".mp4"), !url.lastPathComponent.contains("/"),
      let local = bundle.url(forResource: url.lastPathComponent, withExtension: nil)
    else { return url.absoluteString }
    return local.absoluteString
  }
}

extension Video {
  public func poster(_ url: String) -> Video {
    poster(BloomURL(string: PackedImage.url(url)?.absoluteString ?? url))
  }

  public init(url: String) {
    self.init(url: BloomURL(string: url) ?? BloomURL(string: "about:blank")!)
  }
}
#endif
