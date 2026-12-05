import { Screen, useScreen } from '../../src/screen';
import { TopToolbar } from '../../src/top-toolbar';
import { VirtualList } from '../../src/list/index.web';
import { BottomBar } from '../../src/bottom-bar/index.web';
import { Fab } from '../../src/fab/index.web';
import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../src/typography';
import { List, ListItem } from '../../src/list';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AppShell } from '../../src/app-shell/index.web';
import { BloomScope } from '../../src/appearance';
import { Button } from '../../src/button/index.web';
import { TextFieldInput } from '../../src/text-field';
import { Dialog, useDialogControl } from '../../src/dialog/index.web';
import { useTheme } from '../../src/theme/use-theme';
import * as Icons from '../../src/icons';
import type { AppShellNavigationPlacement } from '../../src/app-shell/types';
import type { BloomSize } from '../../src/appearance/types';

interface Args {
  bottomActionBehavior: 'hide' | 'visible';
  sidebarSurface: 'card' | 'docked';
  count: number;
  size: BloomSize;
  placement: AppShellNavigationPlacement;
  action: boolean;
  scenario: 'feed' | 'form' | 'surfaces';
}
function SystemDemo({
  bottomActionBehavior,
  sidebarSurface,
  count,
  size,
  placement,
  action,
  scenario,
}: Args) {
  const [value, setValue] = useState('home');
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const { colors } = useTheme();
  const dialog = useDialogControl();
  const sheet = useDialogControl();
  return (
    <BloomScope size={size}>
      <View
        style={{
          width: '100%',
          maxWidth: '100%',
          flex: 1,
          minHeight: 0,
          alignSelf: 'center',
          backgroundColor: colors.background,
        }}
      >
        <AppShell
          bottomActionBehavior={bottomActionBehavior}
          testID="system-shell"
          sidebar={{ surface: sidebarSurface }}
          topToolbar={
            <TopToolbar
              title={scenario === 'form' ? 'Profile' : 'Community'}
              onBack={() => setValue('home')}
              actions={
                <Button.Group accessibilityLabel="Page actions">
                  <Button
                    iconOnly
                    leadingIcon={Icons.RiSearchLine}
                    accessibilityLabel="Search"
                    onPress={() => setValue('search')}
                  />
                  <Button
                    iconOnly
                    leadingIcon={Icons.RiMore2Line}
                    accessibilityLabel="More"
                    onPress={() => dialog.open()}
                  />
                </Button.Group>
              }
            />
          }
          title={scenario === 'form' ? 'Profile' : 'Community'}
          navigationPlacement={placement}
          navigation={[
            { value: 'home', label: 'Home', icon: <Icons.RiHomeLine /> },
            { value: 'search', label: 'Explore', icon: <Icons.RiSearchLine /> },
            { value: 'profile', label: 'Profile', icon: <Icons.RiUserLine /> },
          ]}
          value={value}
          onValueChange={setValue}
          primaryAction={
            action
              ? {
                  icon: Icons.RiAddLine,
                  tone: 'action',
                  accessibilityLabel: 'Create post',
                  onPress: () => dialog.open(),
                }
              : undefined
          }
        >
          {scenario === 'form' ? (
            <View style={{ gap: 16, maxWidth: 560 }}>
              <Text style={{ color: colors.text }}>
                Shared sizes, semantic colors and action states
              </Text>
              <TextFieldInput
                label="Display name"
                value={name}
                onValueChange={setName}
                invalid={saved && !name.trim()}
              />
              {saved && !name.trim() && (
                <Text style={{ color: colors.error }}>Enter a display name.</Text>
              )}
              <Button tone="action" onPress={() => setSaved(true)}>
                Save profile
              </Button>
              <Button disabled tone="neutral" appearance="subtle">
                Unavailable action
              </Button>
              <Button tone="action" loading>
                Saving preview
              </Button>
            </View>
          ) : (
            <>
              {scenario === 'surfaces' && (
                <View style={{ gap: 12 }}>
                  <Button tone="neutral" appearance="subtle" onPress={() => dialog.open()}>
                    Open dialog
                  </Button>
                  <Button tone="neutral" appearance="subtle" onPress={() => sheet.open()}>
                    Open sheet
                  </Button>
                </View>
              )}
              {count === 0 && (
                <Text style={{ color: colors.textSecondary }}>
                  No posts yet. Create the first one.
                </Text>
              )}
              <List
                items={Array.from({ length: count }, (_, i) => ({
                  id: String(i),
                  title: ['A place for new ideas', 'Made with care', 'A small everyday discovery'][
                    i % 3
                  ],
                  supporting: `Post ${i + 1} · Scroll to check coordinated top toolbar and navigation motion.`,
                  onPress: () => dialog.open(),
                }))}
              />
            </>
          )}
        </AppShell>
        <Dialog
          control={dialog}
          title="Create something"
          description="The screen remains behind this independent surface."
          actions={[{ label: 'Done' }]}
        />
        <Dialog
          control={sheet}
          placement="bottom"
          title="Screen actions"
          description="A sheet owns its geometry while the underlying screen preserves its offset."
          actions={[{ label: 'Done' }]}
        />
      </View>
    </BloomScope>
  );
}
const meta: Meta<typeof SystemDemo> = {
  id: 'templates-coherent-system',
  title: 'Templates/Coherent System',
  component: SystemDemo,
  parameters: { layout: 'fullscreen' },
  args: {
    bottomActionBehavior: 'hide',
    sidebarSurface: 'card',
    count: 12,
    size: 'md',
    placement: 'auto',
    action: true,
    scenario: 'feed',
  },
  argTypes: {
    bottomActionBehavior: { control: 'select', options: ['hide', 'visible'] },
    sidebarSurface: { control: 'select', options: ['card', 'docked'] },
    count: { control: { type: 'range', min: 0, max: 40, step: 1 } },
    size: { control: 'select', options: ['xs', 'sm', 'md', 'lg'] },
    placement: { control: 'select', options: ['auto', 'bottom', 'rail', 'sidebar'] },
    action: { control: 'boolean' },
    scenario: { control: 'select', options: ['feed', 'form', 'surfaces'] },
  },
};
export default meta;
type Story = StoryObj<typeof SystemDemo>;
export const Feed: Story = {};
export const Form: Story = {
  args: { scenario: 'form', count: 0 },
  argTypes: { count: { table: { disable: true } }, scenario: { table: { disable: true } } },
};
export const Docked: Story = { args: { sidebarSurface: 'docked' } };
export const Surfaces: Story = { args: { scenario: 'surfaces' } };

function DocumentNavigation({
  action,
  bottomActionBehavior,
}: Pick<Args, 'action' | 'bottomActionBehavior'>) {
  const { collapseProgress } = useScreen();
  const [value, onValueChange] = useState('home');
  return (
    <BottomBar
      testID="document-navigation"
      items={[
        { name: 'home', label: 'Home and updates', icon: <Icons.RiHomeLine /> },
        { name: 'search', label: 'Discover communities', icon: <Icons.RiSearchLine /> },
        { name: 'profile', label: 'Personal profile', icon: <Icons.RiUserLine /> },
      ]}
      value={value}
      onValueChange={onValueChange}
      minimizeProgress={collapseProgress}
      actionBehavior={bottomActionBehavior}
      action={
        action ? (
          <Fab
            tone="neutral"
            appearance="subtle"
            icon={Icons.RiArrowUpLine}
            accessibilityLabel="Back to top"
            onPress={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          />
        ) : undefined
      }
    />
  );
}
function DocumentListDemo({ count, size, action, bottomActionBehavior }: Args) {
  return (
    <BloomScope size={size}>
      <View style={{ width: '100%', maxWidth: '100%', alignSelf: 'center' }}>
        <Screen
          documentScroll
          topToolbar={
            <TopToolbar
              title="Document list"
              onBack={() => window.scrollTo(0, 0)}
              actions={
                <Button.Group accessibilityLabel="List actions">
                  <Button
                    iconOnly
                    leadingIcon={Icons.RiSearchLine}
                    accessibilityLabel="Jump to middle"
                    onPress={() => window.scrollTo({ top: count * 50, behavior: 'smooth' })}
                  />
                </Button.Group>
              }
            />
          }
          bottomBar={
            <DocumentNavigation action={action} bottomActionBehavior={bottomActionBehavior} />
          }
        >
          <VirtualList
            screen={{}}
            data={Array.from({ length: count }, (_, i) => i)}
            estimatedItemSize={100}
            keyExtractor={(item) => String(item)}
            renderItem={({ item }) => (
              <ListItem
                testID={`document-row-${item}`}
                title={`Document row ${item + 1}`}
                style={{ minHeight: 100 }}
              />
            )}
          />
        </Screen>
      </View>
    </BloomScope>
  );
}
export const ExternalList: Story = {
  parameters: { bloomScroll: 'document' },
  args: { count: 40 },
  argTypes: {
    scenario: { table: { disable: true } },
    sidebarSurface: { table: { disable: true } },
    placement: { table: { disable: true } },
  },
  render: (args) => <DocumentListDemo {...args} />,
};
