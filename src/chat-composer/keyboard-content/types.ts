/** An image inserted from the user's keyboard and copied to the app's private cache. */
export interface ComposerKeyboardImage {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}
export type KeyboardImageError = 'too-large' | 'unreadable';

export interface KeyboardImageProps {
  /** Identifies the draft when reusing an editor. Pending images from another draft are discarded. */
  keyboardImageScope?: string;
  /** Receive a keyboard image as a draft attachment. Unicode emoji use normal text editing. */
  onKeyboardImage?: (image: ComposerKeyboardImage) => void | Promise<void>;
  /** Reports a previously accepted image that could not be copied into the attachment cache. */
  onKeyboardImageError?: (reason: KeyboardImageError) => void;
}
