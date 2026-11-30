// `bloom.css`: the DOM runtime's stylesheet (ADR 0004, prototype), from the same sources as
// every other backend: the spacing, corner and type scales of `spec/language.json`, and the
// colour roles of Bloom's theme engine (`buildScopeVars`, the canonical CSS variables the
// React path's BloomProvider sets too). One source for the theme, one glass material.
//
//   bun generate-css.ts <Bloom checkout> > bloom.css

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const bloom = process.argv[2] ?? join(import.meta.dir, '../../../../../..');
const spec = JSON.parse(
  readFileSync(join(bloom, 'packages/bloom-language/spec/language.json'), 'utf8'),
);
const { buildScopeVars } = await import(join(bloom, 'src/theme/color-scope/style-builder.ts'));

const space: Record<string, number> = spec.scales.space;
const corner: Record<string, number> = spec.scales.corner;
const named = (scale: Record<string, number>) =>
  Object.entries(scale).filter(([k]) => !/^\d/.test(k) || ['1', '3', '6', '10', '14'].includes(k));

const vars = (mode: 'light' | 'dark') =>
  Object.entries(buildScopeVars('oxy', mode) as Record<string, string>)
    .filter(([k]) => k.startsWith('--') && !k.includes('chart'))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

const out: string[] = [];
out.push(`:root{${vars('light')};color-scheme:light}`);
out.push(`@media (prefers-color-scheme:dark){:root{${vars('dark')};color-scheme:dark}}`);
// Bloom's face, the same file the React path ships (`@oxy.so/bloom`'s InterVariable).
out.push(
  "@font-face{font-family:Inter;src:url(InterVariable.woff2) format('woff2');font-weight:100 900;font-display:swap}",
);
out.push(
  'html,body{margin:0;height:100%;background:var(--background);color:var(--foreground);' +
    'font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}',
);
out.push('button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}');
// Layout: stacks and the scroll.
out.push('.bl-v{display:flex;flex-direction:column;align-items:stretch}');
out.push('.bl-h{display:flex;flex-direction:row;align-items:center;flex-wrap:wrap}');
out.push('.bl-scroll{overflow-y:auto;height:100%;-webkit-overflow-scrolling:touch}');
for (const [k, v] of named(space)) {
  out.push(
    `.gap-${k}{gap:${v}px}.p-${k}{padding:${v}px}.px-${k}{padding-left:${v}px;padding-right:${v}px}.py-${k}{padding-top:${v}px;padding-bottom:${v}px}`,
  );
}
for (const [k, v] of named(corner)) out.push(`.r-${k}{border-radius:${v}px}`);
// Text: Bloom's body step (15/20).
out.push('.bl-text{font-size:15px;line-height:20px}.bl-h>.bl-text{font-size:13px}');
// The one material: Bloom's glass (frost, sheen and edge), and the blur island.
out.push(
  '.bl-glass{background:color-mix(in srgb,var(--surface) 62%,transparent);' +
    'backdrop-filter:blur(6px) saturate(1.6);-webkit-backdrop-filter:blur(6px) saturate(1.6);' +
    'box-shadow:inset 0 1px 0 color-mix(in srgb,white 45%,transparent),inset 0 0 0 1px color-mix(in srgb,var(--border) 45%,transparent);' +
    'border-radius:9999px}',
);
out.push('.bl-glass.r-lg{border-radius:16px}');
out.push(
  '.bl-blur{background:color-mix(in srgb,var(--background) 55%,transparent);backdrop-filter:blur(20px);' +
    '-webkit-backdrop-filter:blur(20px);border-radius:9999px}',
);
// GroupedSection and its items.
out.push('.bl-section{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}');
out.push(
  '.bl-section-title{margin:0;padding:4px 20px 0;font-size:11px;line-height:15px;font-weight:600;letter-spacing:.6px;' +
    'text-transform:uppercase;color:var(--muted-foreground)}',
);
out.push('.bl-group{background:var(--card);border-radius:20px;overflow:hidden}');
out.push('.bl-group>.bl-item+.bl-item{border-top:2px solid var(--background)}');
out.push('.bl-item{display:flex;align-items:center;gap:12px;padding:12px 16px;min-height:40px}');
out.push('.bl-item-wraps{cursor:pointer}');
out.push('.bl-item-text{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}');
out.push('.bl-item-title{font-size:15px;line-height:20px;font-weight:500}');
out.push('.bl-item-description{font-size:13px;line-height:18px;color:var(--muted-foreground)}');
out.push('.bl-item-trailing{flex:none;display:flex;align-items:center}');
// Toggle: Bloom's switch.
out.push(
  '.bl-switch{position:relative;width:44px;height:26px;border-radius:9999px;background:color-mix(in srgb,var(--muted-foreground) 35%,transparent);transition:background-color .2s}',
);
out.push('.bl-switch[aria-checked=true]{background:var(--primary)}');
out.push(
  '.bl-switch-thumb{position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:9999px;background:var(--primary-foreground);' +
    'box-shadow:0 2px 4px rgb(0 0 0/.2);transition:transform .2s}',
);
out.push('.bl-switch[aria-checked=true] .bl-switch-thumb{transform:translateX(18px)}');
out.push(
  '.bl-switch:focus-visible,.bl-button:focus-visible{outline:2px solid var(--ring);outline-offset:2px}',
);
// Button: sizes and styles.
out.push(
  '.bl-button{display:inline-flex;align-items:center;justify-content:center;border-radius:9999px;font-weight:500}',
);
out.push(
  '.bl-button-sm{height:32px;padding:0 10px;font-size:14px;line-height:20px}.bl-button-md{height:40px;padding:0 16px;font-size:15px}',
);
out.push('.bl-button-solid{background:var(--primary);color:var(--primary-foreground)}');
out.push(
  '.bl-button-subtle{background:color-mix(in srgb,var(--primary) 10%,transparent);color:var(--primary-text)}',
);
out.push(
  '.bl-button-glass{background:color-mix(in srgb,var(--surface) 62%,transparent);backdrop-filter:blur(6px) saturate(1.6);' +
    '-webkit-backdrop-filter:blur(6px) saturate(1.6);box-shadow:inset 0 1px 0 color-mix(in srgb,white 45%,transparent)}',
);
// ProgressView: the platform's spinner.
out.push(
  '.bl-progress{align-self:center;border-radius:9999px;border:3px solid color-mix(in srgb,var(--muted-foreground) 25%,transparent);' +
    'border-top-color:var(--muted-foreground);animation:bl-spin .8s linear infinite}',
);
out.push(
  '.bl-progress-md{width:24px;height:24px}.bl-progress-sm{width:16px;height:16px;border-width:2px}',
);
out.push('@keyframes bl-spin{to{transform:rotate(360deg)}}');
process.stdout.write(`${out.join('\n')}\n`);
