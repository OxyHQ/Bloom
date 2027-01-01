import type React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { buildTheme } from '../theme/build-theme';
import { NotificationCenter } from '../notification-center';
import type { NotificationCenterItem } from '../notification-center';
import { resolvedStyle } from './support/rendered-style';

const ITEMS: NotificationCenterItem[] = [
  {
    id: 'a',
    category: 'mentions',
    group: 'Today',
    title: 'Livia mentioned you',
    description: 'Review?',
    timestamp: '2m',
    unread: true,
    avatar: { initials: 'LS', name: 'Livia Saris', color: 'pink' },
    actions: [{ id: 'reply', label: 'Reply', appearance: 'solid', tone: 'accent' }],
  },
  {
    id: 'b',
    category: 'system',
    group: 'Today',
    title: 'Backup',
    description: 'Ready',
    timestamp: '18m',
    unread: true,
    status: 'success',
  },
  {
    id: 'c',
    category: 'activity',
    group: 'Today',
    title: 'Joined',
    description: 'Sea',
    timestamp: '1h',
  },
];

function renderCenter(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  return render(
    <BloomThemeProvider mode={mode} colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

describe('NotificationCenter', () => {
  it('keeps the section and card geometry', () => {
    const screen = renderCenter(<NotificationCenter testID="nc" notifications={ITEMS} />);
    expect(resolvedStyle(screen.getByTestId('nc').props.style)).toMatchObject({
      maxWidth: 430,
      borderRadius: 24,
      borderWidth: 1,
      overflow: 'hidden',
    });
    expect(resolvedStyle(screen.getByTestId('notification-a').props.style)).toMatchObject({
      borderRadius: 28,
      minHeight: 56,
    });
    expect(
      resolvedStyle(
        screen.getByTestId('notification-b-disc', { includeHiddenElements: true }).props.style,
      ),
    ).toMatchObject({
      width: 40,
      height: 40,
    });
  });

  it('paints the neutral canonical tokens in dark mode', () => {
    const screen = renderCenter(<NotificationCenter testID="nc" notifications={ITEMS} />, 'dark');
    const { colors } = buildTheme('teal', 'dark');
    const section = resolvedStyle(screen.getByTestId('nc').props.style);
    expect(section.backgroundColor).toBe(colors.backgroundSecondary);
    expect(section.boxShadow).toBeUndefined();
    expect(section.borderColor).toBe(colors.border);
    expect(resolvedStyle(screen.getByTestId('notification-a').props.style).backgroundColor).toBe(
      'transparent',
    );
  });

  it('keeps an explicit author shadow on the section', () => {
    const shadow = '0 4px 8px black';
    const screen = renderCenter(
      <NotificationCenter testID="nc" notifications={ITEMS} style={{ boxShadow: shadow }} />,
    );
    expect(resolvedStyle(screen.getByTestId('nc').props.style).boxShadow).toBe(shadow);
  });

  it('counts unread, names the unread dot, and marks all read', () => {
    const onMarkAllRead = jest.fn();
    const screen = renderCenter(
      <NotificationCenter notifications={ITEMS} onMarkAllRead={onMarkAllRead} />,
    );
    expect(screen.getByText('2 unread')).toBeTruthy();
    expect(screen.getByTestId('notification-a-unread').props.accessibilityLabel).toBe('Unread');
    fireEvent.press(screen.getByText('Mark all read'));
    expect(onMarkAllRead).toHaveBeenCalledTimes(1);
    expect(screen.getByText('No unread notifications')).toBeTruthy();
    expect(screen.queryByTestId('notification-a-unread')).toBeNull();
  });

  it('an action marks its notification read and reports both ids', () => {
    const onAction = jest.fn();
    const screen = renderCenter(<NotificationCenter notifications={ITEMS} onAction={onAction} />);
    fireEvent.press(screen.getByText('Reply'));
    expect(onAction).toHaveBeenCalledWith('a', 'reply');
    expect(screen.getByText('1 unread')).toBeTruthy();
  });

  it('filters by tab with counts, and shows the empty state', () => {
    const onTabChange = jest.fn();
    const screen = renderCenter(
      <NotificationCenter testID="nc" notifications={ITEMS} onTabChange={onTabChange} />,
    );
    const system = screen.getByTestId('nc-tab-system');
    expect(system.props.role).toBe('tab');
    expect(system.props['aria-selected']).toBe(false);
    fireEvent.press(system);
    expect(onTabChange).toHaveBeenCalledWith('system');
    expect(screen.queryByTestId('notification-a')).toBeNull();
    expect(screen.getByTestId('notification-b')).toBeTruthy();

    const empty = renderCenter(<NotificationCenter testID="e" notifications={[]} />);
    expect(resolvedStyle(empty.getByTestId('e-empty').props.style)).toMatchObject({
      minHeight: 256,
    });
    expect(empty.getByText('You’re all caught up.')).toBeTruthy();
  });
});
