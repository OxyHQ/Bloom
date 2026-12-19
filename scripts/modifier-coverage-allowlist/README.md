# modifier-coverage-allowlist

The pairs (a node's modifier, `*.name` a universal one) a platform does not draw yet, each with the platforms it lacks and who is drawing it now. scripts/check-modifier-coverage.mjs --measure holds it to what the compiler and the runtimes draw (CI's language job): the list only shrinks.

Who: 'leaves the spec' (drawn nowhere and used by no app, or refused by the checker: removed in its own pull request), the modifier-coverage agent (the ones apps use most, and the Android or web gaps no app's lead owns), the iOS agent (a gap only iOS has), an app's lead (a gap its .bloom code reaches: it is drawn, or the app stops using it), or the coordinator (Mention and Allo).

One file per entry, `<id>.json` (`{ "missing": [platforms], "owner": "who" }`; a universal modifier `*.name` is `universal.name.json`): adding or taking out an entry adds or deletes its file (scripts/allowlist-dir.mjs).
