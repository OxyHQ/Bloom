import { Text } from '../typography';
import React, { useState } from 'react';
import { View } from 'react-native';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Screen, ScreenScrollView } from './index';
import { Button } from '../button';
import { BottomToolbar } from '../bottom-toolbar';
import { TopToolbar } from '../top-toolbar';
import { AppShell, AppShellPanel } from '../app-shell';
import { VirtualList } from '../list';

const meta: Meta<typeof Screen> = {
  id: 'foundations-screen',
  title: 'Composition/Layout/Screen',
  component: Screen,
  parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj<typeof Screen>;
export const ContinuousContent: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <AppShell topToolbar={null} scroll="fixed" contentMaxWidth="none">
      <Screen topToolbar={<TopToolbar title="A continuous canvas" />}>
        <ScreenScrollView>
          {Array.from({ length: 24 }, (_, index) => (
            <View key={index} style={{ padding: 20 }}>
              <Text>Row {index + 1}</Text>
            </View>
          ))}
        </ScreenScrollView>
      </Screen>
    </AppShell>
  ),
};

export const Playground: StoryObj<typeof Screen> = {
  args: { active: true, contentClearance: 16 },
  parameters: { controls: { disable: false, include: ['active', 'contentClearance'] } },
  argTypes: {
    active: { control: 'boolean' },
    contentClearance: { control: { type: 'range', min: 0, max: 64 } },
  },
  render: function Playground(args) {
    return (
      <AppShell topToolbar={null} scroll="fixed" contentMaxWidth="none">
        <Screen {...args} topToolbar={<TopToolbar title="A continuous canvas" />}>
          <ScreenScrollView>
            {Array.from({ length: 20 }, (_, index) => (
              <View key={index} style={{ padding: 20 }}>
                <Text>Row {index + 1}</Text>
              </View>
            ))}
          </ScreenScrollView>
        </Screen>
      </AppShell>
    );
  },
};

/** A route paints the same surface as its shell and has one sticky top toolbar owner. */
export const DocumentPanel: Story = {
  parameters: { layout: 'fullscreen', bloomScroll: 'document', controls: { disable: true } },
  render: () => (
    <AppShell
      variant="feed"
      scroll="document"
      panels
      topToolbar={null}
      gutter={8}
      contentWidth={1100}
      testID="document-shell"
    >
      <AppShellPanel>
        <Screen
          documentScroll
          testID="document-route"
          topToolbar={<TopToolbar title="A continuous panel" testID="document-top-toolbar" />}
        >
          {Array.from({ length: 40 }, (_, index) => (
            <View key={index} style={{ padding: 24 }}>
              <Text>Row {index + 1}</Text>
            </View>
          ))}
        </Screen>
      </AppShellPanel>
    </AppShell>
  ),
};

/**
 * The page every app writes once for both platforms: the window scrolls it on
 * web, its own scroll view on native, and `onEndReached` pages it either way.
 */
export const DocumentScrollView: Story = {
  parameters: { layout: 'fullscreen', bloomScroll: 'document', controls: { disable: true } },
  render: function DocumentScrollView() {
    const [pages, setPages] = React.useState(1);
    return (
      <Screen
        documentScroll
        testID="document-page"
        topToolbar={<TopToolbar title={`Pages loaded: ${pages}`} testID="document-page-title" />}
      >
        <ScreenScrollView
          contentContainerStyle={{ padding: 16, gap: 16 }}
          onEndReached={() => setPages((count) => Math.min(count + 1, 5))}
          onEndReachedThreshold={0.5}
        >
          {Array.from({ length: pages * 20 }, (_, index) => (
            <View key={index} style={{ padding: 20 }} testID={`document-row-${index + 1}`}>
              <Text>Row {index + 1}</Text>
            </View>
          ))}
        </ScreenScrollView>
      </Screen>
    );
  },
};

/** One screen declaration survives document and bounded panel hosts. */
export const DeclarativeHost: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => {
    const [document, setDocument] = useState(false);
    return (
      <AppShell
        testID="declarative-shell"
        panelLayout={{
          flow: document ? 'document' : 'bounded',
          panels: [
            {
              id: 'conversation',
              toolbarActions: (
                <Button testID="declarative-toggle" onPress={() => setDocument((value) => !value)}>
                  Change host
                </Button>
              ),
              content: (
                <Screen
                  scroll="auto"
                  testID="declarative-screen"
                  topToolbar={<TopToolbar title="Conversation" />}
                  bottomBar={
                    <BottomToolbar
                      testID="declarative-bottom-toolbar"
                      actions={<Button>Reply</Button>}
                    />
                  }
                >
                  <ScreenScrollView testID="declarative-body">
                    <View testID="declarative-content" style={{ padding: 20, gap: 16 }}>
                      {Array.from({ length: 80 }, (_, index) => (
                        <Text key={index}>Message {index + 1}</Text>
                      ))}
                    </View>
                  </ScreenScrollView>
                </Screen>
              ),
            },
          ],
        }}
      />
    );
  },
};

/** The default route viewport follows the document or its bounded Deck column. */
export const DefaultRouteHost: Story = {
  parameters: { layout: 'fullscreen', controls: { disable: true } },
  render: function DefaultRouteHost() {
    const [deck, setDeck] = useState(false);
    const [list, setList] = useState(false);
    const rows = Array.from({ length: 50 }, (_, index) => `Default row ${index + 1}`);
    return (
      <AppShell
        testID="default-shell"
        variant="feed"
        gutter={8}
        panelLayout={{
          mode: deck ? 'deck' : 'split',
          flow: deck ? 'bounded' : 'document',
          panels: [
            {
              id: 'main',
              width: deck ? 390 : 620,
              content: (
                <Screen
                  testID="default-screen"
                  topToolbar={
                    <TopToolbar
                      title="Default route"
                      actions={
                        <>
                          <Button testID="default-toggle-host" onPress={() => setDeck(!deck)}>
                            Toggle host
                          </Button>
                          <Button testID="default-toggle-list" onPress={() => setList(!list)}>
                            Toggle list
                          </Button>
                        </>
                      }
                    />
                  }
                >
                  {list ? (
                    <VirtualList
                      testID="default-owner-list"
                      contentContainerStyle={{ paddingHorizontal: 16 }}
                      data={rows}
                      estimatedItemSize={56}
                      keyExtractor={(item) => item}
                      renderItem={({ item }) => (
                        <View testID="default-owner-row" style={{ height: 56 }}>
                          <Text>{item}</Text>
                        </View>
                      )}
                    />
                  ) : (
                    <ScreenScrollView>
                      {rows.map((row) => (
                        <View key={row} style={{ height: 56 }}>
                          <Text>{row}</Text>
                        </View>
                      ))}
                    </ScreenScrollView>
                  )}
                </Screen>
              ),
            },
          ],
        }}
      />
    );
  },
};
