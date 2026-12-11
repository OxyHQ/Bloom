//! On Android, as on the web (ADR 0015): a glass in a screen's or a sheet's content blurs what is behind it, from the one glass and the
//! content's one recording (no copy per control), and a solid surface is its fill alone, with no glass rim.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

fn ui(file: &str) -> String {
    read(&format!("../../../runtime/android/so/oxy/bloom/ui/{file}"))
}

/// The body of the Kotlin function starting at `head`, to the next top-level declaration.
fn function<'a>(source: &'a str, head: &str) -> &'a str {
    let at = source.find(head).unwrap_or_else(|| panic!("`{head}`"));
    let rest = &source[at + head.len()..];
    let end = ["\n/**", "\nfun ", "\nprivate ", "\ninternal ", "\n@"]
        .iter()
        .filter_map(|m| rest.find(m))
        .min()
        .unwrap_or(rest.len());
    &rest[..end]
}

#[test]
fn a_glass_in_the_content_is_drawn_by_its_host_over_the_recorded_content() {
    let material = ui("Material.kt");
    let lens = function(&material, "private fun Modifier.bloomLens(");
    assert!(
        lens.contains("LocalContentBackdrop.current")
            && lens.contains("bloomContentLens(content, value, corner)"),
        "a glass in the content takes the content's host"
    );
    let surface = function(&material, "private class ContentSurface(");
    assert!(
        surface.contains("ScreenLensPlacement(source)") && surface.contains("PageLens(density, context)"),
        "the content's glass is the one glass over the content's one recording"
    );
    let chrome = ui("Chrome.kt");
    assert!(
        chrome.contains("LocalContentBackdrop provides backdrop"),
        "a screen's content knows its backdrop"
    );
    assert!(
        chrome.contains("ContentGlassHost(backdrop, Modifier.matchParentSize())"),
        "a screen hosts its content's glass"
    );
    let sheets = ui("Sheets.kt");
    assert!(
        sheets.contains("LocalContentBackdrop provides cardSource"),
        "a sheet's content knows its backdrop"
    );
    assert!(
        sheets.contains("ContentGlassHost(cardSource, Modifier.matchParentSize())"),
        "a sheet hosts its content's glass"
    );
    assert!(sheets.contains("Modifier.recordScreenBackdrop(cardSource)"), "a sheet records its content once");
    let placement = function(&material, "private fun rememberScreenLensPlacement(");
    assert!(
        !placement.contains("LocalSheetContent"),
        "a screen's chrome in a sheet samples the sheet's screen, as any chrome does"
    );
    assert!(placement.contains("it.view === view"), "chrome samples only the screen of its own window");
}

#[test]
fn a_solid_surface_is_its_fill_without_a_rim() {
    let material = ui("Material.kt");
    let solid = function(&material, "fun Modifier.bloomMaterial(");
    for gone in ["PageLens", "lens.draw", "rim", "sheen", "GlassTriggerConfigRecord", "compositeOver"] {
        assert!(!solid.contains(gone), "bloomMaterial draws no `{gone}`: a solid surface is its fill");
    }
    assert!(solid.contains(".background(fill ?: Colors.surface, shape)"), "a solid surface paints its fill");
    for file in ["Card.kt", "Toast.kt"] {
        let source = ui(file);
        assert!(
            !source.contains("rim =") && !source.contains("sheen ="),
            "{file} asks for no glass light on a solid surface"
        );
    }
}
