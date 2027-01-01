/**
 * A section's title starts where its rows' content does: the glyph, the avatar or, for a
 * title-only row, the label. Alia's "Chats" and Gemies' "Your gemies" stood 8 to the start of
 * their rows, because the title had no inset of its own and the rows carry theirs.
 */
import { render } from '@testing-library/react-native';
import { StyleSheet, View } from 'react-native';
import { Sidebar, SidebarSection, type SidebarTree } from '../sidebar';
import { TREE_INSET } from '../sidebar/SidebarSection';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const avatar = <></>;

const TREE: SidebarTree[] = [
  {
    key: 'agents',
    label: 'Your gemies',
    items: [{ key: 'lumi', label: 'Lumi', description: 'Last line', leading: avatar }],
  },
  { key: 'chats', label: 'Chats', items: [{ key: 'c1', label: 'Launch plan', meta: '2h' }] },
  {
    key: 'projects',
    label: 'Projects',
    actions: <></>,
    items: [{ key: 'p1', label: 'Site', items: [{ key: 'p1c', label: 'Hero copy' }] }],
  },
];

type Node = { props: { style?: unknown } };
const start = (node: Node) => {
  const style = StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
  return Number(style?.paddingInlineStart ?? style?.paddingHorizontal ?? 0);
};

it.each([
  { section: 'agents', row: 'lumi', name: 'Lumi, Last line' },
  { section: 'chats', row: 'c1', name: 'Launch plan, 2h' },
  { section: 'projects', row: 'p1', name: 'Site' },
])("the $section title starts at its rows' content edge", ({ section, row, name }) => {
  const view = render(
    <BloomThemeProvider mode="light">
      <Sidebar items={[]} tree={TREE} showSearch={false} showThemeToggle={false} />
    </BloomThemeProvider>,
  );
  const label = view.getByTestId(`sidebar-tree-label-${section}`) as unknown as Node;
  // Disclosure is the first content for a branch; a leaf starts at List's shared content edge.
  const line = view.getByTestId(`sidebar-tree-row-${row}`) as unknown as Node;
  expect(view.getByLabelText(name)).toBeTruthy();
  const content = view.getByTestId(`sidebar-tree-item-${row}`).findAll((node) => {
    const style = StyleSheet.flatten(node.props.style);
    return style?.paddingHorizontal != null;
  })[0]!;
  const disclosure = view.queryByTestId(`sidebar-tree-disclosure-${row}`);
  expect(start(label)).toBe(TREE_INSET);
  expect(start(line) + (disclosure ? 0 : start(content))).toBe(TREE_INSET);
});

it.each(['sm', 'md', 'lg'] as const)(
  'uses the same heading, text style and spacing for custom and tree sections at size %s',
  (size) => {
    const view = render(
      <BloomThemeProvider mode="dark" colorPreset="teal">
        <Sidebar
          size={size}
          items={[]}
          tree={TREE}
          beforeTree={
            <SidebarSection title="Pinned" testID="custom-section" headingTestID="custom-heading">
              <View testID="custom-content" />
            </SidebarSection>
          }
          showSearch={false}
          showThemeToggle={false}
        />
      </BloomThemeProvider>,
    );

    const custom = view.getByText('Pinned');
    const agents = view.getByText('Your gemies');
    const chats = view.getByText('Chats');
    for (const title of [custom, agents, chats]) {
      expect(title.props.role).toBe('heading');
      expect(title.props['aria-level']).toBe(2);
      expect(StyleSheet.flatten(title.props.style)).toEqual(StyleSheet.flatten(agents.props.style));
    }
    expect(start(view.getByTestId('custom-heading'))).toBe(TREE_INSET);
    expect(StyleSheet.flatten(view.getByTestId('custom-section').props.style).gap).toBe(10);
    expect(StyleSheet.flatten(view.getByTestId('sidebar-section-agents').props.style).gap).toBe(10);
    expect(view.getByTestId('custom-content')).toBeTruthy();
  },
);
