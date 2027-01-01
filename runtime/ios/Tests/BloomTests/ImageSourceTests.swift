import Testing
import Bloom

@Suite struct ImageSourceTests {
  @Test func aPictureHasTheSameSourceFromBytesOrAnAPIField() {
    let source = imageSource(bytes: [255, 216, 255, 224], mimeType: "image/jpeg")
    #expect(source == "data:image/jpeg;base64,/9j/4A==")
    #expect(source == imageSource(base64: "/9j/4A==", mimeType: "image/jpeg"))
    #expect(imageSource(bytes: [], mimeType: "image/png") == "data:image/png;base64,")
  }
}
