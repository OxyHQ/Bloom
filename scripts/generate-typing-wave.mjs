import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileBloomModule } from '../packages/bloom-language-compiler/js/compile.js';

const root = new URL('../packages/bloom-ui/', import.meta.url);
const source = new URL('Sources/ChatIndicators/TypingWave.bloom', root);
const { code } = compileBloomModule(await readFile(source, 'utf8'), fileURLToPath(source), {
  root: fileURLToPath(root),
});
const wave = await import(
  `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(code)).toString('base64')}`
);
const heading = '// Generated from TypingWave.bloom by scripts/generate-typing-wave.mjs.\n';
async function output(path, contents) {
  const url = new URL(path, import.meta.url);
  if (process.argv.includes('--check')) {
    if ((await readFile(url, 'utf8')) !== contents) {
      throw new Error(
        `Regenerate ${fileURLToPath(url)} with node scripts/generate-typing-wave.mjs.`,
      );
    }
  } else {
    await mkdir(new URL('.', url), { recursive: true });
    await writeFile(url, contents);
  }
}
// The six half-legs are quadratic. A cubic Bézier with equally spaced x controls
// reproduces each exactly; its y controls follow from the midpoint of the Bloom curve.
const segments = 6;
const cssNumber = (value) => Number(value.toFixed(6));
const keys = Array.from({ length: segments + 1 }, (_, i) => {
  const time = (i * wave.typingDurationMS) / segments;
  const current = wave.typingProgress(time, 0);
  const next = wave.typingProgress(time + wave.typingDurationMS / segments, 0);
  const middle = wave.typingProgress(time + wave.typingDurationMS / (2 * segments), 0);
  const slope = next === current ? 1 : 4 * ((middle - current) / (next - current)) - 1;
  const ease =
    next === current
      ? 'linear'
      : `cubic-bezier(.333333,${cssNumber(slope / 3)},.666667,${cssNumber((slope + 1) / 3)})`;
  return `${cssNumber((i * 100) / segments)}% { transform: translateY(${cssNumber(-100 * wave.typingLift * current)}%); opacity: ${cssNumber(wave.typingRestOpacity + (1 - wave.typingRestOpacity) * current)}; animation-timing-function: ${ease}; }`;
});
const css = `@keyframes bloom-typing-wave {
${keys.join('\n')}
}`;
await output(
  '../src/chat-indicators/typing-wave.generated.ts',
  `${heading + code.trimEnd()}\n\nexport const typingKeyframesCSS = ${JSON.stringify(css)};\n`,
);
