import {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomSheetProps, BottomSheetRef } from '../bottom-sheet';
import { reverseSurfaceOrigin } from '../bottom-sheet/SheetOrigin';
import { hostElement, triggerControl } from '../floating/menu-keyboard';
import {
  useAccessibilityFocus,
  useRestoreAccessibilityFocus,
} from '../hooks/use-accessibility-focus';
import { subscribeToAppState } from '../hooks/use-app-state';
import { useCssSafeAreaInsets } from '../hooks/use-css-safe-area-insets';
import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { RiArrowLeftLine } from '../icons/remix/RiArrowLeftLine';
import { RiArrowRightLine } from '../icons/remix/RiArrowRightLine';
import { RiCheckLine } from '../icons/remix/RiCheckLine';
import { RiMore2Line } from '../icons/remix/RiMore2Line';
import { restoreFocusWhenAvailable } from '../overlay/modal-keyboard';
import { IS_WEB } from '../styles/platform';
import { Text } from '../typography';
import type { CameraParts } from './CameraMenu';
import type { AttachmentCameraPreviewProps } from './types';

type Props = CameraParts &
  Pick<BottomSheetProps, 'origin'> & {
    onDismiss: (back: boolean) => void;
  };
type Facing = AttachmentCameraPreviewProps['facing'];
type Take = Parameters<AttachmentCameraPreviewProps['onReady']>[0];
type ErrorReason = Parameters<AttachmentCameraPreviewProps['onUnavailable']>[0];

const transition = { duration: 340, easing: [0.22, 0.68, 0.18, 1] } as const;
const captureControls = { background: 'rgba(0,0,0,0.45)', foreground: '#fff' };
const disc = { width: 46, height: 46, borderRadius: 23, padding: 0 };
const available = () => AppState.currentState == null || AppState.currentState === 'active';

/** One owner per presentation. Changing the lens revokes the old readiness callback. */
export function AttachmentCameraSheet({
  camera,
  label,
  origin,
  BottomSheet,
  Button,
  onDismiss,
  testID,
}: Props) {
  const { Preview, labels, onCapture } = camera;
  const { width, height } = useWindowDimensions();
  const insets = useCssSafeAreaInsets(useSafeAreaInsets());
  const direction = useDirectionProps();
  const rtl = useIsRtl();
  const [session, setSession] = useState<{ facing: Facing; initial: boolean }>({
    facing: 'back',
    initial: true,
  });
  const { facing } = session;
  const [options, setOptions] = useState(false);
  const [open, setOpen] = useState(available);
  const [source, setSource] = useState(origin);
  const [status, setStatus] = useState<
    'starting' | 'opening' | 'ready' | 'failed' | 'busy' | ErrorReason
  >('starting');
  const take = useRef<Take | null>(null);
  const closing = useRef(false);
  const returning = useRef(false);
  const lens = useRef<typeof session | null>(session);
  const pending = useRef(false);
  const sheet = useRef<BottomSheetRef>(null);
  const body = useRef<ComponentRef<typeof View>>(null);
  const back = useAccessibilityFocus<ComponentRef<typeof View>>(open);
  const choices = useAccessibilityFocus<ComponentRef<typeof View>>(options);
  const more = useRef<ComponentRef<typeof View>>(null);
  useRestoreAccessibilityFocus(options, more);
  const previousOptions = useRef(false);
  useLayoutEffect(() => {
    if (IS_WEB && (options || previousOptions.current)) {
      (options ? choices : more).current?.focus?.();
    }
    previousOptions.current = options;
  }, [options, choices]);

  const close = useCallback((returnToMenu: boolean) => {
    if (closing.current) return;
    closing.current = true;
    returning.current = returnToMenu;
    if (returnToMenu) setSource(reverseSurfaceOrigin);
    take.current = null;
    setOpen(false);
    sheet.current?.dismiss();
  }, []);

  useLayoutEffect(() => {
    lens.current = session;
    return () => {
      lens.current = null;
    };
  }, [session]);

  useLayoutEffect(() => {
    if (!open) {
      if (!closing.current) onDismiss(false);
      return;
    }
    if (AppState.currentState === 'background') {
      close(false);
      return;
    }
    return subscribeToAppState((next) => {
      // iOS may briefly go inactive to present the permission prompt.
      if (next === 'background' || (next === 'inactive' && (take.current || pending.current)))
        close(false);
    });
  }, [close, onDismiss, open]);

  useEffect(() => {
    if (status !== 'starting') return;
    const timer = setTimeout(
      () => setStatus((current) => (current === 'starting' ? 'opening' : current)),
      360,
    );
    return () => clearTimeout(timer);
  }, [status]);

  const ready = useCallback(
    (shoot: Take) => {
      if (closing.current || lens.current !== session || pending.current) return;
      take.current = shoot;
      setStatus('ready');
    },
    [session],
  );

  const unavailable = useCallback(
    (reason: ErrorReason) => {
      if (closing.current || lens.current !== session) return;
      lens.current = null;
      pending.current = false;
      take.current = null;
      setStatus(reason);
    },
    [session],
  );

  async function shutter() {
    const shoot = take.current;
    if (!shoot || options || closing.current || !available()) return;
    // Lock before yielding, including a second key event in the same frame.
    take.current = null;
    pending.current = true;
    setStatus('busy');
    try {
      const photo = await shoot();
      if (closing.current || lens.current !== session || !available()) {
        photo.release();
        return;
      }
      try {
        onCapture(photo);
      } catch (error) {
        photo.release();
        throw error;
      }
      close(false);
    } catch {
      if (closing.current || lens.current !== session) return;
      pending.current = false;
      take.current = shoot;
      setStatus('failed');
    }
  }

  const showPreview = open && status !== 'denied' && status !== 'unavailable';
  const hint =
    status === 'opening' || status === 'denied' || status === 'unavailable' || status === 'failed'
      ? labels[status]
      : null;
  const sideMargin = Math.max(0, (width - 432) / 2);
  const pad = Math.max(0, Math.max(insets.left, insets.right) - sideMargin);
  const bottom = Math.max(insets.bottom + 12, height < 450 ? 18 : 32);
  return (
    <BottomSheet
      ref={sheet}
      open={open}
      origin={source}
      accessibilityLabel={label}
      transition={transition}
      showHandle={false}
      scrollable={false}
      sizing="fill"
      material="flat"
      backdrop={{ blurIntensity: 0, dimOpacity: 0 }}
      maxHeightRatio={Math.min(0.86, (Math.min(width, 432) * 4) / (Math.max(1, height) * 3))}
      style={{
        backgroundColor: '#111',
        maxWidth: 432,
        borderRadius: 42,
        borderBottomLeftRadius: 42,
        borderBottomRightRadius: 42,
      }}
      previewBackDismissal={!options}
      onDismissAttempt={() => {
        if (options) {
          setOptions(false);
          return false;
        }
        close(false);
        return true;
      }}
      onDismiss={() => {
        // The row that opened this sheet no longer exists. The trigger
        // becomes focusable again when the modal releases its inert boundary.
        if (IS_WEB && !returning.current) {
          const opener = triggerControl(origin?.current);
          if (opener) restoreFocusWhenAvailable(opener, hostElement(body.current));
        }
        onDismiss(returning.current);
      }}
    >
      <View
        {...direction}
        ref={body}
        testID={testID}
        style={{
          flex: 1,
          justifyContent: 'flex-end',
          paddingBottom: bottom,
          paddingHorizontal: pad,
        }}
      >
        {showPreview && (
          <View
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            <Preview key={facing} facing={facing} onReady={ready} onUnavailable={unavailable} />
          </View>
        )}
        <View
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}
        >
          {hint && !options && (
            <View style={{ padding: 12, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.7)' }}>
              <Text
                variant="headline-medium"
                style={{ color: '#fff', textAlign: 'center' }}
                accessibilityLiveRegion="polite"
              >
                {hint}
              </Text>
            </View>
          )}
          {options && (
            <View
              style={{ gap: 4, padding: 6, borderRadius: 26, backgroundColor: 'rgba(0,0,0,0.8)' }}
            >
              {(['back', 'front'] as const).map((choice) => (
                <Button
                  key={choice}
                  ref={choice === facing ? choices : undefined}
                  accessibilityLabel={choice === 'back' ? labels.backCamera : labels.frontCamera}
                  appearance="plain"
                  colors={{ foreground: '#fff', background: 'transparent' }}
                  pressed={choice === facing}
                  pressedAppearance="rest"
                  icon={choice === facing ? RiCheckLine : undefined}
                  onPress={() => {
                    setOptions(false);
                    if (choice === facing && status !== 'unavailable') return;
                    lens.current = null;
                    take.current = null;
                    setStatus('starting');
                    setSession({ facing: choice, initial: false });
                  }}
                >
                  {choice === 'back' ? labels.backCamera : labels.frontCamera}
                </Button>
              ))}
            </View>
          )}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: Math.max(8, (Math.min(width, 432) - 2 * pad) * 0.19 - 23),
          }}
        >
          <Button
            ref={back}
            iconOnly
            icon={rtl ? RiArrowRightLine : RiArrowLeftLine}
            iconSize={24}
            colors={captureControls}
            style={disc}
            accessibilityLabel={labels.back}
            onPress={() => (options ? setOptions(false) : close(true))}
          />
          <View
            style={{ backgroundColor: captureControls.background, borderRadius: 36, padding: 6 }}
          >
            <Button
              appearance="plain"
              paddingHorizontal={0}
              colors={{ background: 'transparent', foreground: '#fff' }}
              accessibilityLabel={labels.shutter}
              loading={status === 'busy'}
              disabled={!open || options || (status !== 'ready' && status !== 'failed')}
              onPress={shutter}
              style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                padding: 0,
              }}
            >
              <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' }} />
            </Button>
          </View>
          <Button
            ref={more}
            iconOnly
            icon={RiMore2Line}
            iconSize={24}
            colors={captureControls}
            style={disc}
            disabled={
              status === 'busy' ||
              status === 'denied' ||
              (session.initial && (status === 'starting' || status === 'opening'))
            }
            accessibilityLabel={labels.options}
            aria-expanded={options}
            onPress={() => setOptions(!options)}
          />
        </View>
      </View>
    </BottomSheet>
  );
}
