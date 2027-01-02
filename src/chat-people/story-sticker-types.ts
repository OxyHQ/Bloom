import type { ReactNode } from 'react';

/** Content at its authored size. The canvas places it and owns trusted asset playback. */
export interface StoryStickerLayer {
  id?: string;
  kind:
    | 'text'
    | 'mention'
    | 'hashtag'
    | 'link'
    | 'location'
    | 'photo'
    | 'avatar'
    | 'reply'
    | 'music'
    | 'emoji'
    | 'poll'
    | 'question'
    | 'slider'
    | 'countdown'
    | 'add_yours'
    | 'reveal'
    | 'gif'
    | 'sticker'
    | 'drawing';
  text?: string;
  subtitle?: string;
  image?: string;
  x?: number;
  style?: {
    font: 'classic' | 'modern' | 'strong' | 'serif' | 'typewriter' | 'neon';
    color: string;
    background: 'none' | 'solid' | 'translucent';
    align: 'start' | 'center' | 'end';
    size?: number;
  };
  photo?: { frame: 'none' | 'polaroid'; caption?: string; takenAt?: string };
  location?: { name: string };
  music?: { title: string; artist: string; coverUrl?: string };
  poll?: { options: readonly string[] };
  slider?: { emoji: string };
  question?: { answer?: string };
  countdown?: { endsAt: string };
  addYours?: { variant: 'prompt' | 'music' | 'template' };
}

/** The current viewer's confirmed state, supplied separately from authored content. */
export interface StoryStickerState {
  counts?: readonly number[];
  voted?: number;
  value?: number;
  average?: number;
  answered?: boolean;
  reminded?: boolean;
  responders?: number;
}

export interface StoryStickerLabels {
  poll: string;
  question: string;
  slider: string;
  countdown: string;
  days: string;
  hours: string;
  minutes: string;
  ended: string;
  remind: string;
  unremind: string;
  answer: string;
  answerSent: string;
  addYours: string;
  reveal: string;
  develop: string;
  shake: string;
  send: string;
  react: (emoji: string) => string;
  average: (value: string) => string;
  responses: (count: number | undefined) => string;
  participants: (count: number) => string;
}

export interface StoryStickerProps {
  layer: StoryStickerLayer;
  /** Use a new React key for each viewer and story. No state is stored outside the component. */
  state?: StoryStickerState;
  own?: boolean;
  /** Defaults to false. The passive artwork never captures touches. */
  interactive?: boolean;
  busy?: boolean;
  /** Suspends motion sensing when a viewer is paused or obscured. */
  paused?: boolean;
  createdAt?: string;
  /** A host may supply the safe destination name when the layer has no title. */
  accessibilityLabel?: string;
  /** The app validates the destination and opens it. No raw URL is followed here. */
  onOpen?: () => void;
  onReact?: (emoji: string) => void;
  onVote?: (index: number) => void;
  /** Called only after an explicit send, never as a side effect of cancelling a drag. */
  onSlide?: (value: number) => void;
  onSlidingChange?: (active: boolean) => void;
  onAnswer?: () => void;
  onRemind?: (on: boolean) => void;
  onAddYours?: () => void;
  onResponses?: () => void;
  /** Ask the host to focus a private reply. Revealing the story still requires its permission. */
  onReveal?: () => void;
  labels?: Partial<StoryStickerLabels>;
  locale?: string;
  testID?: string;
}

export type StoryStickerChipKind =
  | 'location'
  | 'mention'
  | 'music'
  | 'photo'
  | 'gif'
  | 'addYours'
  | 'frames'
  | 'reveal'
  | 'addYoursMusic'
  | 'question'
  | 'avatar'
  | 'addYoursTemplate'
  | 'emoji'
  | 'poll'
  | 'link'
  | 'slider'
  | 'hashtag'
  | 'countdown';

export interface StoryStickerChipProps {
  kind: StoryStickerChipKind;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export interface StoryStickerPlacement {
  /** Fractions from the leading and top edges respectively. */
  x: number;
  y: number;
  /** Authored multiplier only. The editor applies the canvas width separately. */
  scale: number;
  /** Degrees in [0, 360). */
  rotation: number;
}

export interface StoryStickerGesture {
  active: boolean;
  overTrash: boolean;
  guideX: boolean;
  guideY: boolean;
  guideTop: boolean;
  guideBottom: boolean;
  guideLeft: boolean;
  guideRight: boolean;
}

export interface StoryStickerEditorProps {
  layer: Omit<StoryStickerPlacement, 'scale'> & { scale?: number };
  frame: { width: number; height: number };
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
  /** Completed transformations only. Cancelled gestures leave the supplied placement untouched. */
  onChange: (placement: StoryStickerPlacement) => void;
  onRemove?: () => void;
  onGestureChange?: (state: StoryStickerGesture) => void;
  disabled?: boolean;
  testID?: string;
}
