import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileBloomModule } from '../packages/bloom-language-compiler/js/compile.js';

const root = new URL('../packages/bloom-ui/', import.meta.url);
const src = new URL('../src/chat-composer/', import.meta.url);
const drawable = new URL('../android/src/main/res/drawable/', import.meta.url);
const check = process.argv.includes('--check');

async function output(url, text) {
  if (check) {
    if ((await readFile(url, 'utf8')) !== text) {
      throw new Error(
        `Regenerate ${fileURLToPath(url)} with node scripts/generate-chat-composer.mjs.`,
      );
    }
  } else {
    await mkdir(new URL('.', url), { recursive: true });
    await writeFile(url, text);
  }
}

async function compile(name, filename) {
  const file = new URL(`Sources/ChatComposer/${name}.bloom`, root);
  const { code } = compileBloomModule(await readFile(file, 'utf8'), fileURLToPath(file), {
    root: fileURLToPath(root),
  });
  await output(
    new URL(filename, src),
    `// Generated from ${name}.bloom by scripts/generate-chat-composer.mjs.\n${code.trimEnd()}\n`,
  );
  return code;
}

await compile('ComposerBar', 'composer-bar.generated.ts');
const code = await compile('RecordingMeter', 'recording-meter.generated.ts');
const { bandWidth, bandGap, recordingBands, minimumScale, restingScale } = await import(
  `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(code)).toString('base64')}`
);
const width = recordingBands.length * bandWidth + (recordingBands.length - 1) * bandGap;
const height = Math.max(...recordingBands.map((band) => band.height));
const header = '<!-- Generated from RecordingMeter.bloom. Do not edit. -->\n';
const groups = recordingBands.map((band, index) => {
  const x = index * (bandWidth + bandGap);
  const r = bandWidth / 2;
  const top = (height - band.height) / 2 + r;
  const bottom = (height + band.height) / 2 - r;
  const path = `M${x},${top}a${r},${r} 0 0,1 ${bandWidth},0 V${bottom}a${r},${r} 0 0,1 -${bandWidth},0 Z`;
  return `  <group android:name="band${index}" android:pivotY="${height / 2}" android:scaleY="${restingScale}">
    <path android:fillColor="#FFFFFFFF" android:pathData="${path}" />
  </group>`;
});
await output(
  new URL('bloom_recording_meter.xml', drawable),
  `${header}<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${width}" android:viewportHeight="${height}">
${groups.join('\n')}
</vector>\n`,
);

const targets = recordingBands.map(
  (band, index) => `  <target android:name="band${index}">
    <aapt:attr name="android:animation">
      <objectAnimator android:propertyName="scaleY" android:valueFrom="${minimumScale}" android:valueTo="1"
        android:valueType="floatType" android:duration="${band.periodMS / 2}" android:repeatCount="-1" android:repeatMode="reverse">
        <aapt:attr name="android:interpolator">
          <pathInterpolator android:controlX1="0.42" android:controlY1="0" android:controlX2="0.58" android:controlY2="1" />
        </aapt:attr>
      </objectAnimator>
    </aapt:attr>
  </target>`,
);
await output(
  new URL('bloom_recording_meter_animated.xml', drawable),
  `${header}<animated-vector xmlns:android="http://schemas.android.com/apk/res/android"
  xmlns:aapt="http://schemas.android.com/aapt" android:drawable="@drawable/bloom_recording_meter">
${targets.join('\n')}
</animated-vector>\n`,
);
