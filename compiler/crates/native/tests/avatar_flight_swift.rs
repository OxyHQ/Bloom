//! `AvatarFlight.bloom` on the SwiftUI backend: an `AvatarAnchor`'s avatar is its content (a std view whose content is a view,
//! `STD_CHILD_VIEWS`), drawn where it is by the runtime's `AvatarAnchor` (`BloomUI/Nodes/AvatarFlight.swift`); SwiftUI flies nothing yet.

#[test]
fn swift_draws_the_anchors_their_avatars() {
    let root = std::env::temp_dir().join(format!("bloom-native-avatar-flight-swift-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Chat");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Chat\",\n  platforms: [.iOS(17)],\n  targets: [.module(\"Chat\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Chat.bloom"),
        "public struct Chat: View {\n  @State private var flights = AvatarFlights()\n  var body: some View {\n    ZStack {\n      AvatarAnchor(flights: flights, key: \"participants\") { Text(\"P\") }\n      AvatarFlightLayer(flights: flights)\n    }\n    .task { _ = await flights.launch([AvatarFlightSpec(key: \"lead\", from: \"a\", to: \"participants\")]) }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::swift::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    let swift: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(swift.contains("AvatarAnchor(flights: flights, key: \"participants\") {"), "{swift}");
    assert!(swift.contains("AvatarFlightLayer(flights: flights)"), "{swift}");
    assert!(swift.contains("AvatarFlightSpec(key: \"lead\", from: \"a\", to: \"participants\")"), "{swift}");
}
