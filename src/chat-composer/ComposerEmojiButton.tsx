import { Button } from '../button';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { EmojiPicker } from './EmojiPicker';
import { createComposerEmojiButton } from './create-composer-emoji-button';

export const ComposerEmojiButton = createComposerEmojiButton({
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  EmojiPicker,
});
