//! `bloom check`'s platform checks: the package held to what each platform it builds for draws.
//!
//! A file that type-checks may still use what one platform cannot draw: the DOM renderer reports
//! it as B0960 (B0961 for what needs React) when it compiles the file for the web, and the
//! Compose and SwiftUI backends name each construct they do not cover when they emit the program.
//! Before these checks those reports came only from `bloom test`, `bloom build` and the dev
//! server, so a package that passed `bloom check` broke its apps. Now `check` runs them for each
//! platform the manifest lists (a library's `platforms`, all three when it lists none), or those
//! `--platform` names.
//!
//! - **web**: every file as the DOM build compiles it (its `.web.bloom` alternative where it has
//!   one), with the web's conditions. Each file's result is cached under its check key, so an
//!   unchanged file is not compiled again.
//! - **android**, **ios**: the program the native build emits (the `.app` target's modules, or
//!   every module of a library), through the Compose or SwiftUI backend, Gradle and Xcode not
//!   involved. Its result is cached under the text of every `.bloom` file it reads.
//!
//! The platforms run at the same time; their reports come out in the order web, android, ios.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::time::Instant;

use crate::build::{compiler_digest, hash, shown};
use crate::project::{CheckOptions, Package};

/// What one platform's check found.
struct Report {
    /// Each problem, rendered.
    problems: Vec<String>,
    /// The line that sums it up.
    summary: String,
}

/// The platforms `options` asks for (the manifest's when it names none), in the order web,
/// android, ios; an error for one the manifest does not list.
pub fn selected(package: &Package, options: &CheckOptions) -> Result<Vec<&'static str>, String> {
    let manifest = &package.manifest;
    for &wanted in &options.platforms {
        if !manifest.builds_for(wanted) {
            return Err(format!(
                "--platform {wanted}: the manifest does not list it among its platforms ({})",
                manifest.platform_names()
            ));
        }
    }
    Ok(["web", "android", "ios"]
        .into_iter()
        .filter(|p| {
            if options.platforms.is_empty() { manifest.builds_for(p) } else { options.platforms.contains(p) }
        })
        .collect())
}

/// Holds the package to each selected platform; `keys` are its files' check keys. False when a
/// platform cannot draw something the package uses.
pub fn check(
    package: &Package,
    options: &CheckOptions,
    keys: &BTreeMap<PathBuf, u128>,
) -> Result<bool, String> {
    let platforms = selected(package, options)?;
    if platforms.is_empty() {
        return Ok(true);
    }
    let digest = compiler_digest(false);
    let reports: Vec<Result<Report, String>> = std::thread::scope(|scope| {
        let native: Vec<_> = platforms
            .iter()
            .filter(|p| **p != "web")
            .map(|&platform| {
                // The checker recurses deep on a long file: a main thread's stack, and more.
                std::thread::Builder::new()
                    .name(format!("check-{platform}"))
                    .stack_size(32 * 1024 * 1024)
                    .spawn_scoped(scope, move || native(package, platform, digest))
                    .map_err(|e| e.to_string())
            })
            .collect();
        let mut reports = Vec::new();
        if platforms.contains(&"web") {
            reports.push(web(package, options, keys));
        }
        for handle in native {
            reports.push(match handle {
                Ok(handle) => handle.join().unwrap_or_else(|_| Err("a platform check panicked".into())),
                Err(error) => Err(error),
            });
        }
        reports
    });
    let mut ok = true;
    for report in reports {
        let report = report?;
        for problem in &report.problems {
            eprintln!("{problem}\n");
        }
        ok &= report.problems.is_empty();
        eprintln!("{}", report.summary);
    }
    Ok(ok)
}

const WEB_CACHE_HEADER: &str = "bloom-web 1";

/// The web: every file as the DOM build compiles it, B0960 and B0961 its reports.
fn web(package: &Package, options: &CheckOptions, keys: &BTreeMap<PathBuf, u128>) -> Result<Report, String> {
    let started = Instant::now();
    let cache_path = package.dot().join("cache/platform-web");
    let cached: BTreeSet<(u128, PathBuf)> = std::fs::read_to_string(&cache_path)
        .ok()
        .filter(|text| text.lines().next() == Some(WEB_CACHE_HEADER))
        .map(|text| {
            text.lines()
                .skip(1)
                .filter_map(|line| {
                    let (key, path) = line.split_once(' ')?;
                    Some((u128::from_str_radix(key, 16).ok()?, PathBuf::from(path)))
                })
                .collect()
        })
        .unwrap_or_default();
    // Of a file and its platform alternatives, the one the web reads.
    let files = bloom_lang::modules::for_platform(keys.keys().cloned().collect(), "web");
    let keyed: Vec<(PathBuf, u128)> = files
        .into_iter()
        .map(|file| {
            let key = hash(&[&keys[&file].to_le_bytes(), b"web"]);
            (file, key)
        })
        .collect();
    let stale: Vec<&(PathBuf, u128)> =
        keyed.iter().filter(|(file, key)| !cached.contains(&(*key, file.clone()))).collect();
    let compile = bloom_lang::Options {
        platform: Some(bloom_lang::Platform::Web),
        ..package.options(options.allow_ts_imports)
    };
    // What compiles is kept for `bloom build web` ([`crate::dom::DomCache`]): the build after a check compiles only what
    // the check could not keep.
    let cache = crate::dom::DomCache::load(package, false, options.allow_ts_imports)?;
    let results = crate::parallel::map(&stale, crate::parallel::checking(options.jobs), |(file, _)| {
        std::fs::read_to_string(file)
            .map(|source| {
                let output = bloom_lang::compile(&source, &shown(file), &compile);
                if output.diagnostics.is_empty() {
                    cache.record(file, &output.dependencies, &output.code);
                }
                output.diagnostics
            })
            .map_err(|e| format!("{}: {e}", file.display()))
    });
    cache.save()?;
    let mut problems = Vec::new();
    let mut failed = BTreeSet::new();
    for ((file, _), diagnostics) in stale.iter().zip(results) {
        let diagnostics = diagnostics?;
        if !diagnostics.is_empty() {
            failed.insert(file.clone());
        }
        problems.extend(diagnostics.into_iter().map(|d| d.rendered));
    }
    let mut text = format!("{WEB_CACHE_HEADER}\n");
    for (file, key) in keyed.iter().filter(|(file, _)| !failed.contains(file)) {
        text.push_str(&format!("{key:032x} {}\n", file.display()));
    }
    crate::project::write(&cache_path, &text)?;
    let unchanged = keyed.len() - stale.len();
    let cached =
        if unchanged == 0 { String::new() } else { format!(" ({unchanged} unchanged since the last check)") };
    let summary = format!(
        "bloom: web: compiled {} of {} for the DOM renderer{cached} ({}) in {} ms",
        stale.len(),
        plural(keyed.len(), "file"),
        plural(problems.len(), "error"),
        started.elapsed().as_millis()
    );
    Ok(Report { problems, summary })
}

/// Android or iOS: the program the native build emits, through its backend.
fn native(package: &Package, platform: &'static str, digest: u128) -> Result<Report, String> {
    let started = Instant::now();
    let backend = if platform == "android" { "Compose" } else { "SwiftUI" };
    let key = native_key(package, platform, digest)?;
    let cache_path = package.dot().join(format!("cache/platform-{platform}"));
    let header = format!("bloom-{platform} 1 {key:032x}\n");
    if let Some(stored) =
        std::fs::read_to_string(&cache_path).ok().and_then(|t| t.strip_prefix(&header).map(String::from))
    {
        let problems: Vec<String> =
            stored.split("\n\u{1e}\n").filter(|p| !p.is_empty()).map(String::from).collect();
        let summary = native_summary(platform, backend, problems.len(), " (unchanged since the last check)");
        return Ok(Report { problems, summary });
    }
    let apps = crate::standalone::app_targets(package);
    let only = (!apps.is_empty()).then_some(apps.as_slice());
    let problems = match crate::standalone::native_sources(package, platform, only, Default::default()) {
        Ok(_) => Vec::new(),
        Err(problems) => problems,
    };
    crate::project::write(&cache_path, &format!("{header}{}", problems.join("\n\u{1e}\n")))?;
    let timing = format!(" in {} ms", started.elapsed().as_millis());
    let summary = native_summary(platform, backend, problems.len(), &timing);
    Ok(Report { problems, summary })
}

fn native_summary(platform: &str, backend: &str, problems: usize, tail: &str) -> String {
    if problems == 0 {
        format!("bloom: {platform}: the {backend} backend draws the package{tail}")
    } else {
        format!(
            "bloom: {platform}: {} the {backend} backend does not draw{tail}",
            plural(problems, "problem")
        )
    }
}

/// What a native check reads: the compiler (with its standard library and runtimes), the
/// platform, and every `.bloom` file and manifest of the package and the packages it depends on
/// by `path:`.
fn native_key(package: &Package, platform: &str, digest: u128) -> Result<u128, String> {
    let mut dirs = package.source_dirs();
    let mut manifests = vec![bloom_lang::modules::manifest_path(&package.root)];
    for root in crate::dom::dependency_roots(package)? {
        manifests.push(bloom_lang::modules::manifest_path(&root));
        dirs.push(root);
    }
    let mut files = crate::files::bloom_files(&dirs)?;
    files.extend(manifests);
    files.sort();
    files.dedup();
    let mut bytes = digest.to_le_bytes().to_vec();
    bytes.extend(platform.as_bytes());
    for file in files {
        bytes.extend(file.as_os_str().as_encoded_bytes());
        bytes.extend(std::fs::read(&file).unwrap_or_default());
    }
    Ok(hash(&[&bytes]))
}

fn plural(n: usize, word: &str) -> String {
    format!("{n} {word}{}", if n == 1 { "" } else { "s" })
}
