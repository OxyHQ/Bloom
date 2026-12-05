// de-ts-1 scratch (not committed): bindgen's boundary reader over a package already in node_modules.
fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (npm, root) = (&args[1], std::path::PathBuf::from(&args[2]));
    let options = bloom_lang::Options { root: Some(root.clone()), ..bloom_lang::Options::default() };
    match bloom_lang::bindgen::generate(npm, "0.0.0", &root.join("index.js"), &options) {
        Ok(b) => { print!("{}", b.text); eprintln!("skipped {}", b.skipped.len()); for s in &b.skipped { eprintln!("  {s:?}"); } }
        Err(e) => eprintln!("error: {e}"),
    }
}
