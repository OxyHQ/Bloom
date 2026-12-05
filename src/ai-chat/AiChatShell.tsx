import type { AppShellPanelLayout } from '../app-shell/panel-layout-types';
import type { AppShellSidebarProps } from '../app-shell/types';
import type { SidebarProps } from '../sidebar/types';
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useAppShell, useAppShellPanel, type AppShellContextValue } from '../app-shell/hooks';
import { Button } from '../button';
import { TopToolbar } from '../top-toolbar/TopToolbar';
import { RiCodeSLine } from '../icons/remix/RiCodeSLine';
import { RiMenuLine } from '../icons/remix/RiMenuLine';
import { useControllableState } from '../hooks/use-controllable-state';
import { useMessages } from '../locale/messages';
import { useCommonMessages } from '../locale/common-messages';
import { useCssSafeAreaInsets, NO_SAFE_AREA_INSETS } from '../hooks/use-css-safe-area-insets';
import { SafeAreaConsumedContext, useContentSafeAreaInsets } from '../layout/safe-area-ownership';
import { BottomBarSlotContext } from '../layout/bottom-bar-slot';
import { AI_CHAT_MESSAGES } from './messages';
import {
  AiChatShellActionsContext,
  AiChatShellContext,
  useAiChatPlatform,
  useAiChatShell,
  type AiChatShellState,
} from './context';
import type { AiChatTopToolbarProps, AiChatMobileTopToolbarProps, AiChatShellProps } from './types';

/** Drawer controls use the same floating islands as every Bloom top toolbar. */
function ShellNavButton({ shell }: { shell: AiChatShellState }) {
  if (!shell.navCollapsed || !shell.hasNav) return null;
  return (
    <Button.Group>
      <Button
        iconOnly
        leadingIcon={RiMenuLine}
        accessibilityLabel={shell.labels.openNavigation}
        onPress={shell.openNav}
      />
    </Button.Group>
  );
}

function ShellPanelButton({ shell }: { shell: AiChatShellState }) {
  if (!shell.hasPanel) return null;
  return (
    <Button.Group>
      <Button
        iconOnly
        leadingIcon={shell.panelIcon}
        accessibilityLabel={shell.labels.openPanel(shell.panelLabel)}
        onPress={shell.openPanel}
      />
    </Button.Group>
  );
}

/** The compact shell's TopToolbar, driven by the container's measured chrome. */
export function AiChatMobileTopToolbar({ title, style, testID }: AiChatMobileTopToolbarProps) {
  const shell = useAiChatShell();
  if (!shell || !shell.compact) return null;
  return (
    <TopToolbar
      testID={testID}
      title={title}
      leading={<ShellNavButton shell={shell} />}
      actions={<ShellPanelButton shell={shell} />}
      sticky={false}
      safeArea={false}
      scrim="none"
      style={style}
    />
  );
}

/** A centered identity that sets its own top toolbar height, with the shell's drawer islands. */
export function AiChatTopToolbar({ children, style, testID }: AiChatTopToolbarProps) {
  const shell = useAiChatShell();
  return (
    <TopToolbar
      testID={testID}
      title={children}
      titleAlign="center"
      leading={shell?.compact ? <ShellNavButton shell={shell} /> : undefined}
      actions={shell?.compact ? <ShellPanelButton shell={shell} /> : undefined}
      sticky={false}
      safeArea={false}
      scrim="none"
      style={style}
    />
  );
}

/** Domain adapter to AppShell's panel descriptors; all layout and resizing belongs to AppShell. */
export function AiChatShellBase({
  sidebar,
  sidebarWidth = 260,
  frameInset,
  sidebarCollapsed: sidebarCollapsedProp,
  collapsedSidebarWidth,
  sidebarSurface = 'plain',
  sidebarScrollbarSide,
  mobileSidebar,
  bottomBar,
  children,
  panel,
  panelLabel: panelLabelProp,
  panelIcon = RiCodeSLine,
  defaultPanelWidth = 410,
  panelResizable = true,
  minPanelWidth = 320,
  panelFloatingBelow = 'xl',
  maxPanelWidth = 560,
  navOpen: navOpenProp,
  onNavOpenChange,
  panelOpen: panelOpenProp,
  onPanelOpenChange,
  background,
  surface = true,
  safeArea = false,
  scroll = 'container',
  labels,
  style,
  testID = 'ai-chat-shell',
}: AiChatShellProps) {
  const { AppShell } = useAiChatPlatform();
  const { messages } = useMessages(AI_CHAT_MESSAGES);
  const common = useCommonMessages();
  const l = useMemo(
    () => ({ ...messages.shell, resize: common.resizePanels, ...labels }),
    [messages, common, labels],
  );
  const panelLabel = panelLabelProp ?? messages.code;
  /**
   * A sidebar that is a FUNCTION receives the shell's resolved props, so the shell can own the
   * collapse (its control, the track's width, the motion). A node cannot take them: it is drawn
   * as it is, so the track must never collapse under it and stays expanded.
   */
  const ownsCollapse = typeof sidebar === 'function';
  const sidebarCollapsed = sidebarCollapsedProp ?? false;
  const renderSidebar = useCallback(
    (props: SidebarProps): ReactNode => (typeof sidebar === 'function' ? sidebar(props) : sidebar),
    [sidebar],
  );
  const [navOpen, setNavOpen] = useControllableState({
    value: navOpenProp,
    defaultValue: false,
    onChange: onNavOpenChange,
  });
  const [panelOpen, setPanelOpen] = useControllableState({
    value: panelOpenProp,
    defaultValue: false,
    onChange: onPanelOpenChange,
  });
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const reportVisibility = useCallback((id: string, value: boolean) => {
    setVisible((current) => (current[id] === value ? current : { ...current, [id]: value }));
  }, []);
  const insets = useCssSafeAreaInsets(useContext(SafeAreaInsetsContext) ?? NO_SAFE_AREA_INSETS);
  const topToolbarSafeArea = safeArea === 'topToolbar' && Platform.OS !== 'web';
  const ownsTop = (safeArea === true || safeArea === 'top') && Platform.OS !== 'web';
  const ownsAll = safeArea === true && Platform.OS !== 'web';
  const inheritedInsets = useContext(SafeAreaConsumedContext);
  const remainingInsets = useContentSafeAreaInsets();
  const consumedInsets = useMemo(
    () => (ownsAll ? insets : ownsTop ? { ...inheritedInsets, top: insets.top } : inheritedInsets),
    [ownsAll, ownsTop, insets, inheritedInsets],
  );
  const inheritedBottomInset = useContext(BottomBarSlotContext);
  const documentScroll = scroll === 'document' && Platform.OS === 'web';
  const hasNav = !!(sidebar || mobileSidebar);
  const navigation = useRef<AppShellContextValue | null>(null);
  const requestNavigation = useCallback(
    (next: boolean) => {
      const drawer = navigation.current;
      if (!drawer?.drawerAvailable) return setNavOpen(next);
      if (next) drawer.openDrawer();
      else drawer.closeDrawer();
    },
    [setNavOpen],
  );
  const openNav = useCallback(() => {
    setPanelOpen(false);
    requestNavigation(true);
  }, [requestNavigation, setPanelOpen]);
  const closeNav = useCallback(() => requestNavigation(false), [requestNavigation]);
  const openPanel = useCallback(() => {
    requestNavigation(false);
    setPanelOpen(true);
  }, [requestNavigation, setPanelOpen]);
  const actions = useMemo(() => ({ openNav, closeNav, openPanel }), [openNav, closeNav, openPanel]);
  const navPresented = hasNav && (!!visible.navigation || navOpen);
  const value = useMemo<AiChatShellState>(
    () => ({
      topToolbarSafeArea,
      compact: !visible.context,
      navCollapsed: !visible.navigation,
      hasNav,
      hasPanel: !!panel,
      navPresented,
      sidebarCollapsed,
      documentScroll,
      openNav,
      closeNav,
      openPanel,
      panelLabel,
      panelIcon,
      labels: { openNavigation: l.openNavigation, openPanel: l.openPanel },
    }),
    [
      visible,
      topToolbarSafeArea,
      hasNav,
      panel,
      sidebarCollapsed,
      documentScroll,
      openNav,
      closeNav,
      openPanel,
      navPresented,
      panelLabel,
      panelIcon,
      l,
    ],
  );
  // Navigation visibility changes independently from the panels and their content. Retain the
  // same descriptors so opening the drawer does not rebuild the conversation and its aside.
  const shellSidebar = useMemo<AppShellSidebarProps | undefined>(
    () =>
      hasNav
        ? {
            variant: 'panel',
            width: sidebarCollapsed ? (collapsedSidebarWidth ?? 80) : sidebarWidth,
            ...(ownsCollapse
              ? sidebarCollapsedProp === undefined
                ? {}
                : { collapsed: sidebarCollapsedProp }
              : { collapsed: false, collapseDisabled: true }),
            surface: sidebarSurface,
            alignTopToPanels: true,
            scrollbarSide: sidebarScrollbarSide,
            render: (props) => (
              <View style={[{ flex: 1, minHeight: 0, width: '100%' }, props.style]}>
                {props.mobile
                  ? (mobileSidebar ?? renderSidebar(props))
                  : (renderSidebar(props) ?? mobileSidebar)}
              </View>
            ),
          }
        : undefined,
    [
      hasNav,
      sidebarCollapsed,
      collapsedSidebarWidth,
      sidebarWidth,
      ownsCollapse,
      sidebarCollapsedProp,
      sidebarSurface,
      sidebarScrollbarSide,
      mobileSidebar,
      renderSidebar,
    ],
  );
  const panelLayout = useMemo<AppShellPanelLayout>(
    () => ({
      mode: 'split',
      flow: documentScroll ? 'document' : 'bounded',
      activePanel: panelOpen ? 'context' : 'conversation',
      panels: [
        {
          id: 'conversation',
          minWidth: 320,
          resizable: !!panel && panelResizable,
          appearance: surface ? undefined : 'plain',
          content: (
            <PanelPresence id="conversation" onVisibility={reportVisibility}>
              <ShellNavigationPresence
                navigation={navigation}
                hasNav={hasNav}
                onVisibility={reportVisibility}
              />
              {children}
            </PanelPresence>
          ),
        },
        {
          id: 'context',
          sticky: true,
          width: defaultPanelWidth,
          minWidth: minPanelWidth,
          maxWidth: maxPanelWidth,
          visible: !!panel,
          floating: {
            below: panelFloatingBelow,
            open: panelOpen,
            onOpenChange: setPanelOpen,
            label: panelLabel,
          },
          appearance: surface ? undefined : 'plain',
          resizeLabel: l.resize,
          content: (
            <PanelPresence id="context" onVisibility={reportVisibility}>
              {panel ? <ChatPanelContent render={panel} /> : null}
            </PanelPresence>
          ),
        },
      ],
    }),
    [
      documentScroll,
      panelOpen,
      panel,
      panelResizable,
      surface,
      reportVisibility,
      hasNav,
      children,
      defaultPanelWidth,
      minPanelWidth,
      maxPanelWidth,
      panelFloatingBelow,
      setPanelOpen,
      panelLabel,
      l.resize,
    ],
  );
  const shell = (
    <BottomBarSlotContext.Provider value={ownsAll ? insets.bottom : inheritedBottomInset}>
      <AiChatShellActionsContext.Provider value={actions}>
        <AiChatShellContext.Provider value={value}>
          <View
            style={[
              {
                flex: 1,
                minHeight: 0,
                width: '100%',
                position: 'relative',
                ...(ownsTop ? { paddingTop: remainingInsets.top } : {}),
                ...(ownsAll
                  ? {
                      paddingBottom: remainingInsets.bottom,
                      paddingLeft: remainingInsets.left,
                      paddingRight: remainingInsets.right,
                    }
                  : {}),
              },
              style,
            ]}
          >
            {background ? (
              <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
                {background}
              </View>
            ) : null}
            <AppShell
              testID={testID}
              variant="dashboard"
              frameInset={frameInset}
              topToolbar={null}
              contentMaxWidth="none"
              panels
              navFrom="lg"
              sidebar={shellSidebar}
              // Compact navigation waits beneath the conversation, which stays
              // mounted with its draft rather than being covered by a portal.
              drawer="reveal"
              drawerOpen={navOpen}
              onDrawerOpenChange={setNavOpen}
              scroll={documentScroll ? 'document' : 'fixed'}
              style={surface ? undefined : { backgroundColor: 'transparent' }}
              bottomBar={bottomBar}
              bottomBarVisibility="always"
              reserveBottomBarSpace={bottomBar == null}
              panelLayout={panelLayout}
            />
          </View>
        </AiChatShellContext.Provider>
      </AiChatShellActionsContext.Provider>
    </BottomBarSlotContext.Provider>
  );
  return (
    <SafeAreaConsumedContext.Provider value={consumedInsets}>
      {shell}
    </SafeAreaConsumedContext.Provider>
  );
}

function ShellNavigationPresence({
  navigation,
  hasNav,
  onVisibility,
}: {
  navigation: Ref<AppShellContextValue | null>;
  hasNav: boolean;
  onVisibility: (id: string, visible: boolean) => void;
}) {
  const shell = useAppShell();
  // Start a top toolbar press on the same UI-thread controller that handles swipes.
  // A controlled navOpen prop alone would start the reveal after React mounted the sidebar.
  useImperativeHandle(navigation, () => shell, [shell]);
  const visible = hasNav && !shell.drawerAvailable;
  useEffect(() => onVisibility('navigation', visible), [visible, onVisibility]);
  return null;
}
// The inspector factory may prepare its model. Invoke it only when the adaptive
// panel actually mounts inline or the reader opens its compact presentation.
function ChatPanelContent({ render }: { render: NonNullable<AiChatShellProps['panel']> }) {
  return render('100%');
}
function PanelPresence({
  id,
  onVisibility,
  children,
}: {
  id: string;
  onVisibility: (id: string, visible: boolean) => void;
  children: ReactNode;
}) {
  const { visible = true, presentation } = useAppShellPanel();
  const inlineVisible = visible && presentation !== 'floating';
  useEffect(() => {
    onVisibility(id, inlineVisible);
    return () => onVisibility(id, false);
  }, [id, inlineVisible, onVisibility]);
  return children;
}
