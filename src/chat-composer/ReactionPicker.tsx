import { ScrollArea } from '../layout/ScrollArea';
import { Surface } from '../surface';
import { Button } from '../button';
import { Popover, PopoverContent, PopoverTrigger } from '../popover';
import { createReactionPicker } from './create-reaction-picker';

export const ReactionPicker = createReactionPicker({
  Surface,
  ScrollArea,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
});
