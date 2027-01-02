import type { ComponentRef, ReactNode, Ref } from 'react';
import type { View } from 'react-native';
import type { TypeScaleVariant } from '../../typography/scale';
import type { Route } from './motion';

export interface AssistantButtonProps {
  /** The actual press target, for focus return and surface transitions. */
  ref?: Ref<ComponentRef<typeof View>>;
  /** A single icon-sized launcher, for toolbars without a reading slot. */
  compact?: boolean;
  /** Stable button name, including when the face is reading a suggestion. */
  label: string;
  /** A shorter name to keep visible before falling back to an icon. */
  shortLabel?: string;
  /** Read each phrase once per round. Keep draft text and actions in the caller. */
  suggestions?: readonly string[];
  /** No argument for the title. A zero-based index for the visible suggestion. */
  onPress: (suggestion?: number) => void;
  /** Stop reading when a conversation, draft or other work needs attention. */
  paused?: boolean;
  /** Only the active conversation, while its sheet is minimised. A change
   * of phraseId starts a new line. Updates to that phrase follow its tail. */
  activity?: {
    phraseId: string;
    label: string;
    text: string;
    speaker: 'assistant' | 'user';
    /** A minimized voice session must identify microphone state even in icon-only mode. */
    microphone?: 'pending' | 'live' | 'muted';
  };
  /** Adjacent controls receive their budget and the current button diameter. */
  trailing?: (room: number, diameter: number) => ReactNode;
  testID?: string;
}

export interface CaptionProps {
  text: string;
  color: string;
  variant: TypeScaleVariant;
  maxScale: number;
  natural: number;
  height: number;
  route: Route;
  rtl: boolean;
  reveal: boolean;
  leaving: boolean;
}
