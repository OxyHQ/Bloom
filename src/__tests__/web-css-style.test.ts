import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Sibling of `web-position-fixed.test.ts`, guarding the OTHER half of the RN/RNW
 * type gap.
 *
 * Eleven sites across seven files carried an inline `{ … } as ViewStyle` to smuggle
 * web-only CSS (`animation`, `transition*`, `backdrop-filter`, `mask-image`,
 * `scrollbar-*`, `user-select`) past React Native's `ViewStyle`. That is not a
 * widening, it is SILENCING: `as` only requires the two types to be COMPARABLE, so
 * `{ animatoin: '…' } as ViewStyle` compiles and the typo ships as a style key
 * react-native-web drops on the floor.
 *
 * They now annotate with `WebCssStyle`, which restores excess-property checking
 * AND erases completely — unlike a widening helper function, an annotation emits
 * nothing, so the compiled output is the same as the cast's. Two of the eleven
 * needed no widening at all once checked against RN 0.83, which models
 * `boxShadow` and `cursor` on `ViewStyle` directly.
 *
 * This guard stops an inline cast coming back. It pins the FULL remaining set —
 * per file and per count — rather than an allowlist of filenames, so a new cast
 * inside an already-listed file fails too.
 */

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      return entry === '__tests__' ? [] : sourceFiles(full);
    }
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

/** Source with comments stripped — they legitimately discuss the retired spelling. */
const codeOf = (file: string) =>
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

const files = sourceFiles(SRC);

/**
 * The only `as ViewStyle` occurrences left in `src/`, and why each one is NOT a
 * web-CSS cast. Anything else is a regression.
 */
const ALLOWED: Record<string, { count: number; reason: string }> = {
  'project-board/ProjectBoardCanvas.tsx': {
    count: 1,
    reason:
      '`COLUMN_RING` is the never-showing ring stack the old `ring-2 ring-inset ring-transparent` class computed: a web box-shadow string list on one side and `[]` on native, as one VALUE-level cast.',
  },
  'agent-creator/EmotionPicker.tsx': {
    count: 1,
    reason:
      "`CHIP_MOTION` is Reanimated 4's CSS transition (`transitionProperty`/`Duration`/`TimingFunction`) on an animated host, native only: the keys Reanimated reads are not on RN's `ViewStyle`. It keeps the 150ms colour ease the old `transition-colors` class gave the chip on native.",
  },
  'agent-creator/ShapeArc.tsx': {
    count: 1,
    reason:
      "`SLOT_MOTION` is the same Reanimated 4 CSS transition as `EmotionPicker`'s, on the arc's animated slots (native only).",
  },
  'agent-creator/AgentPreferencesPanel.tsx': {
    count: 1,
    reason:
      "The preview Button's native host style carries `color`, which the old class put on that host and Button hands to its label; `color` is a `TextStyle` key, so the literal is cast once.",
  },
  'styles/rounded-full.ts': {
    count: 1,
    reason:
      "`ROUNDED_FULL` is the radius `rounded-full` drew: `'calc(infinity * 1px)'` on the web, a number on native. A VALUE-level cast like `Rail`'s `100vh`, typed once so every pill reads one constant.",
  },
  'app-shell/AppShellMenuButton.tsx': {
    count: 1,
    reason:
      "The compositor's drawer trigger uses a VALUE-level display cast for its flex/none CSS custom property. Native and non-compositor shells retain boolean visibility; SSR drawer/panel tests assert the same button survives hydration and directly occupies the header's flex slot.",
  },
  'app-shell/AppShellPanelVisibility.tsx': {
    count: 1,
    reason:
      "The compositor's CSS custom property resolves display to flex/none before hydration. This VALUE-level cast bridges RN's narrower display union only when web CSS visibility is active; native and legacy contexts use their own boolean. SSR and native visibility suites assert both paths and retained content.",
  },
  'app-shell/EdgeDock.tsx': {
    count: 1,
    reason:
      "`cssTransform`: the dock's content offset is a CSS transform of the registered progress property. Its former cssLength crossing moved unchanged to styles/web-view-style.ts for reuse by BottomBar; this transfer does not add a cast exemption.",
  },
  'concentric/use-concentric-geometry.ts': {
    count: 1,
    reason:
      'cssRadius narrows a web-only CSS length expression to RN borderRadius at the geometry owner boundary. Native returns numeric corners before this branch; no style object or unsupported key is cast.',
  },
  'styles/web-view-style.ts': {
    count: 9,
    reason:
      "`WEB_DISPLAY_GRID`, `cssLength` (the existing EdgeDock adapter relocated here), `WEB_POSITION_FIXED`, `WEB_POSITION_STICKY`, `WEB_SURFACE_STICKY_TOP`, `webSurfaceStickyTopPlus` (measured top toolbar clearance plus the inherited panel inset), `WEB_VIEWPORT_HEIGHT`, `webViewportHeightMinus` and `WEB_OVERFLOW_CLIP` — VALUE-level casts on keys RN does model (`position`, `top`, `height`, `overflow`), just with a narrower union. Their exact names and types are pinned by web-position-fixed.test.ts. They are the documented crossing points and cannot be annotations, because `'fixed'`/`'sticky'`/`100dvh`/`'clip'` have to be writable inside an ordinary style object.",
  },
  'skeleton/Skeleton.tsx': {
    count: 1,
    reason:
      '`(flattened as ViewStyle)?.width` narrows a `StyleSheet.flatten` result, which is legitimately `ViewStyle | TextStyle | ImageStyle`. Not a web-CSS cast.',
  },
  'ai-chat/shared.ts': {
    count: 1,
    reason:
      "`marginBottom: calc(-100dvh + …) as ViewStyle['marginBottom']` on `DOCUMENT_LAYER` — the same VALUE-level cast as `Rail`'s `100vh`, pulling the viewport-sized sticky layer back out of the flow by its own height. Local for the same reason: no other family needs a negative viewport margin.",
  },
  'bottom-toolbar/BottomToolbar.tsx': {
    count: 1,
    reason:
      "`'var(--bloom-bottom-toolbar-inset, 16px)' as ViewStyle['paddingLeft']` — a VALUE-level cast like `Rail`'s `100vh`: RN types padding as a number or percentage, while the web inset is a custom property its container-query sheet sets per width, so the footer no longer measures the window on every pixel. Local because no other family reads that property.",
  },
  'rail/Rail.tsx': {
    count: 1,
    reason:
      "`height: '100vh' as ViewStyle['height']` — the same shape of VALUE-level cast `WEB_POSITION_FIXED`/`WEB_POSITION_STICKY` document (a key RN does model, `DimensionValue`, just with no bare CSS-unit string), on the full-height sticky sidebar. Kept local rather than promoted to `web-view-style.ts` because `'100vh'` has no other consumer in the package the way `'fixed'`/`'sticky'` do.",
  },
};

describe('web-only CSS styles', () => {
  it('finds source files to scan (guards against a broken walk)', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('has no inline `as ViewStyle` outside the documented exceptions', () => {
    const found: Record<string, number> = {};
    for (const file of files) {
      const hits = codeOf(file).match(/\bas ViewStyle\b/g);
      if (hits) {
        found[file.replace(`${SRC}/`, '')] = hits.length;
      }
    }
    const expected = Object.fromEntries(
      Object.entries(ALLOWED).map(([file, { count }]) => [file, count]),
    );
    expect(found).toEqual(expected);
  });

  /**
   * The properties `WebCssStyle` exists for. If one of these shows up in source
   * next to a cast again, the test above catches it; this one catches the subtler
   * regression of re-declaring the same widening locally instead of importing it.
   */
  it('declares every web-only property in one place', () => {
    const module = codeOf(join(SRC, 'styles/web-view-style.ts'));
    for (const property of [
      'animation',
      'animationDelay',
      'transitionProperty',
      'transitionDuration',
      'transitionTimingFunction',
      'backdropFilter',
      'WebkitBackdropFilter',
      'maskImage',
      'WebkitMaskImage',
      'backgroundImage',
      'scrollbarWidth',
      'scrollbarColor',
      'userSelect',
    ]) {
      expect(module).toContain(`${property}?:`);
    }
  });

  it('is a type-only import everywhere it is used, so nothing is emitted', () => {
    const importers = files.filter(
      (file) =>
        file !== join(SRC, 'styles/web-view-style.ts') && codeOf(file).includes('WebCssStyle'),
    );
    // The seven forks the sweep converted.
    expect(importers.length).toBeGreaterThanOrEqual(7);
    for (const file of importers) {
      const source = codeOf(file);
      // Either `import type { WebCssStyle }` or an inline `type` specifier.
      expect({
        file: file.replace(`${SRC}/`, ''),
        typeOnly:
          /import type \{[^}]*\bWebCssStyle\b/.test(source) || /\btype WebCssStyle\b/.test(source),
      }).toEqual({ file: file.replace(`${SRC}/`, ''), typeOnly: true });
    }
  });

  /**
   * RN 0.83 models these on `ViewStyle` itself, so widening them would be cargo
   * cult. Pinned because getting it wrong is invisible: the cast compiles either
   * way and only the reader is misled.
   */
  it('does not widen properties React Native already models', () => {
    const module = codeOf(join(SRC, 'styles/web-view-style.ts'));
    for (const property of ['cursor', 'boxShadow', 'filter', 'pointerEvents']) {
      expect(module).not.toContain(`${property}?:`);
    }
  });
});
