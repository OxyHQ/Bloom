//! `bloom ir --out` writes a `.blir` per Bloom module, the generated `Routes` too: a module of types only
//! (the `Route` enum `app/` gives) lowered to no function, so no `Routes.blir` was written while the app's
//! modules name `Routes.Route`. A fresh `bloom new` app shows it.

use std::path::Path;
use std::process::Command;

#[test]
fn bloom_ir_writes_the_routes_module_its_modules_name() {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("ir-routes");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let bloom = env!("CARGO_BIN_EXE_bloomc");
    let new = Command::new(bloom).args(["new", "Demo"]).current_dir(&dir).output().expect("bloomc runs");
    assert!(new.status.success(), "{}", String::from_utf8_lossy(&new.stderr));
    let app = dir.join("Demo");
    // A module that navigates: it names `Route`.
    std::fs::write(
        app.join("lib/greeting/Nav.bloom"),
        "import Routes\n\npublic func homeRoute() -> Route { Route.home }\n",
    )
    .unwrap();
    let out = dir.join("ir");
    let ir =
        Command::new(bloom).args(["ir", "--out"]).arg(&out).current_dir(&app).output().expect("bloomc runs");
    assert!(
        ir.status.success(),
        "{}{}",
        String::from_utf8_lossy(&ir.stdout),
        String::from_utf8_lossy(&ir.stderr)
    );
    let read = |name: &str| {
        let path = out.join(format!("{name}.blir"));
        let bytes = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
        let module = bloom_ir::binary::decode(&bytes).unwrap();
        assert!(bloom_ir::verify::verify(&module).is_empty(), "{name} does not verify");
        module
    };
    let routes = read("Routes");
    let route = routes
        .types
        .iter()
        .find(|t| routes.string(t.symbol) == "Routes.Route")
        .unwrap_or_else(|| panic!("Routes.blir declares no Routes.Route"));
    let def = route.def.as_ref().expect("Routes.Route's layout");
    let cases: Vec<&str> = def.cases.iter().map(|c| routes.string(c.0)).collect();
    assert_eq!(cases, ["home", "notFound"]);
    // The modules that name it name the same layout.
    for name in ["Demo", "Greeting"] {
        let module = read(name);
        let named = module.types.iter().find(|t| module.string(t.symbol) == "Routes.Route");
        let named = named.unwrap_or_else(|| panic!("{name} names no Routes.Route"));
        assert_eq!(named.layout, route.layout, "{name}");
    }
}
