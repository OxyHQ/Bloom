import { ScrollArea } from '../layout/ScrollArea.web';
import { Surface } from '../surface/index.web';
import { Button } from '../button/index.web';
import { Popover, PopoverContent, PopoverTrigger } from '../popover/index.web';
import { createReactionPicker } from './create-reaction-picker';

export const ReactionPicker = createReactionPicker({
  Surface,
  ScrollArea,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
});
