// The native CLI embeds the web and Android runtimes. BloomUI and BloomSocial are source
// packages compiled with the app, so they belong with the platform-independent launcher.
// Only their manifests, module sources and test targets ship, never the checkout or its build output:
// BloomUI's test targets declare themselves (`.modules(in: "Tests")`, Tests/<Name>/Module.bloom), so its
// manifest does not evaluate without its Tests directory.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { platformPackages, ROOT } from './platform-packages.mjs';

export function stageCompiler(directory, platforms = platformPackages()) {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const optional = {};
  for (const { manifest: platform } of platforms) {
    if (platform.version !== manifest.version || !manifest.optionalDependencies[platform.name])
      throw new Error(`${platform.name} must be an optional dependency at ${manifest.version}`);
    optional[platform.name] = platform.version;
  }
  mkdirSync(directory, { recursive: true });
  for (const file of manifest.files)
    cpSync(join(ROOT, file), join(directory, file), { recursive: true });
  for (const subpath of ['ui', 'ui/social']) {
    for (const file of ['Package.bloom', 'Sources', 'Tests']) {
      const source = join(ROOT, '..', subpath, file);
      if (file === 'Tests' && !existsSync(source)) continue;
      cpSync(source, join(directory, subpath, file), { recursive: true });
    }
  }
  const packed = {
    ...manifest,
    optionalDependencies: optional,
    files: [...manifest.files, 'ui'],
    scripts: undefined,
    devDependencies: undefined,
  };
  writeFileSync(join(directory, 'package.json'), `${JSON.stringify(packed, null, 2)}\n`);
  return packed;
}
