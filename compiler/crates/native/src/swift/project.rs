//! The Xcode project around the swiftui output (`--ios-project <dir>`): what `bloom build ios
//! --target native` writes, a pure SwiftUI app with no JavaScript.
//!
//! ```text
//! <dir>/<Name>.xcodeproj/        the iOS app target and its scheme, written here (an app needs only Xcode)
//! <dir>/project.yml              the bench's XcodeGen spec instead (its UI-test target; `--ios-project`)
//! <dir>/App/Info.plist           the app's identity, fonts and URL scheme
//! <dir>/Package.swift            the app's Bloom modules, one Swift module each
//! <dir>/Sources/<Module>/*.swift the emitted code
//! <dir>/BloomRuntime/            the runtime (Bloom, BloomTheme, BloomUI), copied
//! <dir>/App/<Name>App.swift      `@main`: the package's `App` view in Bloom's theme
//! <dir>/App/Fonts/*.ttf          Inter, BlomusModernus, JetBrains Mono, Caveat (runtime/assets/fonts)
//! <dir>/App/bloom-localizable-*.json  the string catalogs, the package's and its `path:` dependencies',
//!                                registered at launch by App/BloomCatalogs.swift
//! ```
//!
//! On the Mac: `xcodebuild -project <Name>.xcodeproj -scheme <Name>` (`bloom build ios`); the bench runs
//! `xcodegen generate` first. The runtime and the fonts are copied from this checkout, as the Android project embeds
//! its runtime.

use std::collections::BTreeSet;
use std::fmt::Write as _;
use std::path::Path;

use bloom_lang::ast::ImportKind;

use crate::{Emitted, Program};

/// Minimum supported version for the SwiftUI runtime and generated projects.
pub const IOS_DEPLOYMENT: &str = "17.0";

/// Bloom's fonts on iOS (runtime/assets/fonts).
const RUNTIME: &[(&str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/swift_runtime.rs"));
const FONTS: &[(&str, &[u8])] = &[
    ("InterVariable.ttf", include_bytes!("../../../../../runtime/assets/fonts/InterVariable.ttf")),
    (
        "BlomusModernus-Regular.ttf",
        include_bytes!("../../../../../runtime/assets/fonts/BlomusModernus-Regular.ttf"),
    ),
    (
        "BlomusModernus-Bold.ttf",
        include_bytes!("../../../../../runtime/assets/fonts/BlomusModernus-Bold.ttf"),
    ),
    (
        "JetBrainsMono-Variable.ttf",
        include_bytes!("../../../../../runtime/assets/fonts/JetBrainsMono-Variable.ttf"),
    ),
    ("Caveat-Variable.ttf", include_bytes!("../../../../../runtime/assets/fonts/Caveat-Variable.ttf")),
];
fn write(path: &Path, text: &str) -> Result<(), String> {
    write_bytes(path, text.as_bytes())
}

fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    std::fs::write(path, bytes).map_err(|e| format!("{}: {e}", path.display()))
}

/// The module whose `App` view is the app (as on Android: the module named like the package).
fn app_module(program: &Program) -> String {
    program
        .modules
        .iter()
        .find(|m| m.name == program.name)
        .or_else(|| program.modules.iter().find(|m| m.files.iter().any(|f| f.source.contains("struct App:"))))
        .map(|m| m.name.clone())
        .unwrap_or_else(|| program.name.clone())
}

/// The module whose file is the app's screensaver (`app.screensaver.screen`, or the platform alternative the build chose), where it is
/// another than the app's: the app links it too, and its `@main` imports it (docs/screensaver.mdx).
fn screensaver_module(program: &Program) -> Option<String> {
    let screen = program.app.screensaver.as_ref()?;
    let base = bloom_lang::modules::absolute(&program.root.join(&screen.screen)).with_extension("");
    program
        .modules
        .iter()
        .filter(|m| !m.std)
        .find(|m| {
            m.files.iter().any(|f| {
                let path = bloom_lang::modules::absolute(&f.path);
                path.with_extension("") == base
                    || bloom_lang::modules::platform_base(&path).is_some_and(|b| b == base)
            })
        })
        .map(|m| m.name.clone())
}

/// [`screensaver_module`] where it is not the app's own module and the screensaver runs on iOS (a phone or a tablet).
fn screensaver_product(program: &Program) -> Option<String> {
    screensaver_on(program)?;
    screensaver_module(program).filter(|m| *m != app_module(program))
}

/// Where the app's screensaver runs on iOS (`app.screensaver.on`): both of the build's form factors (`Some(None)`), one alone, told apart on
/// the device (`Some(Some("tablet"))`), or neither (`None`).
fn screensaver_on(program: &Program) -> Option<Option<&'static str>> {
    let on = program.app.screensaver.as_ref()?.on_of(&["phone", "tablet"]);
    match on.as_slice() {
        [] => None,
        [only] => Some(Some(*only)),
        _ => Some(None),
    }
}

/// Each module's dependencies on the package's other modules: what its files import.
/// Each module's dependencies, with theirs (a type a module reaches through another, `SidebarState` through the shell, is one it
/// imports and depends on: Swift sees a type only through a module the file imports).
pub(crate) fn module_dependencies(program: &Program) -> Vec<(String, BTreeSet<String>)> {
    let direct = direct_module_dependencies(program);
    let table: std::collections::HashMap<String, BTreeSet<String>> = direct.iter().cloned().collect();
    direct
        .into_iter()
        .map(|(name, deps)| {
            let mut all = BTreeSet::new();
            let mut todo: Vec<String> = deps.into_iter().collect();
            while let Some(d) = todo.pop() {
                if d != name && all.insert(d.clone()) {
                    todo.extend(table.get(&d).into_iter().flatten().cloned());
                }
            }
            (name, all)
        })
        .collect()
}

fn direct_module_dependencies(program: &Program) -> Vec<(String, BTreeSet<String>)> {
    let names: BTreeSet<String> =
        program.modules.iter().filter(|m| !m.files.is_empty()).map(|m| m.name.clone()).collect();
    program
        .modules
        .iter()
        // A module whose every file is another platform's (`Shortcuts.web.bloom`) has nothing to build here: no target.
        .filter(|m| !m.files.is_empty())
        .map(|m| {
            let mut deps = BTreeSet::new();
            for file in &m.files {
                for import in &file.ast.imports {
                    if let ImportKind::Module(path) = &import.kind
                        && let Some(first) = path.first()
                        && names.contains(&first.name)
                        && first.name != m.name
                    {
                        deps.insert(first.name.clone());
                    }
                }
            }
            (m.name.clone(), deps)
        })
        .collect()
}

/// `Package.swift`: one target per Bloom module, over the runtime.
pub fn package_swift(program: &Program) -> String {
    package_swift_with_binaries(program, &[])
}

/// A prebuilt library a native target ships (`modules/<Name>/ios/<Lib>.xcframework`): the Swift package's binary
/// target `target`, at `path` (relative to the package), linked into the Bloom module `module` that imports it.
pub struct BinaryLink {
    pub module: String,
    pub target: String,
    pub path: String,
}

/// [`package_swift`] with the prebuilt libraries the native targets ship, each a `.binaryTarget` its importing modules
/// depend on.
pub fn package_swift_with_binaries(program: &Program, binaries: &[BinaryLink]) -> String {
    let products = program
        .modules
        .iter()
        .filter(|module| !module.files.is_empty())
        .map(|module| {
            let name = &module.name;
            format!(".library(name: \"{name}\", targets: [\"{name}\"])")
        })
        .collect::<Vec<_>>()
        .join(", ");
    let mut targets = String::new();
    for (name, deps) in module_dependencies(program) {
        let mut list: Vec<String> = deps.iter().map(|d| format!("\"{d}\"")).collect();
        for product in ["Bloom", "BloomTheme", "BloomUI"] {
            list.push(format!(".product(name: \"{product}\", package: \"BloomRuntime\")"));
        }
        for binary in binaries.iter().filter(|b| b.module == name) {
            list.push(format!("\"{}\"", binary.target));
        }
        // Bloom code runs on the main actor (as on the web and Android, one thread): each module's declarations are the main actor's by
        // default (Swift 6.2's default isolation; an `actor` stays its own), and a nonisolated async function runs on its caller's actor
        // (`nonisolated(nonsending)`), so a model awaiting what it holds sends nothing across actors.
        let _ = writeln!(
            targets,
            "    .target(name: \"{name}\", dependencies: [{}], path: \"Sources/{name}\", swiftSettings: [.defaultIsolation(MainActor.self), .enableUpcomingFeature(\"NonisolatedNonsendingByDefault\")]),",
            list.join(", ")
        );
    }
    let mut declared: Vec<&str> = Vec::new();
    for binary in binaries {
        if declared.contains(&binary.target.as_str()) {
            continue;
        }
        declared.push(&binary.target);
        let _ =
            writeln!(targets, "    .binaryTarget(name: \"{}\", path: \"{}\"),", binary.target, binary.path);
    }
    format!(
        "// swift-tools-version: 6.2\n// Generated by bloom-native --target swiftui. Do not edit.\nimport PackageDescription\n\nlet package = Package(\n  name: \"{name}Modules\",\n  platforms: [.iOS(\"{IOS_DEPLOYMENT}\"), .macOS(.v14)],\n  products: [{products}],\n  dependencies: [.package(path: \"BloomRuntime\")],\n  targets: [\n{targets}  ]\n)\n",
        name = program.name
    )
}

/// The URL scheme deep links open the app with: the app id's last part (`nativebench`).
fn url_scheme(id: &str) -> String {
    id.split('.').rev().find(|p| !matches!(*p, "swiftui" | "ios" | "rn")).unwrap_or(id).to_lowercase()
}

fn device_family(program: &Program) -> &'static str {
    if program.app.supports_tablet { "1,2" } else { "1" }
}

// An iPad window can resize in either portrait or landscape. Keep the iPhone's orientation policy unchanged.
const IPAD_ORIENTATIONS: [&str; 4] = [
    "UIInterfaceOrientationPortrait",
    "UIInterfaceOrientationPortraitUpsideDown",
    "UIInterfaceOrientationLandscapeLeft",
    "UIInterfaceOrientationLandscapeRight",
];

pub fn project_yml(program: &Program, id: &str) -> String {
    app_spec(program, id, IOS_DEPLOYMENT, true)
}

fn app_spec(program: &Program, id: &str, deployment: &str, benchmark: bool) -> String {
    let app = app_module(program);
    // The application compiles a small entry point which imports the generated module.
    // Xcode otherwise gives both the same Swift module name when package and target match.
    let mut host_module = format!("{}AppHost", program.name);
    while program.modules.iter().any(|module| module.name == host_module) {
        host_module.push('_');
    }
    // Xcode copies each font in the Resources build phase to the root of the app bundle.
    let fonts: Vec<String> = FONTS.iter().map(|(f, _)| format!("          - {f}")).collect();
    let name = &program.name;
    let test_target = if benchmark {
        format!(
            "  {name}UITests:\n    type: bundle.ui-testing\n    platform: iOS\n    sources:\n      - path: UITests\n    dependencies:\n      - target: {name}\n    settings:\n      base:\n        PRODUCT_BUNDLE_IDENTIFIER: {id}.uitests\n        SWIFT_VERSION: \"6.0\"\n        GENERATE_INFOPLIST_FILE: YES\n        CODE_SIGN_STYLE: Automatic\n        DEVELOPMENT_TEAM: ${{BLOOM_IOS_TEAM}}\n        TEST_TARGET_NAME: {name}\n"
        )
    } else {
        String::new()
    };
    let tests = if benchmark {
        format!("    test:\n      config: Release\n      targets:\n        - {name}UITests\n")
    } else {
        String::new()
    };
    let run = if benchmark { "Release" } else { "Debug" };
    let display_name = program.app.display_name.as_ref().unwrap_or(name);
    let version = program.app.version.as_deref().unwrap_or(if benchmark { "0.1.0" } else { "1.0.0" });
    let build = program.app.build.unwrap_or(1);
    let yaml_string = |value: &str| format!("'{}'", value.replace('\'', "''"));
    format!(
        "# Generated by bloom-native --target swiftui. Do not edit. `xcodegen generate` writes the\n# Xcode project from it.\nname: {name}\noptions:\n  deploymentTarget:\n    iOS: \"{deployment}\"\n  createIntermediateGroups: true\npackages:\n  Modules:\n    path: .\n  BloomRuntime:\n    path: BloomRuntime\ntargets:\n  {name}:\n    type: application\n    platform: iOS\n    sources:\n      - path: App\n    dependencies:\n      - package: Modules\n        product: {app}\n{screensaver_dependency}      - package: BloomRuntime\n        product: Bloom\n      - package: BloomRuntime\n        product: BloomUI\n    settings:\n      base:\n        PRODUCT_BUNDLE_IDENTIFIER: {id}\n        PRODUCT_NAME: {name}\n        PRODUCT_MODULE_NAME: {host_module}\n        SWIFT_VERSION: \"6.0\"\n        TARGETED_DEVICE_FAMILY: \"{family}\"\n        CODE_SIGN_STYLE: Automatic\n        DEVELOPMENT_TEAM: ${{BLOOM_IOS_TEAM}}\n        ENABLE_USER_SCRIPT_SANDBOXING: YES\n        SWIFT_OPTIMIZATION_LEVEL: \"-O\"\n      configs:\n        Debug:\n          SWIFT_OPTIMIZATION_LEVEL: \"-Onone\"\n    info:\n      path: App/Info.plist\n      properties:\n        CFBundleDisplayName: {display}\n        CFBundleShortVersionString: {version}\n        CFBundleVersion: \"{build}\"\n        UILaunchScreen: {{}}\n        UIApplicationSceneManifest:\n          UIApplicationSupportsMultipleScenes: false\n{orientations}        UIAppFonts:\n{fonts}\n        CFBundleURLTypes:\n          - CFBundleURLSchemes: [{scheme}]\n{query_schemes}{transport}{test_target}schemes:\n  {name}:\n    build:\n      targets:\n        {name}: all\n    run:\n      config: {run}\n{tests}",
        family = device_family(program),
        orientations = if program.app.supports_tablet {
            let items: String =
                IPAD_ORIENTATIONS.iter().map(|value| format!("          - {value}\n")).collect();
            format!("        UISupportedInterfaceOrientations~ipad:\n{items}")
        } else {
            String::new()
        },
        display = yaml_string(display_name),
        version = yaml_string(version),
        screensaver_dependency = screensaver_product(program)
            .map(|module| format!("      - package: Modules\n        product: {module}\n"))
            .unwrap_or_default(),
        fonts = fonts.join("\n"),
        scheme = url_scheme(id),
        transport = transport_security_yaml(program),
        // The schemes `InstalledApps` may ask `canOpenURL` about (`queries:`' `.scheme`s): none, no key.
        query_schemes = {
            let listed = program.app.ios_query_schemes();
            if listed.is_empty() {
                String::new()
            } else {
                format!("        LSApplicationQueriesSchemes: [{}]\n", listed.join(", "))
            }
        },
    )
}

/// An object's identifier in the project: 24 hex digits hashed from what it is (`file:App/Fonts/Inter.ttf`), so the
/// same package writes a byte-identical project.
fn object_id(what: &str) -> String {
    let fnv = |seed: u64| {
        what.bytes().fold(seed, |hash, b| (hash ^ u64::from(b)).wrapping_mul(0x0000_0100_0000_01b3))
    };
    format!("{:016X}{:08X}", fnv(0xcbf2_9ce4_8422_2325), fnv(0x84222325_cbf29ce4) as u32)
}

/// A value in the property-list text a project file is written in, quoted unless it is a plain word.
fn pbx_string(value: &str) -> String {
    if !value.is_empty() && value.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '/')) {
        value.to_string()
    } else {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    }
}

/// What the app target carries from `App/`: its Swift sources and the resources copied to the bundle's root
/// (relative to `App/`, `Fonts/InterVariable.ttf`).
struct AppFiles {
    sources: Vec<String>,
    resources: Vec<String>,
}

/// `App/Info.plist`: the app's identity, its fonts, its URL scheme and a plain launch screen.
/// The privacy keys iOS wants before an app may ask for what it uses (the camera, the microphone, the photos): an app that asks
/// without one is killed, so each is written when the app's sources use the API that asks (`Bloom/Permissions.swift` answers
/// `.blocked` without it).
fn usage_descriptions(program: &Program, display: &str) -> String {
    let uses = |needles: &[&str]| {
        program
            .modules
            .iter()
            .filter(|m| !m.std)
            .flat_map(|m| &m.files)
            .any(|f| needles.iter().any(|n| f.source.contains(n)))
    };
    let mut out = String::new();
    let mut key = |name: &str, text: String| {
        let _ = write!(out, "\t<key>{name}</key>\n\t<string>{text}</string>\n");
    };
    if uses(&["CameraController", "CameraPreview", "Permission.camera", ".camera)"]) {
        key(
            "NSCameraUsageDescription",
            format!("{display} uses the camera for the photos and videos you take in it."),
        );
    }
    if uses(&[
        "AudioRecorder",
        "AudioStream",
        "Permission.microphone",
        ".microphone)",
        "startRecording(audio: true",
    ]) {
        key(
            "NSMicrophoneUsageDescription",
            format!("{display} uses the microphone for what you dictate, record and say in a call in it."),
        );
    }
    if uses(&["Permission.photos", ".photos)", "PhotoPicker", "pickPhotos", "saveToPhotos"]) {
        key(
            "NSPhotoLibraryUsageDescription",
            format!("{display} opens your photos when you choose one to share."),
        );
    }
    // `PhotoLibrary.save` adds to the photos and reads none: iOS's add-only key.
    if uses(&["PhotoLibrary.save"]) {
        key(
            "NSPhotoLibraryAddUsageDescription",
            format!("{display} adds the pictures and videos you save to your photos."),
        );
    }
    // `.contacts` and `.calendar` by their own calls, never by the bare token (`Icon(.contacts)` is a glyph).
    if uses(&["DeviceContacts.", "Permissions.request(.contacts)", "Permissions.status(.contacts)"]) {
        key(
            "NSContactsUsageDescription",
            format!("{display} reads your contacts when you ask it to find someone."),
        );
    }
    if uses(&["DeviceCalendar.", "Permissions.request(.calendar)", "Permissions.status(.calendar)"]) {
        // iOS 17's full access to events (the runtime's oldest iOS).
        key(
            "NSCalendarsFullAccessUsageDescription",
            format!("{display} reads your calendar when you ask it about your plans."),
        );
    }
    if uses(&["Geolocation.", "Permission.location", ".location)"]) {
        key(
            "NSLocationWhenInUseUsageDescription",
            format!("{display} uses your location when you add it to what you share."),
        );
        // An app that asks only for the approximate location (`permissions: [.approximateLocation]`) is given reduced accuracy:
        // iOS offers no precise fix, as Android's ACCESS_COARSE_LOCATION alone.
        if program.app.approximate_location_only() {
            out.push_str("\t<key>NSLocationDefaultAccuracyReduced</key>\n\t<true/>\n");
        }
    }
    out
}

/// Whether the app's code (its modules and the packages they import) uses the standard library's `module` (`AudioStream`): the
/// checker lowers every use of it into an import of `.bloom/std/Bloom/<module>.bloom`, as Android's build links what is imported.
fn imports_std(program: &Program, module: &str) -> bool {
    program
        .modules
        .iter()
        .filter(|m| !m.std)
        .flat_map(|m| &m.files)
        .flat_map(|f| &f.lowered.imports)
        .filter_map(crate::imported_std)
        .any(|name| name == module)
}

/// `UIBackgroundModes`, each derived from what the app uses, as Android's manifest permissions are (App Review refuses an app that
/// declares a mode it never uses), and none at all for an app that needs none:
/// - `audio`: a call (`AudioStream`) or a live room (`LiveAudio`) keeps sounding and listening when the person leaves the app or
///   locks the phone;
/// - `remote-notification`: an app that registers for pushes (`Notifications.pushToken`, `.onPushTokenChange`) is woken by a silent
///   one to fetch what it announces.
///
/// `voip` is written by nothing: it is PushKit's VoIP push, which iOS requires the app to report to CallKit as a call the moment it
/// arrives (or it stops delivering them), and no Bloom API receives one yet.
pub(crate) fn background_modes(program: &Program) -> Vec<&'static str> {
    let mut modes = Vec::new();
    if imports_std(program, "AudioStream") || imports_std(program, "LiveAudio") {
        modes.push("audio");
    }
    let pushes = program
        .modules
        .iter()
        .filter(|m| !m.std)
        .flat_map(|m| &m.files)
        .any(|f| f.source.contains("pushToken(") || f.source.contains("onPushTokenChange("));
    if pushes {
        modes.push("remote-notification");
    }
    modes
}

fn background_modes_plist(program: &Program) -> String {
    let modes = background_modes(program);
    if modes.is_empty() {
        return String::new();
    }
    let items: String = modes.iter().map(|mode| format!("\t\t<string>{mode}</string>\n")).collect();
    format!("\t<key>UIBackgroundModes</key>\n\t<array>\n{items}\t</array>\n")
}

/// App Transport Security for `cleartextHosts:` (plain `http://` to a server on the device or the person's network): local
/// networking allowed (`localhost`, a `.local` name), and each other named host an exception. An IP address needs none, as ATS
/// leaves addresses alone. None when the app lists no host.
fn transport_security(program: &Program) -> Option<Vec<String>> {
    let hosts = &program.app.cleartext_hosts;
    if hosts.is_empty() {
        return None;
    }
    Some(
        hosts
            .iter()
            .filter(|h| !bloom_lang::package::is_ip_host(h) && *h != "localhost" && !h.ends_with(".local"))
            .cloned()
            .collect(),
    )
}

fn transport_security_plist(program: &Program) -> String {
    let Some(named) = transport_security(program) else { return String::new() };
    let mut out = String::from(
        "\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n",
    );
    if !named.is_empty() {
        out.push_str("\t\t<key>NSExceptionDomains</key>\n\t\t<dict>\n");
        for host in named {
            out.push_str(&format!(
                "\t\t\t<key>{host}</key>\n\t\t\t<dict>\n\t\t\t\t<key>NSExceptionAllowsInsecureHTTPLoads</key>\n\t\t\t\t<true/>\n\t\t\t</dict>\n"
            ));
        }
        out.push_str("\t\t</dict>\n");
    }
    out.push_str("\t</dict>\n");
    out
}

fn transport_security_yaml(program: &Program) -> String {
    let Some(named) = transport_security(program) else { return String::new() };
    let mut out = String::from("        NSAppTransportSecurity:\n          NSAllowsLocalNetworking: true\n");
    if !named.is_empty() {
        out.push_str("          NSExceptionDomains:\n");
        for host in named {
            out.push_str(&format!(
                "            \"{host}\":\n              NSExceptionAllowsInsecureHTTPLoads: true\n"
            ));
        }
    }
    out
}

fn info_plist(program: &Program) -> String {
    let escape = |value: &str| value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let name = &program.name;
    let display = escape(program.app.display_name.as_deref().unwrap_or(name));
    let version = escape(program.app.version.as_deref().unwrap_or("1.0.0"));
    let build = program.app.build.unwrap_or(1);
    let fonts: String = FONTS.iter().map(|(f, _)| format!("\t\t<string>{f}</string>\n")).collect();
    let usage = usage_descriptions(program, &display);
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<!-- Generated by bloom-native for SwiftUI. Do not edit. -->\n<plist version=\"1.0\">\n<dict>\n\t<key>CFBundleDevelopmentRegion</key>\n\t<string>$(DEVELOPMENT_LANGUAGE)</string>\n\t<key>CFBundleDisplayName</key>\n\t<string>{display}</string>\n\t<key>CFBundleExecutable</key>\n\t<string>$(EXECUTABLE_NAME)</string>\n\t<key>CFBundleIdentifier</key>\n\t<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>\n\t<key>CFBundleInfoDictionaryVersion</key>\n\t<string>6.0</string>\n\t<key>CFBundleName</key>\n\t<string>$(PRODUCT_NAME)</string>\n\t<key>CFBundlePackageType</key>\n\t<string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>\n\t<key>CFBundleShortVersionString</key>\n\t<string>{version}</string>\n\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n{schemes}\t\t\t</array>\n\t\t</dict>\n\t</array>\n\t<key>CFBundleVersion</key>\n\t<string>{build}</string>\n{query_schemes}\t<key>LSRequiresIPhoneOS</key>\n\t<true/>\n{transport}{usage}\t<key>UIAppFonts</key>\n\t<array>\n{fonts}\t</array>\n\t<key>UIApplicationSceneManifest</key>\n\t<dict>\n\t\t<key>UIApplicationSupportsMultipleScenes</key>\n\t\t<false/>\n\t</dict>\n{orientations}{background}\t<key>UILaunchScreen</key>\n\t<dict/>\n</dict>\n</plist>\n",
        transport = transport_security_plist(program),
        orientations = if program.app.supports_tablet {
            let items: String =
                IPAD_ORIENTATIONS.iter().map(|value| format!("\t\t<string>{value}</string>\n")).collect();
            format!("\t<key>UISupportedInterfaceOrientations~ipad</key>\n\t<array>\n{items}\t</array>\n")
        } else {
            String::new()
        },
        background = background_modes_plist(program),
        // The app's URL schemes (`gemies://gemies`), as Android's intent filters: the manifest's, else its name.
        schemes = {
            let listed = if program.app.schemes.is_empty() {
                vec![program.name.to_lowercase()]
            } else {
                program.app.schemes.clone()
            };
            listed.iter().map(|s| format!("\t\t\t\t<string>{}</string>\n", escape(s))).collect::<String>()
        },
        // The other apps' schemes `InstalledApps.isInstalled` asks `canOpenURL` about: iOS answers false for one not listed.
        query_schemes = {
            let listed = program.app.ios_query_schemes();
            if listed.is_empty() {
                String::new()
            } else {
                let items: String =
                    listed.iter().map(|s| format!("\t\t<string>{}</string>\n", escape(s))).collect();
                format!("\t<key>LSApplicationQueriesSchemes</key>\n\t<array>\n{items}\t</array>\n")
            }
        },
    )
}

/// `<Name>.xcodeproj/project.pbxproj`, written by Bloom (no XcodeGen): one iOS application target that compiles
/// `App/`'s sources, copies its resources, and links the app's module and the runtime from the two local Swift packages
/// beside it (`.`, the modules; `BloomRuntime`).
fn pbxproj(program: &Program, id: &str, deployment: &str, files: &AppFiles) -> String {
    let name = &program.name;
    let app = app_module(program);
    let mut host_module = format!("{name}AppHost");
    while program.modules.iter().any(|module| module.name == host_module) {
        host_module.push('_');
    }
    let oid = |what: &str| object_id(&format!("{name}:{what}"));
    let leaf = |path: &str| path.rsplit('/').next().unwrap_or(path).to_string();
    let file_type = |path: &str| match path.rsplit('.').next() {
        Some("swift") => "sourcecode.swift",
        Some("json") => "text.json",
        Some("ttf") => "file",
        Some("plist") => "text.plist.xml",
        _ => "file",
    };
    let mut build_files = String::new();
    let mut references = String::new();
    let mut entry = |path: &str, phase: &str| -> String {
        let (file, build) = (oid(&format!("file:{path}")), oid(&format!("build:{path}")));
        let leaf = leaf(path);
        let _ = writeln!(
            build_files,
            "\t\t{build} /* {leaf} in {phase} */ = {{isa = PBXBuildFile; fileRef = {file} /* {leaf} */; }};"
        );
        let _ = writeln!(
            references,
            "\t\t{file} /* {leaf} */ = {{isa = PBXFileReference; lastKnownFileType = {}; path = {}; sourceTree = \"<group>\"; }};",
            file_type(path),
            pbx_string(&leaf)
        );
        format!("\t\t\t\t{build} /* {leaf} in {phase} */,\n")
    };
    let sources: String = files.sources.iter().map(|p| entry(p, "Sources")).collect();
    let resources: String = files.resources.iter().map(|p| entry(p, "Resources")).collect();
    let plist = oid("file:Info.plist");
    let _ = writeln!(
        references,
        "\t\t{plist} /* Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = \"<group>\"; }};"
    );
    let product = oid("product");
    let _ = writeln!(
        references,
        "\t\t{product} /* {name}.app */ = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = {}; sourceTree = BUILT_PRODUCTS_DIR; }};",
        pbx_string(&format!("{name}.app"))
    );
    // The groups: App/ and its folders (Fonts/), each child by its leaf name.
    let mut groups = String::new();
    let mut folders: BTreeSet<String> = BTreeSet::new();
    let all: Vec<&String> = files.sources.iter().chain(&files.resources).collect();
    for path in &all {
        if let Some((folder, _)) = path.rsplit_once('/') {
            folders.insert(folder.to_string());
        }
    }
    let group_id = |folder: &str| oid(&format!("group:{folder}"));
    let children = |folder: &str| -> String {
        let mut out = String::new();
        for sub in folders.iter().filter(|f| f.rsplit_once('/').map_or("", |(p, _)| p) == folder) {
            let _ = writeln!(out, "\t\t\t\t{} /* {} */,", group_id(sub), leaf(sub));
        }
        for path in &all {
            if path.rsplit_once('/').map_or("", |(p, _)| p) == folder {
                let _ = writeln!(out, "\t\t\t\t{} /* {} */,", oid(&format!("file:{path}")), leaf(path));
            }
        }
        out
    };
    let main = oid("group:main");
    let app_group = oid("group:App");
    let products = oid("group:Products");
    let _ = writeln!(
        groups,
        "\t\t{main} = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n\t\t\t\t{app_group} /* App */,\n\t\t\t\t{products} /* Products */,\n\t\t\t);\n\t\t\tsourceTree = \"<group>\";\n\t\t}};"
    );
    let _ = writeln!(
        groups,
        "\t\t{app_group} /* App */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n{}\t\t\t\t{plist} /* Info.plist */,\n\t\t\t);\n\t\t\tpath = App;\n\t\t\tsourceTree = \"<group>\";\n\t\t}};",
        children("")
    );
    for folder in &folders {
        let _ = writeln!(
            groups,
            "\t\t{} /* {} */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n{}\t\t\t);\n\t\t\tpath = {};\n\t\t\tsourceTree = \"<group>\";\n\t\t}};",
            group_id(folder),
            leaf(folder),
            children(folder),
            pbx_string(&leaf(folder))
        );
    }
    let _ = writeln!(
        groups,
        "\t\t{products} /* Products */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n\t\t\t\t{product} /* {name}.app */,\n\t\t\t);\n\t\t\tname = Products;\n\t\t\tsourceTree = \"<group>\";\n\t\t}};"
    );
    // The packages and the products the app links: its module, Bloom and BloomUI.
    let (modules, runtime) = (oid("package:Modules"), oid("package:BloomRuntime"));
    let screensaver = screensaver_product(program);
    let mut linked = vec![(app.as_str(), &modules), ("Bloom", &runtime), ("BloomUI", &runtime)];
    // The app's screensaver, when its module is another (docs/screensaver.mdx).
    if let Some(module) = &screensaver {
        linked.insert(1, (module.as_str(), &modules));
    }
    let mut frameworks = String::new();
    let mut product_refs = String::new();
    let mut product_deps = String::new();
    for (product_name, package) in linked {
        let (dep, build) = (oid(&format!("product:{product_name}")), oid(&format!("link:{product_name}")));
        let _ = writeln!(
            build_files,
            "\t\t{build} /* {product_name} in Frameworks */ = {{isa = PBXBuildFile; productRef = {dep} /* {product_name} */; }};"
        );
        let _ = writeln!(frameworks, "\t\t\t\t{build} /* {product_name} in Frameworks */,");
        let _ = writeln!(product_refs, "\t\t\t\t{dep} /* {product_name} */,");
        let _ = writeln!(
            product_deps,
            "\t\t{dep} /* {product_name} */ = {{\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tpackage = {package};\n\t\t\tproductName = {};\n\t\t}};",
            pbx_string(product_name)
        );
    }
    let (sources_phase, frameworks_phase, resources_phase) =
        (oid("phase:Sources"), oid("phase:Frameworks"), oid("phase:Resources"));
    let target = oid("target");
    let project = oid("project");
    let (project_configs, target_configs) = (oid("configs:project"), oid("configs:target"));
    let display_version = program.app.version.as_deref().unwrap_or("1.0.0");
    let configuration = |owner: &str, config: &str| -> String {
        let debug = config == "Debug";
        let settings = if owner == "project" {
            let mut s = vec![
                ("ALWAYS_SEARCH_USER_PATHS", "NO".to_string()),
                ("CLANG_ENABLE_MODULES", "YES".into()),
                ("ENABLE_STRICT_OBJC_MSGSEND", "YES".into()),
                ("IPHONEOS_DEPLOYMENT_TARGET", deployment.to_string()),
                ("SDKROOT", "iphoneos".into()),
            ];
            if debug {
                s.extend([
                    ("DEBUG_INFORMATION_FORMAT", "dwarf".to_string()),
                    ("ENABLE_TESTABILITY", "YES".into()),
                    ("GCC_OPTIMIZATION_LEVEL", "0".into()),
                    ("ONLY_ACTIVE_ARCH", "YES".into()),
                    ("SWIFT_ACTIVE_COMPILATION_CONDITIONS", "DEBUG $(inherited)".into()),
                ]);
            } else {
                s.extend([
                    ("DEBUG_INFORMATION_FORMAT", "dwarf-with-dsym".to_string()),
                    ("SWIFT_COMPILATION_MODE", "wholemodule".into()),
                    ("VALIDATE_PRODUCT", "YES".into()),
                ]);
            }
            s
        } else {
            vec![
                ("CODE_SIGN_STYLE", "Automatic".to_string()),
                ("CURRENT_PROJECT_VERSION", program.app.build.unwrap_or(1).to_string()),
                ("DEVELOPMENT_TEAM", "$(BLOOM_IOS_TEAM)".into()),
                ("ENABLE_USER_SCRIPT_SANDBOXING", "YES".into()),
                ("INFOPLIST_FILE", "App/Info.plist".into()),
                ("LD_RUNPATH_SEARCH_PATHS", "$(inherited) @executable_path/Frameworks".into()),
                ("MARKETING_VERSION", display_version.to_string()),
                ("PRODUCT_BUNDLE_IDENTIFIER", id.to_string()),
                ("PRODUCT_MODULE_NAME", host_module.clone()),
                ("PRODUCT_NAME", name.clone()),
                ("SWIFT_OPTIMIZATION_LEVEL", if debug { "-Onone" } else { "-O" }.into()),
                ("SWIFT_VERSION", "6.0".into()),
                ("TARGETED_DEVICE_FAMILY", device_family(program).into()),
            ]
        };
        let body: String =
            settings.iter().map(|(k, v)| format!("\t\t\t\t{k} = {};\n", pbx_string(v))).collect();
        format!(
            "\t\t{} /* {config} */ = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n{body}\t\t\t}};\n\t\t\tname = {config};\n\t\t}};\n",
            oid(&format!("config:{owner}:{config}"))
        )
    };
    let configurations: String = ["project", "target"]
        .iter()
        .flat_map(|owner| ["Debug", "Release"].map(|config| configuration(owner, config)))
        .collect();
    let list = |owner: &str, of: &str, id: &str| {
        format!(
            "\t\t{id} /* Build configuration list for {of} */ = {{\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n\t\t\t\t{} /* Debug */,\n\t\t\t\t{} /* Release */,\n\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t}};\n",
            oid(&format!("config:{owner}:Debug")),
            oid(&format!("config:{owner}:Release"))
        )
    };
    let phase = |id: &str, isa: &str, label: &str, files: &str| {
        format!(
            "\t\t{id} /* {label} */ = {{\n\t\t\tisa = {isa};\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n{files}\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n"
        )
    };
    let mut out = String::from(
        "// !$*UTF8*$!\n// Generated by bloom-native --target swiftui. Do not edit.\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 60;\n\tobjects = {\n\n",
    );
    let _ = write!(out, "/* Begin PBXBuildFile section */\n{build_files}/* End PBXBuildFile section */\n\n");
    let _ = write!(
        out,
        "/* Begin PBXFileReference section */\n{references}/* End PBXFileReference section */\n\n"
    );
    let _ = write!(
        out,
        "/* Begin PBXFrameworksBuildPhase section */\n{}/* End PBXFrameworksBuildPhase section */\n\n",
        phase(&frameworks_phase, "PBXFrameworksBuildPhase", "Frameworks", &frameworks)
    );
    let _ = write!(out, "/* Begin PBXGroup section */\n{groups}/* End PBXGroup section */\n\n");
    let _ = write!(
        out,
        "/* Begin PBXNativeTarget section */\n\t\t{target} /* {name} */ = {{\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = {target_configs};\n\t\t\tbuildPhases = (\n\t\t\t\t{sources_phase} /* Sources */,\n\t\t\t\t{frameworks_phase} /* Frameworks */,\n\t\t\t\t{resources_phase} /* Resources */,\n\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = {qname};\n\t\t\tpackageProductDependencies = (\n{product_refs}\t\t\t);\n\t\t\tproductName = {qname};\n\t\t\tproductReference = {product} /* {name}.app */;\n\t\t\tproductType = \"com.apple.product-type.application\";\n\t\t}};\n/* End PBXNativeTarget section */\n\n",
        qname = pbx_string(name)
    );
    let _ = write!(
        out,
        "/* Begin PBXProject section */\n\t\t{project} /* Project object */ = {{\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {{\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t\tLastSwiftUpdateCheck = 2600;\n\t\t\t\tLastUpgradeCheck = 2600;\n\t\t\t}};\n\t\t\tbuildConfigurationList = {project_configs};\n\t\t\tcompatibilityVersion = \"Xcode 15.0\";\n\t\t\tdevelopmentRegion = en;\n\t\t\thasScannedForEncodings = 0;\n\t\t\tknownRegions = (\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n\t\t\tmainGroup = {main};\n\t\t\tpackageReferences = (\n\t\t\t\t{modules} /* XCLocalSwiftPackageReference \".\" */,\n\t\t\t\t{runtime} /* XCLocalSwiftPackageReference \"BloomRuntime\" */,\n\t\t\t);\n\t\t\tproductRefGroup = {products} /* Products */;\n\t\t\tprojectDirPath = \"\";\n\t\t\tprojectRoot = \"\";\n\t\t\ttargets = (\n\t\t\t\t{target} /* {name} */,\n\t\t\t);\n\t\t}};\n/* End PBXProject section */\n\n"
    );
    let _ = write!(
        out,
        "/* Begin PBXResourcesBuildPhase section */\n{}/* End PBXResourcesBuildPhase section */\n\n",
        phase(&resources_phase, "PBXResourcesBuildPhase", "Resources", &resources)
    );
    let _ = write!(
        out,
        "/* Begin PBXSourcesBuildPhase section */\n{}/* End PBXSourcesBuildPhase section */\n\n",
        phase(&sources_phase, "PBXSourcesBuildPhase", "Sources", &sources)
    );
    let _ = write!(
        out,
        "/* Begin XCBuildConfiguration section */\n{configurations}/* End XCBuildConfiguration section */\n\n"
    );
    let _ = write!(
        out,
        "/* Begin XCConfigurationList section */\n{}{}/* End XCConfigurationList section */\n\n",
        list("project", &format!("PBXProject \"{name}\""), &project_configs),
        list("target", &format!("PBXNativeTarget \"{name}\""), &target_configs)
    );
    let _ = write!(
        out,
        "/* Begin XCLocalSwiftPackageReference section */\n\t\t{modules} /* XCLocalSwiftPackageReference \".\" */ = {{\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = .;\n\t\t}};\n\t\t{runtime} /* XCLocalSwiftPackageReference \"BloomRuntime\" */ = {{\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = BloomRuntime;\n\t\t}};\n/* End XCLocalSwiftPackageReference section */\n\n"
    );
    let _ = write!(
        out,
        "/* Begin XCSwiftPackageProductDependency section */\n{product_deps}/* End XCSwiftPackageProductDependency section */\n\t}};\n\trootObject = {project} /* Project object */;\n}}\n"
    );
    out
}

/// The shared scheme `xcodebuild -scheme <Name>` builds and runs: the app target, Debug to run, Release to archive.
fn xcscheme(program: &Program) -> String {
    let name = &program.name;
    let target = object_id(&format!("{name}:target"));
    let escape = |value: &str| value.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;");
    let reference = format!(
        "<BuildableReference BuildableIdentifier = \"primary\" BlueprintIdentifier = \"{target}\" BuildableName = \"{app}.app\" BlueprintName = \"{app}\" ReferencedContainer = \"container:{app}.xcodeproj\"></BuildableReference>",
        app = escape(name)
    );
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<Scheme LastUpgradeVersion = \"2600\" version = \"1.7\">\n  <BuildAction parallelizeBuildables = \"YES\" buildImplicitDependencies = \"YES\">\n    <BuildActionEntries>\n      <BuildActionEntry buildForTesting = \"YES\" buildForRunning = \"YES\" buildForProfiling = \"YES\" buildForArchiving = \"YES\" buildForAnalyzing = \"YES\">\n        {reference}\n      </BuildActionEntry>\n    </BuildActionEntries>\n  </BuildAction>\n  <TestAction buildConfiguration = \"Debug\" selectedDebuggerIdentifier = \"Xcode.DebuggerFoundation.Debugger.LLDB\" selectedLauncherIdentifier = \"Xcode.DebuggerFoundation.Launcher.LLDB\" shouldUseLaunchSchemeArgsEnv = \"YES\"></TestAction>\n  <LaunchAction buildConfiguration = \"Debug\" selectedDebuggerIdentifier = \"Xcode.DebuggerFoundation.Debugger.LLDB\" selectedLauncherIdentifier = \"Xcode.DebuggerFoundation.Launcher.LLDB\" launchStyle = \"0\" useCustomWorkingDirectory = \"NO\" ignoresPersistentStateOnLaunch = \"NO\" debugDocumentVersioning = \"YES\" debugServiceExtension = \"internal\" allowLocationSimulation = \"YES\">\n    <BuildableProductRunnable runnableDebuggingMode = \"0\">\n      {reference}\n    </BuildableProductRunnable>\n  </LaunchAction>\n  <ProfileAction buildConfiguration = \"Release\" shouldUseLaunchSchemeArgsEnv = \"YES\" savedToolIdentifier = \"\" useCustomWorkingDirectory = \"NO\" debugDocumentVersioning = \"YES\">\n    <BuildableProductRunnable runnableDebuggingMode = \"0\">\n      {reference}\n    </BuildableProductRunnable>\n  </ProfileAction>\n  <AnalyzeAction buildConfiguration = \"Debug\"></AnalyzeAction>\n  <ArchiveAction buildConfiguration = \"Release\" revealArchiveInOrganizer = \"YES\"></ArchiveAction>\n</Scheme>\n"
    )
}

/// The name the app's string catalogs carry in its bundle, before the locale (`bloom-localizable-es.json`).
const CATALOG_PREFIX: &str = "bloom-localizable-";

/// Registers the catalogs the app carries, as the web registers them (`registerCatalog`) and the Android
/// build does from its assets (`registerBundledCatalogs`).
const CATALOGS_SWIFT: &str = "// Generated by bloom-native --target swiftui. Do not edit.\n//\n// The string catalogs the app carries (`bloom-localizable-<locale>.json`: the package's and those of\n// the packages it depends on by `path:`), registered before the first frame.\nimport Foundation\nimport Bloom\n\nfunc registerBundledCatalogs() {\n  let prefix = \"bloom-localizable-\"\n  for url in Bundle.main.urls(forResourcesWithExtension: \"json\", subdirectory: nil) ?? [] {\n    let name = url.deletingPathExtension().lastPathComponent\n    guard name.hasPrefix(prefix), let text = try? String(contentsOf: url, encoding: .utf8),\n      let catalog = try? JSON.parse(text) else { continue }\n    registerLocalizations(String(name.dropFirst(prefix.count)), catalog)\n  }\n}\n";

fn app_swift(program: &Program, catalogs: bool) -> String {
    let app = app_module(program);
    // With string catalogs, they are registered before the first frame (`BloomCatalogs.swift`).
    let init = if catalogs { "  init() { registerBundledCatalogs() }\n" } else { "" };
    // The app's screensaver (docs/screensaver.mdx): the in-app host over everything the app draws, with its idle and its view.
    let (screensaver_import, screensaver_host) =
        match (&program.app.screensaver, screensaver_module(program), screensaver_on(program)) {
            (Some(settings), Some(module), Some(only)) => (
                if module == app { String::new() } else { format!("import {module}\n") },
                format!(
                    "\n        .bloomScreensaverHost(idle: {}{}) {{ Screensaver() }}",
                    settings.idle,
                    only.map(|f| format!(", formFactor: \"{f}\"")).unwrap_or_default()
                ),
            ),
            _ => (String::new(), String::new()),
        };
    format!(
        "// Generated by bloom-native --target swiftui. Do not edit.\n//\n// The app: the package's `App` view, in Bloom's theme (the app's colour preset, else `oxy`; the system's scheme).\nimport SwiftUI\nimport BloomUI\nimport {app}\n{screensaver_import}\n@main\nstruct {name}Main: SwiftUI.App {{\n  @StateObject private var connection = BloomAppConnection()\n{init}  var body: some Scene {{\n    WindowGroup {{\n      BloomThemeProvider(preset: {preset}) {{\n        BloomConnectionFrame(connection: connection) {{\n          {app}.App()\n        }}\n        .bloomSheetHost()\n        .bloomKeyboardOverlayHost()\n        .bloomToastHost()\n        .bloomSnapshotHost(){screensaver_host}\n      }}\n    }}\n  }}\n}}\n",
        name = program.name,
        // The app's own colour (`colorPreset` in its manifest), the page before its root names one, as the web's first paint.
        preset = program
            .app
            .color_preset
            .as_deref()
            .map(|p| format!(".init(rawValue: \"{}\") ?? .oxy", p.replace('"', "")))
            .unwrap_or_else(|| ".oxy".into()),
    )
}

/// The bench as XCTest measures it, the same four numbers as the Android bench
/// (bench/native/bench.sh): cold start, scroll hitches over 30 fast flings, memory after the
/// feed, and the toggle (the app's own `BENCH toggle <ms>` lines, from `.onChange`).
fn bench_tests(program: &Program) -> String {
    format!(
        r#"// Generated by bloom-native --target swiftui. Do not edit.
//
// `xcodebuild test -scheme {name} -destination …` (bench/native/swiftui-bench.sh), Release.
import XCTest

final class {name}Bench: XCTestCase {{
  override func setUp() {{ continueAfterFailure = false }}

  /// Cold start, to the first frame the app answers in (XCTApplicationLaunchMetric), 5 runs.
  func testColdStart() {{
    let options = XCTMeasureOptions()
    options.iterationCount = 5
    measure(metrics: [XCTApplicationLaunchMetric(waitUntilResponsive: true)], options: options) {{
      XCUIApplication().launch()
    }}
  }}

  /// 30 fast flings down the 500 rows: hitch time ratio and frame rate (the scroll's
  /// signposts), and memory.
  func testFeedScroll() {{
    let app = XCUIApplication()
    app.launch()
    let list = app.collectionViews.firstMatch
    XCTAssertTrue(list.waitForExistence(timeout: 10))
    let options = XCTMeasureOptions()
    options.iterationCount = 5
    measure(metrics: [XCTOSSignpostMetric.scrollingAndDecelerationMetric, XCTMemoryMetric(application: app)], options: options) {{
      for _ in 0..<30 {{ list.swipeUp(velocity: .fast) }}
    }}
  }}

  /// The Settings tab, then 20 taps on the first switch, 1.2 s apart; the app prints
  /// `BENCH toggle <ms>` for each (handler to committed update), in its console.
  func testToggle() {{
    let app = XCUIApplication()
    app.launch()
    app.tabBars.buttons.element(boundBy: 1).tap()
    let toggle = app.buttons["Push notifications"]
    XCTAssertTrue(toggle.waitForExistence(timeout: 10))
    for _ in 0..<20 {{
      toggle.tap()
      Thread.sleep(forTimeInterval: 1.2)
    }}
  }}
}}
"#,
        name = program.name
    )
}

/// Fabric glue is generated beside the Swift package so standalone SwiftUI apps never link RN.
fn write_islands_host(dir: &Path, islands: &[String]) -> Result<(), String> {
    if islands.is_empty() {
        return Ok(());
    }
    macro_rules! host_file {
        ($name:literal) => {
            include_str!(concat!("../../../../../stdlib/Bloom/Native/BloomIsland/ios/", $name))
        };
    }
    for (to, source) in [
        ("ios/BloomIslandComponentView.mm", host_file!("BloomIslandComponentView.mm")),
        ("ios/BloomIslandsModule.h", host_file!("BloomIslandsModule.h")),
        ("ios/BloomIslandsModule.mm", host_file!("BloomIslandsModule.mm")),
        ("specs/BloomIslandViewNativeComponent.ts", host_file!("BloomIslandViewNativeComponent.ts")),
        ("BloomIslandHost.rb", host_file!("BloomIslandHost.rb")),
    ] {
        write(&dir.join(to), source)?;
    }
    let imports = islands.iter().map(|name| format!("import {name}")).collect::<Vec<_>>().join("\n");
    let calls = islands.iter().map(|name| format!("    {name}__register()")).collect::<Vec<_>>().join("\n");
    let bridge = host_file!("BloomIslandBridge.swift.template")
        .replace("__IMPORTS__", &imports)
        .replace("__REGISTER__", &calls);
    write(&dir.join("ios/BloomIslandBridge.swift"), &bridge)?;
    let products = islands.iter().map(|name| format!("\"{name}\"")).collect::<Vec<_>>().join(", ");
    write(&dir.join("islands.json"), &format!("[{products}]\n"))?;
    write(
        &dir.join("BloomIsland.podspec"),
        "require_relative 'BloomIslandHost'\nbloom_island_podspec(__dir__).tap { |s| s.ios.deployment_target = '17.0' }\n",
    )?;
    write(
        &dir.join("react-native.config.js"),
        "module.exports = { dependency: { platforms: { android: null } } };\n",
    )?;
    write(
        &dir.join("package.json"),
        r#"{
  "name": "bloom-native-islands-ios",
  "version": "1.0.0",
  "private": true,
  "codegenConfig": {
    "name": "BloomIslandSpec",
    "type": "components",
    "jsSrcsDir": "specs",
    "ios": { "componentProvider": { "BloomIsland": "BloomIslandComponentView" } }
  }
}
"#,
    )
}

/// Writes the shared Swift package for an app or a set of islands in an existing host.
pub fn write_library(dir: &Path, program: &Program, emitted: &[Emitted]) -> Result<(), String> {
    write(&dir.join("Package.swift"), &package_swift(program))?;
    for file in emitted {
        write(&dir.join(&file.path), &file.text)?;
    }
    write_islands_host(&dir.join("ReactNative"), &program.islands)?;
    for (path, bytes) in RUNTIME {
        write_bytes(&dir.join("BloomRuntime").join(path), bytes)?;
    }
    Ok(())
}

/// Writes the project at `dir` around `emitted` (the backend's files, `Sources/<Module>/…`).
pub fn write_project(dir: &Path, program: &Program, emitted: &[Emitted], id: &str) -> Result<(), String> {
    project(dir, program, emitted, id, IOS_DEPLOYMENT, true)
}

/// Embed the same SwiftUI modules and runtime in a normal application target.
pub fn write_app_project(
    dir: &Path,
    program: &Program,
    emitted: &[Emitted],
    id: &str,
    minimum: u32,
) -> Result<(), String> {
    let deployment = if minimum <= 17 { IOS_DEPLOYMENT.into() } else { format!("{minimum}.0") };
    project(dir, program, emitted, id, &deployment, false)
}

fn project(
    dir: &Path,
    program: &Program,
    emitted: &[Emitted],
    id: &str,
    deployment: &str,
    benchmark: bool,
) -> Result<(), String> {
    write_library(dir, program, emitted)?;
    let mut files = AppFiles { sources: Vec::new(), resources: Vec::new() };
    // The string catalogs (the app's merged with its `path:` dependencies'), each a resource of the app
    // (`bloom-localizable-<locale>.json`, at the bundle's root as Xcode copies it), registered at launch.
    let catalogs = bloom_lang::i18n::build_catalog_files(&program.root);
    for file in &catalogs {
        let path = format!("{CATALOG_PREFIX}{}.json", file.locale);
        write(&dir.join("App").join(&path), &file.text)?;
        files.resources.push(path);
    }
    if !catalogs.is_empty() {
        write(&dir.join("App/BloomCatalogs.swift"), CATALOGS_SWIFT)?;
        files.sources.push("BloomCatalogs.swift".into());
    }
    let entry = format!("{}App.swift", program.name);
    write(&dir.join("App").join(&entry), &app_swift(program, !catalogs.is_empty()))?;
    files.sources.push(entry);
    write(
        &dir.join("App/BloomConnectionFrame.swift"),
        include_str!("../../templates/ios/BloomConnectionFrame.swift"),
    )?;
    files.sources.push("BloomConnectionFrame.swift".into());
    write_bytes(
        &dir.join("App/bloom-connection-messages.json"),
        include_bytes!("../../../../../runtime/assets/connection-messages.json"),
    )?;
    files.resources.push("bloom-connection-messages.json".into());
    for (font, bytes) in FONTS {
        let to = dir.join("App/Fonts").join(font);
        write_bytes(&to, bytes)?;
        files.resources.push(format!("Fonts/{font}"));
    }
    // The agent presets' baked frames (`<preset>.still.bav`, `.loops.bav`), packed only into an app that draws an `AgentAvatar`
    // (BloomUI's AgentAvatar.swift reads them from the bundle, as Android's from its assets).
    let _ = std::fs::remove_dir_all(dir.join("App/Avatars"));
    if crate::android::uses_avatars(program) {
        for (name, bytes) in crate::android::AVATAR_FRAMES {
            write_bytes(&dir.join("App/Avatars").join(name), bytes)?;
            files.resources.push(format!("Avatars/{name}"));
        }
    }
    // The files the app packs (`App(resources:)`), at the bundle's root under their own names: an `Image("name")` finds
    // `name.<ext>` there (BloomUI's ImagePipeline), as Android's runtime finds `resources/name.<ext>` in its assets.
    let _ = std::fs::remove_dir_all(dir.join("App/Resources"));
    for from in program.bundled_resources() {
        let bytes = std::fs::read(&from).map_err(|e| format!("the resource {}: {e}", from.display()))?;
        let name = from.file_name().unwrap_or_default().to_string_lossy().into_owned();
        write_bytes(&dir.join("App/Resources").join(&name), &bytes)?;
        files.resources.push(format!("Resources/{name}"));
    }
    if benchmark {
        // The bench keeps its XcodeGen spec: its UI-test target and Release run are measured by bench/native.
        write(&dir.join("project.yml"), &app_spec(program, id, deployment, benchmark))?;
        write(&dir.join(format!("UITests/{}Bench.swift", program.name)), &bench_tests(program))?;
        write(&dir.join(".gitignore"), "*.xcodeproj/\n.build/\nDerivedData/\n")?;
    } else {
        // An app's project is written here, whole: `xcodebuild` builds it with nothing else installed.
        let project = dir.join(format!("{}.xcodeproj", program.name));
        write(&dir.join("App/Info.plist"), &info_plist(program))?;
        write(&project.join("project.pbxproj"), &pbxproj(program, id, deployment, &files))?;
        write(
            &project.join(format!("xcshareddata/xcschemes/{}.xcscheme", program.name)),
            &xcscheme(program),
        )?;
        write(&dir.join(".gitignore"), ".build/\nDerivedData/\n")?;
    }
    Ok(())
}
