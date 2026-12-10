//! Bloom IR (ADR 0004, D4: Bloom Updates).
//!
//! A store build is ahead-of-time Kotlin and Swift. A patch is the Bloom IR of the functions
//! that changed, interpreted by the Bloom VM and bound over the AOT ones at their entries. This
//! crate is the compiler's half of that, specified in docs/bloom-ir.mdx:
//!
//! - [`ir`], [`binary`], [`text`], [`verify`]: the IR (v1), its encoding, its text form, and the
//!   checks a VM makes before it runs a module;
//! - [`program`] and [`lower`]: a checked package, lowered to IR module by module;
//! - [`abi`]: the ABI record a store build ships with (its functions, types, views, natives and
//!   capabilities), which a patch is checked against;
//! - [`patch`]: the patch compiler (`bloom patch`): the diff against a store build's ABI, the IR
//!   of what changed, and the refusals (new natives, permissions, entitlements, changed native
//!   signatures, model layouts outside a cold start) and flags (per-frame functions);
//! - [`package`] and [`delta`]: the patch package, zstd frames and deltas, and its manifest,
//!   canonical bytes ready for an Ed25519 signature.

pub mod abi;
pub mod binary;
pub mod bloomgo;
pub mod builder;
pub mod delta;
pub mod ir;
pub mod json;
pub mod lower;
pub mod package;
pub mod patch;
pub mod program;
pub mod sha256;
pub mod startup;
pub mod text;
pub mod verify;
pub mod walk;
