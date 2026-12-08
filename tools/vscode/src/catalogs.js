// A package's string catalogs (`locales/<lang>.json`, i18next's nested form, or
// `Resources/Localizable/<locale>.json`) read with where each key is written, and what each locale
// misses of the base one, apart from VS Code so Node can test it.
const fs = require('node:fs');
const path = require('node:path');

/** The catalogs of the package at `root`: `[{ locale, file }]`, the base (`en`, else the first) first. */
function catalogFiles(root) {
  for (const dir of [path.join('Resources', 'Localizable'), 'locales']) {
    let names = [];
    try {
      names = fs
        .readdirSync(path.join(root, dir))
        .filter((n) => n.endsWith('.json'))
        .sort();
    } catch {
      continue;
    }
    if (names.length === 0) continue;
    const files = names.map((n) => ({ locale: n.slice(0, -5), file: path.join(root, dir, n) }));
    const base = files.findIndex((f) => f.locale === 'en');
    if (base > 0) files.unshift(...files.splice(base, 1));
    return files;
  }
  return [];
}

/**
 * Each key of a catalog's text, flattened as Bloom reads it (`{ "home": { "title": … } }` is
 * `home.title`; `k_one`/`k_other` are `k`), with the offset of its key: `Map(key → offset)`. A
 * text that is not an object gives an empty map.
 */
function catalogKeys(text) {
  const keys = new Map();
  let i = 0;
  const space = () => {
    for (;;) {
      while (i < text.length && /\s|,/.test(text[i])) i++;
      if (text.startsWith('//', i))
        i = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i);
      else if (text.startsWith('/*', i))
        i = text.indexOf('*/', i) < 0 ? text.length : text.indexOf('*/', i) + 2;
      else return;
    }
  };
  const string = () => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i));
  };
  const skipValue = () => {
    if (text[i] === '"') return string();
    let depth = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === '"') string();
      else {
        if (c === '{' || c === '[') depth++;
        if (c === '}' || c === ']') {
          if (depth === 0) return;
          depth--;
          if (depth === 0) {
            i++;
            return;
          }
        }
        if (depth === 0 && c === ',') return;
        i++;
      }
    }
  };
  const object = (prefix) => {
    i++; // {
    for (;;) {
      space();
      if (i >= text.length || text[i] === '}') {
        i++;
        return;
      }
      if (text[i] !== '"') return;
      const at = i;
      const name = string();
      space();
      if (text[i] === ':') i++;
      space();
      const key = prefix ? `${prefix}.${name}` : name;
      if (text[i] === '{') object(key);
      else {
        skipValue();
        const plural = /_(zero|one|two|few|many|other)$/.exec(key);
        const flat = plural ? key.slice(0, -plural[0].length) : key;
        if (!keys.has(flat)) keys.set(flat, at);
      }
    }
  };
  space();
  if (text[i] === '{') object('');
  return keys;
}

/**
 * What each catalog misses of the base one and has that it does not: `[{ locale, file,
 * missing: [key], extra: [[key, offset]] }]`, and for the base, each key with the locales that
 * miss it: `{ base: [[key, offset, [locale]]] }`.
 */
function compareCatalogs(catalogs) {
  const [base, ...others] = catalogs;
  if (!base) return { base: [], others: [] };
  const report = others.map((c) => ({
    locale: c.locale,
    file: c.file,
    missing: [...base.keys.keys()].filter((k) => !c.keys.has(k)),
    extra: [...c.keys].filter(([k]) => !base.keys.has(k)),
  }));
  const baseReport = [...base.keys]
    .map(([key, offset]) => [
      key,
      offset,
      report.filter((r) => r.missing.includes(key)).map((r) => r.locale),
    ])
    .filter(([, , missing]) => missing.length > 0);
  return { base: baseReport, others: report };
}

module.exports = { catalogFiles, catalogKeys, compareCatalogs };
