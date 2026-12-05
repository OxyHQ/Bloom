//! The runtime's glyph set (`runtime/android/so/oxy/bloom/ui/Icons.kt`) is what
//! `scripts/icons.py` writes from `scripts/glyphs/` (one file per glyph) and Bloom's icon
//! sources: a glyph file added without regenerating, or a hand edit of Icons.kt, fails here.

use std::path::Path;
use std::process::Command;

#[test]
fn icons_kt_is_what_icons_py_writes() {
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts/icons.py");
    let out = Command::new("python3").arg(&script).arg("--check").output().unwrap_or_else(|e| {
        panic!("python3 runs {} (it is needed to check Icons.kt): {e}", script.display())
    });
    assert!(
        out.status.success(),
        "Icons.kt is stale: run `python3 crates/native/scripts/icons.py` and commit it.\n{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
}

/// The glyphs Gemies' menu draws (the web sidebar's rows and its catalog button) exist on Android: each one was
/// `Unresolved reference` in the generated Kotlin and drew the home glyph by name.
#[test]
fn the_menus_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in [
        "plug",
        "store2",
        "shield",
        "fileText",
        "customerService",
        "loginBox",
        "menu",
        "smartphone",
        "gift",
        "folder",
        "folderOpen",
        "settings4",
    ] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
    }
}

/// The glyphs of Gemies' message actions (copy, the empty circle of a message that can be selected, and the web's reply arrow)
/// exist on Android: `Icon(.fileCopy)` and `Icon(.checkboxBlankCircle)` were `Unresolved reference` in the generated Kotlin.
#[test]
fn the_message_actions_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in ["fileCopy", "checkboxBlankCircle", "replyLine"] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
        assert!(icons.contains(&format!("\"{name}\" -> {name} to {name}")), "{name} is not in Icons.named");
    }
}

/// The glyphs of Gemies' camera panel (flip the camera, the torch) exist on Android: the panel drew `repeat2` and `lightbulb` in their place.
#[test]
fn the_camera_panel_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in ["cameraSwitch", "flashlight"] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
        assert!(icons.contains(&format!("\"{name}\" -> {name} to {name}")), "{name} is not in Icons.named");
    }
}

/// The glyphs of a gemie's chat toolbar (ChatGPT's call button and the vertical "more"): the outlined handset, which is Remix's `phone-line`
/// (`phoneFill` stays the end-call handset), and the vertical three dots, Remix's `more-2-line` under the name `moreVertical`.
#[test]
fn the_chat_toolbar_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for (name, component) in [("phone", "RiPhoneLine"), ("moreVertical", "RiMore2Line"), ("phoneFill", "RiPhoneFill"), ("more", "RiMoreLine")] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
        assert!(icons.contains(&format!("/** `.{name}`: {component}. */")), "{name} is not {component}");
    }
    assert!(icons.contains("\"phone\" -> phone to phoneFill"), "a tab named phone is selected as the filled handset");
    assert!(icons.contains("\"moreVertical\" -> moreVertical to moreVertical"));
}

/// `Icon(.phone)` and `Icon(.moreVertical)` draw their own glyphs on Android: neither was a name of the set (`.moreVertical` has no Remix
/// component of that name, so it is an alias of `more-2`), and the DOM imports the same Remix components.
#[test]
fn the_chat_toolbar_glyphs_are_named_in_a_program() {
    let root = std::env::temp_dir().join(format!("bloom-native-toolbar-glyphs-{}", std::process::id()));
    let module = root.join("Sources/Glyphs");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Glyphs\",\n  platforms: [.android(26)],\n  targets: [.module(\"Glyphs\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Glyphs.bloom"),
        "public struct Bar: View {\n  public var body: some View {\n    HStack {\n      Icon(.phone)\n      Icon(.moreVertical)\n    }\n  }\n}\n",
    )
    .expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.as_str()).collect();
    assert!(text.contains("Icons.phone"), "{text}");
    assert!(text.contains("Icons.moreVertical"), "{text}");
}
