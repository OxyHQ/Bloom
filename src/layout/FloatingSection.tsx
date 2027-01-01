import { type ReactNode, useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';
import { WEB_POSITION_STICKY, webSurfaceStickyTopPlus } from '../styles/web-view-style';
import { Z_INDEX } from '../styles/z-index';
import { NO_INSET, NO_SUBSCRIPTION } from './edge-store';
import { useHeaderDockContext, useHeaderDockInset } from './header-dock';

export interface FloatingSectionProps {
  children: ReactNode;
  /** Minimum clearance already reserved for the list, including any safe inset. */
  inset?: number;
  /** Space between the occupied edge and the action. */
  gap?: number;
  testID?: string;
}

/**
 * An action over the list, clear of both a floating header and its sticky strip.
 * Put it immediately before a web list or alongside a native list. The list
 * and its scroll position are independent of the action appearing or leaving.
 */
export function FloatingSection({ children, inset = 0, gap = 8, testID }: FloatingSectionProps) {
  const size = useHeaderDockContext()?.sectionSize;
  const strip = useSyncExternalStore(
    size?.subscribe ?? NO_SUBSCRIPTION,
    size?.getInset ?? NO_INSET,
    size?.getInset ?? NO_INSET,
  );
  const top = Math.max(useHeaderDockInset(), inset) + strip + gap;
  return (
    <View
      testID={testID}
      pointerEvents="box-none"
      style={[
        { alignItems: 'center', zIndex: Z_INDEX.raised },
        Platform.OS === 'web'
          ? { position: WEB_POSITION_STICKY, top: webSurfaceStickyTopPlus(top), height: 0 }
          : { position: 'absolute', top, left: 0, right: 0 },
      ]}
    >
      {children}
    </View>
  );
}
