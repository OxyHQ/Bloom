import type { ButtonProps } from '../button/types';

/** A download link or a browser command. The app supplies the available choices. */
export type GetTheAppAction = Pick<ButtonProps, 'leadingIcon' | 'disabled' | 'loading'> & {
  id: string;
  label: string;
} & (
    | { href: string; target?: ButtonProps['target']; onPress?: never }
    | { onPress: () => void; href?: never; target?: never }
  );

export interface GetTheAppQRProps {
  /** The app's public download URL. Encoded locally, never fetched. */
  link: string;
  /** Localized dialog title and accessible name of the button. */
  title: string;
  /** Short, localized instruction shown above the code. */
  label: string;
  /** Wait until the window can accommodate a desktop context column. */
  wideOnly?: boolean;
  /** In reading order below the enlarged code. The first action is primary. */
  actions?: readonly GetTheAppAction[];
  testID?: string;
}
