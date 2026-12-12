/**
 * Type families: Inter for every UI surface (`sans`), JetBrains Mono for code (`mono`). BlomusModernus, Oxy's brand face,
 * stays as `display`: headings and brand moments that ask for it explicitly.
 *
 * Each face's own fallback (`"Inter Fallback"`, `"BlomusModernus Fallback"`) is a system face the page's `@font-face` rules
 * size to its metrics (the compiler's `font_faces`), so a text laid out before the face arrives keeps its width and lines
 * when it swaps in.
 */
export const fontFamilies = {
  display: 'BlomusModernus, "BlomusModernus Fallback", Georgia, "Times New Roman", serif',
  sans: 'Inter, "Inter Fallback", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
} as const;

export type FontFamilyName = keyof typeof fontFamilies;
