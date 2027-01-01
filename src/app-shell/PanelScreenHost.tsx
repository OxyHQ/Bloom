import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useBorderBoxSize } from '../hooks/use-border-box-size';
import { useKeyboardVisible } from '../hooks/use-keyboard-visible';
import { useBottomEdgeInset } from '../layout/bottom-edge';
import { ScreenHostContext, type ScreenHostValue } from '../screen/context';
import { Z_INDEX } from '../styles/z-index';

function PanelOverlay({
  children,
  onHeight,
}: {
  children: ReactNode;
  onHeight: (height: number) => void;
}) {
  const bottom = useBottomEdgeInset();
  const keyboard = useKeyboardVisible();
  const size = useBorderBoxSize(({ height }) => onHeight(height));
  if (keyboard) return null;
  return (
    <View
      {...size}
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom, zIndex: Z_INDEX.floating }}
    >
      {children}
    </View>
  );
}

/** A pager can expose several Screens in one frame. Keep one native overlay
 * in the panel's own surface and give every page its measured clearance.
 * Keep the provider in place when the footer changes so routes stay mounted. */
export function PanelScreenHost({
  value,
  children,
}: {
  value: ScreenHostValue;
  children: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const pinned =
    value.kind === 'native' && value.bottomBarPlacement === 'overlay' && value.bottomBar != null;
  const host = useMemo(
    () => (pinned ? { ...value, bottomBar: undefined, panelFooterHeight: height } : value),
    [value, pinned, height],
  );
  return (
    <ScreenHostContext.Provider value={host}>
      {children}
      {pinned && <PanelOverlay onHeight={setHeight}>{value.bottomBar}</PanelOverlay>}
    </ScreenHostContext.Provider>
  );
}
