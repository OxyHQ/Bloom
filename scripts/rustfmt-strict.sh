#!/bin/sh
# rustfmt for cargo fmt (`RUSTFMT`), failing when rustfmt is ended by a signal. cargo-fmt reads a rustfmt that died of a
# signal as success (exit 0), so a rustfmt that hung and was killed passed the pre-push hook and lint:rust. Here that end
# is exit 1, which cargo fmt reports as a failure. Used by scripts/pre-push.mjs and compiler/package.json's lint:rust.
rustfmt "$@"
status=$?
if [ "$status" -gt 128 ]; then
  echo "rustfmt ended by signal $((status - 128)): counted as a failure" >&2
  exit 1
fi
exit "$status"
