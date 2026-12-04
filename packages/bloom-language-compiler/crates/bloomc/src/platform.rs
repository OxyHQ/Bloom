//! Options, entry points and tool invocation shared by the platform build commands.
use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::TargetKind;

use crate::project::{CheckOptions, Package};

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
