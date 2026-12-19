//! `cargo run -p bloom_native --example modifier_uses -- <package dir> <web|android|ios>`: each modifier call a package's own
//! `.bloom` code makes, as the checker resolves it for that platform (the files that platform reads, `X.web.bloom` before
//! `X.bloom`): one line a call, `file<TAB>line<TAB>node<TAB>modifier`, the node the constructor at the base of the chain (empty
//! when the base is no node of the spec: a view of the app, a view value). An enum's case or a method of a value is no modifier
//! call, so it is never listed: which apps use which modifier is read from code, not from text.

use bloom_lang::analysis::{Node, walk_item};
use bloom_lang::ast::{Expr, ExprKind};
use bloom_lang::backend::CallRes;
use std::path::PathBuf;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [dir, platform] = args.as_slice() else {
        eprintln!("usage: modifier_uses <package dir> <web|android|ios>");
        std::process::exit(2);
    };
    let platform = match platform.as_str() {
        "web" => bloom_lang::Platform::Web,
        "android" => bloom_lang::Platform::Android,
        "ios" => bloom_lang::Platform::Ios,
        other => {
            eprintln!("no platform {other}");
            std::process::exit(2);
        }
    };
    let program = match bloom_native::load_program_on(&PathBuf::from(dir), platform) {
        Ok(p) => p,
        Err(problems) => {
            for p in problems.iter().take(20) {
                eprintln!("{}: {}", p.file.display(), p.message);
            }
            std::process::exit(1);
        }
    };
    for module in program.modules.iter().filter(|m| !m.std) {
        for file in &module.files {
            let is_modifier =
                |e: &Expr| matches!(file.checked.calls.get(&e.id), Some(CallRes::Modifier { .. }));
            for item in &file.ast.items {
                walk_item(item, &mut |node| {
                    let Node::Expr(e) = node else { return };
                    let ExprKind::Call(call) = &e.kind else { return };
                    let ExprKind::Field(receiver, name) = &call.callee.kind else { return };
                    if !is_modifier(e) {
                        return;
                    }
                    // The chain's base: past every modifier call under this one.
                    let mut base: &Expr = receiver;
                    while let ExprKind::Call(c) = &base.kind
                        && let ExprKind::Field(inner, _) = &c.callee.kind
                        && is_modifier(base)
                    {
                        base = inner;
                    }
                    let node = match file.checked.calls.get(&base.id) {
                        Some(CallRes::Node(ctor)) => *ctor,
                        _ => "",
                    };
                    let line =
                        file.source[..(e.span.start as usize).min(file.source.len())].matches('\n').count()
                            + 1;
                    println!("{}\t{line}\t{node}\t{}", file.path.display(), name.name);
                });
            }
        }
    }
}
