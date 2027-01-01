import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useBorderBoxSize } from '../hooks/use-border-box-size';
import { useLatestClaim } from '../hooks/use-latest-claim';
import { SurfaceLevelProvider, useSurfaceSnapshot } from '../styles/surface-levels';
import { useKeyboardVisible } from '../hooks/use-keyboard-visible';
import { useBottomEdgeInset } from '../layout/bottom-edge';
import { ScreenHostContext, type ScreenHostValue } from '../screen/context';
import { Z_INDEX } from '../styles/z-index';

function PanelOverlay({
  children,
  onHeight,
  fill,
}: {
  fill?: string;
  children: ReactNode;
  onHeight: (height: number) => void;
}) {
  const bottom = useBottomEdgeInset();
  const surface = useSurfaceSnapshot();
  const keyboard = useKeyboardVisible();
  const size = useBorderBoxSize(({ height }) => onHeight(height));
  if (keyboard) return null;
  return (
    <View
      {...size}
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom, zIndex: Z_INDEX.floating }}
    >
      <SurfaceLevelProvider level={surface.level} fill={fill ?? surface.fill ?? undefined}>
        {children}
      </SurfaceLevelProvider>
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
  const [fill, claimPanelFill] = useLatestClaim<string>();
  const pinned =
    value.kind === 'native' && value.bottomBarPlacement === 'overlay' && value.bottomBar != null;
  const host = useMemo(
    () =>
      pinned
        ? { ...value, bottomBar: undefined, panelFooterHeight: height, claimPanelFill }
        : value,
    [value, pinned, height, claimPanelFill],
  );
  return (
    <ScreenHostContext.Provider value={host}>
      {children}
      {pinned && (
        <PanelOverlay onHeight={setHeight} fill={fill}>
          {value.bottomBar}
        </PanelOverlay>
      )}
    </ScreenHostContext.Provider>
  );
}
