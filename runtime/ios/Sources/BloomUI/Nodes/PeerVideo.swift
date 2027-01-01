#if canImport(SwiftUI)
import SwiftUI

/// A video surface has no stream on a host without a PeerMedia provider.
public struct PeerVideo: View {
  public init(_ track: String) {}
  public var body: some View { Color.clear.accessibilityHidden(true) }
}
#endif
