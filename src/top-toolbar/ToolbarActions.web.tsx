import { ScrollArea } from '../layout/ScrollArea.web';
import { Button } from '../button/index.web';
import * as Menu from '../dropdown-menu/index.web';
import { createToolbarActions } from './ToolbarActionsBase';
export const ToolbarActions = createToolbarActions({
  ScrollArea,
  Button,
  ...Menu,
});
