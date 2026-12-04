import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from '../button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { LensCover } from './index';

const meta = {
  title: 'Components/Overlays/Lens',
  component: LensCover,
  args: { covered: false, fill: '#202124' },
} satisfies Meta<typeof LensCover>;
export default meta;

const onCreate = fn();
export const CreationMenu: StoryObj<typeof meta> = {
  render: (props) => (
    <LensCover {...props}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild lens="surface">
          <Button appearance="solid" tone="accent">
            Create
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onPress={onCreate}>New conversation</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </LensCover>
  ),
};
