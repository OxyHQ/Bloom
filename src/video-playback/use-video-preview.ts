import { useContext, useEffect, useState } from 'react';
import type { ViewProps } from 'react-native';
import { VideoPlaybackContext } from './context';
import { useScreenVisible } from '../screen/use-screen-visible';

type PreviewIntent = { source: string; ready: boolean };
type Trigger = Pick<ViewProps, 'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'>;

/**
 * Put the trigger props on the card containing its link and volume button.
 * Pass no source for concealed or ineligible media. Only the winning card
 * mounts a player. The usual useVideoPlayback gate still controls visibility,
 * explicit play and PiP once mounted.
 */
export function useVideoPreview(source?: string | null, delay = 350) {
  const session = useContext(VideoPlaybackContext)?.previews;
  const visible = useScreenVisible();
  const [intent, setIntent] = useState<PreviewIntent | null>(null);
  const enabled = session && visible && source;
  if (intent && intent.source !== enabled) setIntent(null);
  const pending = intent?.source === enabled && !!intent;

  useEffect(() => {
    if (!pending || !session || !source) return;
    const cancel = () => setIntent(null);
    let release: (() => void) | undefined;
    const timer = setTimeout(() => {
      release = session.claimPreview({}, cancel);
      setIntent(release ? { source, ready: true } : null);
    }, delay);
    window.addEventListener('blur', cancel);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('blur', cancel);
      release?.();
    };
  }, [pending, session, source, delay]);

  const start = () => {
    if (enabled) setIntent((current) => current ?? { source: enabled, ready: false });
  };
  const stop = () => setIntent(null);
  const triggerProps: Trigger | undefined = enabled
    ? {
        onPointerEnter: ({ nativeEvent }) => {
          if (nativeEvent.pointerType === 'mouse' || nativeEvent.pointerType === 'pen') start();
        },
        onPointerLeave: stop,
        onFocus: (event) => {
          const target: unknown = event.target;
          if (target instanceof Element && target.matches(':focus-visible')) start();
        },
        onBlur: (event) => {
          // Let the keyboard move from the link to its sibling sound control.
          const root: unknown = event.currentTarget;
          const next = (event as unknown as FocusEvent).relatedTarget;
          if (!(root instanceof Element && next instanceof Node && root.contains(next))) stop();
        },
      }
    : undefined;
  return { previewing: pending && !!intent?.ready, triggerProps };
}
