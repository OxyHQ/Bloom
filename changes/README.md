# Changelog fragments

A pull request never edits a `CHANGELOG.md`. For each package it changes, it adds one file here,
`changes/<topic>.md`, named after its change (`avatar-group-halo.md`, `language-own-screen.md`):

```md
---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `.ownScreen()`: a `screen()` branch that is a surface of its own (Bloom's `CallScreen`, a story
  viewer) is drawn as it is, with no Bloom `Screen` around it.
```

- `package`: a published workspace package (`@oxy.so/bloom-language-compiler`, `@oxy.so/bloom-language`,
  `@oxy.so/bloom-language-codemod`; the compiler's platform packages follow the compiler and take none).
- `bump`: what the change asks of the package's next version. `patch` is a fix, `minor` a feature
  or a removal no app uses (with a `Breaking` entry), `major` a breaking change an app feels.
- `section`: the heading it goes under: `Compatibility`, `Breaking`, `Added`, `Changed`,
  `Deprecated`, `Performance`, `Documented` or `Fixed`.
- `existing`: does this change what apps already see without them doing anything? `unchanged`
  (new API, a fix, nothing an app sees until it asks) or `changed`. Required in every fragment a
  pull request adds or edits.
- `opt-in`: with `existing: changed` in a change to `runtime/`, `ui/` or `stdlib/`, the new
  modifier, parameter or mode apps use to get the new behaviour (`opt-in: '.bottomToolbar(.docked)'`).
- `approved`: instead of `opt-in`, for a change that is global by design and that the owner (or the
  coordinator) approved: who approved it, the date and why it is global, as `the owner, <YYYY-MM-DD>: …` or
  `coordinator, <YYYY-MM-DD>: …` (`changelog:check` refuses any other approver: an app's lead or another agent cannot approve) (`approved: 'the owner, 2026-12-14: one send
  glyph in every app'`). Never an opt-in written for a change no app can switch off. An app's Bloom
  pin pull request lists each `approved:` change and waits for a person (OxyHQ/oxy `bloom-pin.yml`).
- Without `opt-in` or `approved` the check fails, and a `Changed` or `Breaking` fragment there must say
  `existing: changed`: new behaviour lands beside the old, never in its place (Bloom#2066 changed
  the existing bottom bar in place and broke mention.org's mobile bottom bar).
- The body is one or more list items, written as the CHANGELOG reads them. A change with entries
  in two sections, or for two packages, adds a file for each.

The release PR compiles the fragments into each package's `CHANGELOG.md` and deletes them
(`bun run changelog:release`, [docs/releasing.mdx](../docs/releasing.mdx)). CI fails a pull request
that edits a `CHANGELOG.md` without releasing that package, and a fragment it cannot read
(`bun run changelog:check`), and a fragment that breaks the `existing`/`opt-in`/`approved` rule above.
