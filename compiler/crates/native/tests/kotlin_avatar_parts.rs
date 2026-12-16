//! `AgentAvatar` built from parts on the Kotlin backend: the parts and the mood are the runtime's arguments, which draws the
//! character live from the avatar catalogue (`AvatarLive.kt`), and only an app that draws such a character packs the catalogue.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-avatar-parts-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Faces");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Faces\",\n  platforms: [.android(26)],\n  targets: [.module(\"Faces\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Faces.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, body: &str) -> String {
    let source = format!(
        "public struct Probe: View {{\n  let preset: String?\n  let spacing: Double?\n  var body: some View {{\n    {body}\n  }}\n}}\n"
    );
    let root = package(tag, &source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    let problems: Vec<String> = problems.into_iter().map(|p| p.message).collect();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

/// Gemies' empty states: the default look, sad.
#[test]
fn a_look_built_from_parts_and_its_mood_are_arguments() {
    let text = emit(
        "sad",
        "AgentAvatar({ shape: \"rounded_cube\", eyes: \"oval\", eyewear: \"none\", accessory: \"none\", accountColor: \"gray\" }).mood(.sad)",
    );
    for part in ["shape = \"rounded_cube\"", "eyes = \"oval\"", "eyewear = \"none\"", "mood = AvatarMood.sad"]
    {
        assert!(text.contains(part), "{part}: {text}");
    }
}

/// GemieMark: a preset that may be none, and the eyes' spacing.
#[test]
fn an_optional_preset_and_the_eye_spacing_pass_through() {
    let text = emit("mark", "AgentAvatar({ preset: preset, eyeSpacing: spacing })");
    assert!(text.contains("preset = preset"), "{text}");
    assert!(text.contains("eyeSpacing = (spacing)?.toDouble()"), "{text}");
}

/// The catalogue (`bloom/avatar-parts/catalog.bac`, about 2 MiB deflated) is packed by an app that draws a character built from its
/// parts or in a mood, and by no other: a preset's baked frames are enough for one that draws presets only.
#[test]
fn only_an_app_that_draws_a_character_of_its_own_packs_the_catalogue() {
    let cases = [
        (
            "parts",
            "AgentAvatar({ shape: \"heart\", eyes: \"oval\", eyewear: \"none\", accessory: \"bow\" }).size(.xl)",
            true,
        ),
        ("spacing", "AgentAvatar({ preset: preset, eyeSpacing: spacing })", true),
        ("mood", "AgentAvatar({ preset: \"gus\" })\n      .portrait()\n      .mood(.sad)", true),
        ("preset", "AgentAvatar({ preset: \"gus\", accessory: \"crown\" }).size(.xl).portrait()", false),
    ];
    for (tag, body, packs) in cases {
        let source = format!(
            "public struct Probe: View {{\n  let preset: String?\n  let spacing: Double?\n  var body: some View {{\n    {body}\n  }}\n}}\n"
        );
        let root = package(&format!("pack-{tag}"), &source);
        let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
        let out = root.join("out");
        bloom_native::android::write_app_project(&out, &program, "so.example.faces", 26).expect("project");
        let catalogue = out.join("app/src/main/assets/bloom/avatar-parts/catalog.bac");
        let packed = std::fs::read(&catalogue).ok();
        let presets = out.join("app/src/main/assets/bloom/avatars/gus.still.bav").exists();
        let _ = std::fs::remove_dir_all(&root);
        assert_eq!(packed.is_some(), packs, "{tag}: the catalogue packed");
        assert!(presets, "{tag}: the presets' frames packed");
        if let Some(bytes) = packed {
            assert!(bytes.starts_with(b"BAC1"), "{tag}: a BAC1 catalogue");
        }
    }
}
