import { Button } from '../button/index.web';
import { BottomSheet } from '../bottom-sheet/index.web';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/index.web';
import { createAttachmentMenu } from './create-attachment-menu';

export const AttachmentMenu = createAttachmentMenu({
  BottomSheet,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
});
