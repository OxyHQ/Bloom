//! Build the owning application from its Bloom modules. These projects contain
//! Compose/SwiftUI and Bloom's runtime; no JavaScript bundle or Metro server.
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::{Platform, TargetKind};
use bloom_native::{Problem, Target};

use crate::platform::{Mode, application_id, device, run_in, shown_rel};
use crate::project::Package;

fn io(error: std::io::Error) -> String {
    error.to_string()
}

fn diagnostics(problems: Vec<Problem>) -> String {
    problems
        .into_iter()
        .map(|p| p.render(fs::read_to_string(&p.file).ok().as_deref()))
        .collect::<Vec<_>>()
        .join("\n")
}

fn emit(package: &Package, platform: &str, output: &Path) -> Result<(), String> {
    let (target, minimum) = package
        .manifest
        .platforms
        .iter()
        .find_map(|listed| match (platform, listed) {
            ("android", Platform::Android(minimum)) => Some((Target::KotlinCompose, *minimum)),
            ("ios", Platform::Ios(minimum)) => Some((Target::SwiftUI, *minimum)),
            _ => None,
        })
        .ok_or_else(|| format!("Package.bloom does not list {platform} in platforms:"))?;
    let apps = package
        .manifest
        .targets
        .iter()
        .filter(|t| t.kind == TargetKind::App)
        .map(|t| t.name.clone())
        .collect::<Vec<_>>();
    if apps.len() != 1 {
        return Err(format!(
            "building an application requires one .app target; Package.bloom declares {}",
            apps.len()
        ));
    }
    crate::platform::entry(package)?;
    // The Compose runtime bridges JSONValue, URL and Duration through the
    // compiled standard library. SwiftUI supplies these in its Swift package.
    let std_modules: &[&str] = if target == Target::KotlinCompose { &["JSON"] } else { &[] };
    let mut program = bloom_native::load_modules_for_target(&package.root, std_modules, Some(&apps), target)
        .map_err(diagnostics)?;
    program.islands.clear();
    let files = bloom_native::emit(&program, target).map_err(diagnostics)?;
    let id = application_id(package);
    match target {
        Target::SwiftUI => {
            bloom_native::swift::project::write_app_project(output, &program, &files, &id, minimum)
        }
        Target::KotlinCompose => {
            bloom_native::android::write_app_project(output, &program, &id, minimum)?;
            let source = output.join("app/src/main/kotlin");
            for file in files {
                crate::project::write(&source.join(file.path), &file.text)?;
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

fn android(package: &Package, dir: &Path, dist: &Path, mode: &Mode) -> Result<PathBuf, String> {
    let release = mode.release || mode.store;
    let key = if release { Some(crate::android::release_key(package)?) } else { None };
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
        return crate::android::store_release(package, dir, |task, abis, splits| {
            invoke(&[&format!(":app:{task}"), &format!("-PbloomArchitectures={abis}"), splits])
        });
    }
    let variant = if release { "release" } else { "debug" };
    invoke(&[if release { ":app:assembleRelease" } else { ":app:assembleDebug" }])?;
    let from = dir.join(format!("app/build/outputs/apk/{variant}/app-{variant}.apk"));
    let to = dist.join(format!("{}.apk", package.manifest.name));
    fs::copy(&from, &to).map_err(|e| format!("{}: {e}", from.display()))?;
    Ok(to)
}

fn ios(package: &Package, dir: &Path, dist: &Path, mode: &Mode, run: bool) -> Result<PathBuf, String> {
    let name = &package.manifest.name;
    run_in(dir, "xcodegen", &["generate", "--spec", "project.yml"]).map_err(|e| {
        format!(
            "{e}\nInstall XcodeGen and select a full Xcode installation to build the generated SwiftUI app."
        )
    })?;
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
    run_in(dir, "xcodebuild", &args)?;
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
    let native = package.dot().join("native");
    fs::create_dir_all(&native).map_err(io)?;
    let guard = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(native.join(format!("{platform}.lock")))
        .map_err(io)?;
    guard.lock().map_err(io)?;
    let staging = native.join(format!(".{platform}-sources"));
    if staging.exists() {
        fs::remove_dir_all(&staging).map_err(io)?;
    }
    emit(package, platform, &staging)?;
    let dir = native.join(platform);
    sync_generated(&staging, &dir, false)?;
    fs::remove_dir_all(&staging).map_err(io)?;
    if mode.generate {
        println!("bloom: {platform} project in {}", shown_rel(package, &dir));
        return Ok(None);
    }
    let dist = package.dot().join("dist").join(platform);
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
    let artifact = product(package, platform, mode, true)?.ok_or("no installable application was built")?;
    let id = application_id(package);
    match platform {
        "android" => {
            let serial = device(mode)?;
            run_in(&package.root, "adb", &["-s", &serial, "install", "-r", &artifact.to_string_lossy()])?;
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
