//! A highlighted menu row on Android is a translucent layer of the menu's ink over the glass (`spec.glass.state`, the web's
//! `--bl-menu-row-pressed`), never an opaque fill, its corners concentric inside the panel: the panel's radius less the plate's inset.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn the_highlight_is_a_state_layer_of_the_ink() {
    let tokens = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt");
    for name in ["StateHover", "StatePressed"] {
        let at = tokens.find(&format!("const val {name} = ")).unwrap_or_else(|| panic!("GlassTokens.{name}"));
        let value: f64 = tokens[at..]
            .split('=')
            .nth(1)
            .unwrap()
            .trim()
            .split(|c: char| c == 'f' || c.is_whitespace())
            .next()
            .unwrap()
            .parse()
            .unwrap();
        assert!(value > 0.0 && value < 1.0, "{name} is translucent: {value}");
    }
    let content = read("../../../runtime/android/so/oxy/bloom/glassmenu/content/GlassMenuContent.kt");
    assert!(
        content.contains("GlassTokens.StatePressed * alpha * strength"),
        "the plate is the pressed layer"
    );
    assert!(content.contains("ink?.textColor"), "of the menu's ink");
    assert!(
        content.contains("min(plate.height() / 2f, max(0f, panelRadius - Metrics.PlateInsetX * density))"),
        "concentric"
    );
    for gone in ["PlateDark", "PlateLight", "PlateShine", "RadialGradient"] {
        assert!(!content.contains(gone), "{gone} is gone");
    }
}
