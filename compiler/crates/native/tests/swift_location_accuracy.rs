//! An iOS app that reads the location says why (`NSLocationWhenInUseUsageDescription`), and one that asks only for the approximate
//! location (`permissions: [.approximateLocation]`) is given reduced accuracy (`NSLocationDefaultAccuracyReduced`), as Android's
//! `ACCESS_COARSE_LOCATION` alone (`android_std_modules.rs`).

use std::path::PathBuf;

fn plist(tag: &str, app: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-location-accuracy-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Mention");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Mention\",\n  platforms: [.iOS(17)],\n  app: {app},\n  targets: [.app(\"Mention\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  @State private var at = \"\"\n  public var body: some View {\n    Text(at).task {\n      if let fix = try? await Geolocation.current() {\n        at = \"\\(fix.latitude)\"\n      }\n    }\n  }\n}\n",
    )
    .expect("source");
    let program =
        bloom_native::load_modules_for_target(&root, &["Geolocation"], None, bloom_native::Target::SwiftUI)
            .unwrap_or_else(|p| panic!("{}", p[0].message));
    // The plist is the project's: what the SwiftUI backend does not draw yet of the standard library's externs is not its concern.
    let (emitted, _) = bloom_native::swift::emit_all(&program);
    let app = root.join("app");
    bloom_native::swift::project::write_app_project(&app, &program, &emitted, "org.mention.app", 17)
        .expect("app");
    let text = std::fs::read_to_string(app.join("App/Info.plist")).expect("Info.plist");
    let _ = std::fs::remove_dir_all(&root);
    text
}

#[test]
fn an_app_that_asks_only_for_the_approximate_location_gets_reduced_accuracy() {
    let approximate =
        plist("approximate", "App(id: \"org.mention.app\", permissions: [.approximateLocation])");
    assert!(approximate.contains("<key>NSLocationWhenInUseUsageDescription</key>"), "{approximate}");
    assert!(
        approximate.contains("\t<key>NSLocationDefaultAccuracyReduced</key>\n\t<true/>\n"),
        "{approximate}"
    );
    let precise = plist("precise", "App(id: \"org.mention.app\", permissions: [.location])");
    assert!(precise.contains("<key>NSLocationWhenInUseUsageDescription</key>"), "{precise}");
    assert!(!precise.contains("NSLocationDefaultAccuracyReduced"), "{precise}");
}
