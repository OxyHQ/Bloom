import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuCheckboxItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { getNativeLens } from '../floating/lens/native-lens';
import { ReactionPicker } from './ReactionPicker';
import { createMessageContextMenu } from './create-message-context-menu';

export const MessageContextMenu = createMessageContextMenu({
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  ReactionPicker,
  renderNativeReactions({ emojis, label, moreLabel, selected, choose, more }) {
    if (!getNativeLens()) return undefined;
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>{label}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {emojis.map((emoji) => (
            <DropdownMenuCheckboxItem
              key={emoji}
              checked={selected === emoji}
              onCheckedChange={() => choose?.(emoji)}
            >
              {emoji}
            </DropdownMenuCheckboxItem>
          ))}
          {more ? <DropdownMenuItem onPress={more}>{moreLabel}</DropdownMenuItem> : null}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  },
});
