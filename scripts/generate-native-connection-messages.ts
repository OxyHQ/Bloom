import { readFileSync, writeFileSync } from 'node:fs';
import { CONNECTION_STATUS_MESSAGES } from '../src/connection-status/messages';
import { BLOOM_LANGUAGES } from '../src/locale/languages';
import { pickMessages } from '../src/locale/messages';
import { loadBloomLanguage } from '../src/locale/translations';

// Android and Apple package this small part of the standard UI without a JS runtime.
const output = new URL(
  '../packages/bloom-language-compiler/crates/native/runtime/connection-messages.json',
  import.meta.url,
);
const languageMessages = await Promise.all(
  BLOOM_LANGUAGES.map(async (language) => {
    await loadBloomLanguage(language);
    return [language, pickMessages(CONNECTION_STATUS_MESSAGES, language)] as const;
  }),
);
const serialized = JSON.stringify(Object.fromEntries(languageMessages), null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== serialized) {
    throw new Error(
      'Native connection copy is out of date. Run bun scripts/generate-native-connection-messages.ts.',
    );
  }
} else {
  writeFileSync(output, serialized);
}
