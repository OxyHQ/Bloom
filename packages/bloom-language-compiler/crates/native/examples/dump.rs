// Local debugging aid (not committed): dumps a fixture's lowered tree and checker tables.
// cargo run -p bloom_native --example dump -- <file.bloom> [items|calls|fields|assigns|all]
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let path = std::path::Path::new(&args[1]);
    let what = args.get(2).map(String::as_str).unwrap_or("all");
    let name = path.file_stem().unwrap().to_string_lossy().to_string();
    let module: String = name
        .split('_')
        .map(|w| {
            let mut c = w.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        })
        .collect();
    let root = std::env::temp_dir().join(format!("bloom-dump-{}", std::process::id()));
    let dir = root.join("Sources").join(&module);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(root.join("Package.bloom"), format!("let package = Package(\n  name: \"Golden\",\n  platforms: [.android(26)],\n  targets: [.module(\"{module}\")]\n)\n")).unwrap();
    std::fs::copy(path, dir.join(format!("{name}.bloom"))).unwrap();
    let program = match bloom_native::load(&root) {
        Ok(p) => p,
        Err(e) => {
            for p in e {
                eprintln!("{}", p.message);
            }
            return;
        }
    };
    let _ = std::fs::remove_dir_all(&root);
    for m in &program.modules {
        for f in &m.files {
            let ck = &f.checked;
            if what == "items" || what == "all" {
                println!("{:#?}", f.lowered.items);
            }
            let src = &f.source;
            let at = |s: bloom_lang::ast::Span| {
                src.get(s.start as usize..s.end as usize).unwrap_or("?").replace('\n', " ")
            };
            let _ = at;
            if what == "locals" {
                for (i, l) in ck.locals.iter().enumerate() {
                    println!("local {i} {} {:?} {:?}", l.name, l.kind, l.ty);
                }
                let mut v: Vec<_> = ck.names.iter().collect();
                v.sort_by_key(|(k, _)| k.0);
                for (k, n) in v {
                    println!("name {:?} {:?} ty={:?}", k, n, ck.types.get(k));
                }
            }
            if what == "defs" {
                for (i, d) in ck.defs.iter().enumerate() {
                    if matches!(d.origin, bloom_lang::backend::Origin::Local) {
                        println!("def {i} {} {:?}", d.name, d.generics);
                    }
                }
            }
            if what == "bindings" {
                for (k, (l, f)) in &ck.bindings {
                    println!(
                        "binding {:?} local {l} {:?} ty={:?} local_ty={:?}",
                        k,
                        f,
                        ck.types.get(k),
                        ck.locals[*l].ty
                    );
                }
            }
            if what == "types" {
                let mut v: Vec<_> = ck.types.iter().collect();
                v.sort_by_key(|(k, _)| k.0);
                for (k, t) in v {
                    println!("type {:?} {:?}", k, t);
                }
            }
            if what == "calls" || what == "all" {
                let mut v: Vec<_> = ck.calls.iter().collect();
                v.sort_by_key(|(k, _)| k.0);
                for (k, c) in v {
                    println!("call {:?} {:?}", k, c);
                }
            }
            if what == "fields" || what == "all" {
                let mut v: Vec<_> = ck.fields.iter().collect();
                v.sort_by_key(|(k, _)| k.0);
                for (k, c) in v {
                    println!("field {:?} {:?}", k, c);
                }
            }
            if what == "assigns" || what == "all" {
                for (k, c) in &ck.assigns {
                    println!("assign {:?} {:?} {:?}", at(*k), k, c);
                }
                for (k, c) in &ck.mutating_receivers {
                    println!("mutrecv {:?} {:?}", k, c);
                }
                for (k, c) in &ck.mutations {
                    println!("mutation {:?} {:?}", k, c);
                }
            }
        }
    }
}
