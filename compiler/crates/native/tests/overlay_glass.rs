//! A floating panel on Android (a menu, a dialog, a sheet, a popover, an anchored menu) is Bloom's one glass at the overlay's veil
//! (`spec.glass.overlay`, the web's `--glass-overlay-veil`): more opaque than a bar's islands, so what it holds reads over busy content.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

fn value(tokens: &str, name: &str) -> f64 {
    let at = tokens.find(&format!("const val {name} = ")).unwrap_or_else(|| panic!("GlassTokens.{name}"));
    tokens[at..]
        .split('=')
        .nth(1)
        .unwrap()
        .trim()
        .split(|c: char| c == 'f' || c.is_whitespace())
        .next()
        .unwrap()
        .parse()
        .unwrap()
}

#[test]
fn a_floating_panel_is_veiled_more_than_an_island() {
    let tokens = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt");
    for (overlay, island) in [("OverlayVeilLight", "VeilLight"), ("OverlayVeilDark", "VeilDark")] {
        let (o, i) = (value(&tokens, overlay), value(&tokens, island));
        assert!(o > i && o < 1.0, "{overlay} ({o}) is above {island} ({i}) and still glass");
    }
    let menu = read("../../../runtime/android/so/oxy/bloom/ui/GlassMenu.kt");
    assert!(
        menu.contains(
            "tintOpacity = if (dark) GlassTokens.OverlayVeilDark else GlassTokens.OverlayVeilLight"
        ),
        "the menu reads the overlay's veil"
    );
    let material = read("../../../runtime/android/so/oxy/bloom/ui/Material.kt");
    assert!(
        material.contains("rememberLensTrigger(GlassValue.regular, overlay = true)"),
        "a dialog's, sheet's and popover's glass reads it"
    );
}
