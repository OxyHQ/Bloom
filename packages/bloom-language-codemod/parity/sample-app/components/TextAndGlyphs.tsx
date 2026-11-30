// A Bloom Text's alignment and selection, a Button's icon and a bare glyph, as Allo writes them.
import { Button } from '@oxy.so/bloom/button';
import { RiAddLine } from '@oxy.so/bloom/icons/RiAddLine';
import { RiArrowRightSLine } from '@oxy.so/bloom/icons/RiArrowRightSLine';
import { RiGroupFill } from '@oxy.so/bloom/icons/RiGroupFill';
import { RiMore2Line } from '@oxy.so/bloom/icons/RiMore2Line';
import { Loading } from '@oxy.so/bloom/loading';
import { Text } from '@oxy.so/bloom/typography';
import { StyleSheet, View } from 'react-native';

export function CenteredTitle() {
  return (
    <Text variant="title-1-semibold" style={styles.centered}>
      Welcome
    </Text>
  );
}

export function FingerprintWord() {
  return (
    <Text variant="body-regular" selectable>
      falcon
    </Text>
  );
}

export function AddOption({ onAdd }: { onAdd: () => void }) {
  return (
    <Button icon={RiAddLine} onPress={onAdd} tone="accent" appearance="plain">
      Add option
    </Button>
  );
}

export function MoreActions({ onMore }: { onMore: () => void }) {
  return <Button icon={RiMore2Line} onPress={onMore} accessibilityLabel="More" />;
}

export function Disclosure() {
  return <RiArrowRightSLine />;
}

// Mention's WhoToFollowTab: a glyph sized by its width alone, and one whose height differs.
export function InviteGlyphs() {
  return (
    <View style={{ flexDirection: 'row' }}>
      <RiGroupFill width={20} />
      <RiArrowRightSLine width={20} height={24} />
    </View>
  );
}

// Mention's lanes and DraftsList: an inline spinner whose style unsets a key Loading never writes.
export function InlineSpinner() {
  return <Loading variant="inline" size="sm" style={{ flex: undefined }} />;
}

const styles = StyleSheet.create({
  centered: { textAlign: 'center' },
});
