/** @jest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));

import { Button } from '../button/Button.web';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../dropdown-menu/DropdownMenu.web';
import { useMenuPalette } from '../floating/menu-palette';
import { tintedMenuSurface } from '../floating/menu-surface-tint';
import { resolveSurfaceTint } from '../surface/shared';
import { contrastRatio } from '../styles/color-contrast';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ThemeScopeContext } from '../theme/color-scope/context';
import { useColorTokens } from '../theme/color-tokens';
import { useTheme } from '../theme/use-theme';
import { resetOverlayStack } from '../overlay/stack';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
const select = jest.fn();
beforeEach(() => {
  resetOverlayStack();
  select.mockClear();
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 20,
    top: 10,
    width: 44,
    height: 44,
    right: 64,
    bottom: 54,
    x: 20,
    y: 10,
    toJSON() {
      return {};
    },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetOverlayStack();
  jest.restoreAllMocks();
});

interface Trigger {
  mode?: 'light' | 'dark';
  appearance?: 'solid' | 'subtle' | 'outline' | 'plain';
  fill?: string;
  token?: boolean;
  lensTint?: string;
  tone?: 'neutral' | 'accent';
  lensTone?: 'primary';
}

function Menu({ appearance, fill, token, lensTint, tone = 'neutral', lensTone }: Trigger) {
  const palette = useMenuPalette();
  const tokens = useColorTokens();
  const primary = React.useContext(ThemeScopeContext)?.vars['--primary'];
  const { colors } = useTheme();
  return (
    <>
      <output
        data-primary={primary}
        data-fill={palette.surface}
        data-ink={palette.text}
        data-vivid={colors.vivid}
      />
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger asChild lensTint={lensTint} lensTone={lensTone}>
          <Button appearance={appearance} tone={tone} fill={token ? tokens.primary : fill}>
            Open menu
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent label="Tools">
          <DropdownMenuSub defaultOpen>
            <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
            <DropdownMenuSubContent label="More tools">
              <DropdownMenuItem onPress={select}>Choose</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function renderMenu({ mode = 'light', ...props }: Trigger = {}) {
  act(() =>
    root.render(
      <BloomThemeProvider mode={mode}>
        <Menu {...props} />
      </BloomThemeProvider>,
    ),
  );
  const menus = [...document.querySelectorAll<HTMLElement>('[role="menu"]')];
  expect(menus.map((el) => el.getAttribute('aria-label')).sort()).toEqual(['More tools', 'Tools']);
  const meta = host.querySelector('output')!.dataset;
  return { menus, primary: meta.primary!, fill: meta.fill!, ink: meta.ink!, vivid: meta.vivid! };
}

it.each(['light', 'dark'] as const)(
  'uses one layer of trigger colour in both portal surfaces in %s mode',
  (mode) => {
    const { menus, fill, ink } = renderMenu({ mode, tone: 'accent', fill: '#7744dd' });
    const blended = tintedMenuSurface(fill, '#7744dd');
    expect(blended).not.toBe(fill);
    expect(contrastRatio(ink, blended)).toBeGreaterThanOrEqual(4.5);
    for (const panel of menus)
      expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
        resolveSurfaceTint(blended),
      );
    const updated = renderMenu({ mode, tone: 'neutral' });
    for (const panel of updated.menus)
      expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
        resolveSurfaceTint(updated.fill),
      );
  },
);

it('prefers the explicit trigger tint or primary hue over the button itself, retaining the same focused action', () => {
  const item = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (row) => row.textContent === 'Choose',
    )!;
  const { menus, fill } = renderMenu({ fill: '#22aa77', lensTint: '#aa3366' });
  for (const panel of menus)
    expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
      resolveSurfaceTint(tintedMenuSurface(fill, '#aa3366')),
    );
  const action = item();
  act(() => action.focus());
  const primary = renderMenu({ fill: '#22aa77', lensTone: 'primary' });
  for (const panel of primary.menus)
    expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
      resolveSurfaceTint(tintedMenuSurface(primary.fill, primary.vivid)),
    );
  expect(item()).toBe(action);
  expect(document.activeElement).toBe(action);
  act(() => action.click());
  expect(select).toHaveBeenCalledTimes(1);
});

it('follows the resting accent recipe and the current theme while the same menu stays open', () => {
  const light = renderMenu({ tone: 'accent' });
  const rootPanel = light.menus[0];
  if (!rootPanel) throw new Error('Expected an open root menu');
  const fill = () => host.querySelector('button')!.style.getPropertyValue('--bloom-btn-bg');
  expect(fill()).not.toBe('');
  expect(rootPanel.style.getPropertyValue('--bloom-surface-fill')).toBe(
    resolveSurfaceTint(tintedMenuSurface(light.fill, fill())),
  );
  const previous = rootPanel.style.getPropertyValue('--bloom-surface-fill');
  const dark = renderMenu({ tone: 'accent', mode: 'dark' });
  expect(dark.menus[0]).toBe(rootPanel);
  expect(rootPanel.style.getPropertyValue('--bloom-surface-fill')).not.toBe(previous);
  expect(rootPanel.style.getPropertyValue('--bloom-surface-fill')).toBe(
    resolveSurfaceTint(tintedMenuSurface(dark.fill, fill())),
  );
});

it.each(['subtle', 'outline', 'plain'] as const)(
  'follows the visible resting fill of a %s button',
  (appearance) => {
    const { menus, fill } = renderMenu({ appearance, tone: 'accent' });
    const buttonFill = host.querySelector('button')!.style.getPropertyValue('--bloom-btn-bg');
    const expected = appearance === 'plain' ? fill : tintedMenuSurface(fill, buttonFill);
    if (appearance !== 'plain') expect(expected).not.toBe(fill);
    for (const panel of menus) {
      expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
        resolveSurfaceTint(expected),
      );
    }
  },
);

it('resolves a Button colour token for the root menu and its open flyout across theme changes', () => {
  for (const mode of ['light', 'dark'] as const) {
    const { menus, primary, fill } = renderMenu({ mode, token: true });
    const expected = tintedMenuSurface(fill, primary);
    expect(expected).not.toBe(fill);
    for (const panel of menus) {
      expect(panel.style.getPropertyValue('--bloom-surface-fill')).toBe(
        resolveSurfaceTint(expected),
      );
    }
  }
});
