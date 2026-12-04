import { useState } from 'react';
import type { Button as PlatformButton } from '../button';
import { RiEmotionLine } from '../icons/remix/RiEmotionLine';
import { useMessages } from '../locale/messages';
import type {
  Popover as PlatformPopover,
  PopoverContent as PlatformContent,
  PopoverTrigger as PlatformTrigger,
} from '../popover';
import type { EmojiPicker as PlatformPicker } from './EmojiPicker';
import { CHAT_COMPOSER_MESSAGES } from './messages';
import type { ComposerEmojiButtonProps, ComposerEmojiKeyboardTriggerProps } from './types';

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
  return function ComposerEmojiButton(
    props: ComposerEmojiButtonProps | ComposerEmojiKeyboardTriggerProps,
  ) {
    const [open, setOpen] = useState(false);
    const { messages } = useMessages(CHAT_COMPOSER_MESSAGES);
    const name = props.label ?? messages.emojiPicker;
    const system = 'onRequestKeyboard' in props;
    const trigger = (
      <Button
        accessibilityLabel={name}
        accessibilityHint={system ? props.accessibilityHint : undefined}
        onPress={system ? props.onRequestKeyboard : undefined}
        testID={props.testID}
        iconOnly
        appearance="plain"
        tone="neutral"
        size="sm"
        icon={RiEmotionLine}
        iconSize={20}
        disabled={props.disabled}
      />
    );
    if (system) return trigger;
    const { groups, onSelectEmoji, closeOnSelect = true, placeholder, emptyText, testID } = props;
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild label={name}>
          {trigger}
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
