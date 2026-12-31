/** @jest-environment jsdom */
// Bloom's faces are the stylesheet's, once, at the root: Inter for the text, BlomusModernus for the titles (the title steps of
// the ramp and a heading), each with a fallback sized to its metrics so the swap moves nothing. Every rule reads the root's
// tokens; a view never names a family (`.font(.mono)`, code's face, is the one it may set, and it sets only the face).

import { STYLESHEET } from '../styles.generated';
import { m$font, m$headingLevel, mount, Text } from '../index';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

describe("Bloom's faces", () => {
  it('are the root tokens, each face first and its sized fallback second', () => {
    expect(STYLESHEET).toContain(
      ':where(:root){--bloom-font-sans:Inter, "Inter Fallback", ui-sans-serif,',
    );
    expect(STYLESHEET).toContain(
      '--bloom-font-display:BlomusModernus, "BlomusModernus Fallback", Georgia,',
    );
    for (const family of ['Inter Fallback', 'BlomusModernus Fallback']) {
      const rule = STYLESHEET.split('\n').find((l) =>
        l.startsWith(`@font-face{font-family:"${family}"`),
      );
      expect(rule).toMatch(
        /src:local\(.+\);font-weight:400;size-adjust:[\d.]+%;ascent-override:[\d.]+%;descent-override:[\d.]+%;line-gap-override:0%/,
      );
    }
  });

  it('set a heading in the display face, above the step it is set in', () => {
    expect(STYLESHEET).toContain('.bl-text[role=heading]{--bl-text-face:var(--bloom-font-display,');
    expect(STYLESHEET).toContain(
      '[data-bl-font="title-2"]{--bl-text-face:var(--bloom-font-display,',
    );
    expect(STYLESHEET).toContain('[data-bl-font="headline"]{--bl-text-face:var(--bloom-font-sans,');
    const { host, dispose } = mounted(() =>
      m$headingLevel(m$font(Text('Settings'), 'headline'), 1),
    );
    const text = host.querySelector('.bl-text') as HTMLElement;
    expect(text.dataset.blFont).toBe('headline');
    expect(text.getAttribute('role')).toBe('heading');
    dispose();
  });

  it('are read by every rule that names a family, never written out', () => {
    // Each `font-family`/`font` of a node's rule reads a token (or the text's face, or inherits); the root's tokens, the fallback faces
    // and `RawText` (react-native-web's own face) are the only literal stacks.
    const literal = [...STYLESHEET.matchAll(/(?:font-family|[;{]font):([^;}]+)/g)]
      .map((m) => m[1]!.trim())
      .filter(
        (v) =>
          !/var\(--(bloom-font-|bl-text-face)|^inherit$|^"(Inter|BlomusModernus) Fallback"$/.test(
            v,
          ),
      )
      .filter((v) => !v.startsWith('-apple-system'));
    expect(literal).toEqual([]);
  });

  it("take code's face from `.font(.mono)`, the size and the step left as they are", () => {
    const { host, dispose } = mounted(() =>
      m$font(m$font(m$font(Text('0x1f'), '16'), 'body'), 'mono'),
    );
    const text = host.querySelector('.bl-text') as HTMLElement;
    expect(text.style.getPropertyValue('--bl-text-face')).toBe('var(--bloom-font-mono)');
    expect(text.style.fontSize).toBe('16px');
    expect(text.dataset.blFont).toBe('body');
    dispose();
  });

  it('take the handwritten face from `.font(.hand)`, on a run of a text too, declared only where a page names it', () => {
    // The root token is a part the build keeps for a bundle that names `'hand'` (the compiler's `prune_stylesheet`), so a page
    // that never sets a text in it neither declares Caveat nor carries its file.
    expect(STYLESHEET).toContain('/*needs:hand*/:where(:root){--bloom-font-hand:Caveat, cursive}');
    const { host, dispose } = mounted(() =>
      m$font(Text('Oxy, ', m$font(Text('now on TV'), 'hand')), 'title-1'),
    );
    const [headline, run] = [...host.querySelectorAll<HTMLElement>('.bl-text')];
    expect(headline?.style.getPropertyValue('--bl-text-face')).toBe('');
    expect(headline?.dataset.blFont).toBe('title-1');
    expect(run?.style.getPropertyValue('--bl-text-face')).toBe('var(--bloom-font-hand)');
    expect(run?.style.fontSize).toBe('');
    dispose();
  });
});
