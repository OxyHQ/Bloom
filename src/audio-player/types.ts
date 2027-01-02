import type { ReactElement } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

interface MiniPlayerBaseProps {
  title: string;
  subtitle?: string;
  /** An artwork URL or a decorative placeholder. Omit to reclaim its space. */
  artwork?: string | ReactElement;
  playing: boolean;
  loading?: boolean;
  disabled?: boolean;
  onPlayPause: () => void;
  playLabel?: string;
  pauseLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export type MiniPlayerProps = MiniPlayerBaseProps &
  (
    | {
        /** A bottom-bar accessory with separate metadata and transport actions. */
        layout?: 'bar';
        onExpand?: () => void;
        onNext?: () => void;
        nextLabel?: string;
      }
    | {
        /** One compact press target for a short, replayable preview. */
        layout: 'inline';
        onLongPress?: () => void;
      }
  );

/** One user-initiated sound at a time within an application. */
export interface PlaybackSession {
  /**
   * Claim on explicit play or unmute. A new owner interrupts the previous
   * owner synchronously. The disposer releases only this claim.
   */
  claim(owner: object, onSuperseded: () => void): () => void;
  /** Passive previews can use this to stay muted without claiming playback. */
  hasOther(owner: object): boolean;
  /** Observe changes of owner. Read hasOther again from the callback. */
  subscribe(listener: () => void): () => void;
}

/**
 * A passive preview never blocks or interrupts a foreground claim. There is
 * room for one preview until another preview or an explicit play supersedes it.
 * Only foreground claims affect `hasOther` and `subscribe`.
 */
export interface MediaPlaybackSession extends PlaybackSession {
  claimPreview(owner: object, onSuperseded: () => void): (() => void) | undefined;
}

/** Pausing a short preview resets it. A new tap starts a fresh clip. */
export type AudioPreviewStatus = 'loading' | 'playing' | 'paused' | 'ended' | { error: unknown };

export interface AudioPreviewOptions {
  session: PlaybackSession;
  /**
   * Start in the play gesture. Return a synchronous disposer that detaches
   * listeners and stops the transport. Report async failures via update.
   */
  start: (source: string, update: (status: AudioPreviewStatus) => void) => () => void;
  onError?: (error: unknown) => void;
}

export interface AudioPreviewController {
  isPlaying: boolean;
  isLoading: boolean;
  /** Cancel an active or buffering preview, or start a fresh one. */
  toggle: () => void;
  stop: () => void;
}
