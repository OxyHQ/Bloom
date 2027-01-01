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
        surface.contains("ScreenLensPlacement(source, chrome = false)")
            && surface.contains("PageLens(density, context)"),
        "the content's glass is the one glass over the content's one recording, under the chrome: no toolbar fill in its sample"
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
    assert!(
        placement.contains("owner.rootView !== view.rootView) return null"),
        "toolbar glass shares a window with its trigger but never samples across windows"
    );
    assert!(
        lens.contains("LocalContentBackdrop.current?.takeIf { it.view === view }"),
        "the content host still owns only the glass drawn by its own view"
    );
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

/// The content's recording is a node of the glass's own, outside the view tree: when the platform drops it (a fullscreen, a rotation, a
/// trim of the window's resources) the host asks the view to record it again, as the window's glass does, and a configuration change
/// records it anew. It drew the glass with nothing on it: Watch's action row was empty pills.
#[test]
fn a_dropped_recording_of_the_content_is_recorded_again() {
    let material = ui("Material.kt");
    let surface = function(&material, "private class ContentSurface(");
    let missing = surface.find("if (!content.hasDisplayList()) {").expect("the host checks the recording");
    assert!(
        surface[missing..]
            .trim_start_matches("if (!content.hasDisplayList()) {")
            .trim_start()
            .starts_with("record()"),
        "{surface}"
    );
    let lens = function(&material, "private fun Modifier.bloomContentLens(");
    assert!(lens.contains("surface.record = { recordings++ }"), "{lens}");
    assert!(
        lens.contains("recordings.let { }") && lens.contains("configuration.let { }"),
        "the content's draw reads them: {lens}"
    );
}

#[test]
fn scrolling_glass_is_composited_inside_the_same_edge_effect_as_the_scrolling_content() {
    let material = ui("Material.kt");
    let viewport = function(&material, "internal fun ScrollGlassViewport(");
    let effect = viewport.find("modifier.overscroll(effect)").expect("one visual stretch");
    let content = viewport.find("content(Modifier.recordScreenBackdrop(backdrop), events)").unwrap();
    let glass = viewport.find("ContentGlassHost(backdrop, Modifier.matchParentSize())").unwrap();
    assert!(effect < content && content < glass);
    assert!(viewport.contains("effect.withoutVisualEffect()"));
    assert!(viewport.contains("LocalContentBackdrop provides backdrop"));
    assert!(material.contains("overscrollEffect = events"));
    let views = ui("Views.kt");
    assert!(views.contains("viewport.horizontalScroll(state, events)"));
    assert!(views.contains("viewport.pageViewport(page).verticalScroll(state, events)"));
    assert!(views.contains("GlassLazyColumn("));
    assert!(ui("Sheets.kt").contains("verticalScroll(rememberScrollState(), events)"));
}

/// A shared host can outlive an unplaced screen. Read the layer in the host's draw, before using
/// attached coordinates. ChromeGlassLayeringTest exercises pushing and popping a detail.
#[test]
fn a_retained_layer_reveals_its_content_glass_only_while_visible() {
    let material = ui("Material.kt");
    let control = function(&material, "private fun Modifier.bloomContentLens(");
    let host = function(&material, "internal fun ContentGlassHost(");
    assert!(control.contains("rememberUpdatedState(LocalLayerVisible.current)"));
    assert!(control.contains("ContentSurface(source, density, view.context) { visible() }"));
    assert!(host.contains("if (glass.visible()) glass.draw(this, host)"));
}
