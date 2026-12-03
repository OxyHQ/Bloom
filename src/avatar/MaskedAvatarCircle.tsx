import type { ReactNode } from 'react';
import { StyleSheet, type TextStyle } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  Text as SvgText,
} from 'react-native-svg';
import { BloomImage, type BloomImageErrorInfo } from '../image';
import type { ImageSource } from '../shapes';
import { svgA11yProps } from '../styles/svg-a11y';
import { useSvgIdPrefix } from '../styles/svg-id';
import { fontFamilyStyle } from '../typography';
import { avatarInitialsType } from './initials';

interface MaskedAvatarCircleProps {
  maskId: string;
  maskDefinition?: ReactNode;
  size: number;
  source?: ImageSource;
  background?: string;
  alt?: string;
  text?: string;
  textColor?: string;
  textStyle?: TextStyle;
  recyclingKey?: string;
  onError?: (info: BloomImageErrorInfo) => void;
}

/** The round avatar's normal photo or initial in SVG, so WebKit can apply the group mask. */
export function MaskedAvatarCircle({
  maskId,
  maskDefinition,
  size,
  source,
  background,
  alt,
  text,
  textColor,
  textStyle,
  recyclingKey,
  onError,
}: MaskedAvatarCircleProps) {
  const clipId = `${useSvgIdPrefix('bloom-avatar-photo')}clip`;
  const radius = size / 2;
  const initials = textStyle ?? avatarInitialsType(size);
  return (
    <>
      {source && onError ? (
        <BloomImage
          source={source}
          recyclingKey={recyclingKey}
          accessible={false}
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          style={styles.detector}
          onError={onError}
        />
      ) : null}
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        {...svgA11yProps(alt ?? text)}
      >
        <Defs>
          {maskDefinition}
          <ClipPath id={clipId}>
            <Circle cx={radius} cy={radius} r={radius} />
          </ClipPath>
        </Defs>
        <G mask={`url(#${maskId})`} clipPath={`url(#${clipId})`}>
          {background ? <Circle cx={radius} cy={radius} r={radius} fill={background} /> : null}
          {source ? (
            <SvgImage
              href={source}
              width={size}
              height={size}
              preserveAspectRatio="xMidYMid slice"
            />
          ) : null}
          {text ? (
            <SvgText
              x={radius}
              y={radius}
              alignmentBaseline="central"
              textAnchor="middle"
              fontFamily={fontFamilyStyle('sans').fontFamily}
              fontSize={initials.fontSize}
              letterSpacing={initials.letterSpacing}
              fontWeight={initials.fontWeight}
              fill={textColor}
            >
              {text}
            </SvgText>
          ) : null}
        </G>
      </Svg>
    </>
  );
}

const styles = StyleSheet.create({
  detector: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
