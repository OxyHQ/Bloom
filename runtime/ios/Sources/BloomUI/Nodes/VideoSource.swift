// `Video(url: "https://…")`: a video by its address as text (an upload's local file, a post's media), as Android and the web take it.
// An address that does not parse plays nothing.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

extension Video {
  public init(url: String) {
    self.init(url: BloomURL(string: url) ?? BloomURL(string: "about:blank")!)
  }
}
#endif
