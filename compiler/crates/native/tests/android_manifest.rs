//! The standalone Android manifest is written from `Package.bloom`'s `app: App(…)`: the permissions
//! the app asks, the ones it declares for the apps of its signer, and the packages and providers it
//! queries (Android 11's package visibility). An app of the Oxy ecosystem needs all three.

use std::path::PathBuf;

fn manifest(tag: &str, app: &str) -> String {
    project(tag, app, "app/src/main/AndroidManifest.xml").expect("manifest")
}

/// The file at `path` of the Android project written for `app`, when the build writes it.
fn project(tag: &str, app: &str, path: &str) -> Option<String> {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-manifest-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Gemies");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        format!(
            "let package = Package(\n  name: \"Gemies\",\n  platforms: [.android(26)],\n  app: {app},\n  targets: [.app(\"Gemies\")]\n)\n"
        ),
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "public struct App: View {\n  public var body: some View { Text(\"x\") }\n}\n",
    )
    .expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "ai.gemies.app", 26).expect("project");
    let text = std::fs::read_to_string(out.join(path)).ok();
    let _ = std::fs::remove_dir_all(&root);
    text
}

#[test]
fn a_private_media_session_service_is_opt_in_and_deduplicates_permissions() {
    let ordinary = manifest("no-media-service", "App(id: \"org.example.player\")");
    assert!(!ordinary.contains("MediaSessionService"));
    assert!(!ordinary.contains("android.permission.FOREGROUND_SERVICE\""));
    assert!(!ordinary.contains("FOREGROUND_SERVICE_MEDIA_PLAYBACK"));

    let selected = manifest(
        "media-service",
        r#"App(id: "org.example.player", androidMediaPlaybackService: "org.example.audio.PlayerService", permissions: ["android.permission.FOREGROUND_SERVICE"])"#,
    );
    for value in [
        r#"<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />"#,
        r#"<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />"#,
        r#"<service android:name="org.example.audio.PlayerService" android:exported="false" android:foregroundServiceType="mediaPlayback">"#,
        r#"<action android:name="androidx.media3.session.MediaSessionService" />"#,
    ] {
        assert_eq!(selected.matches(value).count(), 1, "{value}\n{selected}");
    }
    assert!(!selected.contains("android.permission.WAKE_LOCK"));
}

#[test]
fn the_manifest_asks_declares_and_queries_what_the_app_says() {
    let text = manifest(
        "oxy",
        "App(id: \"ai.gemies.app\", permissions: [\"so.oxy.permission.IDENTITY\", \"so.oxy.permission.DEVICE_SESSION\", .camera], declaredPermissions: [\"so.oxy.permission.DEVICE_SESSION\"], queries: [.package(\"so.oxy.commons\"), .provider(\"so.oxy.commons.identity\"), .provider(\"so.oxy.accounts.devicesession\"), .scheme(\"allo\")])",
    );
    for want in [
        "<permission android:name=\"so.oxy.permission.DEVICE_SESSION\" android:protectionLevel=\"signature\" />",
        "<uses-permission android:name=\"so.oxy.permission.IDENTITY\" />",
        "<uses-permission android:name=\"so.oxy.permission.DEVICE_SESSION\" />",
        "<uses-permission android:name=\"android.permission.CAMERA\" />",
        "<uses-permission android:name=\"android.permission.INTERNET\" />",
        "<uses-permission android:name=\"android.permission.ACCESS_NETWORK_STATE\" />",
        "<package android:name=\"so.oxy.commons\" />",
        "<provider android:authorities=\"so.oxy.commons.identity\" />",
        "<provider android:authorities=\"so.oxy.accounts.devicesession\" />",
    ] {
        assert!(text.contains(want), "{want}\n{text}");
    }
    // Declarations and permissions are children of the manifest, before the application; the
    // network is asked once.
    let application = text.find("<application").expect("application");
    assert!(text.find("<permission ").expect("declared") < application);
    assert!(text.find("<queries>").expect("queries") < application);
    assert_eq!(text.matches("android.permission.INTERNET").count(), 1, "{text}");
    // A `.scheme` is a view intent Android answers `Browser.canOpen` for, inside the same `<queries>`.
    assert!(
        text.contains(
            "<action android:name=\"android.intent.action.VIEW\" />\n      <data android:scheme=\"allo\" />"
        ),
        "{text}"
    );
}

#[test]
fn an_app_that_says_nothing_keeps_the_network_alone() {
    let text = manifest("plain", "App(id: \"ai.gemies.app\")");
    // No permission of its own, and only the queries every app has: the in-app browser's (`android_links.rs`).
    assert!(!text.contains("<permission ") && text.matches("<queries>").count() == 1, "{text}");
    assert!(
        text.contains("android.support.customtabs.action.CustomTabsService") && !text.contains("<package "),
        "{text}"
    );
    assert!(text.contains("android.permission.INTERNET") && text.contains("ACCESS_NETWORK_STATE"), "{text}");
}

/// `cleartextHosts:` (a local model's server on the device): the application names the network security config, which permits plain
/// `http://` to those hosts alone; an app that names none has neither, and stays `https` only.
#[test]
fn cleartext_is_permitted_to_the_hosts_the_app_names_alone() {
    let app = "App(id: \"ai.gemies.app\", cleartextHosts: [\"localhost\", \"127.0.0.1\"])";
    let text = manifest("cleartext", app);
    assert!(text.contains("android:networkSecurityConfig=\"@xml/bloom_network_security\">"), "{text}");
    let config =
        project("cleartext-config", app, "app/src/main/res/xml/bloom_network_security.xml").expect("config");
    assert!(config.contains("<domain-config cleartextTrafficPermitted=\"true\">"), "{config}");
    assert!(config.contains("<domain includeSubdomains=\"false\">localhost</domain>"), "{config}");
    assert!(config.contains("<domain includeSubdomains=\"false\">127.0.0.1</domain>"), "{config}");
    assert!(!config.contains("base-config"), "nothing but the named hosts: {config}");
    let plain = "App(id: \"ai.gemies.app\")";
    assert!(!manifest("no-cleartext", plain).contains("networkSecurityConfig"));
    assert_eq!(
        project("no-cleartext-config", plain, "app/src/main/res/xml/bloom_network_security.xml"),
        None
    );
}
