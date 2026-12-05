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
const samples = 120;
const progress = Array.from({ length: samples + 1 }, (_, i) =>
  Number(wave.typingProgress((i * wave.typingDurationMS) / samples, 0).toFixed(6)),
);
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
  heading +
    code.trimEnd() +
    '\n\nexport const typingSamples = ' +
    JSON.stringify(progress) +
    ';\n\nexport const typingKeyframesCSS = ' +
    JSON.stringify(css) +
    ';\n',
);
// One VectorDrawable holds the whole group. Both the rise and the opacity follow the
// same Bloom-defined quadratic segments, played by the platform's single timeline.
const resource = '../android/src/main/res/drawable/';
const xml = '<!-- Generated from TypingWave.bloom. Do not edit. -->\n';
const dot = 100;
const width = wave.typingWidth(dot);
const height = dot * (1 + 2 * wave.typingLift);
const indices = Array.from({ length: wave.typingDotCount }, (_, i) => i);
for (const [name, alpha] of [
  ['rest', 1],
  ['start', wave.typingRestOpacity],
]) {
  const groups = indices.map((i) => {
    const x = i * (dot + wave.typingDotGap(dot));
    return `  <group android:name="lift${i}">
    <path android:name="ink${i}" android:fillColor="#FFFFFFFF" android:fillAlpha="${alpha}"
      android:pathData="M${x},${height / 2}a50,50 0 1,0 100,0a50,50 0 1,0 -100,0Z" />
  </group>`;
  });
  await output(
    `${resource}bloom_typing_wave_${name}.xml`,
    xml +
      `<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${width}" android:viewportHeight="${height}">
${groups.join('\n')}
</vector>\n`,
  );
}
const animations = [];
for (const i of indices) {
  for (const [target, property, from, to] of [
    ['lift', 'translateY', 0, -dot * wave.typingLift],
    ['ink', 'fillAlpha', wave.typingRestOpacity, 1],
  ]) {
    const keys = Array.from({ length: segments + 1 }, (_, k) => {
      const at = (k * wave.typingDurationMS) / segments;
      const curr = wave.typingProgress(at, 0);
      const prev = wave.typingProgress(Math.max(0, at - wave.typingDurationMS / segments), 0);
      const mid = wave.typingProgress(Math.max(0, at - wave.typingDurationMS / (2 * segments)), 0);
      const ratio = curr === prev ? 0.5 : (mid - prev) / (curr - prev);
      const easing =
        ratio === 0.25 ? 'accelerate_quad' : ratio === 0.75 ? 'decelerate_quad' : 'linear';
      return `          <keyframe android:fraction="${cssNumber(k / segments)}" android:value="${cssNumber(from + (to - from) * curr)}" android:interpolator="@android:interpolator/${easing}" />`;
    });
    animations.push(`  <target android:name="${target}${i}">
    <aapt:attr name="android:animation">
      <objectAnimator android:duration="${wave.typingDurationMS}" android:startOffset="${i * wave.typingStaggerMS}" android:repeatCount="-1" android:interpolator="@android:interpolator/linear">
        <propertyValuesHolder android:propertyName="${property}" android:valueType="floatType">
${keys.join('\n')}
        </propertyValuesHolder>
      </objectAnimator>
    </aapt:attr>
  </target>`);
  }
}
await output(
  `${resource}bloom_typing_wave_animated.xml`,
  xml +
    `<animated-vector xmlns:android="http://schemas.android.com/apk/res/android"
  xmlns:aapt="http://schemas.android.com/aapt" android:drawable="@drawable/bloom_typing_wave_start">
${animations.join('\n')}
</animated-vector>\n`,
);
await output(
  '../android/src/main/java/so/oxy/bloom/TypingWaveFrames.kt',
  heading +
    `package so.oxy.bloom

internal object TypingWaveFrames {
  const val count = ${indices.length}
  const val diameter = ${dot}f
  const val stride = ${dot + wave.typingDotGap(dot)}f
  const val width = ${width}
  const val height = ${height}
}
`,
);
