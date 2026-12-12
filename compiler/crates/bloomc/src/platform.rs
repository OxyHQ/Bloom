//! Options, entry points and tool invocation shared by the platform build commands.
use std::path::{Path, PathBuf};
use std::process::Command;

use bloom_lang::package::TargetKind;

use crate::project::{CheckOptions, Package};

/// How a build runs.
#[derive(Clone)]
pub struct Mode {
    pub release: bool,
    /// Write the native project and stop, without building it (`--generate`).
    pub generate: bool,
    /// Write the Android project and compile its Kotlin, without assembling an APK (`--check-only`).
    pub check_only: bool,
    /// A store release (`--store`): the AAB and one APK per ABI (`signing::store_release`).
    pub store: bool,
    /// The app's TV bundle (`--tv`, docs/tv.mdx): built apart from the phone's, in `android-tv/`.
    pub tv: bool,
    /// `bloom dev android`: the debug build also carries the route recorder (`standalone::DEV_FILES`).
    pub dev: bool,
    pub device: Option<String>,
    pub jobs: usize,
    pub allow_ts_imports: bool,
}

impl Mode {
    pub(crate) fn new(args: &crate::Args, check: &CheckOptions) -> Mode {
        Mode {
            release: args.release,
            generate: args.generate,
            check_only: args.check_only,
            store: args.store,
            tv: args.tv,
            dev: false,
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

pub(crate) fn tool(dir: &Path, program: &str, args: &[&str]) -> Command {
    let mut command = if program == "bun" {
        let mut bun = Command::new(std::env::var_os("BLOOM_BUN").unwrap_or_else(|| "bun".into()));
        bun.env("BUN_INSTALL_CACHE_DIR", crate::deps::store());
        bun
    } else {
        Command::new(program)
    };
    command.current_dir(dir).args(args);
    command
}

pub(crate) fn execute(mut command: Command) -> Result<(), String> {
    let result = command.status();
    let program = command.get_program().to_string_lossy();
    let status = result.map_err(|e| format!("{program}: {e}"))?;
    if status.success() {
        return Ok(());
    }
    let args: Vec<_> = command.get_args().map(|arg| arg.to_string_lossy()).collect();
    Err(format!("`{program} {}` failed ({status})", args.join(" ")))
}

pub fn run_in(dir: &Path, program: &str, args: &[&str]) -> Result<(), String> {
    execute(tool(dir, program, args))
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
