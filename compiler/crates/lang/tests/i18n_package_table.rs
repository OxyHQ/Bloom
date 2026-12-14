//! A package's own strings are looked up under its name first (`Package::key`): an app that depends on it and has an entry of the
//! same key (Mention's `notifications.title`, "Activity") does not replace the package's ("Notifications").

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("i18n-package-table").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

#[test]
fn a_package_looks_its_keys_up_under_its_name() {
    let source = "public struct Title: View {\n  let key: String\n  public var body: some View {\n    VStack {\n      Text(String(localized: \"notifications.title\"))\n      Text(String(localized: key, defaultValue: \"x\"))\n    }\n  }\n}\n";
    let root = package(
        "account",
        &[
            ("bloom.json", "{ \"name\": \"Account\", \"dependencies\": { \"Bloom\": \"24.5.0\" } }\n"),
            ("lib/Account/Title.bloom", source),
            ("Resources/Localizable/en.json", "{ \"notifications.title\": \"Notifications\" }\n"),
        ],
    );
    let path = root.join("lib/Account/Title.bloom");
    let out = compile(
        &std::fs::read_to_string(&path).unwrap(),
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    );
    assert!(
        out.diagnostics.iter().all(|d| d.severity != bloom_lang::Severity::Error),
        "{:#?}",
        out.diagnostics
    );
    // A literal key is written under the name; a computed one gets the name before it.
    assert!(out.code.contains("\"Account::notifications.title\""), "{}", out.code);
    assert!(out.code.contains("`Account::${props.key}`"), "{}", out.code);
}
