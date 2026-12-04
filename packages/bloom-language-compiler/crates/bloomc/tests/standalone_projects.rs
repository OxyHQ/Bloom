//! Normal CLI entry points for a newly scaffolded package. Generating either
//! project must be possible on a build machine without npm, an SDK or a device.
use std::fs;
use std::path::Path;
use std::process::Command;

fn command(cwd: &Path, args: &[&str]) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(cwd).args(args).output().unwrap();
    assert!(output.status.success(), "{args:?}: {}", String::from_utf8_lossy(&output.stderr));
    String::from_utf8(output.stdout).unwrap()
}

#[test]
fn new_package_emits_real_application_projects_and_prunes_a_removed_source() {
    let dir = std::env::temp_dir().join(format!("bloom-new-native-targets-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel"]);
    let app = dir.join("Travel");
    let helper = app.join("Sources/TravelKit/Extra.bloom");
    fs::write(&helper, "public func extra() -> String { \"extra\" }\n").unwrap();
    for target in ["android", "ios"] {
        command(&app, &["build", target, "--generate"]);
    }
    let android = app.join(".bloom/native/android");
    let ios = app.join(".bloom/native/ios");
    assert!(
        fs::read_to_string(android.join("app/build.gradle.kts"))
            .unwrap()
            .contains("buildFeatures { compose = true }")
    );
    let main =
        fs::read_to_string(android.join("app/src/main/kotlin/so/bloom/travel/MainActivity.kt")).unwrap();
    assert!(main.contains("setContent") && main.contains("App()"));
    let spec = fs::read_to_string(ios.join("project.yml")).unwrap();
    assert!(
        spec.contains("type: application")
            && spec.contains("iOS: \"17.0\"")
            && !spec.contains("bundle.ui-testing")
    );
    assert!(fs::read_to_string(ios.join("App/TravelApp.swift")).unwrap().contains("Travel.App()"));
    let kotlin = android.join("app/src/main/kotlin/bloom/travel/travelkit/Extra.kt");
    assert!(kotlin.is_file());
    assert!(android.join("app/src/main/kotlin/so/oxy/bloom/std/JSON.kt").is_file());
    assert!(ios.join("Sources/TravelKit/Extra.swift").is_file());
    assert!(!app.join("node_modules").exists());
    assert!(!app.join(".bloom/build/package.json").exists());
    fs::remove_file(helper).unwrap();
    for target in ["android", "ios"] {
        command(&app, &["build", target, "--generate"]);
    }
    assert!(!kotlin.exists());
    assert!(!ios.join("Sources/TravelKit/Extra.swift").exists());
    let result = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(&app)
        .args(["build", "android", "--store"])
        .output()
        .unwrap();
    assert!(!result.status.success());
    assert!(String::from_utf8_lossy(&result.stderr).contains("store bundle"));
    fs::remove_dir_all(dir).unwrap();
}
