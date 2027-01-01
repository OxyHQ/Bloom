import { useState } from 'react';
import type { Button as PlatformButton } from '../button';
import { OxyEmotionHappy } from '../icons/oxy/OxyEmotionHappy';
import { useMessages } from '../locale/messages';
import type {
  Popover as PlatformPopover,
  PopoverContent as PlatformContent,
  PopoverTrigger as PlatformTrigger,
} from '../popover';
import type { EmojiPicker as PlatformPicker } from './EmojiPicker';
import { CHAT_COMPOSER_MESSAGES } from './messages';
import type { ComposerEmojiButtonProps } from './types';

export function createComposerEmojiButton({
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  EmojiPicker,
}: {
  Button: typeof PlatformButton;
  Popover: typeof PlatformPopover;
  PopoverContent: typeof PlatformContent;
  PopoverTrigger: typeof PlatformTrigger;
  EmojiPicker: typeof PlatformPicker;
}) {
  return function ComposerEmojiButton({
    groups,
    onSelectEmoji,
    closeOnSelect = true,
    label,
    placeholder,
    emptyText,
    disabled,
    testID,
  }: ComposerEmojiButtonProps) {
    const [open, setOpen] = useState(false);
    const { messages } = useMessages(CHAT_COMPOSER_MESSAGES);
    const name = label ?? messages.emojiPicker;
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild label={name}>
          <Button
            accessibilityLabel={name}
            testID={testID}
            iconOnly
            appearance="plain"
            tone="neutral"
            size="sm"
            icon={OxyEmotionHappy}
            iconSize={20}
            disabled={disabled}
          />
        </PopoverTrigger>
        {open ? (
          <PopoverContent align="end" side="top" label={name} minWidth={272} maxWidth={352}>
            <EmojiPicker
              embedded
              height={208}
              columns="auto"
              groups={groups}
              labels={{
                ...(placeholder === undefined ? {} : { search: placeholder }),
                ...(emptyText === undefined ? {} : { empty: emptyText }),
              }}
              testID={testID ? `${testID}-picker` : undefined}
              onEscape={() => setOpen(false)}
              onSelectEmoji={(emoji) => {
                if (closeOnSelect) {
                  setOpen(false);
                  onSelectEmoji(emoji);
                } else {
                  onSelectEmoji(emoji, { focus: false });
                }
              }}
            />
          </PopoverContent>
        ) : null}
      </Popover>
    );
  };
}
