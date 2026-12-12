//! The runtime's glyph set (`runtime/android/so/oxy/bloom/ui/Icons.kt`) holds the glyphs the apps draw.

use std::path::Path;

/// Icons.kt and the SwiftUI runtime's `Glyphs.generated.swift` are what `scripts/icons.py` writes from Bloom's glyph set
/// (`runtime/web/src/glyphs.generated.ts`): a glyph added to the set and not regenerated, or a hand edit, fails here.
#[test]
fn the_native_glyphs_are_what_icons_py_writes() {
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("scripts/icons.py");
    for flags in [&["--check"][..], &["--check", "--swift"][..]] {
        let output = std::process::Command::new("python3")
            .arg(&script)
            .args(flags)
            .output()
            .expect("python3 runs icons.py");
        assert!(
            output.status.success(),
            "icons.py {flags:?}: {}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

/// The glyphs Gemies' menu draws (the web sidebar's rows and its catalog button) exist on Android: each one was
/// `Unresolved reference` in the generated Kotlin and drew the home glyph by name.
#[test]
fn the_menus_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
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
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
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
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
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
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for (name, component) in [
        ("phone", "RiPhoneLine"),
        ("moreVertical", "RiMore2Line"),
        ("phoneFill", "RiPhoneFill"),
        ("more", "RiMoreLine"),
    ] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
        assert!(icons.contains(&format!("/** `.{name}`: {component}. */")), "{name} is not {component}");
    }
    assert!(
        icons.contains("\"phone\" -> phone to phoneFill"),
        "a tab named phone is selected as the filled handset"
    );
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

/// Every tab icon of the set that has a filled form in Bloom's glyph set selects as it: the bar swaps a tab's outline for the fill when
/// it comes to the front (ChatGPT's does, for all three of its tabs), so a glyph with a Remix `Fill` twin must not map to itself. The few
/// that do are controls, not tabs (a plus, a check, a chevron, a cross, a microphone), where an outline is the right selected form too.
#[test]
fn every_tab_glyph_with_a_filled_twin_selects_as_it() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let icons = std::fs::read_to_string(root.join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"))
        .expect("Icons.kt");
    // Bloom's glyph set as the DOM runtime holds it: one export per glyph (`RiHome4Fill`).
    let glyphs = std::fs::read_to_string(root.join("../../../runtime/web/src/glyphs.generated.ts"))
        .expect("glyphs.generated.ts");
    let controls = ["add", "arrowDownS", "check", "closeCircle", "mic2", "micOff", "verifiedBadgeLine"];
    let mut plain = Vec::new();
    for line in icons.lines() {
        let Some(rest) = line.trim_start().strip_prefix('"') else { continue };
        let Some((name, mapping)) = rest.split_once("\" -> ") else { continue };
        let Some((line_form, fill_form)) = mapping.split_once(" to ") else { continue };
        if name.ends_with("Fill") || line_form != fill_form || controls.contains(&name) {
            continue;
        }
        let base: String = name
            .strip_suffix("Line")
            .unwrap_or(name)
            .chars()
            .enumerate()
            .map(|(i, c)| if i == 0 { c.to_ascii_uppercase() } else { c })
            .collect();
        if glyphs.contains(&format!("export const Ri{base}Fill = ")) {
            plain.push(name.to_string());
        }
    }
    assert!(plain.is_empty(), "these tab glyphs have a filled twin and select as their outline: {plain:?}");
    // The ones a tab bar draws: the sparkle, the robot, the bell, the house and a chat each select as their fill.
    for pair in [
        "sparkling\" -> sparkling to sparklingFill",
        "robot2\" -> robot2 to robot2Fill",
        "notification3\" -> notification3 to notification3Fill",
        "home\" -> home to homeFill",
        "chat3\" -> chat3 to chat3Fill",
        "user\" -> user to userFill",
    ] {
        assert!(icons.contains(pair), "{pair}");
    }
}

/// Mention's profile draws `Icon(.film)` for the empty poster of a video cell: it was `Unresolved reference 'film'` in the
/// generated Kotlin. The glyph is in the set, and a program that draws it names it as the set does.
#[test]
fn the_film_glyph_is_in_the_set_and_drawn() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    let line =
        icons.lines().find(|l| l.trim_start().starts_with("val film ")).expect("film is not in Icons.kt");
    assert!(!line.contains("listOf()"), "film has no path in Icons.kt");
    assert!(icons.contains("\"film\" -> film to film"), "film is not in Icons.named");

    let root = std::env::temp_dir().join(format!("bloom-native-film-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Cells");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Cells\",\n  platforms: [.android(26)],\n  targets: [.module(\"Cells\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Cells.bloom"),
        "public struct EmptyVideo: View {\n  var body: some View {\n    ZStack { Icon(.film).size(.lg).foregroundStyle(.muted) }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Icons.film"), "{text}");
}

/// The glyphs of the settings lists BloomUI's `SettingsDialog` draws on Android (Mention's and Gemies' pages): each was
/// `Unresolved reference` in the generated Kotlin of a settings list that names it.
#[test]
fn the_settings_lists_glyphs_are_in_the_set() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in [
        "shoppingBag3",
        "earth",
        "palette",
        "accessibility",
        "listUnordered",
        "heart",
        "settings6",
        "bankCard",
        "dashboard",
        "database2",
        "lightbulbFlash",
        "terminalBox",
        "computer",
    ] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
    }
}

/// Every glyph of the set (`glyphs.generated.ts`, what the web and SwiftUI draw) is on Android under every name the language
/// gives it: its stem and its full name for a Remix glyph (`playList`, `playListLine`, `skipBackFill`), its own name for one of
/// Bloom's. Android's set was a curated list once, and each glyph an app named that the list lacked was an `Unresolved reference`
/// in the generated Kotlin (Watch's `playList`, `shuffle`, `skipBackFill`, …): it cannot drift from the set again.
#[test]
fn every_glyph_of_the_set_is_on_android_by_every_name() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"));
    let icons = std::fs::read_to_string(root.join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"))
        .expect("Icons.kt");
    let glyphs = std::fs::read_to_string(root.join("../../../runtime/web/src/glyphs.generated.ts"))
        .expect("glyphs.generated.ts");
    let lower_first = |s: &str| {
        let mut c = s.chars();
        c.next().map(|f| f.to_ascii_lowercase().to_string() + c.as_str()).unwrap_or_default()
    };
    let mut missing = Vec::new();
    let mut count = 0;
    for line in glyphs.lines() {
        let Some(rest) = line.strip_prefix("export const ") else { continue };
        let Some((component, _)) = rest.split_once(" = ") else { continue };
        let names: Vec<String> = if let Some(body) = component.strip_prefix("Ri") {
            match body.strip_suffix("Line") {
                Some(stem) => vec![lower_first(stem), lower_first(body)],
                None => vec![lower_first(body)],
            }
        } else if let Some(own) = component.strip_suffix("Icon") {
            vec![lower_first(own)]
        } else {
            continue;
        };
        for name in names {
            count += 1;
            if !icons.contains(&format!("\n  val {name} ")) && !icons.contains(&format!("\n  val {name}: ")) {
                missing.push(name);
            }
        }
    }
    assert!(count > 500, "the set was not read: {count} names");
    assert!(missing.is_empty(), "glyphs of the set missing on Android (run scripts/icons.py): {missing:?}");
}

/// Mention's Live Rooms glyph (`Icon(.liveRoom)`, its fill `.liveRoomFill`) is on Android under its name, a tab named `liveRoom` selects as
/// the fill, and a program that draws it names it as the set does.
#[test]
fn the_live_room_glyphs_are_in_the_set_and_drawn() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in ["liveRoom", "liveRoomFill"] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
    }
    assert!(
        icons.contains("\"liveRoom\" -> liveRoom to liveRoomFill"),
        "liveRoom does not select as its fill"
    );

    let root = std::env::temp_dir().join(format!("bloom-native-live-room-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rooms");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rooms\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rooms\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Rooms.bloom"),
        "public struct Glyphs: View {\n  var body: some View {\n    HStack {\n      Icon(.liveRoom).size(.lg)\n      Icon(.liveRoomFill).size(.lg)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Icons.liveRoom,") || text.contains("Icons.liveRoom)"), "{text}");
    assert!(text.contains("Icons.liveRoomFill"), "{text}");
}

/// FairCoin's ⊜ (`Icon(.faircoin)`, its fill `.faircoinFill`) is on Android under its name, a tab named `faircoin` selects as the fill,
/// and a program that draws it names it as the set does.
#[test]
fn the_faircoin_glyphs_are_in_the_set_and_drawn() {
    let icons = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Icons.kt"),
    )
    .expect("Icons.kt");
    for name in ["faircoin", "faircoinFill"] {
        let line = icons
            .lines()
            .find(|l| l.trim_start().starts_with(&format!("val {name} ")))
            .unwrap_or_else(|| panic!("{name} is not in Icons.kt"));
        assert!(!line.contains("listOf()"), "{name} has no path in Icons.kt");
    }
    assert!(
        icons.contains("\"faircoin\" -> faircoin to faircoinFill"),
        "faircoin does not select as its fill"
    );

    let root = std::env::temp_dir().join(format!("bloom-native-faircoin-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Coin");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Coin\",\n  platforms: [.android(26)],\n  targets: [.module(\"Coin\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("Coin.bloom"),
        "public struct Glyphs: View {\n  var body: some View {\n    HStack {\n      Icon(.faircoin).size(.lg)\n      Icon(.faircoinFill).size(.lg)\n    }\n  }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| p.message.clone()).collect::<Vec<_>>());
    let text: String = files.iter().map(|f| f.text.clone()).collect();
    assert!(text.contains("Icons.faircoin,") || text.contains("Icons.faircoin)"), "{text}");
    assert!(text.contains("Icons.faircoinFill"), "{text}");
}
