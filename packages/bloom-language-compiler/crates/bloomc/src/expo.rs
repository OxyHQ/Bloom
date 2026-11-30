//! `bloom build` and `bloom run`: the generated app underneath (ADR 0002, section 2).
//!
//! For phase A the platform build is an Expo app that `bloom` writes to
//! `.bloom/build/` (its `package.json`, `app.json`, Metro, Babel, Jest and TS
//! config, wired with the compiler's Metro adapter) and drives: `expo export`
//! for the web, `expo prebuild` and Gradle for Android. It is regenerated on
//! every build, never edited, and git-ignored. iOS is phase F.

use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::{Platform, TargetKind};

use crate::project::{CheckOptions, Package, check_modules, write};

/// The Bloom release this toolchain builds against (`bloom new` writes it).
pub const BLOOM_VERSION: &str = "23.13.0";

/// The runtime under a Bloom app, pinned as Bloom's own repository pins it
/// (a test keeps this table equal to Bloom's `package.json` files).
pub const RUNTIME: &[(&str, &str)] = &[
    ("@oxy.so/bloom", BLOOM_VERSION),
    // The release the DOM renderer's output imports its runtime from (`/dom`): one constant.
    ("@oxy.so/bloom-language", bloom_lang::dom_runtime::LANGUAGE_VERSION),
    ("@oxy.so/bloom-language-compiler", "1.13.0"),
    ("expo", "~58.0.23"),
    ("expo-blur", "~58.0.5"),
    ("expo-font", "~58.0.11"),
    ("expo-haptics", "~58.0.7"),
    ("expo-image", "~58.0.18"),
    ("expo-router", "~58.0.30"),
    ("react", "19.3.0"),
    ("react-dom", "19.3.0"),
    ("react-native", "0.88.1"),
    ("react-native-gesture-handler", "~3.3.0"),
    ("react-native-reanimated", "4.7.1"),
    ("react-native-safe-area-context", "~5.11.1"),
    ("react-native-screens", "~4.30.1"),
    ("react-native-svg", "15.16.0"),
    ("react-native-web", "~0.21.4"),
    ("react-native-worklets", "0.13.0"),
];

/// The native backends of the standard library's stores (`KeyValueStore` on SQLite,
/// `SecureStore` on the keystore, `FileStore` on the app's documents), required only by
/// its runtime file (`stdlib/Bloom/runtime.ts`) and only on native platforms. They are
/// the app's runtime, not Bloom's: Bloom's own `package.json` does not list them (phase F
/// replaces them with Bloom native modules). Pinned as Mention pins them.
pub const STDLIB_NATIVE: &[(&str, &str)] =
    &[("expo-file-system", "~58.0.13"), ("expo-secure-store", "~58.0.2"), ("expo-sqlite", "~58.0.15")];

/// The data layer under the standard library's `@Model`, `@Query`, `Source` and `Action`
/// (`stdlib/Bloom/models.ts`), its SQLite copy on `expo-sqlite` above. Bloom's own package.
pub const STDLIB_DATA: &[(&str, &str)] = &[("@oxy.so/bloom-data", "0.1.3")];

/// The native modules of today's router under `NavigationStack`: Bloom's tab pager swipes
/// and selects its pages on `react-native-pager-view` (Bloom's optional peer, which an app
/// without it lacks: its tabs would not change). Pinned as Mention pins it.
pub const ROUTER_NATIVE: &[(&str, &str)] = &[("react-native-pager-view", "9.0.11")];

/// Build tools, not shipped in the app.
pub const TOOLS: &[(&str, &str)] = &[
    ("typescript", "~6.0.3"),
    ("@types/react", "~19.3.0"),
    ("jest", "^30.5.2"),
    ("babel-plugin-react-compiler", "1.0.0"),
];

/// First-party packages, exempt from the quarantine (as in every Oxy repo's bunfig).
const FIRST_PARTY: &[&str] = &[
    "@oxy.so/bloom",
    "@oxy.so/bloom-data",
    "@oxy.so/bloom-language",
    "@oxy.so/bloom-language-compiler",
    "@oxy.so/bloom-language-compiler-darwin-arm64",
    "@oxy.so/bloom-language-compiler-darwin-x64",
    "@oxy.so/bloom-language-compiler-linux-arm64-gnu",
    "@oxy.so/bloom-language-compiler-linux-x64-gnu",
    "@oxy.so/bloom-language-compiler-wasm32-wasi",
    "@oxy.so/bloom-language-compiler-win32-x64-msvc",
];

/// How a build runs.
pub struct Mode {
    pub release: bool,
    /// Android through Expo's prebuild and modules (`--with-expo`), not Bloom's own project.
    pub with_expo: bool,
    /// Write the native project and stop, without building it (`--generate`).
    pub generate: bool,
    /// A store release (`--store`): the AAB and one APK per ABI (`android::build`).
    pub store: bool,
    pub device: Option<String>,
    pub jobs: usize,
    pub allow_ts_imports: bool,
}

impl Mode {
    pub(crate) fn new(args: &crate::Args, check: &CheckOptions) -> Mode {
        Mode {
            release: args.release,
            with_expo: args.with_expo,
            generate: args.generate,
            store: args.store,
            device: args.device.clone(),
            jobs: check.jobs,
            allow_ts_imports: check.allow_ts_imports,
        }
    }
}

const IOS: &str = "iOS builds come with phase F (ADR 0002, section 7: the Bloom platform without Expo); for now build web or android";

fn platform_check(package: &Package, platform: &str) -> Result<(), String> {
    let wanted = match platform {
        "web" => Platform::Web,
        "android" => Platform::Android(0),
        "ios" => return Err(IOS.into()),
        other => return Err(format!("no platform `{other}`: use web or android")),
    };
    let listed = package
        .manifest
        .platforms
        .iter()
        .any(|p| std::mem::discriminant(p) == std::mem::discriminant(&wanted));
    if !listed {
        return Err(format!("Package.bloom does not list `.{platform}` in `platforms:`"));
    }
    Ok(())
}

/// `bloom build <platform>`: check, generate, install, build.
pub fn build(package: &Package, platform: &str, mode: &Mode) -> Result<bool, String> {
    platform_check(package, platform)?;
    if platform == "android" && !mode.with_expo {
        return crate::android::build(package, mode).map(|apk| apk.is_some());
    }
    let options = CheckOptions { jobs: mode.jobs, tsc: false, allow_ts_imports: mode.allow_ts_imports };
    if !check_modules(package, &options, false)?.ok {
        return Ok(false);
    }
    generate(package)?;
    crate::deps::install(package)?;
    let build = package.build_dir();
    let dist = package.dot().join("dist").join(platform);
    match platform {
        "web" => {
            run_in(
                &build,
                "bun",
                &["x", "expo", "export", "--platform", "web", "--output-dir", &dist.to_string_lossy()],
            )?;
            println!("bloom: web build in {}", shown_rel(package, &dist));
        }
        _ => {
            let apk = android_build(package, mode.release)?;
            println!("bloom: Android build in {}", shown_rel(package, &apk));
        }
    }
    Ok(true)
}

/// `bloom run <platform>`: build and start, on a browser or the emulator.
pub fn run(package: &Package, platform: &str, mode: &Mode) -> Result<bool, String> {
    platform_check(package, platform)?;
    if platform == "android" && !mode.with_expo {
        return crate::android::run(package, mode);
    }
    let build = package.build_dir();
    match (platform, mode.release) {
        ("web", false) | ("android", false) => {
            let options =
                CheckOptions { jobs: mode.jobs, tsc: false, allow_ts_imports: mode.allow_ts_imports };
            if !check_modules(package, &options, false)?.ok {
                return Ok(false);
            }
            generate(package)?;
            crate::deps::install(package)?;
            if platform == "web" {
                // Metro's dev server, with fast refresh.
                run_in(&build, "bun", &["x", "expo", "start", "--web"])?;
            } else {
                let serial = device(mode)?;
                prebuild(package)?;
                run_in(&build, "bun", &["x", "expo", "run:android", "--device", &serial])?;
            }
            Ok(true)
        }
        ("web", true) => {
            if !self::build(package, "web", mode)? {
                return Ok(false);
            }
            run_in(&build, "bun", &["x", "expo", "serve", "--port", "8081"])?;
            Ok(true)
        }
        _ => {
            if !self::build(package, "android", mode)? {
                return Ok(false);
            }
            let serial = device(mode)?;
            let apk = package.dot().join("dist/android").join(format!("{}.apk", package.manifest.name));
            let id = application_id(package);
            run_in(&build, "adb", &["-s", &serial, "install", "-r", &apk.to_string_lossy()])?;
            run_in(
                &build,
                "adb",
                &["-s", &serial, "shell", "am", "start", "-n", &format!("{id}/.MainActivity")],
            )?;
            println!("bloom: started {id} on {serial}");
            Ok(true)
        }
    }
}

/// The device to run on: `--device`, `$ANDROID_SERIAL`, else the one running emulator.
/// A phone is used only when named: `bloom run` never picks one by itself.
pub(crate) fn device(mode: &Mode) -> Result<String, String> {
    if let Some(serial) = mode.device.clone().or_else(|| std::env::var("ANDROID_SERIAL").ok()) {
        return Ok(serial);
    }
    let out = Command::new("adb").arg("devices").output().map_err(|e| format!("adb: {e}"))?;
    let listed = String::from_utf8_lossy(&out.stdout);
    let emulators: Vec<&str> = listed
        .lines()
        .skip(1)
        .filter_map(|l| l.split_once('\t'))
        .filter(|(serial, state)| serial.starts_with("emulator-") && *state == "device")
        .map(|(serial, _)| serial)
        .collect();
    match emulators.as_slice() {
        [one] => Ok(one.to_string()),
        [] => Err("no Android emulator is running: start one (`emulator -avd <name>`), or name a device with --device".into()),
        _ => Err(format!("{} emulators are running: name one with --device", emulators.len())),
    }
}

fn android_build(package: &Package, release: bool) -> Result<PathBuf, String> {
    prebuild(package)?;
    let android = package.build_dir().join("android");
    let variant = if release { "Release" } else { "Debug" };
    let abis = std::env::var("BLOOM_ANDROID_ABIS").unwrap_or_else(|_| "x86_64".into());
    run_in(
        &android,
        "./gradlew",
        &[&format!("assemble{variant}"), &format!("-PreactNativeArchitectures={abis}"), "--no-daemon"],
    )?;
    let lower = variant.to_lowercase();
    let built = android.join(format!("app/build/outputs/apk/{lower}/app-{lower}.apk"));
    let apk = package.dot().join("dist/android").join(format!("{}.apk", package.manifest.name));
    std::fs::create_dir_all(apk.parent().unwrap_or(Path::new("."))).map_err(|e| e.to_string())?;
    std::fs::copy(&built, &apk).map_err(|e| format!("{}: {e}", built.display()))?;
    Ok(apk)
}

/// `expo prebuild` for Android, again only when the generated config changed.
fn prebuild(package: &Package) -> Result<(), String> {
    let build = package.build_dir();
    let stamp = build.join(".prebuild");
    let config = std::fs::read_to_string(build.join("app.json")).unwrap_or_default();
    let installed = std::fs::read_to_string(build.join("package.json")).unwrap_or_default();
    let key = format!("{:032x}", crate::build::hash(&[config.as_bytes(), installed.as_bytes()]));
    if prebuilt(&build, &key) {
        return Ok(());
    }
    run_in(&build, "bun", &["x", "expo", "prebuild", "--platform", "android", "--no-install", "--clean"])?;
    write(&stamp, &key)
}

/// Expo's prebuild of this config is still the build's Android project: its stamp matches,
/// and `bloom build android` (which writes its own project in the same place) has not
/// replaced it since.
fn prebuilt(build: &Path, key: &str) -> bool {
    let android = build.join("android");
    android.is_dir()
        && !bloom_owns(&android)
        && std::fs::read_to_string(build.join(".prebuild")).ok().as_deref() == Some(key)
}

/// The Android project in `android` is the one `bloom build android` writes (not Expo's
/// prebuild, which `--with-expo` writes in the same place).
pub(crate) fn bloom_owns(android: &Path) -> bool {
    std::fs::read_to_string(android.join("settings.gradle"))
        .is_ok_and(|text| text.starts_with("// Generated by bloom"))
}

/// The app's id: `App(id:)`, else `so.bloom.<name>` from the package name. The Expo build
/// and Bloom's own take the same one, so either installs over the other as the same app.
pub fn application_id(package: &Package) -> String {
    if let Some(id) = &package.manifest.app.id {
        return id.clone();
    }
    let name: String = package.manifest.name.chars().filter(char::is_ascii_alphanumeric).collect();
    format!("so.bloom.{}", name.to_lowercase())
}

pub fn run_in(dir: &Path, program: &str, args: &[&str]) -> Result<(), String> {
    let program = if program == "bun" {
        std::env::var("BLOOM_BUN").unwrap_or_else(|_| "bun".into())
    } else {
        program.into()
    };
    let status = Command::new(&program)
        .args(args)
        .current_dir(dir)
        .env("BUN_INSTALL_CACHE_DIR", crate::deps::store())
        .env("EXPO_NO_TELEMETRY", "1")
        .status()
        .map_err(|e| format!("{program}: {e}"))?;
    if status.success() { Ok(()) } else { Err(format!("`{program} {}` failed ({status})", args.join(" "))) }
}

pub(crate) fn shown_rel(package: &Package, path: &Path) -> String {
    path.strip_prefix(&package.root).unwrap_or(path).display().to_string()
}

/// The app target's root view: a `public struct App: View` (or 0.x `public view App`) in the app target's files.
pub(crate) fn entry(package: &Package) -> Result<(PathBuf, String), String> {
    let app = package
        .targets_of(|k| matches!(k, TargetKind::App))
        .first()
        .copied()
        .ok_or("Package.bloom has no `.app` target to build")?;
    let name = &package.manifest.targets[app].name;
    for file in package.files(app) {
        let source = std::fs::read_to_string(&file).unwrap_or_default();
        let (ast, _, _) = bloom_lang::parse(&source, "");
        for item in &ast.items {
            let item_name = &item.kind.name().name;
            if item_name == "App" || item_name == &format!("{name}App") {
                return Ok((file, item_name.clone()));
            }
        }
    }
    Err(format!(
        "the app target `{name}` has no root view: declare `public struct App: View` in Sources/{name}/"
    ))
}

/// Writes `.bloom/build/`: everything the platform tools read (Expo's, for the web, tests
/// and `--with-expo`).
pub fn generate(package: &Package) -> Result<(), String> {
    generate_for(package, false)
}

/// Writes `.bloom/build/`; `bloom` is a Bloom build (`bloom build android`): React Native's
/// own Metro and Babel config, its registry for the root, and no Expo runtime underneath.
pub fn generate_for(package: &Package, bloom: bool) -> Result<(), String> {
    let build = package.build_dir();
    let rel = |p: &Path| crate::files::relative_url(&build, p);
    let header = "// Generated by bloom from Package.bloom: regenerated on every build, never edited.\n";
    write_manifests(package)?;
    write(&build.join("app.json"), &app_json(package))?;
    // A package without an app target (a module, its tests) has no entry point.
    if package.targets_of(|k| matches!(k, TargetKind::App)).is_empty() {
        write(&build.join("index.js"), &format!("{header}// No `.app` target: nothing to start.\n"))?;
    } else {
        let (entry_file, entry_name) = entry(package)?;
        // The standard library, before Metro resolves the entry's imports of it.
        let std_dir = bloom_lang::stdlib::dir(&package.root);
        bloom_lang::stdlib::ensure(&package.root);
        // The package's string catalogs (`Resources/Localizable/<locale>.json`), registered at startup.
        let mut catalog_files: Vec<std::path::PathBuf> =
            std::fs::read_dir(package.root.join(bloom_lang::i18n::DIR))
                .map(|entries| {
                    entries
                        .filter_map(|e| e.ok().map(|e| e.path()))
                        .filter(|p| p.extension().is_some_and(|x| x == "json"))
                        .collect()
                })
                .unwrap_or_default();
        catalog_files.sort();
        let catalogs_from = |base: &Path| -> String {
            catalog_files
                .iter()
                .map(|file| {
                    let locale =
                        file.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
                    format!(
                        "registerCatalog('{locale}', require('{}'));\n",
                        crate::files::relative_url(base, file)
                    )
                })
                .collect()
        };
        let catalogs = catalogs_from(&build);
        let runtime = rel(&std_dir.join("runtime"));
        let entry_rel = rel(&entry_file);
        match crate::navigation::table(package)? {
            None => {
                let _ = std::fs::remove_dir_all(build.join("app"));
                write(
                    &build.join("index.js"),
                    &single_root(header, &runtime, &entry_name, &entry_rel, &catalogs, bloom),
                )?;
            }
            Some(table) if bloom => {
                // The Bloom router: no file routes, the table its spec.
                let _ = std::fs::remove_dir_all(build.join("app"));
                write(
                    &build.join("index.js"),
                    &crate::android::routed_entry(
                        header,
                        &crate::android::RoutedEntry {
                            std: &rel(&std_dir),
                            entry_name: &entry_name,
                            entry: &entry_rel,
                            catalogs: &catalogs,
                            table: &table,
                        },
                    ),
                )?;
            }
            Some(table) => {
                // The Expo path: expo-router's file routes, written from the app's routes enum.
                let routing = crate::files::relative_url(&build.join("app"), &std_dir.join("routing"));
                let routing_expo =
                    crate::files::relative_url(&build.join("app"), &std_dir.join("routing-expo"));
                let registration =
                    crate::navigation::write_routes(&build, routing_expo.trim_start_matches("./"), &table)?;
                let (icons, destinations) = crate::navigation::destinations(&table);
                write(
                    &build.join("app/_layout.js"),
                    &routed_root(
                        header,
                        &RoutedRoot {
                            runtime: &crate::files::relative_url(
                                &build.join("app"),
                                &std_dir.join("runtime"),
                            ),
                            routing: &routing,
                            routing_expo: &routing_expo,
                            entry_name: &entry_name,
                            entry: &crate::files::relative_url(&build.join("app"), &entry_file),
                            catalogs: &catalogs_from(&build.join("app")),
                            registration: &registration,
                            icons: &icons,
                            destinations: (!table.tabs.is_empty()).then_some(destinations.as_str()),
                        },
                    ),
                )?;
                write(&build.join("index.js"), &format!("{header}import 'expo-router/entry';\n"))?;
            }
        }
    }
    if bloom {
        crate::android::write_js(package, header)?;
        write(&build.join("jest.config.js"), crate::testing::JEST_CONFIG)?;
        write(&build.join("testing.js"), crate::testing::RUNTIME)?;
        write(&build.join(".gitignore"), "*\n")?;
        return Ok(());
    }
    write(
        &build.join("metro.config.js"),
        &format!(
            r#"{header}const path = require('node:path');
const {{ getDefaultConfig }} = require('expo/metro-config');
const {{ withBloomLanguage }} = require('@oxy.so/bloom-language-compiler/metro');

const projectRoot = __dirname;
const packageRoot = path.resolve(projectRoot, '{root}');
const config = getDefaultConfig(projectRoot);
// The package's modules live outside the generated app; its runtime only here.
config.watchFolders = [packageRoot];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;
config.resolver.blockList = [/\/\.bloom\/(cache|dist|modules)\//, /\/\.bloom\/build\/(android|ios)\//];
// The standard library's native store backends never reach the web bundle (the web
// keeps its stores in localStorage).
const nativeOnly = new Set([{native_only}]);
const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {{
  if (platform === 'web' && nativeOnly.has(name)) return {{ type: 'empty' }};
  return (upstreamResolve ?? context.resolveRequest)(context, name, platform);
}};

module.exports = withBloomLanguage(config);
"#,
            root = rel(&package.root),
            native_only = STDLIB_NATIVE.iter().map(|(n, _)| format!("'{n}'")).collect::<Vec<_>>().join(", "),
        ),
    )?;
    write(
        &build.join("babel.config.js"),
        &format!(
            "{header}module.exports = function (api) {{\n  api.cache(true);\n  return {{ presets: ['babel-preset-expo'] }};\n}};\n"
        ),
    )?;
    write(
        &build.join("tsconfig.json"),
        "{\n  \"extends\": \"expo/tsconfig.base\",\n  \"compilerOptions\": { \"strict\": true }\n}\n",
    )?;
    write(&build.join("jest.config.js"), crate::testing::JEST_CONFIG)?;
    write(&build.join("testing.js"), crate::testing::RUNTIME)?;
    write(&build.join(".gitignore"), "*\n")?;
    Ok(())
}

/// `package.json` and `bunfig.toml`: what installing the runtime needs.
pub fn write_manifests(package: &Package) -> Result<(), String> {
    let build = package.build_dir();
    write(&build.join("package.json"), &crate::deps::package_json(package)?)?;
    write(&build.join("bunfig.toml"), &bunfig())
}

fn bunfig() -> String {
    let excludes: Vec<String> = FIRST_PARTY.iter().map(|n| format!("  \"{n}\",")).collect();
    format!(
        "# Generated by bloom. The 7-day supply-chain quarantine: nothing published in the\n# last week resolves (first-party packages exempt, by exact name).\n[install]\nminimumReleaseAge = 604800\nminimumReleaseAgeExcludes = [\n{}\n]\n",
        excludes.join("\n")
    )
}

/// The root of an app without a `NavigationStack`: its root view on one Bloom screen, drawn
/// edge to edge (the screen's background under the status and navigation bars) with the
/// content inside the window's safe area.
pub(crate) fn single_root(
    header: &str,
    runtime: &str,
    entry_name: &str,
    entry: &str,
    catalogs: &str,
    bloom: bool,
) -> String {
    // Expo's `registerRootComponent`, or (a Bloom build) React Native's own registry under
    // the name the activity starts, `main`.
    let (register_import, register) = if bloom {
        (
            "import './shims/url';\nimport { AppRegistry } from 'react-native';",
            "AppRegistry.registerComponent('main', () => Root);",
        )
    } else {
        ("import { registerRootComponent } from 'expo';", "registerRootComponent(Root);")
    };
    format!(
        "{header}import {{ createElement }} from 'react';\n{register_import}\nimport {{ GestureHandlerRootView }} from 'react-native-gesture-handler';\nimport {{ SafeAreaProvider, SafeAreaView }} from 'react-native-safe-area-context';\nimport {{ BloomProvider }} from '@oxy.so/bloom/provider';\nimport {{ Screen }} from '@oxy.so/bloom/screen';\nimport {{ toElement }} from '@oxy.so/bloom-language';\nimport {{ registerCatalog }} from '{runtime}';\nimport {{ {entry_name} }} from '{entry}';\n\n{catalogs}\n// The app's root view on a screen under Bloom's provider. The screen draws edge to edge\n// (its background under the status bar and the navigation bar); the view sits inside the\n// window's safe area (the status bar, the notch, the navigation bar's edges). Bloom's bars\n// and sheets take their taps and drags through the gesture handler's root.\nfunction Root() {{\n  return createElement(\n    GestureHandlerRootView,\n    {{ style: {{ flex: 1 }} }},\n    createElement(\n      SafeAreaProvider,\n      null,\n      createElement(\n        BloomProvider,\n        null,\n        createElement(\n          Screen,\n          null,\n          createElement(SafeAreaView, {{ style: {{ flex: 1 }}, edges: ['top', 'left', 'right'] }}, toElement({entry_name}())),\n        ),\n      ),\n    ),\n  );\n}}\n\n{register}\n"
    )
}

struct RoutedRoot<'a> {
    runtime: &'a str,
    routing: &'a str,
    routing_expo: &'a str,
    entry_name: &'a str,
    entry: &'a str,
    catalogs: &'a str,
    registration: &'a str,
    icons: &'a [String],
    destinations: Option<&'a str>,
}

/// `app/_layout.js` of an app with a `NavigationStack`: the providers, the route table, and
/// the root view (whose `NavigationStack` draws the router's navigator).
fn routed_root(header: &str, r: &RoutedRoot) -> String {
    let mut imports = String::new();
    for icon in r.icons {
        imports.push_str(&format!("import {{ {icon} }} from '@oxy.so/bloom/icons/{icon}';\n"));
    }
    let (tab_import, root) = match r.destinations {
        Some(destinations) => (
            "import { TabPagerProvider } from '@oxy.so/bloom/tab-pager/expo-router';\n".to_string(),
            format!(
                "const destinations = {destinations};\n\nfunction Navigation() {{\n  return createElement(TabPagerProvider, {{ destinations }}, toElement({}()));\n}}\n",
                r.entry_name
            ),
        ),
        None => (
            String::new(),
            format!("function Navigation() {{\n  return toElement({}());\n}}\n", r.entry_name),
        ),
    };
    format!(
        "{header}import {{ createElement }} from 'react';\nimport {{ GestureHandlerRootView }} from 'react-native-gesture-handler';\nimport {{ SafeAreaProvider }} from 'react-native-safe-area-context';\nimport {{ BloomProvider }} from '@oxy.so/bloom/provider';\nimport {{ toElement }} from '@oxy.so/bloom-language';\nimport {{ layout, Sheet, Stack }} from '@oxy.so/bloom-language/router';\n{tab_import}{imports}import {{ registerCatalog }} from '{runtime}';\nimport {{ registerNavigation }} from '{routing}';\nimport {{ expoDriver }} from '{routing_expo}';\nimport {{ {entry_name} }} from '{entry}';\n\n{catalogs}\n// The routes of `NavigationStack`, from the app's routes enum.\n{registration}\n// The app's root view, whose `NavigationStack` draws the navigator. Each route is a Bloom\n// screen, drawn edge to edge. Bloom's tab bar takes its taps through the gesture handler's\n// root (without it, Android delivers none).\n{root}\nexport default function RootLayout() {{\n  return createElement(\n    GestureHandlerRootView,\n    {{ style: {{ flex: 1 }} }},\n    createElement(SafeAreaProvider, null, createElement(BloomProvider, null, createElement(Navigation))),\n  );\n}}\n",
        runtime = r.runtime,
        routing = r.routing,
        routing_expo = r.routing_expo,
        entry_name = r.entry_name,
        entry = r.entry,
        catalogs = r.catalogs,
        registration = r.registration,
    )
}

fn app_json(package: &Package) -> String {
    let m = &package.manifest;
    let slug: String = m
        .name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
        .collect();
    let platforms: Vec<String> = m
        .platforms
        .iter()
        .map(|p| match p {
            Platform::Ios(_) => "\"ios\"".to_string(),
            Platform::Android(_) => "\"android\"".to_string(),
            Platform::Web => "\"web\"".to_string(),
        })
        .collect();
    let min_sdk = m
        .platforms
        .iter()
        .find_map(|p| if let Platform::Android(v) = p { Some(*v) } else { None })
        .unwrap_or(26);
    let id = application_id(package);
    format!(
        r#"{{
  "expo": {{
    "name": "{name}",
    "slug": "{slug}",
    "version": "1.0.0",
    "scheme": "{slug}",
    "platforms": [{platforms}],
    "newArchEnabled": true,
    "android": {{ "package": "{id}", "minSdkVersion": {min_sdk} }},
    "ios": {{ "bundleIdentifier": "{id}" }},
    "web": {{ "bundler": "metro", "output": "single" }}
  }}
}}
"#,
        name = m.name,
        platforms = platforms.join(", "),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The stores' native backends are the generated app's dependencies (not Bloom's),
    /// and its Metro config keeps them out of the web bundle.
    #[test]
    fn the_generated_app_ships_the_stores_native_backends() {
        let root = std::env::temp_dir().join(format!("bloom-native-stores-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("Sources/Shop")).unwrap();
        let source = "let package = Package(name: \"Shop\", platforms: [.web, .android(26)], targets: [.app(\"Shop\")])".to_string();
        std::fs::write(
            root.join("Sources/Shop/App.bloom"),
            "public view App {\n  var body: View {\n    Text(\"hi\")\n  }\n}\n",
        )
        .unwrap();
        let package = Package {
            root: root.clone(),
            manifest: bloom_lang::package::parse(&source, "x").unwrap(),
            source,
        };
        generate(&package).unwrap();
        let manifest =
            crate::json::parse(&std::fs::read_to_string(package.build_dir().join("package.json")).unwrap())
                .unwrap();
        let metro = std::fs::read_to_string(package.build_dir().join("metro.config.js")).unwrap();
        for (name, version) in STDLIB_NATIVE {
            assert_eq!(manifest.get("dependencies").get(name).as_str(), Some(*version), "{name}");
            assert!(
                ROUTER_NATIVE.iter().chain(STDLIB_DATA).all(|(n, v)| manifest
                    .get("dependencies")
                    .get(n)
                    .as_str()
                    == Some(*v))
            );
            assert!(metro.contains(&format!("'{name}'")), "{name} reaches the web bundle:\n{metro}");
            assert!(
                bloom_lang::stdlib::SOURCES.iter().any(
                    |(f, text)| *f == "native-storage.ts" && text.contains(&format!("require('{name}')"))
                )
            );
        }
        // Edge to edge: the screen (its background) is outermost, under the status bar; the
        // safe area is inside it, so no band of the window's own colour shows above the app.
        let index = std::fs::read_to_string(package.build_dir().join("index.js")).unwrap();
        let screen = index.find("Screen,\n          null,").expect(&index);
        let safe_area = index.find("createElement(SafeAreaView").expect(&index);
        assert!(screen < safe_area, "{index}");
        // Bloom's bars and sheets take their taps through the gesture handler's root, outermost.
        let gestures = index.find("GestureHandlerRootView,\n").expect(&index);
        assert!(gestures < index.find("SafeAreaProvider,\n").expect(&index), "{index}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The runtime table pins what Bloom's own repository pins.
    #[test]
    fn the_runtime_matches_blooms_package_json() {
        let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../..");
        let read = |p: &str| std::fs::read_to_string(repo.join(p)).unwrap();
        let root = crate::json::parse(&read("package.json")).unwrap();
        assert_eq!(root.get("version").as_str(), Some(BLOOM_VERSION));
        let dev = root.get("devDependencies");
        for (name, _) in STDLIB_NATIVE {
            assert!(
                dev.get(name).as_str().is_none() && root.get("dependencies").get(name).as_str().is_none(),
                "{name} is the app's runtime, not Bloom's"
            );
        }
        let data = crate::json::parse(&read("packages/bloom-data/package.json")).unwrap();
        assert_eq!(Some(STDLIB_DATA[0].1), data.get("version").as_str(), "the data layer's version");
        for (name, version) in RUNTIME.iter().chain(TOOLS) {
            if name.starts_with("@oxy.so/") {
                let dir = name.trim_start_matches("@oxy.so/");
                if dir == "bloom" {
                    continue;
                }
                let pkg = crate::json::parse(&read(&format!("packages/{dir}/package.json"))).unwrap();
                assert_eq!(pkg.get("version").as_str(), Some(*version), "{name}");
            } else {
                assert_eq!(
                    dev.get(name).as_str(),
                    Some(*version),
                    "{name} drifted from Bloom's devDependencies"
                );
            }
        }
    }

    /// `App(id:)` is the Expo build's package too: with another id, an app moving to
    /// `bloom build android` would install beside itself, with none of its data.
    #[test]
    fn the_expo_build_takes_the_apps_id() {
        let source = "let package = Package(name: \"Shop\", platforms: [.android(26)], app: App(id: \"so.oxy.shop\"), targets: [.app(\"Shop\")])";
        let package = Package {
            root: std::env::temp_dir(),
            manifest: bloom_lang::package::parse(source, "x").unwrap(),
            source: source.into(),
        };
        assert_eq!(application_id(&package), "so.oxy.shop");
        assert!(app_json(&package).contains("\"package\": \"so.oxy.shop\""), "{}", app_json(&package));
        let plain =
            "let package = Package(name: \"Shop\", platforms: [.android(26)], targets: [.app(\"Shop\")])";
        let package = Package {
            manifest: bloom_lang::package::parse(plain, "x").unwrap(),
            source: plain.into(),
            ..package
        };
        assert_eq!(application_id(&package), "so.bloom.shop");
    }

    /// After `bloom build android` wrote its own project where Expo's prebuild was, a
    /// `--with-expo` build prebuilds again, even with the config unchanged.
    #[test]
    fn a_bloom_project_is_no_prebuild() {
        let build = std::env::temp_dir().join(format!("bloom-prebuilt-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&build);
        std::fs::create_dir_all(build.join("android")).unwrap();
        std::fs::write(build.join(".prebuild"), "k").unwrap();
        std::fs::write(build.join("android/settings.gradle"), "rootProject.name = 'expo'\n").unwrap();
        assert!(prebuilt(&build, "k"));
        assert!(!prebuilt(&build, "other"));
        std::fs::write(build.join("android/settings.gradle"), "// Generated by bloom from Package.bloom\n")
            .unwrap();
        assert!(!prebuilt(&build, "k"));
        let _ = std::fs::remove_dir_all(&build);
    }
}
