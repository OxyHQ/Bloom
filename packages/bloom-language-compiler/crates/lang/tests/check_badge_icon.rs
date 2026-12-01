//! A badge's `.icon(…)` named by its glyph (`.icon(.group)`), as `Icon(.group)` names one.

use bloom_lang::{Options, compile};

const PROFILE_BADGES: &str = r#"public struct Badges: View {
  var body: some View {
    VStack {
      Badge("Community").size("label-small").style(.subtle).icon(.group)
      Badge("In memoriam").size("label-small").style(.subtle).icon(.flower)
    }
  }
}
"#;

/// Mention's profile badges (native-screens-profile-6): `.group` where Badge's `icon`
/// (an `IconComponent`) goes is Bloom's `RiGroupLine`, imported as a written icon is, not B0212
/// ("which type's case is `.group`?"). A name outside the set is B0502.
#[test]
fn a_badge_icon_is_a_glyph_by_its_name() {
    let dir = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("check_badge_icon");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("Badges.bloom");
    let out = compile(PROFILE_BADGES, &path.to_string_lossy(), &Options::default());
    let rendered: Vec<String> = out.diagnostics.iter().map(|d| format!("{} {}", d.code, d.message)).collect();
    assert!(out.diagnostics.is_empty(), "{rendered:?}");
    for glyph in ["RiGroupLine", "RiFlowerLine"] {
        assert!(
            out.code.contains(&format!("import {{ {glyph} }} from \"@oxy.so/bloom/icons/{glyph}\";")),
            "{}",
            out.code
        );
    }
    let bad = PROFILE_BADGES.replace(".icon(.group)", ".icon(.noSuchGlyphAnywhere)");
    let out = compile(&bad, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.iter().any(|d| d.code == "B0502"), "{:?}", out.diagnostics.len());
}
