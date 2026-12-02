//! The kotlin-compose backend's `AvatarGroup`: what it does not draw yet is reported, by name.

/// An avatar group's cluster layouts, a press on a member and its hover card are not drawn on
/// Kotlin yet, nor members that are not one of the app's structs: each is a problem naming it.
#[test]
fn an_avatar_group_reports_what_it_does_not_draw() {
    let root = std::env::temp_dir().join(format!("bloom-native-avatars-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Faces");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.android(26)],\n  targets: [.module(\"Faces\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Faces.bloom"),
        "public struct Face {\n  public var id: String\n}\n\npublic struct Faces: View {\n  let faces: [Face]\n  let names: [String]\n  var body: some View {\n    VStack {\n      AvatarGroup(faces).layout(.cluster)\n      AvatarGroup(faces).onPressItem { item, index in print(index) }\n      AvatarGroup(names)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    let messages: Vec<&str> = problems.iter().map(|p| p.message.as_str()).collect();
    assert_eq!(
        messages,
        [
            "kotlin-compose: AvatarGroup's cluster and conversation layouts is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's `.onPressItem` is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's members other than a list of the app's structs is not supported by this backend yet",
        ],
    );
}
