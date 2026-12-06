import { colors } from '../tokens.generated';
import { STYLESHEET } from '../styles.generated';

describe('the page colour', () => {
  it('is the theme’s background in the light scheme and its card in the dark one, made again in each scope and scheme', () => {
    expect(colors.page).toBe('var(--bloom-page)');
    expect(STYLESHEET).toContain(
      ':root,[data-bloom-scope],[data-bloom-scheme]{--bloom-page: light-dark(var(--background), var(--card))',
    );
  });

  it('is what a surface fill falls back to when no container published one', () => {
    expect(colors.surfaceFill).toBe('var(--bloom-surface, var(--bloom-page))');
  });
});
