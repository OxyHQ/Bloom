import { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { AvatarSelection, type AvatarSelectionProps } from '../avatar/AvatarSelection';
import { AvatarSelectionFrame } from '../avatar/AvatarSelectionFrame';
import { svgA11yProps } from '../styles/svg-a11y';
import { useTheme } from '../theme/use-theme';
import {
  type AvatarCharacter,
  type ResolvedAvatarCharacter,
  resolveAvatarCharacter,
} from './character';
import { useVectorPortrait } from './use-vector-portrait';
import { vectorSilhouettePath } from './vector-halo';
import type { VectorAssetLoader } from './vector-types';
import { avatarViewBox } from './vector-viewbox';

export interface AgentAvatarSelectionProps extends Omit<AvatarSelectionProps, 'shape'> {
  character: AvatarCharacter;
  catalog?: VectorAssetLoader;
}

/** Draws the agent's portrait silhouette, with a circle for Clippo's thin wire shape. */
export function AgentAvatarSelection({ character, catalog, ...props }: AgentAvatarSelectionProps) {
  const recipe = useMemo(() => resolveAvatarCharacter(character), [character]);
  if (recipe.shape === 'clippo') return <AvatarSelection {...props} shape="circle" />;
  return <SilhouetteSelection {...props} character={recipe} catalog={catalog} />;
}

function SilhouetteSelection({
  character,
  catalog,
  ...props
}: Omit<AgentAvatarSelectionProps, 'character'> & { character: ResolvedAvatarCharacter }) {
  const { colors } = useTheme();
  const frame = useVectorPortrait(character, catalog);
  const silhouette = useMemo(() => (frame ? vectorSilhouettePath(frame) : ''), [frame]);
  return (
    <AvatarSelectionFrame {...props} checked={props.checked && silhouette.length > 0}>
      {frame && silhouette ? (
        <Svg
          width={props.size}
          height={props.size}
          viewBox={avatarViewBox(frame.viewBox)}
          {...svgA11yProps()}
        >
          <Path
            d={silhouette}
            fill={props.checked ? colors.primary : colors.textSecondary}
            fillRule="nonzero"
          />
        </Svg>
      ) : null}
    </AvatarSelectionFrame>
  );
}
