import { Button } from '../button';
import { BottomSheet } from '../bottom-sheet';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { createAttachmentMenu } from './create-attachment-menu';

export const AttachmentMenu = createAttachmentMenu({
  BottomSheet,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
});
