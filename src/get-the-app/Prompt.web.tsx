import type { BitMatrix } from 'qrcode';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../button/Button.web';
import { Card } from '../card/Card';
import { Dialog } from '../dialog/Dialog.web';
import { useDialogControl } from '../dialog/context';
import { useDirectionProps } from '../hooks/use-is-rtl';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { AriaPressable } from '../styles/aria-hosts';
import { animation, space } from '../styles/tokens';
import type { WebCssStyle } from '../styles/web-view-style';
import { useColorTokens } from '../theme/color-tokens';
import { Text } from '../typography/Typography';
import { QRCodeView } from './QRCodeView.web';
import { dialogCode, type getTheAppSize } from './sizes';
import type { GetTheAppQRProps } from './types';

type PromptProps = GetTheAppQRProps & { size: ReturnType<typeof getTheAppSize>; room: number };

export function Prompt({
  link,
  title,
  label,
  size,
  room,
  actions,
  testID = 'get-the-app',
}: PromptProps) {
  const [matrix, setMatrix] = useState<BitMatrix>();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const control = useDialogControl();
  const colors = useColorTokens();
  const reduced = usePrefersReducedMotion();
  const direction = useDirectionProps();

  useEffect(() => {
    let current = true;
    void import('qrcode')
      .then((encoder) => {
        // The CommonJS entry may be wrapped as a single default export.
        const { create } = encoder.default ?? encoder;
        if (current) setMatrix(create(link, { errorCorrectionLevel: 'M' }).modules);
      })
      .catch(() => {
        // A link beyond QR capacity or an unavailable chunk leaves no broken button.
      });
    return () => {
      current = false;
    };
  }, [link]);

  if (!matrix) return null;
  const scale = pressed ? 0.93 : hovered ? 1.07 : 1;
  const motion: WebCssStyle = {
    transform: [{ scale: reduced ? 1 : scale }],
    transitionProperty: 'transform',
    transitionDuration: reduced ? '0ms' : `${animation.duration.fast}ms`,
  };
  return (
    <View
      {...direction}
      testID={testID}
      style={{ paddingEnd: size.edge, paddingBottom: size.edge }}
    >
      <AriaPressable
        accessibilityRole="button"
        accessibilityLabel={title}
        aria-haspopup="dialog"
        testID={`${testID}-qr`}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        onPress={control.open}
        style={motion}
      >
        <Card
          radius="radius-16"
          border="hairline"
          elevation="none"
          style={[styles.card, { width: size.card, height: room - size.edge }]}
        >
          <Text
            variant={size.card < 140 ? 'caption-2-regular' : 'caption-1-regular'}
            numberOfLines={2}
            style={[styles.label, { color: colors.mutedForeground, width: size.card - space.md }]}
          >
            {label}
          </Text>
          <QRCodeView matrix={matrix} side={size.code} />
        </Card>
      </AriaPressable>
      <Dialog
        control={control}
        placement="center"
        maxWidth={400}
        header={{ title, largeTitle: false, showClose: true }}
        label={title}
        dismissOnBackdrop
        dismissOnBack
        testID={`${testID}-dialog`}
      >
        <View style={styles.dialog}>
          <QRCodeView matrix={matrix} side={dialogCode} />
          {actions?.length ? (
            <View style={styles.actions}>
              {actions.map(({ id, label, ...action }, index) => (
                <Button
                  key={id}
                  testID={`${testID}-action-${id}`}
                  {...action}
                  size="lg"
                  rel={action.target === '_blank' ? 'noopener noreferrer' : undefined}
                  appearance={index === 0 ? 'solid' : 'outline'}
                  tone={index === 0 ? 'accent' : 'neutral'}
                  style={styles.action}
                >
                  {label}
                </Button>
              ))}
            </View>
          ) : null}
        </View>
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  // A second line uses the card's vertical padding, keeping the code and
  // the reserved corner the same size across locales.
  label: { lineHeight: space.lg, textAlign: 'center' },
  dialog: {
    alignItems: 'center',
    paddingHorizontal: space._2xl,
    paddingTop: space._2xl,
    gap: space.lg,
  },
  actions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
  },
  action: { flexGrow: 1, maxWidth: '100%' },
});
