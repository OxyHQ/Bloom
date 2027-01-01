/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { buildTheme } from '../theme/build-theme';
import { neutralControlTint } from '../surface/material-tokens';
import { FollowButton } from '../media-header';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('../button/Button', () => jest.requireActual('../button/Button.web'));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it.each(['light', 'dark'] as const)(
  'changes the face without moving or replacing the %s follow toggle',
  (mode) => {
    const theme = buildTheme('teal', mode);
    const container = document.createElement('div');
    const root = createRoot(container);
    const render = (following: boolean) =>
      act(() =>
        root.render(
          <BloomThemeProvider mode={mode} colorPreset="teal" fonts={false}>
            <FollowButton following={following} onFollowChange={jest.fn()} testID="control" />
          </BloomThemeProvider>,
        ),
      );
    try {
      render(false);
      const find = () => container.querySelector<HTMLButtonElement>('button');
      const control = find();
      if (!control) throw new Error('FollowButton must render a button');
      const css = (key: string) => control.style.getPropertyValue(`--bloom-btn-${key}`);
      expect(css('bg')).toBe(theme.colors.secondary);
      expect(css('fg')).toBe(theme.colors.secondaryForeground);
      expect(control.getAttribute('aria-pressed')).toBe('false');
      const height = control.style.height;
      render(true);
      expect(find()).toBe(control);
      expect(control.getAttribute('aria-pressed')).toBe('true');
      expect(css('bg')).toBe(neutralControlTint(theme));
      expect(css('fg')).toBe(theme.colors.text);
      expect(control.style.height).toBe(height);
      render(false);
      expect(css('bg')).toBe(theme.colors.secondary);
    } finally {
      act(() => root.unmount());
    }
  },
);
