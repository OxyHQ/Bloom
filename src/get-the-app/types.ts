export interface GetTheAppQRProps {
  /** The app's public download URL. Encoded locally, never fetched. */
  link: string;
  /** Localized dialog title and accessible name of the button. */
  title: string;
  /** Short, localized instruction shown above the code. */
  label: string;
  /** Wait until the window can accommodate a desktop context column. */
  wideOnly?: boolean;
  testID?: string;
}
