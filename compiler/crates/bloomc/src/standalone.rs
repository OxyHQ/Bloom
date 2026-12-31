//! Build the owning application from its Bloom modules. These projects contain
//! Compose/SwiftUI and Bloom's runtime; no JavaScript bundle or Metro server.
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::{Platform, TargetKind};
use bloom_native::{BuildConditions, Problem, Target};

use crate::platform::{Mode, application_id, device, run_in, shown_rel};
use crate::project::Package;

fn io(error: std::io::Error) -> String {
    error.to_string()
}

fn diagnostics(problems: Vec<Problem>) -> Vec<String> {
    problems.into_iter().map(|p| p.render(fs::read_to_string(&p.file).ok().as_deref())).collect()
}

/// The package's `.app` targets, by name.
pub(crate) fn app_targets(package: &Package) -> Vec<String> {
    package.manifest.targets.iter().filter(|t| t.kind == TargetKind::App).map(|t| t.name.clone()).collect()
}

/// A native build's program and its sources: what `platform` (`android`, `ios`) emits for the
/// modules `only` names and those they import (every module of the package when `None`). An
/// error is each construct the backend does not draw (or each check error), rendered: what
/// `bloom build android|ios` stops on and `bloom check` reports.
pub(crate) fn native_sources(
    package: &Package,
    platform: &str,
    only: Option<&[String]>,
    build: BuildConditions,
) -> Result<(bloom_native::Program, Target, u32, Vec<bloom_native::Emitted>), Vec<String>> {
    let (target, minimum) = package
        .manifest
        .platforms
        .iter()
        .find_map(|listed| match (platform, listed) {
            ("android", Platform::Android(minimum)) => Some((Target::KotlinCompose, *minimum)),
            ("ios", Platform::Ios(minimum)) => Some((Target::SwiftUI, *minimum)),
            _ => None,
        })
        .ok_or_else(|| vec![format!("the manifest does not list {platform} in its platforms")])?;
    // The Compose runtime bridges JSONValue, URL and Duration through the
    // compiled standard library. SwiftUI supplies these in its Swift package.
    let std_modules: &[&str] = if target == Target::KotlinCompose { &["JSON"] } else { &[] };
    let mut program = bloom_native::load_program_for_build(&package.root, std_modules, only, target, build)
        .map_err(diagnostics)?;
    program.islands.clear();
    let files = bloom_native::emit(&program, target).map_err(diagnostics)?;
    Ok((program, target, minimum, files))
}

fn emit(package: &Package, platform: &str, output: &Path, mode: &Mode) -> Result<(), String> {
    let apps = app_targets(package);
    if apps.len() != 1 {
        return Err(format!(
            "building an application requires one .app target; Package.bloom declares {}",
            apps.len()
        ));
    }
    crate::platform::entry(package)?;
    // `dev` adds the route recorder. Ordinary debug builds need the same
    // conditional imports and BuildConfig even when there is no recorder.
    let build = BuildConditions { tv: mode.tv, debug: !(mode.release || mode.store) };
    let (program, target, minimum, files) =
        native_sources(package, platform, Some(&apps), build).map_err(|problems| problems.join("\n"))?;
    let id = application_id(package);
    match target {
        Target::SwiftUI => {
            bloom_native::swift::project::write_app_project(output, &program, &files, &id, minimum)?;
            native_swift(package, output, &program)
        }
        Target::KotlinCompose => {
            bloom_native::android::write_app_project(output, &program, &id, minimum)?;
            let source = output.join("app/src/main/kotlin");
            for file in files {
                crate::project::write(&source.join(file.path), &file.text)?;
            }
            if mode.dev {
                for (path, text) in dev_files(&id) {
                    crate::project::write(&output.join(path), &text)?;
                }
            }
            native_kotlin(package, &source)
        }
    }
}

/// The Kotlin of the package's `.native` targets (`.native("Platform", kotlin: "Native/Platform/kt")`),
/// copied into the app's sources as they are laid out: the program's `extern native "Platform"`
/// calls are bare names, and these files are what answers them (a top-level function in
/// `so.oxy.bloom.std`, or in the caller's package). Whatever they need beyond Compose, the
/// coroutines and the platform is not added to the Gradle project.
fn native_kotlin(package: &Package, source: &Path) -> Result<(), String> {
    for target in &package.manifest.targets {
        let Some((kotlin, _)) = target.native_sources() else { continue };
        let from = package.root.join(&kotlin);
        if !from.is_dir() {
            return Err(format!(
                "the native target `{}` has no Kotlin: {} is not a directory",
                target.name,
                kotlin.display()
            ));
        }
        copy_tree(&from, source)?;
        copy_jni_libs(&from, source)?;
    }
    // The same for the packages the app depends on by `path:`: their modules are compiled into the
    // program (`bloom_native::load_modules_for_target`), and so are the externs their `.native`
    // targets answer.
    let loaded = bloom_lang::modules::load(&package.root);
    let graph = loaded.as_ref().as_ref().map_err(|_| "Package.bloom does not evaluate".to_string())?;
    for dependency in bloom_lang::modules::dependency_packages(graph)? {
        for (name, kotlin, _) in &dependency.native {
            if !kotlin.is_dir() {
                return Err(format!(
                    "the native target `{name}` of the package `{}` has no Kotlin: {} is not a directory",
                    dependency.name,
                    kotlin.display()
                ));
            }
            copy_tree(kotlin, source)?;
            copy_jni_libs(kotlin, source)?;
        }
    }
    Ok(())
}

/// The prebuilt native libraries a `.native` target ships beside its Kotlin (`<kotlin>/jniLibs/<abi>/lib<name>.so`, the
/// Android Gradle layout), copied into the application's `src/main/jniLibs`: the Kotlin loads them with
/// `System.loadLibrary`, and Gradle packs each ABI's into the APK and the bundle. Only `.so` files are taken.
fn copy_jni_libs(kotlin: &Path, source: &Path) -> Result<(), String> {
    let from = kotlin.join("jniLibs");
    if !from.is_dir() {
        return Ok(());
    }
    let to = source.parent().map(|main| main.join("jniLibs")).ok_or("no src/main for the jniLibs")?;
    let mut abis: Vec<_> = fs::read_dir(&from).map_err(io)?.collect::<Result<_, _>>().map_err(io)?;
    abis.sort_by_key(|entry| entry.file_name());
    for abi in abis {
        if !abi.file_type().map_err(io)?.is_dir() {
            continue;
        }
        for entry in fs::read_dir(abi.path()).map_err(io)? {
            let path = entry.map_err(io)?.path();
            if path.extension().is_some_and(|e| e == "so") {
                let dest = to.join(abi.file_name());
                fs::create_dir_all(&dest).map_err(io)?;
                fs::copy(&path, dest.join(path.file_name().unwrap_or_default()))
                    .map_err(|e| format!("{}: {e}", path.display()))?;
            }
        }
    }
    Ok(())
}

/// The Swift of the `.native` targets (the package's and its `path:` dependencies'), copied into each module of the program that
/// imports the target (`import AliaLauncherPaint`): the program's `extern native` calls are bare names, which these files answer,
/// in the caller's own Swift module (their functions are the module's, as Kotlin's are the package's).
fn native_swift(package: &Package, output: &Path, program: &bloom_native::Program) -> Result<(), String> {
    let mut natives: Vec<(String, std::path::PathBuf)> = Vec::new();
    for target in &package.manifest.targets {
        if let Some((_, swift)) = target.native_sources() {
            natives.push((target.name.clone(), package.root.join(swift)));
        }
    }
    let loaded = bloom_lang::modules::load(&package.root);
    let graph = loaded.as_ref().as_ref().map_err(|_| "Package.bloom does not evaluate".to_string())?;
    for dependency in bloom_lang::modules::dependency_packages(graph)? {
        for (name, _, swift) in &dependency.native {
            natives.push((name.clone(), swift.clone()));
        }
    }
    let mut binaries: Vec<bloom_native::swift::project::BinaryLink> = Vec::new();
    let mut copied: Vec<String> = Vec::new();
    for (name, swift) in natives {
        if !swift.is_dir() {
            continue;
        }
        // The prebuilt libraries the target ships (`<swift>/<Lib>.xcframework`), copied into the package as binary targets.
        let mut frameworks: Vec<std::path::PathBuf> = fs::read_dir(&swift)
            .map_err(io)?
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.is_dir() && p.extension().is_some_and(|e| e == "xcframework"))
            .collect();
        frameworks.sort();
        for module in &program.modules {
            let imports = module.files.iter().any(|f| {
                f.ast.imports.iter().any(|i| {
                    matches!(&i.kind, bloom_lang::ast::ImportKind::Module(path) if path.first().is_some_and(|p| p.name == name))
                })
            });
            if !imports || module.files.is_empty() {
                continue;
            }
            for framework in &frameworks {
                let file = framework.file_name().unwrap_or_default().to_string_lossy().into_owned();
                let stem = file.trim_end_matches(".xcframework").to_string();
                let path = format!("Binaries/{file}");
                if !copied.contains(&path) {
                    let _ = fs::remove_dir_all(output.join(&path));
                    copy_all(framework, &output.join(&path))?;
                    copied.push(path.clone());
                }
                binaries.push(bloom_native::swift::project::BinaryLink {
                    module: module.name.clone(),
                    target: format!("{stem}Binary"),
                    path,
                });
            }
            let to = output.join("Sources").join(&module.name);
            fs::create_dir_all(&to).map_err(io)?;
            for entry in fs::read_dir(&swift).map_err(io)? {
                let path = entry.map_err(io)?.path();
                if path.extension().is_some_and(|e| e == "swift") {
                    let file = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
                    fs::copy(&path, to.join(format!("native.{name}.{file}")))
                        .map_err(|e| format!("{}: {e}", path.display()))?;
                }
            }
        }
    }
    if !binaries.is_empty() {
        crate::project::write(
            &output.join("Package.swift"),
            &bloom_native::swift::project::package_swift_with_binaries(program, &binaries),
        )?;
    }
    Ok(())
}

/// A directory copied whole (an `.xcframework`: its slices, headers and `Info.plist`).
fn copy_all(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(io)?;
    for entry in fs::read_dir(from).map_err(io)? {
        let entry = entry.map_err(io)?;
        let (path, dest) = (entry.path(), to.join(entry.file_name()));
        if entry.file_type().map_err(io)?.is_dir() {
            copy_all(&path, &dest)?;
        } else {
            fs::copy(&path, &dest).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    Ok(())
}

fn copy_tree(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(io)?;
    let mut entries: Vec<_> = fs::read_dir(from).map_err(io)?.collect::<Result<_, _>>().map_err(io)?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let (path, dest) = (entry.path(), to.join(entry.file_name()));
        if entry.file_type().map_err(io)?.is_dir() {
            // A native target's prebuilt libraries go to `src/main/jniLibs` (`copy_jni_libs`), not among the sources.
            if entry.file_name() == "jniLibs" {
                continue;
            }
            copy_tree(&path, &dest)?;
        } else if path.extension().is_some_and(|e| e == "kt" || e == "java") {
            fs::copy(&path, &dest).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    Ok(())
}

// Only the source roots are authoritative. Preserve the IDE project, Gradle
// caches and build intermediates; remove renamed .bloom outputs in source roots.
fn sync_generated(from: &Path, to: &Path, owned: bool) -> Result<(), String> {
    fs::create_dir_all(to).map_err(io)?;
    for entry in fs::read_dir(from).map_err(io)? {
        let entry = entry.map_err(io)?;
        let src = entry.path();
        let dest = to.join(entry.file_name());
        if entry.file_type().map_err(io)?.is_dir() {
            let managed = owned
                || matches!(entry.file_name().to_str(), Some("src" | "Sources" | "App" | "BloomRuntime"));
            sync_generated(&src, &dest, managed)?;
        } else {
            let data = fs::read(&src).map_err(io)?;
            if fs::read(&dest).ok().as_deref() != Some(data.as_slice()) {
                fs::write(&dest, data).map_err(io)?;
            }
        }
    }
    if owned {
        for entry in fs::read_dir(to).map_err(io)? {
            let entry = entry.map_err(io)?;
            if !from.join(entry.file_name()).exists() {
                if entry.file_type().map_err(io)?.is_dir() {
                    fs::remove_dir_all(entry.path()).map_err(io)?;
                } else {
                    fs::remove_file(entry.path()).map_err(io)?;
                }
            }
        }
    }
    Ok(())
}

fn gradle() -> String {
    std::env::var("BLOOM_GRADLE").unwrap_or_else(|_| {
        let name = if cfg!(windows) { "gradle.bat" } else { "gradle" };
        std::env::var_os("GRADLE_HOME")
            .map(|dir| PathBuf::from(dir).join("bin").join(name).to_string_lossy().into_owned())
            .unwrap_or_else(|| name.into())
    })
}

/// The generated project's Kotlin compiled (`:app:compileDebugKotlin`, one ABI: no native code is built), as `android` runs Gradle.
fn android_kotlin(dir: &Path) -> Result<(), String> {
    let program = gradle();
    let args = [":app:compileDebugKotlin", "-PbloomArchitectures=arm64-v8a"];
    let status = Command::new(&program).current_dir(dir).args(args).status().map_err(|e| {
        format!("{program}: {e}. Android builds require the Android SDK, JDK 17+ and Gradle 9.4.1 (set GRADLE_HOME or BLOOM_GRADLE).")
    })?;
    if status.success() { Ok(()) } else { Err(format!("{program} {} failed ({status})", args.join(" "))) }
}

/// A release or store build of an app that uses `Notifications` with no Firebase for its id
/// (`bloom_native::android::release_push_without_firebase`) installs, runs and never gets a push token: Mention's first Play
/// releases shipped that way and no push reached anyone (OxyHQ/Mention#2930). A store release (what reaches people) fails;
/// a local `--release` build says so loudly.
fn release_push(package: &Package, dir: &Path, mode: &Mode) -> Result<(), String> {
    match release_push_verdict(
        mode,
        bloom_native::android::release_push_without_firebase(dir, &application_id(package)),
    ) {
        Ok(Some(warning)) => {
            eprintln!("{warning}");
            Ok(())
        }
        Ok(None) => Ok(()),
        Err(error) => Err(error),
    }
}

/// What a build of `mode` does about `missing` (why its release takes no push, if it takes none): a store release fails, a
/// `--release` build warns (the `Ok(Some)` line), and a development build, whose Firebase is `<id>.dev`'s, says nothing.
fn release_push_verdict(mode: &Mode, missing: Option<String>) -> Result<Option<String>, String> {
    let Some(why) = missing else { return Ok(None) };
    if mode.store {
        return Err(format!("this store release would take no push notifications: {why}"));
    }
    if mode.release {
        return Ok(Some(format!("bloom: WARNING: this release takes no push notifications: {why}")));
    }
    Ok(None)
}

fn android(package: &Package, dir: &Path, dist: &Path, mode: &Mode) -> Result<PathBuf, String> {
    let release = mode.release || mode.store;
    let key = if release { Some(crate::signing::release_key(package)?) } else { None };
    let invoke = |args: &[&str]| {
        let program = gradle();
        let mut command = Command::new(&program);
        command.current_dir(dir).args(args);
        if let Some(key) = &key {
            command.env("BLOOM_ANDROID_KEYSTORE", &key.store).env("BLOOM_ANDROID_KEY_ALIAS", &key.alias);
            if let Some(file) = &key.password_file {
                let password = fs::read_to_string(file).map_err(io)?;
                command.env("BLOOM_ANDROID_KEYSTORE_PASSWORD", password.trim());
                command.env_remove("BLOOM_ANDROID_KEY_PASSWORD");
            }
        }
        let status = command.status().map_err(|e| format!("{program}: {e}. Android builds require the Android SDK, JDK 17+ and Gradle 9.4.1 (set GRADLE_HOME or BLOOM_GRADLE)."))?;
        if status.success() { Ok(()) } else { Err(format!("{program} {} failed ({status})", args.join(" "))) }
    };
    if mode.store {
        return crate::signing::store_release(package, dir, dist, |task, abis, splits| {
            invoke(&[&format!(":app:{task}"), &format!("-PbloomArchitectures={abis}"), splits])
        });
    }
    let variant = if release { "release" } else { "debug" };
    // One ABI's native libraries, not all four's: the device's when the build is installed on one (`bloom run`, `bloom dev`).
    let configured = std::env::var("BLOOM_ANDROID_ABIS").ok();
    let device_abis = mode.device.as_deref().and_then(device_abis);
    let abis = crate::signing::build_abis(configured.as_deref(), device_abis.as_deref())?;
    let architectures = format!("-PbloomArchitectures={abis}");
    println!("bloom: android {variant} build for {abis}");
    if release {
        invoke(&[":app:assembleRelease", &architectures])?;
    } else if mode.dev {
        invoke(&[":app:assembleDebug", &architectures])?;
    } else {
        // A development build to try (`bloom build android`, `bloom run android`): not debuggable, so it runs at the speed it will ship at.
        invoke(&[":app:assembleDebug", "-PbloomDebuggable=false", &architectures])?;
    }
    let from = dir.join(format!("app/build/outputs/apk/{variant}/app-{variant}.apk"));
    let to = dist.join(format!("{}.apk", package.manifest.name));
    fs::copy(&from, &to).map_err(|e| format!("{}: {e}", from.display()))?;
    keep_mapping(dir, dist, variant, &package.manifest.name)?;
    Ok(to)
}

/// The ABIs the device `serial` runs, its preferred first (`ro.product.cpu.abilist`); none when adb cannot ask it.
fn device_abis(serial: &str) -> Option<String> {
    let out = Command::new("adb")
        .args(["-s", serial, "shell", "getprop", "ro.product.cpu.abilist"])
        .output()
        .ok()?;
    let listed = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !listed.is_empty()).then_some(listed)
}

/// The R8 mapping of the build just made, kept beside its APK (`<Name>.mapping.txt`) and under its map id
/// (`mappings/<id>.txt`, the id a crash's frames carry: `r8-map-id-<id>`), so every installed build's crashes can be
/// retraced after the next build has replaced the project's own. None for a build R8 did not shrink.
fn keep_mapping(dir: &Path, dist: &Path, variant: &str, name: &str) -> Result<Option<PathBuf>, String> {
    let from = dir.join(format!("app/build/outputs/mapping/{variant}/mapping.txt"));
    let Ok(text) = fs::read_to_string(&from) else { return Ok(None) };
    let id = text
        .lines()
        .take(20)
        .find_map(|line| line.strip_prefix("# pg_map_id: "))
        .map(str::trim)
        .filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()));
    fs::write(dist.join(format!("{name}.mapping.txt")), &text).map_err(io)?;
    let Some(id) = id else { return Ok(None) };
    let kept = dist.join("mappings");
    fs::create_dir_all(&kept).map_err(io)?;
    let to = kept.join(format!("{id}.txt"));
    fs::write(&to, &text).map_err(io)?;
    Ok(Some(to))
}

fn ios(package: &Package, dir: &Path, dist: &Path, mode: &Mode, run: bool) -> Result<PathBuf, String> {
    let name = &package.manifest.name;
    let simulator = run || !mode.release || mode.device.is_some();
    let destination = match &mode.device {
        Some(id) => format!("platform=iOS Simulator,id={id}"),
        None if simulator => "generic/platform=iOS Simulator".into(),
        None => "generic/platform=iOS".into(),
    };
    let derived = dir.join("DerivedData");
    let product_dir = dist.join(if simulator { "simulator" } else { "device" });
    let project = format!("{name}.xcodeproj");
    let output = format!("CONFIGURATION_BUILD_DIR={}", product_dir.display());
    let derived = derived.to_string_lossy();
    let mut args = vec![
        "-project",
        &project,
        "-scheme",
        name.as_str(),
        "-configuration",
        if mode.release { "Release" } else { "Debug" },
        "-destination",
        &destination,
        "-derivedDataPath",
        &derived,
        &output,
    ];
    if !simulator {
        // A local Release device build is unsigned; distribution is handled in Xcode.
        args.push("CODE_SIGNING_ALLOWED=NO");
    }
    args.push("build");
    run_in(dir, "xcodebuild", &args).map_err(|e| {
        format!(
            "{e}\nBuilding the SwiftUI app needs a full Xcode installation (xcode-select or DEVELOPER_DIR)."
        )
    })?;
    let app = product_dir.join(format!("{name}.app"));
    if !app.join(name).is_file() {
        return Err(format!("xcodebuild did not produce {}", app.display()));
    }
    Ok(app)
}

fn product(package: &Package, platform: &str, mode: &Mode, run: bool) -> Result<Option<PathBuf>, String> {
    if !matches!(platform, "android" | "ios") {
        return Err(format!("unsupported native platform: {platform}"));
    }
    if mode.store && (platform != "android" || run || mode.generate) {
        return Err(
            "--store builds the Android App Bundle and split APKs; use bloom build android --store".into()
        );
    }
    // An app that declares permissions (`App(declaredPermissions:)`) owns their names on every
    // device it is installed on: released under another key it blocks the apps signed with the
    // right one (`INSTALL_FAILED_DUPLICATE_PERMISSION`). Its store release says which certificate
    // it must carry, and every artifact is checked against it (`store_release`).
    if mode.store
        && !package.manifest.app.declared_permissions.is_empty()
        && std::env::var_os("BLOOM_ANDROID_CERT_SHA256").is_none()
    {
        return Err(format!(
            "this app declares permissions ({}): only the apps signed with its key hold them, so a store release must name the certificate it is signed with: set $BLOOM_ANDROID_CERT_SHA256 to its SHA-256",
            package.manifest.app.declared_permissions.join(", ")
        ));
    }
    if run && mode.generate {
        return Err(
            "choose build --generate to write the project, or run to build and install the application"
                .into(),
        );
    }
    // The TV bundle is built apart from the phone's (its own project, lock and artifacts), so neither build undoes the other's.
    if mode.tv && package.manifest.app.tv.is_none() {
        return Err("--tv builds the app's TV bundle: bloom.json declares `app.tv` (`\"tv\": { \"banner\": \"assets/tv-banner.png\" }`, docs/tv.mdx)".into());
    }
    let folder = if mode.tv { "android-tv" } else { platform };
    let native = package.dot().join("native");
    fs::create_dir_all(&native).map_err(io)?;
    let guard = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(native.join(format!("{folder}.lock")))
        .map_err(io)?;
    guard.lock().map_err(io)?;
    let staging = native.join(format!(".{folder}-sources"));
    if staging.exists() {
        fs::remove_dir_all(&staging).map_err(io)?;
    }
    emit(package, platform, &staging, mode)?;
    let dir = native.join(folder);
    sync_generated(&staging, &dir, false)?;
    fs::remove_dir_all(&staging).map_err(io)?;
    if mode.generate {
        println!("bloom: {platform} project in {}", shown_rel(package, &dir));
        return Ok(None);
    }
    // `--check-only`: the Kotlin the build would compile, compiled (any error fails it), and no APK: what a CI job or a
    // pre-push hook runs to know the app builds on Android, which `bloom check --platform android` (no kotlinc) cannot tell.
    if mode.check_only {
        android_kotlin(&dir)?;
        println!("bloom: android: the Kotlin of {} compiles", shown_rel(package, &dir));
        return Ok(None);
    }
    if platform == "android" {
        release_push(package, &dir, mode)?;
    }
    let dist = package.dot().join("dist").join(folder);
    fs::create_dir_all(&dist).map_err(io)?;
    let built = if platform == "android" {
        android(package, &dir, &dist, mode)?
    } else {
        ios(package, &dir, &dist, mode, run)?
    };
    println!("bloom: {platform} application in {}", shown_rel(package, &built));
    Ok(Some(built))
}

pub(crate) fn build(package: &Package, platform: &str, mode: &Mode) -> Result<bool, String> {
    product(package, platform, mode, false)?;
    Ok(true)
}

pub(crate) fn run(package: &Package, platform: &str, mode: &Mode) -> Result<bool, String> {
    // The device first: an Android build carries only its ABI's native libraries.
    let chosen;
    let mode = if platform == "android" && !mode.generate {
        chosen = Mode { device: Some(device(mode)?), ..mode.clone() };
        &chosen
    } else {
        mode
    };
    let artifact = product(package, platform, mode, true)?.ok_or("no installable application was built")?;
    let id = application_id(package);
    match platform {
        "android" => {
            let serial = device(mode)?;
            run_in(&package.root, "adb", &["-s", &serial, "install", "-r", &artifact.to_string_lossy()])?;
            if !mode.dev {
                // Compiled as a store's install is: `adb install` compiles nothing (ART's `verify`, every screen
                // interpreted and JIT-compiled as it scrolls), so the app's baseline profile (Bloom's runtime, the
                // app's code, Compose's) is handed to ART through profileinstaller and compiled ahead of time. A
                // device that refuses either step still runs the app, as installed.
                let receiver = format!("{id}/androidx.profileinstaller.ProfileInstallReceiver");
                let shell = |args: &[&str]| {
                    let mut all = vec!["-s", serial.as_str(), "shell"];
                    all.extend_from_slice(args);
                    run_in(&package.root, "adb", &all)
                };
                let compiled = shell(&[
                    "am",
                    "broadcast",
                    "-a",
                    "androidx.profileinstaller.action.INSTALL_PROFILE",
                    "-n",
                    &receiver,
                ])
                .and_then(|()| shell(&["cmd", "package", "compile", "-f", "-m", "speed-profile", &id]))
                .and_then(|()| shell(&["am", "force-stop", &id]));
                if let Err(e) = compiled {
                    eprintln!("bloom: the app is installed but not compiled ahead of time ({e})");
                }
            }
            let activity = bloom_native::android::namespace_of(&id);
            run_in(
                &package.root,
                "adb",
                &["-s", &serial, "shell", "am", "start", "-n", &format!("{id}/{activity}.MainActivity")],
            )?;
        }
        "ios" => {
            let simulator = mode.device.as_deref().unwrap_or("booted");
            run_in(&package.root, "xcrun", &["simctl", "install", simulator, &artifact.to_string_lossy()])?;
            run_in(&package.root, "xcrun", &["simctl", "launch", simulator, &id])?;
        }
        _ => unreachable!(),
    }
    Ok(true)
}

// ---- `bloom dev android` ---------------------------------------------------------------------------

/// The file the debug build's recorder keeps the route stack in (`files/`, read with `run-as`).
const ROUTE_FILE: &str = "bloom-dev-route";

/// What only a `bloom dev android` build carries, in the debug source set (`app/src/debug/`, so a
/// release build, and a plain `bloom run android`, hold none of it): a content provider, which the
/// system starts with the app, that writes the navigation's route stack to a file as it changes. The
/// next build reads it before it replaces the app, and opens the same routes again.
fn dev_files(id: &str) -> Vec<(String, String)> {
    let manifest = format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <application>\n    <provider android:name=\"so.oxy.bloom.dev.RouteRecorder\" android:authorities=\"{id}.bloomdev\" android:exported=\"false\" />\n  </application>\n</manifest>\n"
    );
    let recorder = format!(
        r#"package so.oxy.bloom.dev

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import so.oxy.bloom.ui.Navigation

/**
 * `bloom dev android`: the route stack, one address a line (the tab in front, then each screen
 * pushed over it), written to `files/{ROUTE_FILE}` as it changes.
 */
class RouteRecorder : ContentProvider() {{
  override fun onCreate(): Boolean {{
    val file = java.io.File(context!!.filesDir, "{ROUTE_FILE}")
    val thread = Thread {{
      var last = ""
      while (true) {{
        val now = runCatching {{ routes() }}.getOrDefault("")
        if (now != last && now.isNotEmpty()) {{
          last = now
          runCatching {{ file.writeText(now) }}
        }}
        Thread.sleep(250)
      }}
    }}
    thread.isDaemon = true
    thread.name = "bloom-dev-route"
    thread.start()
    return true
  }}

  private fun routes(): String {{
    val nav = Navigation.navigator ?: return ""
    val lines = mutableListOf(nav.href(nav.selected))
    for (entry in nav.entries.toList()) if (!entry.leaving) lines.add(nav.href(entry.route))
    return lines.joinToString("\n")
  }}

  override fun query(u: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, s: String?, a: Array<String>?): Int = 0
  override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<String>?): Int = 0
}}
"#
    );
    vec![
        ("app/src/debug/AndroidManifest.xml".into(), manifest),
        ("app/src/debug/kotlin/so/oxy/bloom/dev/RouteRecorder.kt".into(), recorder),
    ]
}

/// What a save changes on disk, as a stamp: the package's sources, its dependencies' and its manifest.
fn watched(package: &Package) -> Vec<(PathBuf, Option<(std::time::SystemTime, u64)>)> {
    let mut dirs = package.source_dirs();
    dirs.extend(crate::dom::dependency_roots(package).unwrap_or_default());
    dirs.push(package.root.join("Resources"));
    dirs.push(package.root.join(bloom_lang::i18n::LOCALES));
    let mut files: Vec<PathBuf> = vec![bloom_lang::modules::manifest_path(&package.root)];
    for dir in dirs {
        collect(&dir, &mut files);
    }
    files.sort();
    files.dedup();
    files
        .into_iter()
        .map(|file| {
            let stamp = fs::metadata(&file).ok().and_then(|m| Some((m.modified().ok()?, m.len())));
            (file, stamp)
        })
        .collect()
}

fn collect(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        if path.is_dir() {
            if !name.starts_with('.') && name != "node_modules" && name != "build" {
                collect(&path, out);
            }
        } else if name.ends_with(".bloom")
            || name.ends_with(".kt")
            || name.ends_with(".json")
            || name.ends_with(".png")
            || name.ends_with(".webp")
            || name.ends_with(".ttf")
        {
            out.push(path);
        }
    }
}

fn adb_output(serial: &str, args: &[&str]) -> Option<String> {
    let out = Command::new("adb").arg("-s").arg(serial).args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// The route stack the running app last wrote (one address a line), or none.
fn recorded_routes(serial: &str, id: &str) -> Vec<String> {
    adb_output(serial, &["exec-out", "run-as", id, "cat", &format!("files/{ROUTE_FILE}")])
        .map(|text| text.lines().map(str::to_string).filter(|l| l.starts_with('/')).collect())
        .unwrap_or_default()
}

/// The app started, and every route of the stack opened again over it, in order.
fn launch(package: &Package, serial: &str, id: &str, routes: &[String]) -> Result<(), String> {
    let scheme =
        package.manifest.app.schemes.first().cloned().unwrap_or_else(|| package.manifest.name.to_lowercase());
    let activity = bloom_native::android::namespace_of(id);
    let component = format!("{id}/{activity}.MainActivity");
    match routes.split_first() {
        // A first start: the app opens at its root.
        None => run_in(&package.root, "adb", &["-s", serial, "shell", "am", "start", "-n", &component]),
        Some((first, rest)) => {
            let open = |path: &str| {
                let link = format!("{scheme}://{path}");
                run_in(
                    &package.root,
                    "adb",
                    &[
                        "-s",
                        serial,
                        "shell",
                        "am",
                        "start",
                        "-W",
                        "-a",
                        "android.intent.action.VIEW",
                        "-d",
                        &link,
                        "-n",
                        &component,
                    ],
                )
            };
            open(first)?;
            for path in rest {
                open(path)?;
            }
            Ok(())
        }
    }
}

fn changed(
    a: &[(PathBuf, Option<(std::time::SystemTime, u64)>)],
    b: &[(PathBuf, Option<(std::time::SystemTime, u64)>)],
) -> bool {
    a != b
}

/// `bloom dev android`: builds and installs the app on the running emulator, and again on every
/// save of a source, the app coming back at the screens it was at (the route stack; a screen's own
/// state is not kept: the app is a new process).
pub(crate) fn dev(package: &Package, mode: &Mode) -> Result<bool, String> {
    let serial = device(mode)?;
    let id = application_id(package);
    let dev_mode = Mode {
        release: false,
        generate: false,
        check_only: false,
        store: false,
        tv: false,
        dev: true,
        device: Some(serial.clone()),
        jobs: mode.jobs,
        allow_ts_imports: mode.allow_ts_imports,
    };
    let mut routes: Vec<String> = Vec::new();
    let mut first = true;
    loop {
        let started = std::time::Instant::now();
        match product(package, "android", &dev_mode, true) {
            Ok(Some(artifact)) => {
                let built = started.elapsed();
                if !first {
                    routes = recorded_routes(&serial, &id);
                }
                let installing = std::time::Instant::now();
                let installed = run_in(
                    &package.root,
                    "adb",
                    &["-s", &serial, "install", "-r", "-d", &artifact.to_string_lossy()],
                );
                match installed.and_then(|()| launch(package, &serial, &id, &routes)) {
                    Ok(()) => println!(
                        "bloom dev: {} in {:.1} s (build {:.1} s, install and start {:.1} s){}",
                        if first { "running" } else { "reloaded" },
                        started.elapsed().as_secs_f64(),
                        built.as_secs_f64(),
                        installing.elapsed().as_secs_f64(),
                        if routes.len() > 1 {
                            format!(", back at {}", routes.join(" > "))
                        } else {
                            String::new()
                        }
                    ),
                    Err(error) => eprintln!("bloom dev: {error}"),
                }
            }
            Ok(None) => {}
            Err(error) => eprintln!(
                "bloom dev: {error}\nbloom dev: the app on the device is the last good build; save again to retry"
            ),
        }
        first = false;
        // The next save (a burst of them is one).
        let seen = watched(package);
        loop {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let now = watched(package);
            if changed(&seen, &now) {
                std::thread::sleep(std::time::Duration::from_millis(150));
                break;
            }
        }
    }
}

#[cfg(test)]
mod mapping_tests {
    use super::keep_mapping;
    use std::fs;

    #[test]
    fn a_shrunk_builds_mapping_is_kept_beside_its_apk_and_under_its_map_id() {
        let root = std::env::temp_dir().join(format!("bloom-mapping-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (dir, dist) = (root.join("android"), root.join("dist"));
        fs::create_dir_all(dir.join("app/build/outputs/mapping/debug")).unwrap();
        fs::create_dir_all(&dist).unwrap();
        // A build R8 did not shrink has no mapping: nothing is kept.
        assert_eq!(keep_mapping(&dir, &dist, "debug", "Shop").unwrap(), None);
        let text = "# compiler: R8\n# pg_map_id: 4769f69abd\n# pg_map_hash: SHA-256 4769f69abd\na.B -> c:\n";
        fs::write(dir.join("app/build/outputs/mapping/debug/mapping.txt"), text).unwrap();
        let kept = keep_mapping(&dir, &dist, "debug", "Shop").unwrap().expect("kept under its id");
        assert_eq!(kept, dist.join("mappings/4769f69abd.txt"));
        assert_eq!(fs::read_to_string(&kept).unwrap(), text);
        assert_eq!(fs::read_to_string(dist.join("Shop.mapping.txt")).unwrap(), text);
        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod release_push_tests {
    use super::release_push_verdict;
    use crate::platform::Mode;

    fn mode(release: bool, store: bool) -> Mode {
        Mode {
            release,
            generate: false,
            check_only: false,
            store,
            tv: false,
            dev: false,
            device: None,
            jobs: 1,
            allow_ts_imports: false,
        }
    }

    /// OxyHQ/Mention#2930: Play's `org.mention.app` shipped with no Firebase for its id, and no push reached anyone.
    #[test]
    fn a_store_release_without_firebase_for_its_id_fails() {
        let why = || Some("no Firebase for `org.mention.app`".to_string());
        let error = release_push_verdict(&mode(true, true), why()).expect_err("a store release fails");
        assert!(error.contains("store release") && error.contains("`org.mention.app`"), "{error}");
        let warning = release_push_verdict(&mode(true, false), why()).expect("a release build warns");
        assert!(warning.is_some_and(|w| w.contains("WARNING")));
        assert_eq!(release_push_verdict(&mode(false, false), why()), Ok(None));
        assert_eq!(release_push_verdict(&mode(true, true), None), Ok(None));
    }
}
