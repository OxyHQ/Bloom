//! The spec's tables (`spec.generated.rs`, and `token_params.generated.rs` for the tests), written from `spec/language.json` into
//! OUT_DIR at build time (`scripts/generated-tables.rs`), never committed.

include!("../../scripts/generated-tables.rs");

fn main() {
    generate_tables("generate-spec.mjs");
    generate_tables("generate-token-params.mjs");
}
