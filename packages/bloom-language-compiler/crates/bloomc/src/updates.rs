//! `bloom ir`, `bloom abi` and `bloom patch`: Bloom Updates' compiler half (ADR 0004 D4,
//! docs/bloom-ir.mdx).
//!
//! - `bloom ir` lowers the package to Bloom IR and says what the IR does not cover yet (`--text`
//!   prints it, `--out` writes a `.blir` module per Bloom module);
//! - `bloom abi` writes the ABI record a store build ships with (by default
//!   `.bloom/abi/<platform>.json`), which its patches are compiled against;
//! - `bloom patch --abi <record>` compiles what changed since that store build into a patch: it
//!   prints what it patches and why, flags per-frame code, and refuses what needs a store release
//!   (exit 1); `--out` writes its package (`manifest.json` and zstd modules) for CI to sign.

use std::path::{Path, PathBuf};

use bloom_ir::abi::{self, Abi};
use bloom_ir::{lower, package, patch, program};

use crate::project::{self, Package};

/// The store platform a command is for: `android` unless `--platform` says `ios`.
fn store_platform(platform: Option<bloom_lang::Platform>) -> Result<bloom_lang::Platform, String> {
    match platform {
        None => Ok(bloom_lang::Platform::Android),
        Some(bloom_lang::Platform::Web) => {
            Err("the web has no store build: a deploy is its update (Bloom Updates is for android and ios)"
                .into())
        }
        Some(p) => Ok(p),
    }
}

fn load(package: &Package, platform: bloom_lang::Platform) -> Result<program::Program, String> {
    program::load(&package.root, platform).map_err(|errors| {
        for e in &errors {
            eprintln!("{e}");
        }
        format!("the package has {} error(s)", errors.len())
    })
}

pub fn ir(
    package: &Package,
    platform: Option<bloom_lang::Platform>,
    text: bool,
    out: Option<&Path>,
) -> Result<bool, String> {
    let program = load(package, store_platform(platform)?)?;
    let lowered = lower::lower(&program);
    let covered = lowered.units.iter().filter(|u| u.ir.is_ok()).count();
    for u in &lowered.units {
        if let Err(problems) = &u.ir {
            for p in problems {
                println!("{p} (in `{}`)", u.symbol);
            }
        }
    }
    let units: Vec<&lower::Unit> = lowered.units.iter().collect();
    let mut modules = lower::merge(&units);
    // A module of types only (the generated `Routes`, whose `Route` the app's modules name) too.
    patch::add_type_modules(&program, &mut modules);
    if text {
        for m in modules.values() {
            print!("{}", bloom_ir::text::disassemble(m));
        }
    }
    if let Some(dir) = out {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
        for (name, m) in &modules {
            let bytes = bloom_ir::binary::encode(m);
            std::fs::write(dir.join(format!("{name}.blir")), &bytes).map_err(|e| e.to_string())?;
        }
    }
    let bytes: usize = modules.values().map(|m| bloom_ir::binary::encode(m).len()).sum();
    println!(
        "Bloom IR {}.{}: {covered} of {} functions, views and constants covered; {} module(s), {bytes} bytes",
        bloom_ir::ir::MAJOR,
        bloom_ir::ir::MINOR,
        lowered.units.len(),
        modules.len()
    );
    Ok(covered == lowered.units.len())
}

pub fn abi(
    package: &Package,
    platform: Option<bloom_lang::Platform>,
    out: Option<&Path>,
) -> Result<bool, String> {
    let platform = store_platform(platform)?;
    let program = load(package, platform)?;
    let lowered = lower::lower(&program);
    let record = abi::record(&program, &lowered);
    let path = out.map(Path::to_path_buf).unwrap_or_else(|| {
        package.dot().join("abi").join(format!("{}.json", program::platform_name(platform)))
    });
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    project::write(&path, &record.pretty())?;
    let covered = record.functions.values().filter(|f| f.ir).count();
    println!(
        "{}: the ABI record of {} {} ({} build {}), store build {}; {covered} of {} functions patchable",
        path.display(),
        record.app,
        record.platform,
        record.version,
        record.build,
        &record.id[..16],
        record.functions.len()
    );
    Ok(true)
}

pub struct PatchArgs {
    pub abi: PathBuf,
    pub cold_start: bool,
    pub channel: String,
    pub number: u64,
    pub base: Option<PathBuf>,
    pub out: Option<PathBuf>,
}

pub fn patch(package: &Package, args: &PatchArgs) -> Result<bool, String> {
    let text = std::fs::read_to_string(&args.abi).map_err(|e| format!("{}: {e}", args.abi.display()))?;
    let store = Abi::parse(&text).map_err(|e| format!("{}: {e}", args.abi.display()))?;
    let platform = program::platform(&store.platform).ok_or(format!(
        "{}: a record for `{}`, which has no store build",
        args.abi.display(),
        store.platform
    ))?;
    let program = load(package, platform)?;
    let lowered = lower::lower(&program);
    let now = abi::record(&program, &lowered);
    let compiled =
        patch::compile(&store, &program, &lowered, &now, &patch::Options { cold_start: args.cold_start });
    print!("{}", compiled.report());
    if !compiled.ok() {
        println!(
            "{} refusal(s): this change ships in a store release, not over the air",
            compiled.refusals.len()
        );
        return Ok(false);
    }
    if compiled.functions.is_empty() {
        return Ok(true);
    }
    let out = args
        .out
        .clone()
        .unwrap_or_else(|| package.dot().join("patches").join(&store.id[..16]).join(args.number.to_string()));
    let written = package::write(
        &compiled,
        &out,
        &package::Options { channel: args.channel.clone(), number: args.number, base: args.base.clone() },
    )?;
    let total: usize = written.files.iter().map(|(_, n)| n).sum();
    println!(
        "{}: patch {} for store build {} ({}), {} function(s), {} file(s), {total} bytes; unsigned (CI signs manifest.json)",
        out.display(),
        args.number,
        &store.id[..16],
        compiled.apply.word(),
        compiled.functions.len(),
        written.files.len()
    );
    Ok(true)
}
