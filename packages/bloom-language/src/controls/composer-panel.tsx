import {
  Composer as BloomComposer,
  ComposerPanel as BloomComposerPanel,
  type ComposerPanelProps,
  ComposerPanelStatusTab as BloomComposerPanelStatusTab,
  type ComposerPanelStatusTabProps,
  ComposerPill as BloomComposerPill,
  type ComposerPillProps,
} from '@oxy.so/bloom/composer-panel';

import type { Binding, Bound } from '../binding';
import { type Child, Node, type ViewModifiers } from '../node';
import { type ControlRenderer, defineControls } from './draw';
import { product, type ProductSpec } from './product';

/** The agent composer: the two-row panel, the pill and the status tab above it. */
export type ComposerPanelKind =
  | 'composer'
  | 'composerPanel'
  | 'composerPill'
  | 'composerPanelStatusTab';

/** What both composers' options replace: their slots, as language children. */
interface Slots {
  readonly question?: Child;
  readonly status?: Child;
  readonly emptyAction?: Child;
}
type Replaced =
  | 'style'
  | 'testID'
  | 'value'
  | 'defaultValue'
  | 'onValueChange'
  | 'disabled'
  | 'question'
  | 'status'
  | 'emptyAction';

/** Bloom `ComposerPanel`'s data: its menus, models, voice and handlers; its slots as children. */
export type ComposerPanelOptions = Omit<
  ComposerPanelProps,
  | Replaced
  | 'model'
  | 'onModelChange'
  | 'effort'
  | 'onEffortChange'
  | 'voiceState'
  | 'onVoiceStateChange'
  | 'permission'
  | 'onPermissionChange'
> &
  Slots;
/** Bloom `ComposerPill`'s data, as the panel's. */
export type ComposerPillOptions = Omit<
  ComposerPillProps,
  | Replaced
  | 'surface'
  | 'frosted'
  | 'model'
  | 'onModelChange'
  | 'effort'
  | 'onEffortChange'
  | 'voiceState'
  | 'onVoiceStateChange'
  | 'permission'
  | 'onPermissionChange'
> &
  Slots &
  ComposerStates;
/**
 * The states of the pill around its field that the native hosts draw: `suggestions` over the card (an emoji and a label each),
 * and the recording that takes the field's place: `recording` says when, `levels` are the recent voice levels (0 to 1, the newest
 * last; 0 is a dot, more a bar), `onCancelRecording`, `onStopRecording` and `onSendRecording` its three buttons. The attachments
 * are `attachments` and `onRemoveAttachment`, as the panel's. React Native and the web draw their own recording.
 */
export interface ComposerStates {
  readonly suggestions?: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly emoji?: string;
    readonly disabled?: boolean;
  }>;
  readonly onSelectSuggestion?: (
    suggestion: { readonly id: string; readonly label: string },
    index: number,
  ) => void;
  readonly recording?: boolean;
  readonly levels?: ReadonlyArray<number>;
  readonly onCancelRecording?: () => void;
  readonly onStopRecording?: () => void;
  readonly onSendRecording?: () => void;
}
export type ComposerOptions = ComposerPillOptions;
export type ComposerView = ComposerPillView;

export type ComposerPanelStatusTabOptions = Omit<ComposerPanelStatusTabProps, 'style' | 'testID'>;

/** Bloom `ComposerPanel`: prompt, add menu, permissions, model and effort, voice and send. */
export interface ComposerPanelView extends ViewModifiers<ComposerPanelView> {
  model(value: Bound<ComposerPanelProps, 'model'>): ComposerPanelView;
  effort(value: Bound<ComposerPanelProps, 'effort'>): ComposerPanelView;
  voiceState(value: Bound<ComposerPanelProps, 'voiceState'>): ComposerPanelView;
  permission(value: Bound<ComposerPanelProps, 'permission'>): ComposerPanelView;
  disabled(value?: boolean): ComposerPanelView;
}
/** Bloom `ComposerPill`: the composer in one pill, which grows as it is written in. */
export interface ComposerPillView extends ViewModifiers<ComposerPillView> {
  autoGrow(value: boolean): ComposerPillView;
  expandOnFocus(value: boolean): ComposerPillView;
  maxLines(value: number): ComposerPillView;
  layout(value: 'chat' | 'pill'): ComposerPillView;
  placeholder(value: string): ComposerPillView;
  onSubmit(send: (text: string) => void): ComposerPillView;
  model(value: Bound<ComposerPillProps, 'model'>): ComposerPillView;
  effort(value: Bound<ComposerPillProps, 'effort'>): ComposerPillView;
  voiceState(value: Bound<ComposerPillProps, 'voiceState'>): ComposerPillView;
  permission(value: Bound<ComposerPillProps, 'permission'>): ComposerPillView;
  disabled(value?: boolean): ComposerPillView;
  /** `false` draws it without its own surface (on a surface of yours). */
  surface(value?: boolean): ComposerPillView;
  /** A frosted pill over what is behind it. */
  frosted(value?: boolean): ComposerPillView;
}
/** Bloom `ComposerPanelStatusTab`: the branch, project and context above the panel. */
export type ComposerPanelStatusTabView = ViewModifiers<ComposerPanelStatusTabView>;

/** Bloom `ComposerPanel`, writing the prompt the binding holds. */
export function ComposerPanel(
  prompt: Binding<string>,
  options: ComposerPanelOptions = {},
): ComposerPanelView {
  return new Node('composerPanel', { binding: prompt, options }, []);
}
/** The canonical message composer. An omitted layout uses the kit's chat layout. */
export function Composer(prompt: Binding<string>, options: ComposerOptions = {}): ComposerView {
  return new Node('composer', { binding: prompt, options }, []);
}
/** Bloom `ComposerPill`, writing the prompt the binding holds. */
export function ComposerPill(
  prompt: Binding<string>,
  options: ComposerPillOptions = {},
): ComposerPillView {
  return new Node('composerPill', { binding: prompt, options }, []);
}
export function ComposerPanelStatusTab(
  options: ComposerPanelStatusTabOptions = {},
): ComposerPanelStatusTabView {
  return new Node('composerPanelStatusTab', { options }, []);
}

const composer = {
  binding: ['value', 'onValueChange'],
  slots: ['question', 'status', 'emptyAction'],
} as const;

const messageComposer = {
  bindings: {
    model: ['model', 'onModelChange'],
    effort: ['effort', 'onEffortChange'],
    voiceState: ['voiceState', 'onVoiceStateChange'],
    permission: ['permission', 'onPermissionChange'],
  },
  ...composer,
  own: (d) => {
    const props: Record<string, unknown> = {};
    for (const name of [
      'disabled',
      'surface',
      'frosted',
      'autoGrow',
      'expandOnFocus',
      'layout',
      'maxLines',
      'placeholder',
      'onSubmit',
    ] as const) {
      const modifier = d.own(name);
      if (modifier) props[name] = modifier.value;
    }
    return props;
  },
} satisfies ProductSpec;

const COMPOSER_PANELS: Record<ComposerPanelKind, ControlRenderer> = {
  composerPanel: product(BloomComposerPanel, {
    bindings: {
      model: ['model', 'onModelChange'],
      effort: ['effort', 'onEffortChange'],
      voiceState: ['voiceState', 'onVoiceStateChange'],
      permission: ['permission', 'onPermissionChange'],
    },
    ...composer,
    own: (d) => ({ disabled: d.own('disabled')?.value }),
  }),
  composer: product(BloomComposer, messageComposer),
  composerPill: product(BloomComposerPill, messageComposer),
  composerPanelStatusTab: product(BloomComposerPanelStatusTab),
};
defineControls(COMPOSER_PANELS);
