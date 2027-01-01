/// An in-memory image for BloomUI's data URL loader (ImageSource.bloom).
public func imageSource(bytes: [Int], mimeType: String) -> String {
  imageSource(base64: base64Encoded(bytes), mimeType: mimeType)
}

/// Preserve an API's already-encoded bytes without re-encoding them.
public func imageSource(base64: String, mimeType: String) -> String {
  "data:\(mimeType);base64,\(base64)"
}
