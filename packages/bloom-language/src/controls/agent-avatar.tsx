import {
  AgentAvatar as BloomAgentAvatar,
  AgentAvatarSelection as BloomAgentAvatarSelection,
  type AgentAvatarProps as BloomAgentAvatarProps,
  type AvatarCharacter,
} from '@oxy.so/bloom/agent-avatar';
import { Checkbox as BloomCheckbox } from '@oxy.so/bloom/checkbox';
import { View } from 'react-native';

import type { Binding } from '../binding';
import { Node, type ViewModifiers } from '../node';
import { type AgentMood, type AvatarSizeToken, resolveAvatarSize } from '../tokens';
import { type ControlRenderer, defineControls } from './draw';
import { product } from './product';

/** Agent avatars: the vector character an agent is drawn as, and its selection mark. */
export type AgentAvatarKind = 'agentAvatar' | 'agentAvatarSelection';

/**
 * What an agent avatar is told besides its look, as Bloom's `AgentAvatar` takes
 * it: a change of a key plays its motion (a reaction, the return to idle, an
 * entrance, a working loop), and the renderer reports its first picture.
 */
export type AgentAvatarOptions = Pick<
  BloomAgentAvatarProps,
  | 'locale'
  | 'catalog'
  | 'reactionKey'
  | 'idleKey'
  | 'entranceKey'
  | 'workingKey'
  | 'workingCycles'
  | 'onReady'
  | 'onLoadingChange'
>;

export interface AgentAvatarNodeProps {
  readonly character: AvatarCharacter;
  readonly options: AgentAvatarOptions;
}

/** Bloom `AgentAvatar`: the character drawn by Bloom's renderer on every platform. */
export interface AgentAvatarView extends ViewModifiers<AgentAvatarView> {
  /** Its edge: an avatar rung or an app token; Bloom's 64 when none. */
  size(value: AvatarSizeToken): AgentAvatarView;
  /** `neutral` (default) or `sad`: a head shake, then a dejected idle until it changes. */
  mood(value: AgentMood): AgentAvatarView;
  /** Holds the settled pose. */
  paused(value: boolean): AgentAvatarView;
  /** Answers the pointer and touches (its gaze follows them). */
  interactive(value?: boolean): AgentAvatarView;
  /** A cached still instead of a live renderer: for a picker's thumbnails. */
  portrait(value?: boolean): AgentAvatarView;
}

/**
 * Bloom `AgentAvatar`: `character` is what it is (`{ preset: 'blue_beret' }` is
 * a complete one). `.label()` names it.
 */
export function AgentAvatar(
  character: AvatarCharacter,
  options: AgentAvatarOptions = {},
): AgentAvatarView {
  return new Node('agentAvatar', { character, options } satisfies AgentAvatarNodeProps, []);
}

export interface AgentAvatarSelectionNodeProps {
  readonly character: AvatarCharacter;
  readonly isOn: Binding<boolean>;
  readonly label: string | undefined;
}

/**
 * Bloom's selection avatar, as a sidebar row draws it: the character, alive, until the row is being
 * selected (or, with a pointer, hovered); then the character's silhouette, grey, and in `primary` with a
 * tick once it is on. One box, one checkbox: the mark is the checkbox's indicator.
 */
export interface AgentAvatarSelectionView extends ViewModifiers<AgentAvatarSelectionView> {
  /** Its edge: an avatar rung or an app token; 36 when none. */
  size(value: AvatarSizeToken): AgentAvatarSelectionView;
  /** The list is in selection mode: every avatar shows its mark, selected or not. */
  selecting(value?: boolean): AgentAvatarSelectionView;
  /** With a pointer, hovering the avatar shows its mark (the web; a touch screen has no hover). */
  revealOnHover(value?: boolean): AgentAvatarSelectionView;
  /** Runs with the new state when a press turns it on or off (the binding is set first). */
  onToggle(value: ((selected: boolean) => void) | undefined): AgentAvatarSelectionView;
}

/**
 * `AgentAvatarSelection({ preset: "purple_heart", color: "pink" }, $selected, "Select Mira")`: the
 * character that is also a checkbox. `label` names the checkbox for assistive technology.
 */
export function AgentAvatarSelection(
  character: AvatarCharacter,
  isOn: Binding<boolean>,
  label?: string,
): AgentAvatarSelectionView {
  return new Node(
    'agentAvatarSelection',
    { character, isOn, label } satisfies AgentAvatarSelectionNodeProps,
    [],
  );
}

const SELECTION_SIZE = 36;

const selection: ControlRenderer = (d) => {
  const { character, isOn, label } = d.node.props as AgentAvatarSelectionNodeProps;
  const token = d.own('size')?.value as AvatarSizeToken | undefined;
  const size = token === undefined ? SELECTION_SIZE : resolveAvatarSize(token);
  const selecting = d.own('selecting')?.value === true;
  const toggle = d.own('onToggle')?.value as ((selected: boolean) => void) | undefined;
  const shown = isOn[0] || selecting;
  return d.component(View, {
    key: d.key,
    style: { width: size, height: size },
    children: shown
      ? d.component(BloomCheckbox, {
          checked: isOn[0],
          onCheckedChange: (next: boolean) => {
            isOn[1](next);
            toggle?.(next);
          },
          accessibilityLabel: label ?? d.label,
          renderIndicator: ({ checked }: { checked: boolean }) =>
            d.component(BloomAgentAvatarSelection, { character, size, checked }),
          testID: d.testID,
        })
      : d.component(BloomAgentAvatar, { character, size, label: d.label, testID: d.testID }),
  });
};

const AGENT_AVATARS: Record<AgentAvatarKind, ControlRenderer> = {
  agentAvatarSelection: selection,
  agentAvatar: product(BloomAgentAvatar, {
    own: (d) => {
      const size = d.own('size')?.value as AvatarSizeToken | undefined;
      return {
        size: size === undefined ? undefined : resolveAvatarSize(size),
        mood: d.own('mood')?.value,
        paused: d.own('paused')?.value,
        interactive: d.own('interactive')?.value,
        portrait: d.own('portrait')?.value,
      };
    },
  }),
};
defineControls(AGENT_AVATARS);
