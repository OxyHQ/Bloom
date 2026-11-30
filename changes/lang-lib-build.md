---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloomc build <package> --out <dir> --lib`: a package that draws no view as a plain npm
  library (ADR 0004 G2).
  - Each module is JavaScript (`X.js`, its types erased by Oxc) beside its declarations
    (`X.d.ts`).
  - The standard library it reaches is compiled into `std/Bloom/`, with the language's string
    helpers and the types its declarations name. The library needs no `@oxy.so/bloom-language`,
    React or Expo.
  - Every relative specifier names a `.js` file, so Node runs the output as it is and tsc
    (`nodenext`) reads it as any package.
  - A platform alternative (`X.web.bloom`) is the file of the build's `--platform`; the
    package's string catalogs are registered by the library's runtime. A `package.json` already
    in the output that is not `"type": "module"` is refused before anything is written.
- `--lib --emit ts` writes TypeScript with the same `.js` specifiers, with the standard library as
  TypeScript too, for a package whose own tsc builds its CommonJS and ES outputs.
- `bloom_language_compiler::strip_types`: TypeScript to JavaScript by erasure only
  (`erasableSyntaxOnly`'s subset). An `enum`, a value `namespace` or a parameter property is
  an error.
