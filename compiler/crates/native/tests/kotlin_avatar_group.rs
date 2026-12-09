//! The kotlin-compose backend's `AvatarGroup` and `AgentAvatar`: what it does not draw yet is reported, by name.

fn problems_of(source: &str) -> Vec<String> {
    let root =
        std::env::temp_dir().join(format!("bloom-native-avatars-{}-{}", std::process::id(), source.len()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Faces");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.android(26)],\n  targets: [.module(\"Faces\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Faces.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (_, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    problems.into_iter().map(|p| p.message).collect()
}

/// An avatar group's cluster layout, a press on a member and its hover card are not drawn on Kotlin yet, nor
/// members that are not one of the app's structs: each is a problem naming it. The conversation layout and `.motion`
/// are drawn.
#[test]
fn an_avatar_group_reports_what_it_does_not_draw() {
    let messages = problems_of(
        "public struct Face {\n  public var id: String\n}\n\npublic struct Faces: View {\n  let faces: [Face]\n  let names: [String]\n  var body: some View {\n    VStack {\n      AvatarGroup(faces).layout(.cluster)\n      AvatarGroup(faces).layout(.conversation).motion(.never)\n      AvatarGroup(faces).onPressItem { item, index in print(index) }\n      AvatarGroup(names)\n    }\n  }\n}\n",
    );
    assert_eq!(
        messages,
        [
            "kotlin-compose: AvatarGroup's cluster layout is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's `.onPressItem` is not supported by this backend yet",
            "kotlin-compose: AvatarGroup's members other than a list of the app's structs is not supported by this backend yet",
        ],
    );
}

/// A character is a preset in a paint and an accessory, its parts and mood (the runtime draws the preset whose look they are), and
/// the keys that play it: an option it does not take is reported.
#[test]
fn an_agent_avatar_reports_what_it_does_not_draw() {
    let messages = problems_of(
        "public struct Mark: View {\n  let preset: String\n  var body: some View {\n    VStack {\n      AgentAvatar({ preset: preset, color: \"violet\", accessory: \"crown\", bodyColor: \"#a25bff\" }, { reactionKey: 1, workingKey: 2, workingCycles: 2 })\n      AgentAvatar({ shape: \"heart\", eyes: \"oval\", eyewear: \"none\", accessory: \"bow\", color: \"pink\" })\n      AgentAvatar({ preset: \"gus\" }).mood(.sad)\n      AgentAvatar({ preset: \"gus\" }, { onReady: 1 })\n    }\n  }\n}\n",
    );
    assert_eq!(
        messages,
        ["kotlin-compose: the agent avatar option `onReady` is not supported by this backend yet"]
    );
}
