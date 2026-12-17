//! `bloom` (and its migration alias `bloomc`): Bloom's command line (ADR 0002, section 2).
//!
//! ```text
//! bloom --version
//! bloom new <name> [--template app|module|package-app|package-module]
//! bloom check [--platform web,android,ios] [--tsc] [--project <dir>] [--allow-ts-imports] [--jobs N] [paths…]
//! bloom fmt [--check] [--fix | --fix-only] [--jobs N] [paths…]
//! bloom build web|android|ios [--release] [--store] [--generate] [--check-only] [--tv]
//! bloom run web|android|ios [--release] [--device <serial>] [--tv]
//! bloom dev web [--release] [--port N] [--device-port N] [--view Module/View] [--editor <name or URL template>]
//! bloom dev android [--device <serial>]
//! bloom test [filter]
//! bloom add <package> [--from <version>] [--npm <npm-package>]
//! bloom bind <npm-package>[@version] [--name <Name>]
//! bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>
//! bloom migrate --from 0.x [--check] [--jobs N] <paths…>
//! bloom gen illustrations <dir>… --out <dir> [--aspect] [--check]
//! bloom lsp
//! bloom ir [--platform android|ios] [--text] [--out <dir>]
//! bloom abi [--platform android|ios] [--out <file>]
//! bloom patch --abi <record> [--cold-start] [--channel <name>] [--number N] [--base <dir>] [--out <dir>]
//! bloomc build <dir> --out <dir> [--jobs N] [--no-cache] [--dev] [--platform web|android|ios] [--lib [--emit js|ts]]
//! ```
//!
//! Inside a package (a directory with `Package.bloom`, or below one), `check`,
//! `fmt` and `test` take the package's targets when no path is given, and every
//! file resolves its imports through the package's modules. A path is a `.bloom`
//! file or a directory searched for them (skipping `node_modules` and hidden
//! directories). Files run in parallel on `--jobs` threads (the machine's
//! parallelism by default); output and diagnostics come out in path order, so a
//! run is deterministic.

mod actions;
mod bind;
mod bloomgo;
mod bloomgo_adb;
mod bloomgo_cli;
mod build;
mod complete;
mod deps;
mod devweb;
mod dom;
mod edge_worker;
mod files;
mod illustrations;
mod json;
mod library;
mod lsp;
mod migrate;
mod navigation;
mod parallel;
mod platform;
mod platforms;
mod project;
mod qr;
mod routes;
mod scaffold;
mod signing;
mod site;
mod standalone;
mod testing;
mod text;
mod tokens;
mod tsc;
mod updates;
mod workspace;

use std::path::PathBuf;
use std::process::ExitCode;

const USAGE: &str = "usage:
  bloom --version
  bloom new <name> [--template app|module|package-app|package-module]
  bloom check [--platform web,android,ios] [--tsc] [--project <dir>] [--allow-ts-imports] [--jobs N] [paths…]
  bloom fmt [--check] [--fix | --fix-only] [--jobs N] [paths…]
  bloom build web|android|ios [--release] [--store] [--generate] [--check-only] [--tv] [--view Module/View] [--base /path/]
  bloom run web|android|ios [--release] [--device <serial>] [--tv]
  bloom run go [--lan] [--port N] [--platform android|ios] [--no-interactive]
  bloom dev web [--release] [--port N] [--device-port N] [--view Module/View] [--editor vscode|cursor|zed|idea|<URL template>]
  bloom dev android [--device <serial>]
  bloom test [filter]
  bloom add <package> [--from <version>] [--npm <npm-package>]
  bloom bind <npm-package>[@version] [--name <Name>]
  bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>
  bloom migrate --from 0.x [--check] [--jobs N] <paths…>
  bloom gen illustrations <dir>… --out <dir> [--aspect] [--check]
  bloom lsp
  bloom ir [--platform android|ios] [--text] [--out <dir>]
  bloom ir --go [--platform android|ios] [--out <dir>]
  bloom abi [--platform android|ios] [--out <file>]
  bloom patch --abi <record> [--cold-start] [--channel <name>] [--number N] [--base <dir>] [--out <dir>]
  bloomc build <dir> --out <dir> [--jobs N] [--no-cache] [--dev] [--platform web|android|ios] [--lib [--emit js|ts]]";

/// The command line, read by hand (the workspace takes no new crates).
#[derive(Debug, Default)]
struct Args {
    command: String,
    paths: Vec<PathBuf>,
    out: Option<PathBuf>,
    jobs: Option<usize>,
    check: bool,
    /// `gen illustrations --aspect`: each view's `size` is its width, its height the art's own aspect (a wordmark), not a square.
    aspect: bool,
    /// `fmt --fix`: apply the fix-its of deprecations first.
    fix: bool,
    /// `fmt --fix-only`: apply them and leave the layout as written.
    fix_only: bool,
    no_cache: bool,
    dev: bool,
    /// `bloomc build <dir> --platform web`: what `#if os(…)` tests.
    platform: Option<bloom_lang::Platform>,
    /// `check --platform web,android`: the platforms the package is held to (every `--platform`
    /// given, each a list); none, the manifest's.
    platforms: Vec<&'static str>,
    /// `build web --view Module/View`: the view the page mounts.
    view: Option<String>,
    /// `build web --base /path/`: where the page is served from.
    web_base: Option<String>,
    /// `bloomc build <package> --out <dir> --lib`: a plain npm library (`.js` + `.d.ts`).
    lib: bool,
    /// `--lib --emit ts`: TypeScript sources with `.js` specifiers, for a package's own tsc.
    emit_ts: bool,
    release: bool,
    /// `build|run android|ios --target native`: the standalone application, the one build there is.
    target: bool,
    /// `build android --generate`: write the Gradle project (for Android Studio) and stop.
    generate: bool,
    /// `build android --check-only`: write the Gradle project and compile its Kotlin (`:app:compileDebugKotlin`), no APK.
    check_only: bool,
    /// `build|run android --tv`: the app's TV bundle (`app.tv`, docs/tv.mdx): its `.tv.bloom` files first, a TV launcher's manifest.
    tv: bool,
    /// `build android --store`: a release for the stores, the app bundle (AAB) and one APK per
    /// ABI, signed and checked against `$BLOOM_ANDROID_CERT_SHA256` when it is set.
    store: bool,
    tsc: bool,
    /// `check --tsc --project <dir>` outside a package: the tsconfig project to check against.
    project: Option<PathBuf>,
    allow_ts_imports: bool,
    template: Option<String>,
    device: Option<String>,
    from: Option<String>,
    npm: Option<String>,
    name: Option<String>,
    write: bool,
    report: bool,
    print: bool,
    /// `patch --abi <record>`: the store build's ABI record the patch is compiled against.
    abi: Option<PathBuf>,
    /// `patch --cold-start`: the patch applies at the next cold start (new layouts allowed).
    cold_start: bool,
    /// `patch --channel <name>`: the update channel (`production` by default).
    channel: Option<String>,
    /// `patch --number N`: the patch's number on its store build.
    number: Option<u64>,
    /// `patch --base <dir>`: the previous patch's package, for deltas.
    base: Option<PathBuf>,
    /// `ir --text`: the IR as text.
    text: bool,
    /// `ir --go`: the project as a BloomGO bundle (ADR 0005).
    bloomgo: bool,
    /// `run go --lan`: listen on the network, not only the loopback.
    lan: bool,
    /// `run go --no-interactive`: no key menu, only lines, whatever the terminal is.
    no_interactive: bool,
    /// `run go --port N`, `dev web --port N`: the dev server's port (a free one by default).
    port: Option<u16>,
    /// The exact localhost port a phone opens through port forwarding.
    device_port: Option<u16>,
    /// `dev web --editor`: how the inspector opens a file.
    editor: Option<String>,
}

fn parse_args(raw: impl IntoIterator<Item = String>) -> Result<Args, String> {
    let mut raw = raw.into_iter();
    let mut args = Args { command: raw.next().ok_or("no command")?, ..Args::default() };
    let value = |raw: &mut dyn Iterator<Item = String>, flag: &str, what: &str| {
        raw.next().ok_or(format!("{flag} needs {what}"))
    };
    while let Some(arg) = raw.next() {
        match arg.as_str() {
            "--check" => args.check = true,
            "--aspect" => args.aspect = true,
            "--fix" => args.fix = true,
            "--fix-only" => args.fix_only = true,
            "--write" => args.write = true,
            "--report" => args.report = true,
            "--print" => args.print = true,
            "--no-cache" => args.no_cache = true,
            "--dev" => args.dev = true,
            "--lib" => args.lib = true,
            "--emit" => {
                let what = value(&mut raw, "--emit", "js or ts")?;
                args.emit_ts = match what.as_str() {
                    "ts" => true,
                    "js" => false,
                    other => return Err(format!("--emit {other}: not js or ts")),
                };
            }
            "--platform" => {
                let names = value(&mut raw, "--platform", "web, android or ios")?;
                for name in names.split(',').map(str::trim).filter(|n| !n.is_empty()) {
                    let platform = bloom_lang::Platform::from_host(name)
                        .ok_or(format!("--platform {name}: not web, android or ios"))?;
                    args.platform = Some(platform);
                    let host = ["web", "android", "ios"].into_iter().find(|h| *h == name).expect("a host");
                    if !args.platforms.contains(&host) {
                        args.platforms.push(host);
                    }
                }
            }
            // The DOM is the web's one renderer and the standalone application the native platforms'
            // one build: `--renderer dom` and `--target native` name them, for scripts that still do.
            "--renderer" => {
                let name = value(&mut raw, "--renderer", "dom")?;
                if name != "dom" {
                    return Err(format!("--renderer {name}: the DOM is the web's only renderer"));
                }
            }
            "--view" => args.view = Some(value(&mut raw, "--view", "a view (Module/View)")?),
            "--release" => args.release = true,
            "--target" => {
                let name = value(&mut raw, "--target", "native")?;
                if name != "native" {
                    return Err(format!(
                        "--target {name}: the standalone application (`native`) is the only build"
                    ));
                }
                args.target = true;
            }
            "--generate" => args.generate = true,
            "--check-only" => args.check_only = true,
            "--tv" => args.tv = true,
            "--store" => {
                args.store = true;
                args.release = true;
            }
            "--tsc" => args.tsc = true,
            "--project" | "-p" => args.project = Some(value(&mut raw, "--project", "a directory")?.into()),
            "--allow-ts-imports" => args.allow_ts_imports = true,
            "--out" => args.out = Some(value(&mut raw, "--out", "a directory")?.into()),
            "--template" => {
                args.template =
                    Some(value(&mut raw, "--template", "app, module, package-app or package-module")?)
            }
            "--device" => args.device = Some(value(&mut raw, "--device", "a device serial")?),
            "--from" => args.from = Some(value(&mut raw, "--from", "a version")?),
            "--npm" => args.npm = Some(value(&mut raw, "--npm", "an npm package")?),
            "--name" => args.name = Some(value(&mut raw, "--name", "a module name")?),
            "--abi" => args.abi = Some(value(&mut raw, "--abi", "an ABI record")?.into()),
            "--cold-start" => args.cold_start = true,
            "--channel" => args.channel = Some(value(&mut raw, "--channel", "a channel name")?),
            "--number" => {
                let n = value(&mut raw, "--number", "a patch number")?;
                args.number = Some(
                    n.parse().ok().filter(|&n| n > 0).ok_or(format!("--number {n}: not a patch number"))?,
                );
            }
            // `patch --base <dir>` is the package a patch is built against; `build web --base /path/` is where the page is served from.
            "--base" if args.command == "patch" => {
                args.base = Some(value(&mut raw, "--base", "a patch package")?.into())
            }
            "--base" => args.web_base = Some(value(&mut raw, "--base", "a path (/app/)")?),
            "--text" => args.text = true,
            "--go" => args.bloomgo = true,
            "--lan" => args.lan = true,
            "--no-interactive" => args.no_interactive = true,
            "--editor" => args.editor = Some(value(&mut raw, "--editor", "an editor or a URL template")?),
            "--device-port" => {
                let n = value(&mut raw, "--device-port", "a port")?;
                args.device_port =
                    Some(n.parse().ok().filter(|&n| n > 0).ok_or(format!("--device-port {n}: not a port"))?);
            }
            "--port" => {
                let n = value(&mut raw, "--port", "a port")?;
                args.port = Some(n.parse().map_err(|_| format!("--port {n}: not a port"))?);
            }
            "--jobs" | "-j" => {
                let n = value(&mut raw, "--jobs", "a number")?;
                args.jobs =
                    Some(n.parse().ok().filter(|&n| n > 0).ok_or(format!("--jobs {n}: not a count"))?);
            }
            flag if flag.starts_with('-') => return Err(format!("unknown flag {flag}")),
            path => args.paths.push(path.into()),
        }
    }
    if args.device_port.is_some() && !(args.command == "dev" && args.paths == [PathBuf::from("web")]) {
        return Err("--device-port is for `dev web`".into());
    }
    // `--write`, `--report` and `--print` are `migrate`'s (of `.tsx` modules), and `--check` of a
    // migration is `--from 0.x`'s: another command would ignore them.
    let tsx_migration = args.command == "migrate" && args.from.is_none();
    for (set, flag) in [(args.write, "--write"), (args.report, "--report"), (args.print, "--print")] {
        if set && !tsx_migration {
            return Err(format!("{flag} is for `migrate` of .tsx modules (without --from)"));
        }
    }
    if args.check && args.command == "migrate" && args.from.is_none() {
        return Err("--check is for `migrate --from 0.x`; `migrate` without --write changes nothing".into());
    }
    // A store release is the app bundle and the APKs of `build android` alone: `run` would
    // install the bundle, and the web build makes no store artifacts.
    let android_build = args.command == "build" && args.paths == [PathBuf::from("android")];
    if args.target && !matches!(args.command.as_str(), "build" | "run") {
        return Err("--target is for `build` and `run`".into());
    }
    if args.check_only && !android_build {
        return Err(
            "--check-only is for `build android`: the generated project's Kotlin compiled, no APK".into()
        );
    }
    if args.check_only && (args.generate || args.store || args.release) {
        return Err(
            "--check-only compiles the debug variant's Kotlin: not with --generate, --store or --release"
                .into(),
        );
    }
    if args.tv
        && !(matches!(args.command.as_str(), "build" | "run") && args.paths == [PathBuf::from("android")])
    {
        return Err("--tv is for `build android` and `run android`: the app's TV bundle".into());
    }
    if args.store && !android_build {
        return Err("--store is for `build android`: a store release's bundle and APKs".into());
    }
    Ok(args)
}

/// The program's name as invoked: `bloom` or `bloomc`.
fn program() -> String {
    std::env::args()
        .next()
        .and_then(|a| PathBuf::from(a).file_stem().map(|s| s.to_string_lossy().into_owned()))
        .filter(|s| s == "bloomc")
        .unwrap_or_else(|| "bloom".into())
}

/// The one positional argument of a command.
fn one(args: &Args, what: &str) -> Result<String, String> {
    match args.paths.as_slice() {
        [one] => Ok(one.to_string_lossy().into_owned()),
        _ => Err(format!("{} takes {what}", args.command)),
    }
}

pub fn main() -> ExitCode {
    // WASI has no working directory of its own: js/bloomc.js passes it as PWD.
    #[cfg(target_os = "wasi")]
    if let Ok(dir) = std::env::var("PWD") {
        let _ = std::env::set_current_dir(dir);
    }
    let name = program();
    let args = match parse_args(std::env::args().skip(1)) {
        Ok(args) => args,
        Err(message) => {
            eprintln!("{name}: {message}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let jobs =
        args.jobs.unwrap_or_else(|| std::thread::available_parallelism().map_or(1, |n| n.get()).min(6));
    let result = run(&args, jobs);
    match result {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(message) => {
            eprintln!("{name}: {message}");
            ExitCode::from(2)
        }
    }
}

/// `build`/`run` of a package: the DOM page on the web, the standalone application (Compose,
/// SwiftUI) on Android and iOS.
fn run_package(platform: &str, args: &Args, check: &project::CheckOptions) -> Result<bool, String> {
    let package = project::require(&[])?;
    let run = args.command == "run";
    if args.target && !matches!(platform, "android" | "ios") {
        return Err(format!("--target is for the native platforms (android, ios), not {platform}"));
    }
    match platform {
        "web" => {
            package.require_platform(platform)?;
            let options = dom::DomOptions {
                jobs: check.jobs,
                view: args.view.clone(),
                dev: args.dev || (run && !args.release),
                base: dom::normalize_base(args.web_base.as_deref().unwrap_or("/")),
            };
            if !dom::build(&package, &options)? {
                return Ok(false);
            }
            // The app's Worker (ADR 0013): its page per address at the edge. A single view's page (`--view`) is no app.
            if options.view.is_none() {
                let worker = edge_worker::write_worker(&package, &options.base, options.dev)?;
                eprintln!("bloom: web: the Worker is {}", worker.display());
            }
            if run {
                dom::serve(&package)?;
            }
            Ok(true)
        }
        "android" | "ios" => {
            let mode = platform::Mode::new(args, check);
            if run {
                standalone::run(&package, platform, &mode)
            } else {
                standalone::build(&package, platform, &mode)
            }
        }
        other => Err(format!("{other}: not web, android or ios")),
    }
}

fn run(args: &Args, jobs: usize) -> Result<bool, String> {
    let check_options = project::CheckOptions {
        jobs,
        tsc: args.tsc,
        allow_ts_imports: args.allow_ts_imports,
        platforms: args.platforms.clone(),
    };
    // A command that reads the package once and ends reads each file's stamp once (`bloom_lang::freeze_files`); `run go`
    // serves and watches, and `fmt` writes the sources it reads.
    let serves = args.command == "run" && args.paths.first().is_some_and(|p| p.as_os_str() == "go");
    if matches!(args.command.as_str(), "check" | "build" | "run" | "test") && !serves {
        bloom_lang::freeze_files();
    }
    match args.command.as_str() {
        "new" => scaffold::new(&one(args, "a package name")?, args.template.as_deref().unwrap_or("app")),
        "check" => match project::find(&args.paths)? {
            Some(package) if args.paths.is_empty() => project::check(&package, &check_options),
            // Outside a package: the emitted TS of the files, checked by the project's tsc.
            _ if args.tsc => tsc::check(&args.paths, args.project.as_deref(), jobs),
            _ => build::check(&args.paths, jobs, args.allow_ts_imports),
        },
        "fmt" => match project::find(&args.paths)? {
            Some(package) if args.paths.is_empty() && args.fix_only => {
                build::fix_only(&package.source_dirs(), jobs)
            }
            Some(package) if args.paths.is_empty() => {
                build::fmt(&package.source_dirs(), args.check, args.fix, jobs)
            }
            _ if args.paths.is_empty() => Err("fmt takes paths outside a package".into()),
            _ if args.fix_only => build::fix_only(&args.paths, jobs),
            _ => build::fmt(&args.paths, args.check, args.fix, jobs),
        },
        "build" => match (args.paths.as_slice(), &args.out) {
            // `bloomc build <package> --out <dir> --lib`: a plain npm library.
            ([dir], Some(out)) if args.lib => library::build(
                dir,
                out,
                &build::BuildOptions { jobs, cache: false, dev: args.dev, platform: args.platform },
                if args.emit_ts { library::Emit::Ts } else { library::Emit::Js },
            ),
            // `bloomc build <dir> --out <dir>`: the 0.x file build.
            ([dir], Some(out)) => build::build(
                dir,
                out,
                &build::BuildOptions { jobs, cache: !args.no_cache, dev: args.dev, platform: args.platform },
            ),
            ([platform], None) => run_package(&platform.to_string_lossy(), args, &check_options),
            _ => Err("build takes a platform (web, android or ios), or <dir> --out <dir>".to_string()),
        },
        "run" => {
            let platform = one(args, "a platform (web, android, ios or go)")?;
            if platform == "go" {
                return bloomgo::serve(
                    &project::require(&[])?,
                    &bloomgo::ServeOptions {
                        platform: args.platform,
                        lan: args.lan,
                        port: args.port,
                        no_interactive: args.no_interactive,
                    },
                );
            }
            run_package(&platform, args, &check_options)
        }
        "dev" => {
            let platform = one(args, "a platform (web)")?;
            if platform == "android" {
                let package = project::require(&[])?;
                let mode = platform::Mode::new(args, &check_options);
                return standalone::dev(&package, &mode);
            }
            if platform != "web" {
                return Err(format!(
                    "dev {platform}: `bloom dev web` and `bloom dev android` are the ones there are"
                ));
            }
            devweb::serve(
                &project::require(&[])?,
                devweb::DevOptions {
                    jobs,
                    release: args.release,
                    device_port: args.device_port,
                    view: args.view.clone(),
                    port: args.port,
                    editor: args.editor.clone(),
                },
            )
        }
        "test" => {
            let package = project::require(&[])?;
            testing::run(
                &package,
                args.paths.first().map(|p| p.to_string_lossy().into_owned()),
                &check_options,
            )
        }
        "add" => {
            let package = project::require(&[])?;
            deps::add(&package, &one(args, "a package")?, args.from.as_deref(), args.npm.as_deref())
        }
        "bind" => {
            let package = project::require(&[])?;
            bind::bind(&package, &one(args, "an npm package")?, args.name.as_deref())
        }
        "migrate" => match args.from.as_deref() {
            Some("0.x") => build::migrate(&args.paths, args.check, jobs),
            Some(other) => Err(format!("migrate --from {other}: only 0.x is known")),
            // Embedded-language `.tsx` modules to Bloom 2.0 (ADR 0002, phase D).
            None => migrate::migrate(
                &args.paths,
                &migrate::MigrateOptions { jobs, write: args.write, report: args.report, print: args.print },
            ),
        },
        "gen" => match args.paths.split_first() {
            Some((what, dirs)) if what.as_os_str() == "illustrations" => {
                let out = args.out.as_deref().ok_or("gen illustrations needs --out <dir>")?;
                illustrations::run(dirs, out, args.check, args.aspect)
            }
            _ => Err("gen takes what to generate: `bloom gen illustrations <dir>… --out <dir>`".into()),
        },
        "lsp" => lsp::serve(std::io::stdin().lock(), std::io::stdout().lock()),
        "ir" if args.bloomgo => bloomgo::ir(&project::require(&[])?, args.platform, args.out.as_deref()),
        "ir" => updates::ir(&project::require(&[])?, args.platform, args.text, args.out.as_deref()),
        "abi" => updates::abi(&project::require(&[])?, args.platform, args.out.as_deref()),
        "patch" => updates::patch(
            &project::require(&[])?,
            &updates::PatchArgs {
                abi: args.abi.clone().ok_or("patch needs --abi <record>: the store build's ABI record")?,
                cold_start: args.cold_start,
                channel: args.channel.clone().unwrap_or_else(|| "production".into()),
                number: args.number.unwrap_or(1),
                base: args.base.clone(),
                out: args.out.clone(),
            },
        ),
        "--version" | "-V" => {
            // Report the SDK built into the actual executable. The private Rust crate
            // itself has no release version and a launcher may belong to a different install.
            let package = json::parse(include_str!("../../../package.json"))?;
            let version = package.get("version").as_str().ok_or("missing compiler package version")?;
            println!("bloom {version}");
            Ok(true)
        }
        "help" | "--help" | "-h" => {
            println!("{USAGE}");
            Ok(true)
        }
        other => Err(format!("unknown command {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(line: &str) -> Result<Args, String> {
        parse_args(line.split_whitespace().map(String::from))
    }

    #[test]
    fn device_port_is_a_concrete_web_preview_port() {
        assert_eq!(args("dev web --device-port 8080").unwrap().device_port, Some(8080));
        assert!(args("dev web --device-port 0").is_err());
        assert!(args("dev web --device-port 65536").is_err());
        assert!(args("build web --device-port 8080").is_err());
    }

    #[test]
    fn reads_the_patch_flags() {
        let a =
            args("patch --abi store.json --cold-start --number 3 --channel beta --base p2 --out p3").unwrap();
        assert_eq!(a.command, "patch");
        assert_eq!(a.abi, Some(PathBuf::from("store.json")));
        assert!(a.cold_start);
        assert_eq!(a.number, Some(3));
        assert_eq!(a.channel.as_deref(), Some("beta"));
        assert_eq!(a.base, Some(PathBuf::from("p2")));
        assert_eq!(a.out, Some(PathBuf::from("p3")));
        assert!(args("ir --text --platform ios").unwrap().text);
        assert!(args("patch --number 0").is_err());
    }

    #[test]
    fn reads_flags_and_paths_in_any_order() {
        let a = args("build src --out lib -j 3 --no-cache").unwrap();
        assert_eq!(a.command, "build");
        assert_eq!(a.paths, [PathBuf::from("src")]);
        assert_eq!(a.out, Some(PathBuf::from("lib")));
        assert_eq!(a.jobs, Some(3));
        assert!(a.no_cache);
        let a = args("run android --release --device emulator-5554").unwrap();
        assert_eq!(a.paths, [PathBuf::from("android")]);
        assert!(a.release);
        assert_eq!(a.device.as_deref(), Some("emulator-5554"));
        let a = args("new Demo --template module").unwrap();
        assert_eq!(a.template.as_deref(), Some("module"));
    }

    #[test]
    fn migrate_flags_are_only_for_migrate() {
        let a = args("migrate --write --report --print src").unwrap();
        assert!(a.write && a.report && a.print);
        assert!(args("migrate --from 0.x --check src").unwrap().check);
        for line in [
            "fmt --write x",
            "check --report x",
            "build web --print",
            "migrate --from 0.x --write src",
            "migrate --check src",
        ] {
            assert!(args(line).is_err(), "{line}");
        }
    }

    /// `--target native` and `--renderer dom` name the one build and the one renderer there are.
    #[test]
    fn target_and_renderer_name_the_one_there_is() {
        assert!(args("build android --target native --store").unwrap().target);
        assert!(!args("build android").unwrap().target);
        assert!(args("build web --renderer dom").is_ok());
        for (line, error) in [
            ("build android --target react-native", "the only build"),
            ("build web --renderer react", "only renderer"),
            ("check --target native", "for `build` and `run`"),
            ("build android --target", "needs"),
        ] {
            let message = args(line).unwrap_err();
            assert!(message.contains(error), "{line}: {message}");
        }
    }

    #[test]
    fn store_is_a_release() {
        let a = args("build android --store").unwrap();
        assert!(a.store && a.release);
    }

    #[test]
    fn store_is_only_for_an_android_build() {
        for line in ["run android --store", "build web --store", "check --store"] {
            let error = args(line).unwrap_err();
            assert!(error.contains("--store is for `build android`"), "{line}: {error}");
        }
    }

    #[test]
    fn check_only_compiles_an_android_build() {
        assert!(args("build android --check-only").unwrap().check_only);
        for line in ["run android --check-only", "build web --check-only", "check --check-only"] {
            let error = args(line).unwrap_err();
            assert!(error.contains("--check-only is for `build android`"), "{line}: {error}");
        }
        for line in ["build android --check-only --generate", "build android --check-only --release"] {
            assert!(args(line).unwrap_err().contains("not with --generate"), "{line}");
        }
    }

    #[test]
    fn tv_is_an_android_build() {
        assert!(args("build android --tv --check-only").unwrap().tv);
        assert!(args("run android --tv").unwrap().tv);
        for line in ["build web --tv", "build ios --tv", "check --tv", "dev android --tv"] {
            let error = args(line).unwrap_err();
            assert!(error.contains("--tv is for `build android`"), "{line}: {error}");
        }
    }

    #[test]
    fn rejects_unknown_flags_and_bad_counts() {
        assert!(args("fmt --write x").is_err());
        assert!(args("fmt --overwrite x").is_err());
        assert!(args("check -j 0 x").is_err());
        assert!(args("new --template").is_err());
        assert!(args("").is_err());
    }
}
