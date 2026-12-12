// `String.onlyEmojiCount(max:)` on the web (text/emoji.ts) against the corpus every platform reads
// (compiler/conformance/emoji-only/cases.txt), and its table against this Node's Unicode data.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emojiOnlyCount } from '../../text/emoji';
import { EMOJI_UNICODE } from '../../text/generated/emoji.generated';
import { emojiOnlyCount as fromText } from '../../text/text';

const root = join(__dirname, '../../../..');

type Case = { max: number; answer: number; text: string; what: string };

function cases(): Case[] {
  const file = readFileSync(join(root, 'compiler/conformance/emoji-only/cases.txt'), 'utf8');
  return file
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => {
      const [max, answer, points, what] = line.split('|').map((part) => part.trim());
      const text = (points ?? '')
        .split(/\s+/)
        .filter(Boolean)
        .map((hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .join('');
      return { max: Number(max), answer: Number(answer), text, what: what ?? '' };
    });
}

describe('emojiOnlyCount', () => {
  const all = cases();

  it('reads the whole corpus', () => {
    expect(all.length).toBeGreaterThan(80);
  });

  it.each(all.map((c) => [c.what, c] as const))('%s', (_, c) => {
    expect(emojiOnlyCount(c.text, c.max)).toBe(c.answer);
  });

  it('is what the language text helpers export', () => {
    expect(fromText).toBe(emojiOnlyCount);
  });

  it('answers a long text without reading it', () => {
    const long = `${'a'.repeat(100_000)}😀`;
    const started = performance.now();
    for (let i = 0; i < 10_000; i++) emojiOnlyCount(long, 3);
    expect(emojiOnlyCount(long, 3)).toBe(0);
    expect(performance.now() - started).toBeLessThan(50);
  });

  it('agrees with the grapheme segmenter on how many characters an answer counts', () => {
    type Segmenter = { segment(s: string): Iterable<{ segment: string }> };
    const { Segmenter } = Intl as unknown as {
      Segmenter: new (locale: string, options: { granularity: string }) => Segmenter;
    };
    const segmenter = new Segmenter('en', { granularity: 'grapheme' });
    for (const c of all) {
      const n = emojiOnlyCount(c.text, c.max);
      if (n === 0) continue;
      const characters = [...segmenter.segment(c.text)].filter((s) => !/^\s+$/u.test(s.segment));
      expect([c.what, characters.length]).toEqual([c.what, n]);
    }
  });

  it('keeps its table current under the Node whose Unicode it is of', () => {
    if (process.versions.unicode !== EMOJI_UNICODE) return;
    expect(() =>
      execFileSync(process.execPath, [
        join(root, 'runtime/web/scripts/generate-emoji.mjs'),
        '--check',
      ]),
    ).not.toThrow();
  });
});
