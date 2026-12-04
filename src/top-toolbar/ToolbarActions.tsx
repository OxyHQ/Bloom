import { ScrollArea } from '../layout/ScrollArea';
import { Button } from '../button';
import * as Menu from '../dropdown-menu';
import { createToolbarActions } from './ToolbarActionsBase';
export const ToolbarActions = createToolbarActions({
  ScrollArea,
  Button,
  ...Menu,
});
