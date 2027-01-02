import type { ReactElement, ReactNode } from 'react';
import type { VideoChapter, VideoLabels, VideoSkipRange } from './video-model';

/** A choice supplied by the current decoder. IDs survive reordering of the tracks. */
export interface VideoTrackChoice {
  id: string;
  label: string;
  /** Quality rendition height in pixels. Only a plain "1080p" style label receives an HD or 4K suffix. */
  height?: number;
}

export interface VideoTrackSelection {
  options: readonly VideoTrackChoice[];
  selected: string | null;
  /** A null caption means off. A null quality means automatic. */
  onChange: (id: string | null) => void;
}

export interface VideoSuggestion {
  id: string;
  title: string;
  poster?: string;
}

/**
 * Controls for a mounted video. The host owns the player, media selection and
 * playback preferences. Only capabilities with a working handler are shown.
 * Times are seconds. Volume is between zero and one.
 */
export interface VideoControlsProps {
  playing: boolean;
  muted: boolean;
  currentTime: number;
  duration: number;
  buffered?: number;
  waiting?: boolean;
  failed?: boolean;
  ended?: boolean;
  onRetry?: () => void;
  onPlayingChange: (playing: boolean) => void;
  onMutedChange: (muted: boolean) => void;
  onSeek: (time: number) => void;
  volume?: number;
  onVolumeChange?: (volume: number) => void;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  loop?: boolean;
  onLoopChange?: (loop: boolean) => void;
  /** Keep controls mounted above a moving surface, including full-screen native portals.
   * Wrap the supplied overlay with the picture, rendering each exactly once. */
  renderSurface?: (overlay: ReactElement) => ReactElement;
  fullscreen?: boolean;
  onFullscreenChange?: (fullscreen: boolean) => void;
  pictureInPicture?: boolean;
  onPictureInPictureChange?: (enabled: boolean) => void;
  /** Decoded picture height, in pixels, for the badge and automatic quality summary. */
  videoHeight?: number;
  quality?: VideoTrackSelection;
  captions?: VideoTrackSelection;
  /** Current caption cue or load recovery action. The host owns the cue and its accessibility text. */
  caption?: ReactNode;
  audio?: VideoTrackSelection;
  chapters?: readonly VideoChapter[];
  skipRanges?: readonly VideoSkipRange[];
  autoplay?: boolean;
  onAutoplayChange?: (autoplay: boolean) => void;
  suggestions?: readonly VideoSuggestion[];
  onSuggestionPress?: (item: VideoSuggestion) => void;
  /** A docked player opens its page when the viewer presses the picture. */
  onPicturePress?: () => void;
  /** Extra actions in a full-screen player, e.g. the video's author and share action. */
  actions?: ReactNode;
  labels?: VideoLabels;
  testID?: string;
}
