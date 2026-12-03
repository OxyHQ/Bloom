// BloomUI on SwiftUI. Apple platforms only: on Linux this module is empty.
#if canImport(SwiftUI)
import SwiftUI

/// An embedded native view keeps its identity and layout.
public func Embed<Content: View>(_ content: Content) -> Content { content }
#endif
