/**
 * Every floating (glass) control is one size: Bloom's floating size, decided by the control and never by
 * its caller. A Button or Button.Group on the lens, said by its prop or by its region, is that size
 * whatever `size` it is given, and so is every member of such a group. Under a finger (native, here) the
 * size is 44. Elsewhere `size` holds. (On a Pixel 8a, Mention's home menu toggle said `size="md"` and sat
 * at 36 beside 44pt glass.)
 *
 * A group or a follow toggle that names no material takes its region's: in a page's content it is not
 * floating. Bloom 23.1 to 23.10 put both on the lens by default, so Mention's profile actions
 * (Insights + Settings) and every Who to follow row's Follow were 44 beside a 36 Edit profile, on the
 * desktop web too.
 */
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { BloomScope } from '../appearance';
import { Button } from '../button';
import { BUTTON_GEOMETRY } from '../button/shared';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import { FollowButton } from '../media-header/MediaActionBar';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const heightOf = (screen: ReturnType<typeof render>, testID: string) =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style)?.height;

it('a floating region’s Button is 44 whatever size its caller says', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <LensMaterialProvider value="lens">
        <Button size="sm" testID="floating">
          Menu
        </Button>
      </LensMaterialProvider>
      <Button size="sm" testID="content">
        Menu
      </Button>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'floating')).toBe(BUTTON_GEOMETRY.lg.height);
  expect(BUTTON_GEOMETRY.lg.height).toBe(44);
  expect(heightOf(screen, 'content')).toBe(BUTTON_GEOMETRY.sm.height);
});

it('a Button on the lens by its own prop is 44', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <Button material="lens" size="xs" testID="lens">
        Share
      </Button>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'lens')).toBe(44);
});

it('a floating group and every member are 44, whatever size the group or a member says', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <LensMaterialProvider value="lens">
        <Button.Group size="sm">
          <Button size="xs" testID="member-a">
            Share
          </Button>
          <Button testID="member-b">More</Button>
        </Button.Group>
      </LensMaterialProvider>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'member-a')).toBe(44);
  expect(heightOf(screen, 'member-b')).toBe(44);
});

it('a group in a page’s content keeps its scope’s size, as the buttons beside it do', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <Button appearance="subtle" tone="neutral" testID="edit-profile">
        Edit profile
      </Button>
      <Button.Group>
        <Button iconOnly accessibilityLabel="Insights" testID="insights" />
        <Button iconOnly accessibilityLabel="Settings" testID="settings" />
      </Button.Group>
      <BloomScope size="sm">
        <Button.Group>
          <Button testID="scoped">Poke</Button>
        </Button.Group>
      </BloomScope>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'edit-profile')).toBe(BUTTON_GEOMETRY.md.height);
  expect(heightOf(screen, 'insights')).toBe(BUTTON_GEOMETRY.md.height);
  expect(heightOf(screen, 'settings')).toBe(BUTTON_GEOMETRY.md.height);
  expect(heightOf(screen, 'scoped')).toBe(BUTTON_GEOMETRY.sm.height);
});

it('a group on the lens by its own prop floats in content too', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <Button.Group material="lens" size="sm">
        <Button testID="member">Share</Button>
      </Button.Group>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'member')).toBe(44);
});

it('a follow toggle in a list is a button of the content, at the size it is given', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <FollowButton following={false} onFollowChange={() => {}} size="md" testID="follow" />
      <FollowButton following={false} onFollowChange={() => {}} testID="follow-default" />
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'follow')).toBe(BUTTON_GEOMETRY.md.height);
  // Its own default stays Bloom 22's `sm`.
  expect(heightOf(screen, 'follow-default')).toBe(BUTTON_GEOMETRY.sm.height);
});

it('a follow toggle in a floating region floats: 44 under a finger', () => {
  const screen = render(
    <BloomThemeProvider mode="light">
      <LensMaterialProvider value="lens">
        <FollowButton following={false} onFollowChange={() => {}} size="sm" testID="follow" />
      </LensMaterialProvider>
    </BloomThemeProvider>,
  );
  expect(heightOf(screen, 'follow')).toBe(44);
});
