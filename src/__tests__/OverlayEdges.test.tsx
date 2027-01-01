import React from 'react';
import { Text, type ViewStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import { Dialog } from '../dialog/Dialog';
import { PopupPanelSurface } from '../floating/PopupPanel';
import { PortalProvider, PortalOutlet } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { UserHoverCard } from '../user-hover-card';
import { hostNodes, resolvedStyle } from './support/rendered-style';

const custom = { borderWidth: 2, borderColor: '#3588c2', boxShadow: '0 2px 4px black' };

function panel(kind: 'center' | 'bottom' | 'end' | 'popup' | 'hover', style?: ViewStyle) {
  const result = render(
    <BloomThemeProvider increaseContrast>
      <PortalProvider>
        {kind === 'popup' ? (
          <PopupPanelSurface style={style}>
            <Text>Popup</Text>
          </PopupPanelSurface>
        ) : kind === 'hover' ? (
          <UserHoverCard displayName="Reader" username="reader" animateIn={false} style={style} />
        ) : (
          <Dialog open placement={kind} panelStyle={style}>
            <Text>Dialog</Text>
          </Dialog>
        )}
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
  );
  return hostNodes(result.toJSON()).map((node) => resolvedStyle(node.props.style));
}

function panelEdges(styles: ReturnType<typeof panel>) {
  return styles.filter(
    (style) =>
      style.borderWidth &&
      style.borderColor &&
      style.borderColor !== 'transparent' &&
      (style.borderColor === custom.borderColor || Number(style.borderRadius) >= 10),
  );
}

describe('overlay outlines under increased contrast', () => {
  it.each(['center', 'bottom', 'end', 'popup', 'hover'] as const)(
    '%s leaves a single visible border on the panel',
    (kind) => {
      const styles = panel(kind);
      expect(panelEdges(styles)).toHaveLength(1);
      expect(styles.some((style) => style.boxShadow || style.elevation)).toBe(false);
      const authored = panel(kind, custom);
      expect(authored).toContainEqual(expect.objectContaining(custom));
      expect(panelEdges(authored)).toHaveLength(1);
    },
  );
});
