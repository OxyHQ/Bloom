import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
} from 'react-native-safe-area-context';

import { useCssSafeAreaInsets, NO_SAFE_AREA_INSETS } from '../hooks/use-css-safe-area-insets';
import {
  SafeAreaConsumedContext,
  WindowSafeAreaInsetsContext,
} from '../layout/safe-area-ownership';
import { useMessages } from '../locale/messages';
import { WEB_POSITION_STICKY, type WebCssStyle } from '../styles/web-view-style';
import { Z_INDEX } from '../styles/z-index';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { CONNECTION_STATUS_MESSAGES } from './messages';
import { ConnectionNoticeContext } from './notice-context';
import { useNetworkStatus } from './use-network-status';
import { useNetworkStatus as useBrowserNetworkStatus } from './use-network-status.web';

// The provider is also consumed as compiled JS by browser bundlers without Metro's suffix resolution.
const usePlatformNetworkStatus = Platform.OS === 'web' ? useBrowserNetworkStatus : useNetworkStatus;

function ConnectionNotice({ children }: { children: ReactNode }) {
  const { online } = usePlatformNetworkStatus();
  const [hadOutage, setHadOutage] = useState(!online);
  const [height, setHeight] = useState(0);
  const providedInsets = useContext(SafeAreaInsetsContext);
  const insets = useCssSafeAreaInsets(providedInsets ?? NO_SAFE_AREA_INSETS);
  const windowInsets = useContext(WindowSafeAreaInsetsContext);
  const consumed = useContext(SafeAreaConsumedContext);
  const { colors } = useTheme();
  const { messages } = useMessages(CONNECTION_STATUS_MESSAGES);
  useEffect(() => {
    if (!online) {
      setHadOutage(true);
      return;
    }
    if (!hadOutage) return;
    const timer = setTimeout(() => setHadOutage(false), 2500);
    return () => clearTimeout(timer);
  }, [online, hadOutage]);

  const visible = !online || hadOutage;
  const contentInsets = useMemo(
    () => (visible ? { ...insets, top: 0 } : providedInsets),
    [visible, insets, providedInsets],
  );
  const contentConsumed = useMemo(
    () => (visible ? { ...consumed, top: Math.max(insets.top, consumed.top) } : consumed),
    [visible, insets.top, consumed],
  );
  const documentInsets: WebCssStyle | undefined =
    Platform.OS === 'web' && visible
      ? { '--bloom-connection-notice-height': `${height}px` }
      : undefined;
  return (
    <View style={[styles.frame, documentInsets]}>
      {visible && (
        <View
          key="notice"
          pointerEvents="none"
          onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
          style={[
            styles.notice,
            Platform.OS === 'web' && styles.documentNotice,
            {
              backgroundColor: colors.backgroundSecondary,
              paddingTop: Math.max(0, insets.top - consumed.top) + 4,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          <Text
            variant="caption-1-medium"
            role="status"
            accessibilityLiveRegion="polite"
            style={{ color: colors.text }}
          >
            {online ? messages.restored : messages.offline}
          </Text>
        </View>
      )}
      <WindowSafeAreaInsetsContext.Provider value={windowInsets ?? providedInsets}>
        <SafeAreaConsumedContext.Provider value={contentConsumed}>
          <SafeAreaInsetsContext.Provider value={contentInsets}>
            <ConnectionNoticeContext.Provider value={visible ? height : 0}>
              {children}
            </ConnectionNoticeContext.Provider>
          </SafeAreaInsetsContext.Provider>
        </SafeAreaConsumedContext.Provider>
      </WindowSafeAreaInsetsContext.Provider>
    </View>
  );
}

export function ConnectionNoticeRoot({ children }: { children: ReactNode }) {
  const ancestor = useContext(ConnectionNoticeContext);
  const insets = useContext(SafeAreaInsetsContext);
  const [needsSafeAreaProvider] = useState(() => Platform.OS !== 'web' && insets == null);
  if (ancestor != null) return children;
  const frame = <ConnectionNotice>{children}</ConnectionNotice>;
  return needsSafeAreaProvider ? (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>{frame}</SafeAreaProvider>
  ) : (
    frame
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 0 },
  notice: { flexShrink: 0, alignItems: 'center', paddingBottom: 4 },
  documentNotice: { position: WEB_POSITION_STICKY, top: 0, zIndex: Z_INDEX.floating },
});
