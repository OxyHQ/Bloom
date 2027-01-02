import { SurfaceBackPage } from '../overlay/SurfaceBackPage';
import { Screen, ScreenScrollView } from '../screen/index';
import { ScrollArea } from '../layout/ScrollArea';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { isPredictiveOverlayBackAvailable } from '../overlay/use-predictive-overlay-back';
import { createSettings, type SettingsBackFrameProps } from './SettingsModalBase';

function SettingsBackFrame(props: SettingsBackFrameProps) {
  const { children, page, enabled, open, position, backdrop, onRequestClose } = props;
  if (!isPredictiveOverlayBackAvailable()) return children;
  // A compact page owns the gesture inside the painted surface. Keep the
  // panel registered separately so switching levels cancels its own preview.
  return (
    <>
      <SurfaceBackGesture
        kind="card"
        open={open}
        enabled={enabled && !page}
        position={position}
        backdrop={backdrop}
        onRequestClose={onRequestClose}
      />
      {page ? (
        <SurfaceBackPage
          // Replacing a subpage invalidates the old gesture, just as leaving
          // the page for the section list does.
          key={props.pageKey}
          open={open}
          enabled={enabled}
          onRequestClose={onRequestClose}
          style={{ flex: 1, minWidth: 0 }}
          fade
        >
          {children}
        </SurfaceBackPage>
      ) : (
        children
      )}
    </>
  );
}

export const { SettingsModal } = createSettings(
  { Screen, ScreenScrollView },
  ScrollArea,
  null,
  null,
  SettingsBackFrame,
);
