import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compileBloomModule } from '../packages/bloom-language-compiler/js/compile.js';

const root = new URL('../packages/bloom-ui/', import.meta.url);
const source = new URL('Sources/ChatComposer/ComposerBar.bloom', root);
const output = new URL('../src/chat-composer/composer-bar.generated.ts', import.meta.url);
const { code } = compileBloomModule(await readFile(source, 'utf8'), fileURLToPath(source), {
  root: fileURLToPath(root),
});
const content = `// Generated from ComposerBar.bloom by scripts/generate-chat-composer.mjs.\n${code.trimEnd()}\n`;
if (process.argv.includes('--check')) {
  if ((await readFile(output, 'utf8')) !== content) {
    throw new Error('Run node scripts/generate-chat-composer.mjs to regenerate the chat bar.');
  }
} else {
  await writeFile(output, content);
}
