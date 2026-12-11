//! `Button(icon:label:)` and a `TopToolbar` with no `.backLabel` on Kotlin and Swift: the web's lowering (`bloomui.rs`) rewrites both
//! before checking, but the native emitters draw the written tree, so Android broke on the icon button (`icon = Icons.close` is no
//! parameter of the runtime's Button) and named every Back "Back" in English. Each emitter now draws the written forms as the lowering
//! rewrites them: the Button configured as Bloom's icon buttons are (a modifier written after it replacing the default it names), named
//! by its label or its glyph's word of Bloom's, and the toolbar's Back named with Bloom's word.

use std::path::PathBuf;

const SOURCE: &str = "struct App: View {\n  var body: some View {\n    VStack {\n      Button(icon: .close, label: \"Close\").onPress { }\n      Button(icon: .more).style(.subtle).size(.regular)\n    }\n    .topToolbar(TopToolbar(\"Lists\").inPage())\n  }\n}\n\nstruct Named: View {\n  var body: some View {\n    Text(\"x\").topToolbar(TopToolbar(\"Mine\").backLabel(\"Home\"))\n  }\n}\n";

fn emit(tag: &str, target: bloom_native::Target) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-icon-button-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Bench");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.android(26), .iOS(17)],\n  targets: [.module(\"Bench\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_modules_for_target(&root, &[], None, target)
        .unwrap_or_else(|p| panic!("{}", p[0].message));
    let files = bloom_native::emit(&program, target).unwrap_or_else(|p| panic!("{}", p[0].message));
    let _ = std::fs::remove_dir_all(&root);
    files
        .into_iter()
        .find(|f| {
            f.path.ends_with(if target == bloom_native::Target::KotlinCompose {
                "App.kt"
            } else {
                "App.swift"
            })
        })
        .expect("App")
        .text
}

#[test]
fn kotlin_draws_the_icon_button_and_names_the_back() {
    let kt = emit("kotlin", bloom_native::Target::KotlinCompose);
    assert!(
        kt.contains("Button({\n          Icon(Icons.close)\n        }, iconOnly = true, label = \"Close\", onPress = {"),
        "{kt}"
    );
    assert!(
        kt.contains("tint = Tone.neutral, style = ButtonStyle.plain, shape = ButtonShape.circle, size = ButtonSize.compact)"),
        "the configuration after the modifiers: {kt}"
    );
    // No label: the glyph's word; a modifier written after it replaces the default it names.
    assert!(kt.contains("label = String__common(CommonString.more), style = ButtonStyle.subtle, size = ButtonSize.regular, tint = Tone.neutral, shape = ButtonShape.circle)"), "{kt}");
    assert!(!kt.contains("icon = "), "{kt}");
    assert!(
        kt.contains("TopToolbar(title = \"Lists\", backLabel = String__common(CommonString.back))"),
        "{kt}"
    );
    assert!(
        kt.contains("TopToolbar(title = \"Mine\", backLabel = \"Home\")"),
        "the written one kept, once: {kt}"
    );
}

#[test]
fn swift_draws_the_icon_button_and_names_the_back() {
    let swift = emit("swift", bloom_native::Target::SwiftUI);
    assert!(
        swift.contains("Button(Icon(.close))\n      .iconOnly()\n      .tint(.neutral)\n      .style(.plain)\n      .shape(.circle)\n      .size(.compact)\n      .bloomLabel(\"Close\")"),
        "{swift}"
    );
    assert!(
        swift.contains("Button(Icon(.more))\n      .iconOnly()\n      .tint(.neutral)\n      .shape(.circle)\n      .bloomLabel(String.common(.more))\n      .style(.subtle)\n      .size(.regular)"),
        "{swift}"
    );
    assert!(swift.contains("TopToolbar(\"Lists\")\n      .bloomBackLabel(String.common(.back))"), "{swift}");
    assert_eq!(swift.matches(".bloomBackLabel(").count(), 2, "the written one kept, once: {swift}");
}
