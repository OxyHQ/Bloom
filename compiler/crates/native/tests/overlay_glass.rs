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

/// One glass on Android as on the web (ADR 0015): the body is what is behind blurred, faced and veiled, the edge a rim one point wide; no lens
/// bends what is behind and no glow spreads inward from the rim (the web's `.bl-glass` draws neither), and a menu is blurred as every glass is.
#[test]
fn the_glass_is_the_webs_and_bends_nothing() {
    let shader = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassShaders.kt");
    let material = &shader[shader.find("const val GlassMaterialShader").expect("the material's shader")..];
    let material = &material[..material.find("const val GlassPortalShader").unwrap_or(material.len())];
    for gone in ["glassDisplacement", "lensHeight", "outerHeight", "diffuse"] {
        assert!(!material.contains(gone), "the glass's shader draws no `{gone}`");
    }
    let menu = read("../../../runtime/android/so/oxy/bloom/ui/GlassMenu.kt");
    assert!(menu.contains("blur = GlassTokens.BlurDp,"), "a menu's glass is blurred as every glass is");
    let tokens = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassTokens.generated.kt");
    assert!(!tokens.contains("MenuBlurDp"), "there is no menu blur of its own");
}

/// Every floating panel is the overlay's glass, and a modal's panel reads the window through its scrim, as the web's panel reads the page
/// through `.bl-backdrop`: a sheet, a dialog (`Dialog` is a sheet on a phone) and `confirm`/`alert`'s card.
#[test]
fn every_floating_panel_is_overlay_glass_over_its_scrim() {
    for (file, call) in [
        ("Sheets.kt", "bloomSheetGlass(presenter, cornerRadius, detached, backdropProgress)"),
        ("DialogHost.kt", "bloomSheetGlass(presenter, CARD_RADIUS, true, { fade.value })"),
        ("Popover.kt", "bloomSheetGlass(presenter, POPOVER_CORNER, true)"),
        ("AnchoredMenu.kt", "bloomSheetGlass(presenter, AnchoredMenuGeometry.corner, true)"),
    ] {
        let source = read(&format!("../../../runtime/android/so/oxy/bloom/ui/{file}"));
        assert!(source.contains(call), "{file}'s panel is the overlay's glass ({call})");
    }
    let host = read("../../../runtime/android/so/oxy/bloom/ui/DialogHost.kt");
    assert!(!host.contains("bloomMaterial("), "the dialog's card is glass, not a solid surface");
    let renderer = read("../../../runtime/android/so/oxy/bloom/glassmenu/render/GlassRenderer.kt");
    assert!(
        renderer.contains("GlassTokens.ScrimAlpha * scrim")
            && renderer.contains("GlassTokens.ScrimSaturation"),
        "the renderer lays the scrim over what a panel samples"
    );
    let picker = read("../../../runtime/android/so/oxy/bloom/ui/DatePicker.kt");
    assert!(
        !picker.contains(".width(MONTH_PANEL_WIDTH)\n      .bloomMaterial"),
        "the month stands on the sheet's glass"
    );
}
