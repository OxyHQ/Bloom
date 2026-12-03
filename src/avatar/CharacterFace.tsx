import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { AGENT_AVATAR_MESSAGES } from '../agent-avatar/messages';
import { avatarCharacterOf, type ResolvedAvatarCharacter } from '../agent-avatar/character';
import type { ImageSource } from '../shapes';
import type { VectorHalo } from '../agent-avatar/vector-halo';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { useMessages } from '../locale/messages';
import type { AvatarMotion } from './types';

/**
 * The renderer and its geometry code load on first use, so an app's first paint carries none
 * of it. The reserved box stays empty until the character has a frame to show.
 */
const AgentAvatar = lazy(() =>
  import('../agent-avatar/AgentAvatar').then((module) => ({ default: module.AgentAvatar })),
);

/** Visible characters animate at every size; explicit never and reduced motion win. */
export function characterIsLive({
  motion = 'auto',
  reduced,
}: {
  motion?: AvatarMotion;
  size: number;
  working: boolean;
  reduced: boolean;
}): boolean {
  if (reduced || motion === 'never') return false;
  return true;
}

export interface CharacterFaceProps {
  character: ResolvedAvatarCharacter;
  /** @deprecated Saved raster portraits are ignored; the character recipe supplies its SVG. */
  still?: ImageSource;
  size: number;
  motion?: AvatarMotion;
  activity?: 'idle' | 'working';
  workingKey?: number;
  reactionKey?: number;
  /**
   * The avatar's `alt`: `""` makes the face decorative, any other value is its
   * accessible name. When absent, the face is named after {@link name}, then
   * "Agent avatar".
   */
  alt?: string;
  /** The account's display name or handle, when it has one. */
  name?: string;
  /** A gap cut around the silhouette, drawn with the character so it follows every pose. */
  halo?: VectorHalo;
}

/** Visible characters share the live SVG engine; explicit stills reuse cached portraits. */
export function CharacterFace({
  character,
  still: _provided,
  size,
  motion,
  activity,
  workingKey,
  reactionKey,
  alt,
  name,
  halo,
}: CharacterFaceProps) {
  // Read here, not in `Avatar`: only an account with a character mounts this,
  // so every other avatar skips the locale lookup (one context read and one
  // hook per avatar, on every feed row that draws one).
  const { messages } = useMessages(AGENT_AVATAR_MESSAGES);
  const label = alt !== undefined ? alt : (name ?? messages.label);
  const reduced = usePrefersReducedMotion();
  const working = activity === 'working';
  const live = characterIsLive({ motion, size, working, reduced });
  const [ready, setReady] = useState(false);
  const [episodes, setEpisodes] = useState(0);
  useEffect(() => {
    if (!live) setReady(false);
  }, [live]);
  // `AgentAvatar` starts an episode when its key CHANGES, and a character that mounts working
  // has no earlier key: the first episode begins once its first frame is up.
  useEffect(() => {
    if (live && ready && working) setEpisodes((count) => count + 1);
  }, [live, ready, working]);
  // `AgentAvatar` resolves what it is handed, and a resolved character keeps its paint under
  // `paint`, where resolving again does not look: handed as is, every live character wore its
  // preset's paint (Alia, orchid, went blue). Written back as a character, it resolves to itself.
  const written = useMemo(() => avatarCharacterOf(character), [character]);

  return (
    <View style={{ width: size, height: size }}>
      <Suspense fallback={null}>
        <AgentAvatar
          character={written}
          size={size}
          halo={halo}
          portrait={!live}
          paused={!live}
          workingKey={live ? (workingKey ?? (episodes > 0 ? episodes : undefined)) : undefined}
          reactionKey={live ? reactionKey : undefined}
          accessibilityLabel={label}
          onReady={live ? () => setReady(true) : undefined}
        />
      </Suspense>
    </View>
  );
}
