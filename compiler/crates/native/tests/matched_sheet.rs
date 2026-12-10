//! The endpoints and dismissal policy of a running Compose presentation.
use std::fs;

const APP: &str = include_str!("../../../fixtures/MatchedSheet/Sources/MatchedSheet/App.bloom");
const MANIFEST: &str = include_str!("../../../fixtures/MatchedSheet/Package.bloom");

fn emit(name: &str, source: &str) -> String {
    let project = std::env::temp_dir().join(format!("bloom-matched-{name}-{}", std::process::id()));
    let module = project.join("Sources/MatchedSheet");
    fs::create_dir_all(&module).unwrap();
    fs::write(project.join("Package.bloom"), MANIFEST).unwrap();
    fs::write(module.join("App.bloom"), source).unwrap();
    let program = bloom_native::load(&project).unwrap_or_else(|p| panic!("{p:?}"));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    fs::remove_dir_all(project).unwrap();
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|file| file.text.as_str()).collect()
}

#[test]
fn composes_one_glass_control_and_one_sheet_in_the_same_namespace() {
    let code = emit("state", APP);
    for fragment in [
        "val glass = remember { BloomGlassNamespace() }",
        "BloomGlassSource(\"details\", glass, Modifier)",
        "onOpenChange = { _ -> open = false }",
        "transition = GlassTransition.matchedGeometry",
        "sourceID = \"details\", namespace = glass",
    ] {
        assert!(code.contains(fragment), "{fragment}\n{code}");
    }
    assert_eq!(code.matches("BloomSheet(").count(), 1);
}

#[test]
fn a_binding_receives_dismissal_and_a_computed_condition_stays_app_owned() {
    let bound = APP.replace("@State private var open = false", "@Binding var open: Bool");
    assert!(emit("binding", &bound).contains("onOpenChange = { _ -> open.set(false) }"));
    let computed =
        APP.replace(".sheet(open)", ".sheet(open == true)").replace(".matchedGeometry", ".materialize");
    let code = emit("computed", &computed);
    assert!(code.contains("onOpenChange = { _ -> }"));
    assert!(code.contains("transition = GlassTransition.materialize"));
}

#[test]
fn a_namespace_handed_to_a_function_is_the_runtimes_glass_namespace() {
    let source = r#"func presented(_ source: View, open: Bool, scope: Namespace) -> View {
  source.sheet(open) { BottomSheet { Text("Ready") }.glassID("details", scope).glassTransition(.matchedGeometry) }
}

public struct Handed: View {
  @Namespace private var glass
  @State private var open = false
  var body: some View {
    presented(Button("Open").glassID("details", glass).onPress { open = true }, open: open, scope: glass)
  }
}
"#;
    let code = emit("handed", source);
    assert!(code.contains("scope: BloomGlassNamespace"), "{code}");
    assert!(code.contains("namespace = scope"), "{code}");
}
