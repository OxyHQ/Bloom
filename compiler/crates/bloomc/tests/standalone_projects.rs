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
fn native_build_config_tracks_the_requested_destination_across_rebuilds() {
    let root = std::env::temp_dir().join(format!("bloom-native-config-{}", std::process::id()));
    fs::create_dir_all(root.join("app")).unwrap();
    fs::write(
        root.join("bloom.json"),
        r#"{
  "name": "Compass",
  "app": { "id": "so.example.compass", "debugCleartextHosts": ["localhost"], "version": "1.0.0", "build": 1, "platforms": { "android": 28, "ios": 17 } },
  "config": { "api": { "debug": "http://localhost:4140", "release": "https://api.example.com" } }
}"#,
    )
    .unwrap();
    fs::write(
        root.join("app/index.bloom"),
        r#"import BuildConfig

struct HomeScreen: View {
  var body: some View { Text(BuildConfig.api) }
}"#,
    )
    .unwrap();
    let mut mismatches = Vec::new();
    for (platform, path) in [
        ("android", "app/src/main/kotlin/bloom/compass/buildconfig/BuildConfig.kt"),
        ("ios", "Sources/BuildConfig/BuildConfig.swift"),
    ] {
        // Use the same directory for both flavours, just as a developer would. Neither
        // the prior generated module nor the last project can select the next host.
        for release in [false, true, false] {
            let mut args = vec!["build", platform, "--generate"];
            if release {
                args.push("--release");
            }
            command(&root, &args);
            let project = root.join(".bloom/native").join(platform);
            let config = fs::read_to_string(project.join(path)).unwrap();
            if platform == "android" {
                let manifest = fs::read_to_string(project.join("app/src/main/AndroidManifest.xml")).unwrap();
                let xml = project.join("app/src/main/res/xml/bloom_network_security.xml");
                assert_eq!(xml.is_file(), !release);
                assert_eq!(manifest.contains("android:networkSecurityConfig"), !release);
                assert!(!manifest.contains("android:usesCleartextTraffic"));
                if !release {
                    let xml = fs::read_to_string(xml).unwrap();
                    assert_eq!(xml.matches("<domain ").count(), 1);
                    assert!(xml.contains(r#"<domain includeSubdomains="false">localhost</domain>"#));
                }
            } else {
                let plist = fs::read_to_string(project.join("App/Info.plist")).unwrap();
                assert_eq!(plist.contains("NSAllowsLocalNetworking"), !release);
                assert!(!plist.contains("NSAllowsArbitraryLoads"));
            }
            if config.contains("http://localhost:4140") == release
                || config.contains("https://api.example.com") != release
            {
                mismatches.push(format!("{args:?}:\n{config}"));
            }
        }
    }
    fs::remove_dir_all(root).unwrap();
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n"));
}

#[test]
fn new_package_emits_real_application_projects_and_prunes_a_removed_source() {
    let dir = std::env::temp_dir().join(format!("bloom-new-native-targets-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    let helper = app.join("Sources/TravelKit/Extra.bloom");
    fs::write(
        &helper,
        "public func extra(_ url: URL) async throws -> String {\n  let response = try await HTTPClient(baseURL: url).send(.get, \"agents\")\n  return response.text\n}\n",
    )
    .unwrap();
    for target in ["android", "ios"] {
        command(&app, &["build", target, "--generate"]);
    }
    let android = app.join(".bloom/native/android");
    let ios = app.join(".bloom/native/ios");
    let gradle = fs::read_to_string(android.join("app/build.gradle.kts")).unwrap();
    assert!(gradle.contains("buildFeatures { compose = true }"));
    assert!(gradle.contains("isEnable = bloomSplitApks") && gradle.contains("isUniversalApk = false"));
    let main =
        fs::read_to_string(android.join("app/src/main/kotlin/so/bloom/travel/MainActivity.kt")).unwrap();
    assert!(main.contains("setContent") && main.contains("App()"));
    assert_eq!(main.matches("ConnectionFrame(R.raw.bloom_connection_messages)").count(), 1);
    let catalog = fs::read(android.join("app/src/main/res/raw/bloom_connection_messages.json")).unwrap();
    // The Xcode project is Bloom's own (no XcodeGen): one app target over the two local packages, and its scheme.
    assert!(!ios.join("project.yml").exists());
    let spec = fs::read_to_string(ios.join("Travel.xcodeproj/project.pbxproj")).unwrap();
    assert!(
        spec.contains("productType = \"com.apple.product-type.application\";")
            && spec.contains("IPHONEOS_DEPLOYMENT_TARGET = 17.0;")
            && spec.contains("relativePath = BloomRuntime;")
            && spec.contains("productName = BloomUI;")
            && spec.contains("INFOPLIST_FILE = App/Info.plist;")
            && !spec.contains("bundle.ui-testing")
    );
    let scheme =
        fs::read_to_string(ios.join("Travel.xcodeproj/xcshareddata/xcschemes/Travel.xcscheme")).unwrap();
    // Xcode does not read a scheme with anything before its root element.
    assert!(scheme.starts_with("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Scheme "), "{scheme}");
    let target =
        spec.lines().find(|l| l.contains("/* Travel */ = {")).unwrap().trim().split(' ').next().unwrap();
    assert!(scheme.contains(&format!("BlueprintIdentifier = \"{target}\"")));
    let entry = fs::read_to_string(ios.join("App/TravelApp.swift")).unwrap();
    assert!(entry.contains("Travel.App()") && entry.contains("BloomConnectionFrame(connection: connection)"));
    assert!(ios.join("App/BloomConnectionFrame.swift").is_file());
    assert!(spec.contains("BloomConnectionFrame.swift in Sources"));
    assert_eq!(fs::read(ios.join("App/bloom-connection-messages.json")).unwrap(), catalog);
    assert!(spec.contains("PRODUCT_MODULE_NAME = TravelAppHost;"));
    let plist = fs::read_to_string(ios.join("App/Info.plist")).unwrap();
    assert!(plist.contains("<string>travel</string>"), "{plist}");
    // Xcode copies each resource to the bundle root even though the fonts are under App/Fonts; the plist names them there.
    for name in [
        "InterVariable.ttf",
        "BlomusModernus-Regular.ttf",
        "BlomusModernus-Bold.ttf",
        "JetBrainsMono-Variable.ttf",
        "Caveat-Variable.ttf",
    ] {
        assert!(spec.contains(&format!("/* {name} in Resources */,")), "{name}");
        assert!(plist.contains(&format!("<string>{name}</string>")), "{name}");
        assert!(ios.join("App/Fonts").join(name).is_file());
    }
    let kotlin = android.join("app/src/main/kotlin/bloom/travel/travelkit/Extra.kt");
    assert!(kotlin.is_file());
    assert!(android.join("app/src/main/kotlin/so/oxy/bloom/std/JSON.kt").is_file());
    let std = android.join("app/src/main/kotlin/so/oxy/bloom/std");
    assert!(std.join("HTTP.kt").is_file());
    assert!(std.join("HttpExterns.kt").is_file());
    assert!(ios.join("Sources/TravelKit/Extra.swift").is_file());
    assert!(!app.join("node_modules").exists());
    assert!(!app.join(".bloom/build/package.json").exists());
    fs::remove_file(helper).unwrap();
    for target in ["android", "ios"] {
        command(&app, &["build", target, "--generate"]);
    }
    assert!(!kotlin.exists());
    assert!(!std.join("HTTP.kt").is_file());
    assert!(!std.join("HttpExterns.kt").is_file());
    assert!(!ios.join("Sources/TravelKit/Extra.swift").exists());
    // Failing credential validation must happen before Gradle or a replacement of artifacts.
    let release_dir = app.join(".bloom/dist/android");
    fs::create_dir_all(&release_dir).unwrap();
    let existing = release_dir.join("Travel.aab");
    fs::write(&existing, b"previous release").unwrap();
    let result = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(&app)
        .env("BLOOM_ANDROID_KEYSTORE", app.join("test-upload-key"))
        .env_remove("BLOOM_ANDROID_KEYSTORE_PASSWORD")
        .args(["build", "android", "--store"])
        .output()
        .unwrap();
    assert!(!result.status.success());
    assert!(String::from_utf8_lossy(&result.stderr).contains("needs BLOOM_ANDROID_KEYSTORE_PASSWORD"));
    assert_eq!(fs::read(existing).unwrap(), b"previous release");
    fs::remove_dir_all(dir).unwrap();
}

#[test]
#[ignore = "requires the Android SDK, Gradle 9.4.1 and JDK 17+; creates an isolated upload key"]
fn store_build_signs_the_requested_splits_and_keeps_the_previous_release_on_a_bad_pin() {
    let dir = std::env::temp_dir().join(format!("bloom-compose-store-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    let build = |pin: Option<&str>| {
        let mut process = Command::new(env!("CARGO_BIN_EXE_bloom"));
        process.current_dir(&app).args(["build", "android", "--store"]);
        for name in [
            "BLOOM_ANDROID_KEYSTORE",
            "BLOOM_ANDROID_KEYSTORE_PASSWORD",
            "BLOOM_ANDROID_KEY_ALIAS",
            "BLOOM_ANDROID_KEY_PASSWORD",
            "BLOOM_ANDROID_CERT_SHA256",
        ] {
            process.env_remove(name);
        }
        if let Some(value) = pin {
            process.env("BLOOM_ANDROID_CERT_SHA256", value);
        }
        process
            .env("BLOOM_KEYSTORES", dir.join("keys"))
            .env("BLOOM_ANDROID_ABIS", "arm64-v8a,x86_64")
            .output()
            .unwrap()
    };
    let release = build(None);
    assert!(release.status.success(), "{}", String::from_utf8_lossy(&release.stderr));
    let dist = app.join(".bloom/dist/android");
    let artifacts = ["Travel.aab", "Travel-arm64-v8a.apk", "Travel-x86_64.apk"];
    let published = artifacts.map(|name| fs::read(dist.join(name)).unwrap());
    assert_eq!(fs::read_dir(&dist).unwrap().count(), artifacts.len());
    let rejected = build(Some(&"00".repeat(32)));
    assert!(!rejected.status.success());
    assert!(String::from_utf8_lossy(&rejected.stderr).contains("signing certificate does not match"));
    for (name, original) in artifacts.iter().zip(published) {
        assert_eq!(fs::read(dist.join(name)).unwrap(), original, "{name}");
    }
    fs::remove_dir_all(dir).unwrap();
}

/// `bloom build android` links the standard-library modules the app imports, and only those:
/// `KeyValueStore` (module `Storage`) brings its stores and externs, an app that never imports it
/// carries none of them.
#[test]
fn the_android_project_links_the_standard_library_the_app_imports() {
    let dir = std::env::temp_dir().join(format!("bloom-std-link-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    let std = app.join(".bloom/native/android/app/src/main/kotlin/so/oxy/bloom");
    command(&app, &["build", "android", "--generate"]);
    assert!(!std.join("storage/Stores.kt").exists(), "an app that imports no Storage links none");
    assert!(!std.join("std/StorageExterns.kt").exists());
    fs::write(
        app.join("Sources/TravelKit/Prefs.bloom"),
        "import Bloom\n\npublic func rememberPlace(_ place: String) {\n  let store = KeyValueStore(name: \"travel\")\n  store.set(place, for: \"last\")\n}\n",
    )
    .unwrap();
    command(&app, &["build", "android", "--generate"]);
    for file in ["storage/Stores.kt", "storage/Databases.kt", "std/StorageExterns.kt", "std/Storage.kt"] {
        assert!(std.join(file).is_file(), "{file}");
    }
    // Removing the import takes the module away again.
    fs::remove_file(app.join("Sources/TravelKit/Prefs.bloom")).unwrap();
    command(&app, &["build", "android", "--generate"]);
    assert!(!std.join("storage/Stores.kt").exists());
    fs::remove_dir_all(dir).unwrap();
}

/// `bloomc build android --target native --store` (the flag oxy's `android-release.yml` passes) is
/// the standalone application's store release; a package that adopts a React Native app refuses it,
/// and an app that declares permissions needs the certificate its release must carry before any
/// Gradle runs.
#[test]
fn the_native_target_and_the_certificate_a_declaring_app_must_carry() {
    let dir = std::env::temp_dir().join(format!("bloom-native-target-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    // Explicit, it is what a package with nothing else says does by default.
    command(&app, &["build", "android", "--target", "native", "--generate"]);
    assert!(app.join(".bloom/native/android/app/build.gradle.kts").is_file());
    let fail = |args: &[&str], envs: &[(&str, &str)], removes: &[&str]| {
        let mut process = Command::new(env!("CARGO_BIN_EXE_bloom"));
        process.current_dir(&app).args(args);
        for (key, value) in envs {
            process.env(key, value);
        }
        for key in removes {
            process.env_remove(key);
        }
        let output = process.output().unwrap();
        assert!(!output.status.success(), "{args:?}");
        String::from_utf8_lossy(&output.stderr).into_owned()
    };
    // The manifest now declares a permission: a store release must name its certificate.
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest.replace(
            "  targets: [",
            "  app: App(id: \"so.oxy.travel\", declaredPermissions: [\"so.oxy.permission.IDENTITY\"]),\n  targets: [",
        ),
    )
    .unwrap();
    let error = fail(
        &["build", "android", "--target", "native", "--store"],
        &[],
        &["BLOOM_ANDROID_CERT_SHA256", "BLOOM_ANDROID_KEYSTORE", "BLOOM_ANDROID_KEYSTORE_PASSWORD"],
    );
    assert!(error.contains("declares permissions (so.oxy.permission.IDENTITY)"), "{error}");
    assert!(error.contains("BLOOM_ANDROID_CERT_SHA256"), "{error}");
    let _ = fs::remove_dir_all(&dir);
}

/// The Kotlin of a `.native` target is part of the application: its `extern native` calls are bare
/// names and nothing else resolves them. The files keep their layout under `src/main/kotlin`, and a
/// target taken out of the manifest takes its Kotlin with it.
#[test]
fn the_kotlin_of_a_native_target_is_copied_into_the_application() {
    let dir = std::env::temp_dir().join(format!("bloom-native-kotlin-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest
            .replace("dependencies: [\"TravelKit\"]", "dependencies: [\"TravelKit\", \"Probe\"]")
            .replace("    .module(\"TravelKit\"),", "    .module(\"TravelKit\", dependencies: [\"Probe\"]),\n    .native(\"Probe\", kotlin: \"Native/Probe/kt\"),"),
    )
    .unwrap();
    let kt = app.join("Native/Probe/kt/so/oxy/bloom/std");
    fs::create_dir_all(&kt).unwrap();
    fs::write(
        kt.join("Probe.kt"),
        "package so.oxy.bloom.std\n\nsuspend fun readSlot(name: String): Map<String, String> = mapOf(\"slot\" to name)\n",
    )
    .unwrap();
    fs::create_dir_all(app.join("Native/Probe")).unwrap();
    fs::write(
        app.join("Native/Probe/Probe.bloom"),
        "extern native \"Probe\" {\n  @extern(\"readSlot\") public func readSlot(_ name: String) async throws -> [String: String]\n}\n",
    )
    .unwrap();
    fs::write(
        app.join("Sources/TravelKit/Slot.bloom"),
        "import Probe\n\npublic func slot() async -> String {\n  let found = try? await readSlot(\"a\")\n  return found?[\"slot\"] ?? \"none\"\n}\n",
    )
    .unwrap();
    command(&app, &["build", "android", "--generate"]);
    let copied = app.join(".bloom/native/android/app/src/main/kotlin/so/oxy/bloom/std/Probe.kt");
    assert!(fs::read_to_string(&copied).unwrap().contains("suspend fun readSlot"));
    // The call is the bare name the copied file answers.
    let slot = fs::read_to_string(
        app.join(".bloom/native/android/app/src/main/kotlin/bloom/travel/travelkit/Slot.kt"),
    )
    .unwrap();
    assert!(slot.contains("readSlot("), "{slot}");
    // A target that is gone takes its Kotlin with it.
    fs::write(app.join("Package.bloom"), manifest).unwrap();
    fs::remove_file(app.join("Sources/TravelKit/Slot.bloom")).unwrap();
    command(&app, &["build", "android", "--generate"]);
    assert!(!copied.exists());
    // A native target whose Kotlin is missing is an error naming it.
    fs::write(
        app.join("Package.bloom"),
        fs::read_to_string(app.join("Package.bloom")).unwrap().replace(
            "    .module(\"TravelKit\"),",
            "    .module(\"TravelKit\"),\n    .native(\"Ghost\", kotlin: \"Native/Ghost/kt\"),",
        ),
    )
    .unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_bloom"))
        .current_dir(&app)
        .args(["build", "android", "--generate"])
        .output()
        .unwrap();
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("the native target `Ghost` has no Kotlin"));
    let _ = fs::remove_dir_all(&dir);
}

/// A `.native` target may ship prebuilt libraries: `<kotlin>/jniLibs/<abi>/lib*.so` go to the Android application's
/// `src/main/jniLibs` (never among the Kotlin sources), and `<swift>/<Lib>.xcframework` becomes a binary target of the
/// iOS package that the importing module depends on (Allo's engine, a Rust library, is linked this way).
#[test]
fn a_native_target_ships_its_prebuilt_libraries() {
    let dir = std::env::temp_dir().join(format!("bloom-native-libs-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    let manifest = fs::read_to_string(app.join("Package.bloom")).unwrap();
    fs::write(
        app.join("Package.bloom"),
        manifest
            .replace("dependencies: [\"TravelKit\"]", "dependencies: [\"TravelKit\", \"Probe\"]")
            .replace(
                "    .module(\"TravelKit\"),",
                "    .module(\"TravelKit\", dependencies: [\"Probe\"]),\n    .native(\"Probe\", kotlin: \"Native/Probe/kt\", swift: \"Native/Probe/ios\"),",
            ),
    )
    .unwrap();
    let kt = app.join("Native/Probe/kt/so/oxy/bloom/std");
    fs::create_dir_all(&kt).unwrap();
    fs::write(kt.join("Probe.kt"), "package so.oxy.bloom.std\n\nsuspend fun ping(): String = \"pong\"\n")
        .unwrap();
    for abi in ["arm64-v8a", "x86_64"] {
        let libs = app.join("Native/Probe/kt/jniLibs").join(abi);
        fs::create_dir_all(&libs).unwrap();
        fs::write(libs.join("libprobe.so"), format!("ELF {abi}")).unwrap();
        fs::write(libs.join("README.txt"), "not a library").unwrap();
    }
    let ios = app.join("Native/Probe/ios");
    fs::create_dir_all(ios.join("ProbeLib.xcframework/ios-arm64")).unwrap();
    fs::write(ios.join("ProbeLib.xcframework/Info.plist"), "<plist/>").unwrap();
    fs::write(ios.join("ProbeLib.xcframework/ios-arm64/libprobe.a"), "!<arch>").unwrap();
    fs::write(ios.join("Probe.swift"), "struct ProbeModule {}\n").unwrap();
    fs::write(
        app.join("Native/Probe/Probe.bloom"),
        "extern native \"Probe\" {\n  @extern(\"ping\") public func ping() async throws -> String\n}\n",
    )
    .unwrap();
    fs::write(
        app.join("Sources/TravelKit/Ping.bloom"),
        "import Probe\n\npublic func probe() async -> String {\n  (try? await ping()) ?? \"none\"\n}\n",
    )
    .unwrap();

    command(&app, &["build", "android", "--generate"]);
    let main = app.join(".bloom/native/android/app/src/main");
    for abi in ["arm64-v8a", "x86_64"] {
        assert_eq!(
            fs::read_to_string(main.join("jniLibs").join(abi).join("libprobe.so")).unwrap(),
            format!("ELF {abi}")
        );
        assert!(!main.join("jniLibs").join(abi).join("README.txt").exists());
    }
    assert!(!main.join("kotlin/jniLibs").exists(), "the libraries are not sources");

    command(&app, &["build", "ios", "--generate"]);
    let project = app.join(".bloom/native/ios");
    assert!(project.join("Binaries/ProbeLib.xcframework/ios-arm64/libprobe.a").is_file());
    let package = fs::read_to_string(project.join("Package.swift")).unwrap();
    assert!(
        package.contains(".binaryTarget(name: \"ProbeLibBinary\", path: \"Binaries/ProbeLib.xcframework\")"),
        "{package}"
    );
    let travel = package.lines().find(|l| l.contains(".target(name: \"TravelKit\"")).unwrap();
    assert!(travel.contains("\"ProbeLibBinary\""), "{travel}");
    let _ = fs::remove_dir_all(&dir);
}

/// The standard library's `Concurrency` is written in Bloom over the runtime's task classes, so an
/// app that names `Task` links it as it links `Storage` (before, the project failed to compile with
/// `Unresolved reference 'Task'`); a static function of a generic type is called by its lowered name.
#[test]
fn an_app_that_uses_task_links_concurrency() {
    let dir = std::env::temp_dir().join(format!("bloom-links-concurrency-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    fs::write(
        app.join("Sources/TravelKit/Work.bloom"),
        "public func work() async throws -> Int {
  let upload = Task.run { signal in
    try await sleep(for: .milliseconds(5), cancellation: signal)
    return 3
  }
  let stream = AsyncStream<Int>.make()
  stream.yield(1)
  stream.finish()
  return try await upload.value()
}
",
    )
    .unwrap();
    command(&app, &["build", "android", "--generate"]);
    let std = app.join(".bloom/native/android/app/src/main/kotlin/so/oxy/bloom/std");
    let concurrency = fs::read_to_string(std.join("Concurrency.kt")).unwrap();
    assert!(concurrency.contains("data class Task<Success>"), "{concurrency}");
    let work = fs::read_to_string(
        app.join(".bloom/native/android/app/src/main/kotlin/bloom/travel/travelkit/Work.kt"),
    )
    .unwrap();
    assert!(work.contains("Task__run") && work.contains("AsyncStream__make<Long>()"), "{work}");
    // An app that never names it does not carry it.
    fs::remove_file(app.join("Sources/TravelKit/Work.bloom")).unwrap();
    command(&app, &["build", "android", "--generate"]);
    assert!(!std.join("Concurrency.kt").exists());
    let _ = fs::remove_dir_all(&dir);
}

/// The generated Android project asks Gradle to hash its inputs as each build starts (`org.gradle.vfs.watch=false`): Bloom writes the
/// sources just before it runs Gradle, and the watcher of a daemon kept from the build before missed those writes, so a changed program
/// built as "up to date" and handed back the previous APK.
#[test]
fn the_android_project_never_trusts_a_file_watcher_for_the_sources_bloom_writes() {
    let dir = std::env::temp_dir().join(format!("bloom-android-vfs-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    command(&app, &["build", "android", "--generate"]);
    let properties = fs::read_to_string(app.join(".bloom/native/android/gradle.properties")).unwrap();
    assert!(properties.lines().any(|line| line == "org.gradle.vfs.watch=false"), "{properties}");
    fs::remove_dir_all(dir).unwrap();
}

/// A change to the program is in the next APK: two builds in a row with the Kotlin it generates changed in between give two different
/// APKs (the second was the first once, as Gradle's watcher reported the changed sources up to date), and each shrunk build keeps its R8
/// mapping beside the APK and under its map id, for retracing a crash of whichever build is installed.
#[test]
#[ignore = "requires the Android SDK, Gradle 9.4.1 and JDK 17+"]
fn a_changed_program_builds_a_new_apk_and_keeps_each_mapping() {
    let dir = std::env::temp_dir().join(format!("bloom-android-rebuild-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    command(&dir, &["new", "Travel", "--template", "package-app"]);
    let app = dir.join("Travel");
    // The first screen's words: drawn, so R8 keeps them (a function nothing calls would be shrunk away whatever it says).
    let screen = app.join("Sources/Travel/app/index.bloom");
    let original = fs::read_to_string(&screen).unwrap();
    let words = "Open Sources/Travel/app/index.bloom to start working on your app.";
    assert!(original.contains(words));
    let dist = app.join(".bloom/dist/android");
    let build = |now: &str| {
        fs::write(&screen, original.replace(words, now)).unwrap();
        command(&app, &["build", "android"]);
        fs::read(dist.join("Travel.apk")).unwrap()
    };
    let first = build("first build");
    let second = build("second build");
    assert_ne!(first, second, "the second build handed back the first APK");
    let kept: Vec<_> = fs::read_dir(dist.join("mappings")).unwrap().flatten().collect();
    assert!(!kept.is_empty() && dist.join("Travel.mapping.txt").is_file(), "no R8 mapping kept");
    fs::remove_dir_all(dir).unwrap();
}
