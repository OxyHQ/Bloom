import { useMemo } from 'react';
import { resolveAvatarCharacter } from './character';
import { useMessages } from '../locale/messages';
import { VectorStaticPortrait } from './VectorStaticPortrait';
import { AGENT_AVATAR_MESSAGES } from './messages';
import type { AgentAvatarProps } from './types';
import { useVectorPortrait } from './use-vector-portrait';

export function VectorCharacterPortrait(props: AgentAvatarProps) {
  const { messages } = useMessages(AGENT_AVATAR_MESSAGES, props.locale);
  const recipe = useMemo(() => resolveAvatarCharacter(props.character), [props.character]);
  const frame = useVectorPortrait(recipe, props.catalog);
  return <VectorStaticPortrait {...props} label={props.label ?? messages.label} frame={frame} />;
}
