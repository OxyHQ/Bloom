import { Fill } from '../shapes';
import type { Shape } from '../shapes';
import { useTheme } from '../theme/use-theme';
import { AvatarSelectionFrame } from './AvatarSelectionFrame';

export interface AvatarSelectionProps {
  /** The avatar's own display size and silhouette. */
  size: number;
  shape?: Shape;
  checked: boolean;
  disabled?: boolean;
  testID?: string;
}

/** Decorative selection paint for a portrait. The parent checkbox owns interaction and labels. */
export function AvatarSelection({ shape = 'circle', ...props }: AvatarSelectionProps) {
  const { colors } = useTheme();
  return (
    <AvatarSelectionFrame {...props}>
      <Fill
        shape={shape}
        size={props.size}
        color={props.checked ? colors.primary : colors.textSecondary}
      />
    </AvatarSelectionFrame>
  );
}
