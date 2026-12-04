/** Floating callers opt in to platform material; opaque paint remains available with no adapter. */
import React from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Platform, View } from 'react-native';
import { PlatformSurfaceProvider } from '../platform-surface/context';
import type { PlatformSurfaceAdapter, PlatformMaterialProps } from '../platform-surface/types';
import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfacePaint } from '../surface/SurfacePaint';
import { SURFACE_TINT_OPACITY } from '../surface/shared';
import { parseRgba } from '../theme/color-utils';
import { resolvedStyle } from './support/rendered-style';

const adapter: PlatformSurfaceAdapter = {
  platform: 'test-ios',
  capabilities: new Set(['material']),
  Material: ({ testID, style, appearance }: PlatformMaterialProps) => (
    <View testID={testID} style={style} accessibilityLabel={appearance} />
  ),
};

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
});

type Options = {
  floating?: boolean;
  composite?: boolean;
  mode?: 'light' | 'dark';
  reduce?: boolean;
  contrast?: boolean;
  material?: boolean;
};

function paint({
  floating = true,
  composite,
  mode = 'light',
  reduce,
  contrast,
  material = true,
}: Options = {}) {
  return render(
    <BloomThemeProvider
      fonts={false}
      mode={mode}
      reduceTransparency={reduce}
      increaseContrast={contrast}
    >
      <PlatformSurfaceProvider value={material ? adapter : null}>
        <SurfacePaint
          testID="paint"
          fill="#f4f4f6"
          radius={20}
          floating={floating}
          composite={composite}
        />
      </PlatformSurfaceProvider>
    </BloomThemeProvider>,
  );
}

const blurs = (tree: ReturnType<typeof render>) => tree.UNSAFE_queryAllByType('BlurView' as never);

describe('on iOS', () => {
  beforeEach(() => {
    Platform.OS = 'ios';
  });

  it.each(['light', 'dark'] as const)(
    'paints one system material from the host in %s with the Bloom tint',
    (mode) => {
      const tree = paint({ mode });
      expect(tree.getAllByTestId('paint-material')).toHaveLength(1);
      expect(tree.getByTestId('paint-material').props.accessibilityLabel).toBe(mode);
      const tint = resolvedStyle(tree.getByTestId('paint-tint').props.style);
      expect(parseRgba(String(tint.backgroundColor))?.a).toBeCloseTo(SURFACE_TINT_OPACITY, 2);
      expect(tint.boxShadow).toBeUndefined();
      const host = resolvedStyle(tree.getByTestId('paint').props.style);
      expect(host.overflow).toBe('hidden');
      expect(host.backgroundColor).toBeUndefined();
    },
  );

  it('uses an opaque floating surface on a binary with no platform material or Liquid Glass host', () => {
    const tree = paint({ material: false });
    expect(tree.queryByTestId('paint-material')).toBeNull();
    expect(blurs(tree)).toHaveLength(0);
    expect(resolvedStyle(tree.getByTestId('paint').props.style).backgroundColor).toBe('#f4f4f6');
  });

  it('draws no blur and an opaque body with transparency reduced or contrast increased', () => {
    for (const options of [{ reduce: true }, { contrast: true }]) {
      const tree = paint(options);
      expect(tree.queryByTestId('paint-material')).toBeNull();
      expect(blurs(tree)).toHaveLength(0);
      const style = resolvedStyle(tree.getByTestId('paint').props.style);
      expect(style.backgroundColor).toBe('#f4f4f6');
      if (options.contrast) expect(style.borderWidth).toBe(1);
    }
  });

  it('an in-flow surface, or a composite fill, keeps the one opaque view', () => {
    for (const options of [{ floating: false }, { composite: true }]) {
      const tree = paint(options);
      expect(tree.queryByTestId('paint-material')).toBeNull();
      expect(blurs(tree)).toHaveLength(0);
      expect(resolvedStyle(tree.getByTestId('paint').props.style).backgroundColor).toBe('#f4f4f6');
    }
  });
});

it('Android never mounts a blur under a surface, floating or not', () => {
  Platform.OS = 'android';
  const tree = paint({ material: false });
  expect(blurs(tree)).toHaveLength(0);
  expect(resolvedStyle(tree.getByTestId('paint').props.style).backgroundColor).toBe('#f4f4f6');
});

describe('the floating callers', () => {
  const FLOATING: Readonly<Record<string, string>> = {
    'blur/BlurIsland.tsx': 'Islands float over the content they group controls above.',
    'bottom-sheet/BottomSheetBase.tsx': "The sheet's panel, over the app in its own window.",
    'dialog/CenteredCard.tsx': "The centred dialog's card, over the dimmed app.",
    'dialog/Dialog.tsx': "The side and bottom dialogs' panel, over the dimmed app.",
    'floating/PopupPanel.tsx':
      "A menu's panel in the platform's popup, over whatever is beneath it.",
    'tab-bar/surface.tsx': "The tab bar's capsule (BottomBar's too), over scrolling content.",
    'toast/ToastContent.tsx': 'A toast, over whatever the app shows.',
    'tooltip/Tooltip.tsx': 'A tooltip bubble, over the content it explains.',
    'composer-panel/ComposerPopover.tsx': "The composer's popover, in a Modal over the app.",
  };

  function sources(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== '__tests__') sources(path, out);
      } else if (/\.tsx$/.test(name) && !name.includes('.stories.')) out.push(path);
    }
    return out;
  }

  it('are exactly the surfaces that float, each with its reason', () => {
    const SRC = join(__dirname, '..');
    const found = sources(SRC)
      .filter((path) =>
        [...readFileSync(path, 'utf8').matchAll(/<SurfacePaint\b[^>]*>/g)].some((tag) =>
          /\bfloating\b/.test(tag[0]),
        ),
      )
      .map((path) => relative(SRC, path))
      .sort();
    expect(found.length).toBeGreaterThan(0);
    expect(found).toEqual(Object.keys(FLOATING).sort());
  });
});
