//! `bloom` (and its migration alias `bloomc`): Bloom's command line (ADR 0002, section 2).
//!
//! ```text
//! bloom new <name> [--template app|module|package-app|package-module]
//! bloom init --adopt
//! bloom check [--tsc] [--project <dir>] [--allow-ts-imports] [--jobs N] [paths…]
//! bloom fmt [--check] [--fix | --fix-only] [--jobs N] [paths…]
//! bloom build web|android|ios [--release] [--store] [--target native|react-native] [--with-expo] [--generate]
//! bloom run web|android|ios [--release] [--device <serial>] [--with-expo]
//! bloom dev web [--port N] [--view Module/View] [--editor <name or URL template>]
//! bloom dev android [--device <serial>]
//! bloom test [filter]
//! bloom add <package> [--from <version>] [--npm <npm-package>]
//! bloom bind <npm-package>[@version] [--name <Name>]
//! bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>
//! bloom migrate --from 0.x [--check] [--jobs N] <paths…>
//! bloom gen illustrations <dir>… --out <dir> [--check]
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
mod adopt;
mod android;
mod bind;
mod bloomgo;
mod bloomgo_adb;
mod bloomgo_cli;
mod build;
mod complete;
mod deps;
mod devweb;
mod dom;
mod expo;
mod files;
mod illustrations;
mod json;
mod library;
mod lsp;
mod migrate;
mod navigation;
mod parallel;
mod platform;
mod project;
mod qr;
mod routes;
mod scaffold;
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
  bloom new <name> [--template app|module|package-app|package-module]
  bloom init --adopt
  bloom check [--tsc] [--project <dir>] [--allow-ts-imports] [--jobs N] [paths…]
  bloom fmt [--check] [--fix | --fix-only] [--jobs N] [paths…]
  bloom build web|android|ios [--release] [--store] [--target native|react-native] [--with-expo] [--generate] [--renderer react|dom] [--view Module/View] [--base /path/]
  bloom run web|android|ios [--release] [--device <serial>] [--with-expo]
  bloom run go [--lan] [--port N] [--platform android|ios] [--no-interactive]
  bloom dev web [--port N] [--view Module/View] [--editor vscode|cursor|zed|idea|<URL template>]
  bloom dev android [--device <serial>]
  bloom test [filter]
  bloom add <package> [--from <version>] [--npm <npm-package>]
  bloom bind <npm-package>[@version] [--name <Name>]
  bloom migrate [--write] [--report] [--print] [--jobs N] <paths…>
  bloom migrate --from 0.x [--check] [--jobs N] <paths…>
  bloom gen illustrations <dir>… --out <dir> [--check]
  bloom lsp
  bloom ir [--platform android|ios] [--text] [--out <dir>]
  bloom ir --go [--platform android|ios] [--out <dir>]
  bloom abi [--platform android|ios] [--out <file>]
  bloom patch --abi <record> [--cold-start] [--channel <name>] [--number N] [--base <dir>] [--out <dir>]
  bloomc build <dir> --out <dir> [--jobs N] [--no-cache] [--dev] [--platform web|android|ios] [--renderer react|dom] [--lib [--emit js|ts]]";

/// The command line, read by hand (the workspace takes no new crates).
#[derive(Debug, Default)]
struct Args {
    command: String,
    paths: Vec<PathBuf>,
    out: Option<PathBuf>,
    jobs: Option<usize>,
    check: bool,
    /// `fmt --fix`: apply the fix-its of deprecations first.
    fix: bool,
    /// `fmt --fix-only`: apply them and leave the layout as written.
    fix_only: bool,
    no_cache: bool,
    dev: bool,
    /// `bloomc build <dir> --platform web`: what `#if os(…)` tests.
    platform: Option<bloom_lang::Platform>,
    /// Explicit renderer override. Packages and host libraries have different defaults.
    renderer: Option<bloom_lang::Renderer>,
    /// `build web --renderer dom --view Module/View`: the view the page mounts.
    view: Option<String>,
    /// `build web --renderer dom --base /path/`: where the page is served from.
    web_base: Option<String>,
    /// `bloomc build <package> --out <dir> --lib`: a plain npm library (`.js` + `.d.ts`).
    lib: bool,
    /// `--lib --emit ts`: TypeScript sources with `.js` specifiers, for a package's own tsc.
    emit_ts: bool,
    release: bool,
    /// `build`/`run android --with-expo`: Expo's prebuild and modules underneath (the
    /// fallback while phase F replaces them, ADR 0002 section 7).
    with_expo: bool,
    /// `build|run android|ios --target native|react-native`: which build the package asks for, so
    /// a script does not depend on what its manifest implies. `native` is the standalone
    /// application (Compose and SwiftUI, no JavaScript); `react-native` the hybrid build over React
    /// Native's Gradle plugin. Without it a package that adopts a React Native app builds the
    /// hybrid and any other the standalone application.
    target: Option<BuildTarget>,
    /// `build android --generate`: write the Gradle project (for Android Studio) and stop.
    generate: bool,
    /// `build android --store`: a release for the stores, the app bundle (AAB) and one APK per
    /// ABI, signed and checked against `$BLOOM_ANDROID_CERT_SHA256` when it is set.
    store: bool,
    tsc: bool,
    /// `init --adopt`: an existing Expo app becomes a Bloom package.
    adopt: bool,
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
                let name = value(&mut raw, "--platform", "web, android or ios")?;
                args.platform = Some(
                    bloom_lang::Platform::from_host(&name)
                        .ok_or(format!("--platform {name}: not web, android or ios"))?,
                );
            }
            "--renderer" => {
                let name = value(&mut raw, "--renderer", "react or dom")?;
                args.renderer = Some(
                    bloom_lang::Renderer::parse(&name)
                        .ok_or(format!("--renderer {name}: not react or dom"))?,
                );
            }
            "--view" => args.view = Some(value(&mut raw, "--view", "a view (Module/View)")?),
            "--release" => args.release = true,
            "--target" => {
                let name = value(&mut raw, "--target", "native or react-native")?;
                args.target = Some(match name.as_str() {
                    "native" => BuildTarget::Native,
                    "react-native" => BuildTarget::ReactNative,
                    other => return Err(format!("--target {other}: not native or react-native")),
                });
            }
            "--with-expo" => args.with_expo = true,
            "--generate" => args.generate = true,
            "--store" => {
                args.store = true;
                args.release = true;
            }
            "--tsc" => args.tsc = true,
            "--adopt" => args.adopt = true,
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
    // install the bundle, and the web and Expo builds make no store artifacts.
    let android_build = args.command == "build" && args.paths == [PathBuf::from("android")];
    if args.target == Some(BuildTarget::Native) && args.with_expo {
        return Err("--target native is the application with no React Native; --with-expo is Expo's".into());
    }
    if args.target.is_some() && !matches!(args.command.as_str(), "build" | "run") {
        return Err("--target is for `build` and `run`".into());
    }
    if args.store && (!android_build || args.with_expo) {
        return Err(
            "--store is for `build android` (without --with-expo): a store release's bundle and APKs".into(),
        );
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

/// `--target`: the build an application asks for by name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum BuildTarget {
    Native,
    ReactNative,
}

/// Applications select the renderer at the package boundary. Compilation for a host
/// library (`build --out`) keeps its own renderer and does not pass through here.
fn run_package(platform: &str, args: &Args, check: &project::CheckOptions) -> Result<bool, String> {
    use bloom_lang::Renderer;
    let package = project::require(&[])?;
    if args.renderer == Some(Renderer::Dom) && (args.with_expo || platform != "web") {
        return Err("--renderer dom requires web and cannot be combined with --with-expo".into());
    }
    let run = args.command == "run";
    let standalone = match args.target {
        Some(BuildTarget::Native) if package.manifest.adopt.is_some() => {
            return Err(
                "--target native builds the standalone application, and this package adopts a React Native app (`adopt:`)"
                    .into(),
            );
        }
        Some(BuildTarget::Native) => true,
        Some(BuildTarget::ReactNative) => false,
        None => !args.with_expo && package.manifest.adopt.is_none(),
    };
    if args.target.is_some() && !matches!(platform, "android" | "ios") {
        return Err(format!("--target is for the native platforms (android, ios), not {platform}"));
    }
    if platform == "web" && (args.renderer == Some(Renderer::Dom) || (args.renderer.is_none() && standalone))
    {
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
        if run {
            dom::serve(&package)?;
        }
        return Ok(true);
    }
    let mode = platform::Mode::new(args, check);
    if standalone && args.renderer.is_none() && matches!(platform, "android" | "ios") {
        return if run {
            standalone::run(&package, platform, &mode)
        } else {
            standalone::build(&package, platform, &mode)
        };
    }
    if run { expo::run(&package, platform, &mode) } else { expo::build(&package, platform, &mode) }
}

fn run(args: &Args, jobs: usize) -> Result<bool, String> {
    let check_options =
        project::CheckOptions { jobs, tsc: args.tsc, allow_ts_imports: args.allow_ts_imports };
    match args.command.as_str() {
        "init" if args.adopt => adopt::adopt(&std::env::current_dir().map_err(|e| e.to_string())?),
        "init" => {
            Err("init takes --adopt (an existing Expo app); a new package is `bloom new <Name>`".into())
        }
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
                &build::BuildOptions {
                    jobs,
                    cache: false,
                    dev: args.dev,
                    platform: args.platform,
                    renderer: args.renderer.unwrap_or_default(),
                },
                if args.emit_ts { library::Emit::Ts } else { library::Emit::Js },
            ),
            // `bloomc build <dir> --out <dir>`: the 0.x file build.
            ([dir], Some(out)) => build::build(
                dir,
                out,
                &build::BuildOptions {
                    jobs,
                    cache: !args.no_cache,
                    dev: args.dev,
                    platform: args.platform,
                    renderer: args.renderer.unwrap_or_default(),
                },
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
                illustrations::run(dirs, out, args.check)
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

    /// `--target` names the build: the standalone application, or the hybrid over React Native.
    #[test]
    fn target_names_the_build() {
        assert_eq!(args("build android --target native --store").unwrap().target, Some(BuildTarget::Native));
        assert_eq!(args("run ios --target react-native").unwrap().target, Some(BuildTarget::ReactNative));
        assert_eq!(args("build android").unwrap().target, None);
        for (line, error) in [
            ("build android --target web", "not native or react-native"),
            ("build android --target native --with-expo", "no React Native"),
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
        for line in
            ["run android --store", "build web --store", "build android --store --with-expo", "check --store"]
        {
            let error = args(line).unwrap_err();
            assert!(error.contains("--store is for `build android`"), "{line}: {error}");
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
