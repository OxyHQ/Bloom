import {
  type ComponentRef,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Avatar } from '../avatar/Avatar';
import { pushFloatingEscape } from '../floating/escape-stack';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { useCssSafeAreaInsets } from '../hooks/use-css-safe-area-insets';
import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { rovingMove, rovingTarget } from '../hooks/roving-focus';
import { OxyDotsHorizontal } from '../icons/oxy/OxyDotsHorizontal';
import { NO_CONSUMED_SAFE_AREA, WindowSafeAreaInsetsContext } from '../layout/safe-area-ownership';
import { Backdrop, OverlayRoot } from '../overlay/Overlay';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { isPredictiveOverlayBackAvailable } from '../overlay/use-predictive-overlay-back';
import { Portal } from '../portal';
import { Circle } from '../skeleton/Skeleton';
import { IS_WEB } from '../styles/platform';
import { Surface } from '../surface/Surface';
import {
  surfacePresenceVars,
  useEnteredPresence,
  useSurfacePresenceContent,
} from '../surface/use-surface-presence';
import { useTheme } from '../theme';
import { contains, LIMIT, type Box, type QuickHold } from './quick-hold';
import { FACE, GAP, recipientLayout } from './recipient-layout';
import type { QuickRecipient } from './types';

const REVEAL_MS = 145;
const reveal = FadeIn.duration(REVEAL_MS);
const slots = ['first', 'second', 'third', 'fourth'];

export function QuickSendTray({ hold }: { hold: QuickHold }) {
  const windowInsets = useContext(WindowSafeAreaInsetsContext);
  const localInsets = useContext(SafeAreaInsetsContext);
  const safe = useCssSafeAreaInsets(windowInsets ?? localInsets ?? NO_CONSUMED_SAFE_AREA);
  const viewport = useWindowDimensions();
  const [anchor, setAnchor] = useState<(Box & { rtl: boolean; safe: typeof safe }) | null>(null);
  const [people, setPeople] = useState<QuickRecipient[] | null>(null);
  const rtl = useIsRtl();
  const direction = useDirectionProps();
  useLayoutEffect(() => {
    let live = true;
    hold.source.measureInWindow((x, y, width, height) => {
      if (!live || hold.signal.aborted) return;
      if (
        !(
          width > 0 &&
          height > 0 &&
          x < viewport.width &&
          y < viewport.height &&
          x + width > 0 &&
          y + height > 0
        )
      ) {
        hold.dismiss();
        return;
      }
      setAnchor({ x, y, width, height, safe, rtl });
    });
    return () => {
      live = false;
    };
  }, [hold, viewport.width, viewport.height, rtl, safe]);
  useEffect(() => {
    let live = true;
    void hold.people.then((row) => {
      if (live && !hold.signal.aborted) setPeople(row);
    });
    const change = AppState.addEventListener('change', (state) => {
      if (state !== 'active') hold.dismiss();
    });
    return () => {
      live = false;
      change.remove();
    };
  }, [hold]);

  if (!anchor) return null;
  const placement = recipientLayout(
    anchor,
    people === null ? LIMIT : people.length || 1,
    viewport,
    anchor.safe,
    anchor.rtl,
  );
  const recipients = <Recipients hold={hold} people={people} anchor={anchor} rtl={anchor.rtl} />;
  return (
    <Portal>
      <OverlayRoot onRequestClose={hold.dismiss} modal>
        {isPredictiveOverlayBackAvailable() ? (
          <TrayPreview dismiss={hold.dismiss} placement={placement}>
            {recipients}
          </TrayPreview>
        ) : (
          <>
            <Backdrop dimOpacity={0.2} blurIntensity={0} onPress={hold.dismiss} />
            <View {...direction} style={[styles.panel, placement]}>
              {recipients}
            </View>
          </>
        )}
      </OverlayRoot>
    </Portal>
  );
}

function TrayPreview({
  dismiss,
  placement,
  children,
}: {
  dismiss: () => void;
  placement: ReturnType<typeof recipientLayout>;
  children: ReactNode;
}) {
  const position = useSharedValue(1);
  const reduced = usePrefersReducedMotion();
  const motion = useAnimatedStyle(
    () => ({ transform: [{ scale: reduced ? 1 : position.value }] }),
    IS_WEB ? [position, reduced] : undefined,
  );
  return (
    <>
      <SurfaceBackGesture
        kind="custom"
        open
        enabled
        position={position}
        onRequestClose={() => {
          dismiss();
          return true;
        }}
      />
      <Backdrop dimOpacity={0.2} blurIntensity={0} progress={position} onPress={dismiss} />
      <Animated.View style={[styles.panel, placement, motion]}>{children}</Animated.View>
    </>
  );
}

// Reanimated hides entering web nodes at mount. Fading the material and
// content separately keeps the first button focusable from the first frame.
function WebTrayEntrance({ children }: { children: ReactNode }) {
  const host = useRef<ComponentRef<typeof View>>(null);
  const reduced = usePrefersReducedMotion();
  const presence = useEnteredPresence(true, !reduced) || reduced ? 1 : 0;
  const duration = reduced ? 0 : REVEAL_MS;
  useSurfacePresenceContent(host, { presence, duration });
  return (
    <View ref={host} style={surfacePresenceVars(presence, duration)}>
      {children}
    </View>
  );
}

function NativeTrayEntrance({ children }: { children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  return <Animated.View entering={reduced ? undefined : reveal}>{children}</Animated.View>;
}

const TrayEntrance = IS_WEB ? WebTrayEntrance : NativeTrayEntrance;

function Recipients({
  hold,
  people,
  anchor,
  rtl,
}: {
  hold: QuickHold;
  people: QuickRecipient[] | null;
  anchor: Box;
  rtl: boolean;
}) {
  const theme = useTheme();
  const panel = useRef<ComponentRef<typeof View>>(null);
  const first = useAccessibilityFocus<ComponentRef<typeof View>>(people !== null);
  const [aimed, setAimed] = useState<QuickRecipient | null>(null);
  const buttons = useRef(new Map<QuickRecipient, ComponentRef<typeof View>>());
  const options = useMemo(
    () =>
      people?.length === 0
        ? [
            {
              id: '',
              name: hold.more?.label ?? hold.options.label,
              onSend: hold.more?.onPress ?? (() => {}),
              picture: undefined,
            },
          ]
        : people,
    [people, hold],
  );

  useLayoutEffect(() => {
    let hovered: QuickRecipient | undefined;
    // Native layout callbacks belong to this presentation only. On web, read
    // the actual DOM boxes so reflow between move and release cannot retarget.
    const targets = new Map<QuickRecipient, Box>();
    if (!IS_WEB) {
      for (const [recipient, button] of buttons.current) {
        button.measureInWindow((x, y, width, height) => {
          targets.set(recipient, { x, y, width, height });
        });
      }
    }
    return hold.listen((point, released) => {
      // Only a recipient that has already been highlighted is eligible.
      const hit = options?.find((option) => {
        const box = IS_WEB
          ? (
              buttons.current.get(option) as unknown as HTMLElement | undefined
            )?.getBoundingClientRect()
          : targets.get(option);
        return box && contains(box, point);
      });
      if (released) {
        if (hit && hit === hovered) hold.choose(hit.onSend);
        else if (!contains(anchor, point)) hold.dismiss();
        else setAimed(null);
      } else if (hit !== hovered) {
        hovered = hit;
        setAimed(hit ?? null);
      }
    });
  }, [hold, options, anchor]);

  useLayoutEffect(() => {
    if (!IS_WEB) return;
    const dialog = panel.current as unknown as HTMLElement;
    const source = hold.source as unknown as HTMLElement;
    const doc = dialog.ownerDocument;
    const win = doc.defaultView;
    const nodes = () => Array.from(dialog.querySelectorAll<HTMLElement>('[role="button"], button'));
    function keys(event: KeyboardEvent) {
      const move =
        event.key === 'Tab'
          ? event.shiftKey
            ? 'prev'
            : 'next'
          : rovingMove(event.key, { orientation: 'horizontal', rtl });
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      rovingTarget(nodes(), doc.activeElement, move, true)?.focus({ preventScroll: true });
    }
    doc.addEventListener('keydown', keys, true);
    doc.addEventListener('scroll', hold.dismiss, true);
    win?.addEventListener('blur', hold.dismiss);
    const popEscape = pushFloatingEscape(hold.dismiss);
    return () => {
      doc.removeEventListener('keydown', keys, true);
      doc.removeEventListener('scroll', hold.dismiss, true);
      win?.removeEventListener('blur', hold.dismiss);
      popEscape();
      if (!hold.signal.aborted) return;
      win?.requestAnimationFrame(() => {
        if (source.isConnected && (!doc.activeElement || doc.activeElement === doc.body))
          source.focus({ preventScroll: true });
      });
    };
  }, [hold, rtl]);
  useLayoutEffect(() => {
    if (IS_WEB && options)
      (first.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, [first, options]);

  return (
    <TrayEntrance>
      <Surface radius={FACE / 2 + GAP} style={styles.row}>
        <View
          collapsable={false}
          role={IS_WEB ? 'dialog' : undefined}
          aria-modal={true}
          accessibilityLabel={hold.options.label}
          onAccessibilityEscape={hold.dismiss}
          aria-busy={!options}
          ref={panel}
          style={styles.options}
        >
          {options === null
            ? slots.map((id) => <Circle key={id} size={FACE} />)
            : options.map((person, index) => (
                <Pressable
                  key={person.id}
                  ref={(node) => {
                    if (index === 0) first.current = node;
                    if (node) buttons.current.set(person, node);
                    else buttons.current.delete(person);
                  }}
                  accessible
                  role="button"
                  accessibilityLabel={person.name}
                  onPress={() => hold.choose(person.onSend)}
                  style={styles.face}
                >
                  <View pointerEvents="none" aria-hidden>
                    {person.id ? (
                      <Avatar source={person.picture || undefined} name={person.name} size={FACE} />
                    ) : (
                      <OxyDotsHorizontal width={24} height={24} fill={theme.colors.text} />
                    )}
                  </View>
                  {aimed === person && (
                    <View
                      pointerEvents="none"
                      style={[styles.ring, { borderColor: theme.colors.primary }]}
                    />
                  )}
                </Pressable>
              ))}
        </View>
      </Surface>
    </TrayEntrance>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute' },
  row: { padding: GAP },
  options: { flexDirection: 'row', gap: GAP, flexWrap: 'wrap' },
  face: {
    width: FACE,
    height: FACE,
    borderRadius: FACE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { ...StyleSheet.absoluteFill, borderWidth: 3, borderRadius: FACE / 2 },
});
