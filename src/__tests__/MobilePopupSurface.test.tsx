import type { ComponentRef } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { MobilePopupSurface } from '../floating/MobilePopupSurface';
import { PortalOutlet, PortalProvider } from '../portal/Portal';

jest.mock('../hooks/use-keyboard-metrics', () => ({
  useKeyboardMetrics: () => ({ visible: true, height: 300, top: 320 }),
}));

it('places the menu in the editor window above the keyboard and keeps tall menus scrollable', () => {
  const anchorRef = {
    current: {
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
        cb(12, 266, 44, 44),
    } as ComponentRef<typeof View>,
  };
  const screen = render(
    <PortalProvider>
      <MobilePopupSurface
        role="menu"
        label="Add"
        testID="menu"
        anchorRef={anchorRef}
        align="start"
        side="top"
        alignOffset={0}
        sideOffset={8}
        onDismiss={jest.fn()}
      >
        <Text>Photo</Text>
      </MobilePopupSurface>
      <PortalOutlet />
    </PortalProvider>,
  );
  const panel = screen.getByTestId('menu');
  fireEvent(panel, 'layout', { nativeEvent: { layout: { width: 210, height: 120 } } });
  const style = StyleSheet.flatten(panel.props.style);
  expect(screen.UNSAFE_queryAllByType(Modal)).toHaveLength(0);
  expect(style.top + 120).toBe(258);
  expect(style.maxHeight).toBeLessThanOrEqual(250);
});
