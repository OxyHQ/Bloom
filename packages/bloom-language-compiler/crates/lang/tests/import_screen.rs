//! `public struct X: Screen` outside the app's routes is its module's named export: another
//! `.bloom` file imports it and draws it, mounted as the React component it is.

use bloom_lang::{Options, compile};

/// An app with a route folder, a screen module outside it and a route's own screen.
struct App(std::path::PathBuf);

impl App {
    fn new(name: &str) -> App {
        let root = std::env::temp_dir().join(format!("bloom-import-screen-{}-{name}", std::process::id()));
        std::fs::create_dir_all(root.join("app")).expect("a temporary app");
        std::fs::create_dir_all(root.join("components/A")).expect("a component folder");
        let screen = |name: &str| {
            format!(
                "public struct {name}: Screen {{\n  let title: String\n  var body: some View {{ Text(title) }}\n}}\n"
            )
        };
        std::fs::write(root.join("components/A/AScreen.bloom"), screen("AScreen")).expect("a screen");
        std::fs::write(root.join("app/welcome.bloom"), screen("WelcomeScreen")).expect("a route");
        App(root)
    }

    fn compile(&self, import: &str, name: &str) -> bloom_lang::Output {
        let source = format!(
            "import {{ {name} }} from \"{import}\"\n\npublic struct B: View {{\n  var body: some View {{ {name}(title: \"x\") }}\n}}\n"
        );
        let options = Options { root: Some(self.0.clone()), ..Default::default() };
        compile(&source, "components/B.bloom", &options)
    }
}

impl Drop for App {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_screen_outside_the_routes_is_imported_and_mounted() {
    let app = App::new("named");
    let out = app.compile("./A/AScreen.bloom", "AScreen");
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    // A React component (its hooks the router's): an element where it is drawn, never called.
    assert!(out.code.contains("Embed($jsx(AScreen, { title: \"x\" }))"), "{}", out.code);
    assert!(!out.code.contains("AScreen({"), "{}", out.code);
}

#[test]
fn a_routes_screen_is_its_default_export_not_a_name() {
    let app = App::new("route");
    let out = app.compile("../app/welcome.bloom", "WelcomeScreen");
    assert!(out.diagnostics.iter().any(|d| d.code == "B0603"), "{:?}", out.diagnostics);
}
