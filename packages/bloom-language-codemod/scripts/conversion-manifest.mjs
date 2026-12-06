#!/usr/bin/env node
// The conversion manifest: for each source `.tsx`, how it became Bloom and what the parity gate says.
//
//   node scripts/conversion-manifest.mjs <codemod manifest> <classes.json> <out.json> [--app <dir>]
//
// <codemod manifest> is `--manifest` of the CLI (the files it was asked to convert, method `codemod`
// when it changed them), <classes.json> is `--json` of `presentational.mjs` (the components each file
// declares: the owners the gate attributes elements by). `parity.mjs run --manifest <out.json>` fills
// each file's `parity`. Nothing is written by hand: a file the codemod does not change stays `unchanged`.
import { readFileSync, writeFileSync } from 'node:fs';

const [codemodFile, classesFile, out] = process.argv.slice(2);
const codemod = JSON.parse(readFileSync(codemodFile, 'utf8')).files;
const classes = new Map(JSON.parse(readFileSync(classesFile, 'utf8')).map((c) => [c.file, c]));
const files = codemod.map((f) => {
  const c = classes.get(f.file);
  return {
    file: f.file,
    method:
      f.method === 'codemod'
        ? 'codemod (className and style to Bloom chains, from the .tsx)'
        : 'unchanged (nothing the codemod converts)',
    presentational: c?.presentational ?? false,
    owners: c?.components ?? [],
    elementsConsidered: f.candidates,
    elementsConverted: f.converted,
    stayedJsx: f.unconverted,
    parity: 'not run',
  };
});
writeFileSync(out, `${JSON.stringify({ files }, null, 1)}\n`);
console.log(
  `${files.length} files, ${files.filter((f) => f.method.startsWith('codemod')).length} converted by the codemod`,
);
