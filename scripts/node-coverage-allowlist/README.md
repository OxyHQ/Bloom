# node-coverage-allowlist

The spec's nodes a platform does not draw yet, held by scripts/check-node-coverage.mjs: each with the platforms it lacks and who is porting it now.

Who: a Homiio helper's module in flight, the node-coverage agent (the calendars, booking, stepper, and the nodes drawn on one platform but not another), the iOS agent (a node only iOS lacks), an app's lead (a node the app may use: it ports it or it leaves the spec), the coordinator (Mention and Allo), or 'leaves the spec' (no app uses it: removed in its own pull request).

One file per entry, `<id>.json` (`{ "missing": [platforms], "owner": "who" }`; a universal modifier `*.name` is `universal.name.json`): adding or taking out an entry adds or deletes its file (scripts/allowlist-dir.mjs).
