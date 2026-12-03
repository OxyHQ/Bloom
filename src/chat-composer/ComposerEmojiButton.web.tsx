import { Button } from '../button/index.web';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/index.web';
import { EmojiPicker } from './EmojiPicker.web';
import { createComposerEmojiButton } from './create-composer-emoji-button';

export const ComposerEmojiButton = createComposerEmojiButton({
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  EmojiPicker,
});
